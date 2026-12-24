import hashlib
import hmac
import os
import re
import time
import uuid
import sqlite3
from aiohttp import web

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
""")
for col_sql in (
    "ALTER TABLE users ADD COLUMN handle TEXT DEFAULT ''",
    "ALTER TABLE users ADD COLUMN phone_hash TEXT DEFAULT ''",
):
    try:
        conn.execute(col_sql)
    except sqlite3.OperationalError:
        pass
conn.commit()

# In-memory active viewer heartbeats: {stream_id: {viewer_id: last_seen_sec}}
STREAM_VIEWERS = {}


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
        RATE_BUCKETS.clear()
    return True


@web.middleware
async def cors_middleware(request, handler):
    origin = request.headers.get("Origin", "").strip()
    allowed = is_origin_allowed(origin)
    if request.method == "OPTIONS":
        resp = web.Response(status=204 if allowed or not origin else 403)
    else:
        resp = await handler(request)
    if allowed:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Vary"] = "Origin"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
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
            str(d.get("streamUrl", "") or "")[:512],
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
    sid = req.match_info["sid"][:64]
    d = await read_json_object(req)
    if d is None:
        return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
    vid = str(d.get("viewerId", "")).strip()[:64]
    action = str(d.get("action", "heartbeat"))
    viewers = STREAM_VIEWERS.setdefault(sid, {})
    if vid:
        if action == "leave":
            viewers.pop(vid, None)
        else:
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
    conn.execute(
        "INSERT OR REPLACE INTO users(uid, handle, phone_hash, name, avatar, city, church_id, ministry, trust_status, inviter_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            uid,
            raw_handle,
            phone_hash,
            str(d.get("name", "Участник"))[:80],
            str(d.get("avatar", ""))[:512],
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


app = web.Application(client_max_size=MAX_MEDIA_BYTES + 1024 * 1024, middlewares=[cors_middleware])
app.router.add_get("/", index_page)
app.router.add_get("/health", health)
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
