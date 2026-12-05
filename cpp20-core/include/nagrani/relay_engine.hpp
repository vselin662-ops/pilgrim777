#pragma once

#include "nagrani/protocol.hpp"

#include <cstdint>
#include <optional>
#include <shared_mutex>
#include <span>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace nagrani {

class RelayEngine {
 public:
  void upsert_profile(UserProfile profile);

  [[nodiscard]] std::vector<UserProfile> list_members(std::size_t limit = 200) const;
  [[nodiscard]] std::optional<UserProfile> find_by_uid(std::string_view uid) const;
  [[nodiscard]] std::optional<UserProfile> find_by_handle(std::string_view raw_handle) const;

  // Blind contact discovery: returns matching public profiles without storing queried hashes.
  [[nodiscard]] std::vector<UserProfile> match_contact_hashes(
      std::span<const std::string> hashes) const;

  bool enqueue_direct(std::string from_uid, std::string to_uid, std::string kind, std::string blob);
  [[nodiscard]] std::vector<DirectEnvelope> poll_direct(std::string_view uid);

  std::uint64_t post_general(std::string from_uid, std::string kind, std::string blob);
  [[nodiscard]] std::vector<GeneralEnvelope> get_general(std::uint64_t since_id) const;

  // One owner (400 RUB / month) -> max 3 bound personal devices (anti-sharing lock).
  DeviceBindResult bind_owner_device(std::string owner_uid, DeviceSlot slot);
  [[nodiscard]] SubscriptionEntitlement get_entitlement(std::string_view owner_uid) const;

 private:
  [[nodiscard]] static std::uint64_t now_ms() noexcept;

  mutable std::shared_mutex mu_;
  std::unordered_map<std::string, UserProfile> users_by_uid_;
  std::unordered_map<std::string, std::string> uid_by_handle_;
  std::unordered_map<std::string, std::string> uid_by_phone_hash_;

  std::uint64_t next_direct_id_ = 1;
  std::unordered_map<std::string, std::vector<DirectEnvelope>> direct_queues_;

  std::uint64_t next_general_id_ = 1;
  std::vector<GeneralEnvelope> general_ring_;

  std::unordered_map<std::string, SubscriptionEntitlement> entitlements_;
};

}  // namespace nagrani
