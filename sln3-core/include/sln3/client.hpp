#pragma once

#include "sln3/crypto.hpp"
#include "sln3/wire.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <vector>

namespace sln3::client {

struct ClientConfig {
  uint32_t client_id = 0;
  crypto::Bytes32 psk{};
  wire::TransportMode mode = wire::TransportMode::StealthUdpQuic;
  uint16_t mtu_hint = 1280;
  uint16_t pad_min = 12;
  uint16_t pad_max = 96;
  bool turn_wrap = false;
  uint16_t turn_channel = 0x4001;
};

class ClientSession {
 public:
  explicit ClientSession(ClientConfig cfg);

  // Generates the zero-signature PSK-masked ClientHello packet
  std::optional<std::vector<uint8_t>> build_client_hello(uint64_t now_epoch_sec);

  // Processes ServerHello and derives dual asymmetric c2s/s2c + mask keys
  bool process_server_hello(std::span<const uint8_t> datagram, uint64_t now_epoch_sec);

  bool is_established() const noexcept { return established_; }
  uint64_t session_id() const noexcept { return session_id_; }
  uint32_t assigned_vip_host_order() const noexcept { return assigned_vip_; }
  std::string assigned_vip_string() const;
  uint16_t negotiated_mtu() const noexcept { return mtu_; }

  // Wraps an outbound IP packet from TUN (plus optional TURN ChannelData or Anti-16KB split)
  std::vector<uint8_t> seal_outbound_ip(std::span<const uint8_t> ip_packet);
  std::vector<uint8_t> seal_keepalive();
  std::vector<uint8_t> seal_disconnect();

  // Decrypts an inbound packet from server and enforces anti-replay on s2c counter
  bool open_inbound(std::span<const uint8_t> datagram, wire::DecodedPacket& out_pkt);

 private:
  ClientConfig cfg_;
  bool established_ = false;
  uint64_t session_id_ = 0;
  uint32_t assigned_vip_ = 0;
  uint16_t mtu_ = 1280;
  uint64_t tx_seq_ = 1;
  crypto::Bytes32 eph_priv_{};
  std::array<uint8_t, 16> client_rand_{};
  wire::SessionKeys keys_{};
  wire::AntiReplayWindow replay_s2c_{};
};

}  // namespace sln3::client
