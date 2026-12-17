#include "sln3/pc_launcher.hpp"
#include "sln3/crypto.hpp"

#include <chrono>
#include <csignal>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <string>
#include <thread>

namespace {

volatile std::sig_atomic_t g_stop = 0;

void handle_signal(int) {
  g_stop = 1;
}

void print_usage() {
  std::cout
      << "PILIGRIM PC (C++20 Native Downloader & Unified Desktop Launcher)\n"
      << "Usage: piligrim_pc [options]\n"
      << "  --download-only          Download & verify web bundle into data dir, then exit\n"
      << "  --update                 Force re-download latest UI bundle before launch\n"
      << "  --download-url <url>     Download a specific file (e.g. .exe / .tar) to --out\n"
      << "  --out <path>             Output file path for --download-url\n"
      << "  --sha256 <hex>           Expected SHA-256 digest for --download-url\n"
      << "  --server <host>          Piligrim server host/IP (default: 37.18.102.64)\n"
      << "  --cred <id:64hex>        Save SLN-3 credential and connect\n"
      << "  --invite <code>          Claim 6-digit invite code from relay and save key\n"
      << "  --mode <auto|sln3_udp|sln3_split|sln3_turn>\n"
      << "  --port <17777>           Preferred local HTTP port\n"
      << "  --data-dir <dir>         Custom data directory\n"
      << "  --no-browser             Run local bridge & SLN-3 tunnel without opening window\n";
}

}  // namespace

int main(int argc, char** argv) {
  std::signal(SIGINT, handle_signal);
  std::signal(SIGTERM, handle_signal);
#ifdef SIGPIPE
  std::signal(SIGPIPE, SIG_IGN);
#endif

  if (!sln3::pc::init_sockets()) {
    std::cerr << "[Piligrim PC] Failed to initialize network stack\n";
    return 1;
  }

  std::filesystem::path data_dir = sln3::pc::default_data_dir();
  bool force_update = false;
  bool download_only = false;
  bool no_browser = false;
  std::string cli_server;
  std::string cli_cred;
  std::string cli_invite;
  std::string cli_mode;
  uint16_t cli_port = 0;
  std::string dl_url;
  std::filesystem::path dl_out;
  std::string dl_sha256;

  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg == "--help" || arg == "-h") {
      print_usage();
      sln3::pc::cleanup_sockets();
      return 0;
    } else if (arg == "--update") {
      force_update = true;
    } else if (arg == "--download-only") {
      download_only = true;
      force_update = true;
    } else if (arg == "--no-browser") {
      no_browser = true;
    } else if (arg == "--data-dir" && i + 1 < argc) {
      data_dir = argv[++i];
    } else if (arg == "--server" && i + 1 < argc) {
      cli_server = argv[++i];
    } else if (arg == "--cred" && i + 1 < argc) {
      cli_cred = argv[++i];
    } else if (arg == "--invite" && i + 1 < argc) {
      cli_invite = argv[++i];
    } else if (arg == "--mode" && i + 1 < argc) {
      cli_mode = argv[++i];
    } else if (arg == "--port" && i + 1 < argc) {
      cli_port = static_cast<uint16_t>(std::stoi(argv[++i]));
    } else if (arg == "--download-url" && i + 1 < argc) {
      dl_url = argv[++i];
    } else if (arg == "--out" && i + 1 < argc) {
      dl_out = argv[++i];
    } else if (arg == "--sha256" && i + 1 < argc) {
      dl_sha256 = argv[++i];
    }
  }

  if (!dl_url.empty()) {
    if (dl_out.empty()) {
      dl_out = std::filesystem::current_path() / "piligrim_download.bin";
    }
    std::cout << "[Piligrim PC] Downloading " << dl_url << " -> " << dl_out.string() << "\n";
    const auto res = sln3::pc::http_download_file(
        dl_url, dl_out, dl_sha256,
        [](uint64_t got, uint64_t total) {
          if (total > 0) {
            std::cout << "\r  " << (got / 1024) << " / " << (total / 1024) << " KB ("
                      << ((got * 100ull) / total) << "%)" << std::flush;
          }
        });
    std::cout << "\n";
    if (!res.ok) {
      std::cerr << "[Piligrim PC] Download failed: " << res.error << "\n";
      sln3::pc::cleanup_sockets();
      return 1;
    }
    std::cout << "[Piligrim PC] Download OK (" << res.bytes_downloaded
              << " bytes, sha256=" << res.sha256_hex << ")\n";
    sln3::pc::cleanup_sockets();
    return 0;
  }

  const std::filesystem::path cfg_path = data_dir / "config.ini";
  const std::filesystem::path www_dir = data_dir / "www";
  sln3::pc::PcConfig cfg = sln3::pc::load_config(cfg_path);
  cfg.data_dir = data_dir;

  if (!cli_server.empty()) cfg.server_host = cli_server;
  if (!cli_cred.empty()) cfg.cred = cli_cred;
  if (!cli_mode.empty()) cfg.route_mode = cli_mode;
  if (cli_port > 0) cfg.local_ui_port = cli_port;

  if (!cli_invite.empty()) {
    std::string inv_err;
    if (!sln3::pc::claim_invite_code(cli_invite, cfg, inv_err)) {
      std::cerr << "[Piligrim PC] Failed claiming invite " << cli_invite << ": " << inv_err << "\n";
      sln3::pc::cleanup_sockets();
      return 1;
    }
    std::cout << "[Piligrim PC] Claimed invite credential for " << cfg.server_host << "\n";
  }

  (void)sln3::pc::save_config(cfg_path, cfg);

  std::error_code ec;
  const bool has_bundle = std::filesystem::exists(www_dir / "index.html", ec);
  if (force_update || !has_bundle) {
    const std::string base_url =
        "http://" + cfg.server_host + ":" + std::to_string(cfg.download_port);
    std::string dl_status;
    if (!sln3::pc::download_and_install_bundle(base_url, data_dir, dl_status)) {
      std::cerr << "[Piligrim PC] Bundle download error: " << dl_status << "\n";
      if (!has_bundle) {
        sln3::pc::cleanup_sockets();
        return 1;
      }
      std::cerr << "[Piligrim PC] Continuing with existing cached bundle in " << www_dir.string() << "\n";
    } else {
      std::cout << "[Piligrim PC] " << dl_status << "\n";
    }
  }

  if (download_only) {
    std::cout << "[Piligrim PC] Ready in " << www_dir.string() << "\n";
    sln3::pc::cleanup_sockets();
    return 0;
  }

  sln3::pc::TunnelController tunnel(cfg);
  if (tunnel.is_sln3_ready()) {
    std::cout << "[Piligrim PC] Starting SLN-3 tunnel -> " << cfg.server_host << " (" << cfg.route_mode << ")\n";
    tunnel.start();
  } else {
    std::cout << "[Piligrim PC] No SLN-3 key saved yet; enter key or 6-digit invite in app.\n";
  }

  sln3::pc::DesktopServer server(www_dir, cfg_path, tunnel);
  uint16_t bound_port = 0;
  if (!server.start(cfg.local_ui_port, bound_port)) {
    std::cerr << "[Piligrim PC] Failed starting local UI host on port " << cfg.local_ui_port << "\n";
    tunnel.stop();
    sln3::pc::cleanup_sockets();
    return 1;
  }

  const std::string ui_url = "http://127.0.0.1:" + std::to_string(bound_port) + "/";
  std::cout << "[Piligrim PC] Unified Super-App ready at " << ui_url << "\n";

  if (!no_browser) {
    if (!sln3::pc::launch_desktop_window(ui_url, 1440, 900)) {
      std::cout << "[Piligrim PC] Open manually in browser: " << ui_url << "\n";
    }
  }

  while (!g_stop) {
    std::this_thread::sleep_for(std::chrono::milliseconds(250));
  }

  server.stop();
  tunnel.stop();
  sln3::pc::cleanup_sockets();
  return 0;
}
