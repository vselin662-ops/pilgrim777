#include "nagrani/contact_hasher.hpp"
#include "nagrani/protocol.hpp"
#include "nagrani/relay_engine.hpp"

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <csignal>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <optional>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

namespace {

std::atomic<bool> g_running{true};

void handle_signal(int) {
  g_running.store(false);
}

std::string json_escape(std::string_view input) {
  std::string out;
  out.reserve(input.size() + 8u);
  for (const unsigned char c : input) {
    switch (c) {
      case '"':
        out += "\\\"";
        break;
      case '\\':
        out += "\\\\";
        break;
      case '\b':
        out += "\\b";
        break;
      case '\f':
        out += "\\f";
        break;
      case '\n':
        out += "\\n";
        break;
      case '\r':
        out += "\\r";
        break;
      case '\t':
        out += "\\t";
        break;
      default:
        if (c < 0x20u) {
          out += ' ';
        } else {
          out.push_back(static_cast<char>(c));
        }
    }
  }
  return out;
}

std::string json_string_field(std::string_view body, std::string_view key) {
  const std::string needle = "\"" + std::string(key) + "\"";
  std::size_t pos = body.find(needle);
  if (pos == std::string_view::npos) return {};
  pos = body.find(':', pos + needle.size());
  if (pos == std::string_view::npos) return {};
  pos = body.find('"', pos + 1u);
  if (pos == std::string_view::npos) return {};
  ++pos;
  std::string out;
  while (pos < body.size()) {
    const char ch = body[pos++];
    if (ch == '"') break;
    if (ch == '\\' && pos < body.size()) {
      const char esc = body[pos++];
      switch (esc) {
        case 'n': out.push_back('\n'); break;
        case 'r': out.push_back('\r'); break;
        case 't': out.push_back('\t'); break;
        default: out.push_back(esc); break;
      }
    } else {
      out.push_back(ch);
    }
  }
  return out;
}

std::vector<std::string> json_string_array(std::string_view body, std::string_view key) {
  std::vector<std::string> items;
  const std::string needle = "\"" + std::string(key) + "\"";
  std::size_t pos = body.find(needle);
  if (pos == std::string_view::npos) return items;
  pos = body.find('[', pos + needle.size());
  if (pos == std::string_view::npos) return items;
  const std::size_t end = body.find(']', pos);
  if (end == std::string_view::npos) return items;

  std::size_t cur = pos + 1u;
  while (cur < end) {
    const std::size_t q1 = body.find('"', cur);
    if (q1 == std::string_view::npos || q1 >= end) break;
    const std::size_t q2 = body.find('"', q1 + 1u);
    if (q2 == std::string_view::npos || q2 > end) break;
    items.emplace_back(body.substr(q1 + 1u, q2 - q1 - 1u));
    cur = q2 + 1u;
  }
  return items;
}

std::string serialize_profile(const nagrani::UserProfile& u) {
  std::ostringstream os;
  os << "{\"uid\":\"" << json_escape(u.uid) << "\","
     << "\"handle\":\"" << json_escape(u.handle) << "\","
     << "\"phone_hash\":\"" << json_escape(u.phone_hash) << "\","
     << "\"name\":\"" << json_escape(u.name) << "\","
     << "\"avatar\":\"" << json_escape(u.avatar) << "\","
     << "\"city\":\"" << json_escape(u.city) << "\","
     << "\"church_id\":\"" << json_escape(u.church_id) << "\","
     << "\"ministry\":\"" << json_escape(u.ministry) << "\","
     << "\"trust\":\"ACTIVE\"}";
  return os.str();
}

std::string query_param(std::string_view query, std::string_view name) {
  std::size_t start = 0;
  while (start < query.size()) {
    std::size_t amp = query.find('&', start);
    if (amp == std::string_view::npos) amp = query.size();
    const std::string_view pair = query.substr(start, amp - start);
    if (const std::size_t eq = pair.find('='); eq != std::string_view::npos) {
      if (pair.substr(0, eq) == name) {
        return std::string(pair.substr(eq + 1u));
      }
    }
    start = amp + 1u;
  }
  return {};
}

void send_http(int fd, int status, std::string_view status_text, std::string_view body) {
  std::ostringstream hdr;
  hdr << "HTTP/1.1 " << status << ' ' << status_text << "\r\n"
      << "Content-Type: application/json; charset=utf-8\r\n"
      << "Access-Control-Allow-Origin: *\r\n"
      << "Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\n"
      << "Access-Control-Allow-Headers: Content-Type, Authorization\r\n"
      << "Content-Length: " << body.size() << "\r\n"
      << "Connection: close\r\n\r\n";
  const std::string response = hdr.str() + std::string(body);
  ::send(fd, response.data(), response.size(), 0);
}

void handle_client(int client_fd, nagrani::RelayEngine& engine) {
  std::string raw;
  char buf[8192];
  std::size_t content_len = 0;
  std::size_t header_end = std::string::npos;

  while (true) {
    const ssize_t n = ::recv(client_fd, buf, sizeof(buf), 0);
    if (n <= 0) break;
    raw.append(buf, static_cast<std::size_t>(n));
    if (header_end == std::string::npos) {
      header_end = raw.find("\r\n\r\n");
      if (header_end != std::string::npos) {
        const std::string_view hdrs(raw.data(), header_end);
        if (const auto cl = hdrs.find("Content-Length:"); cl != std::string_view::npos) {
          content_len = static_cast<std::size_t>(std::strtoull(hdrs.data() + cl + 15, nullptr, 10));
        } else if (const auto cl2 = hdrs.find("content-length:"); cl2 != std::string_view::npos) {
          content_len = static_cast<std::size_t>(std::strtoull(hdrs.data() + cl2 + 15, nullptr, 10));
        }
      }
    }
    if (header_end != std::string::npos && raw.size() >= header_end + 4u + content_len) {
      break;
    }
    if (raw.size() > 2u * 1024u * 1024u) break;
  }

  if (header_end == std::string::npos) {
    ::close(client_fd);
    return;
  }

  const std::string_view first_line_end_view(raw.data(), header_end);
  const std::size_t line_end = first_line_end_view.find("\r\n");
  const std::string_view request_line = first_line_end_view.substr(0, line_end);
  const std::size_t sp1 = request_line.find(' ');
  const std::size_t sp2 = request_line.find(' ', sp1 + 1u);
  if (sp1 == std::string_view::npos || sp2 == std::string_view::npos) {
    send_http(client_fd, 400, "Bad Request", "{\"ok\":false}");
    ::close(client_fd);
    return;
  }

  const std::string_view method = request_line.substr(0, sp1);
  const std::string_view target = request_line.substr(sp1 + 1u, sp2 - sp1 - 1u);
  const std::size_t qpos = target.find('?');
  const std::string_view path = (qpos == std::string_view::npos) ? target : target.substr(0, qpos);
  const std::string_view query = (qpos == std::string_view::npos) ? std::string_view{} : target.substr(qpos + 1u);
  const std::string_view body(raw.data() + header_end + 4u,
                              std::min(content_len, raw.size() - header_end - 4u));

  if (method == "OPTIONS") {
    send_http(client_fd, 204, "No Content", "");
  } else if (method == "GET" && path == "/health") {
    send_http(client_fd, 200, "OK",
              "{\"ok\":true,\"service\":\"nagrani-cpp20-relay\",\"tariff_rub\":400}");
  } else if (method == "POST" && path == "/profile") {
    nagrani::UserProfile u;
    u.uid = json_string_field(body, "uid");
    u.handle = json_string_field(body, "handle");
    u.phone_hash = json_string_field(body, "phone_hash");
    u.name = json_string_field(body, "name");
    u.avatar = json_string_field(body, "avatar");
    u.city = json_string_field(body, "city");
    u.church_id = json_string_field(body, "church_id");
    u.ministry = json_string_field(body, "ministry");
    if (u.uid.empty()) {
      send_http(client_fd, 400, "Bad Request", "{\"ok\":false,\"error\":\"missing_uid\"}");
    } else {
      engine.upsert_profile(std::move(u));
      send_http(client_fd, 200, "OK", "{\"ok\":true,\"trust_status\":\"ACTIVE\"}");
    }
  } else if (method == "GET" && path == "/members") {
    const auto members = engine.list_members();
    std::ostringstream out;
    out << "{\"members\":[";
    for (std::size_t i = 0; i < members.size(); ++i) {
      if (i > 0) out << ',';
      out << serialize_profile(members[i]);
    }
    out << "]}";
    send_http(client_fd, 200, "OK", out.str());
  } else if (method == "POST" && path == "/contacts/match") {
    const auto hashes = json_string_array(body, "hashes");
    const auto matches = engine.match_contact_hashes(hashes);
    std::ostringstream out;
    out << "{\"matches\":[";
    for (std::size_t i = 0; i < matches.size(); ++i) {
      if (i > 0) out << ',';
      out << serialize_profile(matches[i]);
    }
    out << "]}";
    send_http(client_fd, 200, "OK", out.str());
  } else if (method == "POST" && path == "/send") {
    const auto to = json_string_field(body, "to");
    const auto from = json_string_field(body, "from");
    auto kind = json_string_field(body, "kind");
    if (kind.empty()) kind = "msg";
    const auto blob = json_string_field(body, "blob");
    if (!engine.enqueue_direct(from, to, kind, blob)) {
      send_http(client_fd, 400, "Bad Request", "{\"ok\":false,\"error\":\"missing_fields\"}");
    } else {
      send_http(client_fd, 200, "OK", "{\"ok\":true}");
    }
  } else if (method == "GET" && path == "/poll") {
    const auto uid = query_param(query, "uid");
    const auto items = engine.poll_direct(uid);
    std::ostringstream out;
    out << "{\"items\":[";
    for (std::size_t i = 0; i < items.size(); ++i) {
      if (i > 0) out << ',';
      out << "{\"from\":\"" << json_escape(items[i].from_uid) << "\","
          << "\"kind\":\"" << json_escape(items[i].kind) << "\","
          << "\"blob\":\"" << json_escape(items[i].blob) << "\","
          << "\"ts\":" << items[i].timestamp_ms << '}';
    }
    out << "]}";
    send_http(client_fd, 200, "OK", out.str());
  } else if (method == "POST" && path == "/general") {
    const auto from = json_string_field(body, "from");
    auto kind = json_string_field(body, "kind");
    if (kind.empty()) kind = "general";
    const auto blob = json_string_field(body, "blob");
    const auto id = engine.post_general(from, kind, blob);
    if (id == 0) {
      send_http(client_fd, 400, "Bad Request", "{\"ok\":false,\"error\":\"missing_fields\"}");
    } else {
      send_http(client_fd, 200, "OK", "{\"ok\":true,\"id\":" + std::to_string(id) + '}');
    }
  } else if (method == "GET" && path == "/general") {
    const std::string since_str = query_param(query, "since");
    const std::uint64_t since_id = since_str.empty() ? 0 : std::strtoull(since_str.c_str(), nullptr, 10);
    const auto items = engine.get_general(since_id);
    std::ostringstream out;
    out << "{\"items\":[";
    for (std::size_t i = 0; i < items.size(); ++i) {
      if (i > 0) out << ',';
      out << "{\"id\":" << items[i].id << ','
          << "\"from\":\"" << json_escape(items[i].from_uid) << "\","
          << "\"kind\":\"" << json_escape(items[i].kind) << "\","
          << "\"blob\":\"" << json_escape(items[i].blob) << "\","
          << "\"ts\":" << items[i].timestamp_ms << '}';
    }
    out << "]}";
    send_http(client_fd, 200, "OK", out.str());
  } else if (method == "POST" && path == "/entitlement/verify") {
    const auto owner_uid = json_string_field(body, "owner_uid");
    const auto device_id = json_string_field(body, "device_id");
    const auto label = json_string_field(body, "label");
    const auto hw_key = json_string_field(body, "hardware_key_id");
    const auto res = engine.bind_owner_device(
        owner_uid, nagrani::DeviceSlot{device_id, label, hw_key, 0});
    std::ostringstream out;
    out << "{\"allowed\":" << (res.allowed ? "true" : "false") << ','
        << "\"active_count\":" << res.active_count << ','
        << "\"limit\":" << res.limit << ','
        << "\"tariff_rub\":" << nagrani::kUnifiedTariffRub << ','
        << "\"reason\":\"" << json_escape(res.reason) << "\"}";
    send_http(client_fd, res.allowed ? 200 : 403, res.allowed ? "OK" : "Forbidden", out.str());
  } else {
    send_http(client_fd, 404, "Not Found", "{\"ok\":false,\"error\":\"not_found\"}");
  }

  ::close(client_fd);
}

}  // namespace

int main(int argc, char** argv) {
  std::uint16_t port = 8095;
  if (argc >= 2) {
    port = static_cast<std::uint16_t>(std::strtoul(argv[1], nullptr, 10));
  }

  std::signal(SIGINT, handle_signal);
  std::signal(SIGTERM, handle_signal);

  const int server_fd = ::socket(AF_INET, SOCK_STREAM, 0);
  if (server_fd < 0) {
    std::cerr << "Failed to create socket\n";
    return 1;
  }

  int opt = 1;
  ::setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = INADDR_ANY;
  addr.sin_port = htons(port);

  if (::bind(server_fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) < 0) {
    std::cerr << "Failed to bind port " << port << '\n';
    ::close(server_fd);
    return 1;
  }

  if (::listen(server_fd, 128) < 0) {
    std::cerr << "Failed to listen\n";
    ::close(server_fd);
    return 1;
  }

  nagrani::RelayEngine engine;
  std::cout << "nagrani_relay (C++20) listening on 0.0.0.0:" << port << std::endl;

  while (g_running.load()) {
    sockaddr_in client_addr{};
    socklen_t client_len = sizeof(client_addr);
    const int client_fd = ::accept(server_fd, reinterpret_cast<sockaddr*>(&client_addr), &client_len);
    if (client_fd < 0) continue;

    std::jthread([client_fd, &engine]() {
      handle_client(client_fd, engine);
    }).detach();
  }

  ::close(server_fd);
  return 0;
}
