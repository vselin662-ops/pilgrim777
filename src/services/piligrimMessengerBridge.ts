import type {
  BelieverProfile,
  BridgeIncomingEnvelope,
  MessengerMember,
  QuorumVoteRequest,
} from '../types/messenger';

export interface PiligrimMessengerBridge {
  getMyId: () => string;
  sendMessage: (toId: string, text: string) => void;
}

declare global {
  interface Window {
    PiligrimMessenger?: PiligrimMessengerBridge;
    onMessage?: (fromId: string, text: string) => void;
  }
}

export const MESSENGER_RELAY_BASE_URL = 'http://37.18.102.64:8095';
const LOCAL_USER_ID_KEY = 'piligrim_messenger_crypto_id';

export function isNativeMessengerAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PiligrimMessenger !== 'undefined' &&
    typeof window.PiligrimMessenger.sendMessage === 'function'
  );
}

function generateLocalCryptoId(): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let out = 'PLN-';
  for (let i = 0; i < 8; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function resolveMyCryptoId(): string {
  try {
    const nativeId = window.PiligrimMessenger?.getMyId?.();
    if (typeof nativeId === 'string' && nativeId.trim().length > 0) {
      return nativeId.trim();
    }
  } catch {
    // Fallback below when outside Android WebView
  }

  try {
    const saved = window.localStorage.getItem(LOCAL_USER_ID_KEY);
    if (saved && saved.trim().length > 0) return saved.trim();
    const created = generateLocalCryptoId();
    window.localStorage.setItem(LOCAL_USER_ID_KEY, created);
    return created;
  } catch {
    return 'PLN-7F3A92C1';
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 3200): Promise<Response | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  // Avoid mixed-content errors when running inside strict HTTPS preview unless running on http or appassets
  const isStrictHttpsPreview =
    window.location.protocol === 'https:' &&
    window.location.hostname !== 'appassets.androidplatform.net' &&
    !window.location.hostname.includes('localhost');
  if (isStrictHttpsPreview && url.startsWith('http://')) {
    return null;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function dispatchEncryptedMessage(
  fromId: string,
  toId: string,
  payloadText: string
): Promise<'native' | 'relay' | 'local'> {
  if (isNativeMessengerAvailable()) {
    try {
      window.PiligrimMessenger!.sendMessage(toId, payloadText);
      return 'native';
    } catch {
      // Fallback to REST if native call throws
    }
  }

  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/send`, {
    method: 'POST',
    body: JSON.stringify({ fromId, toId, text: payloadText }),
  });
  if (resp && resp.ok) {
    return 'relay';
  }
  return 'local';
}

export async function pollRelayMessages(myId: string): Promise<Array<{ fromId: string; text: string }>> {
  if (isNativeMessengerAvailable()) return [];
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/poll?id=${encodeURIComponent(myId)}`);
  if (!resp || !resp.ok) return [];
  try {
    const data = await resp.json();
    if (Array.isArray(data?.messages)) {
      return data.messages
        .filter((m: unknown): m is { fromId: string; text: string } => {
          return (
            typeof m === 'object' &&
            m !== null &&
            typeof (m as { fromId?: unknown }).fromId === 'string' &&
            typeof (m as { text?: unknown }).text === 'string'
          );
        });
    }
  } catch {
    return [];
  }
  return [];
}

export async function syncRelayProfile(profile: BelieverProfile): Promise<boolean> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/profile`, {
    method: 'POST',
    body: JSON.stringify(profile),
  });
  return Boolean(resp?.ok);
}

export async function fetchRelayMembers(): Promise<MessengerMember[] | null> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/members`);
  if (!resp || !resp.ok) return null;
  try {
    const data = await resp.json();
    if (Array.isArray(data?.members)) return data.members as MessengerMember[];
    if (Array.isArray(data)) return data as MessengerMember[];
  } catch {
    return null;
  }
  return null;
}

export async function submitRelayRoomVote(
  request: QuorumVoteRequest,
  voterId: string,
  decision: 'approve' | 'reject'
): Promise<boolean> {
  const resp = await fetchWithTimeout(`${MESSENGER_RELAY_BASE_URL}/room/vote`, {
    method: 'POST',
    body: JSON.stringify({
      requestId: request.id,
      roomId: request.roomId,
      applicantId: request.applicantId,
      voterId,
      decision,
    }),
  });
  return Boolean(resp?.ok);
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
