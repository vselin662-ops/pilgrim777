#include "sln3/wire.hpp"

#include <algorithm>
#include <cstring>

namespace sln3::wire {
namespace {

void push_be16(std::vector<uint8_t>& out, uint16_t v) {
  out.push_back(uint8_t((v >> 8) & 0xffu));
  out.push_back(uint8_t(v & 0xffu));
}

void push_be32(std::vector<uint8_t>& out, uint32_t v) {
  out.push_back(uint8_t((v >> 24) & 0xffu));
  out.push_back(uint8_t((v >> 16) & 0xffu));
  out.push_back(uint8_t((v >> 8) & 0xffu));
  out.push_back(uint8_t(v & 0xffu));
}

void push_be64(std::vector<uint8_t>& out, uint64_t v) {
  for (int i = 7; i >= 0; --i) {
    out.push_back(uint8_t((v >> (i * 8)) & 0xffu));
  }
}

uint16_t read_be16(const uint8_t* p) noexcept {
  return (uint16_t(p[0]) << 8) | uint16_t(p[1]);
}

uint32_t read_be32(const uint8_t* p) noexcept {
  return (uint32_t(p[0]) << 24) | (uint32_t(p[1]) << 16) |
         (uint32_t(p[2]) << 8) | uint32_t(p[3]);
}

uint64_t read_be64(const uint8_t* p) noexcept {
  uint64_t v = 0;
  for (int i = 0; i < 8; ++i) v = (v << 8) | uint64_t(p[i]);
  return v;
}

std::size_t choose_pad_len(uint16_t min_pad, uint16_t max_pad) noexcept {
  if (max_pad <= min_pad) return std::min<std::size_t>(min_pad, kMaxPaddingLen);
  uint8_t rnd = 0;
  crypto::fast_random_bytes(std::span<uint8_t>(&rnd, 1));
  const uint16_t span = static_cast<uint16_t>(max_pad - min_pad + 1);
  return std::min<std::size_t>(min_pad + (rnd % span), kMaxPaddingLen);
}

void build_inner_plaintext_into(std::vector<uint8_t>& plain,
                                PacketType type,
                                uint8_t flags,
                                uint64_t session_id,
                                uint64_t seq,
                                std::span<const uint8_t> body,
                                uint16_t min_pad,
                                uint16_t max_pad) {
  const std::size_t pad_len = choose_pad_len(min_pad, max_pad);
  const std::size_t total = 19u + body.size() + pad_len;
  plain.resize(total);
  uint8_t* p = plain.data();
  p[0] = static_cast<uint8_t>(type);
  p[1] = flags;
  for (int i = 0; i < 8; ++i) {
    p[2 + i] = uint8_t((session_id >> ((7 - i) * 8)) & 0xffu);
    p[10 + i] = uint8_t((seq >> ((7 - i) * 8)) & 0xffu);
  }
  p[18] = static_cast<uint8_t>(pad_len);
  if (!body.empty()) {
    std::memcpy(p + 19, body.data(), body.size());
  }
  if (pad_len > 0) {
    crypto::fast_random_bytes(std::span<uint8_t>(p + 19 + body.size(), pad_len));
  }
}

bool parse_inner_plaintext(std::span<const uint8_t> plain, DecodedPacket& out_pkt) {
  if (plain.size() < 19u) return false;
  out_pkt.type = static_cast<PacketType>(plain[0]);
  out_pkt.flags = plain[1];
  out_pkt.session_id = read_be64(plain.data() + 2);
  out_pkt.sequence = read_be64(plain.data() + 10);
  const std::size_t pad_len = plain[18];
  if (plain.size() < 19u + pad_len) return false;
  const std::size_t body_len = plain.size() - 19u - pad_len;
  out_pkt.payload.assign(plain.begin() + 19, plain.begin() + 19 + body_len);
  return true;
}

}  // namespace

bool AntiReplayWindow::check_and_accept(uint64_t seq) noexcept {
  if (seq == 0) return false;
  if (!initialized_) {
    initialized_ = true;
    highest_seq_ = seq;
    words_.fill(0);
    words_[(seq >> 6) & (kWords - 1)] = 1ULL << (seq & 63u);
    return true;
  }
  if (seq > highest_seq_) {
    const uint64_t diff = seq - highest_seq_;
    if (diff >= kWindowSize - 64) {
      words_.fill(0);
    } else {
      const uint64_t old_word = highest_seq_ >> 6;
      const uint64_t new_word = seq >> 6;
      if (new_word > old_word) {
        const uint64_t span = new_word - old_word;
        for (uint64_t step = 1; step <= span; ++step) {
          words_[(old_word + step) & (kWords - 1)] = 0;
        }
      }
    }
    words_[(seq >> 6) & (kWords - 1)] |= (1ULL << (seq & 63u));
    highest_seq_ = seq;
    return true;
  }
  const uint64_t diff = highest_seq_ - seq;
  if (diff >= kWindowSize - 64) return false;
  const std::size_t idx = static_cast<std::size_t>((seq >> 6) & (kWords - 1));
  const uint64_t bit = 1ULL << (seq & 63u);
  if ((words_[idx] & bit) != 0) return false;
  words_[idx] |= bit;
  return true;
}

void AntiReplayWindow::reset() noexcept {
  initialized_ = false;
  highest_seq_ = 0;
  words_.fill(0);
}

SessionKeys derive_session_keys(const crypto::Bytes32& psk,
                                const crypto::Bytes32& x25519_shared,
                                std::span<const uint8_t> pq_shared,
                                std::span<const uint8_t> client_random,
                                std::span<const uint8_t> server_random,
                                uint64_t session_id) {
  std::vector<uint8_t> ikm;
  ikm.reserve(32 + 32 + pq_shared.size());
  ikm.insert(ikm.end(), psk.begin(), psk.end());
  ikm.insert(ikm.end(), x25519_shared.begin(), x25519_shared.end());
  ikm.insert(ikm.end(), pq_shared.begin(), pq_shared.end());

  std::vector<uint8_t> salt;
  salt.reserve(client_random.size() + server_random.size() + 8);
  salt.insert(salt.end(), client_random.begin(), client_random.end());
  salt.insert(salt.end(), server_random.begin(), server_random.end());
  push_be64(salt, session_id);

  const crypto::Bytes32 prk = crypto::hkdf_extract(salt, ikm);
  static constexpr char kInfo[] = "SLN3-V3-HYBRID-SESSION-KEYS";
  const auto okm = crypto::hkdf_expand(
      prk, std::span<const uint8_t>(reinterpret_cast<const uint8_t*>(kInfo), sizeof(kInfo) - 1), 96);

  SessionKeys keys{};
  std::memcpy(keys.c2s_key.data(), okm.data(), 32);
  std::memcpy(keys.s2c_key.data(), okm.data() + 32, 32);
  std::memcpy(keys.mask_key.data(), okm.data() + 64, 32);
  crypto::secure_zero(ikm.data(), ikm.size());
  return keys;
}

std::vector<uint8_t> seal_handshake_packet(const crypto::Bytes32& psk,
                                           uint64_t epoch_now_sec,
                                           PacketType type,
                                           uint64_t session_id,
                                           uint64_t seq,
                                           std::span<const uint8_t> body,
                                           uint16_t min_pad,
                                           uint16_t max_pad) {
  std::array<uint8_t, 16> outer_rand{};
  (void)crypto::random_bytes(outer_rand);
  // Look like a QUIC v1 short-header byte (fixed bit 0x40 set, top bit 0)
  const uint8_t quic_byte = uint8_t((outer_rand[0] & 0x3fu) | 0x40u);
  outer_rand[0] = quic_byte;

  const uint64_t bucket = epoch_now_sec / 30u;
  const auto epoch_tag = crypto::compute_epoch_tag(psk, bucket, outer_rand);

  std::array<uint8_t, kOuterHeaderLen> header{};
  header[0] = quic_byte;
  std::memcpy(header.data() + 1, epoch_tag.data(), 8);
  std::memcpy(header.data() + 9, outer_rand.data() + 1, 15);

  crypto::Nonce12 aead_nonce{};
  std::memcpy(aead_nonce.data(), outer_rand.data() + 4, 12);

  thread_local std::vector<uint8_t> plain;
  build_inner_plaintext_into(plain, type, 0, session_id, seq, body, min_pad, max_pad);

  std::vector<uint8_t> datagram(kOuterHeaderLen + plain.size() + crypto::kTagLen);
  std::memcpy(datagram.data(), header.data(), kOuterHeaderLen);
  crypto::aead_encrypt_into(datagram.data() + kOuterHeaderLen, psk, aead_nonce, header, plain);
  return datagram;
}

bool matches_epoch_bucket(const crypto::EpochTagKey& tag_key,
                          uint64_t epoch_bucket,
                          std::span<const uint8_t> datagram) noexcept {
  if (datagram.size() < kOuterHeaderLen + crypto::kTagLen) return false;
  std::array<uint8_t, 16> outer_rand{};
  outer_rand[0] = datagram[0];
  std::memcpy(outer_rand.data() + 1, datagram.data() + 9, 15);
  const auto provided = datagram.subspan(1, 8);
  const auto expected = crypto::compute_epoch_tag_fast(tag_key, epoch_bucket, outer_rand);
  return crypto::ct_equal(provided, expected);
}

bool open_handshake_packet_at_bucket(const crypto::Bytes32& psk,
                                     const crypto::EpochTagKey& tag_key,
                                     uint64_t epoch_bucket,
                                     std::span<const uint8_t> datagram,
                                     DecodedPacket& out_pkt) {
  if (!matches_epoch_bucket(tag_key, epoch_bucket, datagram)) return false;
  std::array<uint8_t, 16> outer_rand{};
  outer_rand[0] = datagram[0];
  std::memcpy(outer_rand.data() + 1, datagram.data() + 9, 15);

  crypto::Nonce12 aead_nonce{};
  std::memcpy(aead_nonce.data(), outer_rand.data() + 4, 12);

  std::vector<uint8_t> plain;
  if (!crypto::aead_decrypt(plain, psk, aead_nonce,
                            datagram.subspan(0, kOuterHeaderLen),
                            datagram.subspan(kOuterHeaderLen))) {
    return false;
  }
  return parse_inner_plaintext(plain, out_pkt);
}

bool looks_like_valid_outer_tag(const crypto::Bytes32& psk,
                                uint64_t epoch_now_sec,
                                std::span<const uint8_t> datagram) noexcept {
  if (datagram.size() < kOuterHeaderLen + crypto::kTagLen) return false;
  const auto tag_key = crypto::prepare_epoch_tag_key(psk);
  const uint64_t base_bucket = epoch_now_sec / 30u;
  // Accept +/- 10 buckets (+/- 5 minutes clock skew); check outward from 0 so synced phones match first
  static constexpr int64_t kBucketOrder[21] = {
      0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7, -8, 8, -9, 9, -10, 10};
  for (int64_t delta : kBucketOrder) {
    if (delta < 0 && static_cast<uint64_t>(-delta) > base_bucket) continue;
    const uint64_t bucket = static_cast<uint64_t>(static_cast<int64_t>(base_bucket) + delta);
    if (matches_epoch_bucket(tag_key, bucket, datagram)) return true;
  }
  return false;
}

bool open_handshake_packet(const crypto::Bytes32& psk,
                           uint64_t epoch_now_sec,
                           std::span<const uint8_t> datagram,
                           DecodedPacket& out_pkt) {
  if (!looks_like_valid_outer_tag(psk, epoch_now_sec, datagram)) return false;
  std::array<uint8_t, 16> outer_rand{};
  outer_rand[0] = datagram[0];
  std::memcpy(outer_rand.data() + 1, datagram.data() + 9, 15);

  crypto::Nonce12 aead_nonce{};
  std::memcpy(aead_nonce.data(), outer_rand.data() + 4, 12);

  std::vector<uint8_t> plain;
  if (!crypto::aead_decrypt(plain, psk, aead_nonce,
                            datagram.subspan(0, kOuterHeaderLen),
                            datagram.subspan(kOuterHeaderLen))) {
    return false;
  }
  return parse_inner_plaintext(plain, out_pkt);
}

std::vector<uint8_t> seal_data_packet(const crypto::Bytes32& dir_key,
                                      uint32_t dir_salt,
                                      const crypto::Bytes32& mask_key,
                                      PacketType type,
                                      uint64_t session_id,
                                      uint64_t seq,
                                      std::span<const uint8_t> payload,
                                      uint16_t min_pad,
                                      uint16_t max_pad) {
  // Data header (24 bytes):
  // [0]: QUIC short-header-like byte
  // [1..8]: session_id XOR mask_key[0..7]
  // [9..16]: seq (8B) XOR mask_key[8..15]
  // [17..23]: random 7B entropy
  std::array<uint8_t, kOuterHeaderLen> hdr{};
  std::array<uint8_t, 8> rand8{};
  crypto::fast_random_bytes(rand8);
  hdr[0] = uint8_t((rand8[0] & 0x3fu) | 0x40u);

  for (int i = 0; i < 8; ++i) {
    hdr[1 + i] = uint8_t((session_id >> ((7 - i) * 8)) & 0xffu) ^ mask_key[i];
    hdr[9 + i] = uint8_t((seq >> ((7 - i) * 8)) & 0xffu) ^ mask_key[8 + i];
  }
  std::memcpy(hdr.data() + 17, rand8.data() + 1, 7);

  const auto nonce = crypto::make_counter_nonce(dir_salt, seq);
  thread_local std::vector<uint8_t> plain;
  build_inner_plaintext_into(plain, type, 0, session_id, seq, payload, min_pad, max_pad);

  std::vector<uint8_t> datagram(kOuterHeaderLen + plain.size() + crypto::kTagLen);
  std::memcpy(datagram.data(), hdr.data(), kOuterHeaderLen);
  crypto::aead_encrypt_into(datagram.data() + kOuterHeaderLen, dir_key, nonce, hdr, plain);
  return datagram;
}

bool open_data_packet(const crypto::Bytes32& dir_key,
                      uint32_t dir_salt,
                      const crypto::Bytes32& mask_key,
                      std::span<const uint8_t> datagram,
                      DecodedPacket& out_pkt) {
  if (datagram.size() < kOuterHeaderLen + crypto::kTagLen) return false;
  uint64_t hdr_seq = 0;
  for (int i = 0; i < 8; ++i) {
    hdr_seq = (hdr_seq << 8) | uint64_t(datagram[9 + i] ^ mask_key[8 + i]);
  }
  const auto nonce = crypto::make_counter_nonce(dir_salt, hdr_seq);
  thread_local std::vector<uint8_t> plain;
  if (!crypto::aead_decrypt(plain, dir_key, nonce,
                            datagram.subspan(0, kOuterHeaderLen),
                            datagram.subspan(kOuterHeaderLen))) {
    return false;
  }
  return parse_inner_plaintext(plain, out_pkt) && out_pkt.sequence == hdr_seq;
}

std::vector<uint8_t> encode_client_hello(const ClientHelloPayload& msg) {
  std::vector<uint8_t> out;
  out.reserve(4 + 1 + 1 + 2 + 32 + 16);
  push_be32(out, msg.client_id);
  out.push_back(msg.mode);
  out.push_back(msg.pq_requested);
  push_be16(out, msg.mtu_hint);
  out.insert(out.end(), msg.client_x25519_pub.begin(), msg.client_x25519_pub.end());
  out.insert(out.end(), msg.client_random.begin(), msg.client_random.end());
  return out;
}

std::optional<ClientHelloPayload> decode_client_hello(std::span<const uint8_t> buf) {
  if (buf.size() != 56u) return std::nullopt;
  ClientHelloPayload msg;
  msg.client_id = read_be32(buf.data());
  msg.mode = buf[4];
  msg.pq_requested = buf[5];
  msg.mtu_hint = read_be16(buf.data() + 6);
  std::memcpy(msg.client_x25519_pub.data(), buf.data() + 8, 32);
  std::memcpy(msg.client_random.data(), buf.data() + 40, 16);
  return msg;
}

std::vector<uint8_t> encode_server_hello(const ServerHelloPayload& msg) {
  std::vector<uint8_t> out;
  out.reserve(8 + 4 + 2 + 1 + 32 + 16 + 2 + msg.server_pq_pk.size());
  push_be64(out, msg.session_id);
  push_be32(out, msg.assigned_vip_be);
  push_be16(out, msg.server_mtu);
  out.push_back(msg.pq_enabled);
  out.insert(out.end(), msg.server_x25519_pub.begin(), msg.server_x25519_pub.end());
  out.insert(out.end(), msg.server_random.begin(), msg.server_random.end());
  push_be16(out, static_cast<uint16_t>(msg.server_pq_pk.size()));
  out.insert(out.end(), msg.server_pq_pk.begin(), msg.server_pq_pk.end());
  return out;
}

std::optional<ServerHelloPayload> decode_server_hello(std::span<const uint8_t> buf) {
  if (buf.size() < 65u) return std::nullopt;
  ServerHelloPayload msg;
  msg.session_id = read_be64(buf.data());
  msg.assigned_vip_be = read_be32(buf.data() + 8);
  msg.server_mtu = read_be16(buf.data() + 12);
  msg.pq_enabled = buf[14];
  std::memcpy(msg.server_x25519_pub.data(), buf.data() + 15, 32);
  std::memcpy(msg.server_random.data(), buf.data() + 47, 16);
  const uint16_t pq_len = read_be16(buf.data() + 63);
  if (buf.size() != 65u + pq_len) return std::nullopt;
  if (pq_len > 0) {
    msg.server_pq_pk.assign(buf.begin() + 65, buf.end());
  }
  return msg;
}

std::vector<uint8_t> wrap_turn_channel_data(uint16_t channel_num,
                                            std::span<const uint8_t> packet) {
  // RFC 5766 ChannelData: channel [0x4000..0x7FFF] (2B BE) + length (2B BE) + payload
  const uint16_t ch = uint16_t(0x4000u | (channel_num & 0x3fffu));
  std::vector<uint8_t> out;
  out.reserve(4 + packet.size());
  push_be16(out, ch);
  push_be16(out, static_cast<uint16_t>(packet.size()));
  out.insert(out.end(), packet.begin(), packet.end());
  return out;
}

bool unwrap_turn_channel_data(std::span<const uint8_t> frame,
                              uint16_t& out_channel,
                              std::span<const uint8_t>& out_packet) {
  if (frame.size() < 4) return false;
  const uint16_t ch = read_be16(frame.data());
  if ((ch & 0xc000u) != 0x4000u) return false;
  const uint16_t len = read_be16(frame.data() + 2);
  if (frame.size() != 4u + len) return false;
  out_channel = ch;
  out_packet = frame.subspan(4, len);
  return true;
}

std::vector<std::vector<uint8_t>> fragment_anti16k_stream(std::span<const uint8_t> blob,
                                                          std::size_t max_chunk_bytes) {
  std::vector<std::vector<uint8_t>> chunks;
  if (max_chunk_bytes < 512) max_chunk_bytes = 512;
  std::size_t off = 0;
  while (off < blob.size()) {
    const std::size_t n = std::min(max_chunk_bytes, blob.size() - off);
    chunks.emplace_back(blob.begin() + off, blob.begin() + off + n);
    off += n;
  }
  if (chunks.empty()) chunks.emplace_back();
  return chunks;
}

bool parse_credential(const std::string& cred, uint32_t& out_client_id, crypto::Bytes32& out_psk) {
  const auto colon = cred.find(':');
  if (colon == std::string::npos || colon == 0) return false;
  try {
    const unsigned long id = std::stoul(cred.substr(0, colon));
    if (id == 0 || id > 0xffffffffUL) return false;
    std::vector<uint8_t> raw_psk;
    if (!crypto::from_hex(cred.substr(colon + 1), raw_psk) || raw_psk.size() != crypto::kKeyLen) {
      return false;
    }
    out_client_id = static_cast<uint32_t>(id);
    std::memcpy(out_psk.data(), raw_psk.data(), crypto::kKeyLen);
    return true;
  } catch (...) {
    return false;
  }
}

}  // namespace sln3::wire
