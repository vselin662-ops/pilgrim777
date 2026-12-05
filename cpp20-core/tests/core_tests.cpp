#include "nagrani/contact_hasher.hpp"
#include "nagrani/jni_bridge.hpp"
#include "nagrani/protocol.hpp"
#include "nagrani/relay_engine.hpp"

#include <cassert>
#include <iostream>
#include <string>
#include <vector>

int main() {
  // 1. Standard NIST SHA-256 test vector ("abc")
  assert(nagrani::sha256_hex("abc") ==
         "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

  // 2. Phone normalization & salted SHA-256 domain parity
  assert(nagrani::normalize_phone_digits("+7 (900) 123-45-67") == "79001234567");
  assert(nagrani::normalize_phone_digits("8-900-123-45-67") == "79001234567");
  assert(nagrani::normalize_phone_digits("9001234567") == "79001234567");
  assert(nagrani::normalize_phone_digits("12345").empty());

  const auto h1 = nagrani::hash_phone_v1("+7 (900) 123-45-67");
  const auto h2 = nagrani::hash_phone_v1("8 900 123 45 67");
  assert(h1.has_value() && h2.has_value() && *h1 == *h2);
  assert(*h1 == nagrani::sha256_hex("NGR_CONTACT_V1:79001234567"));

  // 3. C ABI parity test
  char c_hex[65]{};
  assert(ngr_hash_phone("+7 900 123-45-67", c_hex, sizeof(c_hex)) == 64);
  assert(std::string(c_hex) == *h1);

  // 4. @handle normalization & NGR-XXXX room code
  assert(nagrani::normalize_handle("@@Vasya_Msk!") == "@vasya_msk");
  const std::string room = nagrani::generate_room_code();
  assert(room.size() == 8u && room.rfind("NGR-", 0) == 0);

  // 5. Blind contact matching & @handle lookup in RelayEngine
  nagrani::RelayEngine engine;
  nagrani::UserProfile vasya;
  vasya.uid = "PLN-VASYA01";
  vasya.handle = "@Vasya_MSK";
  vasya.phone_hash = *h1;
  vasya.name = "Василий Петров";
  engine.upsert_profile(std::move(vasya));

  const auto by_handle = engine.find_by_handle("vasya_msk");
  assert(by_handle.has_value() && by_handle->uid == "PLN-VASYA01");

  const std::vector<std::string> queried_hashes = {
      *h1,
      nagrani::sha256_hex("NGR_CONTACT_V1:79990000000"),
  };
  const auto matches = engine.match_contact_hashes(queried_hashes);
  assert(matches.size() == 1u && matches[0].uid == "PLN-VASYA01");

  // 6. Message relay (direct + general)
  assert(engine.enqueue_direct("PLN-A", "PLN-VASYA01", "msg", "{\"text\":\"Привет\"}"));
  const auto polled = engine.poll_direct("PLN-VASYA01");
  assert(polled.size() == 1u && polled[0].from_uid == "PLN-A");
  assert(engine.poll_direct("PLN-VASYA01").empty());

  const auto gid = engine.post_general("PLN-A", "general", "{\"text\":\"Мир вам\"}");
  assert(gid == 1u);
  assert(engine.get_general(0).size() == 1u);

  // 7. 400 RUB / month unified tariff, max 3 owner devices (anti-sharing)
  assert(engine.bind_owner_device("PLN-VASYA01", {"dev-1", "Pixel 9", "hw-1", 0}).allowed);
  assert(engine.bind_owner_device("PLN-VASYA01", {"dev-2", "MacBook", "hw-2", 0}).allowed);
  assert(engine.bind_owner_device("PLN-VASYA01", {"dev-3", "iPad", "hw-3", 0}).allowed);
  const auto fourth = engine.bind_owner_device("PLN-VASYA01", {"dev-4", "Другой телефон", "hw-4", 0});
  assert(!fourth.allowed && fourth.limit == 3u);

  const auto ent = engine.get_entitlement("PLN-VASYA01");
  assert(ent.monthly_price_rub == 400u && ent.virtual_card_paused && ent.ai_speaker_paused);

  std::cout << "All C++20 core tests passed (" << room << ", hash=" << h1->substr(0, 12) << "...)\n";
  return 0;
}
