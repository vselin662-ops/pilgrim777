#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <span>
#include <string>
#include <vector>

namespace sln3::crypto {

constexpr std::size_t kKeyLen = 32;
constexpr std::size_t kNonceLen = 12;
constexpr std::size_t kTagLen = 16;
constexpr std::size_t kEpochTagLen = 8;

using Bytes32 = std::array<uint8_t, kKeyLen>;
using Nonce12 = std::array<uint8_t, kNonceLen>;

// Secure memory zeroing (resistant to dead-store elimination)
void secure_zero(void* ptr, std::size_t len) noexcept;

// Constant-time byte comparison
bool ct_equal(std::span<const uint8_t> a, std::span<const uint8_t> b) noexcept;

// OS CSPRNG (/dev/urandom / getrandom) - use for keys, handshakes, and nonces
bool random_bytes(std::span<uint8_t> out) noexcept;

// Thread-local ChaCha20 CSPRNG seeded from OS RNG (reseeded every 1 MiB).
// Zero per-packet syscalls; use ONLY for non-key padding and outer random tail bytes.
void fast_random_bytes(std::span<uint8_t> out) noexcept;

// SHA-256 (FIPS 180-4)
Bytes32 sha256(std::span<const uint8_t> data) noexcept;

// HMAC-SHA256 (RFC 2104)
Bytes32 hmac_sha256(std::span<const uint8_t> key, std::span<const uint8_t> data) noexcept;

// HKDF-SHA256 (RFC 5869)
Bytes32 hkdf_extract(std::span<const uint8_t> salt, std::span<const uint8_t> ikm) noexcept;
std::vector<uint8_t> hkdf_expand(const Bytes32& prk,
                                 std::span<const uint8_t> info,
                                 std::size_t okm_len);

// X25519 ECDH (RFC 7748)
Bytes32 x25519_clamp(Bytes32 scalar) noexcept;
Bytes32 x25519_public(const Bytes32& secret_key) noexcept;
bool x25519_shared(Bytes32& out_shared,
                   const Bytes32& secret_key,
                   const Bytes32& peer_public) noexcept;

// ChaCha20-Poly1305 AEAD (RFC 8439)
void aead_encrypt_into(uint8_t* out_ct_and_tag,
                       const Bytes32& key,
                       const Nonce12& nonce,
                       std::span<const uint8_t> aad,
                       std::span<const uint8_t> plaintext) noexcept;

std::vector<uint8_t> aead_encrypt(const Bytes32& key,
                                  const Nonce12& nonce,
                                  std::span<const uint8_t> aad,
                                  std::span<const uint8_t> plaintext);

bool aead_decrypt(std::vector<uint8_t>& out_plaintext,
                  const Bytes32& key,
                  const Nonce12& nonce,
                  std::span<const uint8_t> aad,
                  std::span<const uint8_t> ciphertext_and_tag);

// Builds a deterministic 96-bit AEAD nonce: 4-byte domain salt || 8-byte little-endian counter
Nonce12 make_counter_nonce(uint32_t direction_salt, uint64_t counter) noexcept;

// Precomputed HMAC-SHA256 inner/outer midstates for a 32-byte PSK (cuts epoch tag cost by 2x)
struct EpochTagKey {
  std::array<uint32_t, 8> inner_h{};
  std::array<uint32_t, 8> outer_h{};
};

EpochTagKey prepare_epoch_tag_key(const Bytes32& psk) noexcept;

// Zero-signature 8-byte epoch tag: HMAC-SHA256(psk, "SLN3-EPOCH" || be64(epoch) || nonce16)[0..7]
std::array<uint8_t, kEpochTagLen> compute_epoch_tag(const Bytes32& psk,
                                                    uint64_t epoch_bucket,
                                                    std::span<const uint8_t> nonce16) noexcept;

std::array<uint8_t, kEpochTagLen> compute_epoch_tag_fast(const EpochTagKey& key,
                                                         uint64_t epoch_bucket,
                                                         std::span<const uint8_t> nonce16) noexcept;

// Optional FIPS-203 ML-KEM-1024 hybrid wrapper (uses liboqs when SLN3_HAS_LIBOQS is defined)
struct PqKeyPair {
  bool enabled = false;
  std::vector<uint8_t> public_key;
  std::vector<uint8_t> secret_key;
};

bool pq_is_available() noexcept;
PqKeyPair pq_keygen();
bool pq_encapsulate(std::span<const uint8_t> server_pk,
                    std::vector<uint8_t>& out_ciphertext,
                    std::vector<uint8_t>& out_shared_secret);
bool pq_decapsulate(std::span<const uint8_t> secret_key,
                    std::span<const uint8_t> ciphertext,
                    std::vector<uint8_t>& out_shared_secret);

// Hex helpers for provisioning & credentials (`client_id:64hex_psk`)
std::string to_hex(std::span<const uint8_t> data);
bool from_hex(const std::string& hex, std::vector<uint8_t>& out);

}  // namespace sln3::crypto
