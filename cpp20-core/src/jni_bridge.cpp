#include "nagrani/jni_bridge.hpp"

#include "nagrani/contact_hasher.hpp"

#include <algorithm>
#include <cstring>

namespace {

int copy_string_to_buf(const std::string& src, char* dst, std::size_t cap) {
  if (!dst || cap == 0) return 0;
  const std::size_t n = std::min(src.size(), cap - 1u);
  if (n > 0) {
    std::memcpy(dst, src.data(), n);
  }
  dst[n] = '\0';
  return static_cast<int>(n);
}

}  // namespace

extern "C" {

int ngr_hash_phone(const char* raw_phone, char* out_hex, std::size_t out_cap) {
  if (!raw_phone || !out_hex || out_cap < 65u) return 0;
  const auto hashed = nagrani::hash_phone_v1(raw_phone);
  if (!hashed.has_value()) return 0;
  return copy_string_to_buf(*hashed, out_hex, out_cap);
}

int ngr_normalize_handle(const char* raw_handle, char* out_handle, std::size_t out_cap) {
  if (!raw_handle || !out_handle || out_cap == 0) return 0;
  const std::string normalized = nagrani::normalize_handle(raw_handle);
  if (normalized.size() < 4u) return 0;
  return copy_string_to_buf(normalized, out_handle, out_cap);
}

int ngr_generate_room_code(char* out_code, std::size_t out_cap) {
  if (!out_code || out_cap < 9u) return 0;
  return copy_string_to_buf(nagrani::generate_room_code(), out_code, out_cap);
}

}  // extern "C"

#ifdef __ANDROID__
#include <jni.h>

extern "C" JNIEXPORT jstring JNICALL
Java_com_piligrim_vpn_NativeCore_hashPhone(JNIEnv* env, jobject /*thiz*/, jstring raw_phone) {
  if (!raw_phone) return nullptr;
  const char* chars = env->GetStringUTFChars(raw_phone, nullptr);
  const auto hashed = nagrani::hash_phone_v1(chars ? chars : "");
  env->ReleaseStringUTFChars(raw_phone, chars);
  if (!hashed.has_value()) return nullptr;
  return env->NewStringUTF(hashed->c_str());
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_piligrim_vpn_NativeCore_generateRoomCode(JNIEnv* env, jobject /*thiz*/) {
  const std::string code = nagrani::generate_room_code();
  return env->NewStringUTF(code.c_str());
}
#endif
