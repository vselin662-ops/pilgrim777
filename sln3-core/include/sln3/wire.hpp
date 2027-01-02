#pragma once

#include "sln3/crypto.hpp"

#include <array>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <vector>

namespace sln3::wire {

// Operating transport profiles built to survive late-2026 TSPU filters & mobile whitelists
enum class TransportMode : uint8_t {
  StealthUdpQuic = 1,   // Zero-sig UDP mimicking QUIC v1 short-header + dynamic jitter padding
  SplitStreamAnti16K = 2, // HTTP/2-like TLS framing, max <=2 streams, forced <=10KB stream rotation
  TurnBridgeRelay = 3,  // Encapsulated inside RFC 5389/5766 STUN/TURN Data/Channel frames
};

enum class PacketType : uint8_t {
  ClientHello = 0x01,
  ServerHello = 0x02,
  ClientPqFinish = 0x03, // Optional 2nd-stage ML-KEM ciphertext hidden inside encrypted frame
  TunnelData = 0x10,
  KeepAlive = 0x11,
  RekeyNotice = 0x12,
  Disconnect = 0x1F,
};

// No plaintext magic bytes ("SLN3") on the wire!
// External 24-byte masked header blends with random QUIC short headers / encrypted streams.
struct MaskedEnvelopeHeader {
  uint8_t first_byte = 0;                 // QUIC-like flag byte (0x40..0x7F masked)
  std::array<uint8_t, 8> epoch_tag{};     // HMAC(psk, epoch_bucket || wire_nonce)[0..7]
  std::array<uint8_t, 15> wire_nonce{};   // 15 random bytes -> total 24-byte unflagged outer header
};

constexpr std::size_t kOuterHeaderLen = 24;
constexpr std::size_t kInnerPlainMetaLen = 18; // type(1) + flags(1) + session_id(8) + seq(8)
constexpr std::size_t kMaxPaddingLen = 255;
constexpr std::size_t kSplitStreamRotateBytes = 10240; // Anti-16KB TSPU freeze ceiling (10 KB)
constexpr uint32_t kSplitMaxConcurrent = 2;          // Defeats xmux parallel-connection detectors

struct DecodedPacket {
  PacketType type = PacketType::TunnelData;
  uint8_t flags = 0;
  uint64_t session_id = 0;
  uint64_t sequence = 0;
  std::vector<uint8_t> payload;
};

struct ClientHelloPayload {
  uint32_t client_id = 0;
  uint8_t mode = static_cast<uint8_t>(TransportMode::StealthUdpQuic);
  uint8_t pq_requested = 0;
  uint16_t mtu_hint = 1280;
  crypto::Bytes32 client_x25519_pub{};
  std::array<uint8_t, 16> client_random{};
};

struct ServerHelloPayload {
  uint64_t session_id = 0;
  uint32_t assigned_vip_be = 0; // 10.93.x.x virtual IPv4
  uint16_t server_mtu = 1280;
  uint8_t pq_enabled = 0;
  crypto::Bytes32 server_x25519_pub{};
  std::array<uint8_t, 16> server_random{};
  std::vector<uint8_t> server_pq_pk; // Empty unless pq_enabled == 1
};

// Sliding 2048-packet anti-replay detector (RFC 6479 style multi-word bitmask)
class AntiReplayWindow {
 public:
  static constexpr uint64_t kWindowSize = 2048;
  static constexpr std::size_t kWords = kWindowSize / 64;

  bool check_and_accept(uint64_t seq) noexcept;
  void reset() noexcept;
  uint64_t highest_seq() const noexcept { return highest_seq_; }

 private:
  bool initialized_ = false;
  uint64_t highest_seq_ = 0;
  std::array<uint64_t, kWords> words_{};
};

// Directional session keys derived via HKDF-SHA256
struct SessionKeys {
  crypto::Bytes32 c2s_key{};
  crypto::Bytes32 s2c_key{};
  crypto::Bytes32 mask_key{};
  uint32_t c2s_salt = 0x534C3343u;
  uint32_t s2c_salt = 0x534C3353u;
};

SessionKeys derive_session_keys(const crypto::Bytes32& psk,
                                const crypto::Bytes32& x25519_shared,
                                std::span<const uint8_t> pq_shared,
                                std::span<const uint8_t> client_random,
                                std::span<const uint8_t> server_random,
                                uint64_t session_id);

// Encode/Decode zero-signature PSK-masked handshake packets (uses PSK for outer AEAD)
std::vector<uint8_t> seal_handshake_packet(const crypto::Bytes32& psk,
                                           uint64_t epoch_now_sec,
                                           PacketType type,
                                           uint64_t session_id,
                                           uint64_t seq,
                                           std::span<const uint8_t> body,
                                           uint16_t min_pad,
                                           uint16_t max_pad);

bool open_handshake_packet(const crypto::Bytes32& psk,
                           uint64_t epoch_now_sec,
                           std::span<const uint8_t> datagram,
                           DecodedPacket& out_pkt);

bool matches_epoch_bucket(const crypto::EpochTagKey& tag_key,
                          uint64_t epoch_bucket,
                          std::span<const uint8_t> datagram) noexcept;

bool open_handshake_packet_at_bucket(const crypto::Bytes32& psk,
                                     const crypto::EpochTagKey& tag_key,
                                     uint64_t epoch_bucket,
                                     std::span<const uint8_t> datagram,
                                     DecodedPacket& out_pkt);

// Fast check used by Active-Probe Decoy filter before spending symmetric crypto cycles
bool looks_like_valid_outer_tag(const crypto::Bytes32& psk,
                                uint64_t epoch_now_sec,
                                std::span<const uint8_t> datagram) noexcept;

// Encode/Decode established session data frames (uses directional AEAD key + random padding)
std::vector<uint8_t> seal_data_packet(const crypto::Bytes32& dir_key,
                                      uint32_t dir_salt,
                                      const crypto::Bytes32& mask_key,
                                      PacketType type,
                                      uint64_t session_id,
                                      uint64_t seq,
                                      std::span<const uint8_t> payload,
                                      uint16_t min_pad,
                                      uint16_t max_pad);

bool open_data_packet(const crypto::Bytes32& dir_key,
                      uint32_t dir_salt,
                      const crypto::Bytes32& mask_key,
                      std::span<const uint8_t> datagram,
                      DecodedPacket& out_pkt);

// Serialization for ClientHelloPayload / ServerHelloPayload
std::vector<uint8_t> encode_client_hello(const ClientHelloPayload& msg);
std::optional<ClientHelloPayload> decode_client_hello(std::span<const uint8_t> buf);

std::vector<uint8_t> encode_server_hello(const ServerHelloPayload& msg);
std::optional<ServerHelloPayload> decode_server_hello(std::span<const uint8_t> buf);

// STUN/TURN & Split-Stream (Anti-16KB) transport framing helpers
// Wraps an opaque SLN-3 packet inside RFC 5766 TURN ChannelData (0x4001 + 2-byte length)
std::vector<uint8_t> wrap_turn_channel_data(uint16_t channel_num,
                                            std::span<const uint8_t> packet);
bool unwrap_turn_channel_data(std::span<const uint8_t> frame,
                              uint16_t& out_channel,
                              std::span<const uint8_t>& out_packet);

// Splits a large encrypted payload/stream into sub-10KB HTTPS-like chunks for Split-Stream mode
std::vector<std::vector<uint8_t>> fragment_anti16k_stream(std::span<const uint8_t> blob,
                                                          std::size_t max_chunk_bytes = kSplitStreamRotateBytes);

// Parse "client_id:64_hex_psk" credential format
bool parse_credential(const std::string& cred, uint32_t& out_client_id, crypto::Bytes32& out_psk);

}  // namespace sln3::wire
