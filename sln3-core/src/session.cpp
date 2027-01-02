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

uint64_t compute_masked_sid(uint64_t session_id, const wire::SessionKeys& keys) noexcept {
  uint64_t out = 0;
  for (int i = 0; i < 8; ++i) {
    const uint8_t b = uint8_t((session_id >> ((7 - i) * 8)) & 0xffu) ^ keys.mask_key[i];
    out = (out << 8) | uint64_t(b);
  }
  return out;
}

void zeroize_session_keys(wire::SessionKeys& keys) noexcept {
  crypto::secure_zero(keys.c2s_key.data(), keys.c2s_key.size());
  crypto::secure_zero(keys.s2c_key.data(), keys.s2c_key.size());
  crypto::secure_zero(keys.mask_key.data(), keys.mask_key.size());
}

std::string strip_port(const std::string& addr_key) {
  const auto pos = addr_key.rfind(':');
  return (pos == std::string::npos) ? addr_key : addr_key.substr(0, pos);
}

// 10.93.0.0/20 covers offsets 0..4095 (4093 usable host IPs: 10.93.0.2..10.93.15.254)
constexpr uint32_t kSubnetBase = 0x0A5D0000u;
constexpr uint32_t kSubnetSize = 4096u;
constexpr uint32_t kFirstVipOffset = 2u;   // 10.93.0.1 is server TUN gateway
constexpr uint32_t kLastVipOffset = 4094u; // 10.93.15.255 is broadcast
constexpr std::size_t kMaxProbeIps = 8192u;

// Search clock-skew buckets outward from 0 so synced phones match on the first pass
constexpr int64_t kSkewPass2[20] = {
    -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7, -8, 8, -9, 9, -10, 10};

}  // namespace

SessionRouter::SessionRouter(ServerConfig cfg) : cfg_(std::move(cfg)) {
  const std::size_t reserve_hint = cfg_.max_sessions > 4096 ? 4096 : cfg_.max_sessions;
  sessions_by_id_.reserve(reserve_hint);
  masked_sid_to_session_.reserve(reserve_hint);
  vip_to_session_.reserve(reserve_hint);
}

bool SessionRouter::add_peer(PeerCredential peer) {
  if (peer.client_id == 0) return false;
  const auto tag_key = crypto::prepare_epoch_tag_key(peer.psk);
  std::lock_guard<std::mutex> lk(mu_);
  peer_tag_keys_[peer.client_id] = tag_key;
  peers_[peer.client_id] = std::move(peer);
  return true;
}

bool SessionRouter::remove_peer(uint32_t client_id) {
  std::lock_guard<std::mutex> lk(mu_);
  auto tk = peer_tag_keys_.find(client_id);
  if (tk != peer_tag_keys_.end()) {
    crypto::secure_zero(tk->second.inner_h.data(), tk->second.inner_h.size() * sizeof(uint32_t));
    crypto::secure_zero(tk->second.outer_h.data(), tk->second.outer_h.size() * sizeof(uint32_t));
    peer_tag_keys_.erase(tk);
  }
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

SessionRouter::SessionStats SessionRouter::stats() const {
  std::lock_guard<std::mutex> lk(mu_);
  SessionStats s;
  s.active_sessions = sessions_by_id_.size();
  s.peak_sessions = peak_sessions_;
  s.total_peers = peers_.size();
  s.max_sessions = cfg_.max_sessions;
  s.total_bytes_in = total_bytes_in_;
  s.total_bytes_out = total_bytes_out_;
  s.total_roams = total_roams_;
  s.blocked_probes = blocked_probes_;
  return s;
}

uint32_t SessionRouter::allocate_vip_be_locked(uint32_t hint_host_order) {
  if (hint_host_order != 0 && vip_to_session_.find(hint_host_order) == vip_to_session_.end()) {
    return hint_host_order;
  }
  for (uint32_t tries = 0; tries < kSubnetSize; ++tries) {
    const uint32_t offset = next_vip_offset_;
    next_vip_offset_ = (next_vip_offset_ >= kLastVipOffset) ? kFirstVipOffset : (next_vip_offset_ + 1u);
    const uint32_t host_byte = offset & 0xffu;
    if (host_byte == 0u || host_byte == 255u) continue;
    const uint32_t host_ip = kSubnetBase | offset;
    if (vip_to_session_.find(host_ip) == vip_to_session_.end()) {
      return host_ip;
    }
  }
  return 0u;
}

bool SessionRouter::allow_handshake_scan_locked(const std::string& peer_addr_key,
                                                uint64_t now_epoch_sec) {
  if (cfg_.max_failed_scans_per_sec_global > 0) {
    if (now_epoch_sec != global_probe_sec_) {
      global_probe_sec_ = now_epoch_sec;
      global_probe_count_ = 0;
    }
    if (global_probe_count_ >= cfg_.max_failed_scans_per_sec_global) {
      ++blocked_probes_;
      return false;
    }
  }
  if (cfg_.max_failed_scans_per_ip_10s > 0) {
    const std::string ip = strip_port(peer_addr_key);
    auto it = ip_probe_windows_.find(ip);
    if (it != ip_probe_windows_.end()) {
      if (now_epoch_sec >= it->second.window_start &&
          (now_epoch_sec - it->second.window_start) < 10u) {
        if (it->second.failed_count >= cfg_.max_failed_scans_per_ip_10s) {
          ++blocked_probes_;
          return false;
        }
      }
    }
  }
  return true;
}

void SessionRouter::record_failed_probe_locked(const std::string& peer_addr_key,
                                               uint64_t now_epoch_sec) {
  if (cfg_.max_failed_scans_per_sec_global > 0) {
    if (now_epoch_sec != global_probe_sec_) {
      global_probe_sec_ = now_epoch_sec;
      global_probe_count_ = 0;
    }
    ++global_probe_count_;
  }
  if (cfg_.max_failed_scans_per_ip_10s > 0) {
    if (ip_probe_windows_.size() >= kMaxProbeIps) {
      for (auto it = ip_probe_windows_.begin(); it != ip_probe_windows_.end();) {
        if (now_epoch_sec >= it->second.window_start &&
            (now_epoch_sec - it->second.window_start) >= 10u) {
          it = ip_probe_windows_.erase(it);
        } else {
          ++it;
        }
      }
      if (ip_probe_windows_.size() >= kMaxProbeIps) {
        ip_probe_windows_.clear();
      }
    }
    const std::string ip = strip_port(peer_addr_key);
    auto& w = ip_probe_windows_[ip];
    if (now_epoch_sec < w.window_start || (now_epoch_sec - w.window_start) >= 10u) {
      w.window_start = now_epoch_sec;
      w.failed_count = 1;
    } else {
      ++w.failed_count;
    }
  }
}

SessionRouter::InboundResult SessionRouter::handle_inbound(std::span<const uint8_t> datagram,
                                                           const std::string& peer_addr_key,
                                                           uint64_t now_epoch_sec) {
  InboundResult res;
  if (datagram.size() < wire::kOuterHeaderLen + crypto::kTagLen) {
    return res;
  }

  std::lock_guard<std::mutex> lk(mu_);

  // 1. O(1) active-session lookup using constant wire masked_sid = datagram[1..8]
  //    Never rate-limited — active sessions stay immune to UDP handshake floods.
  const uint64_t wire_masked_sid = read_be64(datagram.data() + 1);
  const auto m_it = masked_sid_to_session_.find(wire_masked_sid);
  if (m_it != masked_sid_to_session_.end()) {
    const auto s_it = sessions_by_id_.find(m_it->second);
    if (s_it != sessions_by_id_.end()) {
      auto& sess = s_it->second;
      wire::DecodedPacket pkt;
      if (wire::open_data_packet(sess.keys.c2s_key, sess.keys.c2s_salt, sess.keys.mask_key, datagram, pkt)) {
        if (!sess.replay_c2s.check_and_accept(pkt.sequence)) {
          res.is_valid_protocol = true;
          return res;
        }

        res.is_valid_protocol = true;
        sess.last_seen_epoch = now_epoch_sec;
        sess.bytes_in += datagram.size();
        total_bytes_in_ += datagram.size();

        if (sess.peer_addr_key != peer_addr_key) {
          sess.peer_addr_key = peer_addr_key;
          sess.roam_count++;
          total_roams_++;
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
          const uint64_t sid = s_it->first;
          masked_sid_to_session_.erase(wire_masked_sid);
          vip_to_session_.erase(sess.virtual_ip_be);
          zeroize_session_keys(sess.keys);
          sessions_by_id_.erase(sid);
        }
        return res;
      }
    }
  }

  // 2. Flood guard before scanning registered peers for a new ClientHello
  if (!allow_handshake_scan_locked(peer_addr_key, now_epoch_sec)) {
    return res;
  }

  const uint64_t base_bucket = now_epoch_sec / 30u;
  auto finish_handshake = [&](uint32_t cid, const PeerCredential& peer, const wire::ClientHelloPayload& hello) -> bool {
    res.is_valid_protocol = true;

    if (sessions_by_id_.size() >= cfg_.max_sessions) {
      for (auto it = sessions_by_id_.begin(); it != sessions_by_id_.end();) {
        if (now_epoch_sec > it->second.last_seen_epoch &&
            (now_epoch_sec - it->second.last_seen_epoch) > cfg_.session_timeout_sec) {
          masked_sid_to_session_.erase(compute_masked_sid(it->first, it->second.keys));
          vip_to_session_.erase(it->second.virtual_ip_be);
          zeroize_session_keys(it->second.keys);
          it = sessions_by_id_.erase(it);
        } else {
          ++it;
        }
      }
      if (sessions_by_id_.size() >= cfg_.max_sessions) {
        return true;
      }
    }

    crypto::Bytes32 srv_priv{};
    std::array<uint8_t, 16> srv_rand{};
    std::array<uint8_t, 8> sid_bytes{};
    if (!crypto::random_bytes(srv_priv) || !crypto::random_bytes(srv_rand) ||
        !crypto::random_bytes(sid_bytes)) {
      return true;
    }
    const crypto::Bytes32 srv_pub = crypto::x25519_public(srv_priv);
    crypto::Bytes32 x_shared{};
    if (!crypto::x25519_shared(x_shared, srv_priv, hello.client_x25519_pub)) {
      crypto::secure_zero(srv_priv.data(), srv_priv.size());
      return true;
    }
    crypto::secure_zero(srv_priv.data(), srv_priv.size());

    uint64_t new_sid = read_be64(sid_bytes.data());
    if (new_sid == 0) new_sid = 1;
    wire::SessionKeys keys{};
    uint64_t masked_sid = 0;
    for (int attempt = 0; attempt < 8; ++attempt) {
      while (sessions_by_id_.find(new_sid) != sessions_by_id_.end()) {
        ++new_sid;
        if (new_sid == 0) new_sid = 1;
      }
      keys = wire::derive_session_keys(
          peer.psk, x_shared, {}, hello.client_random, srv_rand, new_sid);
      masked_sid = compute_masked_sid(new_sid, keys);
      if (masked_sid_to_session_.find(masked_sid) == masked_sid_to_session_.end()) {
        break;
      }
      zeroize_session_keys(keys);
      ++new_sid;
      if (new_sid == 0) new_sid = 1;
    }
    crypto::secure_zero(x_shared.data(), x_shared.size());

    if (masked_sid_to_session_.find(masked_sid) != masked_sid_to_session_.end()) {
      zeroize_session_keys(keys);
      return true;
    }

    const uint32_t vip = allocate_vip_be_locked(peer.assigned_vip_host_order);
    if (vip == 0u) {
      zeroize_session_keys(keys);
      return true;
    }

    ActiveSession sess;
    sess.session_id = new_sid;
    sess.client_id = cid;
    sess.virtual_ip_be = vip;
    sess.mode = static_cast<wire::TransportMode>(hello.mode);
    sess.keys = keys;
    sess.last_seen_epoch = now_epoch_sec;
    sess.peer_addr_key = peer_addr_key;

    wire::ServerHelloPayload srv_hello;
    srv_hello.session_id = new_sid;
    srv_hello.assigned_vip_be = vip;
    srv_hello.server_mtu = std::min<uint16_t>(cfg_.mtu, hello.mtu_hint > 0 ? hello.mtu_hint : cfg_.mtu);
    srv_hello.pq_enabled = 0;
    srv_hello.server_x25519_pub = srv_pub;
    srv_hello.server_random = srv_rand;

    const auto reply_body = wire::encode_server_hello(srv_hello);
    res.response_datagram = wire::seal_handshake_packet(
        peer.psk, now_epoch_sec, wire::PacketType::ServerHello,
        new_sid, 1, reply_body, cfg_.pad_min, cfg_.pad_max);

    vip_to_session_[vip] = new_sid;
    masked_sid_to_session_[masked_sid] = new_sid;
    sessions_by_id_[new_sid] = std::move(sess);
    if (sessions_by_id_.size() > peak_sessions_) {
      peak_sessions_ = sessions_by_id_.size();
    }
    return true;
  };

  // Pass 1: exact current epoch bucket (delta=0) using precomputed HMAC midstates (~20x faster for synced phones!)
  for (const auto& [cid, peer] : peers_) {
    const auto tk_it = peer_tag_keys_.find(cid);
    if (tk_it == peer_tag_keys_.end()) continue;
    wire::DecodedPacket pkt;
    if (!wire::open_handshake_packet_at_bucket(peer.psk, tk_it->second, base_bucket, datagram, pkt)) {
      continue;
    }
    if (pkt.type != wire::PacketType::ClientHello) continue;
    const auto hello_opt = wire::decode_client_hello(pkt.payload);
    if (!hello_opt.has_value() || hello_opt->client_id != cid) continue;
    (void)finish_handshake(cid, peer, *hello_opt);
    return res;
  }

  // Pass 2: clock-skew fallback (+/- 1..10 buckets = +/- 5 min)
  for (int64_t delta : kSkewPass2) {
    if (delta < 0 && static_cast<uint64_t>(-delta) > base_bucket) continue;
    const uint64_t bucket = static_cast<uint64_t>(static_cast<int64_t>(base_bucket) + delta);
    for (const auto& [cid, peer] : peers_) {
      const auto tk_it = peer_tag_keys_.find(cid);
      if (tk_it == peer_tag_keys_.end()) continue;
      wire::DecodedPacket pkt;
      if (!wire::open_handshake_packet_at_bucket(peer.psk, tk_it->second, bucket, datagram, pkt)) {
        continue;
      }
      if (pkt.type != wire::PacketType::ClientHello) continue;
      const auto hello_opt = wire::decode_client_hello(pkt.payload);
      if (!hello_opt.has_value() || hello_opt->client_id != cid) continue;
      (void)finish_handshake(cid, peer, *hello_opt);
      return res;
    }
  }

  // Unknown packet failed every peer -> consume flood-guard budget
  record_failed_probe_locked(peer_addr_key, now_epoch_sec);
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
  total_bytes_out_ += pkt.size();

  return OutboundResult{sess.peer_addr_key, std::move(pkt)};
}

void SessionRouter::prune_expired(uint64_t now_epoch_sec) {
  std::lock_guard<std::mutex> lk(mu_);
  for (auto it = sessions_by_id_.begin(); it != sessions_by_id_.end();) {
    if (now_epoch_sec > it->second.last_seen_epoch &&
        (now_epoch_sec - it->second.last_seen_epoch) > cfg_.session_timeout_sec) {
      masked_sid_to_session_.erase(compute_masked_sid(it->first, it->second.keys));
      vip_to_session_.erase(it->second.virtual_ip_be);
      zeroize_session_keys(it->second.keys);
      it = sessions_by_id_.erase(it);
    } else {
      ++it;
    }
  }
  if (ip_probe_windows_.size() > 0) {
    for (auto it = ip_probe_windows_.begin(); it != ip_probe_windows_.end();) {
      if (now_epoch_sec >= it->second.window_start &&
          (now_epoch_sec - it->second.window_start) >= 10u) {
        it = ip_probe_windows_.erase(it);
      } else {
        ++it;
      }
    }
  }
}

}  // namespace sln3::server
