#pragma once

#include "sln3/wire.hpp"

#include <atomic>
#include <cstdint>
#include <filesystem>
#include <functional>
#include <mutex>
#include <optional>
#include <string>
#include <thread>
#include <utility>
#include <vector>

namespace sln3::pc {

struct ParsedUrl {
  bool valid = false;
  std::string scheme = "http";
  std::string host;
  uint16_t port = 80;
  std::string path = "/";
};

struct HttpResponse {
  int status_code = 0;
  std::string content_type;
  std::string location;
  bool chunked = false;
  std::vector<std::pair<std::string, std::string>> headers;
  std::string body;
  std::string error;
};

struct DownloadResult {
  bool ok = false;
  uint64_t bytes_downloaded = 0;
  std::string sha256_hex;
  std::string error;
};

struct PcConfig {
  std::string server_host = "37.18.102.64";
  uint16_t vpn_udp_port = 9443;
  uint16_t vpn_tcp_port = 8444;
  uint16_t relay_port = 8095;
  uint16_t download_port = 80;
  uint16_t local_ui_port = 17777;
  std::string cred;          // "client_id:64hex_psk"
  std::string route_mode = "auto";  // auto | sln3_udp | sln3_split | sln3_turn
  std::filesystem::path data_dir;
};

using ProgressCallback = std::function<void(uint64_t received, uint64_t total)>;

// Platform socket init/cleanup (Winsock2 on Windows, no-op on POSIX)
bool init_sockets() noexcept;
void cleanup_sockets() noexcept;

// Resolves %LOCALAPPDATA%\Piligrim (Windows) or ~/.local/share/piligrim (Linux/macOS)
std::filesystem::path default_data_dir();

// Parses http://host[:port]/path URLs cleanly
ParsedUrl parse_http_url(const std::string& url);

// Sanitizes a URL request path under web_root (blocks `..` traversal)
std::optional<std::filesystem::path> sanitize_rel_path(
    const std::filesystem::path& web_root,
    const std::string& url_path);

// Maps file extension to HTTP Content-Type
std::string guess_mime_type(const std::filesystem::path& file_path);

// Performs a synchronous HTTP/1.1 request (supports Content-Length & chunked encoding)
HttpResponse http_request(const std::string& host,
                          uint16_t port,
                          const std::string& method,
                          const std::string& path,
                          const std::string& body = {},
                          const std::string& content_type = "application/json",
                          int timeout_ms = 12000);

// Streams a file download to disk with live progress + SHA-256 verification
DownloadResult http_download_file(const std::string& url,
                                  const std::filesystem::path& dest_file,
                                  const std::string& expected_sha256_hex = {},
                                  const ProgressCallback& on_progress = nullptr,
                                  int max_redirects = 4);

// Pure C++20 POSIX USTAR `.tar` extractor (zero external tools required for `.tar` bundles)
bool extract_ustar_archive(const std::filesystem::path& tar_file,
                           const std::filesystem::path& dest_dir,
                           std::string& out_error);

// Unpacks either uncompressed `.tar` (via C++20 USTAR) or `.tar.gz` (via native tar)
bool unpack_web_bundle(const std::filesystem::path& archive_file,
                       const std::filesystem::path& dest_www_dir,
                       std::string& out_error);

// Computes SHA-256 hex digest of an on-disk file
std::string file_sha256_hex(const std::filesystem::path& file_path);

// Reads / writes key=value PcConfig INI file cleanly
PcConfig load_config(const std::filesystem::path& cfg_file);
bool save_config(const std::filesystem::path& cfg_file, const PcConfig& cfg);

// Downloads web bundle (`piligrim-web.tar` or `.tar.gz`) + `.sha256`, verifies, and installs to data_dir/www
bool download_and_install_bundle(const std::string& base_url,
                                 const std::filesystem::path& data_dir,
                                 std::string& out_status);

// Claims a 6-digit invite code from relay `/invite/claim` and stores credential into cfg
bool claim_invite_code(const std::string& code, PcConfig& cfg, std::string& out_error);

// Background SLN-3 v3 client tunnel manager (handshakes with server_host and maintains live session)
class TunnelController {
 public:
  explicit TunnelController(PcConfig cfg);
  ~TunnelController();

  void update_config(const PcConfig& cfg);
  PcConfig get_config() const;

  void start();
  void stop();
  void toggle();

  // Android-compatible status string ("CONNECTED · SLN-3 (...)" / "CONNECTING..." / "DISCONNECTED")
  std::string status_string() const;
  bool is_connected() const;
  bool is_sln3_ready() const;
  std::string virtual_ip() const;

 private:
  void worker_loop(uint64_t generation);

  mutable std::mutex mu_;
  PcConfig cfg_;
  std::atomic<bool> running_{false};
  std::atomic<bool> connected_{false};
  std::atomic<uint64_t> generation_{0};
  std::string status_ = "DISCONNECTED";
  std::string vip_;
  std::thread worker_;
};

// Local Secure-Context HTTP/1.1 desktop server (serves `www/`, `/native/*`, and `/relay/*` proxy)
class DesktopServer {
 public:
  DesktopServer(std::filesystem::path www_dir,
                std::filesystem::path config_path,
                TunnelController& tunnel);
  ~DesktopServer();

  bool start(uint16_t preferred_port, uint16_t& out_bound_port);
  void stop();
  uint16_t bound_port() const noexcept { return bound_port_; }

 private:
  void accept_loop();
  void handle_client(intptr_t client_sock);
  std::string inject_desktop_bridge(std::string html) const;

  std::filesystem::path www_dir_;
  std::filesystem::path config_path_;
  TunnelController& tunnel_;
  std::atomic<bool> stop_{false};
  intptr_t listen_sock_ = -1;
  uint16_t bound_port_ = 0;
  std::thread accept_thread_;
};

// Launches Edge / Chrome / Chromium / Brave / default browser in landscape desktop app mode
bool launch_desktop_window(const std::string& url, uint16_t width = 1440, uint16_t height = 900);

}  // namespace sln3::pc
