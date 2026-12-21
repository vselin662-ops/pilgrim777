#!/usr/bin/env bash
set -euo pipefail

APK_PATH="${1:-/var/www/piligrim-dl/piligrim.apk}"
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

MISSING_REQUIRED=0
for CLS in "${EXPECTED_CLASSES[@]}"; do
  FOUND_IN=""
  for DEX in "${DEX_FILES[@]}"; do
    DEX_FULL="$TMP_DIR/$DEX"
    if [ -n "$DEXDUMP_BIN" ]; then
      if "$DEXDUMP_BIN" -f "$DEX_FULL" 2>/dev/null | grep -Fq "Class descriptor  : '$CLS'"; then
        FOUND_IN="$DEX"
        break
      fi
    else
      if grep -aFq "$CLS" "$DEX_FULL"; then
        FOUND_IN="$DEX (raw-string fallback; install dexdump for strict check)"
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
if [ -n "$APKSIGNER_BIN" ]; then
  SIG_OUT="$("$APKSIGNER_BIN" verify --print-certs "$APK_PATH" 2>&1 || true)"
  echo "$SIG_OUT"
  if echo "$SIG_OUT" | grep -qi "Android Debug"; then
    echo "WARN: APK is signed with Android Debug certificate (release signing pending step F0-2)."
  fi
else
  echo "INFO: apksigner not installed in PATH — signature check skipped."
fi

if [ "$MISSING_REQUIRED" -ne 0 ]; then
  echo "FAIL: Required application class(es) missing from ALL classes*.dex!"
  exit 1
fi

echo "PASS: All required classes present in dex."
