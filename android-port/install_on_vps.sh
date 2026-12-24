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

echo "[1/6] Preparing clean web bundle in $UI_DIR..."
cd "$UI_DIR"
if [ "$FORCE_REBUILD" = "--rebuild" ] || [ ! -f "$UI_DIR/dist/index.html" ]; then
  if [ ! -d node_modules ]; then
    npm install --registry=https://registry.npmmirror.com || npm install
  fi
  npm run build
else
  echo "Using prebuilt $UI_DIR/dist (pass --rebuild as 2nd arg to recompile Vite)."
fi

if [ ! -f "$UI_DIR/dist/index.html" ]; then
  echo "ERROR: dist/index.html missing after build"
  exit 1
fi

echo "[2/6] Deploying web assets into $APP_DIR/app/src/main/assets/www..."
ASSETS_ROOT="$APP_DIR/app/src/main/assets"
WWW_DIR="$ASSETS_ROOT/www"
rm -rf "$ASSETS_ROOT/assets" "$ASSETS_ROOT/index.html"
mkdir -p "$WWW_DIR"
rm -rf "$WWW_DIR"/*
cp -r "$UI_DIR/dist/"* "$WWW_DIR/"
rm -rf "$WWW_DIR/assets/aistudio" "$WWW_DIR/piligrim-ui-export.zip"
du -sh "$ASSETS_ROOT" "$WWW_DIR"

echo "[3/6] Ensuring CAMERA, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS & HTTPS-only traffic in AndroidManifest.xml..."
MANIFEST="$APP_DIR/app/src/main/AndroidManifest.xml"
if [ -f "$MANIFEST" ]; then
  cp "$MANIFEST" "$MANIFEST.bak.$TS"
  python3 - "$MANIFEST" <<'PYEOF'
import re, sys
path = sys.argv[1]
txt = open(path, encoding="utf-8").read()

perms = [
    '<uses-permission android:name="android.permission.CAMERA"/>',
    '<uses-permission android:name="android.permission.RECORD_AUDIO"/>',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/>',
    '<uses-feature android:name="android.hardware.camera" android:required="false"/>',
]
for line in perms:
    key = line.split('"')[1]
    if key not in txt:
        txt = txt.replace('<application', f'    {line}\n    <application', 1)

if 'usesCleartextTraffic' in txt:
    txt = re.sub(r'android:usesCleartextTraffic\s*=\s*"true"', 'android:usesCleartextTraffic="false"', txt)
else:
    txt = txt.replace('<application', '<application\n        android:usesCleartextTraffic="false"', 1)

open(path, "w", encoding="utf-8").write(txt)
PYEOF
fi

echo "[4/6] Backing up & updating MainActivity.kt, Sln1VpnService.kt, Sln3Core.kt & libsln3.so..."
KT_DIR="$APP_DIR/app/src/main/java/com/piligrim/vpn"
cp "$KT_DIR/MainActivity.kt" "$KT_DIR/MainActivity.kt.bak.$TS"
cp "$KT_DIR/Sln1VpnService.kt" "$KT_DIR/Sln1VpnService.kt.bak.$TS"
cp "$UI_DIR/android-port/MainActivity.kt" "$KT_DIR/MainActivity.kt"
cp "$UI_DIR/android-port/Sln1VpnService.kt" "$KT_DIR/Sln1VpnService.kt"
cp "$UI_DIR/android-port/Sln3Core.kt" "$KT_DIR/Sln3Core.kt"
if [ -f "$UI_DIR/sln3-core/deploy/build_android_ndk.sh" ]; then
  bash "$UI_DIR/sln3-core/deploy/build_android_ndk.sh" "$APP_DIR"
fi

if [ -d /opt/sln3_messenger ] && [ -f "$UI_DIR/android-port/server_messenger.py" ]; then
  echo "[5/6] Updating /opt/sln3_messenger/server.py (with backup & syntax check)..."
  PY_BIN="/opt/aider-venv/bin/python"
  [ -x "$PY_BIN" ] || PY_BIN="python3"
  if "$PY_BIN" -m py_compile "$UI_DIR/android-port/server_messenger.py"; then
    [ -f /opt/sln3_messenger/server.py ] && cp /opt/sln3_messenger/server.py "/opt/sln3_messenger/server.py.bak.$TS"
    cp "$UI_DIR/android-port/server_messenger.py" /opt/sln3_messenger/server.py
    systemctl restart sln3-messenger || true
  fi
else
  echo "[5/6] /opt/sln3_messenger not found locally — skipping server update."
fi

echo "[6/6] Building offline Android APK via Gradle (SLN-1/SLN-2 C++ cores untouched)..."
BUILD_MODE="debug"
for ARG in "$@"; do
  if [ "$ARG" = "--release" ]; then
    BUILD_MODE="release"
  fi
done
if [ -f "$APP_DIR/settings.gradle" ] || [ -f "$APP_DIR/settings.gradle.kts" ]; then
  echo "Gradle settings file(s):"
  ls -1 "$APP_DIR"/settings.gradle* 2>/dev/null || true
  grep -n "include" "$APP_DIR"/settings.gradle* 2>/dev/null || true
fi
if [ ! -f "$APP_DIR/app/src/main/java/com/piligrim/vpn/MainActivity.kt" ] || \
   [ ! -f "$APP_DIR/app/src/main/java/com/piligrim/vpn/Sln1VpnService.kt" ]; then
  echo "ERROR: MainActivity.kt or Sln1VpnService.kt missing in $KT_DIR"
  exit 1
fi
cd "$APP_DIR"
if [ "$BUILD_MODE" = "release" ]; then
  if [ ! -f "$UI_DIR/android-port/apply_release_signing.py" ]; then
    echo "ERROR: apply_release_signing.py missing!"
    exit 1
  fi
  if [ -f "$UI_DIR/android-port/proguard-rules.pro" ]; then
    [ -f "$APP_DIR/app/proguard-rules.pro" ] && cp "$APP_DIR/app/proguard-rules.pro" "$APP_DIR/app/proguard-rules.pro.bak.$TS"
    cp "$UI_DIR/android-port/proguard-rules.pro" "$APP_DIR/app/proguard-rules.pro"
  fi
  if [ -f "$UI_DIR/android-port/apply_r8_config.py" ]; then
    python3 "$UI_DIR/android-port/apply_r8_config.py" "$APP_DIR"
  fi
  python3 "$UI_DIR/android-port/apply_release_signing.py" "$APP_DIR/app/build.gradle"
  MIRROR_FLAG=()
  if [ -f "$UI_DIR/android-port/maven-mirror.gradle" ]; then
    MIRROR_FLAG=(--init-script "$UI_DIR/android-port/maven-mirror.gradle")
  fi
  ./gradlew :app:assembleRelease "${MIRROR_FLAG[@]}" --no-daemon < /dev/null
  BUILT_APK="$APP_DIR/app/build/outputs/apk/release/app-release.apk"
  echo "Done! Release APK output:"
  ls -lh "$BUILT_APK"
  if [ -f "$UI_DIR/android-port/verify_apk.sh" ]; then
    bash "$UI_DIR/android-port/verify_apk.sh" "$BUILT_APK" --require-release
  fi
else
  ./gradlew :app:assembleDebug --offline --no-daemon < /dev/null
  BUILT_DEBUG_APK="$APP_DIR/app/build/outputs/apk/debug/app-debug.apk"
  echo "Done! Debug APK output:"
  ls -lh "$BUILT_DEBUG_APK"
  if [ -f "$UI_DIR/android-port/verify_apk.sh" ]; then
    bash "$UI_DIR/android-port/verify_apk.sh" "$BUILT_DEBUG_APK"
  fi
fi
