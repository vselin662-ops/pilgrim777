#include "nagrani/contact_hasher.hpp"

#include <algorithm>
#include <bit>
#include <cctype>
#include <cstring>
#include <random>
#include <vector>

namespace nagrani {

namespace {

constexpr std::array<std::uint32_t, 64> kSha256K = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u,
};

[[nodiscard]] constexpr std::uint32_t read_be32(const std::uint8_t* p) noexcept {
  return (static_cast<std::uint32_t>(p[0]) << 24) |
         (static_cast<std::uint32_t>(p[1]) << 16) |
         (static_cast<std::uint32_t>(p[2]) << 8) |
         static_cast<std::uint32_t>(p[3]);
}

constexpr void write_be32(std::uint8_t* p, std::uint32_t v) noexcept {
  p[0] = static_cast<std::uint8_t>((v >> 24) & 0xffu);
  p[1] = static_cast<std::uint8_t>((v >> 16) & 0xffu);
  p[2] = static_cast<std::uint8_t>((v >> 8) & 0xffu);
  p[3] = static_cast<std::uint8_t>(v & 0xffu);
}

constexpr void write_be64(std::uint8_t* p, std::uint64_t v) noexcept {
  for (int i = 7; i >= 0; --i) {
    p[7 - i] = static_cast<std::uint8_t>((v >> (i * 8)) & 0xffu);
  }
}

}  // namespace

std::array<std::uint8_t, 32> sha256_bytes(std::span<const std::uint8_t> data) {
  std::array<std::uint32_t, 8> h = {
      0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
      0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u,
  };

  const std::uint64_t bit_len = static_cast<std::uint64_t>(data.size()) * 8u;
  const std::size_t rem = (data.size() + 1u) % 64u;
  const std::size_t zero_pad = (rem <= 56u) ? (56u - rem) : (120u - rem);
  const std::size_t total_len = data.size() + 1u + zero_pad + 8u;

  std::vector<std::uint8_t> padded(total_len, 0);
  if (!data.empty()) {
    std::memcpy(padded.data(), data.data(), data.size());
  }
  padded[data.size()] = 0x80u;
  write_be64(padded.data() + total_len - 8u, bit_len);

  std::array<std::uint32_t, 64> w{};
  for (std::size_t offset = 0; offset < total_len; offset += 64u) {
    for (std::size_t i = 0; i < 16u; ++i) {
      w[i] = read_be32(padded.data() + offset + i * 4u);
    }
    for (std::size_t i = 16u; i < 64u; ++i) {
      const std::uint32_t s0 = std::rotr(w[i - 15u], 7) ^ std::rotr(w[i - 15u], 18) ^ (w[i - 15u] >> 3);
      const std::uint32_t s1 = std::rotr(w[i - 2u], 17) ^ std::rotr(w[i - 2u], 19) ^ (w[i - 2u] >> 10);
      w[i] = w[i - 16u] + s0 + w[i - 7u] + s1;
    }

    auto [a, b, c, d, e, f, g, hh] = h;
    for (std::size_t i = 0; i < 64u; ++i) {
      const std::uint32_t S1 = std::rotr(e, 6) ^ std::rotr(e, 11) ^ std::rotr(e, 25);
      const std::uint32_t ch = (e & f) ^ ((~e) & g);
      const std::uint32_t temp1 = hh + S1 + ch + kSha256K[i] + w[i];
      const std::uint32_t S0 = std::rotr(a, 2) ^ std::rotr(a, 13) ^ std::rotr(a, 22);
      const std::uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
      const std::uint32_t temp2 = S0 + maj;

      hh = g;
      g = f;
      f = e;
      e = d + temp1;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2;
    }

    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
  }

  std::array<std::uint8_t, 32> out{};
  for (std::size_t i = 0; i < 8u; ++i) {
    write_be32(out.data() + i * 4u, h[i]);
  }
  return out;
}

std::string sha256_hex(std::string_view text) {
  const auto bytes = sha256_bytes(std::span<const std::uint8_t>(
      reinterpret_cast<const std::uint8_t*>(text.data()), text.size()));
  static constexpr char kHex[] = "0123456789abcdef";
  std::string out;
  out.reserve(64);
  for (const std::uint8_t b : bytes) {
    out.push_back(kHex[(b >> 4) & 0x0f]);
    out.push_back(kHex[b & 0x0f]);
  }
  return out;
}

std::string normalize_phone_digits(std::string_view raw_phone) {
  std::string digits;
  digits.reserve(raw_phone.size());
  for (const unsigned char ch : raw_phone) {
    if (std::isdigit(ch)) {
      digits.push_back(static_cast<char>(ch));
    }
  }
  if (digits.size() < 7u) return {};
  if (digits.size() == 11u && digits.front() == '8') {
    digits.front() = '7';
  } else if (digits.size() == 10u && digits.front() == '9') {
    digits.insert(digits.begin(), '7');
  }
  return digits;
}

std::optional<std::string> hash_phone_v1(std::string_view raw_phone) {
  const std::string digits = normalize_phone_digits(raw_phone);
  if (digits.empty()) return std::nullopt;
  std::string salted;
  salted.reserve(kContactHashDomain.size() + digits.size());
  salted.append(kContactHashDomain);
  salted.append(digits);
  return sha256_hex(salted);
}

std::string normalize_handle(std::string_view raw_handle) {
  std::string body;
  body.reserve(24);
  for (const unsigned char ch : raw_handle) {
    if (ch == '@' && body.empty()) continue;
    const unsigned char lower = static_cast<unsigned char>(std::tolower(ch));
    if (std::isalnum(lower) || lower == '_') {
      body.push_back(static_cast<char>(lower));
      if (body.size() >= 24u) break;
    }
  }
  if (body.empty()) return {};
  return "@" + body;
}

std::string generate_room_code() {
  static constexpr std::string_view kAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  thread_local std::mt19937_64 rng{std::random_device{}()};
  std::uniform_int_distribution<std::size_t> dist(0, kAlphabet.size() - 1u);
  std::string code = "NGR-";
  for (int i = 0; i < 4; ++i) {
    code.push_back(kAlphabet[dist(rng)]);
  }
  return code;
}

}  // namespace nagrani
