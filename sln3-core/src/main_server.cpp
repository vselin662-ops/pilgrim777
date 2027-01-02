#include "sln3/crypto.hpp"
#include "sln3/session.hpp"
#include "sln3/wire.hpp"

#include <arpa/inet.h>
#include <atomic>
#include <cerrno>
#include <csignal>
#include <cstring>
#include <ctime>
#include <deque>
#include <fcntl.h>
#include <fstream>
#include <iostream>
#include <memory>
#include <mutex>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <thread>
#include <unistd.h>
#include <unordered_map>
#include <vector>

#ifdef __linux__
#include <linux/if.h>
#include <linux/if_tun.h>
#include <sys/epoll.h>
#include <sys/eventfd.h>
#endif

namespace {

volatile std::sig_atomic_t g_stop = 0;
volatile std::sig_atomic_t g_reload_peers = 0;
std::atomic<int> g_active_tcp_clients{0};
std::atomic<int> g_active_decoy_relays{0};
std::atomic<uint64_t> g_next_conn_id{1};

constexpr int kMaxTcpClients = 4096;
constexpr int kMaxDecoyRelays = 32;
constexpr std::size_t kMaxOutBufBytes = 2u * 1024u * 1024u;
constexpr std::size_t kMaxTxQueueItems = 16384u;
constexpr std::size_t kMaxBridgeTags = 4096u;
constexpr uint64_t kTcpIdleTimeoutSec = 45u;
constexpr uint64_t kTcpHandshakeTimeoutSec = 6u;

struct ActiveDecoyGuard {
  ~ActiveDecoyGuard() { g_active_decoy_relays.fetch_sub(1, std::memory_order_relaxed); }
};

void handle_signal(int) {
  g_stop = 1;
}

void handle_sighup(int) {
  g_reload_peers = 1;
}

bool set_nonblock(int fd) {
  const int flags = ::fcntl(fd, F_GETFL, 0);
  if (flags < 0) return false;
  return ::fcntl(fd, F_SETFL, flags | O_NONBLOCK) == 0;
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

void write_stats_json(const std::string& path,
                      const sln3::server::SessionRouter& router,
                      int tcp_active,
                      uint64_t now) {
  if (path.empty()) return;
  const auto st = router.stats();
  const std::string tmp = path + ".tmp";
  std::ofstream out(tmp, std::ios::trunc);
  if (!out.is_open()) return;
  out << "{"
      << "\"active_sessions\":" << st.active_sessions << ","
      << "\"peak_sessions\":" << st.peak_sessions << ","
      << "\"total_peers\":" << st.total_peers << ","
      << "\"max_sessions\":" << st.max_sessions << ","
      << "\"tcp_active\":" << tcp_active << ","
      << "\"bytes_in\":" << st.total_bytes_in << ","
      << "\"bytes_out\":" << st.total_bytes_out << ","
      << "\"roams\":" << st.total_roams << ","
      << "\"blocked_probes\":" << st.blocked_probes << ","
      << "\"updated_at\":" << now
      << "}\n";
  out.close();
  if (out) {
    ::chmod(tmp.c_str(), 0644);
    (void)std::rename(tmp.c_str(), path.c_str());
  }
}

struct TcpOutItem {
  uint64_t conn_id = 0;
  std::vector<uint8_t> frame;
};

// Thread-safe bridge from UDP/TUN loop to the single epoll Split-TCP event loop.
// Keyed by monotonic conn_id so recycled OS fd numbers can never cross-route packets.
struct TcpPeerRegistry {
  std::mutex mu;
  std::unordered_map<std::string, uint64_t> peer_to_conn;
  std::deque<TcpOutItem> tx_queue;
  std::atomic<std::size_t> count{0};
  int wake_fd = -1;

  void signal_wake() const {
#ifdef __linux__
    if (wake_fd >= 0) {
      const uint64_t one = 1;
      (void)::write(wake_fd, &one, sizeof(one));
    }
#endif
  }

  void set(const std::string& key, uint64_t conn_id) {
    std::lock_guard<std::mutex> lk(mu);
    peer_to_conn[key] = conn_id;
    count.store(peer_to_conn.size(), std::memory_order_release);
  }

  void remove_if_match(const std::string& key, uint64_t conn_id) {
    std::lock_guard<std::mutex> lk(mu);
    auto it = peer_to_conn.find(key);
    if (it != peer_to_conn.end() && it->second == conn_id) {
      peer_to_conn.erase(it);
      count.store(peer_to_conn.size(), std::memory_order_release);
    }
  }

  bool send_frame(const std::string& key, const std::vector<uint8_t>& datagram, bool wake_now = true) {
    if (count.load(std::memory_order_acquire) == 0) return false;
    if (datagram.size() > 16384) return false;

    uint64_t target_conn_id = 0;
    {
      std::lock_guard<std::mutex> lk(mu);
      auto it = peer_to_conn.find(key);
      if (it == peer_to_conn.end()) return false;
      target_conn_id = it->second;
      if (tx_queue.size() >= kMaxTxQueueItems) return true; // Drop cleanly instead of unbounded RAM
      std::vector<uint8_t> frame(2 + datagram.size());
      frame[0] = uint8_t((datagram.size() >> 8) & 0xffu);
      frame[1] = uint8_t(datagram.size() & 0xffu);
      std::memcpy(frame.data() + 2, datagram.data(), datagram.size());
      tx_queue.push_back(TcpOutItem{target_conn_id, std::move(frame)});
    }
    if (wake_now) signal_wake();
    return true;
  }

  void drain_queue(std::deque<TcpOutItem>& out) {
    std::lock_guard<std::mutex> lk(mu);
    out.swap(tx_queue);
  }
};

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

// Active-Probe Decoy: transparently mirrors unauthenticated TCP probes to local nginx/web server
void proxy_to_decoy(int client_fd,
                    std::vector<uint8_t> first_bytes,
                    std::string decoy_ip,
                    uint16_t decoy_port) {
  ActiveDecoyGuard guard;
  // Switch client socket back to blocking for the short bounded decoy relay
  const int flags = ::fcntl(client_fd, F_GETFL, 0);
  if (flags >= 0) (void)::fcntl(client_fd, F_SETFL, flags & ~O_NONBLOCK);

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

#ifdef __linux__
struct TcpConn {
  uint64_t conn_id = 0;
  int fd = -1;
  std::string peer_key;
  bool verified = false;
  bool want_write = false;
  uint64_t last_active = 0;
  uint8_t hdr[2]{};
  std::size_t hdr_got = 0;
  uint16_t expected_len = 0;
  std::vector<uint8_t> body;
  std::size_t body_got = 0;
  std::vector<uint8_t> out_buf;
  std::size_t out_off = 0;
};

void update_epoll_events(int ep_fd, TcpConn& c) {
  const bool need_write = (c.out_off < c.out_buf.size());
  if (need_write == c.want_write) return;
  epoll_event ev{};
  ev.events = static_cast<uint32_t>(EPOLLIN) | static_cast<uint32_t>(EPOLLRDHUP) |
              (need_write ? static_cast<uint32_t>(EPOLLOUT) : 0u);
  ev.data.fd = c.fd;
  if (::epoll_ctl(ep_fd, EPOLL_CTL_MOD, c.fd, &ev) == 0) {
    c.want_write = need_write;
  }
}

bool enqueue_out_frame(TcpConn& c, const uint8_t* data, std::size_t len) {
  const std::size_t pending = c.out_buf.size() - c.out_off;
  if (pending + len > kMaxOutBufBytes) return false;
  if (c.out_off == c.out_buf.size()) {
    c.out_buf.clear();
    c.out_off = 0;
  } else if (c.out_off >= 4096) {
    c.out_buf.erase(c.out_buf.begin(), c.out_buf.begin() + static_cast<std::ptrdiff_t>(c.out_off));
    c.out_off = 0;
  }
  c.out_buf.insert(c.out_buf.end(), data, data + len);
  return true;
}

bool flush_out_buf(TcpConn& c) {
  while (c.out_off < c.out_buf.size()) {
    const ssize_t w = ::send(c.fd, c.out_buf.data() + c.out_off,
                             c.out_buf.size() - c.out_off, MSG_NOSIGNAL);
    if (w > 0) {
      c.out_off += static_cast<std::size_t>(w);
    } else if (w < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
      return true;
    } else if (w < 0 && errno == EINTR) {
      continue;
    } else {
      return false;
    }
  }
  c.out_buf.clear();
  c.out_off = 0;
  return true;
}

// Single-threaded non-blocking epoll Split-TCP server (replaces 1 std::thread per client!)
void run_split_tcp_epoll(int listen_fd,
                         int wake_fd,
                         sln3::server::SessionRouter& router,
                         TcpPeerRegistry& tcp_peers,
                         int tun_fd,
                         const sln3::server::ServerConfig& cfg) {
  const int ep_fd = ::epoll_create1(EPOLL_CLOEXEC);
  if (ep_fd < 0) return;

  auto add_ctl = [&](int fd, uint32_t events) -> bool {
    epoll_event ev{};
    ev.events = events;
    ev.data.fd = fd;
    return ::epoll_ctl(ep_fd, EPOLL_CTL_ADD, fd, &ev) == 0;
  };

  (void)add_ctl(listen_fd, EPOLLIN);
  (void)add_ctl(wake_fd, EPOLLIN);

  std::unordered_map<int, std::unique_ptr<TcpConn>> fd_to_conn;
  std::unordered_map<uint64_t, int> conn_id_to_fd;
  std::vector<epoll_event> events(128);
  std::deque<TcpOutItem> pending_tx;
  uint64_t last_sweep = now_sec();

  auto close_conn = [&](int fd) {
    auto it = fd_to_conn.find(fd);
    if (it == fd_to_conn.end()) return;
    (void)::epoll_ctl(ep_fd, EPOLL_CTL_DEL, fd, nullptr);
    tcp_peers.remove_if_match(it->second->peer_key, it->second->conn_id);
    conn_id_to_fd.erase(it->second->conn_id);
    ::close(fd);
    fd_to_conn.erase(it);
    g_active_tcp_clients.fetch_sub(1, std::memory_order_relaxed);
  };

  auto handoff_to_decoy = [&](int fd, std::vector<uint8_t> initial) {
    auto it = fd_to_conn.find(fd);
    if (it == fd_to_conn.end()) return;
    (void)::epoll_ctl(ep_fd, EPOLL_CTL_DEL, fd, nullptr);
    tcp_peers.remove_if_match(it->second->peer_key, it->second->conn_id);
    conn_id_to_fd.erase(it->second->conn_id);
    fd_to_conn.erase(it);
    g_active_tcp_clients.fetch_sub(1, std::memory_order_relaxed);

    uint8_t extra_buf[1024]{};
    const ssize_t extra = ::recv(fd, extra_buf, sizeof(extra_buf), MSG_DONTWAIT);
    if (extra > 0) initial.insert(initial.end(), extra_buf, extra_buf + extra);

    if (g_active_decoy_relays.fetch_add(1, std::memory_order_relaxed) < kMaxDecoyRelays) {
      std::thread(proxy_to_decoy, fd, std::move(initial),
                  cfg.decoy_upstream_ip, cfg.decoy_upstream_port).detach();
    } else {
      g_active_decoy_relays.fetch_sub(1, std::memory_order_relaxed);
      ::close(fd);
    }
  };

  auto send_resp_frame = [&](TcpConn& c, const std::vector<uint8_t>& resp) -> bool {
    if (resp.size() > 16384) return false;
    uint8_t hdr[2] = {uint8_t((resp.size() >> 8) & 0xffu), uint8_t(resp.size() & 0xffu)};
    if (!enqueue_out_frame(c, hdr, 2) || !enqueue_out_frame(c, resp.data(), resp.size())) {
      return false;
    }
    if (!flush_out_buf(c)) return false;
    update_epoll_events(ep_fd, c);
    return true;
  };

  while (!g_stop) {
    const int n = ::epoll_wait(ep_fd, events.data(), static_cast<int>(events.size()), 500);
    const uint64_t now = now_sec();

    for (int i = 0; i < n; ++i) {
      const int fd = events[i].data.fd;
      const uint32_t ev = events[i].events;

      if (fd == listen_fd) {
        for (int acc = 0; acc < 128; ++acc) {
          sockaddr_in cli{};
          socklen_t clen = sizeof(cli);
          const int cfd = ::accept(listen_fd, reinterpret_cast<sockaddr*>(&cli), &clen);
          if (cfd < 0) break;
          if (g_active_tcp_clients.fetch_add(1, std::memory_order_relaxed) >= kMaxTcpClients) {
            g_active_tcp_clients.fetch_sub(1, std::memory_order_relaxed);
            ::close(cfd);
            continue;
          }
          int one = 1;
          ::setsockopt(cfd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
          (void)set_nonblock(cfd);
          auto conn = std::make_unique<TcpConn>();
          conn->conn_id = g_next_conn_id.fetch_add(1, std::memory_order_relaxed);
          conn->fd = cfd;
          conn->peer_key = addr_to_key(cli);
          conn->last_active = now;
          if (!add_ctl(cfd, EPOLLIN | EPOLLRDHUP)) {
            g_active_tcp_clients.fetch_sub(1, std::memory_order_relaxed);
            ::close(cfd);
            continue;
          }
          conn_id_to_fd[conn->conn_id] = cfd;
          fd_to_conn[cfd] = std::move(conn);
        }
        continue;
      }

      if (fd == wake_fd) {
        uint64_t val = 0;
        while (::read(wake_fd, &val, sizeof(val)) > 0) {}
        tcp_peers.drain_queue(pending_tx);
        for (auto& item : pending_tx) {
          auto cid_it = conn_id_to_fd.find(item.conn_id);
          if (cid_it == conn_id_to_fd.end()) continue;
          auto c_it = fd_to_conn.find(cid_it->second);
          if (c_it == fd_to_conn.end()) continue;
          TcpConn& c = *c_it->second;
          if (!enqueue_out_frame(c, item.frame.data(), item.frame.size()) || !flush_out_buf(c)) {
            close_conn(c.fd);
            continue;
          }
          c.last_active = now;
          update_epoll_events(ep_fd, c);
        }
        pending_tx.clear();
        continue;
      }

      auto c_it = fd_to_conn.find(fd);
      if (c_it == fd_to_conn.end()) continue;
      TcpConn& c = *c_it->second;

      if (ev & (EPOLLERR | EPOLLHUP)) {
        close_conn(fd);
        continue;
      }

      if (ev & EPOLLOUT) {
        if (!flush_out_buf(c)) {
          close_conn(fd);
          continue;
        }
        update_epoll_events(ep_fd, c);
      }

      if (ev & (EPOLLIN | EPOLLRDHUP)) {
        bool removed = false;
        for (int step = 0; step < 32; ++step) {
          if (c.expected_len == 0) {
            const ssize_t r = ::recv(fd, c.hdr + c.hdr_got, 2 - c.hdr_got, 0);
            if (r > 0) {
              c.hdr_got += static_cast<std::size_t>(r);
              if (c.hdr_got < 2) continue;
              const uint16_t sz = (uint16_t(c.hdr[0]) << 8) | uint16_t(c.hdr[1]);
              if (sz < sln3::wire::kOuterHeaderLen + sln3::crypto::kTagLen || sz > 16384) {
                if (!c.verified) {
                  handoff_to_decoy(fd, {c.hdr[0], c.hdr[1]});
                } else {
                  close_conn(fd);
                }
                removed = true;
                break;
              }
              c.expected_len = sz;
              c.body.resize(sz);
              c.body_got = 0;
            } else if (r < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
              break;
            } else if (r < 0 && errno == EINTR) {
              continue;
            } else {
              close_conn(fd);
              removed = true;
              break;
            }
          }

          if (c.expected_len > 0) {
            const ssize_t r = ::recv(fd, c.body.data() + c.body_got,
                                     c.expected_len - c.body_got, 0);
            if (r > 0) {
              c.body_got += static_cast<std::size_t>(r);
              if (c.body_got < c.expected_len) continue;
              const auto res = router.handle_inbound(c.body, c.peer_key, now);
              if (!res.is_valid_protocol) {
                if (!c.verified) {
                  std::vector<uint8_t> raw{c.hdr[0], c.hdr[1]};
                  raw.insert(raw.end(), c.body.begin(), c.body.end());
                  handoff_to_decoy(fd, std::move(raw));
                } else {
                  close_conn(fd);
                }
                removed = true;
                break;
              }
              if (!c.verified) {
                c.verified = true;
                tcp_peers.set(c.peer_key, c.conn_id);
              }
              c.last_active = now;
              if (res.tun_ip_packet.has_value() && tun_fd >= 0) {
                (void)::write(tun_fd, res.tun_ip_packet->data(), res.tun_ip_packet->size());
              }
              if (res.response_datagram.has_value() && !send_resp_frame(c, *res.response_datagram)) {
                close_conn(fd);
                removed = true;
                break;
              }
              c.hdr_got = 0;
              c.expected_len = 0;
              c.body_got = 0;
            } else if (r < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
              break;
            } else if (r < 0 && errno == EINTR) {
              continue;
            } else {
              close_conn(fd);
              removed = true;
              break;
            }
          }
        }
        if (!removed && (ev & EPOLLRDHUP)) {
          close_conn(fd);
        }
      }
    }

    // Periodic idle & unauthenticated-handshake timeout sweep
    if (now - last_sweep >= 5) {
      last_sweep = now;
      std::vector<int> expired;
      for (const auto& [fd, conn] : fd_to_conn) {
        const uint64_t limit = conn->verified ? kTcpIdleTimeoutSec : kTcpHandshakeTimeoutSec;
        if (now > conn->last_active && (now - conn->last_active) > limit) {
          expired.push_back(fd);
        }
      }
      for (int fd : expired) close_conn(fd);
    }
  }

  std::vector<int> all_fds;
  all_fds.reserve(fd_to_conn.size());
  for (const auto& [fd, _] : fd_to_conn) all_fds.push_back(fd);
  for (int fd : all_fds) close_conn(fd);
  ::close(ep_fd);
}
#endif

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
            << " -> " << cfg.bridge_exit_ip << ":" << cfg.bridge_exit_port << "\n";

  std::unordered_map<std::string, sockaddr_in> last_peer_by_tag;
  sockaddr_in last_client{};
  bool has_last_client = false;
  std::vector<uint8_t> buf(4096);

  while (!g_stop) {
    struct pollfd pfds[2] = {{in_sock, POLLIN, 0}, {out_sock, POLLIN, 0}};
    const int pr = ::poll(pfds, 2, 1000);
    if (pr <= 0) continue;

    if (pfds[0].revents & POLLIN) {
      sockaddr_in cli{};
      socklen_t clen = sizeof(cli);
      const ssize_t n = ::recvfrom(in_sock, buf.data(), buf.size(), 0,
                                   reinterpret_cast<sockaddr*>(&cli), &clen);
      if (n >= static_cast<ssize_t>(sln3::wire::kOuterHeaderLen)) {
        last_client = cli;
        has_last_client = true;
        const std::string tag_key(reinterpret_cast<const char*>(buf.data() + 1), 8);
        if (last_peer_by_tag.size() >= kMaxBridgeTags) {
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
  std::string stats_path = "/run/sln3/stats.json";

  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg == "--udp-port" && i + 1 < argc) cfg.udp_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    else if (arg == "--split-port" && i + 1 < argc) cfg.split_tcp_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    else if (arg == "--tun" && i + 1 < argc) cfg.tun_name = argv[++i];
    else if (arg == "--peers" && i + 1 < argc) peers_path = argv[++i];
    else if (arg == "--stats-file" && i + 1 < argc) stats_path = argv[++i];
    else if (arg == "--max-sessions" && i + 1 < argc) cfg.max_sessions = static_cast<std::size_t>(std::stoul(argv[++i]));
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
            << " | Split-TCP=epoll(max=" << kMaxTcpClients << ")"
            << " | Decoy=" << cfg.decoy_upstream_ip << ":" << cfg.decoy_upstream_port << "\n";

  const int tun_fd = open_tun_device(cfg.tun_name);
  if (tun_fd < 0) {
    std::cerr << "[SLN-3 Exit] WARNING: cannot open " << cfg.tun_name
              << " (run as root with CAP_NET_ADMIN for live TUN routing)\n";
  }

  const int udp_fd = ::socket(AF_INET, SOCK_DGRAM, 0);
  int reuse = 1;
  int udp_buf_bytes = 8 * 1024 * 1024;
  int tcp_buf_bytes = 4 * 1024 * 1024;
  ::setsockopt(udp_fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
  ::setsockopt(udp_fd, SOL_SOCKET, SO_RCVBUF, &udp_buf_bytes, sizeof(udp_buf_bytes));
  ::setsockopt(udp_fd, SOL_SOCKET, SO_SNDBUF, &udp_buf_bytes, sizeof(udp_buf_bytes));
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
  ::setsockopt(tcp_fd, SOL_SOCKET, SO_RCVBUF, &tcp_buf_bytes, sizeof(tcp_buf_bytes));
  ::setsockopt(tcp_fd, SOL_SOCKET, SO_SNDBUF, &tcp_buf_bytes, sizeof(tcp_buf_bytes));
  (void)set_nonblock(tcp_fd);
  sockaddr_in tcp_sa{};
  tcp_sa.sin_family = AF_INET;
  tcp_sa.sin_port = htons(cfg.split_tcp_port);
  ::inet_pton(AF_INET, cfg.listen_ip.c_str(), &tcp_sa.sin_addr);
  const bool tcp_ok = (::bind(tcp_fd, reinterpret_cast<sockaddr*>(&tcp_sa), sizeof(tcp_sa)) == 0 &&
                       ::listen(tcp_fd, 512) == 0);
  if (!tcp_ok) {
    std::cerr << "[SLN-3 Exit] WARNING: Split-TCP listener unavailable on :" << cfg.split_tcp_port << "\n";
  }

  TcpPeerRegistry tcp_peers;
  std::thread tcp_thread;
#ifdef __linux__
  if (tcp_ok) {
    tcp_peers.wake_fd = ::eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
    if (tcp_peers.wake_fd >= 0) {
      tcp_thread = std::thread(run_split_tcp_epoll, tcp_fd, tcp_peers.wake_fd,
                               std::ref(router), std::ref(tcp_peers), tun_fd, std::cref(cfg));
    }
  }
#endif

  std::cout << "[SLN-3 Exit] Listening UDP :" << cfg.udp_port
            << " + Split-Stream TCP(epoll) :" << cfg.split_tcp_port << "\n";

  std::vector<uint8_t> buf(4096);
  uint64_t last_prune = now_sec();
  uint64_t last_reload_check = last_prune;
  uint64_t last_stats_write = 0;
  write_stats_json(stats_path, router, g_active_tcp_clients.load(std::memory_order_relaxed), last_prune);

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
    if (now - last_stats_write >= 5) {
      write_stats_json(stats_path, router, g_active_tcp_clients.load(std::memory_order_relaxed), now);
      last_stats_write = now;
    }
    if (pr <= 0) continue;

    if (pfds[0].revents & POLLIN) {
      for (int batch = 0; batch < 128; ++batch) {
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
      bool woke_tcp = false;
      for (int batch = 0; batch < 128; ++batch) {
        const ssize_t n = ::read(tun_fd, buf.data(), buf.size());
        if (n <= 0) break;
        const auto out_opt = router.encapsulate_tun_packet(
            std::span<const uint8_t>(buf.data(), static_cast<std::size_t>(n)), now);
        if (out_opt.has_value()) {
          if (tcp_peers.send_frame(out_opt->peer_addr_key, out_opt->datagram, false)) {
            woke_tcp = true;
          } else {
            sockaddr_in dst{};
            if (key_to_addr(out_opt->peer_addr_key, dst)) {
              (void)::sendto(udp_fd, out_opt->datagram.data(), out_opt->datagram.size(), 0,
                             reinterpret_cast<const sockaddr*>(&dst), sizeof(dst));
            }
          }
        }
      }
      if (woke_tcp) tcp_peers.signal_wake();
    }
  }

  g_stop = 1;
  tcp_peers.signal_wake();
  if (tcp_thread.joinable()) tcp_thread.join();
  if (tcp_peers.wake_fd >= 0) ::close(tcp_peers.wake_fd);
  if (tcp_fd >= 0) ::close(tcp_fd);
  if (udp_fd >= 0) ::close(udp_fd);
  if (tun_fd >= 0) ::close(tun_fd);
  return 0;
}
