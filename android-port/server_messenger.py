# ⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
# ⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⠀⠀⠀
# ⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
#            ИИСУС ЖИВ!
#  Секретов здесь нет. Доброго пути.
import asyncio
import hashlib
import hmac
import json
import os
import re
import secrets
import signal
import threading
import time
import uuid
import sqlite3
from urllib.parse import urlparse
from aiohttp import ClientSession, ClientTimeout, web

try:
    from security_banner import (
        DECOY_BRAILLE_BANNER,
        DECOY_HTML_PAGE,
        append_security_log,
        classify_probe_path,
        sanitize_for_log,
        send_canary_alert,
    )
except ImportError:
    DECOY_BRAILLE_BANNER = "ИИСУС ЖИВ!"
    DECOY_HTML_PAGE = (
        "<!DOCTYPE html><html lang='ru'><body style='background:#000;color:#e7cfa2;"
        "display:flex;align-items:center;justify-content:center;min-height:100vh;"
        "font-family:monospace'><h1>Иисус жив!</h1></body></html>"
    )

    def sanitize_for_log(value: str, max_len: int = 120) -> str:
        return re.sub(r"[\r\n\t\x00-\x1f\x7f]+", " ", str(value or "")).strip()[:max_len]

    def classify_probe_path(raw_path: str) -> str:
        low = (raw_path or "").lower()
        if low in ("/admin/export-keys", "/internal/secrets", "/api/v1/admin/tokens", "/vpn/master.key"):
            return "canary"
        if low in ("/.env", "/.git/config", "/wp-login.php", "/wp-config.php", "/id_rsa") or low.startswith(
            ("/.env.", "/.git/", "/wp-admin", "/phpmyadmin", "/.ssh/")
        ):
            return "decoy"
        return "none"

    def append_security_log(_line: str) -> None:
        pass

    def send_canary_alert(*_args, **_kwargs) -> None:
        pass

DECOY_HIT_TRACKER = {}

DB = "/opt/sln3_messenger/relay.db"
MEDIA = "/opt/sln3_messenger/media_tmp"
MAX_BLOB_LEN = 262144
MAX_QUEUE_PER_UID = 500
MAX_MEDIA_BYTES = 25 * 1024 * 1024
MEDIA_TTL_SEC = 24 * 3600
HEX64_RE = re.compile(r"^[0-9a-f]{64}$")
HEX32_RE = re.compile(r"^[0-9a-f]{32}$")
TOKEN_RE = re.compile(r"^[0-9a-f]{64}$")
ALLOWED_ORIGIN_EXACT = {
    "https://selin777ru.duckdns.org",
    "https://appassets.androidplatform.net",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}
ALLOWED_ORIGIN_RUN_APP = re.compile(r"^https://[a-z0-9-]+\.run\.app$")
RATE_BUCKETS = {}

os.makedirs(os.path.dirname(DB), exist_ok=True)
os.makedirs(MEDIA, exist_ok=True)

conn = sqlite3.connect(DB, timeout=15.0, check_same_thread=False)
conn.execute("PRAGMA journal_mode=WAL;")
conn.execute("PRAGMA busy_timeout=5000;")
conn.executescript("""
CREATE TABLE IF NOT EXISTS queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    to_id TEXT,
    from_id TEXT,
    kind TEXT,
    blob TEXT,
    ts DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS general_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_id TEXT NOT NULL,
    kind TEXT DEFAULT 'general',
    blob TEXT NOT NULL,
    ts DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    handle TEXT DEFAULT '',
    phone_hash TEXT DEFAULT '',
    name TEXT,
    avatar TEXT,
    city TEXT,
    church_id TEXT,
    ministry TEXT,
    trust_status TEXT DEFAULT 'ACTIVE',
    inviter_id TEXT
);
CREATE TABLE IF NOT EXISTS live_streams (
    stream_id TEXT PRIMARY KEY,
    host_id TEXT NOT NULL,
    host_name TEXT NOT NULL,
    church_name TEXT DEFAULT '',
    title TEXT NOT NULL,
    topic TEXT DEFAULT '',
    mode TEXT DEFAULT 'webrtc',
    stream_url TEXT DEFAULT '',
    started_at INTEGER DEFAULT 0,
    updated_at INTEGER DEFAULT 0,
    viewers_count INTEGER DEFAULT 1,
    status TEXT DEFAULT 'live'
);
CREATE TABLE IF NOT EXISTS stream_chat (
    id TEXT PRIMARY KEY,
    stream_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    kind TEXT DEFAULT 'text',
    text TEXT NOT NULL,
    gift_title TEXT DEFAULT '',
    gift_amount_rub INTEGER DEFAULT 0,
    time_label TEXT DEFAULT '',
    created_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS device_tokens (
    uid TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS free_vpn_peers (
    uid TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL,
    client_id INTEGER UNIQUE NOT NULL,
    key_hex TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    is_founder INTEGER DEFAULT 0,
    founder_rank INTEGER DEFAULT 0,
    channel_verified INTEGER DEFAULT 0,
    tg_user_id TEXT DEFAULT '',
    verified_at INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tg_bind_codes (
    code TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER DEFAULT 0
);
""")
for col_sql in (
    "ALTER TABLE users ADD COLUMN handle TEXT DEFAULT ''",
    "ALTER TABLE users ADD COLUMN phone_hash TEXT DEFAULT ''",
    "ALTER TABLE free_vpn_peers ADD COLUMN is_founder INTEGER DEFAULT 0",
    "ALTER TABLE free_vpn_peers ADD COLUMN founder_rank INTEGER DEFAULT 0",
    "ALTER TABLE free_vpn_peers ADD COLUMN channel_verified INTEGER DEFAULT 0",
    "ALTER TABLE free_vpn_peers ADD COLUMN tg_user_id TEXT DEFAULT ''",
    "ALTER TABLE free_vpn_peers ADD COLUMN verified_at INTEGER DEFAULT 0",
):
    try:
        conn.execute(col_sql)
    except sqlite3.OperationalError:
        pass
conn.commit()

# In-memory active viewer heartbeats: {stream_id: {viewer_id: last_seen_sec}}
STREAM_VIEWERS = {}
MAX_STREAMS_TRACKED = 500
MAX_VIEWERS_PER_STREAM = 2000


def sanitize_http_url(raw: str) -> str:
    cleaned = str(raw or "").strip()
    if not cleaned or len(cleaned) > 512:
        return ""
    try:
        parsed = urlparse(cleaned)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return ""
        return cleaned
    except Exception:
        return ""


def sanitize_avatar_value(raw: str) -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return ""
    low = cleaned.lower()
    if low.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/jpg;base64,", "data:image/webp;base64,", "data:image/gif;base64,")):
        return cleaned[:512]
    return sanitize_http_url(cleaned)


def active_viewer_count(stream_id: str, fallback: int = 1) -> int:
    now = time.time()
    viewers = STREAM_VIEWERS.get(stream_id, {})
    alive = {vid: ts for vid, ts in viewers.items() if now - ts < 35}
    STREAM_VIEWERS[stream_id] = alive
    return max(fallback, len(alive))


def is_origin_allowed(origin: str) -> bool:
    if not origin:
        return False
    return origin in ALLOWED_ORIGIN_EXACT or bool(ALLOWED_ORIGIN_RUN_APP.fullmatch(origin))


def extract_bearer_token(req) -> str:
    auth = req.headers.get("Authorization", "").strip()
    if auth.lower().startswith("bearer "):
        tok = auth[7:].strip().lower()
        if TOKEN_RE.fullmatch(tok):
            return tok
    return ""


def hash_device_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def verify_or_bind_uid(req, uid: str):
    """Returns (ok, error_response). Binds device token hash to uid on first claim (TOFU) and verifies on all subsequent calls."""
    token = extract_bearer_token(req)
    if not token:
        return False, web.json_response({"ok": False, "error": "auth_required"}, status=401)
    token_hash = hash_device_token(token)
    row = conn.execute("SELECT token_hash FROM device_tokens WHERE uid=?", (uid,)).fetchone()
    if row is None:
        conn.execute(
            "INSERT OR IGNORE INTO device_tokens(uid, token_hash, created_at) VALUES (?, ?, ?)",
            (uid, token_hash, int(time.time())),
        )
        conn.commit()
        row = conn.execute("SELECT token_hash FROM device_tokens WHERE uid=?", (uid,)).fetchone()
    if row is None or not hmac.compare_digest(row[0], token_hash):
        return False, web.json_response({"ok": False, "error": "forbidden"}, status=403)
    return True, None


def verify_any_registered_device(req):
    token = extract_bearer_token(req)
    if not token:
        return False, web.json_response({"ok": False, "error": "auth_required"}, status=401)
    token_hash = hash_device_token(token)
    row = conn.execute("SELECT uid FROM device_tokens WHERE token_hash=? LIMIT 1", (token_hash,)).fetchone()
    if row is None:
        return False, web.json_response({"ok": False, "error": "auth_required"}, status=401)
    return True, None


def check_rate_limit(req, bucket: str, max_hits: int, window_sec: int = 60) -> bool:
    ip = req.headers.get("X-Real-IP") or req.remote or "unknown"
    key = (bucket, ip)
    now = time.time()
    hits = [t for t in RATE_BUCKETS.get(key, []) if now - t < window_sec]
    if len(hits) >= max_hits:
        RATE_BUCKETS[key] = hits
        return False
    hits.append(now)
    RATE_BUCKETS[key] = hits
    if len(RATE_BUCKETS) > 5000:
        stale_keys = [k for k, ts_list in RATE_BUCKETS.items() if not ts_list or (now - ts_list[-1] >= window_sec)]
        for k in stale_keys:
            RATE_BUCKETS.pop(k, None)
        if len(RATE_BUCKETS) > 5000:
            for k in list(RATE_BUCKETS.keys())[:1000]:
                RATE_BUCKETS.pop(k, None)
    return True


@web.middleware
async def cors_middleware(request, handler):
    def make_decoy(kind: str = "decoy"):
        ip = sanitize_for_log(request.headers.get("X-Real-IP") or request.remote or "unknown", 64) or "unknown"
        safe_path = sanitize_for_log(request.path or "/", 120) or "/"
        safe_method = sanitize_for_log(request.method or "GET", 10) or "GET"
        safe_ua = sanitize_for_log(request.headers.get("User-Agent", ""), 120)
        now = time.time()
        prev = DECOY_HIT_TRACKER.get(ip)
        count = prev[0] + 1 if prev and (now - prev[1] < 60.0) else 1
        DECOY_HIT_TRACKER[ip] = (count, now)
        if len(DECOY_HIT_TRACKER) > 4000:
            oldest_ip = next(iter(DECOY_HIT_TRACKER), None)
            if oldest_ip is not None:
                DECOY_HIT_TRACKER.pop(oldest_ip, None)
        tag = "CANARY" if kind == "canary" else "DECOY"
        if kind == "canary" or count in (1, 5) or count % 25 == 0:
            ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now))
            log_line = f"{ts} [{tag}] blocked probe from={ip} method={safe_method} path={safe_path} count={count}"
            print(log_line, flush=True)
            append_security_log(log_line)
        if kind == "canary" or count == 10:
            send_canary_alert(kind, ip, safe_method, safe_path, safe_ua, "piligrim-relay", count)
        wants_html = "text/html" in request.headers.get("Accept", "")
        if wants_html:
            dresp = web.Response(text=DECOY_HTML_PAGE, status=404, content_type="text/html", charset="utf-8")
        else:
            dresp = web.Response(text=f"{DECOY_BRAILLE_BANNER}\n\nИисус жив!\n", status=404, content_type="text/plain", charset="utf-8")
        dresp.headers["Cache-Control"] = "no-store"
        dresp.headers["X-Content-Type-Options"] = "nosniff"
        dresp.headers["X-Piligrim-Note"] = "Iisus Zhiv!"
        return dresp

    probe_kind = classify_probe_path(request.path)
    if probe_kind != "none":
        return make_decoy(probe_kind)
    origin = request.headers.get("Origin", "").strip()
    allowed = is_origin_allowed(origin)
    if request.method == "OPTIONS":
        resp = web.Response(status=204 if allowed or not origin else 403)
    else:
        try:
            resp = await handler(request)
        except web.HTTPNotFound:
            return make_decoy("decoy")
    if allowed:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Vary"] = "Origin"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
    resp.headers["X-Piligrim-Note"] = "Iisus Zhiv!"
    return resp


async def read_json_object(req):
    try:
        data = await req.json()
    except Exception:
        return None
    return data if isinstance(data, dict) else None


def sweep_expired_media():
    now = time.time()
    try:
        for name in os.listdir(MEDIA):
            if not name.endswith(".bin"):
                continue
            path = os.path.join(MEDIA, name)
            try:
                if now - os.path.getmtime(path) > MEDIA_TTL_SEC:
                    os.remove(path)
            except OSError:
                pass
    except OSError:
        pass


INDEX_HTML = """<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>PILIGRIM — Сервер активен (TLS 1.3)</title>
  <style>
    * { box-sizing: border-box; }
    body { background: #080d1a; color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 24px; padding: 36px 28px; max-width: 480px; width: 100%; text-align: center; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7); }
    .badge { display: inline-flex; align-items: center; gap: 8px; background: rgba(16, 185, 129, 0.12); color: #34d399; font-size: 13px; font-weight: 700; padding: 6px 16px; border-radius: 9999px; margin-bottom: 20px; border: 1px solid rgba(16, 185, 129, 0.25); }
    .dot { width: 8px; height: 8px; background: #10b981; border-radius: 50%; box-shadow: 0 0 10px #10b981; }
    h1 { margin: 0 0 10px; font-size: 26px; font-weight: 900; letter-spacing: -0.5px; background: linear-gradient(135deg, #fbbf24, #f59e0b); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    p { color: #9ca3af; font-size: 14px; line-height: 1.6; margin: 0 0 24px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 24px; text-align: left; }
    .stat { background: #1f2937; padding: 12px 14px; border-radius: 14px; border: 1px solid #374151; }
    .stat-label { font-size: 11px; color: #9ca3af; text-transform: uppercase; font-weight: 700; margin-bottom: 4px; }
    .stat-val { font-size: 13px; color: #f9fafb; font-weight: 600; }
    .btn { display: inline-block; width: 100%; background: linear-gradient(135deg, #f59e0b, #d97706); color: #000; text-decoration: none; font-weight: 800; font-size: 15px; padding: 14px; border-radius: 14px; transition: transform 0.15s ease; }
    .btn:active { transform: scale(0.98); }
    .sub { font-size: 12px; color: #6b7280; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge"><span class="dot"></span> TLS 1.3 ЗАЩИЩЕНО • ОНЛАЙН</div>
    <h1>PILIGRIM RELAY</h1>
    <p>Защищённый HTTPS/WSS шлюз экосистемы: PILGRIM VPN, НА ГРАНИ Мессенджер, Звонки и Стримы работают штатно.</p>
    <div class="grid">
      <div class="stat"><div class="stat-label">Протокол</div><div class="stat-val">TLS 1.3 HTTPS</div></div>
      <div class="stat"><div class="stat-label">Домен</div><div class="stat-val">selin777ru.duckdns.org</div></div>
      <div class="stat"><div class="stat-label">Релей мессенджера</div><div class="stat-val" style="color:#34d399">200 OK (Активен)</div></div>
      <div class="stat"><div class="stat-label">Шифрование</div><div class="stat-val">E2E Curve25519</div></div>
    </div>
    <a href="/health" class="btn">Проверить статус (/health)</a>
    <div class="sub">Piligrim Ecosystem • v2.6 Core • 37.18.102.64</div>
  </div>
</body>
</html>
"""

async def index_page(req):
    return web.Response(text=INDEX_HTML, content_type="text/html")


async def health(req):
    return web.json_response({"ok": True, "service": "piligrim-messenger-relay"})


async def register_device(req):
    if not check_rate_limit(req, "auth_register", 20, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    uid = str(d.get("uid", "")).strip()[:64]
    if not uid:
        return web.json_response({"ok": False, "error": "missing_uid"}, status=400)
    ok, err = verify_or_bind_uid(req, uid)
    if not ok:
        return err
    return web.json_response({"ok": True, "uid": uid})


async def send_msg(req):
    if not check_rate_limit(req, "send", 120, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    to_id = str(d.get("to", "")).strip()[:64]
    from_id = str(d.get("from", "")).strip()[:64]
    kind = str(d.get("kind", "msg")).strip()[:32] or "msg"
    blob = str(d.get("blob", ""))
    if not to_id or not from_id or not blob:
        return web.json_response({"ok": False, "error": "missing_fields"}, status=400)
    ok, err = verify_or_bind_uid(req, from_id)
    if not ok:
        return err
    if len(blob) > MAX_BLOB_LEN:
        return web.json_response({"ok": False, "error": "payload_too_large"}, status=413)
    conn.execute(
        "INSERT INTO queue(to_id, from_id, kind, blob) VALUES (?, ?, ?, ?)",
        (to_id, from_id, kind, blob),
    )
    conn.execute(
        """DELETE FROM queue WHERE to_id=? AND id <= (
            SELECT id FROM queue WHERE to_id=? ORDER BY id DESC LIMIT 1 OFFSET ?
        )""",
        (to_id, to_id, MAX_QUEUE_PER_UID - 1),
    )
    conn.commit()
    return web.json_response({"ok": True})


async def poll_msg(req):
    uid = req.query.get("uid", "").strip()[:64]
    if not uid:
        return web.json_response({"ok": False, "error": "missing_uid"}, status=400)
    ok, err = verify_or_bind_uid(req, uid)
    if not ok:
        return err
    rows = conn.execute(
        "SELECT id, from_id, kind, blob, ts FROM queue WHERE to_id=? ORDER BY id ASC",
        (uid,),
    ).fetchall()
    if rows:
        max_id = rows[-1][0]
        conn.execute("DELETE FROM queue WHERE to_id=? AND id <= ?", (uid, max_id))
        conn.commit()
    return web.json_response(
        {"items": [{"from": r[1], "kind": r[2], "blob": r[3], "ts": r[4]} for r in rows]}
    )


async def post_general(req):
    if not check_rate_limit(req, "general", 60, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    from_id = str(d.get("from", "")).strip()[:64]
    kind = str(d.get("kind", "general")).strip()[:32] or "general"
    blob = str(d.get("blob", ""))
    if not from_id or not blob:
        return web.json_response({"ok": False, "error": "missing_fields"}, status=400)
    ok, err = verify_or_bind_uid(req, from_id)
    if not ok:
        return err
    if len(blob) > MAX_BLOB_LEN:
        return web.json_response({"ok": False, "error": "payload_too_large"}, status=413)
    cur = conn.execute(
        "INSERT INTO general_messages(from_id, kind, blob) VALUES (?, ?, ?)",
        (from_id, kind, blob),
    )
    row_id = cur.lastrowid
    conn.execute(
        "DELETE FROM general_messages WHERE id <= (SELECT MAX(id) - 500 FROM general_messages)"
    )
    conn.commit()
    return web.json_response({"ok": True, "id": row_id})


async def get_general(req):
    since_raw = req.query.get("since", "0").strip()
    try:
        since_id = max(0, int(since_raw))
    except ValueError:
        since_id = 0

    if since_id <= 0:
        rows = conn.execute(
            "SELECT id, from_id, kind, blob, ts FROM general_messages ORDER BY id DESC LIMIT 100"
        ).fetchall()
        rows.reverse()
    else:
        rows = conn.execute(
            "SELECT id, from_id, kind, blob, ts FROM general_messages WHERE id > ? ORDER BY id ASC LIMIT 150",
            (since_id,),
        ).fetchall()

    return web.json_response(
        {
            "items": [
                {"id": r[0], "from": r[1], "kind": r[2], "blob": r[3], "ts": r[4]}
                for r in rows
            ]
        }
    )


async def upsert_stream(req):
    if not check_rate_limit(req, "streams", 60, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    sid = str(d.get("id", "")).strip()[:64]
    host_id = str(d.get("hostId", "")).strip()[:64]
    if not sid or not host_id:
        return web.json_response({"ok": False, "error": "missing_fields"}, status=400)
    ok, err = verify_or_bind_uid(req, host_id)
    if not ok:
        return err
    existing = conn.execute("SELECT host_id FROM live_streams WHERE stream_id=?", (sid,)).fetchone()
    if existing is not None and existing[0] and existing[0] != host_id:
        return web.json_response({"ok": False, "error": "forbidden"}, status=403)
    now_ms = int(time.time() * 1000)
    status = str(d.get("status", "live"))
    if status != "live":
        conn.execute("UPDATE live_streams SET status='ended', updated_at=? WHERE stream_id=?", (now_ms, sid))
        conn.commit()
        STREAM_VIEWERS.pop(sid, None)
        return web.json_response({"ok": True, "status": "ended"})

    safe_url = sanitize_http_url(d.get("streamUrl", ""))
    conn.execute(
        """INSERT OR REPLACE INTO live_streams
        (stream_id, host_id, host_name, church_name, title, topic, mode, stream_url, started_at, updated_at, viewers_count, status)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            sid,
            host_id,
            str(d.get("hostName", "Пилигрим"))[:80],
            str(d.get("churchName", ""))[:120],
            str(d.get("title", "Прямой эфир"))[:160],
            str(d.get("topic", ""))[:200],
            str(d.get("mode", "webrtc"))[:24],
            safe_url,
            int(d.get("startedAt", now_ms)),
            now_ms,
            max(1, int(d.get("viewersCount", 1))),
            "live",
        ),
    )
    conn.commit()
    return web.json_response({"ok": True})


async def list_streams(req):
    cutoff_ms = int((time.time() - 60) * 1000)
    rows = conn.execute(
        """SELECT stream_id, host_id, host_name, church_name, title, topic, mode, stream_url, started_at, updated_at, viewers_count, status
           FROM live_streams WHERE status='live' AND updated_at > ? ORDER BY started_at DESC LIMIT 40""",
        (cutoff_ms,),
    ).fetchall()
    streams = [
        {
            "id": r[0],
            "hostId": r[1],
            "hostName": r[2],
            "churchName": r[3],
            "title": r[4],
            "topic": r[5],
            "mode": r[6],
            "streamUrl": r[7] or None,
            "startedAt": r[8],
            "updatedAt": r[9],
            "viewersCount": active_viewer_count(r[0], r[10]),
            "status": r[11],
        }
        for r in rows
    ]
    return web.json_response({"streams": streams})


async def stream_viewer_action(req):
    if not check_rate_limit(req, "stream_viewer", 120, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    sid = req.match_info["sid"][:64]
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    vid = str(d.get("viewerId", "")).strip()[:64]
    action = str(d.get("action", "heartbeat"))
    if sid not in STREAM_VIEWERS and len(STREAM_VIEWERS) >= MAX_STREAMS_TRACKED:
        oldest_sid = next(iter(STREAM_VIEWERS), None)
        if oldest_sid is not None:
            STREAM_VIEWERS.pop(oldest_sid, None)
    viewers = STREAM_VIEWERS.setdefault(sid, {})
    if vid:
        if action == "leave":
            viewers.pop(vid, None)
        else:
            if vid not in viewers and len(viewers) >= MAX_VIEWERS_PER_STREAM:
                oldest_vid = next(iter(viewers), None)
                if oldest_vid is not None:
                    viewers.pop(oldest_vid, None)
            viewers[vid] = time.time()
    cnt = active_viewer_count(sid, 1)
    conn.execute("UPDATE live_streams SET viewers_count=? WHERE stream_id=?", (cnt, sid))
    conn.commit()
    return web.json_response({"ok": True, "viewersCount": cnt})


async def post_stream_chat(req):
    if not check_rate_limit(req, "stream_chat", 90, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    sid = req.match_info["sid"][:64]
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    sender_id = str(d.get("senderId", "")).strip()[:64]
    if not sender_id:
        return web.json_response({"ok": False, "error": "missing_sender"}, status=400)
    ok, err = verify_or_bind_uid(req, sender_id)
    if not ok:
        return err
    mid = str(d.get("id", uuid.uuid4().hex))[:64]
    now_ms = int(time.time() * 1000)
    conn.execute(
        """INSERT OR IGNORE INTO stream_chat
        (id, stream_id, sender_id, sender_name, kind, text, gift_title, gift_amount_rub, time_label, created_ms)
        VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (
            mid,
            sid,
            sender_id,
            str(d.get("senderName", "Пилигрим"))[:80],
            str(d.get("kind", "text"))[:24],
            str(d.get("text", ""))[:2000],
            str(d.get("giftTitle", "") or "")[:80],
            int(d.get("giftAmountRub", 0) or 0),
            str(d.get("time", ""))[:24],
            now_ms,
        ),
    )
    conn.commit()
    return web.json_response({"ok": True})


async def get_stream_chat(req):
    sid = req.match_info["sid"]
    since_raw = req.query.get("since", "0").strip()
    try:
        since_ms = max(0, int(since_raw))
    except ValueError:
        since_ms = 0

    rows = conn.execute(
        """SELECT id, stream_id, sender_id, sender_name, kind, text, gift_title, gift_amount_rub, time_label
           FROM stream_chat WHERE stream_id=? AND created_ms > ? ORDER BY created_ms ASC LIMIT 120""",
        (sid, since_ms),
    ).fetchall()
    return web.json_response(
        {
            "items": [
                {
                    "id": r[0],
                    "streamId": r[1],
                    "senderId": r[2],
                    "senderName": r[3],
                    "kind": r[4],
                    "text": r[5],
                    "giftTitle": r[6] or None,
                    "giftAmountRub": r[7] or None,
                    "time": r[8],
                }
                for r in rows
            ]
        }
    )


async def upsert_profile(req):
    if not check_rate_limit(req, "profile", 30, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    uid = str(d.get("uid", "")).strip()[:64]
    if not uid:
        return web.json_response({"ok": False}, status=400)
    ok, err = verify_or_bind_uid(req, uid)
    if not ok:
        return err
    raw_handle = str(d.get("handle", "")).strip().lstrip("@").lower()[:32]
    raw_hash = str(d.get("phone_hash", "") or d.get("phoneHash", "")).strip().lower()
    phone_hash = raw_hash if HEX64_RE.fullmatch(raw_hash) else ""
    safe_avatar = sanitize_avatar_value(d.get("avatar", ""))
    conn.execute(
        "INSERT OR REPLACE INTO users(uid, handle, phone_hash, name, avatar, city, church_id, ministry, trust_status, inviter_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            uid,
            raw_handle,
            phone_hash,
            str(d.get("name", "Участник"))[:80],
            safe_avatar,
            str(d.get("city", ""))[:80],
            str(d.get("church_id", ""))[:80],
            str(d.get("ministry", "parishioner"))[:40],
            "ACTIVE",
            str(d.get("inviter_id", ""))[:64],
        ),
    )
    conn.commit()
    return web.json_response({"ok": True, "trust_status": "ACTIVE"})


async def list_members(req):
    rows = conn.execute(
        "SELECT uid, handle, name, avatar, city, church_id, ministry, trust_status FROM users ORDER BY rowid DESC LIMIT 200"
    ).fetchall()
    return web.json_response(
        {
            "members": [
                {
                    "uid": r[0],
                    "handle": r[1],
                    "name": r[2],
                    "avatar": r[3],
                    "city": r[4],
                    "church_id": r[5],
                    "ministry": r[6],
                    "trust": r[7],
                }
                for r in rows
            ]
        }
    )


async def match_contacts(req):
    if not check_rate_limit(req, "contacts_match", 20, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    raw_hashes = d.get("hashes", [])
    if not isinstance(raw_hashes, list):
        return web.json_response({"matches": []})
    clean = [
        str(h).strip().lower()
        for h in raw_hashes
        if isinstance(h, str) and HEX64_RE.fullmatch(str(h).strip().lower())
    ][:200]
    if not clean:
        return web.json_response({"matches": []})
    placeholders = ",".join("?" for _ in clean)
    rows = conn.execute(
        f"SELECT uid, handle, phone_hash, name, avatar, city, church_id, ministry, trust_status FROM users WHERE phone_hash IN ({placeholders})",
        clean,
    ).fetchall()
    return web.json_response(
        {
            "matches": [
                {
                    "uid": r[0],
                    "handle": r[1],
                    "phone_hash": r[2],
                    "name": r[3],
                    "avatar": r[4],
                    "city": r[5],
                    "church_id": r[6],
                    "ministry": r[7],
                    "trust": r[8],
                }
                for r in rows
            ]
        }
    )


def safe_media_mime(raw_mime: str) -> str:
    cleaned = (raw_mime or "").strip().lower().split(";")[0]
    if (
        cleaned.startswith("audio/")
        or cleaned.startswith("video/")
        or cleaned in ("image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf", "application/zip")
    ):
        return cleaned
    return "application/octet-stream"


async def ice_config(req):
    servers = [
        {"urls": "stun:stun.l.google.com:19302"},
        {"urls": "stun:stun1.l.google.com:19302"},
    ]
    turn_urls = [u.strip() for u in os.environ.get("TURN_URLS", "").split(",") if u.strip()]
    if turn_urls:
        entry = {"urls": turn_urls[0] if len(turn_urls) == 1 else turn_urls}
        if os.environ.get("TURN_USER"):
            entry["username"] = os.environ["TURN_USER"]
        if os.environ.get("TURN_PASS"):
            entry["credential"] = os.environ["TURN_PASS"]
        servers.append(entry)
    return web.json_response({"ok": True, "iceServers": servers})


async def up_media(req):
    if not check_rate_limit(req, "media", 20, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    ok, err = verify_any_registered_device(req)
    if not ok:
        return err
    sweep_expired_media()
    data = await req.read()
    if not data:
        return web.json_response({"ok": False, "error": "empty_media"}, status=400)
    if len(data) > MAX_MEDIA_BYTES:
        return web.json_response({"ok": False, "error": "media_too_large"}, status=413)
    fid = uuid.uuid4().hex
    with open(f"{MEDIA}/{fid}.bin", "wb") as fh:
        fh.write(data)
    return web.json_response({"file_id": fid, "size": len(data)})


async def dl_media(req):
    fid = os.path.basename(req.match_info["fid"]).lower()
    if not HEX32_RE.fullmatch(fid):
        return web.Response(status=400)
    p = f"{MEDIA}/{fid}.bin"
    if not os.path.exists(p):
        return web.Response(status=404)
    mime = safe_media_mime(req.query.get("mime", ""))
    raw_name = re.sub(r'[\r\n"\\/]+', "_", req.query.get("name", "")).strip()[:120]
    disposition = "inline" if mime != "application/octet-stream" else "attachment"
    headers = {
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
    }
    if raw_name:
        headers["Content-Disposition"] = f'{disposition}; filename="{raw_name}"'
    elif disposition == "attachment":
        headers["Content-Disposition"] = f'attachment; filename="{fid}.bin"'
    if mime == "application/octet-stream":
        return web.FileResponse(p, headers=headers)
    with open(p, "rb") as fh:
        data = fh.read()
    return web.Response(body=data, content_type=mime, headers=headers)


SUPPORT_FAQ = [
    (
        ("ключ", "актив", "вставить", "sln-2", "sln-3", "sln2", "sln3", "key", "activate", "invite"),
        "**Как активировать ключ VPN:**\n1. Откройте вкладку **«Туннель»** и нажмите на центральный шестигранник.\n2. Вставьте персональный ключ формата `37.18.102.64|1:ваш_64_hex_ключ`.\n3. Нажмите **«Активировать»** и подтвердите запрос Android VpnService.\n\nЕсли ключ утерян или не подходит — напишите в Telegram @Selin777ru.",
        "**How to activate your VPN key:**\n1. Open **Tunnel** and tap the center hexagon.\n2. Paste your full key in the format `37.18.102.64|1:your_64_hex_key`.\n3. Tap **Activate** and approve Android VpnService.\n\nIf you need a fresh key, message @Selin777ru.",
    ),
    (
        ("vpn", "впн", "туннел", "исключен", "kill", "крутит", "не включ", "не работ", "ошибк", "маршрут", "резерв", "сбер", "госуслуг", "bypass"),
        "**Настройка VPN и исключений:**\n1. Нажмите золотой шестигранник на вкладке **«Туннель»**.\n2. В **«Настройки» → «Исключения приложений»** СберБанк Онлайн и Госуслуги идут напрямую, а YouTube и Instagram — через Pilgrim.\n3. **Kill Switch** включён по умолчанию.\n\nЕсли подключение зависает: проверьте формат ключа `37.18.102.64|id:hex`, попробуйте другую сеть (Wi-Fi/LTE) или пришлите скриншот в Telegram @Selin777ru.",
        "**VPN setup and exceptions:**\n1. Tap the gold hexagon on **Tunnel**.\n2. Manage split routing in **Settings → App Exceptions**.\n3. **Kill Switch** is enabled by default.\n\nIf connecting stalls, verify your `37.18.102.64|id:hex` key, switch Wi-Fi/LTE, or send a screenshot to @Selin777ru.",
    ),
    (
        ("эфир", "стрим", "трансляц", "obs", "whep", "hls", "m3u8", "stream", "live"),
        "**Как запустить прямой эфир:**\n1. Откройте **«Чат» → «Стримы» → «Начать эфир»**.\n2. Введите название и выберите источник: **Камера / Экран (WebRTC)**, **OBS / MediaMTX (WHEP)** или **HLS (.m3u8)**.\n3. На сцене доступны камера, микрофон, демонстрация экрана, чат и запись эфира.",
        "**How to start a live stream:**\n1. Open **Chat → Streams → Start stream**.\n2. Enter a title and pick **WebRTC**, **OBS WHEP**, or **HLS (.m3u8)**.\n3. Toggle camera, mic, screen share, live chat, and recording from the stage.",
    ),
    (
        ("звон", "видеовстреч", "встреч", "ссылк", "гост", "камер", "микрофон", "safari", "call", "meeting"),
        "**Как создать видеовстречу:**\n1. Откройте **«Чат» → «Видео и звонки» → «Новая видеовстреча»**.\n2. Скопируйте ссылку комнаты `NGR-...` и отправьте собеседнику.\n\nГость может войти прямо через **Safari или Chrome** без установки приложения.",
        "**How to create a video meeting:**\n1. Open **Chat → Video & Calls → New video meeting**.\n2. Copy the `NGR-...` link and share it.\n\nGuests can join from **Safari or Chrome** without installing the app.",
    ),
    (
        ("тариф", "оплат", "цен", "400", "подписк", "амбассад", "друг", "вывод", "сбп", "устройств", "plan", "price", "ambassador"),
        "**Тариф и Амбассадоры:**\n1. **400 ₽ / мес**, без лимита скорости, до 3 устройств одного владельца.\n2. **+7 бесплатных дней** за каждого оплатившего друга.\n3. От 5 активных друзей — **10%** (от 50 — **15%**), вывод от 1 500 ₽ на СБП.\n\nПо оплате и партнёрству пишите в Telegram @Selin777ru.",
        "**Plan and Ambassadors:**\n1. **400 ₽ / mo**, uncapped speed, up to 3 personal devices.\n2. **+7 free days** per paying friend.\n3. **10%** recurring from 5+ active friends (**15%** at 50+), payouts from 1,500 ₽.\n\nFor billing or partnerships, message @Selin777ru.",
    ),
    (
        ("профил", "аватар", "фото", "ник", "библ", "стих", "толков", "profile", "avatar", "photo", "bible"),
        "**Профиль, фото и Библия дня:**\n1. Вкладка **«Чат»** → карточка профиля: смена имени, ника, общины, загрузка фото и копирование `PLN-ID`.\n2. Вкладка **«Туннель»** → нажмите на ссылку стиха или **«Толкование»** для разбора дня.",
        "**Profile, photos, and Scripture:**\n1. Open **Chat** and tap your profile header to edit name, handle, avatar, or copy your `PLN-ID`.\n2. On **Tunnel**, tap the verse link or **Commentary** for the daily study.",
    ),
    (
        ("карт", "card", "колонк"),
        "Раздел виртуальной карты **«НА ГРАНИ»** сейчас находится **на паузе** и готовится к будущим обновлениям. Остальные разделы работают в обычном режиме.",
        "The **NA GRANI** virtual card section is currently **paused** for future updates. All other features are active.",
    ),
]


async def support_chat(req):
    if not check_rate_limit(req, "support_chat", 30, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    message = str(d.get("message", "")).strip()
    if not message:
        return web.json_response({"ok": False, "error": "Введите текст вопроса."}, status=400)
    if len(message) > 2000:
        return web.json_response({"ok": False, "error": "Сообщение слишком длинное (макс. 2000 символов)."}, status=400)
    lang = "en" if str(d.get("lang", "ru")).lower() == "en" else "ru"
    q = message.lower()

    for keywords, ru_reply, en_reply in SUPPORT_FAQ:
        if any(kw in q for kw in keywords):
            return web.json_response({"ok": True, "reply": en_reply if lang == "en" else ru_reply})

    fallback = (
        "I can help right away with:\n1. **VPN setup, activation keys & exceptions**\n2. **Live streams** (WebRTC, OBS WHEP, HLS)\n3. **Video meetings & guest links**\n4. **400 ₽ plan & Ambassadors**\n\nFor account checks or a VPN key, contact **@Selin777ru** or **vselin662@gmail.com**."
        if lang == "en"
        else "Уточните тему вопроса — дам точную пошаговую инструкцию:\n1. **VPN, ключ активации и исключения**\n2. **Прямые эфиры** (камера, OBS WHEP, HLS)\n3. **Видеозвонки и гостевые ссылки**\n4. **Тариф 400 ₽, устройства и Амбассадоры**\n\nДля ручной проверки оплаты или выдачи ключа напишите в Telegram **@Selin777ru** или на **vselin662@gmail.com**."
    )
    return web.json_response({"ok": True, "reply": fallback})


VPN_PROVISION_LOCK = threading.Lock()
SLN3_PEERS_FILE = os.environ.get("SLN3_PEERS_FILE", "/etc/sln3/peers.conf").strip() or "/etc/sln3/peers.conf"
SLN3_PUBLIC_HOST = os.environ.get("SLN3_PUBLIC_HOST", "37.18.102.64").strip() or "37.18.102.64"
SLN3_FREE_ID_BASE = max(100, int(os.environ.get("SLN3_FREE_ID_BASE", "100") or "100"))
SLN3_MAX_FREE_PEERS = max(1, min(2000, int(os.environ.get("SLN3_MAX_FREE_PEERS", "1000") or "1000")))
SLN3_PID_FILE = os.environ.get("SLN3_PID_FILE", "").strip()

TG_FOUNDER_LIMIT = max(1, min(500, int(os.environ.get("TG_FOUNDER_LIMIT", "50") or "50")))
TG_GATE_ENABLED = os.environ.get("TG_GATE_ENABLED", "0").strip().lower() in ("1", "true", "yes", "on")
TG_BOT_TOKEN = (os.environ.get("TELEGRAM_BOT_TOKEN", "") or os.environ.get("TG_BOT_TOKEN", "")).strip()
TG_REQUIRED_CHAT_ID = os.environ.get("TG_REQUIRED_CHAT_ID", "").strip()
TG_CHANNEL_URL_RAW = os.environ.get("TG_CHANNEL_URL", "").strip()
TG_BOT_USERNAME_RAW = os.environ.get("TG_BOT_USERNAME", "").strip().lstrip("@")
TG_GATE_POLLER_ENABLED = os.environ.get("TG_GATE_POLLER_ENABLED", "1").strip().lower() in ("1", "true", "yes", "on")
TG_BIND_CODE_TTL_SEC = 900
TG_MAX_DEVICES_PER_ACCOUNT = max(1, min(10, int(os.environ.get("TG_MAX_DEVICES_PER_ACCOUNT", "3") or "3")))
TG_BOT_USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,64}$")
TG_BIND_CODE_RE = re.compile(r"^[0-9a-f]{16}$")


def _safe_tg_channel_url() -> str:
    cleaned = sanitize_http_url(TG_CHANNEL_URL_RAW)
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme != "https":
        return ""
    host = (parsed.hostname or "").lower()
    if host not in ("t.me", "telegram.me"):
        return ""
    return cleaned


def _safe_tg_bot_username() -> str:
    return TG_BOT_USERNAME_RAW if TG_BOT_USERNAME_RE.fullmatch(TG_BOT_USERNAME_RAW) else ""


def _is_tg_gate_configured() -> bool:
    return bool(
        TG_GATE_ENABLED
        and TG_BOT_TOKEN
        and TG_REQUIRED_CHAT_ID
        and _safe_tg_bot_username()
        and _safe_tg_channel_url()
    )


def _backfill_founders() -> None:
    """Idempotently mark the oldest TG_FOUNDER_LIMIT peers as permanent free founders."""
    with VPN_PROVISION_LOCK:
        row = conn.execute(
            "SELECT COUNT(*), COALESCE(MAX(founder_rank), 0) FROM free_vpn_peers WHERE is_founder = 1"
        ).fetchone()
        existing_founders = int(row[0]) if row else 0
        max_rank = int(row[1]) if row else 0
        remaining = TG_FOUNDER_LIMIT - existing_founders
        if remaining <= 0:
            return
        candidates = conn.execute(
            "SELECT uid FROM free_vpn_peers WHERE is_founder = 0 AND founder_rank = 0 "
            "ORDER BY created_at ASC, client_id ASC LIMIT ?",
            (remaining,),
        ).fetchall()
        if not candidates:
            return
        next_rank = max_rank
        for (peer_uid,) in candidates:
            next_rank += 1
            conn.execute(
                "UPDATE free_vpn_peers SET is_founder = 1, founder_rank = ? WHERE uid = ?",
                (next_rank, peer_uid),
            )
        conn.commit()


_backfill_founders()


def _peer_gate_payload(uid: str) -> dict:
    row = conn.execute(
        "SELECT is_founder, founder_rank, channel_verified FROM free_vpn_peers WHERE uid = ?",
        (uid,),
    ).fetchone()
    is_founder = bool(row[0]) if row else False
    founder_rank = int(row[1]) if row else 0
    verified = bool(row[2]) if row else False
    gate_enabled = _is_tg_gate_configured()
    gate_required = bool(gate_enabled and not is_founder and not verified)
    return {
        "gateEnabled": gate_enabled,
        "isFounder": is_founder,
        "founderRank": founder_rank,
        "founderLimit": TG_FOUNDER_LIMIT,
        "verified": verified,
        "channelVerified": verified,
        "gateRequired": gate_required,
        "channelUrl": _safe_tg_channel_url() if gate_enabled else "",
        "botUsername": _safe_tg_bot_username() if gate_enabled else "",
    }

TG_FOUNDER_LIMIT = max(1, min(500, int(os.environ.get("TG_FOUNDER_LIMIT", "50") or "50")))
TG_GATE_ENABLED = os.environ.get("TG_GATE_ENABLED", "0").strip().lower() in ("1", "true", "yes", "on")
TG_BOT_TOKEN = (os.environ.get("TELEGRAM_BOT_TOKEN", "") or os.environ.get("TG_BOT_TOKEN", "")).strip()
TG_REQUIRED_CHAT_ID = os.environ.get("TG_REQUIRED_CHAT_ID", "").strip()
TG_CHANNEL_URL_RAW = os.environ.get("TG_CHANNEL_URL", "").strip()
TG_BOT_USERNAME_RAW = os.environ.get("TG_BOT_USERNAME", "").strip().lstrip("@")
TG_GATE_POLLER_ENABLED = os.environ.get("TG_GATE_POLLER_ENABLED", "1").strip().lower() in ("1", "true", "yes", "on")
TG_BIND_CODE_TTL_SEC = 900
TG_MAX_DEVICES_PER_ACCOUNT = max(1, min(10, int(os.environ.get("TG_MAX_DEVICES_PER_ACCOUNT", "3") or "3")))
TG_BOT_USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,64}$")
TG_BIND_CODE_RE = re.compile(r"^[0-9a-f]{16}$")


def _safe_tg_channel_url() -> str:
    cleaned = sanitize_http_url(TG_CHANNEL_URL_RAW)
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme != "https":
        return ""
    host = (parsed.hostname or "").lower()
    if host not in ("t.me", "telegram.me"):
        return ""
    return cleaned


def _safe_tg_bot_username() -> str:
    return TG_BOT_USERNAME_RAW if TG_BOT_USERNAME_RE.fullmatch(TG_BOT_USERNAME_RAW) else ""


def _is_tg_gate_configured() -> bool:
    return bool(
        TG_GATE_ENABLED
        and TG_BOT_TOKEN
        and TG_REQUIRED_CHAT_ID
        and _safe_tg_bot_username()
        and _safe_tg_channel_url()
    )


def _backfill_founders() -> None:
    """Idempotently mark the oldest TG_FOUNDER_LIMIT peers as permanent free founders."""
    with VPN_PROVISION_LOCK:
        row = conn.execute(
            "SELECT COUNT(*), COALESCE(MAX(founder_rank), 0) FROM free_vpn_peers WHERE is_founder = 1"
        ).fetchone()
        existing_founders = int(row[0]) if row else 0
        max_rank = int(row[1]) if row else 0
        remaining = TG_FOUNDER_LIMIT - existing_founders
        if remaining <= 0:
            return
        candidates = conn.execute(
            "SELECT uid FROM free_vpn_peers WHERE is_founder = 0 AND founder_rank = 0 "
            "ORDER BY created_at ASC, client_id ASC LIMIT ?",
            (remaining,),
        ).fetchall()
        if not candidates:
            return
        next_rank = max_rank
        for (peer_uid,) in candidates:
            next_rank += 1
            conn.execute(
                "UPDATE free_vpn_peers SET is_founder = 1, founder_rank = ? WHERE uid = ?",
                (next_rank, peer_uid),
            )
        conn.commit()


_backfill_founders()


def _peer_gate_payload(uid: str) -> dict:
    row = conn.execute(
        "SELECT is_founder, founder_rank, channel_verified FROM free_vpn_peers WHERE uid = ?",
        (uid,),
    ).fetchone()
    is_founder = bool(row[0]) if row else False
    founder_rank = int(row[1]) if row else 0
    verified = bool(row[2]) if row else False
    gate_enabled = _is_tg_gate_configured()
    gate_required = bool(gate_enabled and not is_founder and not verified)
    return {
        "gateEnabled": gate_enabled,
        "isFounder": is_founder,
        "founderRank": founder_rank,
        "founderLimit": TG_FOUNDER_LIMIT,
        "verified": verified,
        "channelVerified": verified,
        "gateRequired": gate_required,
        "channelUrl": _safe_tg_channel_url() if gate_enabled else "",
        "botUsername": _safe_tg_bot_username() if gate_enabled else "",
    }


def _upsert_sln3_peer_file(client_id: int, key_hex: str) -> None:
    peers_dir = os.path.dirname(SLN3_PEERS_FILE) or "."
    os.makedirs(peers_dir, exist_ok=True)
    lines = []
    if os.path.isfile(SLN3_PEERS_FILE):
        with open(SLN3_PEERS_FILE, "r", encoding="utf-8") as fh:
            lines = fh.read().splitlines()
    prefix = f"{client_id}:"
    updated = False
    new_lines = []
    for line in lines:
        stripped = line.strip()
        if stripped.startswith(prefix):
            new_lines.append(f"{client_id}:{key_hex}")
            updated = True
        else:
            new_lines.append(line)
    if not updated:
        new_lines.append(f"{client_id}:{key_hex}")
    tmp_path = f"{SLN3_PEERS_FILE}.tmp.{os.getpid()}"
    with open(tmp_path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(new_lines) + "\n")
        fh.flush()
        os.fsync(fh.fileno())
    os.chmod(tmp_path, 0o600)
    os.replace(tmp_path, SLN3_PEERS_FILE)
    if SLN3_PID_FILE and os.path.isfile(SLN3_PID_FILE):
        try:
            pid = int(open(SLN3_PID_FILE, encoding="utf-8").read().strip())
            if pid > 1:
                os.kill(pid, signal.SIGHUP)
        except Exception:
            pass


def _read_used_peer_ids() -> set:
    used = set()
    for row in conn.execute("SELECT client_id FROM free_vpn_peers").fetchall():
        used.add(int(row[0]))
    if os.path.isfile(SLN3_PEERS_FILE):
        try:
            with open(SLN3_PEERS_FILE, "r", encoding="utf-8") as fh:
                for line in fh:
                    stripped = line.strip()
                    if not stripped or stripped.startswith("#") or ":" not in stripped:
                        continue
                    cid_str = stripped.split(":", 1)[0].strip()
                    if cid_str.isdigit():
                        used.add(int(cid_str))
        except OSError:
            pass
    return used


SLN3_STATS_FILE = os.environ.get("SLN3_STATS_FILE", "/run/sln3/stats.json").strip() or "/run/sln3/stats.json"


async def vpn_free_status(req):
    now_ts = int(time.time())
    row = conn.execute("SELECT COUNT(*) FROM free_vpn_peers").fetchone()
    used_free = int(row[0]) if row else 0
    row_24h = conn.execute(
        "SELECT COUNT(*) FROM free_vpn_peers WHERE created_at >= ?",
        (now_ts - 86400,),
    ).fetchone()
    row_7d = conn.execute(
        "SELECT COUNT(*) FROM free_vpn_peers WHERE created_at >= ?",
        (now_ts - 7 * 86400,),
    ).fetchone()
    row_founders = conn.execute("SELECT COUNT(*) FROM free_vpn_peers WHERE is_founder = 1").fetchone()
    founders_used = int(row_founders[0]) if row_founders else 0
    row_verified = conn.execute("SELECT COUNT(*) FROM free_vpn_peers WHERE channel_verified = 1").fetchone()
    verified_count = int(row_verified[0]) if row_verified else 0
    live = {}
    if SLN3_STATS_FILE and os.path.isfile(SLN3_STATS_FILE):
        try:
            with open(SLN3_STATS_FILE, "r", encoding="utf-8") as fh:
                parsed = json.load(fh)
                if isinstance(parsed, dict):
                    live = parsed
        except Exception:
            live = {}
    bytes_in = int(live.get("bytes_in", 0) or 0)
    bytes_out = int(live.get("bytes_out", 0) or 0)
    return web.json_response({
        "ok": True,
        "freeMode": True,
        "maxPeers": SLN3_MAX_FREE_PEERS,
        "usedPeers": used_free,
        "availableSlots": max(0, SLN3_MAX_FREE_PEERS - used_free),
        "newLast24h": int(row_24h[0]) if row_24h else 0,
        "newLast7d": int(row_7d[0]) if row_7d else 0,
        "foundersLimit": TG_FOUNDER_LIMIT,
        "foundersUsed": founders_used,
        "foundersRemaining": max(0, TG_FOUNDER_LIMIT - founders_used),
        "gateEnabled": _is_tg_gate_configured(),
        "channelVerifiedCount": verified_count,
        "activeNow": int(live["active_sessions"]) if "active_sessions" in live else None,
        "peakActive": int(live["peak_sessions"]) if "peak_sessions" in live else None,
        "tcpActive": int(live["tcp_active"]) if "tcp_active" in live else None,
        "maxSessions": int(live["max_sessions"]) if "max_sessions" in live else None,
        "roams": int(live["roams"]) if "roams" in live else None,
        "bytesInMB": round(bytes_in / (1024.0 * 1024.0), 2) if live else None,
        "bytesOutMB": round(bytes_out / (1024.0 * 1024.0), 2) if live else None,
        "statsUpdatedAt": int(live["updated_at"]) if "updated_at" in live else None,
    })


async def vpn_free_provision(req):
    # Protect VPS against abuse: max 5 enrollments per hour per IP
    if not check_rate_limit(req, "vpn_free_provision", 5, 3600):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    uid = str(d.get("uid", "")).strip()[:64]
    if not uid or not re.fullmatch(r"[A-Za-z0-9_-]{6,64}", uid):
        return web.json_response({"ok": False, "error": "invalid_uid"}, status=400)
    ok, err = verify_or_bind_uid(req, uid)
    if not ok:
        return err
    token_hash = hash_device_token(extract_bearer_token(req))

    with VPN_PROVISION_LOCK:
        existing = conn.execute(
            "SELECT token_hash, client_id, key_hex FROM free_vpn_peers WHERE uid=?",
            (uid,),
        ).fetchone()
        if existing is not None:
            if not hmac.compare_digest(existing[0], token_hash):
                return web.json_response({"ok": False, "error": "forbidden"}, status=403)
            cid, key_hex = int(existing[1]), str(existing[2])
        else:
            count_row = conn.execute("SELECT COUNT(*) FROM free_vpn_peers").fetchone()
            if count_row and int(count_row[0]) >= SLN3_MAX_FREE_PEERS:
                return web.json_response({"ok": False, "error": "pool_full"}, status=503)
            used_ids = _read_used_peer_ids()
            cid = 0
            for candidate in range(SLN3_FREE_ID_BASE, SLN3_FREE_ID_BASE + SLN3_MAX_FREE_PEERS + 50):
                if candidate not in used_ids:
                    cid = candidate
                    break
            if cid == 0:
                return web.json_response({"ok": False, "error": "pool_full"}, status=503)
            key_hex = secrets.token_hex(32)
            try:
                _upsert_sln3_peer_file(cid, key_hex)
            except OSError as exc:
                print(f"[VPN_PROVISION] cannot write {SLN3_PEERS_FILE}: {exc}", flush=True)
                return web.json_response({"ok": False, "error": "provision_unavailable"}, status=503)
            founder_row = conn.execute(
                "SELECT COUNT(*), COALESCE(MAX(founder_rank), 0) FROM free_vpn_peers WHERE is_founder = 1"
            ).fetchone()
            founders_now = int(founder_row[0]) if founder_row else 0
            max_rank = int(founder_row[1]) if founder_row else 0
            if founders_now < TG_FOUNDER_LIMIT:
                is_founder_val, founder_rank_val = 1, max_rank + 1
            else:
                is_founder_val, founder_rank_val = 0, 0
            conn.execute(
                "INSERT INTO free_vpn_peers("
                "uid, token_hash, client_id, key_hex, created_at, is_founder, founder_rank, channel_verified, tg_user_id, verified_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, 0, '', 0)",
                (uid, token_hash, cid, key_hex, int(time.time()), is_founder_val, founder_rank_val),
            )
            conn.commit()
        gate_info = _peer_gate_payload(uid)

    cred = f"{cid}:{key_hex}"
    resp_payload = {
        "ok": True,
        "endpoint": SLN3_PUBLIC_HOST,
        "clientId": cid,
        "credential": cred,
        "inviteCode": f"{SLN3_PUBLIC_HOST}|{cred}",
    }
    resp_payload.update(gate_info)
    return web.json_response(resp_payload)


def _issue_bind_code_for_uid(uid: str) -> str:
    now_ts = int(time.time())
    with VPN_PROVISION_LOCK:
        conn.execute("DELETE FROM tg_bind_codes WHERE expires_at < ? OR (used = 1 AND expires_at < ?)", (now_ts, now_ts + 300))
        existing = conn.execute(
            "SELECT code FROM tg_bind_codes WHERE uid = ? AND used = 0 AND expires_at > ? ORDER BY expires_at DESC LIMIT 1",
            (uid, now_ts + 60),
        ).fetchone()
        if existing and TG_BIND_CODE_RE.fullmatch(str(existing[0])):
            conn.commit()
            return str(existing[0])
        code = secrets.token_hex(8)
        conn.execute(
            "INSERT INTO tg_bind_codes(code, uid, expires_at, used) VALUES (?, ?, ?, 0)",
            (code, uid, now_ts + TG_BIND_CODE_TTL_SEC),
        )
        conn.commit()
        return code


async def vpn_channel_status(req):
    if not check_rate_limit(req, "vpn_channel_status", 60, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    uid = str(req.query.get("uid", "")).strip()[:64]
    if not uid or not re.fullmatch(r"[A-Za-z0-9_-]{6,64}", uid):
        return web.json_response({"ok": False, "error": "invalid_uid"}, status=400)
    ok, err = verify_or_bind_uid(req, uid)
    if not ok:
        return err
    payload = {"ok": True}
    payload.update(_peer_gate_payload(uid))
    return web.json_response(payload)


async def vpn_channel_challenge(req):
    if not check_rate_limit(req, "vpn_channel_challenge", 30, 60):
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    uid = str(d.get("uid", "")).strip()[:64]
    if not uid or not re.fullmatch(r"[A-Za-z0-9_-]{6,64}", uid):
        return web.json_response({"ok": False, "error": "invalid_uid"}, status=400)
    ok, err = verify_or_bind_uid(req, uid)
    if not ok:
        return err

    gate_info = _peer_gate_payload(uid)
    payload = {"ok": True}
    payload.update(gate_info)
    if not gate_info["gateRequired"]:
        return web.json_response(payload)

    peer_exists = conn.execute("SELECT 1 FROM free_vpn_peers WHERE uid = ?", (uid,)).fetchone()
    if peer_exists is None:
        payload["needsProvision"] = True
        return web.json_response(payload)

    code = _issue_bind_code_for_uid(uid)
    bot_user = gate_info["botUsername"]
    payload["bindCode"] = code
    payload["botDeepLink"] = f"https://t.me/{bot_user}?start=bind_{code}" if bot_user else ""
    return web.json_response(payload)


def _complete_channel_verification(code: str, tg_user_id: str) -> str:
    """Atomically consumes a valid bind code and unlocks the peer permanently.
    Returns one of: 'verified', 'already_verified', 'expired', 'device_limit', 'missing_peer'.
    """
    if not TG_BIND_CODE_RE.fullmatch(code):
        return "expired"
    now_ts = int(time.time())
    with VPN_PROVISION_LOCK:
        row = conn.execute(
            "SELECT uid, expires_at, used FROM tg_bind_codes WHERE code = ?",
            (code,),
        ).fetchone()
        if row is None:
            return "expired"
        uid, expires_at, used = str(row[0]), int(row[1]), int(row[2])
        if used or expires_at < now_ts:
            return "expired"
        peer = conn.execute(
            "SELECT channel_verified, is_founder FROM free_vpn_peers WHERE uid = ?",
            (uid,),
        ).fetchone()
        if peer is None:
            return "missing_peer"
        if bool(peer[0]) or bool(peer[1]):
            conn.execute("UPDATE tg_bind_codes SET used = 1 WHERE code = ?", (code,))
            conn.commit()
            return "already_verified"
        cnt_row = conn.execute(
            "SELECT COUNT(*) FROM free_vpn_peers WHERE tg_user_id = ? AND channel_verified = 1",
            (tg_user_id,),
        ).fetchone()
        if cnt_row and int(cnt_row[0]) >= TG_MAX_DEVICES_PER_ACCOUNT:
            return "device_limit"
        cur = conn.execute(
            "UPDATE tg_bind_codes SET used = 1 WHERE code = ? AND used = 0",
            (code,),
        )
        if cur.rowcount != 1:
            conn.rollback()
            return "expired"
        conn.execute(
            "UPDATE free_vpn_peers SET channel_verified = 1, tg_user_id = ?, verified_at = ? WHERE uid = ?",
            (tg_user_id, now_ts, uid),
        )
        conn.commit()
        return "verified"


async def _tg_api_call(session: ClientSession, method: str, payload: dict):
    url = f"https://api.telegram.org/bot{TG_BOT_TOKEN}/{method}"
    try:
        async with session.post(url, json=payload) as resp:
            if resp.status != 200:
                return None
            data = await resp.json()
            return data if isinstance(data, dict) and data.get("ok") else None
    except Exception:
        return None


async def _verify_tg_member_status(session: ClientSession, tg_user_id: int) -> bool:
    data = await _tg_api_call(session, "getChatMember", {
        "chat_id": TG_REQUIRED_CHAT_ID,
        "user_id": tg_user_id,
    })
    if not data:
        return False
    res = data.get("result")
    if not isinstance(res, dict):
        return False
    status = str(res.get("status", "")).lower()
    if status in ("creator", "administrator", "member"):
        return True
    if status == "restricted" and bool(res.get("is_member", False)):
        return True
    return False


async def _tg_send_reply(session: ClientSession, chat_id: int, text: str) -> None:
    await _tg_api_call(session, "sendMessage", {
        "chat_id": chat_id,
        "text": text,
        "disable_web_page_preview": False,
    })


async def _tg_gate_poller_loop() -> None:
    offset = 0
    channel_url = _safe_tg_channel_url()
    timeout = ClientTimeout(total=35)
    print("[TG_GATE] poller started", flush=True)
    async with ClientSession(timeout=timeout) as session:
        while True:
            try:
                data = await _tg_api_call(session, "getUpdates", {
                    "offset": offset,
                    "timeout": 20,
                    "allowed_updates": ["message"],
                })
                if not data:
                    await asyncio.sleep(5)
                    continue
                updates = data.get("result") or []
                for upd in updates:
                    if not isinstance(upd, dict):
                        continue
                    upd_id = int(upd.get("update_id", 0) or 0)
                    if upd_id >= offset:
                        offset = upd_id + 1
                    msg = upd.get("message")
                    if not isinstance(msg, dict):
                        continue
                    chat = msg.get("chat") or {}
                    from_user = msg.get("from") or {}
                    if chat.get("type") != "private":
                        continue
                    tg_uid = from_user.get("id")
                    chat_id = chat.get("id")
                    text = str(msg.get("text") or "").strip()
                    if not isinstance(tg_uid, int) or not isinstance(chat_id, int):
                        continue
                    if not text.startswith("/start"):
                        continue
                    parts = text.split(maxsplit=1)
                    arg = parts[1].strip() if len(parts) > 1 else ""
                    if not arg.startswith("bind_"):
                        await _tg_send_reply(
                            session,
                            chat_id,
                            f"Чтобы подтвердить доступ к Piligrim VPN, сначала подпишитесь на канал:\n{channel_url}\n\n"
                            "Затем нажмите «2. Подтвердить в боте» прямо внутри приложения.",
                        )
                        continue
                    code = arg[5:].strip().lower()
                    if not TG_BIND_CODE_RE.fullmatch(code):
                        await _tg_send_reply(
                            session,
                            chat_id,
                            "Ссылка подтверждения устарела или неверна. Откройте приложение и нажмите «Подтвердить в боте» ещё раз.",
                        )
                        continue
                    is_member = await _verify_tg_member_status(session, tg_uid)
                    if not is_member:
                        await _tg_send_reply(
                            session,
                            chat_id,
                            f"Пока не вижу вашей подписки на канал.\n1) Подпишитесь: {channel_url}\n"
                            "2) Вернитесь в приложение и снова нажмите «2. Подтвердить в боте».",
                        )
                        continue
                    outcome = _complete_channel_verification(code, str(tg_uid))
                    if outcome in ("verified", "already_verified"):
                        await _tg_send_reply(
                            session,
                            chat_id,
                            "Готово! Подписка подтверждена, доступ к Piligrim VPN открыт навсегда — больше эта проверка не появится.\n\n"
                            f"Вернитесь в приложение и нажмите «Проверить». Ссылка на разовую поддержку серверов — в канале: {channel_url}",
                        )
                    elif outcome == "device_limit":
                        await _tg_send_reply(
                            session,
                            chat_id,
                            f"К этому Telegram-аккаунту уже привязано максимум устройств ({TG_MAX_DEVICES_PER_ACCOUNT}).",
                        )
                    else:
                        await _tg_send_reply(
                            session,
                            chat_id,
                            "Код подтверждения истёк. Откройте приложение и запросите новый.",
                        )
            except asyncio.CancelledError:
                print("[TG_GATE] poller stopped", flush=True)
                raise
            except Exception as exc:
                print(f"[TG_GATE] loop error: {type(exc).__name__}", flush=True)
                await asyncio.sleep(5)


async def _start_tg_gate_poller(app_inst):
    if TG_GATE_ENABLED and not _is_tg_gate_configured():
        print("[TG_GATE] WARNING: TG_GATE_ENABLED=1, but bot token/chat_id/url/username incomplete; gate stays open", flush=True)
        return
    if TG_GATE_POLLER_ENABLED and _is_tg_gate_configured():
        app_inst["tg_gate_task"] = asyncio.create_task(_tg_gate_poller_loop())


async def _stop_tg_gate_poller(app_inst):
    task = app_inst.pop("tg_gate_task", None)
    if task is not None:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = web.Application(client_max_size=MAX_MEDIA_BYTES + 1024 * 1024, middlewares=[cors_middleware])
app.on_startup.append(_start_tg_gate_poller)
app.on_cleanup.append(_stop_tg_gate_poller)
app.router.add_get("/", index_page)
app.router.add_get("/health", health)
app.router.add_get("/vpn/free-status", vpn_free_status)
app.router.add_post("/vpn/free-provision", vpn_free_provision)
app.router.add_get("/vpn/channel-status", vpn_channel_status)
app.router.add_post("/vpn/channel-challenge", vpn_channel_challenge)
app.router.add_get("/ice", ice_config)
app.router.add_post("/auth/register", register_device)
app.router.add_post("/send", send_msg)
app.router.add_get("/poll", poll_msg)
app.router.add_post("/general", post_general)
app.router.add_get("/general", get_general)
app.router.add_post("/streams", upsert_stream)
app.router.add_get("/streams", list_streams)
app.router.add_post("/streams/{sid}/viewer", stream_viewer_action)
app.router.add_post("/streams/{sid}/chat", post_stream_chat)
app.router.add_get("/streams/{sid}/chat", get_stream_chat)
app.router.add_post("/profile", upsert_profile)
app.router.add_get("/members", list_members)
app.router.add_post("/contacts/match", match_contacts)
app.router.add_post("/media", up_media)
app.router.add_get("/media/{fid}", dl_media)
app.router.add_post("/support/chat", support_chat)

if __name__ == "__main__":
    web.run_app(app, host="0.0.0.0", port=8095)
