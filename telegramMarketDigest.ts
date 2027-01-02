const FETCH_TIMEOUT_MS = 7000;

interface CoinGeckoRow {
  usd?: number;
  rub?: number;
  usd_24h_change?: number;
}

interface CbrCurrency {
  Value?: number;
  Previous?: number;
}

interface MarketSnapshot {
  crypto: Array<{ symbol: string; name: string; usd: number; rub?: number; change24h?: number }>;
  fearGreed?: { value: number; labelRu: string };
  fx: Array<{ code: string; value: number; diff: number }>;
  headlines: Array<{ title: string; link: string }>;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function translateFearGreed(rawLabel: string): string {
  const low = rawLabel.toLowerCase();
  if (low.includes('extreme fear')) return 'крайний страх';
  if (low.includes('fear')) return 'страх';
  if (low.includes('extreme greed')) return 'крайняя жадность';
  if (low.includes('greed')) return 'жадность';
  return 'нейтрально';
}

function formatNum(value: number, decimals = 0): string {
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatPct(pct?: number): string {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return '';
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function isSafeHttpsLink(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function fetchCryptoPrices(): Promise<MarketSnapshot['crypto']> {
  const url =
    'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,the-open-network&vs_currencies=usd,rub&include_24hr_change=true';
  try {
    const resp = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PiligrimChannelDigest/1.0' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!resp.ok) return [];
    const data = (await resp.json().catch(() => null)) as Record<string, CoinGeckoRow> | null;
    if (!data || typeof data !== 'object') return [];

    const defs: Array<{ id: string; symbol: string; name: string }> = [
      { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
      { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
      { id: 'solana', symbol: 'SOL', name: 'Solana' },
      { id: 'the-open-network', symbol: 'TON', name: 'Toncoin' },
    ];
    const rows: MarketSnapshot['crypto'] = [];
    for (const d of defs) {
      const item = data[d.id];
      if (!item || typeof item.usd !== 'number' || !Number.isFinite(item.usd)) continue;
      rows.push({
        symbol: d.symbol,
        name: d.name,
        usd: item.usd,
        rub: typeof item.rub === 'number' && Number.isFinite(item.rub) ? item.rub : undefined,
        change24h:
          typeof item.usd_24h_change === 'number' && Number.isFinite(item.usd_24h_change)
            ? item.usd_24h_change
            : undefined,
      });
    }
    return rows;
  } catch {
    return [];
  }
}

async function fetchFearGreed(): Promise<MarketSnapshot['fearGreed'] | undefined> {
  try {
    const resp = await fetch('https://api.alternative.me/fng/?limit=1', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!resp.ok) return undefined;
    const json = (await resp.json().catch(() => null)) as {
      data?: Array<{ value?: string; value_classification?: string }>;
    } | null;
    const first = json?.data?.[0];
    const num = Number(first?.value);
    if (!Number.isFinite(num)) return undefined;
    return {
      value: num,
      labelRu: translateFearGreed(String(first?.value_classification ?? '')),
    };
  } catch {
    return undefined;
  }
}

async function fetchCbrFx(): Promise<MarketSnapshot['fx']> {
  try {
    const resp = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!resp.ok) return [];
    const json = (await resp.json().catch(() => null)) as {
      Valute?: Record<string, CbrCurrency>;
    } | null;
    const valute = json?.Valute;
    if (!valute || typeof valute !== 'object') return [];
    const out: MarketSnapshot['fx'] = [];
    for (const code of ['USD', 'EUR', 'CNY']) {
      const entry = valute[code];
      if (!entry || typeof entry.Value !== 'number') continue;
      const prev = typeof entry.Previous === 'number' ? entry.Previous : entry.Value;
      out.push({ code, value: entry.Value, diff: entry.Value - prev });
    }
    return out;
  } catch {
    return [];
  }
}

export function parseRssHeadlines(xml: string, limit = 3): MarketSnapshot['headlines'] {
  const out: MarketSnapshot['headlines'] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  for (const block of itemMatches) {
    if (out.length >= limit) break;
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const title = titleMatch ? decodeXmlEntities(titleMatch[1]).slice(0, 140) : '';
    const link = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
    if (title && isSafeHttpsLink(link)) {
      out.push({ title, link });
    }
  }
  return out;
}

async function fetchCryptoNews(): Promise<MarketSnapshot['headlines']> {
  try {
    const resp = await fetch('https://www.coindesk.com/arc/outboundfeeds/rss/', {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!resp.ok) return [];
    const xml = await resp.text();
    return parseRssHeadlines(xml, 3);
  } catch {
    return [];
  }
}

export function formatMarketDigestHtml(snapshot: MarketSnapshot, dateLabel: string): string | null {
  if (
    snapshot.crypto.length === 0 &&
    snapshot.fx.length === 0 &&
    snapshot.headlines.length === 0 &&
    !snapshot.fearGreed
  ) {
    return null;
  }

  const sections: string[] = [`<b>Сводка рынков и криптовалют</b> · <i>${escapeHtml(dateLabel)}</i>`];

  if (snapshot.crypto.length > 0) {
    const lines = snapshot.crypto.map((c) => {
      const usdDec = c.usd >= 100 ? 0 : 2;
      const pct = formatPct(c.change24h);
      const rubPart = typeof c.rub === 'number' ? ` (${formatNum(c.rub, 0)} ₽)` : '';
      return `• <b>${escapeHtml(c.symbol)}</b>: $${formatNum(c.usd, usdDec)}${rubPart}${pct ? ` · ${pct}` : ''}`;
    });
    sections.push(lines.join('\n'));
  }

  if (snapshot.fearGreed) {
    sections.push(
      `Настроение крипторынка: <b>${snapshot.fearGreed.value}/100</b> (${escapeHtml(snapshot.fearGreed.labelRu)})`
    );
  }

  if (snapshot.fx.length > 0) {
    const fxLine = snapshot.fx
      .map((f) => {
        const diffSign = f.diff >= 0 ? '+' : '';
        return `${escapeHtml(f.code)}: <b>${formatNum(f.value, 2)} ₽</b> (${diffSign}${f.diff.toFixed(2)})`;
      })
      .join(' · ');
    sections.push(`Курсы ЦБ РФ:\n${fxLine}`);
  }

  if (snapshot.headlines.length > 0) {
    const newsLines = snapshot.headlines.map(
      (n) => `— <a href="${escapeHtml(n.link).replace(/"/g, '&quot;')}">${escapeHtml(n.title)}</a>`
    );
    sections.push(`Главные новости:\n${newsLines.join('\n')}`);
  }

  sections.push('<i>Сводка из открытых источников. Не является индивидуальной инвестиционной рекомендацией.</i>');
  return sections.join('\n\n');
}

export async function buildLiveMarketDigestHtml(tz = 'Europe/Moscow'): Promise<string | null> {
  const [crypto, fearGreed, fx, headlines] = await Promise.all([
    fetchCryptoPrices(),
    fetchFearGreed(),
    fetchCbrFx(),
    fetchCryptoNews(),
  ]);

  let dateLabel: string;
  try {
    dateLabel = new Intl.DateTimeFormat('ru-RU', {
      timeZone: tz,
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    dateLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
  }

  return formatMarketDigestHtml({ crypto, fearGreed, fx, headlines }, dateLabel);
}
