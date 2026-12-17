#!/usr/bin/env bash
set -euo pipefail

# Builds & publishes C++20 PILIGRIM PC downloader/launcher + web bundle onto /var/www/piligrim-dl/
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SLN3_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT_DIR="$(cd "$SLN3_DIR/.." && pwd)"
DL_ROOT="/var/www/piligrim-dl"
DL_FILES="$DL_ROOT/dl"

mkdir -p "$DL_FILES"

echo "[1/4] Checking web dist/ bundle..."
cd "$ROOT_DIR"
if [ "${1:-}" = "--rebuild" ] || [ ! -f "$ROOT_DIR/dist/index.html" ]; then
  [ -d node_modules ] || npm install
  npm run build
fi

if [ ! -f "$ROOT_DIR/dist/index.html" ]; then
  echo "ERROR: $ROOT_DIR/dist/index.html missing"
  exit 1
fi

echo "[2/4] Packing USTAR piligrim-web.tar (+ .tar.gz & SHA-256)..."
STAGE_WWW="/tmp/piligrim_www_stage"
rm -rf "$STAGE_WWW"
mkdir -p "$STAGE_WWW"
cp -r "$ROOT_DIR/dist/"* "$STAGE_WWW/"
rm -rf "$STAGE_WWW/assets/aistudio" "$STAGE_WWW/piligrim-ui-export.zip"

tar --format=ustar -cf "$DL_FILES/piligrim-web.tar.tmp" -C "$STAGE_WWW" .
mv -f "$DL_FILES/piligrim-web.tar.tmp" "$DL_FILES/piligrim-web.tar"
(cd "$DL_FILES" && sha256sum piligrim-web.tar | awk '{print $1}' > piligrim-web.tar.sha256)

gzip -c "$DL_FILES/piligrim-web.tar" > "$DL_FILES/piligrim-web.tar.gz.tmp"
mv -f "$DL_FILES/piligrim-web.tar.gz.tmp" "$DL_FILES/piligrim-web.tar.gz"
(cd "$DL_FILES" && sha256sum piligrim-web.tar.gz | awk '{print $1}' > piligrim-web.tar.gz.sha256)
rm -rf "$STAGE_WWW"

echo "[3/4] Compiling C++20 PC binaries (Linux x64 + tests)..."
BUILD_DIR="/tmp/piligrim_pc_build"
rm -rf "$BUILD_DIR"
if command -v cmake >/dev/null 2>&1; then
  cmake -S "$SLN3_DIR" -B "$BUILD_DIR" -DCMAKE_BUILD_TYPE=Release -DSLN3_BUILD_SERVER=OFF
  cmake --build "$BUILD_DIR" -j"$(nproc)"
  ctest --test-dir "$BUILD_DIR" --output-on-failure
  install -m 0755 "$BUILD_DIR/piligrim_pc" "$DL_FILES/piligrim-pc-linux-x64"
  install -m 0755 "$BUILD_DIR/sln3_client" "$DL_FILES/sln3-client-linux-x64"
else
  mkdir -p "$BUILD_DIR"
  g++ -std=c++20 -O2 -pthread -I"$SLN3_DIR/include" \
    "$SLN3_DIR/src/crypto.cpp" "$SLN3_DIR/src/wire.cpp" "$SLN3_DIR/src/session.cpp" \
    "$SLN3_DIR/src/client.cpp" "$SLN3_DIR/src/pc_launcher.cpp" "$SLN3_DIR/src/piligrim_pc.cpp" \
    -o "$DL_FILES/piligrim-pc-linux-x64"
  g++ -std=c++20 -O2 -pthread -I"$SLN3_DIR/include" \
    "$SLN3_DIR/src/crypto.cpp" "$SLN3_DIR/src/wire.cpp" "$SLN3_DIR/src/session.cpp" \
    "$SLN3_DIR/src/client.cpp" "$SLN3_DIR/src/pc_launcher.cpp" "$SLN3_DIR/src/main_client.cpp" \
    -o "$DL_FILES/sln3-client-linux-x64"
fi
(cd "$DL_FILES" && sha256sum piligrim-pc-linux-x64 | awk '{print $1}' > piligrim-pc-linux-x64.sha256)

if command -v x86_64-w64-mingw32-g++ >/dev/null 2>&1; then
  echo "[3b/4] Cross-compiling C++20 Windows x64 binary (piligrim-pc-win64.exe)..."
  x86_64-w64-mingw32-g++ -std=c++20 -O2 -static -pthread -I"$SLN3_DIR/include" \
    "$SLN3_DIR/src/crypto.cpp" "$SLN3_DIR/src/wire.cpp" "$SLN3_DIR/src/session.cpp" \
    "$SLN3_DIR/src/client.cpp" "$SLN3_DIR/src/pc_launcher.cpp" "$SLN3_DIR/src/piligrim_pc.cpp" \
    -lws2_32 -lbcrypt -lshell32 -o "$DL_FILES/piligrim-pc-win64.exe"
  (cd "$DL_FILES" && sha256sum piligrim-pc-win64.exe | awk '{print $1}' > piligrim-pc-win64.exe.sha256)
else
  echo "[3b/4] mingw-w64 not installed — skipping Windows .exe cross-compile (optional: apt-get install g++-mingw-w64-x86-64)."
fi

echo "[4/4] Writing /var/www/piligrim-dl/index.html download portal..."
WIN_LINK=""
if [ -f "$DL_FILES/piligrim-pc-win64.exe" ]; then
  WIN_LINK='<a class="btn primary" href="/dl/piligrim-pc-win64.exe">Скачать для Windows (C++20 .exe)</a>'
else
  WIN_LINK='<div class="note">Windows .exe появится после сборки с mingw-w64 (`apt-get install -y g++-mingw-w64-x86-64`)</div>'
fi

cat > "$DL_ROOT/index.html" <<HTML
<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>PILIGRIM — Скачать приложение</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; display: grid; min-height: 100vh; place-items: center; padding: 24px; }
    .card { max-width: 560px; width: 100%; border: 1px solid rgba(200,155,60,0.35); background: #111115; border-radius: 16px; padding: 28px; box-sizing: border-box; }
    h1 { margin: 0 0 8px; font-size: 26px; letter-spacing: 0.04em; color: #e5c16c; }
    p { margin: 0 0 20px; color: #a1a1aa; line-height: 1.5; font-size: 14px; }
    .actions { display: grid; gap: 12px; }
    a.btn { display: block; text-decoration: none; padding: 14px 18px; border-radius: 10px; font-weight: 600; text-align: center; border: 1px solid #27272a; background: #18181b; color: #fafafa; }
    a.btn.primary { background: linear-gradient(135deg, #c89b3c, #9a7122); color: #09090b; border-color: #e5c16c; }
    pre { background: #09090b; border: 1px solid #27272a; border-radius: 8px; padding: 12px; font-size: 12px; overflow-x: auto; color: #d4d4d8; margin: 16px 0 0; }
    .note { font-size: 12px; color: #71717a; border: 1px dashed #27272a; border-radius: 8px; padding: 10px 12px; }
  </style>
</head>
<body>
  <main class="card">
    <h1>PILIGRIM</h1>
    <p>Единое приложение: VPN SLN-3, мессенджер и видеозвонки «НА ГРАНИ», карта и переводы.</p>
    <div class="actions">
      <a class="btn primary" href="/piligrim.apk">Скачать для Android (.apk)</a>
      ${WIN_LINK}
      <a class="btn" href="/dl/piligrim-pc-linux-x64">Скачать для Linux x64 (C++20)</a>
      <a class="btn" href="/dl/piligrim-web.tar">Web-пакет для ПК (piligrim-web.tar)</a>
    </div>
    <pre>chmod +x piligrim-pc-linux-x64 &amp;&amp; ./piligrim-pc-linux-x64</pre>
  </main>
</body>
</html>
HTML

echo "=== PC & WEB BUNDLE PUBLISHED ==="
ls -lh "$DL_FILES"
