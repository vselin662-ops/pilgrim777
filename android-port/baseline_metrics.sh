#!/usr/bin/env bash
set -euo pipefail

# Baseline infrastructure & transport metrics collector (Step F0-5).
# Writes reports strictly outside the git repository so internal host details
# are never committed to version control.
#
# Usage:
#   bash android-port/baseline_metrics.sh [--out-dir /root/piligrim-internal-backup/metrics] [--relay-port 8095] [--apk-path /var/www/piligrim-dl/piligrim.apk]

OUT_DIR="/root/piligrim-internal-backup/metrics"
RELAY_PORT="8095"
APK_PATH="/var/www/piligrim-dl/piligrim.apk"

while [ $# -gt 0 ]; do
  case "$1" in
    --out-dir) OUT_DIR="$2"; shift 2 ;;
    --relay-port) RELAY_PORT="$2"; shift 2 ;;
    --apk-path) APK_PATH="$2"; shift 2 ;;
    -h|--help)
      sed -n '3,10p' "$0"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"

TS="$(date -u +%Y%m%dT%H%M%SZ)"
TXT_OUT="$OUT_DIR/baseline-${TS}.txt"
JSON_OUT="$OUT_DIR/baseline-${TS}.json"

exec > >(tee "$TXT_OUT") 2>&1

echo "=== PILIGRIM BASELINE METRICS ($TS) ==="
KERNEL="$(uname -r)"
ARCH="$(uname -m)"
CPUS="$(nproc 2>/dev/null || echo 0)"
LOAD_AVG="$(awk '{print $1" "$2" "$3}' /proc/loadavg 2>/dev/null || echo 'n/a')"
MEM_TOTAL_MB="$(awk '/MemTotal:/ {printf "%.0f", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)"
MEM_AVAIL_MB="$(awk '/MemAvailable:/ {printf "%.0f", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)"
DISK_ROOT_USE="$(df -h / | awk 'NR==2 {print $5 " (" $3 "/" $2 ")"}')"

echo "Kernel: $KERNEL ($ARCH) | CPUs: $CPUS | Load: $LOAD_AVG"
echo "Memory: ${MEM_AVAIL_MB} MiB available / ${MEM_TOTAL_MB} MiB total"
echo "Disk /: $DISK_ROOT_USE"

echo ""
echo "--- Pending OS updates ---"
APT_UPDATES="n/a"
APT_SEC="n/a"
if [ -x /usr/lib/update-notifier/apt-check ]; then
  CHECK_OUT="$(/usr/lib/update-notifier/apt-check 2>&1 || true)"
  APT_UPDATES="$(printf '%s' "$CHECK_OUT" | cut -d';' -f1)"
  APT_SEC="$(printf '%s' "$CHECK_OUT" | cut -d';' -f2)"
fi
REBOOT_REQ="no"
[ -f /var/run/reboot-required ] && REBOOT_REQ="yes"
echo "Updates: $APT_UPDATES total, $APT_SEC security | Reboot required: $REBOOT_REQ"

echo ""
echo "--- Services ---"
for svc in sln2-gateway sln3-v3 sln3-messenger nginx ufw; do
  STATE="$(systemctl is-active "$svc" 2>/dev/null || echo 'not-found')"
  echo "  $svc: $STATE"
done

echo ""
echo "--- Listening TCP/UDP ports ---"
ss -tulnp 2>/dev/null | awk 'NR==1 || /:80 |:443 |:8095 |:8443 |:8444 |:9443 /' || true

echo ""
echo "--- Network interfaces & MTU (check for YouTube/QUIC fragmentation) ---"
ip -o link show 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="mtu") print "  "$2" mtu="$(i+1)}' || true

echo ""
echo "--- External RTT & packet loss (5 probes) ---"
PING_CF="n/a"
PING_GG="n/a"
if command -v ping >/dev/null 2>&1; then
  PING_CF="$(ping -c 5 -W 2 -q 1.1.1.1 2>/dev/null | awk -F'/' '/packet loss/{loss=$0} /rtt|round-trip/{avg=$5} END{print loss " | avg=" avg "ms"}' || echo 'failed')"
  PING_GG="$(ping -c 5 -W 2 -q 8.8.8.8 2>/dev/null | awk -F'/' '/packet loss/{loss=$0} /rtt|round-trip/{avg=$5} END{print loss " | avg=" avg "ms"}' || echo 'failed')"
fi
echo "  1.1.1.1: $PING_CF"
echo "  8.8.8.8: $PING_GG"

echo ""
echo "--- Local relay probe (127.0.0.1:${RELAY_PORT}) ---"
RELAY_TTFB="n/a"
RELAY_CODE="000"
if command -v curl >/dev/null 2>&1; then
  PROBE="$(curl -sS -o /dev/null --max-time 5 -w '%{http_code} %{time_starttransfer}' \
    -X POST -H 'Content-Type: application/json' \
    -d '{"message":"ping","lang":"ru"}' \
    "http://127.0.0.1:${RELAY_PORT}/support/chat" 2>/dev/null || echo '000 0')"
  RELAY_CODE="$(printf '%s' "$PROBE" | awk '{print $1}')"
  RELAY_TTFB="$(printf '%s' "$PROBE" | awk '{print $2}')"
fi
echo "  POST /support/chat -> HTTP $RELAY_CODE | TTFB=${RELAY_TTFB}s"

echo ""
echo "--- Published APK ---"
APK_SIZE_BYTES=0
APK_SHA256="missing"
if [ -f "$APK_PATH" ]; then
  APK_SIZE_BYTES="$(wc -c < "$APK_PATH" | tr -d ' ')"
  APK_SHA256="$(sha256sum "$APK_PATH" | awk '{print $1}')"
  echo "  Path: $APK_PATH"
  echo "  Size: $APK_SIZE_BYTES bytes"
  echo "  SHA-256: $APK_SHA256"
else
  echo "  Not found: $APK_PATH"
fi

echo ""
echo "--- Firewall summary ---"
ufw status numbered 2>/dev/null || echo "  ufw unavailable"

python3 - "$JSON_OUT" "$TS" "$KERNEL" "$ARCH" "$CPUS" "$LOAD_AVG" \
  "$MEM_TOTAL_MB" "$MEM_AVAIL_MB" "$DISK_ROOT_USE" "$APT_UPDATES" "$APT_SEC" \
  "$REBOOT_REQ" "$RELAY_CODE" "$RELAY_TTFB" "$APK_SIZE_BYTES" "$APK_SHA256" <<'PYEOF'
import json, sys
out_path = sys.argv[1]
data = {
    "timestamp_utc": sys.argv[2],
    "kernel": sys.argv[3],
    "arch": sys.argv[4],
    "cpus": int(sys.argv[5]) if sys.argv[5].isdigit() else sys.argv[5],
    "load_avg": sys.argv[6],
    "mem_total_mb": int(sys.argv[7]) if sys.argv[7].isdigit() else 0,
    "mem_avail_mb": int(sys.argv[8]) if sys.argv[8].isdigit() else 0,
    "disk_root": sys.argv[9],
    "apt_updates_total": sys.argv[10],
    "apt_updates_security": sys.argv[11],
    "reboot_required": sys.argv[12] == "yes",
    "relay_http_code": sys.argv[13],
    "relay_ttfb_sec": sys.argv[14],
    "apk_size_bytes": int(sys.argv[15]) if sys.argv[15].isdigit() else 0,
    "apk_sha256": sys.argv[16],
}
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
PYEOF

chmod 600 "$TXT_OUT" "$JSON_OUT"
echo ""
echo "Saved:"
echo "  $TXT_OUT"
echo "  $JSON_OUT"
