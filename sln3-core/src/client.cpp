#include "sln3/client.hpp"

#include <sstream>

namespace sln3::client {

ClientSession::ClientSession(ClientConfig cfg) : cfg_(std::move(cfg)) {}

std::optional<std::vector<uint8_t>> ClientSession::build_client_hello(uint64_t now_epoch_sec) {
  established_ = false;
  tx_seq_ = 1;
  replay_s2c_.reset();

  if (!crypto::random_bytes(eph_priv_) || !crypto::random_bytes(client_rand_)) {
    return std::nullopt;
  }

  wire::ClientHelloPayload hello;
  hello.client_id = cfg_.client_id;
  hello.mode = static_cast<uint8_t>(cfg_.mode);
  hello.pq_requested = crypto::pq_is_available() ? 1 : 0;
  hello.mtu_hint = cfg_.mtu_hint;
  hello.client_x25519_pub = crypto::x25519_public(eph_priv_);
  hello.client_random = client_rand_;

  const auto body = wire::encode_client_hello(hello);
  auto pkt = wire::seal_handshake_packet(
      cfg_.psk, now_epoch_sec, wire::PacketType::ClientHello,
      0, 1, body, cfg_.pad_min, cfg_.pad_max);
  if (cfg_.turn_wrap || cfg_.mode == wire::TransportMode::TurnBridgeRelay) {
    return wire::wrap_turn_channel_data(cfg_.turn_channel, pkt);
  }
  return pkt;
}

bool ClientSession::process_server_hello(std::span<const uint8_t> datagram, uint64_t now_epoch_sec) {
  std::span<const uint8_t> raw = datagram;
  if (cfg_.turn_wrap || cfg_.mode == wire::TransportMode::TurnBridgeRelay) {
    uint16_t ch = 0;
    std::span<const uint8_t> unwrapped;
    if (wire::unwrap_turn_channel_data(datagram, ch, unwrapped)) {
      raw = unwrapped;
    }
  }

  wire::DecodedPacket pkt;
  if (!wire::open_handshake_packet(cfg_.psk, now_epoch_sec, raw, pkt)) {
    return false;
  }
  if (pkt.type != wire::PacketType::ServerHello) {
    return false;
  }
  const auto srv = wire::decode_server_hello(pkt.payload);
  if (!srv.has_value() || srv->session_id == 0) {
    return false;
  }

  crypto::Bytes32 x_shared{};
  if (!crypto::x25519_shared(x_shared, eph_priv_, srv->server_x25519_pub)) {
    crypto::secure_zero(eph_priv_.data(), eph_priv_.size());
    return false;
  }
  crypto::secure_zero(eph_priv_.data(), eph_priv_.size());

  session_id_ = srv->session_id;
  assigned_vip_ = srv->assigned_vip_be;
  mtu_ = srv->server_mtu > 0 ? srv->server_mtu : cfg_.mtu_hint;
  keys_ = wire::derive_session_keys(
      cfg_.psk, x_shared, {}, client_rand_, srv->server_random, session_id_);
  crypto::secure_zero(x_shared.data(), x_shared.size());

  established_ = true;
  return true;
}

std::string ClientSession::assigned_vip_string() const {
  if (assigned_vip_ == 0) return {};
  std::ostringstream oss;
  oss << ((assigned_vip_ >> 24) & 0xffu) << '.'
      << ((assigned_vip_ >> 16) & 0xffu) << '.'
      << ((assigned_vip_ >> 8) & 0xffu) << '.'
      << (assigned_vip_ & 0xffu);
  return oss.str();
}

std::vector<uint8_t> ClientSession::seal_outbound_ip(std::span<const uint8_t> ip_packet) {
  auto pkt = wire::seal_data_packet(
      keys_.c2s_key, keys_.c2s_salt, keys_.mask_key,
      wire::PacketType::TunnelData, session_id_, tx_seq_++,
      ip_packet, cfg_.pad_min, cfg_.pad_max);
  if (cfg_.turn_wrap || cfg_.mode == wire::TransportMode::TurnBridgeRelay) {
    return wire::wrap_turn_channel_data(cfg_.turn_channel, pkt);
  }
  return pkt;
}

std::vector<uint8_t> ClientSession::seal_keepalive() {
  auto pkt = wire::seal_data_packet(
      keys_.c2s_key, keys_.c2s_salt, keys_.mask_key,
      wire::PacketType::KeepAlive, session_id_, tx_seq_++,
      {}, cfg_.pad_min, cfg_.pad_max);
  if (cfg_.turn_wrap || cfg_.mode == wire::TransportMode::TurnBridgeRelay) {
    return wire::wrap_turn_channel_data(cfg_.turn_channel, pkt);
  }
  return pkt;
}

std::vector<uint8_t> ClientSession::seal_disconnect() {
  auto pkt = wire::seal_data_packet(
      keys_.c2s_key, keys_.c2s_salt, keys_.mask_key,
      wire::PacketType::Disconnect, session_id_, tx_seq_++,
      {}, 0, 8);
  if (cfg_.turn_wrap || cfg_.mode == wire::TransportMode::TurnBridgeRelay) {
    return wire::wrap_turn_channel_data(cfg_.turn_channel, pkt);
  }
  return pkt;
}

bool ClientSession::open_inbound(std::span<const uint8_t> datagram, wire::DecodedPacket& out_pkt) {
  if (!established_) return false;
  std::span<const uint8_t> raw = datagram;
  if (cfg_.turn_wrap || cfg_.mode == wire::TransportMode::TurnBridgeRelay) {
    uint16_t ch = 0;
    std::span<const uint8_t> unwrapped;
    if (wire::unwrap_turn_channel_data(datagram, ch, unwrapped)) {
      raw = unwrapped;
    }
  }
  if (!wire::open_data_packet(keys_.s2c_key, keys_.s2c_salt, keys_.mask_key, raw, out_pkt)) {
    return false;
  }
  if (out_pkt.session_id != session_id_) return false;
  return replay_s2c_.check_and_accept(out_pkt.sequence);
}

}  // namespace sln3::client
