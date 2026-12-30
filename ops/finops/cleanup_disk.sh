#!/usr/bin/env bash
set -euo pipefail

# Piligrim FinOps disk & log hygiene script.
# Safely removes stale temporary build files, caps systemd journal size,
# cleans expired temporary relay media, and alerts via ChatOps if disk > threshold.

REPO_DIR="${REPO_DIR:-/opt/piligrim}"
DISK_ALERT_PCT="${DISK_ALERT_PCT:-80}"
JOURNAL_MAX_MB="${JOURNAL_MAX_MB:-200}"
TMP_STALE_DAYS="${TMP_STALE_DAYS:-2}"
MEDIA_DIR="${MEDIA_DIR:-/opt/sln3_messenger/media_tmp}"
NOTIFY_SCRIPT="${REPO_DIR}/ops/chatops/notify.sh"

notify() {
  local msg="$1"
  if [ -x "$NOTIFY_SCRIPT" ]; then
    bash "$NOTIFY_SCRIPT" "$msg" || true
  fi
}

# 1. Clean stale /tmp artifacts older than TMP_STALE_DAYS (never touch live sockets)
find /tmp -maxdepth 2 -type f -name '*.tmp' -mtime +"$TMP_STALE_DAYS" -delete 2>/dev/null || true
find /tmp -maxdepth 1 -type d \( -name 'piligrim-build-*' -o -name 'sln3-build-*' \) -mtime +"$TMP_STALE_DAYS" -exec rm -rf {} + 2>/dev/null || true

# 2. Clean expired relay temporary media (>24h)
if [ -d "$MEDIA_DIR" ]; then
  find "$MEDIA_DIR" -maxdepth 1 -type f -name '*.bin' -mmin +1440 -delete 2>/dev/null || true
fi

# 3. Vacuum systemd journal to cap storage cost
if command -v journalctl >/dev/null 2>&1; then
  journalctl --vacuum-size="${JOURNAL_MAX_MB}M" >/dev/null 2>&1 || true
fi

# 4. Check root filesystem utilization & alert if above FinOps threshold
USAGE_PCT="$(df -P / | awk 'NR==2 {gsub(/%/,"",$5); print $5}')"
FREE_HUMAN="$(df -h / | awk 'NR==2 {print $4}')"
echo "FinOps disk check: ${USAGE_PCT}% used (${FREE_HUMAN} free)"

if [ "${USAGE_PCT:-0}" -ge "$DISK_ALERT_PCT" ]; then
  notify "⚠️ Piligrim FinOps alert: disk usage at ${USAGE_PCT}% (${FREE_HUMAN} free, threshold ${DISK_ALERT_PCT}%)."
fi
