#pragma once

#include <array>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <string_view>

namespace nagrani {

inline constexpr std::string_view kContactHashDomain = "NGR_CONTACT_V1:";

[[nodiscard]] std::array<std::uint8_t, 32> sha256_bytes(std::span<const std::uint8_t> data);
[[nodiscard]] std::string sha256_hex(std::string_view text);

// Normalizes phone input into digits (e.g. "+7 (900) 123-45-67" -> "79001234567",
// "89001234567" -> "79001234567"). Returns empty string if fewer than 7 digits.
[[nodiscard]] std::string normalize_phone_digits(std::string_view raw_phone);

// Computes SHA-256("NGR_CONTACT_V1:" + normalize_phone_digits(raw_phone)).
[[nodiscard]] std::optional<std::string> hash_phone_v1(std::string_view raw_phone);

// Normalizes "@handle" to lowercase [a-z0-9_], max 24 chars, prefixed with "@".
[[nodiscard]] std::string normalize_handle(std::string_view raw_handle);

// Generates a room code in "NGR-XXXX" format matching Web/Android call invites.
[[nodiscard]] std::string generate_room_code();

}  // namespace nagrani
