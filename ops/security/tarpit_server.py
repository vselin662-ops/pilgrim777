#!/usr/bin/env python3
"""Piligrim bounded async tarpit & 'ИИСУС ЖИВ' decoy server (stdlib only).

Listens strictly on 127.0.0.1:18089 behind nginx.
- Never runs offensive logic or external requests against attackers.
- Caps concurrent connections strictly so the tarpit itself cannot be DoS'd.
- Serves the user's exact 'ИИСУС ЖИВ' PNG image (inline base64 HTML) for browsers/HTML
  clients and exact Braille/text banner for CLI probes, dripped slowly to waste
  automated scanner time/threads.
- Logs sanitized probe lines compatible with fail2ban (piligrim-decoy / piligrim-canary).
"""

from __future__ import annotations

import asyncio
import base64
import html
import json
import os
import re
import signal
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Tuple

BIND_HOST = os.environ.get("PILIGRIM_TARPIT_HOST", "127.0.0.1")
BIND_PORT = int(os.environ.get("PILIGRIM_TARPIT_PORT", "18089"))
MAX_CONCURRENT = int(os.environ.get("PILIGRIM_TARPIT_MAX_CONNS", "64"))
CHUNK_SIZE = int(os.environ.get("PILIGRIM_TARPIT_CHUNK_SIZE", "512"))
CHUNK_DELAY_SEC = float(os.environ.get("PILIGRIM_TARPIT_DELAY", "0.9"))
MAX_TARPIT_SEC = float(os.environ.get("PILIGRIM_TARPIT_MAX_SEC", "12.0"))

PNG_PATHS = (
    Path(os.environ.get("PILIGRIM_DECOY_PNG", "/var/www/piligrim-decoy/jesus-alive.png")),
    Path(__file__).resolve().parents[2] / "public" / "assets" / "jesus-alive-decoy.png",
)
BANNER_PATHS = (
    Path(os.environ.get("PILIGRIM_DECOY_BANNER", "/var/www/piligrim-decoy/banner.txt")),
    Path("/usr/local/share/icon_braille.txt"),
    Path(__file__).resolve().parent / "banner.txt",
)
SECURITY_LOG = Path(os.environ.get("PILIGRIM_SECURITY_LOG", "/var/log/piligrim-security.log"))

TG_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TG_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
PER_IP_ALERT_COOLDOWN = 600.0  # 10 min per IP
GLOBAL_ALERT_LIMIT_PER_HR = 10

_CTRL_RE = re.compile(r"[\x00-\x1f\x7f]+")
_IP_RE = re.compile(r"^[0-9a-fA-F.:]{3,45}$")

_active_conns = 0
_ip_last_alert: Dict[str, float] = {}
_global_alert_times: list[float] = []


def sanitize(value: str, limit: int = 160) -> str:
    cleaned = _CTRL_RE.sub(" ", value).strip()
    if len(cleaned) > limit:
        return cleaned[:limit] + "..."
    return cleaned


def load_decoy_assets() -> Tuple[bytes, str]:
    png_bytes = b""
    for p in PNG_PATHS:
        try:
            if p.is_file() and p.stat().st_size <= 256 * 1024:
                png_bytes = p.read_bytes()
                break
        except OSError:
            continue

    banner_text = "ИИСУС ЖИВ!\nСекретов здесь нет.\n"
    for p in BANNER_PATHS:
        try:
            if p.is_file() and p.stat().st_size <= 64 * 1024:
                banner_text = p.read_text(encoding="utf-8", errors="replace")
                break
        except OSError:
            continue

    return png_bytes, banner_text


def build_payloads(png_bytes: bytes, banner_text: str) -> Tuple[bytes, bytes]:
    text_body = banner_text.encode("utf-8", errors="replace")
    esc_banner = html.escape(banner_text)
    if png_bytes:
        img_b64 = base64.b64encode(png_bytes).decode("ascii")
        img_tag = (
            f'<img src="data:image/png;base64,{img_b64}" alt="ИИСУС ЖИВ" '
            'style="max-width:260px;width:100%;height:auto;border-radius:16px;'
            'border:1px solid rgba(214,184,124,0.35);margin-bottom:20px;" />'
        )
    else:
        img_tag = ""

    html_doc = (
        "<!DOCTYPE html><html lang=\"ru\"><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
        "<title>ИИСУС ЖИВ!</title>"
        "<style>"
        "body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
        "background:#070a12;color:#f4efe6;font-family:system-ui,-apple-system,sans-serif;padding:24px;}"
        ".card{max-width:520px;width:100%;text-align:center;padding:32px 24px;"
        "border:1px solid rgba(214,184,124,0.22);border-radius:20px;background:#0d121d;}"
        "h1{margin:0 0 8px;font-size:24px;color:#e7cfa2;letter-spacing:0.04em;}"
        "p{margin:0 0 18px;color:#a8a092;font-size:14px;}"
        "pre{text-align:left;overflow:auto;font-size:9px;line-height:1.05;color:#d6b87c;"
        "background:#070a12;padding:12px;border-radius:12px;margin:0;}"
        "</style></head><body><main class=\"card\">"
        f"{img_tag}"
        "<h1>ИИСУС ЖИВ!</h1>"
        "<p>Секретов и ключей по этому адресу нет.</p>"
        f"<pre>{esc_banner}</pre>"
        "</main></body></html>\n"
    )
    return html_doc.encode("utf-8"), text_body


def write_security_log(kind: str, client_ip: str, method: str, uri: str, ua: str) -> None:
    safe_kind = "CANARY" if kind == "CANARY" else "DECOY"
    safe_ip = client_ip if _IP_RE.match(client_ip) else "0.0.0.0"
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    line = (
        f"{ts} [{safe_kind}] blocked probe from={safe_ip} "
        f"method={sanitize(method, 12)} path={sanitize(uri, 160)} "
        f"ua={sanitize(ua, 120)}\n"
    )
    try:
        SECURITY_LOG.parent.mkdir(parents=True, exist_ok=True)
        with SECURITY_LOG.open("a", encoding="utf-8") as fh:
            fh.write(line)
    except OSError:
        # Never crash tarpit on log permission errors
        pass


def _send_telegram_sync(text: str) -> None:
    url = f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage"
    data = json.dumps({"chat_id": TG_CHAT_ID, "text": text, "disable_web_page_preview": True}).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=4):
            pass
    except Exception:
        pass


def maybe_alert_canary(client_ip: str, uri: str, ua: str) -> None:
    if not (TG_TOKEN and TG_CHAT_ID):
        return
    now = time.monotonic()
    # Prune old timestamps
    _global_alert_times[:] = [t for t in _global_alert_times if now - t < 3600.0]
    if len(_global_alert_times) >= GLOBAL_ALERT_LIMIT_PER_HR:
        return
    if now - _ip_last_alert.get(client_ip, 0.0) < PER_IP_ALERT_COOLDOWN:
        return
    if len(_ip_last_alert) > 4096:
        _ip_last_alert.clear()
    _ip_last_alert[client_ip] = now
    _global_alert_times.append(now)

    msg = (
        f"🛡 Piligrim Canary: {sanitize(client_ip, 45)}\n"
        f"Путь: {sanitize(uri, 120)}\n"
        f"UA: {sanitize(ua, 100)}"
    )
    loop = asyncio.get_running_loop()
    loop.run_in_executor(None, _send_telegram_sync, msg)


async def read_headers(reader: asyncio.StreamReader) -> Tuple[str, str, Dict[str, str]]:
    raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=3.0)
    if len(raw) > 8192:
        return "GET", "/", {}
    lines = raw.decode("latin-1", errors="replace").split("\r\n")
    req_parts = lines[0].split(" ", 2) if lines else []
    method = req_parts[0] if len(req_parts) >= 1 else "GET"
    path = req_parts[1] if len(req_parts) >= 2 else "/"
    headers: Dict[str, str] = {}
    for ln in lines[1:]:
        if ":" in ln:
            k, v = ln.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    return method, path, headers


def make_http_head(content_type: str, content_len: int) -> bytes:
    return (
        "HTTP/1.1 404 Not Found\r\n"
        f"Content-Type: {content_type}\r\n"
        f"Content-Length: {content_len}\r\n"
        "X-Content-Type-Options: nosniff\r\n"
        "X-Piligrim-Note: Iisus Zhiv!\r\n"
        "Cache-Control: no-store\r\n"
        "Content-Security-Policy: default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'\r\n"
        "Connection: close\r\n"
        "\r\n"
    ).encode("ascii")


async def run_tarpit() -> None:
    png_bytes, banner_text = load_decoy_assets()
    html_body, text_body = build_payloads(png_bytes, banner_text)

    async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        global _active_conns
        overloaded = _active_conns >= MAX_CONCURRENT
        _active_conns += 1
        try:
            try:
                method, req_path, hdrs = await read_headers(reader)
            except Exception:
                return

            peer = writer.get_extra_info("peername")
            peer_ip = str(peer[0]) if peer else "127.0.0.1"
            client_ip = hdrs.get("x-real-ip", peer_ip) if peer_ip in ("127.0.0.1", "::1") else peer_ip
            orig_uri = hdrs.get("x-orig-uri", req_path)
            orig_method = hdrs.get("x-orig-method", method)
            orig_accept = hdrs.get("x-orig-accept", hdrs.get("accept", ""))
            orig_ua = hdrs.get("x-orig-ua", hdrs.get("user-agent", ""))
            probe_kind = hdrs.get("x-probe-kind", "DECOY").upper()

            write_security_log(probe_kind, client_ip, orig_method, orig_uri, orig_ua)
            if probe_kind == "CANARY":
                maybe_alert_canary(client_ip, orig_uri, orig_ua)

            want_html = "text/html" in orig_accept.lower()
            body = html_body if want_html else text_body
            ctype = "text/html; charset=utf-8" if want_html else "text/plain; charset=utf-8"

            writer.write(make_http_head(ctype, len(body)))
            await writer.drain()

            if orig_method.upper() == "HEAD":
                return

            # Fast flush if overloaded so legitimate nginx workers never pile up
            if overloaded or CHUNK_DELAY_SEC <= 0:
                writer.write(body)
                await writer.drain()
                return

            deadline = time.monotonic() + MAX_TARPIT_SEC
            offset = 0
            while offset < len(body):
                chunk = body[offset : offset + CHUNK_SIZE]
                writer.write(chunk)
                await writer.drain()
                offset += len(chunk)
                if offset >= len(body):
                    break
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    writer.write(body[offset:])
                    await writer.drain()
                    break
                await asyncio.sleep(min(CHUNK_DELAY_SEC, remaining))
        except (ConnectionError, asyncio.TimeoutError, BrokenPipeError, OSError):
            pass
        finally:
            _active_conns = max(0, _active_conns - 1)
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    server = await asyncio.start_server(handle_client, BIND_HOST, BIND_PORT, reuse_address=True, backlog=128)
    print(f"piligrim-tarpit listening on {BIND_HOST}:{BIND_PORT} (max_conns={MAX_CONCURRENT}, png={len(png_bytes)}B)", flush=True)
    async with server:
        await stop_event.wait()


def selftest() -> int:
    png_bytes, banner_text = load_decoy_assets()
    html_body, text_body = build_payloads(png_bytes, banner_text)
    assert len(text_body) > 0, "empty text banner"
    assert b"data:image/png;base64," in html_body if png_bytes else b"card" in html_body
    assert "ИИСУС ЖИВ" in html_body.decode("utf-8")
    assert sanitize("bad\r\n[CANARY] injected") == "bad [CANARY] injected"
    print(f"TARPIT_SELFTEST_OK png={len(png_bytes)}B html={len(html_body)}B text={len(text_body)}B")
    return 0


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        raise SystemExit(selftest())
    asyncio.run(run_tarpit())
