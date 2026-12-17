import { MESSENGER_RELAY_BASE_URL } from './piligrimMessengerBridge';
import type { AppLanguage, SupportMessage } from '../types/piligrim';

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
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

  if (!res.ok || !payload?.ok || !payload.reply) {
    throw new Error(
      payload?.error ||
        (params.lang === 'en'
          ? 'Support service is temporarily unavailable. Please contact @Selin777ru or vselin662@gmail.com.'
          : 'Сервис ИИ-поддержки временно недоступен. Напишите напрямую в Telegram @Selin777ru или на vselin662@gmail.com.')
    );
  }

  return payload.reply;
}
