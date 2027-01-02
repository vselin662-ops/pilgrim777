#include "sln3/client.hpp"
#include "sln3/crypto.hpp"
#include "sln3/session.hpp"
#include "sln3/wire.hpp"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <memory>
#include <string>
#include <unordered_set>
#include <vector>

namespace {

long read_rss_kb() {
  std::ifstream fh("/proc/self/status");
  std::string line;
  while (std::getline(fh, line)) {
    if (line.rfind("VmRSS:", 0) == 0) {
      long kb = 0;
      std::sscanf(line.c_str(), "VmRSS: %ld kB", &kb);
      return kb;
    }
  }
  return 0;
}

std::vector<uint8_t> make_ipv4_packet(uint32_t src_ip_host, uint32_t dst_ip_host, std::size_t total_len) {
  std::vector<uint8_t> pkt(total_len, 0x42);
  pkt[0] = 0x45; // IPv4, IHL=5 (20B)
  pkt[2] = uint8_t((total_len >> 8) & 0xffu);
  pkt[3] = uint8_t(total_len & 0xffu);
  pkt[9] = 17; // UDP
  for (int i = 0; i < 4; ++i) {
    pkt[12 + i] = uint8_t((src_ip_host >> ((3 - i) * 8)) & 0xffu);
    pkt[16 + i] = uint8_t((dst_ip_host >> ((3 - i) * 8)) & 0xffu);
  }
  return pkt;
}

double percentile_us(std::vector<double>& samples, double p) {
  if (samples.empty()) return 0.0;
  std::sort(samples.begin(), samples.end());
  const std::size_t idx = std::min<std::size_t>(
      samples.size() - 1,
      static_cast<std::size_t>(p * static_cast<double>(samples.size() - 1)));
  return samples[idx];
}

struct SimUser {
  uint32_t client_id = 0;
  sln3::crypto::Bytes32 psk{};
  std::unique_ptr<sln3::client::ClientSession> client;
  uint32_t vip_host = 0;
  std::string addr_key;
};

}  // namespace

int main() {
  using Clock = std::chrono::steady_clock;
  constexpr std::size_t kUsers = 1000;
  constexpr std::size_t kPacketsPerUser = 40;
  constexpr std::size_t kPayloadBytes = 1200;
  constexpr uint64_t kNow = 1767225600ULL;

  const long rss_start_kb = read_rss_kb();

  sln3::server::ServerConfig cfg;
  cfg.tun_cidr = "10.93.0.1/20";
  cfg.max_sessions = 2048;
  cfg.session_timeout_sec = 300;
  cfg.pad_min = 0;
  cfg.pad_max = 16;

  sln3::server::SessionRouter router(cfg);

  std::vector<SimUser> users(kUsers);
  for (std::size_t i = 0; i < kUsers; ++i) {
    auto& u = users[i];
    u.client_id = static_cast<uint32_t>(100 + i);
    sln3::crypto::random_bytes(u.psk);
    u.addr_key = "198.51.100." + std::to_string((i % 250) + 1) + ":" + std::to_string(20000 + i);

    sln3::server::PeerCredential cred;
    cred.client_id = u.client_id;
    cred.psk = u.psk;
    cred.label = "sim_" + std::to_string(u.client_id);
    if (!router.add_peer(std::move(cred))) {
      std::cerr << "FAIL: add_peer failed at i=" << i << "\n";
      return 1;
    }

    sln3::client::ClientConfig ccfg;
    ccfg.client_id = u.client_id;
    ccfg.psk = u.psk;
    ccfg.mode = sln3::wire::TransportMode::StealthUdpQuic;
    ccfg.mtu_hint = 1260;
    ccfg.pad_min = 0;
    ccfg.pad_max = 16;
    u.client = std::make_unique<sln3::client::ClientSession>(ccfg);
  }

  // 1. 1,000 real X25519 + HKDF + ChaCha20-Poly1305 handshakes
  std::unordered_set<uint32_t> unique_vips;
  unique_vips.reserve(kUsers * 2);
  std::vector<double> hs_lat_us;
  hs_lat_us.reserve(kUsers);

  const auto t_hs0 = Clock::now();
  for (std::size_t i = 0; i < kUsers; ++i) {
    auto& u = users[i];
    const auto hello_opt = u.client->build_client_hello(kNow);
    if (!hello_opt.has_value()) {
      std::cerr << "FAIL: build_client_hello failed for user " << i << "\n";
      return 1;
    }
    const auto th0 = Clock::now();
    auto res = router.handle_inbound(*hello_opt, u.addr_key, kNow);
    const auto th1 = Clock::now();
    hs_lat_us.push_back(std::chrono::duration<double, std::micro>(th1 - th0).count());

    if (!res.is_valid_protocol || !res.response_datagram.has_value()) {
      std::cerr << "FAIL: server rejected handshake for user " << i << "\n";
      return 1;
    }
    if (!u.client->process_server_hello(*res.response_datagram, kNow)) {
      std::cerr << "FAIL: client failed handshake for user " << i << "\n";
      return 1;
    }
    u.vip_host = u.client->assigned_vip_host_order();
    if ((u.vip_host & 0xffu) == 0u || (u.vip_host & 0xffu) == 255u) {
      std::cerr << "FAIL: invalid .0/.255 VIP assigned: " << u.client->assigned_vip_string() << "\n";
      return 1;
    }
    unique_vips.insert(u.vip_host);
  }
  const auto t_hs1 = Clock::now();
  const double hs_total_ms = std::chrono::duration<double, std::milli>(t_hs1 - t_hs0).count();
  const long rss_after_hs_kb = read_rss_kb();

  if (unique_vips.size() != kUsers || router.active_session_count() != kUsers) {
    std::cerr << "FAIL: unique_vips=" << unique_vips.size()
              << " active=" << router.active_session_count() << " expected=" << kUsers << "\n";
    return 1;
  }

  // Pre-build realistic IPv4 packets per user
  std::vector<std::vector<uint8_t>> c2s_raw(kUsers);
  std::vector<std::vector<uint8_t>> s2c_raw(kUsers);
  for (std::size_t i = 0; i < kUsers; ++i) {
    c2s_raw[i] = make_ipv4_packet(users[i].vip_host, 0x01010101u, kPayloadBytes);
    s2c_raw[i] = make_ipv4_packet(0x01010101u, users[i].vip_host, kPayloadBytes);
  }

  // 2. 40,000 real encrypted C2S packets through SessionRouter O(1) fast path
  std::vector<double> c2s_lat_us;
  c2s_lat_us.reserve(kUsers * kPacketsPerUser);
  std::size_t c2s_ok = 0;
  uint64_t total_c2s_wire = 0;
  std::vector<uint8_t> replay_sample;

  const auto t_c2s0 = Clock::now();
  for (std::size_t round = 0; round < kPacketsPerUser; ++round) {
    for (std::size_t i = 0; i < kUsers; ++i) {
      auto& u = users[i];
      const auto wire_pkt = u.client->seal_outbound_ip(c2s_raw[i]);
      total_c2s_wire += wire_pkt.size();
      if (i == 0 && round == 0) replay_sample = wire_pkt;

      const auto tp0 = Clock::now();
      auto res = router.handle_inbound(wire_pkt, u.addr_key, kNow + 1);
      const auto tp1 = Clock::now();
      c2s_lat_us.push_back(std::chrono::duration<double, std::micro>(tp1 - tp0).count());

      if (res.is_valid_protocol && res.tun_ip_packet.has_value() &&
          res.tun_ip_packet->size() == kPayloadBytes) {
        ++c2s_ok;
      }
    }
  }
  const auto t_c2s1 = Clock::now();
  const double c2s_ms = std::chrono::duration<double, std::milli>(t_c2s1 - t_c2s0).count();
  if (c2s_ok != kUsers * kPacketsPerUser) {
    std::cerr << "FAIL: c2s_ok=" << c2s_ok << " expected=" << (kUsers * kPacketsPerUser) << "\n";
    return 1;
  }

  // Verify replay drop on exact duplicate
  const auto replay_res = router.handle_inbound(replay_sample, users[0].addr_key, kNow + 1);
  if (!replay_res.is_valid_protocol || replay_res.tun_ip_packet.has_value()) {
    std::cerr << "FAIL: replay packet was not safely dropped\n";
    return 1;
  }

  // 3. 40,000 real encrypted S2C packets via VIP hash lookup + client decrypt
  std::vector<double> s2c_lat_us;
  s2c_lat_us.reserve(kUsers * kPacketsPerUser);
  std::size_t s2c_ok = 0;
  uint64_t total_s2c_wire = 0;

  const auto t_s2c0 = Clock::now();
  for (std::size_t round = 0; round < kPacketsPerUser; ++round) {
    for (std::size_t i = 0; i < kUsers; ++i) {
      const auto tp0 = Clock::now();
      const auto out = router.encapsulate_tun_packet(s2c_raw[i], kNow + 2);
      const auto tp1 = Clock::now();
      s2c_lat_us.push_back(std::chrono::duration<double, std::micro>(tp1 - tp0).count());
      if (!out.has_value()) {
        std::cerr << "FAIL: encapsulate_tun_packet returned nullopt for user " << i << "\n";
        return 1;
      }
      total_s2c_wire += out->datagram.size();
      sln3::wire::DecodedPacket dec;
      if (users[i].client->open_inbound(out->datagram, dec) &&
          dec.payload.size() == kPayloadBytes) {
        ++s2c_ok;
      }
    }
  }
  const auto t_s2c1 = Clock::now();
  const double s2c_ms = std::chrono::duration<double, std::milli>(t_s2c1 - t_s2c0).count();
  if (s2c_ok != kUsers * kPacketsPerUser) {
    std::cerr << "FAIL: s2c_ok=" << s2c_ok << " expected=" << (kUsers * kPacketsPerUser) << "\n";
    return 1;
  }

  // 4. Wi-Fi <-> LTE roaming storm (200 users switch IP:port seamlessly)
  std::size_t roamed_ok = 0;
  for (std::size_t i = 0; i < 200; ++i) {
    const std::string new_addr = "203.0.113." + std::to_string((i % 250) + 1) + ":" + std::to_string(40000 + i);
    const auto wire_pkt = users[i].client->seal_outbound_ip(c2s_raw[i]);
    const auto res = router.handle_inbound(wire_pkt, new_addr, kNow + 3);
    if (res.is_valid_protocol && res.roamed && res.tun_ip_packet.has_value()) {
      users[i].addr_key = new_addr;
      ++roamed_ok;
    }
  }
  if (roamed_ok != 200) {
    std::cerr << "FAIL: roamed_ok=" << roamed_ok << " expected=200\n";
    return 1;
  }

  // 5. Measure unauthenticated garbage UDP probe cost against 1,000 registered peers
  constexpr std::size_t kGarbageProbes = 50;
  std::vector<uint8_t> junk(128, 0xAB);
  const auto t_g0 = Clock::now();
  for (std::size_t i = 0; i < kGarbageProbes; ++i) {
    junk[0] = static_cast<uint8_t>(0x40 | (i & 0x3f));
    junk[1] = static_cast<uint8_t>(i);
    const auto r = router.handle_inbound(junk, "192.0.2.5:12345", kNow + 4);
    if (r.is_valid_protocol) {
      std::cerr << "FAIL: garbage packet accepted!\n";
      return 1;
    }
  }
  const auto t_g1 = Clock::now();
  const double junk_ms_each =
      std::chrono::duration<double, std::milli>(t_g1 - t_g0).count() / static_cast<double>(kGarbageProbes);

  // 6. Churn: expire all 1,000 after timeout + 150 rapid reconnects
  router.prune_expired(kNow + 500);
  if (router.active_session_count() != 0) {
    std::cerr << "FAIL: prune_expired left " << router.active_session_count() << "\n";
    return 1;
  }
  for (std::size_t i = 0; i < 150; ++i) {
    const auto hello_opt = users[i].client->build_client_hello(kNow + 501);
    if (!hello_opt.has_value()) {
      std::cerr << "FAIL: reconnect build_client_hello failed for user " << i << "\n";
      return 1;
    }
    const auto res = router.handle_inbound(*hello_opt, users[i].addr_key, kNow + 501);
    if (!res.is_valid_protocol || !res.response_datagram.has_value() ||
        !users[i].client->process_server_hello(*res.response_datagram, kNow + 501)) {
      std::cerr << "FAIL: reconnect failed for user " << i << "\n";
      return 1;
    }
  }

  const auto st = router.stats();
  const double c2s_mbps = (static_cast<double>(total_c2s_wire) * 8.0) / (c2s_ms * 1000.0);
  const double s2c_mbps = (static_cast<double>(total_s2c_wire) * 8.0) / (s2c_ms * 1000.0);
  const double c2s_pps = (static_cast<double>(c2s_ok) * 1000.0) / c2s_ms;
  const double s2c_pps = (static_cast<double>(s2c_ok) * 1000.0) / s2c_ms;
  const double rss_delta_mb = static_cast<double>(rss_after_hs_kb - rss_start_kb) / 1024.0;

  std::cout << std::fixed << std::setprecision(2);
  std::cout << "SIM_1000_USERS_OK\n";
  std::cout << "  peers_registered:      " << st.total_peers << "\n";
  std::cout << "  peak_active_sessions:  " << st.peak_sessions << " (unique VIPs: " << unique_vips.size() << ")\n";
  std::cout << "  first_vip / last_vip:  " << users.front().client->assigned_vip_string()
            << " / " << users.back().client->assigned_vip_string() << "\n";
  std::cout << "  rss_delta_1000_users:  " << rss_delta_mb << " MB ("
            << ((rss_delta_mb * 1024.0) / static_cast<double>(kUsers)) << " KB/session)\n";
  std::cout << "  handshakes_1000_total: " << hs_total_ms << " ms ("
            << (1000.0 * 1000.0 / hs_total_ms) << " hs/s) | p50="
            << percentile_us(hs_lat_us, 0.50) << " us p95="
            << percentile_us(hs_lat_us, 0.95) << " us p99="
            << percentile_us(hs_lat_us, 0.99) << " us\n";
  std::cout << "  c2s_40k_encrypted:     " << c2s_ms << " ms | " << c2s_pps << " pkt/s | "
            << c2s_mbps << " Mbps | p50=" << percentile_us(c2s_lat_us, 0.50)
            << " us p95=" << percentile_us(c2s_lat_us, 0.95)
            << " us p99=" << percentile_us(c2s_lat_us, 0.99) << " us\n";
  std::cout << "  s2c_40k_encrypted:     " << s2c_ms << " ms | " << s2c_pps << " pkt/s | "
            << s2c_mbps << " Mbps | p50=" << percentile_us(s2c_lat_us, 0.50)
            << " us p95=" << percentile_us(s2c_lat_us, 0.95)
            << " us p99=" << percentile_us(s2c_lat_us, 0.99) << " us\n";
  std::cout << "  roams_verified:        " << st.total_roams << "/200\n";
  std::cout << "  replay_drop_verified:  OK\n";
  std::cout << "  churn_prune_reconnect: OK (active_after_150=" << st.active_sessions << ")\n";
  std::cout << "  garbage_probe_cost:    " << junk_ms_each << " ms/pkt (with " << kUsers << " peers)\n";
  return 0;
}
