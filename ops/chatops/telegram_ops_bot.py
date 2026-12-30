#!/usr/bin/env python3
"""Minimal, hardened Telegram ChatOps bot (stdlib only).

Security properties:
- All credentials strictly via env vars (TELEGRAM_BOT_TOKEN, OPS_ALLOWED_CHAT_IDS).
- Fail-closed if OPS_ALLOWED_CHAT_IDS is empty (never responds to unknown chats).
- No shell=True anywhere; fixed command arrays only.
- Per-chat rate limiting to prevent abuse.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
ALLOWED_CHAT_IDS = {
    item.strip()
    for item in os.getenv("OPS_ALLOWED_CHAT_IDS", "").split(",")
    if item.strip()
}
REPO_DIR = Path(os.getenv("REPO_DIR", "/opt/piligrim"))
BUDGET_FILE = REPO_DIR / "ops" / "finops" / "budget_guard.json"
SERVICES = ("sln2-gateway", "sln3-v3", "sln3-messenger", "nginx")
_last_cmd_at: dict[str, float] = {}


def tg_call(method: str, payload: dict) -> dict:
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/{method}"
    data = urllib.parse.urlencode(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    with urllib.request.urlopen(req, timeout=35) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run_safe(cmd: list[str], timeout: int = 20) -> tuple[int, str]:
    try:
        proc = subprocess.run(
            cmd,
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        out = (proc.stdout or proc.stderr or "").strip()
        return proc.returncode, out[:3000]
    except Exception as exc:
        return 1, str(exc)[:300]


def cmd_status() -> str:
    lines = ["Piligrim Service Status:"]
    if shutil.which("systemctl"):
        for svc in SERVICES:
            rc, out = run_safe(["systemctl", "is-active", svc], timeout=5)
            state = out if rc == 0 else (out or "inactive")
            lines.append(f"- {svc}: {state}")
    else:
        lines.append("- systemctl unavailable on this host")
    if (REPO_DIR / ".git").exists():
        _, sha = run_safe(["git", "-C", str(REPO_DIR), "rev-parse", "--short", "HEAD"], timeout=5)
        lines.append(f"- commit: {sha or 'unknown'}")
    return "\n".join(lines)


def cmd_health() -> str:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8095/health", timeout=5) as resp:
            return f"Relay /health: HTTP {resp.status}"
    except Exception as exc:
        return f"Relay /health: FAIL ({exc})"


def cmd_disk() -> str:
    usage = shutil.disk_usage("/")
    total_gb = usage.total / (1024**3)
    used_gb = usage.used / (1024**3)
    free_gb = usage.free / (1024**3)
    pct = (usage.used / usage.total) * 100 if usage.total else 0.0
    return f"Disk /: {used_gb:.1f} / {total_gb:.1f} GB ({pct:.1f}% used, {free_gb:.1f} GB free)"


def cmd_cost() -> str:
    if not BUDGET_FILE.is_file():
        return "FinOps budget_guard.json not found."
    try:
        cfg = json.loads(BUDGET_FILE.read_text(encoding="utf-8"))
    except Exception:
        return "FinOps budget config unreadable."
    return (
        "FinOps Guardrails:\n"
        f"- Monthly VPS target: {cfg.get('vps_monthly_budget_usd', 'n/a')} USD\n"
        f"- Daily AI cap: {cfg.get('daily_ai_budget_calls', 'n/a')} calls\n"
        f"- Daily GPU cap: {cfg.get('daily_gpu_budget_calls', 'n/a')} renders\n"
        f"- GPU idle shutdown: {cfg.get('gpu_idle_shutdown_min', 'n/a')} min\n"
        f"- Disk alert threshold: {cfg.get('disk_alert_percent', 'n/a')}%\n"
        f"- Journal cap: {cfg.get('journal_max_mb', 'n/a')} MB"
    )


def handle_command(chat_id: str, text: str) -> str:
    now = time.time()
    if now - _last_cmd_at.get(chat_id, 0.0) < 2.0:
        return "Too fast — wait 2 seconds."
    _last_cmd_at[chat_id] = now

    cmd = text.strip().split()[0].split("@")[0].lower()
    if cmd == "/status":
        return cmd_status()
    if cmd == "/health":
        return cmd_health()
    if cmd == "/disk":
        return cmd_disk()
    if cmd == "/cost":
        return cmd_cost()
    if cmd == "/sync":
        script = REPO_DIR / "ops" / "gitops" / "gitops-sync.sh"
        if not script.is_file():
            return "gitops-sync.sh not found."
        rc, out = run_safe(["bash", str(script)], timeout=120)
        return f"GitOps sync (rc={rc}):\n{out or 'OK'}"
    return "Commands: /status, /health, /disk, /cost, /sync"


def main() -> int:
    if not BOT_TOKEN or not ALLOWED_CHAT_IDS:
        print("ChatOps bot paused: set TELEGRAM_BOT_TOKEN and OPS_ALLOWED_CHAT_IDS in env.")
        return 1

    offset = 0
    while True:
        try:
            data = tg_call("getUpdates", {"offset": offset, "timeout": 25})
            for update in data.get("result", []):
                offset = max(offset, int(update.get("update_id", 0)) + 1)
                msg = update.get("message") or {}
                chat_id = str((msg.get("chat") or {}).get("id", ""))
                text = str(msg.get("text", "")).strip()
                if not chat_id or chat_id not in ALLOWED_CHAT_IDS or not text.startswith("/"):
                    continue
                reply = handle_command(chat_id, text)
                tg_call("sendMessage", {"chat_id": chat_id, "text": reply[:3500]})
        except Exception:
            time.sleep(5)


if __name__ == "__main__":
    raise SystemExit(main())
