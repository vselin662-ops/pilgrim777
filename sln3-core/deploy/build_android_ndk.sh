#!/usr/bin/env bash
set -euo pipefail

# Builds libsln3.so (SLN-3 v3 Chameleon C++20 core) for Android ABIs into jniLibs
APP_DIR="${1:-/root/piligrim-app-v2}"
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NDK_DIR="${ANDROID_NDK_HOME:-}"

if [ -z "$NDK_DIR" ] && [ -d /root/Android/Sdk/ndk ]; then
  NDK_DIR="$(ls -1d /root/Android/Sdk/ndk/* 2>/dev/null | sort -V | tail -n1 || true)"
fi
if [ -z "$NDK_DIR" ] && [ -d /opt/android-sdk/ndk ]; then
  NDK_DIR="$(ls -1d /opt/android-sdk/ndk/* 2>/dev/null | sort -V | tail -n1 || true)"
fi

if [ -z "$NDK_DIR" ] || [ ! -f "$NDK_DIR/build/cmake/android.toolchain.cmake" ]; then
  echo "[SLN-3 NDK] Android NDK not found (set ANDROID_NDK_HOME to compile libsln3.so)."
  exit 0
fi

JNI_OUT="$APP_DIR/app/src/main/jniLibs"
mkdir -p "$JNI_OUT"

for ABI in arm64-v8a armeabi-v7a x86_64; do
  BUILD_TMP="/tmp/sln3-ndk-$ABI"
  rm -rf "$BUILD_TMP"
  cmake -S "$SCRIPT_DIR" -B "$BUILD_TMP" \
    -DCMAKE_TOOLCHAIN_FILE="$NDK_DIR/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI="$ABI" \
    -DANDROID_PLATFORM=android-26 \
    -DANDROID_STL=c++_static \
    -DCMAKE_BUILD_TYPE=Release \
    -DSLN3_BUILD_SERVER=OFF \
    -DSLN3_BUILD_TESTS=OFF \
    -DSLN3_USE_LIBOQS=OFF
  cmake --build "$BUILD_TMP" --target sln3 -j"$(nproc)"
  mkdir -p "$JNI_OUT/$ABI"
  cp "$BUILD_TMP/libsln3.so" "$JNI_OUT/$ABI/libsln3.so"
  rm -rf "$BUILD_TMP"
  echo "[SLN-3 NDK] Built $JNI_OUT/$ABI/libsln3.so"
done
