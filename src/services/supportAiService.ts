import { matchLocalSupportAnswer } from '../data/appSupportKnowledge';
import { MESSENGER_RELAY_BASE_URL } from './piligrimMessengerBridge';
import type { AppLanguage, SupportMessage } from '../types/piligrim';

const REQUEST_TIMEOUT_MS = 8500;

function resolveSupportEndpoint(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'appassets.androidplatform.net') {
      return `${MESSENGER_RELAY_BASE_URL}/support/chat`;
    }
  }
  return '/api/support/chat';
}

export async function askSupportAi(params: {
  message: string;
  history: SupportMessage[];
  sessionId: string;
  lang: AppLanguage;
}): Promise<string> {
  const endpoint = resolveSupportEndpoint();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        message: params.message,
        history: params.history.slice(-12).map((m) => ({
          sender: m.sender,
          text: m.text,
        })),
        sessionId: params.sessionId,
        lang: params.lang,
      }),
    });

    let payload: { ok?: boolean; reply?: string; error?: string } | null = null;
    try {
      payload = (await res.json()) as { ok?: boolean; reply?: string; error?: string };
    } catch {
      payload = null;
    }

    if (res.ok && payload?.ok && payload.reply) {
      return payload.reply;
    }
  } catch {
    // Network error, timeout, or unreachable relay — fall back immediately to curated guide
  } finally {
    window.clearTimeout(timer);
  }

  return matchLocalSupportAnswer(params.message, params.lang);
}
