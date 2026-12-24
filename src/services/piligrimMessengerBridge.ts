import { RUSSIAN_EVANGELICAL_CHURCHES, MINISTRY_BY_ID } from '../data/messengerData';
import type {
  BelieverProfile,
  BridgeIncomingEnvelope,
  MessengerMember,
  MinistryId,
  QuorumVoteRequest,
  TrustStatus,
  WorshipRelease,
} from '../types/messenger';

export interface PiligrimMessengerBridge {
  getMyId: () => string;
  getDeviceToken?: () => string;
  sendMessage?: (toId: string, text: string) => void;
  send?: (toId: string, text: string) => void;
  startPolling?: () => void;
  stopPolling?: () => void;
}

declare global {
  interface Window {
    PiligrimMessenger?: PiligrimMessengerBridge;
    onMessage?: (fromId: string, text: string) => void;
  }
}

function resolveRelayBaseUrl(): string {
  const envUrl = import.meta.env.VITE_RELAY_BASE_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isAndroidAssets = host === 'appassets.androidplatform.net';
    const isFileProtocol = window.location.protocol === 'file:';
    if (!isAndroidAssets && !isFileProtocol && window.location.origin.startsWith('http')) {
      return `${window.location.origin}/relay`;
    }
  }
  return 'https://selin777ru.duckdns.org';
}

export const MESSENGER_RELAY_BASE_URL = resolveRelayBaseUrl();
const LOCAL_USER_ID_KEY = 'piligrim_messenger_crypto_id';

export function isNativeMessengerAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PiligrimMessenger !== 'undefined' &&
    (typeof window.PiligrimMessenger.sendMessage === 'function' ||
      typeof window.PiligrimMessenger.send === 'function')
  );
}

let inMemoryWebSession: { uid: string; token: string } | null = null;
let inMemoryDeviceToken: string | null = null;

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random generator unavailable');
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateLocalCryptoId(): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = 'PLN-';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function resolveDeviceAuthToken(): string {
  try {
    const nativeTok = window.PiligrimMessenger?.getDeviceToken?.();
    if (typeof nativeTok === 'string' && /^[0-9a-f]{64}$/i.test(nativeTok.trim())) {
      return nativeTok.trim().toLowerCase();
    }
  } catch {
    // Web fallback below
  }
  if (!inMemoryDeviceToken) {
    inMemoryDeviceToken = randomHex(32);
  }
  return inMemoryDeviceToken;
}

export function resolveMyCryptoId(): string {
  try {
    const nativeId = window.PiligrimMessenger?.getMyId?.();
    if (typeof nativeId === 'string' && nativeId.trim().length > 0 && nativeId.trim() !== 'PLN-ERR0') {
      return nativeId.trim();
    }
  } catch {
    // Fallback below when outside Android WebView
  }

  if (!inMemoryWebSession) {
    inMemoryWebSession = {
      uid: generateLocalCryptoId(),
      token: resolveDeviceAuthToken(),
    };
  }
  return inMemoryWebSession.uid;
}

export function getAuthHeaders(): Record<string, string> {
  try {
    const token = resolveDeviceAuthToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 3500
): Promise<Response | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  const isMixedContentBlocked =
    window.location.protocol === 'https:' &&
    window.location.hostname !== 'appassets.androidplatform.net' &&
    !window.location.hostname.includes('localhost') &&
    url.startsWith('http://');
  if (isMixedContentBlocked) {
    return null;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (!(init?.body instanceof Blob) && !(init?.body instanceof ArrayBuffer) && !(init?.body instanceof Uint8Array)) {
      headers['Content-Type'] = 'application/json';
    }
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        ...headers,
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkRelayHealth(): Promise<{ ok: boolean; mode?: string }> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/health`, undefined, 2500);
  if (!resp || !resp.ok) return { ok: false };
  try {
    const data = (await resp.json()) as { ok?: boolean; mode?: string };
    return { ok: Boolean(data?.ok), mode: typeof data?.mode === 'string' ? data.mode : undefined };
  } catch {
    return { ok: true };
  }
}

export async function uploadRelayMedia(blob: Blob): Promise<string | null> {
  if (!blob || blob.size === 0 || blob.size > 25 * 1024 * 1024) return null;
  const resp = await fetchWithTimeout(
    `${MESSENGER_RELAY_BASE_URL}/media`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        ...getAuthHeaders(),
      },
      body: blob,
    },
    18_000
  );
  if (!resp || !resp.ok) return null;
  try {
    const data = (await resp.json()) as { file_id?: unknown };
    if (typeof data?.file_id === 'string' && /^[0-9a-f]{32}$/i.test(data.file_id)) {
      return data.file_id.toLowerCase();
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveRelayMediaUrl(
  fileId: string,
  fileName?: string,
  mimeType?: string
): string {
  const params = new URLSearchParams();
  if (fileName) params.set('name', fileName);
  if (mimeType) params.set('mime', mimeType);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return `${MESSENGER_RELAY_BASE_URL}/media/${encodeURIComponent(fileId)}${qs}`;
}

export async function dispatchEncryptedMessage(
  fromId: string,
  toId: string,
  payloadText: string
): Promise<'native' | 'relay' | 'local'> {
  // Prefer direct HTTP POST so we know actual relay delivery status; fall back to native bridge if fetch fails
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/send`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      from: fromId,
      to: toId,
      kind: 'msg',
      blob: payloadText,
    }),
  });
  if (resp && resp.ok) {
    return 'relay';
  }

  if (isNativeMessengerAvailable()) {
    try {
      if (typeof window.PiligrimMessenger?.sendMessage === 'function') {
        window.PiligrimMessenger.sendMessage(toId, payloadText);
        return 'native';
      }
      if (typeof window.PiligrimMessenger?.send === 'function') {
        window.PiligrimMessenger.send(toId, payloadText);
        return 'native';
      }
    } catch {
      // ignore native bridge error
    }
  }

  return 'local';
}

const CHAT_CHANNEL_NAME = 'piligrim_general_chat_v1';

export function broadcastLocalChatEnvelope(fromId: string, envelopeJson: string): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHAT_CHANNEL_NAME);
      ch.postMessage({ fromId, blob: envelopeJson });
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel unavailability
  }
}

export function subscribeLocalChatEnvelopes(
  handler: (fromId: string, blob: string) => void
): () => void {
  try {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const ch = new BroadcastChannel(CHAT_CHANNEL_NAME);
    ch.onmessage = (ev) => {
      const data = ev.data as { fromId?: unknown; blob?: unknown } | undefined;
      if (data && typeof data.fromId === 'string' && typeof data.blob === 'string') {
        handler(data.fromId, data.blob);
      }
    };
    return () => ch.close();
  } catch {
    return () => {};
  }
}

export async function sendGeneralChatRelay(
  fromId: string,
  envelopeJson: string
): Promise<'relay' | 'local'> {
  broadcastLocalChatEnvelope(fromId, envelopeJson);

  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/general`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      from: fromId,
      kind: 'general',
      blob: envelopeJson,
    }),
  });
  if (resp && resp.ok) return 'relay';
  return 'local';
}

export interface GeneralRelayItem {
  id: number;
  from: string;
  kind: string;
  blob: string;
  ts: string;
}

export async function pollGeneralChatRelayWithStatus(sinceId: number): Promise<{
  ok: boolean;
  items: GeneralRelayItem[];
}> {
  const resp = await fetchWithTimeout(
    `${MESSENGER_RELAY_BASE_URL}/general?since=${encodeURIComponent(String(sinceId))}`
  );
  if (!resp || !resp.ok) return { ok: false, items: [] };
  try {
    const data = await resp.json();
    if (Array.isArray(data?.items)) {
      return {
        ok: true,
        items: data.items.filter(
          (it: unknown): it is GeneralRelayItem =>
            typeof it === 'object' &&
            it !== null &&
            typeof (it as GeneralRelayItem).id === 'number' &&
            typeof (it as GeneralRelayItem).from === 'string' &&
            typeof (it as GeneralRelayItem).blob === 'string'
        ),
      };
    }
    return { ok: true, items: [] };
  } catch {
    return { ok: false, items: [] };
  }
}

export async function pollGeneralChatRelay(sinceId: number): Promise<GeneralRelayItem[]> {
  const res = await pollGeneralChatRelayWithStatus(sinceId);
  return res.items;
}

export async function pollRelayMessagesWithStatus(myId: string): Promise<{
  ok: boolean;
  items: Array<{ fromId: string; text: string }>;
}> {
  const resp = await fetchWithTimeout(
    `${MESSENGER_RELAY_BASE_URL}/poll?uid=${encodeURIComponent(myId)}`,
    { headers: getAuthHeaders() }
  );
  if (!resp || !resp.ok) return { ok: false, items: [] };
  try {
    const data = await resp.json();
    if (Array.isArray(data?.items)) {
      const parsed = data.items
        .map((item: unknown) => {
          if (typeof item !== 'object' || item === null) return null;
          const rec = item as { from?: unknown; blob?: unknown; text?: unknown };
          const fromId = typeof rec.from === 'string' ? rec.from : '';
          const text =
            typeof rec.blob === 'string'
              ? rec.blob
              : typeof rec.text === 'string'
                ? rec.text
                : '';
          if (!fromId || !text) return null;
          return { fromId, text };
        })
        .filter((x: { fromId: string; text: string } | null): x is { fromId: string; text: string } => x !== null);
      return { ok: true, items: parsed };
    }
    if (Array.isArray(data?.messages)) {
      return {
        ok: true,
        items: data.messages.filter((m: unknown): m is { fromId: string; text: string } => {
          return (
            typeof m === 'object' &&
            m !== null &&
            typeof (m as { fromId?: unknown }).fromId === 'string' &&
            typeof (m as { text?: unknown }).text === 'string'
          );
        }),
      };
    }
    return { ok: true, items: [] };
  } catch {
    return { ok: false, items: [] };
  }
}

export async function pollRelayMessages(
  myId: string
): Promise<Array<{ fromId: string; text: string }>> {
  const res = await pollRelayMessagesWithStatus(myId);
  return res.items;
}

export function normalizeHandle(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
  return cleaned ? `@${cleaned}` : '';
}

export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (digits.length === 11 && digits.startsWith('8')) {
    return `7${digits.slice(1)}`;
  }
  if (digits.length === 10 && digits.startsWith('9')) {
    return `7${digits}`;
  }
  return digits;
}

export function maskPhoneDisplay(raw: string): string {
  const digits = normalizePhoneDigits(raw);
  if (digits.length < 7) return 'Номер скрыт';
  return `+${digits.slice(0, 2)} ••• •• ${digits.slice(-4)}`;
}

// Pure TypeScript SHA-256 matching C++20 nagrani::contact_hasher (used when crypto.subtle is absent over HTTP)
function sha256HexFallback(input: string): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export async function hashPhoneClientSide(rawPhone: string): Promise<string | null> {
  const digits = normalizePhoneDigits(rawPhone);
  if (!digits) return null;
  const salted = `NGR_CONTACT_V1:${digits}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below when WebCrypto subtle is unavailable
  }
  return sha256HexFallback(salted);
}

export function parseVCardEntries(vcardText: string): Array<{ name: string; phone: string }> {
  const entries: Array<{ name: string; phone: string }> = [];
  const blocks = vcardText.split(/BEGIN:VCARD/i);
  for (const block of blocks) {
    if (!block.trim()) continue;
    const fnMatch = block.match(/^FN[^:]*:(.*)$/im);
    const nMatch = block.match(/^N[^:]*:([^;\r\n]*);?([^;\r\n]*)/im);
    const telMatches = [...block.matchAll(/^TEL[^:]*:(.*)$/gim)];
    const rawName =
      fnMatch?.[1]?.trim() ||
      [nMatch?.[2]?.trim(), nMatch?.[1]?.trim()].filter(Boolean).join(' ').trim() ||
      'Контакт';
    for (const tm of telMatches) {
      const tel = tm[1]?.trim();
      if (tel && normalizePhoneDigits(tel)) {
        entries.push({ name: rawName, phone: tel });
        break;
      }
    }
  }
  return entries;
}

const PUBLIC_WEB_APP_URL = (
  import.meta.env.VITE_PUBLIC_WEB_URL?.trim() || 'https://selin777ru.duckdns.org/call/'
);

export function buildGuestCallInviteUrl(meetingId: string, hostName?: string): string {
  if (typeof window === 'undefined') return `?call=${encodeURIComponent(meetingId)}`;
  const host = window.location.hostname;
  const isPrivateOrigin =
    host === 'appassets.androidplatform.net' ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    window.location.protocol === 'file:';
  const baseUrl = isPrivateOrigin ? PUBLIC_WEB_APP_URL : window.location.href;
  const url = new URL(baseUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set('call', meetingId);
  if (hostName && hostName.trim()) {
    url.searchParams.set('host', hostName.trim());
  }
  return url.toString();
}

export async function syncRelayProfile(profile: BelieverProfile): Promise<boolean> {
  const church = RUSSIAN_EVANGELICAL_CHURCHES.find((c) => c.id === profile.churchId);
  const fullName = `${profile.firstName} ${profile.lastName}`.trim() || 'Участник';
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/profile`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      // C++20 nagrani_relay & v4_ext.py compatible schema
      uid: profile.userId,
      handle: profile.handle ?? '',
      phone_hash: profile.phoneHash ?? '',
      name: fullName,
      avatar: profile.avatarDataUrl ?? '',
      city: church?.city ?? 'Россия',
      church_id: profile.churchId,
      custom_church_name: profile.customChurchName ?? '',
      ministry: profile.ministryId,
      inviter_id: profile.invitedById ?? '',
      trust_status: profile.trustStatus,
      // V4 camelCase metadata
      ...profile,
    }),
  });
  return Boolean(resp?.ok);
}

function normalizeMinistryId(raw: unknown): MinistryId {
  if (typeof raw === 'string' && raw in MINISTRY_BY_ID) {
    return raw as MinistryId;
  }
  return 'parishioner';
}

function normalizeTrustStatus(raw: unknown): TrustStatus {
  if (raw === 'PENDING_TRUST') return 'PENDING_TRUST';
  if (raw === 'BLOCKED' || raw === 'BANNED') return 'BLOCKED';
  return 'ACTIVE';
}

function normalizeRelayMember(raw: unknown): MessengerMember | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;

  const userId =
    typeof r.userId === 'string'
      ? r.userId
      : typeof r.uid === 'string'
        ? r.uid
        : '';
  if (!userId) return null;

  const fullName = typeof r.name === 'string' ? r.name.trim() : '';
  const nameParts = fullName ? fullName.split(/\s+/) : [];
  const firstName =
    typeof r.firstName === 'string' && r.firstName.trim()
      ? r.firstName.trim()
      : nameParts[0] || 'Пилигрим';
  const lastName =
    typeof r.lastName === 'string'
      ? r.lastName
      : nameParts.slice(1).join(' ');

  const churchId =
    typeof r.churchId === 'string'
      ? r.churchId
      : typeof r.church_id === 'string'
        ? r.church_id
        : '';
  const matchedChurch = RUSSIAN_EVANGELICAL_CHURCHES.find((c) => c.id === churchId);
  const churchName =
    typeof r.churchName === 'string' && r.churchName.trim()
      ? r.churchName.trim()
      : typeof r.custom_church_name === 'string' && r.custom_church_name.trim()
        ? r.custom_church_name.trim()
        : matchedChurch?.name ?? 'Поместная церковь';

  const handleRaw =
    typeof r.handle === 'string' && r.handle.trim() ? normalizeHandle(r.handle) : undefined;
  const phoneHashRaw =
    typeof r.phoneHash === 'string' && r.phoneHash.trim()
      ? r.phoneHash.trim()
      : typeof r.phone_hash === 'string' && r.phone_hash.trim()
        ? r.phone_hash.trim()
        : undefined;

  return {
    userId,
    handle: handleRaw || undefined,
    phoneHash: phoneHashRaw,
    firstName,
    lastName,
    avatarUrl:
      typeof r.avatarUrl === 'string'
        ? r.avatarUrl
        : typeof r.avatar === 'string' && r.avatar
          ? r.avatar
          : undefined,
    ministryId: normalizeMinistryId(r.ministryId ?? r.ministry),
    churchName,
    city:
      typeof r.city === 'string' && r.city.trim()
        ? r.city.trim()
        : matchedChurch?.city ?? 'Россия',
    online: typeof r.online === 'boolean' ? r.online : true,
    trustStatus: normalizeTrustStatus(r.trustStatus ?? r.trust ?? r.trust_status),
    isBlocked: r.trust === 'BANNED' || r.trustStatus === 'BLOCKED',
  };
}

export async function fetchRelayMembers(): Promise<MessengerMember[] | null> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/members`);
  if (!resp || !resp.ok) return null;
  try {
    const data = await resp.json();
    const list = Array.isArray(data?.members) ? data.members : Array.isArray(data) ? data : null;
    if (!list) return null;
    return list
      .map(normalizeRelayMember)
      .filter((m: MessengerMember | null): m is MessengerMember => m !== null);
  } catch {
    return null;
  }
}

export async function matchContactsRelay(
  hashes: string[],
  localMembers: MessengerMember[] = []
): Promise<MessengerMember[]> {
  const uniqueHashes = Array.from(new Set(hashes.filter(Boolean)));
  if (uniqueHashes.length === 0) return [];

  const matchedById = new Map<string, MessengerMember>();
  const hashSet = new Set(uniqueHashes);
  for (const m of localMembers) {
    if (m.phoneHash && hashSet.has(m.phoneHash)) {
      matchedById.set(m.userId, m);
    }
  }

  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/contacts/match`, {
    method: 'POST',
    body: JSON.stringify({ hashes: uniqueHashes }),
  });
  if (resp && resp.ok) {
    try {
      const data = await resp.json();
      const list = Array.isArray(data?.matches)
        ? data.matches
        : Array.isArray(data?.members)
          ? data.members
          : [];
      for (const raw of list) {
        const normalized = normalizeRelayMember(raw);
        if (normalized) {
          matchedById.set(normalized.userId, normalized);
        }
      }
    } catch {
      // ignore malformed match payload
    }
  }

  return Array.from(matchedById.values());
}

export async function submitRelayRoomVote(
  request: QuorumVoteRequest,
  voterId: string,
  decision: 'approve' | 'reject'
): Promise<boolean> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/room/vote`, {
    method: 'POST',
    body: JSON.stringify({
      // v4_ext.py expected keys + V4 metadata
      req_id: request.id,
      voter_uid: voterId,
      yes: decision === 'approve',
      requestId: request.id,
      roomId: request.roomId,
      applicantId: request.applicantId,
      voterId,
      decision,
    }),
  });
  return Boolean(resp?.ok);
}

export async function submitRelayRelease(release: WorshipRelease): Promise<boolean> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/releases/submit`, {
    method: 'POST',
    body: JSON.stringify(release),
  });
  return Boolean(resp?.ok);
}

export async function moderateRelayRelease(
  releaseId: string,
  moderatorId: string,
  decision: 'approved' | 'rejected'
): Promise<boolean> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/releases/moderate`, {
    method: 'POST',
    body: JSON.stringify({ releaseId, moderatorId, decision }),
  });
  return Boolean(resp?.ok);
}

export async function fetchRelayReleases(): Promise<WorshipRelease[] | null> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/releases`);
  if (!resp || !resp.ok) return null;
  try {
    const data = await resp.json();
    if (Array.isArray(data?.releases)) return data.releases as WorshipRelease[];
    if (Array.isArray(data)) return data as WorshipRelease[];
  } catch {
    return null;
  }
  return null;
}

export function parseIncomingBridgeText(rawText: string): BridgeIncomingEnvelope {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as BridgeIncomingEnvelope;
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch {
      // Plain text message
    }
  }
  return { kind: 'text', text: rawText };
}
