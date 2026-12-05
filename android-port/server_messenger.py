import os
import time
import uuid
import sqlite3
from aiohttp import web

DB = "/opt/sln3_messenger/relay.db"
MEDIA = "/opt/sln3_messenger/media_tmp"
os.makedirs(os.path.dirname(DB), exist_ok=True)
os.makedirs(MEDIA, exist_ok=True)

conn = sqlite3.connect(DB, check_same_thread=False)
conn.execute("PRAGMA journal_mode=WAL;")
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


@web.middleware
async def cors_middleware(request, handler):
    if request.method == "OPTIONS":
        resp = web.Response(status=204)
    else:
        resp = await handler(request)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    return resp


async def health(req):
    return web.json_response({"ok": True, "service": "piligrim-messenger-relay"})


async def send_msg(req):
    d = await req.json()
    to_id = str(d.get("to", "")).strip()
    from_id = str(d.get("from", "")).strip()
    kind = str(d.get("kind", "msg"))
    blob = str(d.get("blob", ""))
    if not to_id or not from_id or not blob:
        return web.json_response({"ok": False, "error": "missing_fields"}, status=400)
    conn.execute(
        "INSERT INTO queue(to_id, from_id, kind, blob) VALUES (?, ?, ?, ?)",
        (to_id, from_id, kind, blob),
    )
    conn.commit()
    return web.json_response({"ok": True})


async def poll_msg(req):
    uid = req.query.get("uid", "").strip()
    if not uid:
        return web.json_response({"items": []})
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
    d = await req.json()
    from_id = str(d.get("from", "")).strip()
    kind = str(d.get("kind", "general"))
    blob = str(d.get("blob", ""))
    if not from_id or not blob:
        return web.json_response({"ok": False, "error": "missing_fields"}, status=400)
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
    d = await req.json()
    sid = str(d.get("id", "")).strip()
    if not sid:
        return web.json_response({"ok": False}, status=400)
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
            str(d.get("hostId", "")),
            str(d.get("hostName", "Пилигрим")),
            str(d.get("churchName", "")),
            str(d.get("title", "Прямой эфир")),
            str(d.get("topic", "")),
            str(d.get("mode", "webrtc")),
            str(d.get("streamUrl", "") or ""),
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
    sid = req.match_info["sid"]
    d = await req.json()
    vid = str(d.get("viewerId", "")).strip()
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
    sid = req.match_info["sid"]
    d = await req.json()
    mid = str(d.get("id", uuid.uuid4().hex))
    now_ms = int(time.time() * 1000)
    conn.execute(
        """INSERT OR IGNORE INTO stream_chat
        (id, stream_id, sender_id, sender_name, kind, text, gift_title, gift_amount_rub, time_label, created_ms)
        VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (
            mid,
            sid,
            str(d.get("senderId", "")),
            str(d.get("senderName", "Пилигрим")),
            str(d.get("kind", "text")),
            str(d.get("text", "")),
            str(d.get("giftTitle", "") or ""),
            int(d.get("giftAmountRub", 0) or 0),
            str(d.get("time", "")),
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
    d = await req.json()
    uid = str(d.get("uid", "")).strip()
    if not uid:
        return web.json_response({"ok": False}, status=400)
    conn.execute(
        "INSERT OR REPLACE INTO users(uid, handle, phone_hash, name, avatar, city, church_id, ministry, trust_status, inviter_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            uid,
            str(d.get("handle", "")).strip().lower(),
            str(d.get("phone_hash", "") or d.get("phoneHash", "")).strip().lower(),
            str(d.get("name", "Участник")),
            str(d.get("avatar", "")),
            str(d.get("city", "")),
            str(d.get("church_id", "")),
            str(d.get("ministry", "parishioner")),
            "ACTIVE",
            str(d.get("inviter_id", "")),
        ),
    )
    conn.commit()
    return web.json_response({"ok": True, "trust_status": "ACTIVE"})


async def list_members(req):
    rows = conn.execute(
        "SELECT uid, handle, phone_hash, name, avatar, city, church_id, ministry, trust_status FROM users ORDER BY rowid DESC LIMIT 200"
    ).fetchall()
    return web.json_response(
        {
            "members": [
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


async def match_contacts(req):
    d = await req.json()
    raw_hashes = d.get("hashes", [])
    if not isinstance(raw_hashes, list):
        return web.json_response({"matches": []})
    clean = [str(h).strip().lower() for h in raw_hashes if isinstance(h, str) and str(h).strip()][:500]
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


async def up_media(req):
    fid = uuid.uuid4().hex
    data = await req.read()
    with open(f"{MEDIA}/{fid}.bin", "wb") as fh:
        fh.write(data)
    return web.json_response({"file_id": fid, "size": len(data)})


async def dl_media(req):
    fid = os.path.basename(req.match_info["fid"])
    p = f"{MEDIA}/{fid}.bin"
    if not os.path.exists(p):
        return web.Response(status=404)
    with open(p, "rb") as fh:
        data = fh.read()
    os.remove(p)
    return web.Response(body=data, content_type="application/octet-stream")


app = web.Application(client_max_size=150 * 1024 * 1024, middlewares=[cors_middleware])
app.router.add_get("/health", health)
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

if __name__ == "__main__":
    web.run_app(app, host="0.0.0.0", port=8095)
