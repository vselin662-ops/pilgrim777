/*
 * ⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
 * ⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⠀⠀⠀
 * ⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
 *            ИИСУС ЖИВ!
 *  Секретов здесь нет. Доброго пути.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const DEFAULT_UPSTREAM = 'https://selin777ru.duckdns.org';
const MAX_BLOB_LEN = 262_144;
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const MAX_QUEUE_PER_UID = 500;
const MAX_QUEUE_USERS = 2000;
const MAX_MEMBERS = 5000;
const MAX_STREAMS = 500;
const MAX_VIEWERS_PER_STREAM = 2000;
const MAX_TOKENS = 10_000;
const MEDIA_TTL_MS = 24 * 3600 * 1000;
const HEX64_RE = /^[0-9a-f]{64}$/;
const HEX32_RE = /^[0-9a-f]{32}$/;
const TOKEN_RE = /^[0-9a-f]{64}$/;

function capMapSize<K, V>(map: Map<K, V>, maxEntries: number) {
  while (map.size > maxEntries) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeAvatarValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return trimmed.slice(0, 64_000);
  }
  const safeUrl = sanitizeHttpUrl(trimmed);
  return safeUrl ? safeUrl.slice(0, 512) : '';
}

const FALLBACK_MEDIA_DIR = path.resolve(os.tmpdir(), 'piligrim-relay-media');
fs.mkdirSync(FALLBACK_MEDIA_DIR, { recursive: true });

interface QueueItem {
  id: number;
  toId: string;
  fromId: string;
  kind: string;
  blob: string;
  ts: string;
}

interface GeneralItem {
  id: number;
  from: string;
  kind: string;
  blob: string;
  ts: string;
}

interface StoredMember {
  uid: string;
  handle: string;
  phone_hash: string;
  name: string;
  avatar: string;
  city: string;
  church_id: string;
  ministry: string;
  trust: string;
  inviter_id: string;
  updatedAt: number;
}

interface StoredStream {
  id: string;
  hostId: string;
  hostName: string;
  churchName: string;
  title: string;
  topic: string;
  mode: string;
  streamUrl: string | null;
  startedAt: number;
  updatedAt: number;
  viewersCount: number;
  status: string;
}

interface StoredStreamChatItem {
  id: string;
  streamId: string;
  senderId: string;
  senderName: string;
  kind: string;
  text: string;
  giftTitle?: string;
  giftAmountRub?: number;
  time: string;
  createdMs: number;
}

// Local Express relay state (used automatically if upstream VPS relay is unreachable from sandbox)
let nextQueueId = 1;
let nextGeneralId = 1;
const directQueue = new Map<string, QueueItem[]>();
const generalMessages: GeneralItem[] = [];
const membersMap = new Map<string, StoredMember>();
const streamsMap = new Map<string, StoredStream>();
const streamViewers = new Map<string, Map<string, number>>();
const streamChats = new Map<string, StoredStreamChatItem[]>();
const deviceTokenHashes = new Map<string, string>();

function extractBearerToken(req: express.Request): string {
  const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    const tok = auth.slice(7).trim().toLowerCase();
    if (TOKEN_RE.test(tok)) return tok;
  }
  return '';
}

function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function verifyOrBindUid(req: express.Request, res: express.Response, uid: string): boolean {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'auth_required' });
    return false;
  }
  const incomingHash = hashDeviceToken(token);
  const existing = deviceTokenHashes.get(uid);
  if (!existing) {
    deviceTokenHashes.set(uid, incomingHash);
    capMapSize(deviceTokenHashes, MAX_TOKENS);
    return true;
  }
  const a = Buffer.from(existing, 'hex');
  const b = Buffer.from(incomingHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(403).json({ ok: false, error: 'forbidden' });
    return false;
  }
  return true;
}

function verifyAnyRegisteredDevice(req: express.Request, res: express.Response): boolean {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'auth_required' });
    return false;
  }
  const incomingHash = hashDeviceToken(token);
  for (const storedHash of deviceTokenHashes.values()) {
    const a = Buffer.from(storedHash, 'hex');
    const b = Buffer.from(incomingHash, 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  res.status(401).json({ ok: false, error: 'auth_required' });
  return false;
}

function nowIso(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function getUpstreamBase(): string | null {
  const raw = (process.env.RELAY_UPSTREAM_URL ?? DEFAULT_UPSTREAM).trim();
  if (!raw || raw.toLowerCase() === 'local' || raw.toLowerCase() === 'off') {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata'
    ) {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

let upstreamStatusCache: { checkedAt: number; ok: boolean } = { checkedAt: 0, ok: false };

async function isUpstreamHealthy(baseUrl: string): Promise<boolean> {
  const now = Date.now();
  if (now - upstreamStatusCache.checkedAt < 15_000) {
    return upstreamStatusCache.ok;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1600);
  try {
    const resp = await fetch(`${baseUrl}/health`, { redirect: 'error', signal: controller.signal });
    const ok = resp.ok;
    upstreamStatusCache = { checkedAt: now, ok };
    return ok;
  } catch {
    upstreamStatusCache = { checkedAt: now, ok: false };
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function safeMimeType(rawMime: unknown): string {
  if (typeof rawMime !== 'string') return 'application/octet-stream';
  const cleaned = rawMime.trim().toLowerCase().split(';')[0];
  if (
    cleaned.startsWith('audio/') ||
    cleaned.startsWith('video/') ||
    cleaned === 'image/jpeg' ||
    cleaned === 'image/png' ||
    cleaned === 'image/webp' ||
    cleaned === 'image/gif' ||
    cleaned === 'application/pdf' ||
    cleaned === 'application/zip'
  ) {
    return cleaned;
  }
  return 'application/octet-stream';
}

function safeFilename(rawName: unknown): string {
  if (typeof rawName !== 'string') return '';
  return rawName
    .replace(/[\r\n"\\/]+/g, '_')
    .trim()
    .slice(0, 120);
}

function resolveSafeMediaPath(fid: string): string | null {
  const clean = path.basename(fid).toLowerCase();
  if (!HEX32_RE.test(clean)) return null;
  const resolved = path.resolve(FALLBACK_MEDIA_DIR, `${clean}.bin`);
  if (!resolved.startsWith(FALLBACK_MEDIA_DIR + path.sep)) return null;
  return resolved;
}

function sweepExpiredLocalMedia() {
  const cutoff = Date.now() - MEDIA_TTL_MS;
  try {
    for (const file of fs.readdirSync(FALLBACK_MEDIA_DIR)) {
      if (!file.endsWith('.bin')) continue;
      const fullPath = path.resolve(FALLBACK_MEDIA_DIR, file);
      if (!fullPath.startsWith(FALLBACK_MEDIA_DIR + path.sep)) continue;
      try {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs < cutoff) fs.unlinkSync(fullPath);
      } catch {
        // ignore individual file errors
      }
    }
  } catch {
    // ignore sweep errors
  }
}

function activeStreamViewerCount(streamId: string, fallback = 1): number {
  const now = Date.now();
  const map = streamViewers.get(streamId);
  if (!map) return fallback;
  for (const [vid, ts] of map.entries()) {
    if (now - ts > 35_000) map.delete(vid);
  }
  return Math.max(fallback, map.size);
}

function buildIceServersConfig(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const turnUrls = (process.env.TURN_URLS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (turnUrls.length > 0) {
    const turnEntry: RTCIceServer = { urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls };
    if (process.env.TURN_USER?.trim()) turnEntry.username = process.env.TURN_USER.trim();
    if (process.env.TURN_PASS?.trim()) turnEntry.credential = process.env.TURN_PASS.trim();
    servers.push(turnEntry);
  }
  return servers;
}

async function tryProxyJson(
  req: express.Request,
  res: express.Response,
  upstreamPathWithQuery: string,
  init?: RequestInit
): Promise<boolean> {
  const baseUrl = getUpstreamBase();
  if (!baseUrl) return false;
  const healthy = await isUpstreamHealthy(baseUrl);
  if (!healthy) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const forwardHeaders: Record<string, string> = {
      'Content-Type': String(req.headers['content-type'] ?? 'application/json'),
    };
    if (typeof req.headers.authorization === 'string' && req.headers.authorization.trim()) {
      forwardHeaders['Authorization'] = req.headers.authorization.trim();
    }
    const resp = await fetch(`${baseUrl}${upstreamPathWithQuery}`, {
      method: req.method,
      headers: forwardHeaders,
      body: init?.body,
      redirect: 'error',
      signal: controller.signal,
    });
    const text = await resp.text();
    const contentType = resp.headers.get('content-type') || 'application/json; charset=utf-8';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(resp.status).setHeader('Content-Type', contentType).send(text);
    return true;
  } catch {
    upstreamStatusCache = { checkedAt: Date.now(), ok: false };
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function createRelayRouter(): express.Router {
  const router = express.Router();

  router.get('/ice', (_req, res) => {
    res.json({ ok: true, iceServers: buildIceServersConfig() });
  });

  router.get('/health', async (_req, res) => {
    const baseUrl = getUpstreamBase();
    const upstreamOk = baseUrl ? await isUpstreamHealthy(baseUrl) : false;
    res.json({
      ok: true,
      service: 'piligrim-messenger-relay',
      mode: upstreamOk ? 'upstream-proxy' : 'builtin-relay',
    });
  });

  router.post('/auth/register', async (req, res) => {
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, '/auth/register', { body: rawBody })) return;
    const d = req.body as Record<string, unknown> | null;
    const uid = String(d?.uid ?? '').trim().slice(0, 64);
    if (!uid) {
      res.status(400).json({ ok: false, error: 'missing_uid' });
      return;
    }
    if (!verifyOrBindUid(req, res, uid)) return;
    res.json({ ok: true, uid });
  });

  router.post('/send', async (req, res) => {
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, '/send', { body: rawBody })) return;

    const d = req.body as Record<string, unknown> | null;
    if (!d || typeof d !== 'object') {
      res.status(400).json({ ok: false, error: 'invalid_json' });
      return;
    }
    const toId = String(d.to ?? '').trim().slice(0, 64);
    const fromId = String(d.from ?? '').trim().slice(0, 64);
    const kind = String(d.kind ?? 'msg').trim().slice(0, 32) || 'msg';
    const blob = String(d.blob ?? '');
    if (!toId || !fromId || !blob) {
      res.status(400).json({ ok: false, error: 'missing_fields' });
      return;
    }
    if (!verifyOrBindUid(req, res, fromId)) return;
    if (blob.length > MAX_BLOB_LEN) {
      res.status(413).json({ ok: false, error: 'payload_too_large' });
      return;
    }
    const list = directQueue.get(toId) ?? [];
    list.push({ id: nextQueueId++, toId, fromId, kind, blob, ts: nowIso() });
    if (list.length > MAX_QUEUE_PER_UID) {
      list.splice(0, list.length - MAX_QUEUE_PER_UID);
    }
    directQueue.set(toId, list);
    capMapSize(directQueue, MAX_QUEUE_USERS);
    res.json({ ok: true });
  });

  router.get('/poll', async (req, res) => {
    const uid = typeof req.query.uid === 'string' ? req.query.uid.trim().slice(0, 64) : '';
    const qs = `?uid=${encodeURIComponent(uid)}`;
    if (await tryProxyJson(req, res, `/poll${qs}`)) return;

    if (!uid) {
      res.status(400).json({ ok: false, error: 'missing_uid' });
      return;
    }
    if (!verifyOrBindUid(req, res, uid)) return;
    const items = directQueue.get(uid) ?? [];
    directQueue.delete(uid);
    res.json({
      items: items.map((r) => ({ from: r.fromId, kind: r.kind, blob: r.blob, ts: r.ts })),
    });
  });

  router.post('/general', async (req, res) => {
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, '/general', { body: rawBody })) return;

    const d = req.body as Record<string, unknown> | null;
    if (!d || typeof d !== 'object') {
      res.status(400).json({ ok: false, error: 'invalid_json' });
      return;
    }
    const fromId = String(d.from ?? '').trim().slice(0, 64);
    const kind = String(d.kind ?? 'general').trim().slice(0, 32) || 'general';
    const blob = String(d.blob ?? '');
    if (!fromId || !blob) {
      res.status(400).json({ ok: false, error: 'missing_fields' });
      return;
    }
    if (!verifyOrBindUid(req, res, fromId)) return;
    if (blob.length > MAX_BLOB_LEN) {
      res.status(413).json({ ok: false, error: 'payload_too_large' });
      return;
    }
    const entry: GeneralItem = {
      id: nextGeneralId++,
      from: fromId,
      kind,
      blob,
      ts: nowIso(),
    };
    generalMessages.push(entry);
    if (generalMessages.length > 500) {
      generalMessages.splice(0, generalMessages.length - 500);
    }
    res.json({ ok: true, id: entry.id });
  });

  router.get('/general', async (req, res) => {
    const sinceRaw = typeof req.query.since === 'string' ? req.query.since.trim() : '0';
    const parsedSince = Number.parseInt(sinceRaw, 10);
    const sinceId = Number.isFinite(parsedSince) && parsedSince > 0 ? parsedSince : 0;
    if (await tryProxyJson(req, res, `/general?since=${sinceId}`)) return;

    const items =
      sinceId <= 0
        ? generalMessages.slice(-100)
        : generalMessages.filter((it) => it.id > sinceId).slice(0, 150);
    res.json({ items });
  });

  router.post('/streams', async (req, res) => {
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, '/streams', { body: rawBody })) return;

    const d = req.body as Record<string, unknown> | null;
    const sid = String(d?.id ?? '').trim().slice(0, 64);
    const hostId = String(d?.hostId ?? '').trim().slice(0, 64);
    if (!sid || !hostId) {
      res.status(400).json({ ok: false, error: 'missing_fields' });
      return;
    }
    if (!verifyOrBindUid(req, res, hostId)) return;
    const prev = streamsMap.get(sid);
    if (prev && prev.hostId && prev.hostId !== hostId) {
      res.status(403).json({ ok: false, error: 'forbidden' });
      return;
    }
    const nowMs = Date.now();
    const status = String(d?.status ?? 'live');
    if (status !== 'live') {
      if (prev) {
        prev.status = 'ended';
        prev.updatedAt = nowMs;
      }
      streamViewers.delete(sid);
      res.json({ ok: true, status: 'ended' });
      return;
    }
    streamsMap.set(sid, {
      id: sid,
      hostId,
      hostName: String(d?.hostName ?? 'Пилигрим').slice(0, 80),
      churchName: String(d?.churchName ?? '').slice(0, 120),
      title: String(d?.title ?? 'Прямой эфир').slice(0, 160),
      topic: String(d?.topic ?? '').slice(0, 200),
      mode: String(d?.mode ?? 'webrtc').slice(0, 24),
      streamUrl: sanitizeHttpUrl(d?.streamUrl),
      startedAt: Number(d?.startedAt ?? nowMs) || nowMs,
      updatedAt: nowMs,
      viewersCount: Math.max(1, Number(d?.viewersCount ?? 1) || 1),
      status: 'live',
    });
    capMapSize(streamsMap, MAX_STREAMS);
    res.json({ ok: true });
  });

  router.get('/streams', async (req, res) => {
    if (await tryProxyJson(req, res, '/streams')) return;
    const cutoffMs = Date.now() - 60_000;
    const streams = Array.from(streamsMap.values())
      .filter((s) => s.status === 'live' && s.updatedAt > cutoffMs)
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 40)
      .map((s) => ({
        ...s,
        viewersCount: activeStreamViewerCount(s.id, s.viewersCount),
      }));
    res.json({ streams });
  });

  router.post('/streams/:sid/viewer', async (req, res) => {
    const sid = String(req.params.sid ?? '').trim().slice(0, 64);
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, `/streams/${encodeURIComponent(sid)}/viewer`, { body: rawBody })) {
      return;
    }

    const d = req.body as Record<string, unknown> | null;
    const vid = String(d?.viewerId ?? '').trim().slice(0, 64);
    const action = String(d?.action ?? 'heartbeat');
    const viewers = streamViewers.get(sid) ?? new Map<string, number>();
    streamViewers.set(sid, viewers);
    capMapSize(streamViewers, MAX_STREAMS);
    if (vid) {
      if (action === 'leave') viewers.delete(vid);
      else {
        viewers.set(vid, Date.now());
        capMapSize(viewers, MAX_VIEWERS_PER_STREAM);
      }
    }
    const cnt = activeStreamViewerCount(sid, 1);
    const st = streamsMap.get(sid);
    if (st) st.viewersCount = cnt;
    res.json({ ok: true, viewersCount: cnt });
  });

  router.post('/streams/:sid/chat', async (req, res) => {
    const sid = String(req.params.sid ?? '').trim().slice(0, 64);
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, `/streams/${encodeURIComponent(sid)}/chat`, { body: rawBody })) {
      return;
    }
    const d = req.body as Record<string, unknown> | null;
    if (!d) {
      res.status(400).json({ ok: false, error: 'invalid_json' });
      return;
    }
    const senderId = String(d.senderId ?? '').trim().slice(0, 64);
    if (!senderId) {
      res.status(400).json({ ok: false, error: 'missing_sender' });
      return;
    }
    if (!verifyOrBindUid(req, res, senderId)) return;
    const mid = String(d.id ?? crypto.randomUUID()).slice(0, 64);
    const list = streamChats.get(sid) ?? [];
    if (!list.some((x) => x.id === mid)) {
      list.push({
        id: mid,
        streamId: sid,
        senderId,
        senderName: String(d.senderName ?? 'Пилигрим').slice(0, 80),
        kind: String(d.kind ?? 'text').slice(0, 24),
        text: String(d.text ?? '').slice(0, 2000),
        giftTitle: typeof d.giftTitle === 'string' && d.giftTitle ? d.giftTitle : undefined,
        giftAmountRub: Number(d.giftAmountRub ?? 0) || undefined,
        time: String(d.time ?? ''),
        createdMs: Date.now(),
      });
      if (list.length > 200) list.splice(0, list.length - 200);
      streamChats.set(sid, list);
      capMapSize(streamChats, MAX_STREAMS);
    }
    res.json({ ok: true });
  });

  router.get('/streams/:sid/chat', async (req, res) => {
    const sid = String(req.params.sid ?? '').trim().slice(0, 64);
    const sinceRaw = typeof req.query.since === 'string' ? req.query.since.trim() : '0';
    const sinceMs = Math.max(0, Number.parseInt(sinceRaw, 10) || 0);
    if (await tryProxyJson(req, res, `/streams/${encodeURIComponent(sid)}/chat?since=${sinceMs}`)) {
      return;
    }
    const list = (streamChats.get(sid) ?? [])
      .filter((it) => it.createdMs > sinceMs)
      .slice(-120);
    res.json({ items: list });
  });

  router.post('/profile', async (req, res) => {
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, '/profile', { body: rawBody })) return;

    const d = req.body as Record<string, unknown> | null;
    const uid = String(d?.uid ?? '').trim().slice(0, 64);
    if (!uid) {
      res.status(400).json({ ok: false });
      return;
    }
    if (!verifyOrBindUid(req, res, uid)) return;
    const rawHandle = String(d?.handle ?? '').trim().replace(/^@+/, '').toLowerCase().slice(0, 32);
    const rawHash = String(d?.phone_hash ?? d?.phoneHash ?? '').trim().toLowerCase();
    const phoneHash = HEX64_RE.test(rawHash) ? rawHash : '';

    membersMap.set(uid, {
      uid,
      handle: rawHandle,
      phone_hash: phoneHash,
      name: String(d?.name ?? 'Участник').slice(0, 80),
      avatar: sanitizeAvatarValue(d?.avatar),
      city: String(d?.city ?? '').slice(0, 80),
      church_id: String(d?.church_id ?? '').slice(0, 80),
      ministry: String(d?.ministry ?? 'parishioner').slice(0, 40),
      trust: 'ACTIVE',
      inviter_id: String(d?.inviter_id ?? '').slice(0, 64),
      updatedAt: Date.now(),
    });
    capMapSize(membersMap, MAX_MEMBERS);
    res.json({ ok: true, trust_status: 'ACTIVE' });
  });

  router.get('/members', async (req, res) => {
    if (await tryProxyJson(req, res, '/members')) return;
    const members = Array.from(membersMap.values())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 200)
      .map(({ phone_hash: _ph, inviter_id: _inv, ...pub }) => pub);
    res.json({ members });
  });

  router.post('/contacts/match', async (req, res) => {
    const rawBody = JSON.stringify(req.body ?? {});
    if (await tryProxyJson(req, res, '/contacts/match', { body: rawBody })) return;

    const d = req.body as Record<string, unknown> | null;
    const rawHashes = Array.isArray(d?.hashes) ? d.hashes : [];
    const clean = new Set(
      rawHashes
        .map((h) => String(h ?? '').trim().toLowerCase())
        .filter((h) => HEX64_RE.test(h))
        .slice(0, 200)
    );
    const matches =
      clean.size === 0
        ? []
        : Array.from(membersMap.values()).filter((m) => m.phone_hash && clean.has(m.phone_hash));
    res.json({ matches });
  });

  router.post(
    '/media',
    express.raw({ type: '*/*', limit: MAX_MEDIA_BYTES }),
    async (req, res) => {
      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
      if (bodyBuf.length === 0) {
        res.status(400).json({ ok: false, error: 'empty_media' });
        return;
      }
      if (bodyBuf.length > MAX_MEDIA_BYTES) {
        res.status(413).json({ ok: false, error: 'media_too_large' });
        return;
      }

      const baseUrl = getUpstreamBase();
      if (baseUrl && (await isUpstreamHealthy(baseUrl))) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const mediaHeaders: Record<string, string> = { 'Content-Type': 'application/octet-stream' };
          if (typeof req.headers.authorization === 'string' && req.headers.authorization.trim()) {
            mediaHeaders['Authorization'] = req.headers.authorization.trim();
          }
          const resp = await fetch(`${baseUrl}/media`, {
            method: 'POST',
            headers: mediaHeaders,
            body: new Uint8Array(bodyBuf),
            redirect: 'error',
            signal: controller.signal,
          });
          const text = await resp.text();
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res
            .status(resp.status)
            .setHeader('Content-Type', safeMimeType(resp.headers.get('content-type')) === 'application/octet-stream' ? 'application/json; charset=utf-8' : resp.headers.get('content-type') || 'application/json')
            .send(text);
          return;
        } catch {
          upstreamStatusCache = { checkedAt: Date.now(), ok: false };
        } finally {
          clearTimeout(timer);
        }
      }

      if (!verifyAnyRegisteredDevice(req, res)) return;
      sweepExpiredLocalMedia();
      const fid = crypto.randomBytes(16).toString('hex');
      const targetPath = resolveSafeMediaPath(fid);
      if (!targetPath) {
        res.status(500).json({ ok: false });
        return;
      }
      fs.writeFileSync(targetPath, bodyBuf);
      res.json({ file_id: fid, size: bodyBuf.length });
    }
  );

  router.get('/media/:fid', async (req, res) => {
    const rawFid = String(req.params.fid ?? '').toLowerCase();
    if (!HEX32_RE.test(rawFid)) {
      res.status(400).end();
      return;
    }

    const mime = safeMimeType(req.query.mime);
    const fname = safeFilename(req.query.name);

    const baseUrl = getUpstreamBase();
    if (baseUrl && (await isUpstreamHealthy(baseUrl))) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const querySuffix = new URLSearchParams();
        if (typeof req.query.mime === 'string') querySuffix.set('mime', mime);
        if (fname) querySuffix.set('name', fname);
        const qs = querySuffix.toString() ? `?${querySuffix.toString()}` : '';
        const resp = await fetch(`${baseUrl}/media/${rawFid}${qs}`, {
          redirect: 'error',
          signal: controller.signal,
        });
        if (resp.ok) {
          const arrBuf = await resp.arrayBuffer();
          const finalMime = req.query.mime ? mime : safeMimeType(resp.headers.get('content-type'));
          const disp = finalMime === 'application/octet-stream' ? 'attachment' : 'inline';
          res.status(200);
          res.setHeader('Content-Type', finalMime);
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          if (fname) {
            res.setHeader(
              'Content-Disposition',
              `${disp}; filename*=UTF-8''${encodeURIComponent(fname)}`
            );
          } else if (disp === 'attachment') {
            res.setHeader('Content-Disposition', `attachment; filename="${rawFid}.bin"`);
          }
          res.send(Buffer.from(arrBuf));
          return;
        }
        if (resp.status === 404) {
          // Check local fallback below just in case uploaded during temporary upstream blip
        }
      } catch {
        upstreamStatusCache = { checkedAt: Date.now(), ok: false };
      } finally {
        clearTimeout(timer);
      }
    }

    const targetPath = resolveSafeMediaPath(rawFid);
    if (!targetPath || !fs.existsSync(targetPath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (fname) {
      const disp = mime === 'application/octet-stream' ? 'attachment' : 'inline';
      res.setHeader('Content-Disposition', `${disp}; filename*=UTF-8''${encodeURIComponent(fname)}`);
    } else if (mime === 'application/octet-stream') {
      res.setHeader('Content-Disposition', `attachment; filename="${rawFid}.bin"`);
    }
    res.sendFile(targetPath);
  });

  return router;
}
