#include "sln3/pc_launcher.hpp"

#include "sln3/client.hpp"
#include "sln3/crypto.hpp"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
using SockLenT = int;
using NativeSock = SOCKET;
constexpr NativeSock kInvalidSock = INVALID_SOCKET;
#else
#include <arpa/inet.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>
using SockLenT = socklen_t;
using NativeSock = int;
constexpr NativeSock kInvalidSock = -1;
#endif

namespace sln3::pc {
namespace {

namespace fs = std::filesystem;

void close_sock(NativeSock s) noexcept {
  if (s == kInvalidSock) return;
#ifdef _WIN32
  ::closesocket(s);
#else
  ::close(s);
#endif
}

int poll_sock(NativeSock s, short events, int timeout_ms) noexcept {
#ifdef _WIN32
  WSAPOLLFD pfd{};
  pfd.fd = s;
  pfd.events = events;
  return ::WSAPoll(&pfd, 1, timeout_ms);
#else
  struct pollfd pfd{};
  pfd.fd = s;
  pfd.events = events;
  return ::poll(&pfd, 1, timeout_ms);
#endif
}

std::string to_lower_ascii(std::string s) {
  for (char& c : s) {
    c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  }
  return s;
}

std::string trim_ascii(std::string s) {
  while (!s.empty() && (s.back() == '\r' || s.back() == '\n' || s.back() == ' ' || s.back() == '\t')) {
    s.pop_back();
  }
  std::size_t i = 0;
  while (i < s.size() && (s[i] == ' ' || s[i] == '\t' || s[i] == '\r' || s[i] == '\n')) {
    ++i;
  }
  return s.substr(i);
}

std::string json_escape(const std::string& in) {
  std::string out;
  out.reserve(in.size() + 8);
  for (unsigned char c : in) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          out += ' ';
        } else {
          out.push_back(static_cast<char>(c));
        }
        break;
    }
  }
  return out;
}

// Minimal JSON string field extractor (avoids bringing in nlohmann/json dependency)
std::optional<std::string> extract_json_string(const std::string& json, const std::string& key) {
  const std::string pattern = "\"" + key + "\"";
  std::size_t pos = json.find(pattern);
  if (pos == std::string::npos) return std::nullopt;
  pos = json.find(':', pos + pattern.size());
  if (pos == std::string::npos) return std::nullopt;
  ++pos;
  while (pos < json.size() && (json[pos] == ' ' || json[pos] == '\t' || json[pos] == '\n' || json[pos] == '\r')) {
    ++pos;
  }
  if (pos >= json.size() || json[pos] != '"') return std::nullopt;
  ++pos;
  std::string val;
  while (pos < json.size()) {
    char c = json[pos++];
    if (c == '\\' && pos < json.size()) {
      char esc = json[pos++];
      if (esc == 'n') val.push_back('\n');
      else if (esc == 'r') val.push_back('\r');
      else if (esc == 't') val.push_back('\t');
      else val.push_back(esc);
      continue;
    }
    if (c == '"') return val;
    val.push_back(c);
  }
  return std::nullopt;
}

bool send_all(NativeSock s, const char* data, std::size_t len) {
  std::size_t sent = 0;
  while (sent < len) {
    const int n = ::send(s, data + sent, static_cast<int>(len - sent),
#ifdef MSG_NOSIGNAL
                         MSG_NOSIGNAL
#else
                         0
#endif
    );
    if (n <= 0) return false;
    sent += static_cast<std::size_t>(n);
  }
  return true;
}

NativeSock connect_tcp(const std::string& host, uint16_t port, int timeout_ms) {
  struct addrinfo hints{};
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_STREAM;

  struct addrinfo* res = nullptr;
  const std::string port_str = std::to_string(port);
  if (::getaddrinfo(host.c_str(), port_str.c_str(), &hints, &res) != 0 || !res) {
    return kInvalidSock;
  }

  NativeSock sock = kInvalidSock;
  for (struct addrinfo* rp = res; rp != nullptr; rp = rp->ai_next) {
    sock = ::socket(rp->ai_family, rp->ai_socktype, rp->ai_protocol);
    if (sock == kInvalidSock) continue;
#ifdef SO_RCVTIMEO
#ifndef _WIN32
    struct timeval tv{};
    tv.tv_sec = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;
    ::setsockopt(sock, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    ::setsockopt(sock, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
#else
    DWORD tv = static_cast<DWORD>(timeout_ms);
    ::setsockopt(sock, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&tv), sizeof(tv));
    ::setsockopt(sock, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<const char*>(&tv), sizeof(tv));
#endif
#endif
    if (::connect(sock, rp->ai_addr, static_cast<SockLenT>(rp->ai_addrlen)) == 0) {
      break;
    }
    close_sock(sock);
    sock = kInvalidSock;
  }
  ::freeaddrinfo(res);
  return sock;
}

bool decode_chunked_body(const std::string& raw, std::string& out_decoded) {
  out_decoded.clear();
  std::size_t pos = 0;
  while (pos < raw.size()) {
    const std::size_t line_end = raw.find("\r\n", pos);
    if (line_end == std::string::npos) return false;
    std::string size_str = raw.substr(pos, line_end - pos);
    const std::size_t semi = size_str.find(';');
    if (semi != std::string::npos) size_str.resize(semi);
    size_str = trim_ascii(size_str);
    if (size_str.empty()) return false;
    std::size_t chunk_len = 0;
    try {
      chunk_len = std::stoull(size_str, nullptr, 16);
    } catch (...) {
      return false;
    }
    pos = line_end + 2;
    if (chunk_len == 0) {
      return true;
    }
    if (pos + chunk_len + 2 > raw.size()) {
      return false;
    }
    out_decoded.append(raw, pos, chunk_len);
    pos += chunk_len + 2;  // skip data + CRLF
  }
  return false;
}

uint64_t parse_octal(const uint8_t* ptr, std::size_t len) {
  uint64_t val = 0;
  for (std::size_t i = 0; i < len; ++i) {
    const char c = static_cast<char>(ptr[i]);
    if (c == '\0' || c == ' ') {
      if (val != 0) break;
      continue;
    }
    if (c < '0' || c > '7') break;
    val = (val << 3) | static_cast<uint64_t>(c - '0');
  }
  return val;
}

bool is_zero_block(const uint8_t* block) {
  for (int i = 0; i < 512; ++i) {
    if (block[i] != 0) return false;
  }
  return true;
}

std::string resolve_shell_quote(const fs::path& p) {
  std::string s = p.string();
  std::string out = "\"";
  for (char c : s) {
    if (c == '"') out += "\\\"";
    else out.push_back(c);
  }
  out.push_back('"');
  return out;
}

bool recv_exact_tcp(NativeSock s, uint8_t* dst, std::size_t len, int timeout_ms) {
  std::size_t got = 0;
  while (got < len) {
    if (poll_sock(s, POLLIN, timeout_ms) <= 0) return false;
    const int n = ::recv(s, reinterpret_cast<char*>(dst + got), static_cast<int>(len - got), 0);
    if (n <= 0) return false;
    got += static_cast<std::size_t>(n);
  }
  return true;
}

bool parse_cred_parts(const std::string& raw,
                      std::string& out_server_opt,
                      uint32_t& out_cid,
                      crypto::Bytes32& out_psk) {
  out_server_opt.clear();
  std::string cred = trim_ascii(raw);
  const auto pipe = cred.find('|');
  if (pipe != std::string::npos) {
    out_server_opt = trim_ascii(cred.substr(0, pipe));
    cred = trim_ascii(cred.substr(pipe + 1));
  }
  return wire::parse_credential(cred, out_cid, out_psk);
}

wire::TransportMode route_to_mode(const std::string& route_mode) {
  if (route_mode == "sln3_split") return wire::TransportMode::SplitStreamAnti16K;
  if (route_mode == "sln3_turn") return wire::TransportMode::TurnBridgeRelay;
  return wire::TransportMode::StealthUdpQuic;
}

uint64_t epoch_now() {
  return static_cast<uint64_t>(std::time(nullptr));
}

}  // namespace

bool init_sockets() noexcept {
#ifdef _WIN32
  WSADATA wsa{};
  return ::WSAStartup(MAKEWORD(2, 2), &wsa) == 0;
#else
  return true;
#endif
}

void cleanup_sockets() noexcept {
#ifdef _WIN32
  ::WSACleanup();
#endif
}

fs::path default_data_dir() {
#ifdef _WIN32
  const char* local_app = std::getenv("LOCALAPPDATA");
  if (local_app && *local_app) {
    return fs::path(local_app) / "Piligrim";
  }
  const char* home = std::getenv("USERPROFILE");
  return fs::path((home && *home) ? home : ".") / "Piligrim";
#elif defined(__APPLE__)
  const char* home = std::getenv("HOME");
  return fs::path((home && *home) ? home : ".") / "Library" / "Application Support" / "Piligrim";
#else
  const char* xdg = std::getenv("XDG_DATA_HOME");
  if (xdg && *xdg) {
    return fs::path(xdg) / "piligrim";
  }
  const char* home = std::getenv("HOME");
  return fs::path((home && *home) ? home : ".") / ".local" / "share" / "piligrim";
#endif
}

ParsedUrl parse_http_url(const std::string& url) {
  ParsedUrl out;
  std::string s = trim_ascii(url);
  if (s.empty()) return out;

  const std::string http_prefix = "http://";
  const std::string https_prefix = "https://";
  if (s.rfind(http_prefix, 0) == 0) {
    out.scheme = "http";
    out.port = 80;
    s = s.substr(http_prefix.size());
  } else if (s.rfind(https_prefix, 0) == 0) {
    out.scheme = "https";
    out.port = 443;
    s = s.substr(https_prefix.size());
  } else {
    out.scheme = "http";
    out.port = 80;
  }

  const std::size_t slash = s.find('/');
  std::string authority = (slash == std::string::npos) ? s : s.substr(0, slash);
  out.path = (slash == std::string::npos) ? "/" : s.substr(slash);

  const std::size_t colon = authority.rfind(':');
  if (colon != std::string::npos) {
    out.host = authority.substr(0, colon);
    try {
      const int p = std::stoi(authority.substr(colon + 1));
      if (p > 0 && p <= 65535) {
        out.port = static_cast<uint16_t>(p);
      } else {
        return {};
      }
    } catch (...) {
      return {};
    }
  } else {
    out.host = authority;
  }

  if (out.host.empty()) return {};
  out.valid = true;
  return out;
}

std::optional<fs::path> sanitize_rel_path(const fs::path& web_root, const std::string& url_path) {
  std::string clean = url_path;
  const std::size_t q = clean.find('?');
  if (q != std::string::npos) clean.resize(q);
  const std::size_t frag = clean.find('#');
  if (frag != std::string::npos) clean.resize(frag);

  if (clean.empty() || clean == "/") {
    clean = "index.html";
  } else {
    while (!clean.empty() && clean.front() == '/') clean.erase(clean.begin());
  }
  if (clean.find('\0') != std::string::npos) return std::nullopt;

  fs::path rel(clean);
  if (rel.is_absolute()) return std::nullopt;
  for (const auto& part : rel) {
    if (part == "..") return std::nullopt;
  }
  return web_root / rel;
}

std::string guess_mime_type(const fs::path& file_path) {
  const std::string ext = to_lower_ascii(file_path.extension().string());
  if (ext == ".html" || ext == ".htm") return "text/html; charset=utf-8";
  if (ext == ".js" || ext == ".mjs") return "application/javascript; charset=utf-8";
  if (ext == ".css") return "text/css; charset=utf-8";
  if (ext == ".json") return "application/json; charset=utf-8";
  if (ext == ".svg") return "image/svg+xml";
  if (ext == ".png") return "image/png";
  if (ext == ".jpg" || ext == ".jpeg") return "image/jpeg";
  if (ext == ".webp") return "image/webp";
  if (ext == ".ico") return "image/x-icon";
  if (ext == ".woff2") return "font/woff2";
  if (ext == ".wasm") return "application/wasm";
  if (ext == ".txt") return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

HttpResponse http_request(const std::string& host,
                          uint16_t port,
                          const std::string& method,
                          const std::string& path,
                          const std::string& body,
                          const std::string& content_type,
                          int timeout_ms) {
  HttpResponse resp;
  NativeSock sock = connect_tcp(host, port, timeout_ms);
  if (sock == kInvalidSock) {
    resp.error = "TCP connect failed to " + host + ":" + std::to_string(port);
    return resp;
  }

  std::ostringstream req;
  req << method << " " << (path.empty() ? "/" : path) << " HTTP/1.1\r\n"
      << "Host: " << host << ":" << port << "\r\n"
      << "User-Agent: Piligrim-PC-Cpp20/1.0\r\n"
      << "Connection: close\r\n";
  if (!body.empty()) {
    req << "Content-Type: " << content_type << "\r\n"
        << "Content-Length: " << body.size() << "\r\n";
  }
  req << "\r\n" << body;

  const std::string req_str = req.str();
  if (!send_all(sock, req_str.data(), req_str.size())) {
    close_sock(sock);
    resp.error = "Failed sending HTTP request";
    return resp;
  }

  std::string raw;
  char buf[16384];
  while (true) {
    const int n = ::recv(sock, buf, sizeof(buf), 0);
    if (n <= 0) break;
    raw.append(buf, static_cast<std::size_t>(n));
    if (raw.size() > 128ull * 1024ull * 1024ull) break;
  }
  close_sock(sock);

  const std::size_t hdr_end = raw.find("\r\n\r\n");
  if (hdr_end == std::string::npos) {
    resp.error = "Malformed HTTP response";
    return resp;
  }

  const std::string hdr_block = raw.substr(0, hdr_end);
  const std::string raw_body = raw.substr(hdr_end + 4);

  std::istringstream hss(hdr_block);
  std::string status_line;
  std::getline(hss, status_line);
  status_line = trim_ascii(status_line);
  {
    std::istringstream sls(status_line);
    std::string http_ver;
    int code = 0;
    sls >> http_ver >> code;
    resp.status_code = code;
  }

  std::string line;
  while (std::getline(hss, line)) {
    line = trim_ascii(line);
    const std::size_t colon = line.find(':');
    if (colon == std::string::npos) continue;
    const std::string name = to_lower_ascii(trim_ascii(line.substr(0, colon)));
    const std::string val = trim_ascii(line.substr(colon + 1));
    resp.headers.emplace_back(name, val);
    if (name == "content-type") resp.content_type = val;
    else if (name == "location") resp.location = val;
    else if (name == "transfer-encoding" && to_lower_ascii(val).find("chunked") != std::string::npos) {
      resp.chunked = true;
    }
  }

  if (resp.chunked) {
    if (!decode_chunked_body(raw_body, resp.body)) {
      resp.error = "Failed decoding chunked HTTP body";
      return resp;
    }
  } else {
    resp.body = raw_body;
  }
  return resp;
}

DownloadResult http_download_file(const std::string& url,
                                  const fs::path& dest_file,
                                  const std::string& expected_sha256_hex,
                                  const ProgressCallback& on_progress,
                                  int max_redirects) {
  DownloadResult result;
  std::string current_url = url;

  for (int hop = 0; hop <= max_redirects; ++hop) {
    const ParsedUrl parsed = parse_http_url(current_url);
    if (!parsed.valid) {
      result.error = "Invalid URL: " + current_url;
      return result;
    }
    if (parsed.scheme == "https") {
      result.error = "Direct TLS download requires http:// download endpoint or external proxy";
      return result;
    }

    NativeSock sock = connect_tcp(parsed.host, parsed.port, 15000);
    if (sock == kInvalidSock) {
      result.error = "Cannot reach download server " + parsed.host + ":" + std::to_string(parsed.port);
      return result;
    }

    std::ostringstream req;
    req << "GET " << parsed.path << " HTTP/1.1\r\n"
        << "Host: " << parsed.host << ":" << parsed.port << "\r\n"
        << "User-Agent: Piligrim-PC-Downloader/1.0\r\n"
        << "Connection: close\r\n\r\n";
    const std::string req_str = req.str();
    if (!send_all(sock, req_str.data(), req_str.size())) {
      close_sock(sock);
      result.error = "Failed sending download request";
      return result;
    }

    std::string header_buf;
    char buf[32768];
    std::size_t hdr_end = std::string::npos;
    while (hdr_end == std::string::npos) {
      const int n = ::recv(sock, buf, sizeof(buf), 0);
      if (n <= 0) break;
      header_buf.append(buf, static_cast<std::size_t>(n));
      hdr_end = header_buf.find("\r\n\r\n");
      if (header_buf.size() > 65536) break;
    }
    if (hdr_end == std::string::npos) {
      close_sock(sock);
      result.error = "Incomplete HTTP response headers";
      return result;
    }

    const std::string hdr_block = header_buf.substr(0, hdr_end);
    const std::string leftover = header_buf.substr(hdr_end + 4);

    int status_code = 0;
    uint64_t content_length = 0;
    bool chunked = false;
    std::string location;

    {
      std::istringstream hss(hdr_block);
      std::string status_line;
      std::getline(hss, status_line);
      std::istringstream sls(status_line);
      std::string ver;
      sls >> ver >> status_code;

      std::string line;
      while (std::getline(hss, line)) {
        line = trim_ascii(line);
        const auto c = line.find(':');
        if (c == std::string::npos) continue;
        const std::string k = to_lower_ascii(trim_ascii(line.substr(0, c)));
        const std::string v = trim_ascii(line.substr(c + 1));
        if (k == "location") location = v;
        else if (k == "content-length") {
          try { content_length = std::stoull(v); } catch (...) {}
        } else if (k == "transfer-encoding" && to_lower_ascii(v).find("chunked") != std::string::npos) {
          chunked = true;
        }
      }
    }

    if ((status_code == 301 || status_code == 302 || status_code == 307 || status_code == 308) &&
        !location.empty()) {
      close_sock(sock);
      current_url = location;
      continue;
    }
    if (status_code < 200 || status_code >= 300) {
      close_sock(sock);
      result.error = "HTTP status " + std::to_string(status_code) + " from " + current_url;
      return result;
    }

    std::error_code ec;
    fs::create_directories(dest_file.parent_path(), ec);
    const fs::path tmp_file = dest_file.string() + ".tmp";

    if (chunked) {
      std::string raw_stream = leftover;
      while (true) {
        const int n = ::recv(sock, buf, sizeof(buf), 0);
        if (n <= 0) break;
        raw_stream.append(buf, static_cast<std::size_t>(n));
        if (on_progress) on_progress(raw_stream.size(), 0);
      }
      close_sock(sock);
      std::string decoded;
      if (!decode_chunked_body(raw_stream, decoded)) {
        result.error = "Failed decoding chunked download stream";
        return result;
      }
      std::ofstream out(tmp_file, std::ios::binary | std::ios::trunc);
      if (!out) {
        result.error = "Cannot write file: " + tmp_file.string();
        return result;
      }
      out.write(decoded.data(), static_cast<std::streamsize>(decoded.size()));
      out.close();
      result.bytes_downloaded = decoded.size();
    } else {
      std::ofstream out(tmp_file, std::ios::binary | std::ios::trunc);
      if (!out) {
        close_sock(sock);
        result.error = "Cannot write file: " + tmp_file.string();
        return result;
      }
      uint64_t total_written = 0;
      if (!leftover.empty()) {
        out.write(leftover.data(), static_cast<std::streamsize>(leftover.size()));
        total_written += leftover.size();
        if (on_progress) on_progress(total_written, content_length);
      }
      while (true) {
        const int n = ::recv(sock, buf, sizeof(buf), 0);
        if (n <= 0) break;
        out.write(buf, n);
        total_written += static_cast<uint64_t>(n);
        if (on_progress) on_progress(total_written, content_length);
      }
      close_sock(sock);
      out.close();
      if (content_length > 0 && total_written < content_length) {
        fs::remove(tmp_file, ec);
        result.error = "Truncated download (" + std::to_string(total_written) + "/" +
                       std::to_string(content_length) + " bytes)";
        return result;
      }
      result.bytes_downloaded = total_written;
    }

    result.sha256_hex = file_sha256_hex(tmp_file);
    if (!expected_sha256_hex.empty()) {
      const std::string want = to_lower_ascii(trim_ascii(expected_sha256_hex));
      if (result.sha256_hex != want) {
        fs::remove(tmp_file, ec);
        result.error = "SHA-256 mismatch: expected " + want + ", got " + result.sha256_hex;
        return result;
      }
    }

    fs::rename(tmp_file, dest_file, ec);
    if (ec) {
      fs::copy_file(tmp_file, dest_file, fs::copy_options::overwrite_existing, ec);
      fs::remove(tmp_file, ec);
      if (ec) {
        result.error = "Failed finalizing file: " + ec.message();
        return result;
      }
    }
    result.ok = true;
    return result;
  }

  result.error = "Too many HTTP redirects";
  return result;
}

std::string file_sha256_hex(const fs::path& file_path) {
  std::ifstream in(file_path, std::ios::binary | std::ios::ate);
  if (!in) return {};
  const auto sz = in.tellg();
  if (sz < 0) return {};
  std::vector<uint8_t> bytes(static_cast<std::size_t>(sz));
  in.seekg(0);
  if (!bytes.empty()) {
    in.read(reinterpret_cast<char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
  }
  const auto digest = crypto::sha256(bytes);
  return crypto::to_hex(digest);
}

bool extract_ustar_archive(const fs::path& tar_file,
                           const fs::path& dest_dir,
                           std::string& out_error) {
  std::ifstream in(tar_file, std::ios::binary);
  if (!in) {
    out_error = "Cannot open tar archive: " + tar_file.string();
    return false;
  }

  std::error_code ec;
  fs::create_directories(dest_dir, ec);

  uint8_t hdr[512]{};
  while (in.read(reinterpret_cast<char*>(hdr), 512)) {
    if (is_zero_block(hdr)) break;

    std::string name(reinterpret_cast<const char*>(hdr),
                     ::strnlen(reinterpret_cast<const char*>(hdr), 100));
    std::string prefix;
    if (hdr[345] != 0) {
      prefix.assign(reinterpret_cast<const char*>(hdr + 345),
                    ::strnlen(reinterpret_cast<const char*>(hdr + 345), 155));
    }
    const std::string full_rel = prefix.empty() ? name : (prefix + "/" + name);
    const char typeflag = static_cast<char>(hdr[156]);
    const uint64_t fsize = parse_octal(hdr + 124, 12);

    const auto safe_target = sanitize_rel_path(dest_dir, full_rel);
    const uint64_t padded_blocks = (fsize + 511ull) / 512ull;

    if (!safe_target.has_value() || full_rel.empty()) {
      in.seekg(static_cast<std::streamoff>(padded_blocks * 512ull), std::ios::cur);
      continue;
    }

    if (typeflag == '5') {
      fs::create_directories(*safe_target, ec);
    } else if (typeflag == '0' || typeflag == '\0') {
      fs::create_directories(safe_target->parent_path(), ec);
      std::ofstream out(*safe_target, std::ios::binary | std::ios::trunc);
      if (!out) {
        out_error = "Cannot extract file: " + safe_target->string();
        return false;
      }
      uint64_t remaining = fsize;
      char copy_buf[8192];
      while (remaining > 0) {
        const std::size_t chunk = static_cast<std::size_t>(std::min<uint64_t>(remaining, sizeof(copy_buf)));
        in.read(copy_buf, static_cast<std::streamsize>(chunk));
        if (!in) {
          out_error = "Unexpected EOF in tar payload for " + full_rel;
          return false;
        }
        out.write(copy_buf, static_cast<std::streamsize>(chunk));
        remaining -= chunk;
      }
      const uint64_t rem_pad = (512ull - (fsize % 512ull)) % 512ull;
      if (rem_pad > 0) {
        in.seekg(static_cast<std::streamoff>(rem_pad), std::ios::cur);
      }
      continue;
    } else {
      if (padded_blocks > 0) {
        in.seekg(static_cast<std::streamoff>(padded_blocks * 512ull), std::ios::cur);
      }
    }
  }
  return true;
}

bool unpack_web_bundle(const fs::path& archive_file,
                       const fs::path& dest_www_dir,
                       std::string& out_error) {
  const std::string ext = to_lower_ascii(archive_file.extension().string());
  std::error_code ec;
  const fs::path staging = dest_www_dir.string() + ".staging";
  fs::remove_all(staging, ec);
  fs::create_directories(staging, ec);

  bool unpacked = false;
  if (ext == ".tar") {
    unpacked = extract_ustar_archive(archive_file, staging, out_error);
  } else {
    const std::string cmd =
        "tar -xzf " + resolve_shell_quote(archive_file) + " -C " + resolve_shell_quote(staging);
    const int rc = std::system(cmd.c_str());
    if (rc != 0) {
      out_error = "Failed unpacking compressed archive with system tar (exit " + std::to_string(rc) + ")";
      fs::remove_all(staging, ec);
      return false;
    }
    unpacked = true;
  }

  if (!unpacked || !fs::exists(staging / "index.html", ec)) {
    if (out_error.empty()) {
      out_error = "Bundle unpacked but index.html was not found";
    }
    fs::remove_all(staging, ec);
    return false;
  }

  fs::remove_all(dest_www_dir, ec);
  fs::rename(staging, dest_www_dir, ec);
  if (ec) {
    out_error = "Failed activating staged www directory: " + ec.message();
    return false;
  }
  return true;
}

PcConfig load_config(const fs::path& cfg_file) {
  PcConfig cfg;
  cfg.data_dir = cfg_file.parent_path();
  std::ifstream in(cfg_file);
  if (!in) return cfg;

  std::string line;
  while (std::getline(in, line)) {
    line = trim_ascii(line);
    if (line.empty() || line[0] == '#') continue;
    const auto eq = line.find('=');
    if (eq == std::string::npos) continue;
    const std::string k = trim_ascii(line.substr(0, eq));
    const std::string v = trim_ascii(line.substr(eq + 1));
    if (k == "server_host" && !v.empty()) cfg.server_host = v;
    else if (k == "cred") cfg.cred = v;
    else if (k == "route_mode" && !v.empty()) cfg.route_mode = v;
    else if (k == "vpn_udp_port") { try { cfg.vpn_udp_port = static_cast<uint16_t>(std::stoi(v)); } catch (...) {} }
    else if (k == "vpn_tcp_port") { try { cfg.vpn_tcp_port = static_cast<uint16_t>(std::stoi(v)); } catch (...) {} }
    else if (k == "relay_port") { try { cfg.relay_port = static_cast<uint16_t>(std::stoi(v)); } catch (...) {} }
    else if (k == "local_ui_port") { try { cfg.local_ui_port = static_cast<uint16_t>(std::stoi(v)); } catch (...) {} }
  }
  return cfg;
}

bool save_config(const fs::path& cfg_file, const PcConfig& cfg) {
  std::error_code ec;
  fs::create_directories(cfg_file.parent_path(), ec);
  std::ofstream out(cfg_file, std::ios::trunc);
  if (!out) return false;
  out << "server_host=" << cfg.server_host << "\n"
      << "vpn_udp_port=" << cfg.vpn_udp_port << "\n"
      << "vpn_tcp_port=" << cfg.vpn_tcp_port << "\n"
      << "relay_port=" << cfg.relay_port << "\n"
      << "local_ui_port=" << cfg.local_ui_port << "\n"
      << "route_mode=" << cfg.route_mode << "\n"
      << "cred=" << cfg.cred << "\n";
  return out.good();
}

bool download_and_install_bundle(const std::string& base_url,
                                 const fs::path& data_dir,
                                 std::string& out_status) {
  std::string base = trim_ascii(base_url);
  while (!base.empty() && base.back() == '/') base.pop_back();

  std::string expected_sha;
  const ParsedUrl sha_parsed = parse_http_url(base + "/dl/piligrim-web.tar.sha256");
  if (sha_parsed.valid) {
    const auto sha_resp = http_request(sha_parsed.host, sha_parsed.port, "GET", sha_parsed.path);
    if (sha_resp.status_code == 200) {
      std::istringstream iss(sha_resp.body);
      iss >> expected_sha;
    }
  }

  std::error_code ec;
  fs::create_directories(data_dir, ec);
  const fs::path tar_dest = data_dir / "piligrim-web.tar";
  const fs::path tgz_dest = data_dir / "piligrim-web.tar.gz";

  std::cout << "[Piligrim PC] Downloading UI bundle from " << base << "/dl/piligrim-web.tar ...\n";
  auto dl = http_download_file(
      base + "/dl/piligrim-web.tar",
      tar_dest,
      expected_sha,
      [](uint64_t got, uint64_t total) {
        if (total > 0) {
          const int pct = static_cast<int>((got * 100ull) / total);
          std::cout << "\r[Piligrim PC] Progress: " << (got / 1024) << " KB / "
                    << (total / 1024) << " KB (" << pct << "%)" << std::flush;
        }
      });

  fs::path bundle_to_unpack = tar_dest;
  if (!dl.ok) {
    // Fallback to .tar.gz if .tar is not published on server
    std::string gz_sha;
    const ParsedUrl gz_sha_url = parse_http_url(base + "/dl/piligrim-web.tar.gz.sha256");
    if (gz_sha_url.valid) {
      const auto r = http_request(gz_sha_url.host, gz_sha_url.port, "GET", gz_sha_url.path);
      if (r.status_code == 200) {
        std::istringstream iss(r.body);
        iss >> gz_sha;
      }
    }
    dl = http_download_file(base + "/dl/piligrim-web.tar.gz", tgz_dest, gz_sha);
    bundle_to_unpack = tgz_dest;
  } else {
    std::cout << "\n";
  }

  if (!dl.ok) {
    out_status = dl.error;
    return false;
  }

  std::string unpack_err;
  if (!unpack_web_bundle(bundle_to_unpack, data_dir / "www", unpack_err)) {
    out_status = unpack_err;
    return false;
  }

  out_status = "Installed " + std::to_string(dl.bytes_downloaded / 1024) + " KB (sha256=" +
               dl.sha256_hex.substr(0, 12) + "...)";
  return true;
}

bool claim_invite_code(const std::string& code, PcConfig& cfg, std::string& out_error) {
  const std::string trimmed = trim_ascii(code);
  if (trimmed.empty()) {
    out_error = "Invite code is empty";
    return false;
  }
  const std::string payload = "{\"code\":\"" + json_escape(trimmed) + "\"}";
  const auto resp = http_request(cfg.server_host, cfg.relay_port, "POST", "/invite/claim", payload);
  if (resp.status_code != 200) {
    out_error = !resp.error.empty() ? resp.error : ("Relay rejected invite (HTTP " + std::to_string(resp.status_code) + ")");
    return false;
  }
  const auto cred = extract_json_string(resp.body, "cred");
  if (!cred.has_value() || cred->empty()) {
    out_error = "Relay response did not include credential";
    return false;
  }
  std::string srv_opt;
  uint32_t cid = 0;
  crypto::Bytes32 psk{};
  if (!parse_cred_parts(*cred, srv_opt, cid, psk)) {
    out_error = "Invalid credential format returned by relay";
    return false;
  }
  if (!srv_opt.empty()) cfg.server_host = srv_opt;
  cfg.cred = std::to_string(cid) + ":" + crypto::to_hex(psk);
  return true;
}

TunnelController::TunnelController(PcConfig cfg) : cfg_(std::move(cfg)) {}

TunnelController::~TunnelController() {
  stop();
}

void TunnelController::update_config(const PcConfig& cfg) {
  std::lock_guard<std::mutex> lk(mu_);
  cfg_ = cfg;
}

PcConfig TunnelController::get_config() const {
  std::lock_guard<std::mutex> lk(mu_);
  return cfg_;
}

bool TunnelController::is_sln3_ready() const {
  std::lock_guard<std::mutex> lk(mu_);
  std::string srv;
  uint32_t cid = 0;
  crypto::Bytes32 psk{};
  return parse_cred_parts(cfg_.cred, srv, cid, psk);
}

std::string TunnelController::status_string() const {
  std::lock_guard<std::mutex> lk(mu_);
  return status_;
}

bool TunnelController::is_connected() const {
  return connected_.load();
}

std::string TunnelController::virtual_ip() const {
  std::lock_guard<std::mutex> lk(mu_);
  return vip_;
}

void TunnelController::start() {
  stop();
  {
    std::lock_guard<std::mutex> lk(mu_);
    std::string srv;
    uint32_t cid = 0;
    crypto::Bytes32 psk{};
    if (!parse_cred_parts(cfg_.cred, srv, cid, psk)) {
      status_ = "ERROR: NO SLN-3 KEY";
      connected_ = false;
      return;
    }
    if (!srv.empty()) cfg_.server_host = srv;
    status_ = "CONNECTING...";
    vip_.clear();
  }
  running_ = true;
  const uint64_t gen = ++generation_;
  worker_ = std::thread(&TunnelController::worker_loop, this, gen);
}

void TunnelController::stop() {
  running_ = false;
  ++generation_;
  if (worker_.joinable()) {
    worker_.join();
  }
  connected_ = false;
  std::lock_guard<std::mutex> lk(mu_);
  vip_.clear();
  status_ = "DISCONNECTED";
}

void TunnelController::toggle() {
  if (running_.load() || connected_.load()) {
    stop();
  } else {
    start();
  }
}

void TunnelController::worker_loop(uint64_t generation) {
  while (running_.load() && generation_.load() == generation) {
    PcConfig snap;
    std::string srv_opt;
    uint32_t cid = 0;
    crypto::Bytes32 psk{};
    {
      std::lock_guard<std::mutex> lk(mu_);
      snap = cfg_;
      if (!parse_cred_parts(snap.cred, srv_opt, cid, psk)) {
        status_ = "ERROR: INVALID KEY";
        connected_ = false;
        running_ = false;
        return;
      }
      if (!srv_opt.empty()) snap.server_host = srv_opt;
      status_ = "CONNECTING...";
    }

    client::ClientConfig cli_cfg;
    cli_cfg.client_id = cid;
    cli_cfg.psk = psk;
    cli_cfg.mode = route_to_mode(snap.route_mode);
    cli_cfg.turn_wrap = (cli_cfg.mode == wire::TransportMode::TurnBridgeRelay);
    client::ClientSession session(cli_cfg);

    const bool use_tcp = (cli_cfg.mode == wire::TransportMode::SplitStreamAnti16K);
    if (use_tcp) {
      NativeSock sock = connect_tcp(snap.server_host, snap.vpn_tcp_port, 5000);
      if (sock != kInvalidSock) {
        const auto hello = session.build_client_hello(epoch_now());
        if (hello.has_value()) {
          uint8_t lh[2] = {uint8_t((hello->size() >> 8) & 0xffu), uint8_t(hello->size() & 0xffu)};
          if (send_all(sock, reinterpret_cast<const char*>(lh), 2) &&
              send_all(sock, reinterpret_cast<const char*>(hello->data()), hello->size())) {
            uint8_t rh[2]{};
            if (recv_exact_tcp(sock, rh, 2, 4000)) {
              const uint16_t rlen = static_cast<uint16_t>((uint16_t(rh[0]) << 8) | uint16_t(rh[1]));
              if (rlen > 0 && rlen <= 16384) {
                std::vector<uint8_t> resp_pkt(rlen);
                if (recv_exact_tcp(sock, resp_pkt.data(), rlen, 4000) &&
                    session.process_server_hello(resp_pkt, epoch_now())) {
                  connected_ = true;
                  {
                    std::lock_guard<std::mutex> lk(mu_);
                    vip_ = session.assigned_vip_string();
                    status_ = "CONNECTED · SLN-3 (" + vip_ + ")";
                  }
                  uint64_t last_ka = epoch_now();
                  while (running_.load() && generation_.load() == generation) {
                    const uint64_t now = epoch_now();
                    if (now - last_ka >= 12) {
                      const auto ka = session.seal_keepalive();
                      uint8_t kh[2] = {uint8_t((ka.size() >> 8) & 0xffu), uint8_t(ka.size() & 0xffu)};
                      if (!send_all(sock, reinterpret_cast<const char*>(kh), 2) ||
                          !send_all(sock, reinterpret_cast<const char*>(ka.data()), ka.size())) {
                        break;
                      }
                      last_ka = now;
                    }
                    if (poll_sock(sock, POLLIN, 500) > 0) {
                      uint8_t nh[2]{};
                      if (!recv_exact_tcp(sock, nh, 2, 1000)) break;
                      const uint16_t sz = static_cast<uint16_t>((uint16_t(nh[0]) << 8) | uint16_t(nh[1]));
                      if (sz == 0 || sz > 16384) break;
                      std::vector<uint8_t> in_buf(sz);
                      if (!recv_exact_tcp(sock, in_buf.data(), sz, 2000)) break;
                      wire::DecodedPacket pkt;
                      (void)session.open_inbound(in_buf, pkt);
                    }
                  }
                }
              }
            }
          }
        }
        close_sock(sock);
      }
    } else {
      // UDP Stealth QUIC or TURN-wrapped UDP 9443
      NativeSock sock = ::socket(AF_INET, SOCK_DGRAM, 0);
      if (sock != kInvalidSock) {
        sockaddr_in srv_sa{};
        srv_sa.sin_family = AF_INET;
        srv_sa.sin_port = htons(snap.vpn_udp_port);
        if (::inet_pton(AF_INET, snap.server_host.c_str(), &srv_sa.sin_addr) == 1) {
          const auto hello = session.build_client_hello(epoch_now());
          if (hello.has_value()) {
            (void)::sendto(sock, reinterpret_cast<const char*>(hello->data()),
                           static_cast<int>(hello->size()), 0,
                           reinterpret_cast<const sockaddr*>(&srv_sa), sizeof(srv_sa));
            if (poll_sock(sock, POLLIN, 3500) > 0) {
              std::vector<uint8_t> rbuf(4096);
              const int rn = ::recv(sock, reinterpret_cast<char*>(rbuf.data()),
                                    static_cast<int>(rbuf.size()), 0);
              if (rn > 0 &&
                  session.process_server_hello(
                      std::span<const uint8_t>(rbuf.data(), static_cast<std::size_t>(rn)),
                      epoch_now())) {
                connected_ = true;
                {
                  std::lock_guard<std::mutex> lk(mu_);
                  vip_ = session.assigned_vip_string();
                  status_ = "CONNECTED · SLN-3 (" + vip_ + ")";
                }
                uint64_t last_ka = epoch_now();
                while (running_.load() && generation_.load() == generation) {
                  const uint64_t now = epoch_now();
                  if (now - last_ka >= 12) {
                    const auto ka = session.seal_keepalive();
                    (void)::sendto(sock, reinterpret_cast<const char*>(ka.data()),
                                   static_cast<int>(ka.size()), 0,
                                   reinterpret_cast<const sockaddr*>(&srv_sa), sizeof(srv_sa));
                    last_ka = now;
                  }
                  if (poll_sock(sock, POLLIN, 500) > 0) {
                    const int dn = ::recv(sock, reinterpret_cast<char*>(rbuf.data()),
                                          static_cast<int>(rbuf.size()), 0);
                    if (dn > 0) {
                      wire::DecodedPacket pkt;
                      (void)session.open_inbound(
                          std::span<const uint8_t>(rbuf.data(), static_cast<std::size_t>(dn)), pkt);
                    }
                  }
                }
                const auto bye = session.seal_disconnect();
                (void)::sendto(sock, reinterpret_cast<const char*>(bye.data()),
                               static_cast<int>(bye.size()), 0,
                               reinterpret_cast<const sockaddr*>(&srv_sa), sizeof(srv_sa));
              }
            }
          }
        }
        close_sock(sock);
      }
    }

    connected_ = false;
    if (running_.load() && generation_.load() == generation) {
      std::lock_guard<std::mutex> lk(mu_);
      status_ = "RECONNECTING · SLN-3";
      std::this_thread::sleep_for(std::chrono::seconds(2));
    }
  }
}

DesktopServer::DesktopServer(fs::path www_dir, fs::path config_path, TunnelController& tunnel)
    : www_dir_(std::move(www_dir)),
      config_path_(std::move(config_path)),
      tunnel_(tunnel) {}

DesktopServer::~DesktopServer() {
  stop();
}

bool DesktopServer::start(uint16_t preferred_port, uint16_t& out_bound_port) {
  stop();
  stop_ = false;
  NativeSock s = ::socket(AF_INET, SOCK_STREAM, 0);
  if (s == kInvalidSock) return false;
  int reuse = 1;
  ::setsockopt(s, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&reuse), sizeof(reuse));

  bool bound = false;
  for (uint16_t p = preferred_port; p < preferred_port + 20; ++p) {
    sockaddr_in sa{};
    sa.sin_family = AF_INET;
    sa.sin_port = htons(p);
    ::inet_pton(AF_INET, "127.0.0.1", &sa.sin_addr);
    if (::bind(s, reinterpret_cast<sockaddr*>(&sa), sizeof(sa)) == 0 && ::listen(s, 64) == 0) {
      bound_port_ = p;
      out_bound_port = p;
      bound = true;
      break;
    }
  }
  if (!bound) {
    close_sock(s);
    return false;
  }

  listen_sock_ = static_cast<intptr_t>(s);
  accept_thread_ = std::thread(&DesktopServer::accept_loop, this);
  return true;
}

void DesktopServer::stop() {
  stop_ = true;
  if (listen_sock_ != static_cast<intptr_t>(kInvalidSock)) {
    close_sock(static_cast<NativeSock>(listen_sock_));
    listen_sock_ = static_cast<intptr_t>(kInvalidSock);
  }
  if (accept_thread_.joinable()) {
    accept_thread_.join();
  }
}

void DesktopServer::accept_loop() {
  NativeSock ls = static_cast<NativeSock>(listen_sock_);
  while (!stop_.load()) {
    if (poll_sock(ls, POLLIN, 300) <= 0) continue;
    sockaddr_in cli{};
    SockLenT clen = sizeof(cli);
    NativeSock cs = ::accept(ls, reinterpret_cast<sockaddr*>(&cli), &clen);
    if (cs != kInvalidSock) {
      std::thread(&DesktopServer::handle_client, this, static_cast<intptr_t>(cs)).detach();
    }
  }
}

std::string DesktopServer::inject_desktop_bridge(std::string html) const {
  static constexpr char kShim[] =
      "<script>"
      "(function(){"
      "var st='DISCONNECTED',ready=false;"
      "function poll(){fetch('/native/status').then(function(r){return r.json();}).then(function(d){"
      "st=d.status||'DISCONNECTED';ready=!!d.sln3Ready;"
      "if(typeof window.syncVpnStatus==='function')window.syncVpnStatus(st);"
      "}).catch(function(){});}"
      "window.PiligrimNative={"
      "toggleVpn:function(){fetch('/native/toggle',{method:'POST'}).then(function(){setTimeout(poll,150);});},"
      "haptic:function(){},"
      "getStatus:function(){return st;},"
      "isSln3Ready:function(){return ready;},"
      "setRouteMode:function(m){fetch('/native/route',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:m})});},"
      "setSln3Config:function(c,s){fetch('/native/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cred:c,server:s})}).then(function(){poll();});}"
      "};"
      "poll();setInterval(poll,1200);"
      "})();"
      "</script></head>";
  const auto pos = html.find("</head>");
  if (pos != std::string::npos) {
    html.replace(pos, 7, kShim);
  }
  return html;
}

void DesktopServer::handle_client(intptr_t client_sock_val) {
  NativeSock sock = static_cast<NativeSock>(client_sock_val);
  std::string raw;
  char buf[8192];
  std::size_t hdr_end = std::string::npos;
  while (hdr_end == std::string::npos) {
    if (poll_sock(sock, POLLIN, 5000) <= 0) break;
    const int n = ::recv(sock, buf, sizeof(buf), 0);
    if (n <= 0) break;
    raw.append(buf, static_cast<std::size_t>(n));
    hdr_end = raw.find("\r\n\r\n");
    if (raw.size() > 65536) break;
  }
  if (hdr_end == std::string::npos) {
    close_sock(sock);
    return;
  }

  std::string method, req_path;
  std::size_t content_len = 0;
  std::string content_type = "application/json";
  {
    std::istringstream hss(raw.substr(0, hdr_end));
    std::string req_line;
    std::getline(hss, req_line);
    std::istringstream rls(req_line);
    rls >> method >> req_path;
    std::string line;
    while (std::getline(hss, line)) {
      line = trim_ascii(line);
      const auto c = line.find(':');
      if (c == std::string::npos) continue;
      const std::string k = to_lower_ascii(trim_ascii(line.substr(0, c)));
      const std::string v = trim_ascii(line.substr(c + 1));
      if (k == "content-length") {
        try { content_len = std::stoull(v); } catch (...) {}
      } else if (k == "content-type") {
        content_type = v;
      }
    }
  }

  std::string body = raw.substr(hdr_end + 4);
  while (body.size() < content_len && body.size() < 4ull * 1024ull * 1024ull) {
    if (poll_sock(sock, POLLIN, 3000) <= 0) break;
    const int n = ::recv(sock, buf, sizeof(buf), 0);
    if (n <= 0) break;
    body.append(buf, static_cast<std::size_t>(n));
  }
  if (body.size() > content_len && content_len > 0) body.resize(content_len);

  auto send_http = [&](int code, const std::string& ctype, const std::string& payload) {
    std::ostringstream oss;
    oss << "HTTP/1.1 " << code << (code == 200 ? " OK" : " Bad Request") << "\r\n"
        << "Content-Type: " << ctype << "\r\n"
        << "Content-Length: " << payload.size() << "\r\n"
        << "Cache-Control: no-store\r\n"
        << "Connection: close\r\n\r\n";
    const std::string h = oss.str();
    (void)send_all(sock, h.data(), h.size());
    if (!payload.empty() && method != "HEAD") {
      (void)send_all(sock, payload.data(), payload.size());
    }
  };

  if (req_path == "/native/status") {
    const auto cfg = tunnel_.get_config();
    std::ostringstream j;
    j << "{\"status\":\"" << json_escape(tunnel_.status_string()) << "\","
      << "\"connected\":" << (tunnel_.is_connected() ? "true" : "false") << ","
      << "\"sln3Ready\":" << (tunnel_.is_sln3_ready() ? "true" : "false") << ","
      << "\"vip\":\"" << json_escape(tunnel_.virtual_ip()) << "\","
      << "\"mode\":\"" << json_escape(cfg.route_mode) << "\","
      << "\"server\":\"" << json_escape(cfg.server_host) << "\","
      << "\"platform\":\"pc-cpp20\"}";
    send_http(200, "application/json; charset=utf-8", j.str());
    close_sock(sock);
    return;
  }

  if (req_path == "/native/toggle" && method == "POST") {
    tunnel_.toggle();
    send_http(200, "application/json; charset=utf-8", "{\"ok\":true}");
    close_sock(sock);
    return;
  }

  if (req_path == "/native/route" && method == "POST") {
    if (const auto m = extract_json_string(body, "mode")) {
      auto cfg = tunnel_.get_config();
      cfg.route_mode = *m;
      (void)save_config(config_path_, cfg);
      tunnel_.update_config(cfg);
    }
    send_http(200, "application/json; charset=utf-8", "{\"ok\":true}");
    close_sock(sock);
    return;
  }

  if (req_path == "/native/config" && method == "POST") {
    auto cfg = tunnel_.get_config();
    if (const auto c = extract_json_string(body, "cred")) cfg.cred = *c;
    if (const auto s = extract_json_string(body, "server"); s.has_value() && !s->empty()) {
      cfg.server_host = *s;
    }
    (void)save_config(config_path_, cfg);
    tunnel_.update_config(cfg);
    send_http(200, "application/json; charset=utf-8", "{\"ok\":true}");
    close_sock(sock);
    return;
  }

  if (req_path == "/native/claim-invite" && method == "POST") {
    auto cfg = tunnel_.get_config();
    const auto code = extract_json_string(body, "code").value_or("");
    std::string err;
    if (claim_invite_code(code, cfg, err)) {
      (void)save_config(config_path_, cfg);
      tunnel_.update_config(cfg);
      send_http(200, "application/json; charset=utf-8", "{\"ok\":true}");
    } else {
      send_http(400, "application/json; charset=utf-8",
                "{\"ok\":false,\"error\":\"" + json_escape(err) + "\"}");
    }
    close_sock(sock);
    return;
  }

  if (req_path == "/native/update" && method == "POST") {
    const auto cfg = tunnel_.get_config();
    std::string status;
    const bool ok = download_and_install_bundle(
        "http://" + cfg.server_host + ":" + std::to_string(cfg.download_port),
        www_dir_.parent_path(),
        status);
    send_http(ok ? 200 : 500, "application/json; charset=utf-8",
              std::string("{\"ok\":") + (ok ? "true" : "false") +
                  ",\"message\":\"" + json_escape(status) + "\"}");
    close_sock(sock);
    return;
  }

  if (req_path.rfind("/relay/", 0) == 0) {
    const auto cfg = tunnel_.get_config();
    const std::string relay_path = req_path.substr(6);  // keeps leading '/'
    const auto up = http_request(cfg.server_host, cfg.relay_port, method, relay_path, body, content_type);
    if (up.status_code == 0) {
      send_http(502, "application/json; charset=utf-8",
                "{\"ok\":false,\"error\":\"" + json_escape(up.error) + "\"}");
    } else {
      send_http(up.status_code,
                up.content_type.empty() ? "application/json; charset=utf-8" : up.content_type,
                up.body);
    }
    close_sock(sock);
    return;
  }

  std::optional<fs::path> target = sanitize_rel_path(www_dir_, req_path);
  std::error_code ec;
  if (!target.has_value() || !fs::exists(*target, ec) || fs::is_directory(*target, ec)) {
    target = www_dir_ / "index.html";
  }

  std::ifstream in(*target, std::ios::binary | std::ios::ate);
  if (!in) {
    send_http(404, "text/plain; charset=utf-8", "Piligrim UI bundle not installed. Run --download first.");
    close_sock(sock);
    return;
  }
  const auto sz = in.tellg();
  std::string content(static_cast<std::size_t>(std::max<std::streamoff>(0, sz)), '\0');
  in.seekg(0);
  if (!content.empty()) in.read(content.data(), static_cast<std::streamsize>(content.size()));

  const std::string mime = guess_mime_type(*target);
  if (target->filename() == "index.html") {
    content = inject_desktop_bridge(std::move(content));
  }
  send_http(200, mime, content);
  close_sock(sock);
}

bool launch_desktop_window(const std::string& url, uint16_t width, uint16_t height) {
#ifdef _WIN32
  const std::string args = "--app=" + url + " --window-size=" + std::to_string(width) + "," + std::to_string(height);
  const char* browsers[] = {"msedge.exe", "chrome.exe", "brave.exe", "browser.exe"};
  for (const char* b : browsers) {
    HINSTANCE h = ::ShellExecuteA(nullptr, "open", b, args.c_str(), nullptr, SW_SHOWNORMAL);
    if (reinterpret_cast<intptr_t>(h) > 32) return true;
  }
  HINSTANCE h = ::ShellExecuteA(nullptr, "open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
  return reinterpret_cast<intptr_t>(h) > 32;
#elif defined(__APPLE__)
  const std::string geom = "--window-size=" + std::to_string(width) + "," + std::to_string(height);
  const char* mac_apps[] = {
      "/Applications/Google Chrome.app",
      "/Applications/Microsoft Edge.app",
      "/Applications/Brave Browser.app"};
  for (const char* app : mac_apps) {
    std::error_code ec;
    if (fs::exists(app, ec)) {
      const std::string cmd = std::string("open -na \"") + app + "\" --args --app=" + url + " " + geom + " >/dev/null 2>&1 &";
      return std::system(cmd.c_str()) == 0;
    }
  }
  const std::string fallback = "open " + url + " >/dev/null 2>&1 &";
  return std::system(fallback.c_str()) == 0;
#else
  const std::string geom = "--window-size=" + std::to_string(width) + "," + std::to_string(height);
  const char* candidates[] = {
      "microsoft-edge", "google-chrome", "chromium", "chromium-browser", "brave-browser", "yandex-browser"};
  for (const char* bin : candidates) {
    const std::string check = std::string("command -v ") + bin + " >/dev/null 2>&1";
    if (std::system(check.c_str()) == 0) {
      const std::string cmd = std::string(bin) + " --app=" + url + " " + geom + " >/dev/null 2>&1 &";
      return std::system(cmd.c_str()) == 0;
    }
  }
  const std::string fallback = "xdg-open " + url + " >/dev/null 2>&1 &";
  return std::system(fallback.c_str()) == 0;
#endif
}

}  // namespace sln3::pc
