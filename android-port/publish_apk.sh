#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="/root/piligrim-app-v2"
DL_APK="/var/www/piligrim-dl/piligrim.apk"
APP_PROFILE="${APP_PROFILE:-vpn}"
BUILD_MODE="debug"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --release) BUILD_MODE="release" ;;
    --profile)
      shift
      APP_PROFILE="${1:-vpn}"
      ;;
    --profile=*)
      APP_PROFILE="${1#*=}"
      ;;
    *)
      APP_DIR="$1"
      ;;
  esac
  shift
done

if [ -f "$DL_APK" ] && [ ! -f /backups/piligrim_old_before_rebuild.apk ]; then
  mkdir -p /backups
  cp "$DL_APK" /backups/piligrim_old_before_rebuild.apk
fi

if [ "$BUILD_MODE" = "release" ]; then
  bash "$SCRIPT_DIR/install_on_vps.sh" "$APP_DIR" --rebuild --release --profile "$APP_PROFILE"
  BUILT_APK="$APP_DIR/app/build/outputs/apk/release/app-release.apk"
  if [ ! -f "$BUILT_APK" ]; then
    echo "ERROR: Built release APK not found at $BUILT_APK"
    exit 1
  fi
  bash "$SCRIPT_DIR/verify_apk.sh" "$BUILT_APK" --require-release
else
  bash "$SCRIPT_DIR/install_on_vps.sh" "$APP_DIR" --rebuild --profile "$APP_PROFILE"
  BUILT_APK="$APP_DIR/app/build/outputs/apk/debug/app-debug.apk"
  if [ ! -f "$BUILT_APK" ]; then
    echo "ERROR: Built APK not found at $BUILT_APK"
    exit 1
  fi
  bash "$SCRIPT_DIR/verify_apk.sh" "$BUILT_APK"
fi

mkdir -p /var/www/piligrim-dl
cp "$BUILT_APK" "$DL_APK.tmp"
mv -f "$DL_APK.tmp" "$DL_APK"

echo "=== VERIFY (profile: $APP_PROFILE) ==="
ls -lh "$DL_APK"
echo "SLN-2: $(systemctl is-active sln2-gateway || true)"
echo "SLN-3: $(curl -s http://127.0.0.1:8095/health || true)"
echo "TAP LINK IN TERMIUS TO DOWNLOAD:"
echo "https://selin777ru.duckdns.org/piligrim.apk"
