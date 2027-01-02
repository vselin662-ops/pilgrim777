#pragma once

#include "sln3/crypto.hpp"
#include "sln3/wire.hpp"

#include <atomic>
#include <cstdint>
#include <functional>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

namespace sln3::server {

struct PeerCredential {
  uint32_t client_id = 0;
  crypto::Bytes32 psk{};
  std::string label;
  uint32_t assigned_vip_host_order = 0; // e.g. 10.93.0.2 -> 0x0A5D0002
};

struct ActiveSession {
  uint64_t session_id = 0;
  uint32_t client_id = 0;
  uint32_t virtual_ip_be = 0;
  wire::TransportMode mode = wire::TransportMode::StealthUdpQuic;
  wire::SessionKeys keys{};
  wire::AntiReplayWindow replay_c2s{};
  uint64_t tx_seq = 1;
  uint64_t last_seen_epoch = 0;
  uint64_t bytes_in = 0;
  uint64_t bytes_out = 0;
  uint64_t roam_count = 0;
  std::string peer_addr_key; // Updated transparently on Wi-Fi <-> LTE roaming!
};

struct ServerConfig {
  std::string listen_ip = "0.0.0.0";
  uint16_t udp_port = 9443;
  uint16_t split_tcp_port = 8444; // Anti-16KB HTTP/2 Split-Stream listener
  std::string tun_name = "sln3tun0";
  std::string tun_cidr = "10.93.0.1/20";
  uint16_t mtu = 1280;
  uint16_t pad_min = 0;
  uint16_t pad_max = 16;
  bool bridge_mode = false;       // Forward opaque PSK-tagged datagrams to foreign Exit node
  std::string bridge_exit_ip;
  uint16_t bridge_exit_port = 9443;
  std::string decoy_upstream_ip = "127.0.0.1";
  uint16_t decoy_upstream_port = 80;
  uint64_t session_timeout_sec = 300;
  std::size_t max_sessions = 2048;
  // UDP handshake flood guard (never affects established O(1) active sessions)
  uint32_t max_failed_scans_per_sec_global = 24;
  uint32_t max_failed_scans_per_ip_10s = 6;
};

// Pure protocol router / session table (independent of raw OS sockets for easy unit testing + embedding)
class SessionRouter {
 public:
  explicit SessionRouter(ServerConfig cfg);

  bool add_peer(PeerCredential peer);
  bool remove_peer(uint32_t client_id);
  std::size_t peer_count() const;
  std::size_t active_session_count() const;

  struct SessionStats {
    std::size_t active_sessions = 0;
    std::size_t peak_sessions = 0;
    std::size_t total_peers = 0;
    std::size_t max_sessions = 0;
    uint64_t total_bytes_in = 0;
    uint64_t total_bytes_out = 0;
    uint64_t total_roams = 0;
    uint64_t blocked_probes = 0;
  };
  SessionStats stats() const;

  // Processes an inbound UDP or unwrapped TCP/TURN datagram from `peer_addr_key`.
  // Returns:
  //   - `response_datagram`: optional handshake reply / keepalive to send back to `peer_addr_key`
  //   - `tun_ip_packet`: decrypted inner IPv4/IPv6 packet to inject into TUN device
  //   - `is_valid_protocol`: false -> caller routes connection/probe to Active-Probe Decoy!
  struct InboundResult {
    bool is_valid_protocol = false;
    bool roamed = false;
    std::optional<std::vector<uint8_t>> response_datagram;
    std::optional<std::vector<uint8_t>> tun_ip_packet;
  };

  InboundResult handle_inbound(std::span<const uint8_t> datagram,
                               const std::string& peer_addr_key,
                               uint64_t now_epoch_sec);

  // Encapsulates an outbound IP packet from TUN (destined to `dst_vip_be`) for transmission to peer
  struct OutboundResult {
    std::string peer_addr_key;
    std::vector<uint8_t> datagram;
  };

  std::optional<OutboundResult> encapsulate_tun_packet(std::span<const uint8_t> ip_packet,
                                                       uint64_t now_epoch_sec);

  void prune_expired(uint64_t now_epoch_sec);

 private:
  ServerConfig cfg_;
  mutable std::mutex mu_;
  std::unordered_map<uint32_t, PeerCredential> peers_;
  std::unordered_map<uint32_t, crypto::EpochTagKey> peer_tag_keys_;
  std::unordered_map<uint64_t, ActiveSession> sessions_by_id_;
  std::unordered_map<uint64_t, uint64_t> masked_sid_to_session_;
  std::unordered_map<uint32_t, uint64_t> vip_to_session_;
  uint32_t next_vip_offset_ = 2; // 10.93.0.2..10.93.15.254 (/20 = 4093 usable IPs)
  std::size_t peak_sessions_ = 0;
  uint64_t total_bytes_in_ = 0;
  uint64_t total_bytes_out_ = 0;
  uint64_t total_roams_ = 0;
  uint64_t blocked_probes_ = 0;

  // Lightweight flood limiter for unknown handshake probes (keyed by IP without port)
  struct IpProbeWindow {
    uint64_t window_start = 0;
    uint32_t failed_count = 0;
  };
  uint64_t global_probe_sec_ = 0;
  uint32_t global_probe_count_ = 0;
  std::unordered_map<std::string, IpProbeWindow> ip_probe_windows_;

  uint32_t allocate_vip_be_locked(uint32_t hint_host_order);
  bool allow_handshake_scan_locked(const std::string& peer_addr_key, uint64_t now_epoch_sec);
  void record_failed_probe_locked(const std::string& peer_addr_key, uint64_t now_epoch_sec);
};

}  // namespace sln3::server
