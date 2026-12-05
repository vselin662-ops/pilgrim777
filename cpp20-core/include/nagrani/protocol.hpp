#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace nagrani {

inline constexpr std::uint32_t kUnifiedTariffRub = 400;
inline constexpr std::size_t kMaxOwnerDevices = 3;

enum class TrustStatus {
  Active,
  PendingTrust,
  Blocked,
};

struct UserProfile {
  std::string uid;
  std::string handle;      // e.g. "@vasya_msk"
  std::string phone_hash;  // SHA-256("NGR_CONTACT_V1:" + digits), never plaintext
  std::string name;
  std::string avatar;
  std::string city = "Россия";
  std::string church_id;
  std::string ministry = "parishioner";
  TrustStatus trust_status = TrustStatus::Active;
};

struct DirectEnvelope {
  std::uint64_t id = 0;
  std::string to_uid;
  std::string from_uid;
  std::string kind = "msg";
  std::string blob;
  std::uint64_t timestamp_ms = 0;
};

struct GeneralEnvelope {
  std::uint64_t id = 0;
  std::string from_uid;
  std::string kind = "general";
  std::string blob;
  std::uint64_t timestamp_ms = 0;
};

struct DeviceSlot {
  std::string device_id;
  std::string label;
  std::string hardware_key_id;  // AndroidKeyStore / Secure Enclave alias
  std::uint64_t bound_at_ms = 0;
};

struct SubscriptionEntitlement {
  std::string owner_uid;
  std::uint32_t monthly_price_rub = kUnifiedTariffRub;
  bool active = true;
  bool vpn_enabled = true;
  bool calls_and_chat_enabled = true;
  bool streaming_enabled = true;
  bool large_media_enabled = true;
  bool virtual_card_paused = true;
  bool ai_speaker_paused = true;
  std::vector<DeviceSlot> devices;
};

struct DeviceBindResult {
  bool allowed = false;
  std::size_t active_count = 0;
  std::size_t limit = kMaxOwnerDevices;
  std::string reason;
};

}  // namespace nagrani
