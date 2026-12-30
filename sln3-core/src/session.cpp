#include "sln3/session.hpp"

#include <cstring>

namespace sln3::server {
namespace {

uint64_t read_be64(const uint8_t* p) noexcept {
  uint64_t v = 0;
  for (int i = 0; i < 8; ++i) v = (v << 8) | uint64_t(p[i]);
  return v;
}

uint32_t read_be32(const uint8_t* p) noexcept {
  return (uint32_t(p[0]) << 24) | (uint32_t(p[1]) << 16) |
         (uint32_t(p[2]) << 8) | uint32_t(p[3]);
}

void zeroize_session_keys(wire::SessionKeys& keys) noexcept {
  crypto::secure_zero(keys.c2s_key.data(), keys.c2s_key.size());
  crypto::secure_zero(keys.s2c_key.data(), keys.s2c_key.size());
  crypto::secure_zero(keys.mask_key.data(), keys.mask_key.size());
}

}  // namespace

SessionRouter::SessionRouter(ServerConfig cfg) : cfg_(std::move(cfg)) {}

bool SessionRouter::add_peer(PeerCredential peer) {
  if (peer.client_id == 0) return false;
  std::lock_guard<std::mutex> lk(mu_);
  peers_[peer.client_id] = std::move(peer);
  return true;
}

bool SessionRouter::remove_peer(uint32_t client_id) {
  std::lock_guard<std::mutex> lk(mu_);
  return peers_.erase(client_id) > 0;
}

std::size_t SessionRouter::peer_count() const {
  std::lock_guard<std::mutex> lk(mu_);
  return peers_.size();
}

std::size_t SessionRouter::active_session_count() const {
  std::lock_guard<std::mutex> lk(mu_);
  return sessions_by_id_.size();
}

uint32_t SessionRouter::allocate_vip_be_locked(uint32_t hint_host_order) {
  auto to_be = [](uint32_t h) { return h; }; // Store host-order IPv4 uint32 compared consistently
  if (hint_host_order != 0 && vip_to_session_.find(to_be(hint_host_order)) == vip_to_session_.end()) {
    return to_be(hint_host_order);
  }
  for (uint32_t tries = 0; tries < 252; ++tries) {
    const uint32_t host_ip = 0x0A5D0000u | next_vip_offset_; // 10.93.0.x
    next_vip_offset_ = (next_vip_offset_ >= 254u) ? 2u : (next_vip_offset_ + 1u);
    if (vip_to_session_.find(host_ip) == vip_to_session_.end()) {
      return host_ip;
    }
  }
  return 0x0A5D0002u;
}

SessionRouter::InboundResult SessionRouter::handle_inbound(std::span<const uint8_t> datagram,
                                                           const std::string& peer_addr_key,
                                                           uint64_t now_epoch_sec) {
  InboundResult res;
  if (datagram.size() < wire::kOuterHeaderLen + crypto::kTagLen) {
    return res;
  }

  std::lock_guard<std::mutex> lk(mu_);

  // 1. Check whether datagram belongs to an active session (fast path)
  // Try matching any active session whose masked session_id matches datagram[1..8] XOR mask_key[0..7]
  for (auto& [sid, sess] : sessions_by_id_) {
    uint64_t candidate_sid = 0;
    for (int i = 0; i < 8; ++i) {
      candidate_sid = (candidate_sid << 8) | uint64_t(datagram[1 + i] ^ sess.keys.mask_key[i]);
    }
    if (candidate_sid != sid) continue;

    wire::DecodedPacket pkt;
    if (!wire::open_data_packet(sess.keys.c2s_key, sess.keys.c2s_salt, sess.keys.mask_key, datagram, pkt)) {
      continue;
    }
    if (!sess.replay_c2s.check_and_accept(pkt.sequence)) {
      res.is_valid_protocol = true; // Replay drop (do NOT trigger decoy on legitimate peer replay)
      return res;
    }

    res.is_valid_protocol = true;
    sess.last_seen_epoch = now_epoch_sec;
    sess.bytes_in += datagram.size();

    // Seamless Wi-Fi <-> LTE Roaming!
    if (sess.peer_addr_key != peer_addr_key) {
      sess.peer_addr_key = peer_addr_key;
      sess.roam_count++;
      res.roamed = true;
    }

    if (pkt.type == wire::PacketType::TunnelData) {
      res.tun_ip_packet = std::move(pkt.payload);
    } else if (pkt.type == wire::PacketType::KeepAlive) {
      res.response_datagram = wire::seal_data_packet(
          sess.keys.s2c_key, sess.keys.s2c_salt, sess.keys.mask_key,
          wire::PacketType::KeepAlive, sess.session_id, sess.tx_seq++,
          {}, cfg_.pad_min, cfg_.pad_max);
    } else if (pkt.type == wire::PacketType::Disconnect) {
      vip_to_session_.erase(sess.virtual_ip_be);
      zeroize_session_keys(sess.keys);
      sessions_by_id_.erase(sid);
    }
    return res;
  }

  // 2. Otherwise check PSK-masked ClientHello across registered peers
  for (const auto& [cid, peer] : peers_) {
    wire::DecodedPacket pkt;
    if (!wire::open_handshake_packet(peer.psk, now_epoch_sec, datagram, pkt)) {
      continue;
    }
    if (pkt.type != wire::PacketType::ClientHello) {
      continue;
    }
    const auto hello_opt = wire::decode_client_hello(pkt.payload);
    if (!hello_opt.has_value() || hello_opt->client_id != cid) {
      continue;
    }

    res.is_valid_protocol = true;

    if (sessions_by_id_.size() >= cfg_.max_sessions) {
      // Reclaim expired entries first before refusing a new session
      for (auto it = sessions_by_id_.begin(); it != sessions_by_id_.end();) {
        if (now_epoch_sec > it->second.last_seen_epoch &&
            (now_epoch_sec - it->second.last_seen_epoch) > cfg_.session_timeout_sec) {
          vip_to_session_.erase(it->second.virtual_ip_be);
          zeroize_session_keys(it->second.keys);
          it = sessions_by_id_.erase(it);
        } else {
          ++it;
        }
      }
      if (sessions_by_id_.size() >= cfg_.max_sessions) {
        return res;
      }
    }

    crypto::Bytes32 srv_priv{};
    std::array<uint8_t, 16> srv_rand{};
    std::array<uint8_t, 8> sid_bytes{};
    if (!crypto::random_bytes(srv_priv) || !crypto::random_bytes(srv_rand) ||
        !crypto::random_bytes(sid_bytes)) {
      return res;
    }
    const crypto::Bytes32 srv_pub = crypto::x25519_public(srv_priv);
    crypto::Bytes32 x_shared{};
    if (!crypto::x25519_shared(x_shared, srv_priv, hello_opt->client_x25519_pub)) {
      crypto::secure_zero(srv_priv.data(), srv_priv.size());
      return res;
    }
    crypto::secure_zero(srv_priv.data(), srv_priv.size());

    uint64_t new_sid = read_be64(sid_bytes.data());
    if (new_sid == 0) new_sid = 1;
    while (sessions_by_id_.find(new_sid) != sessions_by_id_.end()) {
      ++new_sid;
    }

    const uint32_t vip = allocate_vip_be_locked(peer.assigned_vip_host_order);

    ActiveSession sess;
    sess.session_id = new_sid;
    sess.client_id = cid;
    sess.virtual_ip_be = vip;
    sess.mode = static_cast<wire::TransportMode>(hello_opt->mode);
    sess.keys = wire::derive_session_keys(
        peer.psk, x_shared, {}, hello_opt->client_random, srv_rand, new_sid);
    crypto::secure_zero(x_shared.data(), x_shared.size());
    sess.last_seen_epoch = now_epoch_sec;
    sess.peer_addr_key = peer_addr_key;

    wire::ServerHelloPayload srv_hello;
    srv_hello.session_id = new_sid;
    srv_hello.assigned_vip_be = vip;
    srv_hello.server_mtu = std::min<uint16_t>(cfg_.mtu, hello_opt->mtu_hint > 0 ? hello_opt->mtu_hint : cfg_.mtu);
    srv_hello.pq_enabled = 0;
    srv_hello.server_x25519_pub = srv_pub;
    srv_hello.server_random = srv_rand;

    const auto reply_body = wire::encode_server_hello(srv_hello);
    res.response_datagram = wire::seal_handshake_packet(
        peer.psk, now_epoch_sec, wire::PacketType::ServerHello,
        new_sid, 1, reply_body, cfg_.pad_min, cfg_.pad_max);

    vip_to_session_[vip] = new_sid;
    sessions_by_id_[new_sid] = std::move(sess);
    return res;
  }

  // Not valid SLN-3 -> caller routes packet/stream to Active-Probe Decoy!
  return res;
}

std::optional<SessionRouter::OutboundResult> SessionRouter::encapsulate_tun_packet(
    std::span<const uint8_t> ip_packet, uint64_t now_epoch_sec) {
  if (ip_packet.size() < 20) return std::nullopt;
  const uint8_t ip_ver = (ip_packet[0] >> 4) & 0x0fu;
  if (ip_ver != 4) return std::nullopt;
  const uint32_t dst_ip = read_be32(ip_packet.data() + 16);

  std::lock_guard<std::mutex> lk(mu_);
  const auto it_sid = vip_to_session_.find(dst_ip);
  if (it_sid == vip_to_session_.end()) return std::nullopt;
  const auto it_sess = sessions_by_id_.find(it_sid->second);
  if (it_sess == sessions_by_id_.end()) return std::nullopt;

  auto& sess = it_sess->second;
  sess.last_seen_epoch = now_epoch_sec;
  auto pkt = wire::seal_data_packet(
      sess.keys.s2c_key, sess.keys.s2c_salt, sess.keys.mask_key,
      wire::PacketType::TunnelData, sess.session_id, sess.tx_seq++,
      ip_packet, cfg_.pad_min, cfg_.pad_max);
  sess.bytes_out += pkt.size();

  return OutboundResult{sess.peer_addr_key, std::move(pkt)};
}

void SessionRouter::prune_expired(uint64_t now_epoch_sec) {
  std::lock_guard<std::mutex> lk(mu_);
  for (auto it = sessions_by_id_.begin(); it != sessions_by_id_.end();) {
    if (now_epoch_sec > it->second.last_seen_epoch &&
        (now_epoch_sec - it->second.last_seen_epoch) > cfg_.session_timeout_sec) {
      vip_to_session_.erase(it->second.virtual_ip_be);
      zeroize_session_keys(it->second.keys);
      it = sessions_by_id_.erase(it);
    } else {
      ++it;
    }
  }
}

}  // namespace sln3::server
