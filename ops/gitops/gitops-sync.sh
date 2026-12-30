#!/usr/bin/env bash
set -euo pipefail

# Piligrim GitOps sync script (drift-safe, zero secrets in git).
# Run manually or via systemd timer (piligrim-gitops.timer).
# Required env (optional overrides):
#   REPO_DIR, GIT_BRANCH, STATE_FILE, DRY_RUN=1

REPO_DIR="${REPO_DIR:-$(pwd)}"
GIT_BRANCH="${GIT_BRANCH:-main}"
STATE_FILE="${STATE_FILE:-/var/lib/piligrim/deployed_sha}"
DRY_RUN="${DRY_RUN:-0}"
NOTIFY_SCRIPT="${REPO_DIR}/ops/chatops/notify.sh"

notify() {
  local msg="$1"
  if [ -x "$NOTIFY_SCRIPT" ]; then
    bash "$NOTIFY_SCRIPT" "$msg" || true
  fi
}

if ! git -C "$REPO_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "ERROR: $REPO_DIR is not a git repository." >&2
  exit 1
fi

# Drift guard: refuse to overwrite uncommitted local changes
if [ -n "$(git -C "$REPO_DIR" status --porcelain --untracked-files=no)" ]; then
  echo "ERROR: Uncommitted local changes detected (drift). Resolve or stash before GitOps sync." >&2
  notify "⚠️ Piligrim GitOps paused: uncommitted drift in ${REPO_DIR}"
  exit 2
fi

LOCAL_SHA="$(git -C "$REPO_DIR" rev-parse HEAD)"
git -C "$REPO_DIR" fetch --prune origin "$GIT_BRANCH"
REMOTE_SHA="$(git -C "$REPO_DIR" rev-parse "origin/${GIT_BRANCH}")"

if [ "$LOCAL_SHA" = "$REMOTE_SHA" ]; then
  echo "GitOps OK: already at ${LOCAL_SHA:0:7}"
  exit 0
fi

CHANGED_FILES="$(git -C "$REPO_DIR" diff --name-only "$LOCAL_SHA" "$REMOTE_SHA")"
echo "GitOps update available: ${LOCAL_SHA:0:7} -> ${REMOTE_SHA:0:7}"

if [ "$DRY_RUN" = "1" ]; then
  echo "DRY_RUN=1 — changed files:"
  printf '%s\n' "$CHANGED_FILES"
  exit 0
fi

PREV_SHA="$LOCAL_SHA"
git -C "$REPO_DIR" merge --ff-only "origin/${GIT_BRANCH}"

# Syntax validation gate before restarting anything
for f in "$REPO_DIR"/android-port/*.sh "$REPO_DIR"/ops/gitops/*.sh "$REPO_DIR"/ops/chatops/*.sh "$REPO_DIR"/ops/finops/*.sh; do
  [ -f "$f" ] && bash -n "$f"
done
for f in "$REPO_DIR"/android-port/*.py "$REPO_DIR"/ops/chatops/*.py "$REPO_DIR"/gpu-worker/*.py; do
  [ -f "$f" ] && python3 -B -m py_compile "$f"
done

# Restart only impacted systemd services if running on VPS
if printf '%s\n' "$CHANGED_FILES" | grep -q '^android-port/server_messenger\.py$'; then
  if command -v systemctl >/dev/null 2>&1 && systemctl is-enabled --quiet sln3-messenger 2>/dev/null; then
    systemctl restart sln3-messenger
  fi
fi

# Verify core health after sync
HEALTH_OK=1
if command -v curl >/dev/null 2>&1; then
  if ! curl -fsS --max-time 8 "http://127.0.0.1:8095/health" >/dev/null 2>&1; then
    HEALTH_OK=0
  fi
fi

if [ "$HEALTH_OK" -ne 1 ]; then
  echo "ERROR: Health check failed after sync. Rollback hint: git -C ${REPO_DIR} reset --hard ${PREV_SHA}" >&2
  notify "🚨 Piligrim GitOps health check failed on ${REMOTE_SHA:0:7} (prev ${PREV_SHA:0:7}). Check VPS logs."
  exit 3
fi

mkdir -p "$(dirname "$STATE_FILE")"
printf '%s\n' "$REMOTE_SHA" > "$STATE_FILE"
notify "✅ Piligrim GitOps synced ${PREV_SHA:0:7} → ${REMOTE_SHA:0:7}"
echo "GitOps OK: synced to ${REMOTE_SHA:0:7}"
