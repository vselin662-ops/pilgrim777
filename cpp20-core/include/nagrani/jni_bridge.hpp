#pragma once

#include <cstddef>

#ifdef __cplusplus
extern "C" {
#endif

// Portable C ABI bindings for Android NDK JNI, Swift/ObjC, or C# P/Invoke.
// Writes null-terminated lowercase hex SHA-256("NGR_CONTACT_V1:" + digits) into out_hex (min 65 bytes).
int ngr_hash_phone(const char* raw_phone, char* out_hex, std::size_t out_cap);

// Normalizes "@handle" into out_handle. Returns length written or 0 if invalid.
int ngr_normalize_handle(const char* raw_handle, char* out_handle, std::size_t out_cap);

// Generates a guest call room code ("NGR-XXXX") into out_code (min 9 bytes).
int ngr_generate_room_code(char* out_code, std::size_t out_cap);

#ifdef __cplusplus
}
#endif
