#include "nagrani/relay_engine.hpp"

#include "nagrani/contact_hasher.hpp"

#include <algorithm>
#include <chrono>
#include <mutex>
#include <unordered_set>

namespace nagrani {

std::uint64_t RelayEngine::now_ms() noexcept {
  using namespace std::chrono;
  return static_cast<std::uint64_t>(
      duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count());
}

void RelayEngine::upsert_profile(UserProfile profile) {
  if (profile.uid.empty()) return;

  if (!profile.handle.empty()) {
    profile.handle = normalize_handle(profile.handle);
  }

  std::unique_lock lock(mu_);

  if (const auto prev = users_by_uid_.find(profile.uid); prev != users_by_uid_.end()) {
    if (!prev->second.handle.empty()) {
      uid_by_handle_.erase(prev->second.handle);
    }
    if (!prev->second.phone_hash.empty()) {
      uid_by_phone_hash_.erase(prev->second.phone_hash);
    }
  }

  if (!profile.handle.empty()) {
    uid_by_handle_[profile.handle] = profile.uid;
  }
  if (!profile.phone_hash.empty()) {
    uid_by_phone_hash_[profile.phone_hash] = profile.uid;
  }

  users_by_uid_[profile.uid] = std::move(profile);
}

std::vector<UserProfile> RelayEngine::list_members(std::size_t limit) const {
  std::shared_lock lock(mu_);
  std::vector<UserProfile> out;
  out.reserve(std::min(limit, users_by_uid_.size()));
  for (const auto& [uid, user] : users_by_uid_) {
    out.push_back(user);
    if (out.size() >= limit) break;
  }
  return out;
}

std::optional<UserProfile> RelayEngine::find_by_uid(std::string_view uid) const {
  std::shared_lock lock(mu_);
  if (const auto it = users_by_uid_.find(std::string(uid)); it != users_by_uid_.end()) {
    return it->second;
  }
  return std::nullopt;
}

std::optional<UserProfile> RelayEngine::find_by_handle(std::string_view raw_handle) const {
  const std::string normalized = normalize_handle(raw_handle);
  if (normalized.empty()) return std::nullopt;

  std::shared_lock lock(mu_);
  const auto id_it = uid_by_handle_.find(normalized);
  if (id_it == uid_by_handle_.end()) return std::nullopt;
  const auto user_it = users_by_uid_.find(id_it->second);
  if (user_it == users_by_uid_.end()) return std::nullopt;
  return user_it->second;
}

std::vector<UserProfile> RelayEngine::match_contact_hashes(
    std::span<const std::string> hashes) const {
  std::shared_lock lock(mu_);
  std::vector<UserProfile> matched;
  std::unordered_set<std::string> seen_uids;

  for (const std::string& h : hashes) {
    if (h.empty()) continue;
    const auto id_it = uid_by_phone_hash_.find(h);
    if (id_it == uid_by_phone_hash_.end()) continue;
    if (!seen_uids.insert(id_it->second).second) continue;

    if (const auto user_it = users_by_uid_.find(id_it->second); user_it != users_by_uid_.end()) {
      matched.push_back(user_it->second);
    }
  }
  return matched;
}

bool RelayEngine::enqueue_direct(std::string from_uid,
                                 std::string to_uid,
                                 std::string kind,
                                 std::string blob) {
  if (from_uid.empty() || to_uid.empty() || blob.empty()) return false;
  std::unique_lock lock(mu_);
  direct_queues_[to_uid].push_back(DirectEnvelope{
      .id = next_direct_id_++,
      .to_uid = std::move(to_uid),
      .from_uid = std::move(from_uid),
      .kind = std::move(kind),
      .blob = std::move(blob),
      .timestamp_ms = now_ms(),
  });
  return true;
}

std::vector<DirectEnvelope> RelayEngine::poll_direct(std::string_view uid) {
  std::unique_lock lock(mu_);
  const auto it = direct_queues_.find(std::string(uid));
  if (it == direct_queues_.end()) return {};
  auto out = std::move(it->second);
  direct_queues_.erase(it);
  return out;
}

std::uint64_t RelayEngine::post_general(std::string from_uid, std::string kind, std::string blob) {
  if (from_uid.empty() || blob.empty()) return 0;
  std::unique_lock lock(mu_);
  const std::uint64_t assigned_id = next_general_id_++;
  general_ring_.push_back(GeneralEnvelope{
      .id = assigned_id,
      .from_uid = std::move(from_uid),
      .kind = std::move(kind),
      .blob = std::move(blob),
      .timestamp_ms = now_ms(),
  });
  constexpr std::size_t kMaxGeneralHistory = 500;
  if (general_ring_.size() > kMaxGeneralHistory) {
    general_ring_.erase(general_ring_.begin(),
                        general_ring_.begin() + static_cast<std::ptrdiff_t>(
                                                    general_ring_.size() - kMaxGeneralHistory));
  }
  return assigned_id;
}

std::vector<GeneralEnvelope> RelayEngine::get_general(std::uint64_t since_id) const {
  std::shared_lock lock(mu_);
  if (general_ring_.empty()) return {};
  if (since_id == 0) {
    constexpr std::size_t kInitialWindow = 100;
    const std::size_t start =
        general_ring_.size() > kInitialWindow ? (general_ring_.size() - kInitialWindow) : 0;
    return {general_ring_.begin() + static_cast<std::ptrdiff_t>(start), general_ring_.end()};
  }

  std::vector<GeneralEnvelope> out;
  for (const auto& msg : general_ring_) {
    if (msg.id > since_id) {
      out.push_back(msg);
      if (out.size() >= 150) break;
    }
  }
  return out;
}

DeviceBindResult RelayEngine::bind_owner_device(std::string owner_uid, DeviceSlot slot) {
  if (owner_uid.empty() || slot.device_id.empty()) {
    return DeviceBindResult{false, 0, kMaxOwnerDevices, "invalid_owner_or_device"};
  }

  std::unique_lock lock(mu_);
  auto& ent = entitlements_[owner_uid];
  if (ent.owner_uid.empty()) {
    ent.owner_uid = owner_uid;
  }

  for (auto& existing : ent.devices) {
    if (existing.device_id == slot.device_id) {
      existing.label = std::move(slot.label);
      if (!slot.hardware_key_id.empty()) {
        existing.hardware_key_id = std::move(slot.hardware_key_id);
      }
      return DeviceBindResult{true, ent.devices.size(), kMaxOwnerDevices, "rebound_existing"};
    }
  }

  if (ent.devices.size() >= kMaxOwnerDevices) {
    return DeviceBindResult{
        false,
        ent.devices.size(),
        kMaxOwnerDevices,
        "owner_device_limit_reached",
    };
  }

  if (slot.bound_at_ms == 0) {
    slot.bound_at_ms = now_ms();
  }
  ent.devices.push_back(std::move(slot));
  return DeviceBindResult{true, ent.devices.size(), kMaxOwnerDevices, "device_bound"};
}

SubscriptionEntitlement RelayEngine::get_entitlement(std::string_view owner_uid) const {
  std::shared_lock lock(mu_);
  if (const auto it = entitlements_.find(std::string(owner_uid)); it != entitlements_.end()) {
    return it->second;
  }
  SubscriptionEntitlement def;
  def.owner_uid = std::string(owner_uid);
  return def;
}

}  // namespace nagrani
