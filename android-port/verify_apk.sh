#!/usr/bin/env bash
set -euo pipefail

APK_PATH=""
REQUIRE_RELEASE=0
for ARG in "$@"; do
  case "$ARG" in
    --require-release) REQUIRE_RELEASE=1 ;;
    *) APK_PATH="$ARG" ;;
  esac
done
APK_PATH="${APK_PATH:-/var/www/piligrim-dl/piligrim.apk}"

EXPECTED_CLASSES=(
  "Lcom/piligrim/vpn/MainActivity;"
  "Lcom/piligrim/vpn/Sln1VpnService;"
  "Lcom/piligrim/vpn/Sln1Core;"
  "Lcom/piligrim/vpn/Sln2Core;"
  "Lcom/piligrim/vpn/Sln3Core;"
)
REQUIRED_CLASSES=(
  "Lcom/piligrim/vpn/MainActivity;"
  "Lcom/piligrim/vpn/Sln1VpnService;"
)

if [ ! -f "$APK_PATH" ]; then
  echo "ERROR: APK not found: $APK_PATH"
  exit 2
fi

echo "=== APK AUDIT: $APK_PATH ==="
ls -lh "$APK_PATH"
sha256sum "$APK_PATH"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "--- DEX entries inside APK ---"
mapfile -t DEX_FILES < <(unzip -Z1 "$APK_PATH" | grep -E '^classes[0-9]*\.dex$' | sort -V || true)
if [ "${#DEX_FILES[@]}" -eq 0 ]; then
  echo "ERROR: No classes*.dex files found in APK!"
  exit 3
fi
printf 'Found %d dex file(s): %s\n' "${#DEX_FILES[@]}" "${DEX_FILES[*]}"
unzip -q -o "$APK_PATH" "${DEX_FILES[@]}" -d "$TMP_DIR"

echo "--- Native libraries ---"
unzip -Z1 "$APK_PATH" | grep -E '^lib/.+\.so$' | sort || echo "(none)"

echo "--- Checking classes across ALL classes*.dex ---"
DEXDUMP_BIN="$(command -v dexdump || true)"
if [ -z "$DEXDUMP_BIN" ]; then
  DEXDUMP_BIN="$(find /opt/android-sdk /root/Android/Sdk /usr/lib/android-sdk -name dexdump -type f 2>/dev/null | sort -V | tail -n 1 || true)"
fi

DEXDUMP_OK=0
if [ -n "$DEXDUMP_BIN" ]; then
  if "$DEXDUMP_BIN" -f "$TMP_DIR/${DEX_FILES[0]}" >"$TMP_DIR/${DEX_FILES[0]}.dump" 2>/dev/null; then
    DEXDUMP_OK=1
    for DEX in "${DEX_FILES[@]}"; do
      if [ ! -f "$TMP_DIR/${DEX}.dump" ]; then
        "$DEXDUMP_BIN" -f "$TMP_DIR/$DEX" >"$TMP_DIR/${DEX}.dump" 2>/dev/null || true
      fi
    done
  else
    echo "WARN: dexdump ($DEXDUMP_BIN) returned error — falling back to raw descriptor scan."
  fi
fi

MISSING_REQUIRED=0
for CLS in "${EXPECTED_CLASSES[@]}"; do
  FOUND_IN=""
  for DEX in "${DEX_FILES[@]}"; do
    DEX_FULL="$TMP_DIR/$DEX"
    if [ "$DEXDUMP_OK" -eq 1 ]; then
      if grep -Eq "Class descriptor[[:space:]]*:[[:space:]]*'${CLS}'" "$TMP_DIR/${DEX}.dump"; then
        FOUND_IN="$DEX"
        break
      fi
    else
      if grep -aFq "$CLS" "$DEX_FULL"; then
        FOUND_IN="$DEX (raw-string fallback)"
        break
      fi
    fi
  done

  if [ -n "$FOUND_IN" ]; then
    echo "OK      $CLS -> $FOUND_IN"
  else
    echo "MISSING $CLS"
    for REQ in "${REQUIRED_CLASSES[@]}"; do
      if [ "$CLS" = "$REQ" ]; then
        MISSING_REQUIRED=1
      fi
    done
  fi
done

echo "--- Signature check ---"
APKSIGNER_BIN="$(command -v apksigner || true)"
if [ -z "$APKSIGNER_BIN" ]; then
  APKSIGNER_BIN="$(find /opt/android-sdk /root/Android/Sdk /usr/lib/android-sdk -name apksigner -type f 2>/dev/null | sort -V | tail -n 1 || true)"
fi
SIG_FAIL=0
if [ -n "$APKSIGNER_BIN" ]; then
  set +e
  SIG_OUT="$("$APKSIGNER_BIN" verify --print-certs "$APK_PATH" 2>&1)"
  SIG_RC=$?
  set -e
  echo "$SIG_OUT"
  if [ "$SIG_RC" -ne 0 ]; then
    echo "FAIL: apksigner verify returned exit code $SIG_RC"
    SIG_FAIL=1
  elif echo "$SIG_OUT" | grep -qi "Android Debug"; then
    if [ "$REQUIRE_RELEASE" -eq 1 ]; then
      echo "FAIL: Release mode forbids Android Debug certificate!"
      SIG_FAIL=1
    else
      echo "WARN: APK is signed with Android Debug certificate (release signing pending step F0-2)."
    fi
  fi
else
  if [ "$REQUIRE_RELEASE" -eq 1 ]; then
    echo "FAIL: apksigner not found — cannot verify release signature."
    SIG_FAIL=1
  else
    echo "INFO: apksigner not installed in PATH — signature check skipped."
  fi
fi

if [ "$MISSING_REQUIRED" -ne 0 ]; then
  echo "FAIL: Required application class(es) missing from ALL classes*.dex!"
  exit 1
fi

if [ "$SIG_FAIL" -ne 0 ]; then
  echo "FAIL: Signature verification failed!"
  exit 4
fi

echo "PASS: All required classes present in dex."
