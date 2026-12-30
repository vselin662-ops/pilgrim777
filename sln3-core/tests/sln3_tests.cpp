#include "sln3/client.hpp"
#include "sln3/crypto.hpp"
#include "sln3/session.hpp"
#include "sln3/wire.hpp"

#ifdef NDEBUG
#undef NDEBUG
#endif
#include <cassert>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

#ifdef SLN3_WITH_PC_TESTS
#include "sln3/pc_launcher.hpp"
#include <filesystem>
#include <fstream>
#endif

namespace {

std::vector<uint8_t> hex_bytes(const std::string& h) {
  std::vector<uint8_t> out;
  const bool ok = sln3::crypto::from_hex(h, out);
  assert(ok);
  return out;
}

std::vector<uint8_t> make_dummy_ipv4_packet(uint32_t src_ip, uint32_t dst_ip, uint8_t tag) {
  std::vector<uint8_t> pkt(28, 0);
  pkt[0] = 0x45; // IPv4, IHL=5
  pkt[2] = 0x00;
  pkt[3] = 28;
  pkt[9] = 17;   // UDP
  pkt[12] = uint8_t((src_ip >> 24) & 0xff);
  pkt[13] = uint8_t((src_ip >> 16) & 0xff);
  pkt[14] = uint8_t((src_ip >> 8) & 0xff);
  pkt[15] = uint8_t(src_ip & 0xff);
  pkt[16] = uint8_t((dst_ip >> 24) & 0xff);
  pkt[17] = uint8_t((dst_ip >> 16) & 0xff);
  pkt[18] = uint8_t((dst_ip >> 8) & 0xff);
  pkt[19] = uint8_t(dst_ip & 0xff);
  pkt[20] = tag;
  pkt[27] = 0xAA;
  return pkt;
}

void test_rfc_vectors() {
  // 1. SHA-256 ("abc")
  const std::string abc = "abc";
  const auto h = sln3::crypto::sha256(
      std::span<const uint8_t>(reinterpret_cast<const uint8_t*>(abc.data()), abc.size()));
  assert(sln3::crypto::to_hex(h) ==
         "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

  // 2. X25519 RFC 7748 Section 6.1 Test Vector
  const auto a_priv_v = hex_bytes("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
  const auto b_priv_v = hex_bytes("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb");
  sln3::crypto::Bytes32 a_priv{}, b_priv{};
  std::memcpy(a_priv.data(), a_priv_v.data(), 32);
  std::memcpy(b_priv.data(), b_priv_v.data(), 32);

  const auto a_pub = sln3::crypto::x25519_public(a_priv);
  const auto b_pub = sln3::crypto::x25519_public(b_priv);
  assert(sln3::crypto::to_hex(a_pub) ==
         "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a");
  assert(sln3::crypto::to_hex(b_pub) ==
         "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f");

  sln3::crypto::Bytes32 sh_a{}, sh_b{};
  assert(sln3::crypto::x25519_shared(sh_a, a_priv, b_pub));
  assert(sln3::crypto::x25519_shared(sh_b, b_priv, a_pub));
  assert(sh_a == sh_b);
  assert(sln3::crypto::to_hex(sh_a) ==
         "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742");

  // 3. RFC 8439 Section 2.8.2 ChaCha20-Poly1305 AEAD Test Vector
  const auto key_v = hex_bytes("808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f");
  const auto nonce_v = hex_bytes("070000004041424344454647");
  const auto aad_v = hex_bytes("50515253c0c1c2c3c4c5c6c7");
  const std::string pt_str = "Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.";

  sln3::crypto::Bytes32 key{};
  sln3::crypto::Nonce12 nonce{};
  std::memcpy(key.data(), key_v.data(), 32);
  std::memcpy(nonce.data(), nonce_v.data(), 12);

  const auto sealed = sln3::crypto::aead_encrypt(
      key, nonce, aad_v,
      std::span<const uint8_t>(reinterpret_cast<const uint8_t*>(pt_str.data()), pt_str.size()));
  const auto expected_ct_tag = hex_bytes(
      "d31a8d34648e60db7b86afbc53ef7ec2a4aded51296e08fea9e2b5a736ee62d6"
      "3dbea45e8ca9671282fafb69da92728b1a71de0a9e060b2905d6a5b67ecd3b36"
      "92ddbd7f2d778b8c9803aee328091b58fab324e4fad675945585808b4831d7bc"
      "3ff4def08e4b7a9de576d26586cec64b6116"
      "1ae10b594f09e26a7e902ecbd0600691");
  assert(sealed == expected_ct_tag);

  std::vector<uint8_t> opened;
  assert(sln3::crypto::aead_decrypt(opened, key, nonce, aad_v, sealed));
  assert(std::string(opened.begin(), opened.end()) == pt_str);

  // Tamper check
  auto tampered = sealed;
  tampered[0] ^= 0x01;
  assert(!sln3::crypto::aead_decrypt(opened, key, nonce, aad_v, tampered));
}

void test_anti_replay_and_framing() {
  sln3::wire::AntiReplayWindow w;
  assert(!w.check_and_accept(0));
  assert(w.check_and_accept(1));
  assert(!w.check_and_accept(1)); // duplicate
  assert(w.check_and_accept(5));
  assert(w.check_and_accept(3));  // out-of-order inside window
  assert(!w.check_and_accept(3)); // duplicate
  assert(w.check_and_accept(100));
  assert(!w.check_and_accept(5)); // outside 64-packet window

  // Anti-16KB Split-Stream fragmenter
  std::vector<uint8_t> big(25000, 0x5A);
  const auto chunks = sln3::wire::fragment_anti16k_stream(big, sln3::wire::kSplitStreamRotateBytes);
  assert(chunks.size() == 3u);
  assert(chunks[0].size() == 10240u);
  assert(chunks[1].size() == 10240u);
  assert(chunks[2].size() == 4520u);

  // TURN ChannelData round-trip
  const std::vector<uint8_t> inner = {1, 2, 3, 4, 5};
  const auto wrapped = sln3::wire::wrap_turn_channel_data(0x4007, inner);
  uint16_t ch = 0;
  std::span<const uint8_t> unwrapped;
  assert(sln3::wire::unwrap_turn_channel_data(wrapped, ch, unwrapped));
  assert(ch == 0x4007);
  assert(std::vector<uint8_t>(unwrapped.begin(), unwrapped.end()) == inner);
}

void test_full_protocol_roaming_and_decoy() {
  sln3::crypto::Bytes32 psk{};
  assert(sln3::crypto::random_bytes(psk));
  const std::string cred_str = "7:" + sln3::crypto::to_hex(psk);
  uint32_t parsed_id = 0;
  sln3::crypto::Bytes32 parsed_psk{};
  assert(sln3::wire::parse_credential(cred_str, parsed_id, parsed_psk));
  assert(parsed_id == 7u && parsed_psk == psk);

  sln3::server::ServerConfig srv_cfg;
  sln3::server::SessionRouter router(srv_cfg);
  assert(router.add_peer({parsed_id, parsed_psk, "test-device", 0}));

  const uint64_t t0 = 1765910000ULL;

  // 1. Active-Probe Decoy detection (HTTP GET / TLS probe must fail SLN-3 check cleanly)
  const std::string http_probe = "GET / HTTP/1.1\r\nHost: 203.0.113.10\r\n\r\n";
  const auto probe_res = router.handle_inbound(
      std::span<const uint8_t>(reinterpret_cast<const uint8_t*>(http_probe.data()), http_probe.size()),
      "198.51.100.5:50000", t0);
  assert(!probe_res.is_valid_protocol);
  assert(!probe_res.response_datagram.has_value());

  // 2. ClientHandshake (TURN-wrapped mode 3)
  sln3::client::ClientConfig cli_cfg;
  cli_cfg.client_id = parsed_id;
  cli_cfg.psk = parsed_psk;
  cli_cfg.mode = sln3::wire::TransportMode::TurnBridgeRelay;
  cli_cfg.turn_wrap = true;

  sln3::client::ClientSession client(cli_cfg);
  const auto ch_turn = client.build_client_hello(t0);
  assert(ch_turn.has_value());

  uint16_t ch_num = 0;
  std::span<const uint8_t> ch_raw;
  assert(sln3::wire::unwrap_turn_channel_data(*ch_turn, ch_num, ch_raw));

  // Verify Zero-Signature guarantee: no "SLN3" ASCII in outer packet
  const std::string wire_str(ch_raw.begin(), ch_raw.end());
  assert(wire_str.find("SLN3") == std::string::npos);

  const auto srv_hello_res = router.handle_inbound(ch_raw, "100.64.10.2:41001", t0);
  assert(srv_hello_res.is_valid_protocol);
  assert(srv_hello_res.response_datagram.has_value());
  assert(router.active_session_count() == 1u);

  assert(client.process_server_hello(*srv_hello_res.response_datagram, t0));
  assert(client.is_established());
  assert(client.assigned_vip_string() == "10.93.0.2");

  // 3. Bidirectional TUN IP packet + Seamless Wi-Fi -> LTE Roaming
  const auto out_ip = make_dummy_ipv4_packet(client.assigned_vip_host_order(), 0x01010101u, 0x42);
  const auto c2s_turn = client.seal_outbound_ip(out_ip);
  std::span<const uint8_t> c2s_raw;
  assert(sln3::wire::unwrap_turn_channel_data(c2s_turn, ch_num, c2s_raw));

  // Client switched IP from Wi-Fi (100.64.10.2) to LTE (188.170.5.9)!
  const auto data_res = router.handle_inbound(c2s_raw, "188.170.5.9:55112", t0 + 5);
  assert(data_res.is_valid_protocol);
  assert(data_res.roamed);
  assert(data_res.tun_ip_packet.has_value() && *data_res.tun_ip_packet == out_ip);

  // Replay attack on c2s_raw must be rejected
  const auto replay_res = router.handle_inbound(c2s_raw, "188.170.5.9:55112", t0 + 5);
  assert(replay_res.is_valid_protocol);
  assert(!replay_res.tun_ip_packet.has_value());

  // Server sends IP reply back to client's NEW LTE address!
  const auto reply_ip = make_dummy_ipv4_packet(0x01010101u, client.assigned_vip_host_order(), 0x99);
  const auto enc_reply = router.encapsulate_tun_packet(reply_ip, t0 + 6);
  assert(enc_reply.has_value());
  assert(enc_reply->peer_addr_key == "188.170.5.9:55112");

  sln3::wire::DecodedPacket cli_in;
  assert(client.open_inbound(enc_reply->datagram, cli_in));
  assert(cli_in.type == sln3::wire::PacketType::TunnelData);
  assert(cli_in.payload == reply_ip);
}

#ifdef SLN3_WITH_PC_TESTS
std::vector<uint8_t> make_ustar_entry(const std::string& name, const std::string& content) {
  std::vector<uint8_t> blk(512, 0);
  std::memcpy(blk.data(), name.data(), std::min<std::size_t>(name.size(), 99));
  std::memcpy(blk.data() + 100, "0000644", 7);
  std::snprintf(reinterpret_cast<char*>(blk.data() + 124), 12, "%011lo",
                static_cast<unsigned long>(content.size()));
  blk[156] = '0';
  std::memcpy(blk.data() + 257, "ustar", 5);
  std::memcpy(blk.data() + 263, "00", 2);
  std::memset(blk.data() + 148, ' ', 8);
  unsigned long sum = 0;
  for (uint8_t b : blk) sum += b;
  std::snprintf(reinterpret_cast<char*>(blk.data() + 148), 8, "%06lo", sum);
  blk[155] = ' ';

  blk.insert(blk.end(), content.begin(), content.end());
  const std::size_t pad = (512 - (content.size() % 512)) % 512;
  blk.insert(blk.end(), pad, 0);
  return blk;
}

void test_pc_downloader_and_server() {
  namespace fs = std::filesystem;
  assert(sln3::pc::init_sockets());

  const auto u = sln3::pc::parse_http_url("http://203.0.113.10:80/dl/piligrim-web.tar");
  assert(u.valid && u.host == "203.0.113.10" && u.port == 80 && u.path == "/dl/piligrim-web.tar");

  const fs::path root("/tmp/piligrim_pc_test");
  std::error_code ec;
  fs::remove_all(root, ec);
  fs::create_directories(root, ec);

  // Path traversal guard
  assert(!sln3::pc::sanitize_rel_path(root, "/../../etc/passwd").has_value());
  assert(sln3::pc::sanitize_rel_path(root, "/assets/app.js").has_value());

  // Build valid USTAR archive in temp dir -> unpack -> serve via DesktopServer -> download via http_download_file + SHA256 verify!
  const std::string html = "<html><head></head><body>PILIGRIM PC</body></html>";
  auto tar_bytes = make_ustar_entry("index.html", html);
  tar_bytes.resize(tar_bytes.size() + 1024, 0);

  const fs::path tar_path = root / "bundle.tar";
  {
    std::ofstream out(tar_path, std::ios::binary);
    out.write(reinterpret_cast<const char*>(tar_bytes.data()), static_cast<std::streamsize>(tar_bytes.size()));
  }

  const fs::path www_dir = root / "www";
  std::string err;
  assert(sln3::pc::unpack_web_bundle(tar_path, www_dir, err));
  assert(fs::exists(www_dir / "index.html"));

  sln3::pc::PcConfig cfg;
  cfg.data_dir = root;
  cfg.server_host = "127.0.0.1";
  cfg.cred = "2:" + std::string(64, 'a');
  const fs::path cfg_path = root / "config.ini";
  assert(sln3::pc::save_config(cfg_path, cfg));
  const auto loaded = sln3::pc::load_config(cfg_path);
  assert(loaded.cred == cfg.cred && loaded.server_host == "127.0.0.1");

  sln3::pc::TunnelController tunnel(loaded);
  assert(tunnel.is_sln3_ready());

  sln3::pc::DesktopServer srv(www_dir, cfg_path, tunnel);
  uint16_t bound = 0;
  assert(srv.start(18777, bound));

  // Verify `/native/status` endpoint
  const auto st = sln3::pc::http_request("127.0.0.1", bound, "GET", "/native/status");
  assert(st.status_code == 200);
  assert(st.body.find("\"sln3Ready\":true") != std::string::npos);

  // Verify `http_download_file` downloads & SHA-256 checks `tar_path` placed inside `www_dir`
  fs::copy_file(tar_path, www_dir / "piligrim-web.tar", fs::copy_options::overwrite_existing);
  const std::string want_sha = sln3::pc::file_sha256_hex(tar_path);
  const fs::path dl_dest = root / "downloaded.tar";
  const auto dl_res = sln3::pc::http_download_file(
      "http://127.0.0.1:" + std::to_string(bound) + "/piligrim-web.tar", dl_dest, want_sha);
  assert(dl_res.ok && dl_res.sha256_hex == want_sha);

  srv.stop();
  fs::remove_all(root, ec);
  sln3::pc::cleanup_sockets();
}
#endif

}  // namespace

int main() {
  test_rfc_vectors();
  test_anti_replay_and_framing();
  test_full_protocol_roaming_and_decoy();
#ifdef SLN3_WITH_PC_TESTS
  test_pc_downloader_and_server();
#endif
  std::cout << "SLN-3 v3 ALL RFC + PROTOCOL + ROAMING + DECOY + PC DOWNLOADER TESTS PASSED\n";
  return 0;
}
