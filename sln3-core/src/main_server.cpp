#include "sln3/crypto.hpp"
#include "sln3/session.hpp"
#include "sln3/wire.hpp"

#include <arpa/inet.h>
#include <csignal>
#include <cstring>
#include <fcntl.h>
#include <fstream>
#include <iostream>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sstream>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <thread>
#include <unistd.h>
#include <unordered_map>

#ifdef __linux__
#include <linux/if.h>
#include <linux/if_tun.h>
#endif

#include <atomic>
#include <mutex>

namespace {

volatile std::sig_atomic_t g_stop = 0;
volatile std::sig_atomic_t g_reload_peers = 0;
std::atomic<int> g_active_tcp_clients{0};
constexpr int kMaxTcpClients = 128;
constexpr std::size_t kMaxBridgeTags = 4096;

struct TcpPeerRegistry {
  std::mutex mu;
  std::unordered_map<std::string, int> peer_to_fd;
  std::atomic<std::size_t> count{0};

  void set(const std::string& key, int fd) {
    std::lock_guard<std::mutex> lk(mu);
    peer_to_fd[key] = fd;
    count.store(peer_to_fd.size(), std::memory_order_release);
  }

  void remove_if_match(const std::string& key, int fd) {
    std::lock_guard<std::mutex> lk(mu);
    auto it = peer_to_fd.find(key);
    if (it != peer_to_fd.end() && it->second == fd) {
      peer_to_fd.erase(it);
      count.store(peer_to_fd.size(), std::memory_order_release);
    }
  }

  bool send_frame(const std::string& key, const std::vector<uint8_t>& datagram) {
    if (count.load(std::memory_order_acquire) == 0) return false;
    std::lock_guard<std::mutex> lk(mu);
    auto it = peer_to_fd.find(key);
    if (it == peer_to_fd.end() || datagram.size() > 16384) return false;
    thread_local std::vector<uint8_t> frame;
    frame.resize(2 + datagram.size());
    frame[0] = uint8_t((datagram.size() >> 8) & 0xffu);
    frame[1] = uint8_t(datagram.size() & 0xffu);
    std::memcpy(frame.data() + 2, datagram.data(), datagram.size());
    std::size_t off = 0;
    while (off < frame.size()) {
      const ssize_t w = ::send(it->second, frame.data() + off, frame.size() - off, MSG_NOSIGNAL);
      if (w <= 0) return false;
      off += static_cast<std::size_t>(w);
    }
    return true;
  }
};

struct ActiveTcpGuard {
  ~ActiveTcpGuard() { g_active_tcp_clients.fetch_sub(1, std::memory_order_relaxed); }
};

void handle_signal(int) {
  g_stop = 1;
}

void handle_sighup(int) {
  g_reload_peers = 1;
}

bool get_file_mtime(const std::string& path, time_t& out_mtime) {
  struct stat st{};
  if (::stat(path.c_str(), &st) != 0) return false;
  out_mtime = st.st_mtime;
  return true;
}

uint64_t now_sec() {
  return static_cast<uint64_t>(std::time(nullptr));
}

int open_tun_device(const std::string& ifname) {
#ifdef __linux__
  int fd = ::open("/dev/net/tun", O_RDWR | O_NONBLOCK);
  if (fd < 0) return -1;
  struct ifreq ifr{};
  ifr.ifr_flags = IFF_TUN | IFF_NO_PI;
  std::strncpy(ifr.ifr_name, ifname.c_str(), IFNAMSIZ - 1);
  if (::ioctl(fd, TUNSETIFF, &ifr) < 0) {
    ::close(fd);
    return -1;
  }
  return fd;
#else
  (void)ifname;
  return -1;
#endif
}

std::string addr_to_key(const sockaddr_in& sa) {
  char ip[INET_ADDRSTRLEN]{};
  ::inet_ntop(AF_INET, &sa.sin_addr, ip, sizeof(ip));
  return std::string(ip) + ":" + std::to_string(ntohs(sa.sin_port));
}

bool key_to_addr(const std::string& key, sockaddr_in& out) {
  const auto pos = key.rfind(':');
  if (pos == std::string::npos || pos + 1 >= key.size()) return false;
  uint32_t port_val = 0;
  for (std::size_t i = pos + 1; i < key.size(); ++i) {
    const char ch = key[i];
    if (ch < '0' || ch > '9') return false;
    port_val = port_val * 10u + uint32_t(ch - '0');
    if (port_val > 65535u) return false;
  }
  if (port_val == 0) return false;
  std::memset(&out, 0, sizeof(out));
  out.sin_family = AF_INET;
  out.sin_port = htons(static_cast<uint16_t>(port_val));
  return ::inet_pton(AF_INET, key.substr(0, pos).c_str(), &out.sin_addr) == 1;
}

std::size_t load_peers_file(const std::string& path, sln3::server::SessionRouter& router) {
  std::ifstream in(path);
  if (!in) return 0;
  std::size_t count = 0;
  std::string line;
  while (std::getline(in, line)) {
    while (!line.empty() && (line.back() == '\r' || line.back() == ' ' || line.back() == '\t')) {
      line.pop_back();
    }
    if (line.empty() || line[0] == '#') continue;
    uint32_t cid = 0;
    sln3::crypto::Bytes32 psk{};
    if (sln3::wire::parse_credential(line, cid, psk)) {
      sln3::server::PeerCredential cred;
      cred.client_id = cid;
      cred.psk = psk;
      cred.label = "peer-" + std::to_string(cid);
      if (router.add_peer(std::move(cred))) {
        ++count;
      }
    }
  }
  return count;
}

bool read_exact_timeout(int fd, uint8_t* dst, std::size_t len, int timeout_ms) {
  std::size_t got = 0;
  while (got < len) {
    struct pollfd pfd{fd, POLLIN, 0};
    const int pr = ::poll(&pfd, 1, timeout_ms);
    if (pr <= 0) return false;
    const ssize_t r = ::recv(fd, dst + got, len - got, 0);
    if (r <= 0) return false;
    got += static_cast<std::size_t>(r);
  }
  return true;
}

// Active-Probe Decoy: transparently mirrors unauthenticated TCP probes to local nginx/web server
void proxy_to_decoy(int client_fd,
                    const std::vector<uint8_t>& first_bytes,
                    const std::string& decoy_ip,
                    uint16_t decoy_port) {
  int up_fd = ::socket(AF_INET, SOCK_STREAM, 0);
  if (up_fd < 0) {
    ::close(client_fd);
    return;
  }
  sockaddr_in sa{};
  sa.sin_family = AF_INET;
  sa.sin_port = htons(decoy_port);
  if (::inet_pton(AF_INET, decoy_ip.c_str(), &sa.sin_addr) != 1 ||
      ::connect(up_fd, reinterpret_cast<sockaddr*>(&sa), sizeof(sa)) < 0) {
    ::close(up_fd);
    ::close(client_fd);
    return;
  }
  if (!first_bytes.empty()) {
    (void)::send(up_fd, first_bytes.data(), first_bytes.size(), MSG_NOSIGNAL);
  }
  struct pollfd pfds[2] = {{client_fd, POLLIN, 0}, {up_fd, POLLIN, 0}};
  std::vector<uint8_t> buf(4096);
  while (!g_stop) {
    const int r = ::poll(pfds, 2, 10000);
    if (r <= 0) break;
    if (pfds[0].revents & POLLIN) {
      const ssize_t n = ::recv(client_fd, buf.data(), buf.size(), 0);
      if (n <= 0) break;
      (void)::send(up_fd, buf.data(), static_cast<std::size_t>(n), MSG_NOSIGNAL);
    }
    if (pfds[1].revents & POLLIN) {
      const ssize_t n = ::recv(up_fd, buf.data(), buf.size(), 0);
      if (n <= 0) break;
      (void)::send(client_fd, buf.data(), static_cast<std::size_t>(n), MSG_NOSIGNAL);
    }
    if ((pfds[0].revents | pfds[1].revents) & (POLLERR | POLLHUP)) break;
  }
  ::close(up_fd);
  ::close(client_fd);
}

// Handles Split-Stream (Anti-16KB) TCP connections:
// Frame format: [2B big-endian length <= 12288] [SLN-3 packet]
// Any invalid frame / active DPI probe on initial bytes is immediately relayed to Decoy!
void handle_split_tcp_client(int client_fd,
                             const std::string& peer_key,
                             sln3::server::SessionRouter& router,
                             TcpPeerRegistry& tcp_peers,
                             int tun_fd,
                             const sln3::server::ServerConfig& cfg) {
  ActiveTcpGuard tcp_guard;
  int one = 1;
  ::setsockopt(client_fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));

  uint8_t len_hdr[2]{};
  if (!read_exact_timeout(client_fd, len_hdr, 2, 4000)) {
    ::close(client_fd);
    return;
  }
  const uint16_t first_len = (uint16_t(len_hdr[0]) << 8) | uint16_t(len_hdr[1]);
  if (first_len < sln3::wire::kOuterHeaderLen + sln3::crypto::kTagLen || first_len > 16384) {
    // Active probe (likely HTTP GET / TLS ClientHello from censor scanner) -> mirror to real web decoy!
    std::vector<uint8_t> initial{len_hdr[0], len_hdr[1]};
    uint8_t peek_buf[1024]{};
    const ssize_t extra = ::recv(client_fd, peek_buf, sizeof(peek_buf), MSG_DONTWAIT);
    if (extra > 0) initial.insert(initial.end(), peek_buf, peek_buf + extra);
    proxy_to_decoy(client_fd, initial, cfg.decoy_upstream_ip, cfg.decoy_upstream_port);
    return;
  }

  std::vector<uint8_t> frame(first_len);
  if (!read_exact_timeout(client_fd, frame.data(), first_len, 4000)) {
    ::close(client_fd);
    return;
  }

  bool verified_once = false;
  auto process_pkt = [&](std::span<const uint8_t> pkt) -> bool {
    const auto res = router.handle_inbound(pkt, peer_key, now_sec());
    if (!res.is_valid_protocol) {
      if (!verified_once) {
        std::vector<uint8_t> raw{len_hdr[0], len_hdr[1]};
        raw.insert(raw.end(), frame.begin(), frame.end());
        proxy_to_decoy(client_fd, raw, cfg.decoy_upstream_ip, cfg.decoy_upstream_port);
      }
      return false;
    }
    if (!verified_once) {
      verified_once = true;
      tcp_peers.set(peer_key, client_fd);
    }
    if (res.tun_ip_packet.has_value() && tun_fd >= 0) {
      (void)::write(tun_fd, res.tun_ip_packet->data(), res.tun_ip_packet->size());
    }
    if (res.response_datagram.has_value()) {
      const auto& resp = *res.response_datagram;
      if (resp.size() <= 16384) {
        thread_local std::vector<uint8_t> out_frame;
        out_frame.resize(2 + resp.size());
        out_frame[0] = uint8_t((resp.size() >> 8) & 0xffu);
        out_frame[1] = uint8_t(resp.size() & 0xffu);
        std::memcpy(out_frame.data() + 2, resp.data(), resp.size());
        std::size_t off = 0;
        while (off < out_frame.size()) {
          const ssize_t w = ::send(client_fd, out_frame.data() + off, out_frame.size() - off, MSG_NOSIGNAL);
          if (w <= 0) return false;
          off += static_cast<std::size_t>(w);
        }
      }
    }
    return true;
  };

  if (!process_pkt(frame)) return;

  while (!g_stop) {
    uint8_t nh[2]{};
    // 45s idle timeout gives 3x headroom over the client's 15s keepalive interval
    if (!read_exact_timeout(client_fd, nh, 2, 45000)) break;
    const uint16_t sz = (uint16_t(nh[0]) << 8) | uint16_t(nh[1]);
    if (sz == 0 || sz > 16384) break;
    frame.resize(sz);
    if (!read_exact_timeout(client_fd, frame.data(), sz, 8000)) break;
    if (!process_pkt(frame)) break;
  }
  tcp_peers.remove_if_match(peer_key, client_fd);
  ::close(client_fd);
}

int run_bridge_relay(const sln3::server::ServerConfig& cfg) {
  int in_sock = ::socket(AF_INET, SOCK_DGRAM, 0);
  int out_sock = ::socket(AF_INET, SOCK_DGRAM, 0);
  if (in_sock < 0 || out_sock < 0) return 1;

  sockaddr_in listen_sa{};
  listen_sa.sin_family = AF_INET;
  listen_sa.sin_port = htons(cfg.udp_port);
  ::inet_pton(AF_INET, cfg.listen_ip.c_str(), &listen_sa.sin_addr);
  if (::bind(in_sock, reinterpret_cast<sockaddr*>(&listen_sa), sizeof(listen_sa)) < 0) {
    std::cerr << "[SLN-3 Bridge] failed to bind UDP :" << cfg.udp_port << "\n";
    return 1;
  }

  sockaddr_in exit_sa{};
  exit_sa.sin_family = AF_INET;
  exit_sa.sin_port = htons(cfg.bridge_exit_port);
  if (::inet_pton(AF_INET, cfg.bridge_exit_ip.c_str(), &exit_sa.sin_addr) != 1) {
    std::cerr << "[SLN-3 Bridge] invalid exit IP: " << cfg.bridge_exit_ip << "\n";
    return 1;
  }

  std::cout << "[SLN-3 Bridge] Opaque relay active on UDP :" << cfg.udp_port
            << " -> Exit " << cfg.bridge_exit_ip << ":" << cfg.bridge_exit_port << "\n";

  // Map 64-bit masked outer tag[1..8] or client source to return downstream packets
  std::unordered_map<std::string, sockaddr_in> last_peer_by_tag;
  sockaddr_in last_client{};
  bool has_last_client = false;

  std::vector<uint8_t> buf(4096);
  struct pollfd pfds[2] = {{in_sock, POLLIN, 0}, {out_sock, POLLIN, 0}};
  while (!g_stop) {
    const int r = ::poll(pfds, 2, 1000);
    if (r <= 0) continue;
    if (pfds[0].revents & POLLIN) {
      sockaddr_in cli{};
      socklen_t clen = sizeof(cli);
      const ssize_t n = ::recvfrom(in_sock, buf.data(), buf.size(), 0,
                                   reinterpret_cast<sockaddr*>(&cli), &clen);
      if (n >= static_cast<ssize_t>(sln3::wire::kOuterHeaderLen)) {
        last_client = cli;
        has_last_client = true;
        const std::string tag_key(reinterpret_cast<const char*>(buf.data() + 1), 8);
        if (last_peer_by_tag.size() >= kMaxBridgeTags && last_peer_by_tag.find(tag_key) == last_peer_by_tag.end()) {
          last_peer_by_tag.erase(last_peer_by_tag.begin());
        }
        last_peer_by_tag[tag_key] = cli;
        (void)::sendto(out_sock, buf.data(), static_cast<std::size_t>(n), 0,
                       reinterpret_cast<const sockaddr*>(&exit_sa), sizeof(exit_sa));
      }
    }
    if (pfds[1].revents & POLLIN) {
      sockaddr_in src{};
      socklen_t slen = sizeof(src);
      const ssize_t n = ::recvfrom(out_sock, buf.data(), buf.size(), 0,
                                   reinterpret_cast<sockaddr*>(&src), &slen);
      if (n >= static_cast<ssize_t>(sln3::wire::kOuterHeaderLen)) {
        const std::string tag_key(reinterpret_cast<const char*>(buf.data() + 1), 8);
        auto it = last_peer_by_tag.find(tag_key);
        if (it != last_peer_by_tag.end()) {
          (void)::sendto(in_sock, buf.data(), static_cast<std::size_t>(n), 0,
                         reinterpret_cast<const sockaddr*>(&it->second), sizeof(it->second));
        } else if (has_last_client) {
          (void)::sendto(in_sock, buf.data(), static_cast<std::size_t>(n), 0,
                         reinterpret_cast<const sockaddr*>(&last_client), sizeof(last_client));
        }
      }
    }
  }
  ::close(in_sock);
  ::close(out_sock);
  return 0;
}

}  // namespace

int main(int argc, char** argv) {
  std::signal(SIGINT, handle_signal);
  std::signal(SIGTERM, handle_signal);
  std::signal(SIGHUP, handle_sighup);
  std::signal(SIGPIPE, SIG_IGN);

  sln3::server::ServerConfig cfg;
  std::string peers_path = "/etc/sln3/peers.conf";

  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg == "--udp-port" && i + 1 < argc) cfg.udp_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    else if (arg == "--split-port" && i + 1 < argc) cfg.split_tcp_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    else if (arg == "--tun" && i + 1 < argc) cfg.tun_name = argv[++i];
    else if (arg == "--peers" && i + 1 < argc) peers_path = argv[++i];
    else if (arg == "--role" && i + 1 < argc) cfg.bridge_mode = (std::string(argv[++i]) == "bridge");
    else if (arg == "--exit-host" && i + 1 < argc) cfg.bridge_exit_ip = argv[++i];
    else if (arg == "--exit-port" && i + 1 < argc) cfg.bridge_exit_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    else if (arg == "--decoy-host" && i + 1 < argc) cfg.decoy_upstream_ip = argv[++i];
    else if (arg == "--decoy-port" && i + 1 < argc) cfg.decoy_upstream_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    else if (arg == "--mtu" && i + 1 < argc) cfg.mtu = static_cast<uint16_t>(std::stoi(argv[++i]));
  }

  if (cfg.bridge_mode) {
    return run_bridge_relay(cfg);
  }

  sln3::server::SessionRouter router(cfg);
  time_t last_peers_mtime = 0;
  (void)get_file_mtime(peers_path, last_peers_mtime);
  const std::size_t loaded = load_peers_file(peers_path, router);
  std::cout << "[SLN-3 Exit] Loaded " << loaded << " peer(s) from " << peers_path
            << " | PQ ML-KEM-1024=" << (sln3::crypto::pq_is_available() ? "ON" : "X25519-FALLBACK")
            << " | Decoy=" << cfg.decoy_upstream_ip << ":" << cfg.decoy_upstream_port << "\n";

  const int tun_fd = open_tun_device(cfg.tun_name);
  if (tun_fd < 0) {
    std::cerr << "[SLN-3 Exit] WARNING: cannot open " << cfg.tun_name
              << " (run as root with CAP_NET_ADMIN for live TUN routing)\n";
  }

  const int udp_fd = ::socket(AF_INET, SOCK_DGRAM, 0);
  int reuse = 1;
  int buf_bytes = 4 * 1024 * 1024;
  ::setsockopt(udp_fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
  ::setsockopt(udp_fd, SOL_SOCKET, SO_RCVBUF, &buf_bytes, sizeof(buf_bytes));
  ::setsockopt(udp_fd, SOL_SOCKET, SO_SNDBUF, &buf_bytes, sizeof(buf_bytes));
  sockaddr_in udp_sa{};
  udp_sa.sin_family = AF_INET;
  udp_sa.sin_port = htons(cfg.udp_port);
  ::inet_pton(AF_INET, cfg.listen_ip.c_str(), &udp_sa.sin_addr);
  if (::bind(udp_fd, reinterpret_cast<sockaddr*>(&udp_sa), sizeof(udp_sa)) < 0) {
    std::cerr << "[SLN-3 Exit] ERROR binding UDP :" << cfg.udp_port << "\n";
    return 1;
  }

  const int tcp_fd = ::socket(AF_INET, SOCK_STREAM, 0);
  ::setsockopt(tcp_fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
  sockaddr_in tcp_sa{};
  tcp_sa.sin_family = AF_INET;
  tcp_sa.sin_port = htons(cfg.split_tcp_port);
  ::inet_pton(AF_INET, cfg.listen_ip.c_str(), &tcp_sa.sin_addr);
  if (::bind(tcp_fd, reinterpret_cast<sockaddr*>(&tcp_sa), sizeof(tcp_sa)) < 0 || ::listen(tcp_fd, 64) < 0) {
    std::cerr << "[SLN-3 Exit] WARNING: Split-TCP listener unavailable on :" << cfg.split_tcp_port << "\n";
  }

  TcpPeerRegistry tcp_peers;

  // TCP Split-Stream accept thread (bounded concurrent workers to stop thread-exhaustion DoS)
  std::thread tcp_thread([&]() {
    while (!g_stop && tcp_fd >= 0) {
      struct pollfd pfd{tcp_fd, POLLIN, 0};
      if (::poll(&pfd, 1, 500) <= 0) continue;
      sockaddr_in cli{};
      socklen_t clen = sizeof(cli);
      const int cfd = ::accept(tcp_fd, reinterpret_cast<sockaddr*>(&cli), &clen);
      if (cfd >= 0) {
        if (g_active_tcp_clients.fetch_add(1, std::memory_order_relaxed) >= kMaxTcpClients) {
          g_active_tcp_clients.fetch_sub(1, std::memory_order_relaxed);
          ::close(cfd);
          continue;
        }
        const std::string key = addr_to_key(cli);
        std::thread(handle_split_tcp_client, cfd, key, std::ref(router), std::ref(tcp_peers), tun_fd, std::cref(cfg)).detach();
      }
    }
  });

  std::cout << "[SLN-3 Exit] Listening UDP :" << cfg.udp_port
            << " + Split-Stream TCP :" << cfg.split_tcp_port << "\n";

  std::vector<uint8_t> buf(4096);
  uint64_t last_prune = now_sec();
  uint64_t last_reload_check = last_prune;
  while (!g_stop) {
    struct pollfd pfds[2] = {{udp_fd, POLLIN, 0}, {tun_fd, static_cast<short>(tun_fd >= 0 ? POLLIN : 0), 0}};
    const nfds_t nfds = (tun_fd >= 0) ? 2 : 1;
    const int pr = ::poll(pfds, nfds, 1000);
    const uint64_t now = now_sec();
    if (g_reload_peers || now - last_reload_check >= 5) {
      time_t cur_mtime = 0;
      const bool forced = (g_reload_peers != 0);
      g_reload_peers = 0;
      last_reload_check = now;
      if (get_file_mtime(peers_path, cur_mtime) && (forced || cur_mtime != last_peers_mtime)) {
        const std::size_t reloaded = load_peers_file(peers_path, router);
        last_peers_mtime = cur_mtime;
        std::cout << "[SLN-3 Exit] Hot-reloaded " << reloaded << " peer(s) from " << peers_path << "\n";
      }
    }
    if (now - last_prune >= 30) {
      router.prune_expired(now);
      last_prune = now;
    }
    if (pr <= 0) continue;

    if (pfds[0].revents & POLLIN) {
      for (int batch = 0; batch < 32; ++batch) {
        sockaddr_in cli{};
        socklen_t clen = sizeof(cli);
        const ssize_t n = ::recvfrom(udp_fd, buf.data(), buf.size(),
                                     batch == 0 ? 0 : MSG_DONTWAIT,
                                     reinterpret_cast<sockaddr*>(&cli), &clen);
        if (n <= 0) break;
        std::span<const uint8_t> raw(buf.data(), static_cast<std::size_t>(n));
        uint16_t turn_ch = 0;
        std::span<const uint8_t> unwrapped;
        bool is_turn = false;
        auto res = router.handle_inbound(raw, addr_to_key(cli), now);
        if (!res.is_valid_protocol && sln3::wire::unwrap_turn_channel_data(raw, turn_ch, unwrapped)) {
          auto turn_res = router.handle_inbound(unwrapped, addr_to_key(cli), now);
          if (turn_res.is_valid_protocol) {
            is_turn = true;
            res = std::move(turn_res);
          }
        }
        if (res.tun_ip_packet.has_value() && tun_fd >= 0) {
          (void)::write(tun_fd, res.tun_ip_packet->data(), res.tun_ip_packet->size());
        }
        if (res.response_datagram.has_value()) {
          const auto out = is_turn
              ? sln3::wire::wrap_turn_channel_data(turn_ch, *res.response_datagram)
              : *res.response_datagram;
          (void)::sendto(udp_fd, out.data(), out.size(), 0,
                         reinterpret_cast<const sockaddr*>(&cli), clen);
        }
      }
    }

    if (tun_fd >= 0 && (pfds[1].revents & POLLIN)) {
      for (int batch = 0; batch < 32; ++batch) {
        const ssize_t n = ::read(tun_fd, buf.data(), buf.size());
        if (n <= 0) break;
        const auto out_opt = router.encapsulate_tun_packet(
            std::span<const uint8_t>(buf.data(), static_cast<std::size_t>(n)), now);
        if (out_opt.has_value()) {
          // Route return traffic over Split-TCP socket if session is active there, else UDP
          if (!tcp_peers.send_frame(out_opt->peer_addr_key, out_opt->datagram)) {
            sockaddr_in dst{};
            if (key_to_addr(out_opt->peer_addr_key, dst)) {
              (void)::sendto(udp_fd, out_opt->datagram.data(), out_opt->datagram.size(), 0,
                             reinterpret_cast<const sockaddr*>(&dst), sizeof(dst));
            }
          }
        }
      }
    }
  }

  g_stop = 1;
  if (tcp_thread.joinable()) tcp_thread.join();
  if (tcp_fd >= 0) ::close(tcp_fd);
  if (udp_fd >= 0) ::close(udp_fd);
  if (tun_fd >= 0) ::close(tun_fd);
  return 0;
}
