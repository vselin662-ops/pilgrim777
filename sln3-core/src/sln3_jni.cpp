#include "sln3/client.hpp"
#include "sln3/crypto.hpp"
#include "sln3/wire.hpp"

#include <arpa/inet.h>
#include <atomic>
#include <cerrno>
#include <cstring>
#include <ctime>
#include <fcntl.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <span>
#include <string>
#include <sys/socket.h>
#include <thread>
#include <unistd.h>
#include <vector>

#ifdef __ANDROID__
#include <jni.h>
#endif

namespace {

std::atomic<bool> g_running{false};
std::atomic<int> g_sock_fd{-1};
std::atomic<int> g_tun_fd{-1};
std::atomic<int> g_mode_code{1};
std::thread g_worker;
sln3::client::ClientSession* g_session = nullptr;
std::string g_server_ip;
uint16_t g_server_port = 9443;

uint64_t now_epoch() {
  return static_cast<uint64_t>(std::time(nullptr));
}

void close_socket() {
  const int s = g_sock_fd.exchange(-1);
  if (s >= 0) ::close(s);
}

bool send_all(int fd, const uint8_t* data, std::size_t len) {
  std::size_t off = 0;
  while (off < len) {
    const ssize_t w = ::send(fd, data + off, len - off, MSG_NOSIGNAL);
    if (w <= 0) return false;
    off += static_cast<std::size_t>(w);
  }
  return true;
}

void tune_socket_buffers(int fd, int buf_bytes = 4 * 1024 * 1024) {
  ::setsockopt(fd, SOL_SOCKET, SO_RCVBUF, &buf_bytes, sizeof(buf_bytes));
  ::setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &buf_bytes, sizeof(buf_bytes));
}

bool send_split_frame(int fd, const std::vector<uint8_t>& pkt) {
  if (pkt.size() > 16384) return false;
  thread_local std::vector<uint8_t> frame;
  frame.resize(2 + pkt.size());
  frame[0] = uint8_t((pkt.size() >> 8) & 0xffu);
  frame[1] = uint8_t(pkt.size() & 0xffu);
  std::memcpy(frame.data() + 2, pkt.data(), pkt.size());
  return send_all(fd, frame.data(), frame.size());
}

bool recv_exact_poll(int fd, uint8_t* dst, std::size_t len, int timeout_ms) {
  std::size_t got = 0;
  while (got < len) {
    struct pollfd pfd{fd, POLLIN, 0};
    if (::poll(&pfd, 1, timeout_ms) <= 0) return false;
    const ssize_t r = ::recv(fd, dst + got, len - got, 0);
    if (r <= 0) return false;
    got += static_cast<std::size_t>(r);
  }
  return true;
}

void set_nonblock_best_effort(int fd) {
  const int flags = ::fcntl(fd, F_GETFL, 0);
  if (flags >= 0 && (flags & O_NONBLOCK) == 0) {
    (void)::fcntl(fd, F_SETFL, flags | O_NONBLOCK);
  }
}

void tunnel_loop_udp(int sock_fd, int tun_fd, sockaddr_in srv_sa) {
  set_nonblock_best_effort(tun_fd);
  std::vector<uint8_t> buf(4096);
  uint64_t last_ka = now_epoch();

  while (g_running.load()) {
    struct pollfd pfds[2] = {{sock_fd, POLLIN, 0}, {tun_fd, POLLIN, 0}};
    const int pr = ::poll(pfds, 2, 1000);
    const uint64_t now = now_epoch();
    if (now - last_ka >= 20 && g_session && g_session->is_established()) {
      const auto ka = g_session->seal_keepalive();
      (void)::sendto(sock_fd, ka.data(), ka.size(), 0,
                     reinterpret_cast<const sockaddr*>(&srv_sa), sizeof(srv_sa));
      last_ka = now;
    }
    if (pr <= 0) continue;

    if (pfds[1].revents & POLLIN) {
      for (int batch = 0; batch < 64; ++batch) {
        const ssize_t n = ::read(tun_fd, buf.data(), buf.size());
        if (n <= 0) break;
        if (g_session && g_session->is_established()) {
          const auto pkt = g_session->seal_outbound_ip(
              std::span<const uint8_t>(buf.data(), static_cast<std::size_t>(n)));
          (void)::sendto(sock_fd, pkt.data(), pkt.size(), 0,
                         reinterpret_cast<const sockaddr*>(&srv_sa), sizeof(srv_sa));
        }
      }
    }

    if (pfds[0].revents & POLLIN) {
      for (int batch = 0; batch < 128; ++batch) {
        const ssize_t n = ::recvfrom(sock_fd, buf.data(), buf.size(),
                                     batch == 0 ? 0 : MSG_DONTWAIT, nullptr, nullptr);
        if (n <= 0) break;
        if (g_session) {
          sln3::wire::DecodedPacket decoded;
          if (g_session->open_inbound(std::span<const uint8_t>(buf.data(), static_cast<std::size_t>(n)), decoded)) {
            if (decoded.type == sln3::wire::PacketType::TunnelData && !decoded.payload.empty()) {
              (void)::write(tun_fd, decoded.payload.data(), decoded.payload.size());
            }
          }
        }
      }
    }
  }

  if (g_session && g_session->is_established()) {
    const auto bye = g_session->seal_disconnect();
    (void)::sendto(sock_fd, bye.data(), bye.size(), 0,
                   reinterpret_cast<const sockaddr*>(&srv_sa), sizeof(srv_sa));
  }
}

void tunnel_loop_split_tcp(int sock_fd, int tun_fd) {
  set_nonblock_best_effort(tun_fd);
  std::vector<uint8_t> tun_buf(4096);
  // 64KB stream buffer parses full video bursts in memory without 3x poll() syscalls per packet
  std::vector<uint8_t> rx_buf;
  rx_buf.reserve(65536);
  std::size_t rx_off = 0;
  std::vector<uint8_t> tmp(32768);
  uint64_t last_ka = now_epoch();

  while (g_running.load()) {
    struct pollfd pfds[2] = {{sock_fd, POLLIN, 0}, {tun_fd, POLLIN, 0}};
    const int pr = ::poll(pfds, 2, 1000);
    const uint64_t now = now_epoch();
    if (now - last_ka >= 15 && g_session && g_session->is_established()) {
      const auto ka = g_session->seal_keepalive();
      if (!send_split_frame(sock_fd, ka)) break;
      last_ka = now;
    }
    if (pr <= 0) continue;

    if (pfds[1].revents & POLLIN) {
      bool send_ok = true;
      for (int batch = 0; batch < 64; ++batch) {
        const ssize_t n = ::read(tun_fd, tun_buf.data(), tun_buf.size());
        if (n <= 0) break;
        if (g_session && g_session->is_established()) {
          const auto pkt = g_session->seal_outbound_ip(
              std::span<const uint8_t>(tun_buf.data(), static_cast<std::size_t>(n)));
          if (!send_split_frame(sock_fd, pkt)) {
            send_ok = false;
            break;
          }
        }
      }
      if (!send_ok) break;
    }

    if (pfds[0].revents & POLLIN) {
      bool recv_ok = true;
      for (int read_step = 0; read_step < 4; ++read_step) {
        const ssize_t r = ::recv(sock_fd, tmp.data(), tmp.size(),
                                 read_step == 0 ? 0 : MSG_DONTWAIT);
        if (r > 0) {
          rx_buf.insert(rx_buf.end(), tmp.data(), tmp.data() + r);
          if (rx_buf.size() - rx_off > 262144) {
            recv_ok = false;
            break;
          }
        } else if (r == 0) {
          recv_ok = false;
          break;
        } else {
          if (errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR) {
            recv_ok = false;
          }
          break;
        }
      }
      if (!recv_ok) break;

      while (rx_buf.size() - rx_off >= 2) {
        const uint16_t sz = (uint16_t(rx_buf[rx_off]) << 8) | uint16_t(rx_buf[rx_off + 1]);
        if (sz == 0 || sz > 16384) {
          recv_ok = false;
          break;
        }
        if (rx_buf.size() - rx_off < static_cast<std::size_t>(2 + sz)) {
          break;
        }
        if (g_session) {
          sln3::wire::DecodedPacket decoded;
          if (g_session->open_inbound(
                  std::span<const uint8_t>(rx_buf.data() + rx_off + 2, sz), decoded)) {
            if (decoded.type == sln3::wire::PacketType::TunnelData && !decoded.payload.empty()) {
              (void)::write(tun_fd, decoded.payload.data(), decoded.payload.size());
            }
          }
        }
        rx_off += static_cast<std::size_t>(2 + sz);
      }
      if (!recv_ok) break;
      if (rx_off == rx_buf.size()) {
        rx_buf.clear();
        rx_off = 0;
      } else if (rx_off >= 32768) {
        rx_buf.erase(rx_buf.begin(), rx_buf.begin() + static_cast<std::ptrdiff_t>(rx_off));
        rx_off = 0;
      }
    }
  }
}

}  // namespace

#ifdef __ANDROID__
extern "C" {

JNIEXPORT jint JNICALL
Java_com_piligrim_vpn_Sln3Core_nativeAllocSocket(JNIEnv*, jobject, jint mode_code) {
  close_socket();
  g_mode_code.store(mode_code);
  const int sock_type = (mode_code == 2) ? SOCK_STREAM : SOCK_DGRAM;
  const int fd = ::socket(AF_INET, sock_type, 0);
  if (fd >= 0) {
    tune_socket_buffers(fd);
    if (mode_code == 2) {
      int one = 1;
      ::setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
    }
    g_sock_fd.store(fd);
  }
  return fd;
}

JNIEXPORT jstring JNICALL
Java_com_piligrim_vpn_Sln3Core_nativeConnect(JNIEnv* env,
                                             jobject,
                                             jstring server_ip,
                                             jint port,
                                             jstring cred_str,
                                             jint mode_code) {
  const char* ip_c = env->GetStringUTFChars(server_ip, nullptr);
  const char* cr_c = env->GetStringUTFChars(cred_str, nullptr);
  std::string sip = ip_c ? ip_c : "";
  std::string scred = cr_c ? cr_c : "";
  if (ip_c) env->ReleaseStringUTFChars(server_ip, ip_c);
  if (cr_c) env->ReleaseStringUTFChars(cred_str, cr_c);

  uint32_t cid = 0;
  sln3::crypto::Bytes32 psk{};
  if (!sln3::wire::parse_credential(scred, cid, psk)) {
    return env->NewStringUTF("ERR_CRED_FORMAT");
  }
  const int sfd = g_sock_fd.load();
  if (sfd < 0) return env->NewStringUTF("ERR_NO_SOCK");

  sockaddr_in sa{};
  sa.sin_family = AF_INET;
  sa.sin_port = htons(static_cast<uint16_t>(port));
  if (::inet_pton(AF_INET, sip.c_str(), &sa.sin_addr) != 1) {
    return env->NewStringUTF("ERR_BAD_IP");
  }

  g_server_ip = sip;
  g_server_port = static_cast<uint16_t>(port);
  g_mode_code.store(mode_code);

  sln3::client::ClientConfig cfg;
  cfg.client_id = cid;
  cfg.psk = psk;
  cfg.mode = (mode_code == 3)
      ? sln3::wire::TransportMode::TurnBridgeRelay
      : (mode_code == 2)
          ? sln3::wire::TransportMode::SplitStreamAnti16K
          : sln3::wire::TransportMode::StealthUdpQuic;
  cfg.turn_wrap = (mode_code == 3);

  delete g_session;
  g_session = new sln3::client::ClientSession(cfg);

  const auto hello = g_session->build_client_hello(now_epoch());
  if (!hello.has_value()) return env->NewStringUTF("ERR_HELLO_BUILD");

  if (mode_code == 2) {
    const int flags = ::fcntl(sfd, F_GETFL, 0);
    if (flags >= 0) ::fcntl(sfd, F_SETFL, flags | O_NONBLOCK);
    const int rc = ::connect(sfd, reinterpret_cast<sockaddr*>(&sa), sizeof(sa));
    if (rc < 0 && errno != EINPROGRESS) {
      std::string err = "ERR_TCP_CONNECT(" + std::to_string(errno) + ")";
      return env->NewStringUTF(err.c_str());
    }
    if (rc < 0) {
      struct pollfd pfd{sfd, POLLOUT, 0};
      if (::poll(&pfd, 1, 5000) <= 0) {
        return env->NewStringUTF("ERR_TCP_TIMEOUT");
      }
      int so_err = 0;
      socklen_t len = sizeof(so_err);
      if (::getsockopt(sfd, SOL_SOCKET, SO_ERROR, &so_err, &len) < 0 || so_err != 0) {
        std::string err = "ERR_TCP_CONNECT(" + std::to_string(so_err) + ")";
        return env->NewStringUTF(err.c_str());
      }
    }
    if (flags >= 0) ::fcntl(sfd, F_SETFL, flags);
    if (!send_split_frame(sfd, *hello)) {
      return env->NewStringUTF("ERR_TCP_SEND");
    }
    uint8_t hdr[2]{};
    if (!recv_exact_poll(sfd, hdr, 2, 5000)) {
      return env->NewStringUTF("ERR_TCP_RESP_TIMEOUT");
    }
    const uint16_t sz = (uint16_t(hdr[0]) << 8) | uint16_t(hdr[1]);
    if (sz == 0 || sz > 4096) return env->NewStringUTF("ERR_TCP_FRAME");
    std::vector<uint8_t> rbuf(sz);
    if (!recv_exact_poll(sfd, rbuf.data(), sz, 5000)) {
      return env->NewStringUTF("ERR_TCP_BODY");
    }
    if (g_session->process_server_hello(rbuf, now_epoch())) {
      return env->NewStringUTF(g_session->assigned_vip_string().c_str());
    }
    return env->NewStringUTF("ERR_HELLO_VERIFY");
  }

  std::vector<uint8_t> rbuf(2048);
  int last_send_err = 0;
  for (int attempt = 0; attempt < 3; ++attempt) {
    const ssize_t sent = ::sendto(sfd, hello->data(), hello->size(), 0,
                                  reinterpret_cast<const sockaddr*>(&sa), sizeof(sa));
    if (sent < 0) last_send_err = errno;
    struct pollfd pfd{sfd, POLLIN, 0};
    if (::poll(&pfd, 1, 2000) > 0) {
      const ssize_t n = ::recvfrom(sfd, rbuf.data(), rbuf.size(), 0, nullptr, nullptr);
      if (n > 0 && g_session->process_server_hello(
                       std::span<const uint8_t>(rbuf.data(), static_cast<std::size_t>(n)), now_epoch())) {
        return env->NewStringUTF(g_session->assigned_vip_string().c_str());
      }
    }
  }
  if (last_send_err != 0) {
    std::string err = "ERR_UDP_SEND(" + std::to_string(last_send_err) + ")";
    return env->NewStringUTF(err.c_str());
  }
  return env->NewStringUTF("ERR_HANDSHAKE_TIMEOUT");
}

JNIEXPORT void JNICALL
Java_com_piligrim_vpn_Sln3Core_nativeStartTunnel(JNIEnv*, jobject, jint tun_fd) {
  g_running.store(false);
  if (g_worker.joinable()) g_worker.join();
  g_tun_fd.store(tun_fd);
  const int sfd = g_sock_fd.load();
  if (sfd < 0 || tun_fd < 0) return;

  g_running.store(true);
  if (g_mode_code.load() == 2) {
    g_worker = std::thread(tunnel_loop_split_tcp, sfd, tun_fd);
  } else {
    sockaddr_in sa{};
    sa.sin_family = AF_INET;
    sa.sin_port = htons(g_server_port);
    ::inet_pton(AF_INET, g_server_ip.c_str(), &sa.sin_addr);
    g_worker = std::thread(tunnel_loop_udp, sfd, tun_fd, sa);
  }
}

JNIEXPORT void JNICALL
Java_com_piligrim_vpn_Sln3Core_nativeStopTunnel(JNIEnv*, jobject) {
  g_running.store(false);
  close_socket();
  if (g_worker.joinable()) g_worker.join();
  delete g_session;
  g_session = nullptr;
}

}  // extern "C"
#endif
