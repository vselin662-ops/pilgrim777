#!/usr/bin/env bash
set -euo pipefail

# Lightweight SSH login & peers.conf integrity alert hook for Telegram ChatOps.
# Reads TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID from /etc/piligrim/ops.env.

[ -f /etc/piligrim/ops.env ] && set -a && . /etc/piligrim/ops.env && set +a
NOTIFY_SCRIPT="${REPO_DIR:-/opt/piligrim}/ops/chatops/notify.sh"

USER_NAME="${PAM_USER:-${USER:-unknown}}"
REMOTE_IP="${PAM_RHOST:-local}"
EVENT_TYPE="${PAM_TYPE:-manual}"

if [ "$EVENT_TYPE" = "open_session" ] || [ "$EVENT_TYPE" = "manual" ]; then
  PEER_HASH="none"
  [ -f /etc/sln3/peers.conf ] && PEER_HASH="$(sha256sum /etc/sln3/peers.conf | awk '{print substr($1,1,12)}')"
  MSG="🔐 Piligrim SSH: user=${USER_NAME} from=${REMOTE_IP} host=$(hostname) peers=${PEER_HASH}"
  if [ -x "$NOTIFY_SCRIPT" ]; then
    bash "$NOTIFY_SCRIPT" "$MSG" >/dev/null 2>&1 || true
  fi
fi
