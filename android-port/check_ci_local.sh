#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "[1/4] Checking shell script syntax..."
for f in android-port/*.sh sln3-core/deploy/*.sh; do
  [ -f "$f" ] || continue
  bash -n "$f"
  echo "  OK: $f"
done

echo "[2/4] Checking Python helper syntax..."
for f in android-port/*.py; do
  [ -f "$f" ] || continue
  python3 -B -m py_compile "$f"
  echo "  OK: $f"
done

echo "[3/4] Checking Web TypeScript + Vite build..."
if [ -d node_modules ]; then
  npm run lint
  npm run build
else
  echo "  SKIP: node_modules not installed (run bun install --frozen-lockfile or npm install first)"
fi

echo "[4/4] Building & testing sln3-core and cpp20-core (if cmake/g++ present)..."
if command -v cmake >/dev/null 2>&1 && command -v g++ >/dev/null 2>&1; then
  TMP_BUILD="$(mktemp -d)"
  trap 'rm -rf "$TMP_BUILD"' EXIT
  cmake -S "$ROOT_DIR/sln3-core" -B "$TMP_BUILD/sln3" -DCMAKE_BUILD_TYPE=Release
  cmake --build "$TMP_BUILD/sln3" -j"$(nproc)"
  ctest --test-dir "$TMP_BUILD/sln3" --output-on-failure
  cmake -S "$ROOT_DIR/cpp20-core" -B "$TMP_BUILD/cpp20" -DCMAKE_BUILD_TYPE=Release
  cmake --build "$TMP_BUILD/cpp20" -j"$(nproc)"
  ctest --test-dir "$TMP_BUILD/cpp20" --output-on-failure
else
  echo "  SKIP: cmake/g++ not installed in this environment"
fi

echo "CI_LOCAL_OK"
