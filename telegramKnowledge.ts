import type { PoolDomain } from './telegramModelPool.ts';

const RAG_TIMEOUT_MS = 3500;
const MAX_SNIPPETS = 3;
const MAX_TOTAL_CHARS = 1600;

interface WikiSearchItem {
  title?: string;
  snippet?: string;
}

interface WikiSearchResponse {
  query?: {
    search?: WikiSearchItem[];
  };
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchOpenKnowledgeContext(
  query: string,
  domain: PoolDomain
): Promise<string> {
  const ragEnabled = !['0', 'false', 'no', 'off'].includes(
    (process.env.TELEGRAM_OPEN_RAG?.trim() ?? '1').toLowerCase()
  );
  if (!ragEnabled) return '';
  if (domain !== 'history' && domain !== 'law' && domain !== 'bible_theology') {
    return '';
  }

  const cleaned = query.trim().slice(0, 180);
  if (cleaned.length < 4) return '';

  const apiUrl = new URL('https://ru.wikipedia.org/w/api.php');
  apiUrl.searchParams.set('action', 'query');
  apiUrl.searchParams.set('list', 'search');
  apiUrl.searchParams.set('srsearch', cleaned);
  apiUrl.searchParams.set('srlimit', String(MAX_SNIPPETS));
  apiUrl.searchParams.set('utf8', '1');
  apiUrl.searchParams.set('format', 'json');

  try {
    const resp = await fetch(apiUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'PiligrimVoiceAssistant/1.0 (open-knowledge-lookup)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(RAG_TIMEOUT_MS),
    });
    if (!resp.ok) return '';

    const json = (await resp.json().catch(() => null)) as WikiSearchResponse | null;
    const items = json?.query?.search;
    if (!Array.isArray(items) || items.length === 0) return '';

    const lines: string[] = [];
    let totalLen = 0;
    for (const item of items.slice(0, MAX_SNIPPETS)) {
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const snippet = typeof item.snippet === 'string' ? stripHtmlTags(item.snippet) : '';
      if (!title || !snippet) continue;
      const entry = `- ${title}: ${snippet}`;
      if (totalLen + entry.length > MAX_TOTAL_CHARS) break;
      lines.push(entry);
      totalLen += entry.length;
    }

    if (lines.length === 0) return '';
    return [
      'Справочные выдержки из открытых источников (Википедия, используйте для проверки дат и фактов; не копируйте дословно, изложите ясно и полно):',
      ...lines,
    ].join('\n');
  } catch {
    return '';
  }
}
