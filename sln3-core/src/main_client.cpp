#include "sln3/pc_launcher.hpp"

#include <chrono>
#include <csignal>
#include <iostream>
#include <string>
#include <thread>

namespace {

volatile std::sig_atomic_t g_stop = 0;

void handle_signal(int) {
  g_stop = 1;
}

}  // namespace

int main(int argc, char** argv) {
  std::signal(SIGINT, handle_signal);
  std::signal(SIGTERM, handle_signal);
#ifdef SIGPIPE
  std::signal(SIGPIPE, SIG_IGN);
#endif

  if (!sln3::pc::init_sockets()) {
    std::cerr << "[SLN-3 Client] Socket initialization failed\n";
    return 1;
  }

  sln3::pc::PcConfig cfg;
  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg == "--server" && i + 1 < argc) cfg.server_host = argv[++i];
    else if (arg == "--cred" && i + 1 < argc) cfg.cred = argv[++i];
    else if (arg == "--mode" && i + 1 < argc) cfg.route_mode = argv[++i];
    else if (arg == "--udp-port" && i + 1 < argc) cfg.vpn_udp_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    else if (arg == "--tcp-port" && i + 1 < argc) cfg.vpn_tcp_port = static_cast<uint16_t>(std::stoi(argv[++i]));
  }

  if (cfg.cred.empty()) {
    std::cerr << "Usage: sln3_client --server 37.18.102.64 --cred \"<id>:<64hex>\" "
                 "[--mode auto|sln3_udp|sln3_split|sln3_turn]\n";
    sln3::pc::cleanup_sockets();
    return 1;
  }

  sln3::pc::TunnelController tunnel(cfg);
  tunnel.start();
  if (!tunnel.is_sln3_ready()) {
    std::cerr << "[SLN-3 Client] Invalid credential format (expected <id>:<64hex>)\n";
    sln3::pc::cleanup_sockets();
    return 1;
  }

  std::string last_status;
  while (!g_stop) {
    const std::string cur = tunnel.status_string();
    if (cur != last_status) {
      std::cout << "[SLN-3 Client] " << cur << "\n";
      last_status = cur;
    }
    std::this_thread::sleep_for(std::chrono::milliseconds(300));
  }

  tunnel.stop();
  sln3::pc::cleanup_sockets();
  return 0;
}
