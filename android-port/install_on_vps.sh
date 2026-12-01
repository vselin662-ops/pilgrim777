#!/usr/bin/env bash
set -euo pipefail

UI_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${1:-/root/piligrim-app-v2}"
FORCE_REBUILD="${2:-}"
TS="$(date +%H%M%S)"

if [ ! -d "$APP_DIR/app/src/main" ]; then
  echo "ERROR: Android project not found at $APP_DIR"
  exit 1
fi

echo "[1/5] Preparing clean web bundle in $UI_DIR..."
cd "$UI_DIR"
if [ "$FORCE_REBUILD" = "--rebuild" ] || [ ! -f "$UI_DIR/dist/index.html" ]; then
  if [ ! -d node_modules ]; then
    npm install
  fi
  npm run build
else
  echo "Using prebuilt $UI_DIR/dist (pass --rebuild as 2nd arg to recompile Vite)."
fi

if [ ! -f "$UI_DIR/dist/index.html" ]; then
  echo "ERROR: dist/index.html missing after build"
  exit 1
fi

echo "[2/5] Deploying web assets into $APP_DIR/app/src/main/assets/www (excluding chat attachments/archives)..."
WWW_DIR="$APP_DIR/app/src/main/assets/www"
mkdir -p "$WWW_DIR"
rm -rf "$WWW_DIR"/*
cp -r "$UI_DIR/dist/"* "$WWW_DIR/"
rm -rf "$WWW_DIR/assets/aistudio" "$WWW_DIR/piligrim-ui-export.zip"
du -sh "$WWW_DIR"

echo "[3/5] Backing up & updating MainActivity.kt and Sln1VpnService.kt..."
KT_DIR="$APP_DIR/app/src/main/java/com/piligrim/vpn"
cp "$KT_DIR/MainActivity.kt" "$KT_DIR/MainActivity.kt.bak.$TS"
cp "$KT_DIR/Sln1VpnService.kt" "$KT_DIR/Sln1VpnService.kt.bak.$TS"
cp "$UI_DIR/android-port/MainActivity.kt" "$KT_DIR/MainActivity.kt"
cp "$UI_DIR/android-port/Sln1VpnService.kt" "$KT_DIR/Sln1VpnService.kt"

echo "[4/5] Building offline Android APK via Gradle (SLN-1/SLN-2 C++ cores untouched)..."
cd "$APP_DIR"
./gradlew assembleDebug --offline --no-daemon < /dev/null

echo "[5/5] Done! APK output:"
ls -lh "$APP_DIR/app/build/outputs/apk/debug/app-debug.apk"
