#include "sln3/crypto.hpp"

#include <algorithm>
#include <array>
#include <cstring>
#include <fstream>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <bcrypt.h>
#endif

#if defined(__linux__) && (!defined(__ANDROID__) || __ANDROID_API__ >= 28)
#include <sys/random.h>
#endif

#ifdef SLN3_HAS_LIBOQS
#include <oqs/oqs.h>
#endif

namespace sln3::crypto {
namespace {

inline uint32_t rotr32(uint32_t v, unsigned n) noexcept {
  return (v >> n) | (v << (32u - n));
}

inline uint32_t rotl32(uint32_t v, unsigned n) noexcept {
  return (v << n) | (v >> (32u - n));
}

inline uint32_t load_be32(const uint8_t* p) noexcept {
  return (uint32_t(p[0]) << 24) | (uint32_t(p[1]) << 16) |
         (uint32_t(p[2]) << 8) | uint32_t(p[3]);
}

inline void store_be32(uint8_t* p, uint32_t v) noexcept {
  p[0] = uint8_t(v >> 24);
  p[1] = uint8_t(v >> 16);
  p[2] = uint8_t(v >> 8);
  p[3] = uint8_t(v);
}

inline uint32_t load_le32(const uint8_t* p) noexcept {
  return uint32_t(p[0]) | (uint32_t(p[1]) << 8) |
         (uint32_t(p[2]) << 16) | (uint32_t(p[3]) << 24);
}

inline void store_le32(uint8_t* p, uint32_t v) noexcept {
  p[0] = uint8_t(v);
  p[1] = uint8_t(v >> 8);
  p[2] = uint8_t(v >> 16);
  p[3] = uint8_t(v >> 24);
}

inline void store_le64(uint8_t* p, uint64_t v) noexcept {
  for (int i = 0; i < 8; ++i) {
    p[i] = uint8_t(v >> (8 * i));
  }
}

constexpr std::array<uint32_t, 64> kSha256K = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u};

struct Sha256Ctx {
  std::array<uint32_t, 8> h = {
      0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
      0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u};
  std::array<uint8_t, 64> buf{};
  std::size_t buf_len = 0;
  uint64_t total_bits = 0;

  void compress(const uint8_t* block) noexcept {
    std::array<uint32_t, 64> w{};
    for (int i = 0; i < 16; ++i) w[i] = load_be32(block + i * 4);
    for (int i = 16; i < 64; ++i) {
      const uint32_t s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >> 3);
      const uint32_t s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    uint32_t a = h[0], b = h[1], c = h[2], d = h[3];
    uint32_t e = h[4], f = h[5], g = h[6], hh = h[7];
    for (int i = 0; i < 64; ++i) {
      const uint32_t S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const uint32_t ch = (e & f) ^ ((~e) & g);
      const uint32_t t1 = hh + S1 + ch + kSha256K[i] + w[i];
      const uint32_t S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
      const uint32_t t2 = S0 + maj;
      hh = g; g = f; f = e; e = d + t1;
      d = c; c = b; b = a; a = t1 + t2;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d;
    h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }

  void update(std::span<const uint8_t> data) noexcept {
    total_bits += uint64_t(data.size()) * 8u;
    std::size_t off = 0;
    if (buf_len > 0) {
      const std::size_t take = std::min(64 - buf_len, data.size());
      std::memcpy(buf.data() + buf_len, data.data(), take);
      buf_len += take;
      off += take;
      if (buf_len == 64) {
        compress(buf.data());
        buf_len = 0;
      }
    }
    while (off + 64 <= data.size()) {
      compress(data.data() + off);
      off += 64;
    }
    if (off < data.size()) {
      buf_len = data.size() - off;
      std::memcpy(buf.data(), data.data() + off, buf_len);
    }
  }

  Bytes32 final() noexcept {
    buf[buf_len++] = 0x80u;
    if (buf_len > 56) {
      std::memset(buf.data() + buf_len, 0, 64 - buf_len);
      compress(buf.data());
      buf_len = 0;
    }
    std::memset(buf.data() + buf_len, 0, 56 - buf_len);
    for (int i = 0; i < 8; ++i) {
      buf[56 + i] = uint8_t(total_bits >> (56 - i * 8));
    }
    compress(buf.data());
    Bytes32 out{};
    for (int i = 0; i < 8; ++i) store_be32(out.data() + i * 4, h[i]);
    secure_zero(buf.data(), buf.size());
    return out;
  }
};

// --- TweetNaCl-style constant-time Curve25519 field arithmetic (16 x 16-bit limbs) ---
using Gf = std::array<int64_t, 16>;

void gf_car(Gf& o) noexcept {
  for (int i = 0; i < 16; ++i) {
    o[i] += (1LL << 16);
    const int64_t c = o[i] >> 16;
    o[(i + 1) * (i < 15)] += c - 1 + 37 * (c - 1) * (i == 15);
    o[i] -= c << 16;
  }
}

void gf_sel(Gf& p, Gf& q, int64_t b) noexcept {
  const int64_t c = ~(b - 1);
  for (int i = 0; i < 16; ++i) {
    const int64_t t = c & (p[i] ^ q[i]);
    p[i] ^= t;
    q[i] ^= t;
  }
}

void gf_pack(uint8_t* o, const Gf& n) noexcept {
  Gf t = n;
  gf_car(t);
  gf_car(t);
  gf_car(t);
  Gf m{};
  for (int j = 0; j < 2; ++j) {
    m[0] = t[0] - 0xffed;
    for (int i = 1; i < 15; ++i) {
      m[i] = t[i] - 0xffff - ((m[i - 1] >> 16) & 1);
      m[i - 1] &= 0xffff;
    }
    m[15] = t[15] - 0x7fff - ((m[14] >> 16) & 1);
    const int64_t b = (m[15] >> 16) & 1;
    m[14] &= 0xffff;
    gf_sel(t, m, 1 - b);
  }
  for (int i = 0; i < 16; ++i) {
    o[2 * i] = uint8_t(t[i] & 0xff);
    o[2 * i + 1] = uint8_t(t[i] >> 8);
  }
}

Gf gf_unpack(const uint8_t* n) noexcept {
  Gf o{};
  for (int i = 0; i < 16; ++i) {
    o[i] = int64_t(n[2 * i]) + (int64_t(n[2 * i + 1]) << 8);
  }
  o[15] &= 0x7fff;
  return o;
}

Gf gf_add(const Gf& a, const Gf& b) noexcept {
  Gf o{};
  for (int i = 0; i < 16; ++i) o[i] = a[i] + b[i];
  return o;
}

Gf gf_sub(const Gf& a, const Gf& b) noexcept {
  Gf o{};
  for (int i = 0; i < 16; ++i) o[i] = a[i] - b[i];
  return o;
}

Gf gf_mul(const Gf& a, const Gf& b) noexcept {
  std::array<int64_t, 31> t{};
  for (int i = 0; i < 16; ++i) {
    for (int j = 0; j < 16; ++j) {
      t[i + j] += a[i] * b[j];
    }
  }
  for (int i = 0; i < 15; ++i) t[i] += 38 * t[i + 16];
  Gf o{};
  for (int i = 0; i < 16; ++i) o[i] = t[i];
  gf_car(o);
  gf_car(o);
  return o;
}

Gf gf_sq(const Gf& a) noexcept { return gf_mul(a, a); }

Gf gf_inv(const Gf& i) noexcept {
  Gf c = i;
  for (int a = 253; a >= 0; --a) {
    c = gf_sq(c);
    if (a != 2 && a != 4) c = gf_mul(c, i);
  }
  return c;
}

// --- RFC 8439 ChaCha20 & Poly1305 ---
inline void chacha_qr(uint32_t& a, uint32_t& b, uint32_t& c, uint32_t& d) noexcept {
  a += b; d ^= a; d = rotl32(d, 16);
  c += d; b ^= c; b = rotl32(b, 12);
  a += b; d ^= a; d = rotl32(d, 8);
  c += d; b ^= c; b = rotl32(b, 7);
}

std::array<uint8_t, 64> chacha20_block(const Bytes32& key,
                                       uint32_t counter,
                                       const Nonce12& nonce) noexcept {
  std::array<uint32_t, 16> s = {
      0x61707865u, 0x3320646eu, 0x79622d32u, 0x6b206574u,
      load_le32(key.data() + 0), load_le32(key.data() + 4),
      load_le32(key.data() + 8), load_le32(key.data() + 12),
      load_le32(key.data() + 16), load_le32(key.data() + 20),
      load_le32(key.data() + 24), load_le32(key.data() + 28),
      counter,
      load_le32(nonce.data() + 0), load_le32(nonce.data() + 4), load_le32(nonce.data() + 8)};
  auto x = s;
  for (int i = 0; i < 10; ++i) {
    chacha_qr(x[0], x[4], x[8], x[12]);
    chacha_qr(x[1], x[5], x[9], x[13]);
    chacha_qr(x[2], x[6], x[10], x[14]);
    chacha_qr(x[3], x[7], x[11], x[15]);
    chacha_qr(x[0], x[5], x[10], x[15]);
    chacha_qr(x[1], x[6], x[11], x[12]);
    chacha_qr(x[2], x[7], x[8], x[13]);
    chacha_qr(x[3], x[4], x[9], x[14]);
  }
  std::array<uint8_t, 64> out{};
  for (int i = 0; i < 16; ++i) store_le32(out.data() + i * 4, x[i] + s[i]);
  return out;
}

void chacha20_xor(const Bytes32& key,
                  uint32_t counter,
                  const Nonce12& nonce,
                  std::span<const uint8_t> in,
                  uint8_t* out) noexcept {
  std::size_t off = 0;
  uint32_t ctr = counter;
  std::array<uint8_t, 64> block{};
  const uint8_t* src = in.data();
  const std::size_t total = in.size();
  while (off < total) {
    block = chacha20_block(key, ctr++, nonce);
    const std::size_t n = std::min<std::size_t>(64, total - off);
    std::size_t i = 0;
    for (; i + 8 <= n; i += 8) {
      uint64_t a = 0;
      uint64_t b = 0;
      std::memcpy(&a, src + off + i, 8);
      std::memcpy(&b, block.data() + i, 8);
      a ^= b;
      std::memcpy(out + off + i, &a, 8);
    }
    for (; i < n; ++i) {
      out[off + i] = src[off + i] ^ block[i];
    }
    off += n;
  }
  secure_zero(block.data(), block.size());
}

struct Poly1305Ctx {
  uint32_t r[5]{};
  uint32_t h[5]{};
  uint32_t pad[4]{};
  std::array<uint8_t, 16> buf{};
  std::size_t leftover = 0;

  explicit Poly1305Ctx(const uint8_t key[32]) noexcept {
    r[0] = (load_le32(key + 0)) & 0x3ffffffu;
    r[1] = (load_le32(key + 3) >> 2) & 0x3ffff03u;
    r[2] = (load_le32(key + 6) >> 4) & 0x3ffc0ffu;
    r[3] = (load_le32(key + 9) >> 6) & 0x3f03fffu;
    r[4] = (load_le32(key + 12) >> 8) & 0x00fffffu;
    for (int i = 0; i < 4; ++i) pad[i] = load_le32(key + 16 + i * 4);
  }

  void blocks(const uint8_t* m, std::size_t bytes, bool final_block = false) noexcept {
    const uint32_t hibit = final_block ? 0u : (1u << 24);
    const uint32_t r0 = r[0], r1 = r[1], r2 = r[2], r3 = r[3], r4 = r[4];
    const uint32_t s1 = r1 * 5, s2 = r2 * 5, s3 = r3 * 5, s4 = r4 * 5;
    uint32_t h0 = h[0], h1 = h[1], h2 = h[2], h3 = h[3], h4 = h[4];

    while (bytes >= 16) {
      h0 += (load_le32(m + 0)) & 0x3ffffffu;
      h1 += (load_le32(m + 3) >> 2) & 0x3ffffffu;
      h2 += (load_le32(m + 6) >> 4) & 0x3ffffffu;
      h3 += (load_le32(m + 9) >> 6) & 0x3ffffffu;
      h4 += (load_le32(m + 12) >> 8) | hibit;

      const uint64_t d0 = uint64_t(h0) * r0 + uint64_t(h1) * s4 + uint64_t(h2) * s3 + uint64_t(h3) * s2 + uint64_t(h4) * s1;
      const uint64_t d1 = uint64_t(h0) * r1 + uint64_t(h1) * r0 + uint64_t(h2) * s4 + uint64_t(h3) * s3 + uint64_t(h4) * s2;
      const uint64_t d2 = uint64_t(h0) * r2 + uint64_t(h1) * r1 + uint64_t(h2) * r0 + uint64_t(h3) * s4 + uint64_t(h4) * s3;
      const uint64_t d3 = uint64_t(h0) * r3 + uint64_t(h1) * r2 + uint64_t(h2) * r1 + uint64_t(h3) * r0 + uint64_t(h4) * s4;
      const uint64_t d4 = uint64_t(h0) * r4 + uint64_t(h1) * r3 + uint64_t(h2) * r2 + uint64_t(h3) * r1 + uint64_t(h4) * r0;

      uint64_t c;
      c = d0 >> 26; h0 = uint32_t(d0) & 0x3ffffffu;
      const uint64_t u1 = d1 + c; c = u1 >> 26; h1 = uint32_t(u1) & 0x3ffffffu;
      const uint64_t u2 = d2 + c; c = u2 >> 26; h2 = uint32_t(u2) & 0x3ffffffu;
      const uint64_t u3 = d3 + c; c = u3 >> 26; h3 = uint32_t(u3) & 0x3ffffffu;
      const uint64_t u4 = d4 + c; c = u4 >> 26; h4 = uint32_t(u4) & 0x3ffffffu;
      h0 += uint32_t(c) * 5u;
      c = h0 >> 26; h0 &= 0x3ffffffu;
      h1 += uint32_t(c);

      m += 16;
      bytes -= 16;
    }
    h[0] = h0; h[1] = h1; h[2] = h2; h[3] = h3; h[4] = h4;
  }

  void update(std::span<const uint8_t> data) noexcept {
    std::size_t off = 0;
    if (leftover > 0) {
      const std::size_t want = std::min(16 - leftover, data.size());
      std::memcpy(buf.data() + leftover, data.data(), want);
      leftover += want;
      off += want;
      if (leftover == 16) {
        blocks(buf.data(), 16, false);
        leftover = 0;
      }
    }
    if (data.size() - off >= 16) {
      const std::size_t bulk = ((data.size() - off) / 16) * 16;
      blocks(data.data() + off, bulk, false);
      off += bulk;
    }
    if (off < data.size()) {
      leftover = data.size() - off;
      std::memcpy(buf.data(), data.data() + off, leftover);
    }
  }

  std::array<uint8_t, 16> finish() noexcept {
    if (leftover > 0) {
      buf[leftover] = 1;
      for (std::size_t i = leftover + 1; i < 16; ++i) buf[i] = 0;
      blocks(buf.data(), 16, true);
    }
    uint32_t h0 = h[0], h1 = h[1], h2 = h[2], h3 = h[3], h4 = h[4];
    uint32_t c;
    c = h1 >> 26; h1 &= 0x3ffffffu; h2 += c;
    c = h2 >> 26; h2 &= 0x3ffffffu; h3 += c;
    c = h3 >> 26; h3 &= 0x3ffffffu; h4 += c;
    c = h4 >> 26; h4 &= 0x3ffffffu; h0 += c * 5;
    c = h0 >> 26; h0 &= 0x3ffffffu; h1 += c;

    uint32_t g0 = h0 + 5; c = g0 >> 26; g0 &= 0x3ffffffu;
    uint32_t g1 = h1 + c; c = g1 >> 26; g1 &= 0x3ffffffu;
    uint32_t g2 = h2 + c; c = g2 >> 26; g2 &= 0x3ffffffu;
    uint32_t g3 = h3 + c; c = g3 >> 26; g3 &= 0x3ffffffu;
    uint32_t g4 = h4 + c - (1u << 26);

    uint32_t mask = (g4 >> 31) - 1u;
    g0 &= mask; g1 &= mask; g2 &= mask; g3 &= mask; g4 &= mask;
    mask = ~mask;
    h0 = (h0 & mask) | g0;
    h1 = (h1 & mask) | g1;
    h2 = (h2 & mask) | g2;
    h3 = (h3 & mask) | g3;
    h4 = (h4 & mask) | g4;

    h0 = (h0) | (h1 << 26);
    h1 = (h1 >> 6) | (h2 << 20);
    h2 = (h2 >> 12) | (h3 << 14);
    h3 = (h3 >> 18) | (h4 << 8);

    uint64_t f = uint64_t(h0) + pad[0]; h0 = uint32_t(f);
    f = uint64_t(h1) + pad[1] + (f >> 32); h1 = uint32_t(f);
    f = uint64_t(h2) + pad[2] + (f >> 32); h2 = uint32_t(f);
    f = uint64_t(h3) + pad[3] + (f >> 32); h3 = uint32_t(f);

    std::array<uint8_t, 16> mac{};
    store_le32(mac.data() + 0, h0);
    store_le32(mac.data() + 4, h1);
    store_le32(mac.data() + 8, h2);
    store_le32(mac.data() + 12, h3);
    return mac;
  }
};

std::array<uint8_t, 16> compute_aead_tag(const Bytes32& key,
                                         const Nonce12& nonce,
                                         std::span<const uint8_t> aad,
                                         std::span<const uint8_t> ciphertext) noexcept {
  auto otk_block = chacha20_block(key, 0, nonce);
  Poly1305Ctx poly(otk_block.data());
  secure_zero(otk_block.data(), otk_block.size());
  static const uint8_t zeros[16]{};

  poly.update(aad);
  if (aad.size() % 16 != 0) {
    poly.update(std::span<const uint8_t>(zeros, 16 - (aad.size() % 16)));
  }
  poly.update(ciphertext);
  if (ciphertext.size() % 16 != 0) {
    poly.update(std::span<const uint8_t>(zeros, 16 - (ciphertext.size() % 16)));
  }
  uint8_t lens[16]{};
  store_le64(lens, uint64_t(aad.size()));
  store_le64(lens + 8, uint64_t(ciphertext.size()));
  poly.update(lens);
  secure_zero(lens, sizeof(lens));
  return poly.finish();
}

}  // namespace

void secure_zero(void* ptr, std::size_t len) noexcept {
  volatile uint8_t* p = reinterpret_cast<volatile uint8_t*>(ptr);
  while (len--) {
    *p++ = 0;
  }
}

bool ct_equal(std::span<const uint8_t> a, std::span<const uint8_t> b) noexcept {
  if (a.size() != b.size()) return false;
  uint8_t diff = 0;
  for (std::size_t i = 0; i < a.size(); ++i) {
    diff |= (a[i] ^ b[i]);
  }
  return diff == 0;
}

bool random_bytes(std::span<uint8_t> out) noexcept {
#ifdef _WIN32
  if (out.empty()) return true;
  return BCryptGenRandom(nullptr, out.data(), static_cast<ULONG>(out.size()),
                         BCRYPT_USE_SYSTEM_PREFERRED_RNG) == 0;
#else
#if defined(__linux__) && (!defined(__ANDROID__) || __ANDROID_API__ >= 28)
  std::size_t off = 0;
  while (off < out.size()) {
    const ssize_t r = ::getrandom(out.data() + off, out.size() - off, 0);
    if (r > 0) {
      off += static_cast<std::size_t>(r);
      continue;
    }
    break;
  }
  if (off == out.size()) return true;
#endif
  std::ifstream urandom("/dev/urandom", std::ios::binary);
  if (!urandom) return false;
  urandom.read(reinterpret_cast<char*>(out.data()), static_cast<std::streamsize>(out.size()));
  return urandom.good();
#endif
}

void fast_random_bytes(std::span<uint8_t> out) noexcept {
  if (out.empty()) return;
  constexpr std::size_t kReseedBytes = 1u << 20;  // reseed from OS RNG every 1 MiB
  struct FastRngState {
    Bytes32 key{};
    Nonce12 nonce{};
    uint32_t counter = 0;
    std::array<uint8_t, 64> buf{};
    std::size_t pos = 64;
    std::size_t emitted_since_reseed = kReseedBytes;
    bool seeded = false;

    bool reseed() noexcept {
      if (!random_bytes(key) || !random_bytes(nonce)) return false;
      counter = 0;
      pos = 64;
      emitted_since_reseed = 0;
      seeded = true;
      return true;
    }

    ~FastRngState() {
      secure_zero(key.data(), key.size());
      secure_zero(nonce.data(), nonce.size());
      secure_zero(buf.data(), buf.size());
    }
  };

  thread_local FastRngState state;
  if (!state.seeded || state.emitted_since_reseed >= kReseedBytes || state.counter == 0xffffffffu) {
    if (!state.reseed()) {
      (void)random_bytes(out);
      return;
    }
  }

  std::size_t off = 0;
  while (off < out.size()) {
    if (state.pos >= state.buf.size()) {
      state.buf = chacha20_block(state.key, state.counter++, state.nonce);
      state.pos = 0;
    }
    const std::size_t take = std::min(state.buf.size() - state.pos, out.size() - off);
    std::memcpy(out.data() + off, state.buf.data() + state.pos, take);
    state.pos += take;
    state.emitted_since_reseed += take;
    off += take;
  }
}

Bytes32 sha256(std::span<const uint8_t> data) noexcept {
  Sha256Ctx ctx;
  ctx.update(data);
  return ctx.final();
}

Bytes32 hmac_sha256(std::span<const uint8_t> key, std::span<const uint8_t> data) noexcept {
  std::array<uint8_t, 64> k_pad{};
  if (key.size() > 64) {
    const Bytes32 hashed = sha256(key);
    std::memcpy(k_pad.data(), hashed.data(), hashed.size());
  } else if (!key.empty()) {
    std::memcpy(k_pad.data(), key.data(), key.size());
  }
  std::array<uint8_t, 64> i_pad{};
  std::array<uint8_t, 64> o_pad{};
  for (std::size_t i = 0; i < 64; ++i) {
    const uint8_t kb = k_pad[i];
    i_pad[i] = kb ^ 0x36u;
    o_pad[i] = kb ^ 0x5cu;
  }

  Sha256Ctx inner;
  inner.update(i_pad);
  inner.update(data);
  const Bytes32 inner_hash = inner.final();

  Sha256Ctx outer;
  outer.update(o_pad);
  outer.update(inner_hash);
  const Bytes32 mac = outer.final();

  secure_zero(k_pad.data(), k_pad.size());
  secure_zero(i_pad.data(), i_pad.size());
  secure_zero(o_pad.data(), o_pad.size());
  return mac;
}

Bytes32 hkdf_extract(std::span<const uint8_t> salt, std::span<const uint8_t> ikm) noexcept {
  if (salt.empty()) {
    static const Bytes32 zero_salt{};
    return hmac_sha256(zero_salt, ikm);
  }
  return hmac_sha256(salt, ikm);
}

std::vector<uint8_t> hkdf_expand(const Bytes32& prk,
                                 std::span<const uint8_t> info,
                                 std::size_t okm_len) {
  std::vector<uint8_t> okm;
  okm.reserve(okm_len);
  Bytes32 prev{};
  std::size_t prev_len = 0;
  uint8_t counter = 1;
  while (okm.size() < okm_len) {
    std::vector<uint8_t> msg;
    msg.reserve(prev_len + info.size() + 1);
    if (prev_len > 0) msg.insert(msg.end(), prev.begin(), prev.begin() + prev_len);
    msg.insert(msg.end(), info.begin(), info.end());
    msg.push_back(counter++);
    prev = hmac_sha256(prk, msg);
    secure_zero(msg.data(), msg.size());
    prev_len = 32;
    const std::size_t take = std::min<std::size_t>(32, okm_len - okm.size());
    okm.insert(okm.end(), prev.begin(), prev.begin() + take);
  }
  secure_zero(prev.data(), prev.size());
  return okm;
}

Bytes32 x25519_clamp(Bytes32 scalar) noexcept {
  scalar[0] &= 248u;
  scalar[31] &= 127u;
  scalar[31] |= 64u;
  return scalar;
}

bool x25519_shared(Bytes32& out_shared,
                   const Bytes32& secret_key,
                   const Bytes32& peer_public) noexcept {
  Bytes32 z = x25519_clamp(secret_key);
  const Gf x = gf_unpack(peer_public.data());

  Gf a{}; a[0] = 1;
  Gf b = x;
  Gf c{};
  Gf d{}; d[0] = 1;
  Gf e{};
  Gf f{};
  Gf t121665{};
  t121665[0] = 0xdb41;
  t121665[1] = 1;

  for (int i = 254; i >= 0; --i) {
    const int64_t r = (z[i >> 3] >> (i & 7)) & 1;
    gf_sel(a, b, r);
    gf_sel(c, d, r);
    e = gf_add(a, c);
    a = gf_sub(a, c);
    c = gf_add(b, d);
    b = gf_sub(b, d);
    d = gf_sq(e);
    f = gf_sq(a);
    a = gf_mul(c, a);
    c = gf_mul(b, e);
    e = gf_add(a, c);
    a = gf_sub(a, c);
    b = gf_sq(a);
    c = gf_sub(d, f);
    a = gf_mul(c, t121665);
    a = gf_add(a, d);
    c = gf_mul(c, a);
    a = gf_mul(d, f);
    d = gf_mul(b, x);
    b = gf_sq(e);
    gf_sel(a, b, r);
    gf_sel(c, d, r);
  }
  c = gf_inv(c);
  a = gf_mul(a, c);
  gf_pack(out_shared.data(), a);
  secure_zero(z.data(), z.size());

  // Reject all-zero low-order shared secret per RFC 7748 Section 6.1
  uint8_t acc = 0;
  for (uint8_t byte : out_shared) acc |= byte;
  return acc != 0;
}

Bytes32 x25519_public(const Bytes32& secret_key) noexcept {
  Bytes32 basepoint{};
  basepoint[0] = 9;
  Bytes32 pub{};
  (void)x25519_shared(pub, secret_key, basepoint);
  return pub;
}

void aead_encrypt_into(uint8_t* out_ct_and_tag,
                       const Bytes32& key,
                       const Nonce12& nonce,
                       std::span<const uint8_t> aad,
                       std::span<const uint8_t> plaintext) noexcept {
  if (!plaintext.empty()) {
    chacha20_xor(key, 1, nonce, plaintext, out_ct_and_tag);
  }
  const auto tag = compute_aead_tag(key, nonce, aad,
                                    std::span<const uint8_t>(out_ct_and_tag, plaintext.size()));
  std::memcpy(out_ct_and_tag + plaintext.size(), tag.data(), kTagLen);
}

std::vector<uint8_t> aead_encrypt(const Bytes32& key,
                                  const Nonce12& nonce,
                                  std::span<const uint8_t> aad,
                                  std::span<const uint8_t> plaintext) {
  std::vector<uint8_t> out(plaintext.size() + kTagLen);
  aead_encrypt_into(out.data(), key, nonce, aad, plaintext);
  return out;
}

bool aead_decrypt(std::vector<uint8_t>& out_plaintext,
                  const Bytes32& key,
                  const Nonce12& nonce,
                  std::span<const uint8_t> aad,
                  std::span<const uint8_t> ciphertext_and_tag) {
  if (ciphertext_and_tag.size() < kTagLen) return false;
  const std::size_t ct_len = ciphertext_and_tag.size() - kTagLen;
  const auto ct = ciphertext_and_tag.subspan(0, ct_len);
  const auto provided_tag = ciphertext_and_tag.subspan(ct_len, kTagLen);
  const auto expected_tag = compute_aead_tag(key, nonce, aad, ct);
  if (!ct_equal(provided_tag, expected_tag)) return false;
  out_plaintext.resize(ct_len);
  if (ct_len > 0) {
    chacha20_xor(key, 1, nonce, ct, out_plaintext.data());
  }
  return true;
}

Nonce12 make_counter_nonce(uint32_t direction_salt, uint64_t counter) noexcept {
  Nonce12 n{};
  store_be32(n.data(), direction_salt);
  store_le64(n.data() + 4, counter);
  return n;
}

EpochTagKey prepare_epoch_tag_key(const Bytes32& psk) noexcept {
  std::array<uint8_t, 64> i_pad{};
  std::array<uint8_t, 64> o_pad{};
  for (std::size_t i = 0; i < 64; ++i) {
    const uint8_t kb = (i < psk.size()) ? psk[i] : 0u;
    i_pad[i] = kb ^ 0x36u;
    o_pad[i] = kb ^ 0x5cu;
  }
  Sha256Ctx inner;
  inner.compress(i_pad.data());
  Sha256Ctx outer;
  outer.compress(o_pad.data());
  secure_zero(i_pad.data(), i_pad.size());
  secure_zero(o_pad.data(), o_pad.size());
  return EpochTagKey{inner.h, outer.h};
}

std::array<uint8_t, kEpochTagLen> compute_epoch_tag_fast(const EpochTagKey& key,
                                                         uint64_t epoch_bucket,
                                                         std::span<const uint8_t> nonce16) noexcept {
  static constexpr char kLabel[] = "SLN3-EPOCH";
  const std::size_t n_len = nonce16.size() <= 32 ? nonce16.size() : 32;
  uint8_t msg[10 + 8 + 32];
  std::memcpy(msg, kLabel, 10);
  for (int i = 0; i < 8; ++i) {
    msg[10 + i] = uint8_t((epoch_bucket >> ((7 - i) * 8)) & 0xffu);
  }
  if (n_len > 0) {
    std::memcpy(msg + 18, nonce16.data(), n_len);
  }

  Sha256Ctx inner;
  inner.h = key.inner_h;
  inner.total_bits = 512u; // 64-byte i_pad already compressed
  inner.update(std::span<const uint8_t>(msg, 18 + n_len));
  const Bytes32 inner_hash = inner.final();

  Sha256Ctx outer;
  outer.h = key.outer_h;
  outer.total_bits = 512u; // 64-byte o_pad already compressed
  outer.update(inner_hash);
  const Bytes32 mac = outer.final();

  std::array<uint8_t, kEpochTagLen> tag{};
  std::memcpy(tag.data(), mac.data(), kEpochTagLen);
  return tag;
}

std::array<uint8_t, kEpochTagLen> compute_epoch_tag(const Bytes32& psk,
                                                    uint64_t epoch_bucket,
                                                    std::span<const uint8_t> nonce16) noexcept {
  return compute_epoch_tag_fast(prepare_epoch_tag_key(psk), epoch_bucket, nonce16);
}

bool pq_is_available() noexcept {
#ifdef SLN3_HAS_LIBOQS
  return OQS_KEM_alg_is_enabled(OQS_KEM_alg_ml_kem_1024) != 0;
#else
  return false;
#endif
}

PqKeyPair pq_keygen() {
  PqKeyPair kp;
#ifdef SLN3_HAS_LIBOQS
  OQS_KEM* kem = OQS_KEM_new(OQS_KEM_alg_ml_kem_1024);
  if (!kem) return kp;
  kp.public_key.resize(kem->length_public_key);
  kp.secret_key.resize(kem->length_secret_key);
  if (OQS_KEM_keypair(kem, kp.public_key.data(), kp.secret_key.data()) == OQS_SUCCESS) {
    kp.enabled = true;
  } else {
    kp.public_key.clear();
    kp.secret_key.clear();
  }
  OQS_KEM_free(kem);
#endif
  return kp;
}

bool pq_encapsulate(std::span<const uint8_t> server_pk,
                    std::vector<uint8_t>& out_ciphertext,
                    std::vector<uint8_t>& out_shared_secret) {
#ifdef SLN3_HAS_LIBOQS
  OQS_KEM* kem = OQS_KEM_new(OQS_KEM_alg_ml_kem_1024);
  if (!kem || server_pk.size() != kem->length_public_key) {
    if (kem) OQS_KEM_free(kem);
    return false;
  }
  out_ciphertext.resize(kem->length_ciphertext);
  out_shared_secret.resize(kem->length_shared_secret);
  const OQS_STATUS st = OQS_KEM_encaps(kem, out_ciphertext.data(), out_shared_secret.data(), server_pk.data());
  OQS_KEM_free(kem);
  return st == OQS_SUCCESS;
#else
  (void)server_pk;
  (void)out_ciphertext;
  (void)out_shared_secret;
  return false;
#endif
}

bool pq_decapsulate(std::span<const uint8_t> secret_key,
                    std::span<const uint8_t> ciphertext,
                    std::vector<uint8_t>& out_shared_secret) {
#ifdef SLN3_HAS_LIBOQS
  OQS_KEM* kem = OQS_KEM_new(OQS_KEM_alg_ml_kem_1024);
  if (!kem || secret_key.size() != kem->length_secret_key || ciphertext.size() != kem->length_ciphertext) {
    if (kem) OQS_KEM_free(kem);
    return false;
  }
  out_shared_secret.resize(kem->length_shared_secret);
  const OQS_STATUS st = OQS_KEM_decaps(kem, out_shared_secret.data(), ciphertext.data(), secret_key.data());
  OQS_KEM_free(kem);
  return st == OQS_SUCCESS;
#else
  (void)secret_key;
  (void)ciphertext;
  (void)out_shared_secret;
  return false;
#endif
}

std::string to_hex(std::span<const uint8_t> data) {
  static constexpr char kHex[] = "0123456789abcdef";
  std::string out;
  out.reserve(data.size() * 2);
  for (uint8_t b : data) {
    out.push_back(kHex[(b >> 4) & 0x0f]);
    out.push_back(kHex[b & 0x0f]);
  }
  return out;
}

bool from_hex(const std::string& hex, std::vector<uint8_t>& out) {
  if (hex.size() % 2 != 0) return false;
  out.clear();
  out.reserve(hex.size() / 2);
  auto nibble = [](char c) -> int {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
  };
  for (std::size_t i = 0; i < hex.size(); i += 2) {
    const int hi = nibble(hex[i]);
    const int lo = nibble(hex[i + 1]);
    if (hi < 0 || lo < 0) return false;
    out.push_back(uint8_t((hi << 4) | lo));
  }
  return true;
}

}  // namespace sln3::crypto
