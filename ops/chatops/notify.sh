#!/usr/bin/env bash
set -euo pipefail

# Piligrim ChatOps notification helper.
# Configure strictly via environment variables:
#   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
# Optional:
#   OPS_WEBHOOK_URL (generic HTTPS webhook endpoint)

MESSAGE="${1:-}"
if [ -z "$MESSAGE" ]; then
  echo "Usage: notify.sh \"message\"" >&2
  exit 2
fi

if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ]; then
  curl -fsS --max-time 8 \
    -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
    --data-urlencode "text=${MESSAGE}" \
    --data "disable_web_page_preview=true" >/dev/null || true
fi

if [ -n "${OPS_WEBHOOK_URL:-}" ]; then
  case "$OPS_WEBHOOK_URL" in
    https://*)
      PAYLOAD="$(python3 -c 'import json,sys; print(json.dumps({"text": sys.argv[1]}))' "$MESSAGE")"
      curl -fsS --max-time 8 \
        -H "Content-Type: application/json" \
        -X POST "$OPS_WEBHOOK_URL" \
        -d "$PAYLOAD" >/dev/null || true
      ;;
    *)
      echo "WARN: OPS_WEBHOOK_URL must use https://" >&2
      ;;
  esac
fi
