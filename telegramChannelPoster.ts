import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TelegramAdapter } from './telegramAdapter.ts';
import { synthesizeForChat } from './telegramVoiceService.ts';
import { buildLiveMarketDigestHtml } from './telegramMarketDigest.ts';

export interface ScripturePostItem {
  text: string;
  reference: string;
  era?: string;
  commentary?: string;
  imageFile?: string;
}

export type PosterSlotKind = 'scripture' | 'market';

interface PosterState {
  nextIndex: number;
  lastDate: string;
  sentSlots: string[];
}

const DEFAULT_POST_TIMES = '08:00,11:30,15:00,18:30,21:30';
const DEFAULT_MARKET_POST_TIMES = '10:00,19:30';
const DEFAULT_TZ = 'Europe/Moscow';
const CHECK_INTERVAL_MS = 30_000;
const FETCH_TIMEOUT_MS = 20_000;
const MAX_POST_CHARS = 3900;
const MAX_CAPTION_CHARS = 1024;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VERSES_PATH = path.join(__dirname, 'src', 'data', 'synodalVersesText.json');
const IMAGES_DIR = path.resolve(__dirname, 'src', 'assets', 'images');

let cachedVerses: ScripturePostItem[] | null = null;

function isTruthyEnv(raw: string | undefined, fallback = '0'): boolean {
  return ['1', 'true', 'yes', 'on'].includes((raw ?? fallback).trim().toLowerCase());
}

export function resolveVerseImagePath(imageFile?: string): string | null {
  if (!imageFile || typeof imageFile !== 'string') return null;
  const trimmed = imageFile.trim();
  const baseName = path.basename(trimmed);
  if (!baseName || baseName !== trimmed || !/^[a-zA-Z0-9._-]+\.(webp|png|jpe?g)$/i.test(baseName)) {
    return null;
  }
  const resolved = path.resolve(IMAGES_DIR, baseName);
  if (!resolved.startsWith(IMAGES_DIR + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

function getMimeTypeForImage(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return 'image/webp';
}

export function loadScriptureVerses(): ScripturePostItem[] {
  if (cachedVerses) return cachedVerses;
  try {
    const raw = fs.readFileSync(VERSES_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    cachedVerses = parsed.filter(
      (item): item is ScripturePostItem =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as ScripturePostItem).text === 'string' &&
            typeof (item as ScripturePostItem).reference === 'string' &&
            (item as ScripturePostItem).text.trim().length > 0
        )
    );
    return cachedVerses;
  } catch (err) {
    console.warn('[ChannelPoster] could not load verses JSON:', err instanceof Error ? err.message : err);
    return [];
  }
}

export function escapeTelegramHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function parseScheduleTimes(raw: string): string[] {
  const valid = new Set<string>();
  for (const part of raw.split(',')) {
    const clean = part.trim();
    const match = clean.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!match) continue;
    const hh = match[1].padStart(2, '0');
    const mm = match[2];
    valid.add(`${hh}:${mm}`);
  }
  return [...valid].sort();
}

export function formatScripturePostHtml(item: ScripturePostItem): string {
  const verse = escapeTelegramHtml(item.text.trim());
  const ref = escapeTelegramHtml(item.reference.trim());
  const parts: string[] = [`<b>«${verse}»</b>\n— <i>${ref}</i>`];
  if (item.era?.trim()) {
    parts.push(escapeTelegramHtml(item.era.trim()));
  }
  if (item.commentary?.trim()) {
    parts.push(escapeTelegramHtml(item.commentary.trim()));
  }
  const combined = parts.join('\n\n');
  if (combined.length <= MAX_POST_CHARS) return combined;
  return `${combined.slice(0, MAX_POST_CHARS - 1)}…`;
}

export function formatScriptureCaptionParts(item: ScripturePostItem): {
  caption: string;
  followUpHtml: string;
} {
  const fullHtml = formatScripturePostHtml(item);
  if (fullHtml.length <= MAX_CAPTION_CHARS) {
    return { caption: fullHtml, followUpHtml: '' };
  }

  const verse = escapeTelegramHtml(item.text.trim());
  const ref = escapeTelegramHtml(item.reference.trim());
  let caption = `<b>«${verse}»</b>\n— <i>${ref}</i>`;
  if (caption.length > MAX_CAPTION_CHARS) {
    const overhead = `<b>«…»</b>\n— <i>${ref}</i>`.length;
    const allowedVerseLen = Math.max(20, MAX_CAPTION_CHARS - overhead);
    caption = `<b>«${verse.slice(0, allowedVerseLen)}…»</b>\n— <i>${ref}</i>`;
  }

  const detailParts: string[] = [];
  if (item.era?.trim()) {
    detailParts.push(`<i>${escapeTelegramHtml(item.era.trim())}</i>`);
  }
  if (item.commentary?.trim()) {
    detailParts.push(escapeTelegramHtml(item.commentary.trim()));
  }
  const followUpRaw = detailParts.join('\n\n');
  const followUpHtml =
    followUpRaw.length <= MAX_POST_CHARS
      ? followUpRaw
      : `${followUpRaw.slice(0, MAX_POST_CHARS - 1)}…`;

  return { caption, followUpHtml };
}

export function formatScriptureSpeechText(item: ScripturePostItem): string {
  const parts: string[] = [
    `Слово на этот час. ${item.reference}. ${item.text}`,
  ];
  if (item.commentary?.trim()) {
    parts.push(item.commentary.trim());
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 1100);
}

function getLocalDateAndTime(tz: string, date = new Date()): { dateStr: string; timeStr: string } {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: DEFAULT_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  const parts = formatter.formatToParts(date);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const hh = pick('hour') === '24' ? '00' : pick('hour');
  return {
    dateStr: `${pick('year')}-${pick('month')}-${pick('day')}`,
    timeStr: `${hh}:${pick('minute')}`,
  };
}

function readPosterState(stateFile: string): PosterState {
  try {
    if (fs.existsSync(stateFile)) {
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as Partial<PosterState>;
      return {
        nextIndex: typeof parsed.nextIndex === 'number' && parsed.nextIndex >= 0 ? Math.floor(parsed.nextIndex) : 0,
        lastDate: typeof parsed.lastDate === 'string' ? parsed.lastDate : '',
        sentSlots: Array.isArray(parsed.sentSlots) ? parsed.sentSlots.filter((s) => typeof s === 'string') : [],
      };
    }
  } catch {
    // Start fresh if state file is unreadable
  }
  return { nextIndex: 0, lastDate: '', sentSlots: [] };
}

function writePosterState(stateFile: string, state: PosterState): void {
  const dir = path.dirname(stateFile);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${stateFile}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, stateFile);
}

export function makeSlotKey(kind: PosterSlotKind, timeStr: string): string {
  return `${kind}:${timeStr}`;
}

export function shouldSendSlot(
  state: PosterState,
  dateStr: string,
  timeStr: string,
  slots: string[],
  kind: PosterSlotKind = 'scripture'
): boolean {
  if (!slots.includes(timeStr)) return false;
  if (state.lastDate !== dateStr) return true;
  const key = makeSlotKey(kind, timeStr);
  if (state.sentSlots.includes(key)) return false;
  // Backward compatibility with legacy bare HH:MM keys written for scripture posts
  if (kind === 'scripture' && state.sentSlots.includes(timeStr)) return false;
  return true;
}

export function markSlotSent(
  state: PosterState,
  dateStr: string,
  timeStr: string,
  totalVerses: number,
  kind: PosterSlotKind = 'scripture'
): PosterState {
  const key = makeSlotKey(kind, timeStr);
  const sentSlots = state.lastDate === dateStr
    ? [...new Set([...state.sentSlots, key])]
    : [key];
  return {
    nextIndex:
      kind === 'scripture'
        ? totalVerses > 0
          ? (state.nextIndex + 1) % totalVerses
          : 0
        : state.nextIndex,
    lastDate: dateStr,
    sentSlots,
  };
}

async function sendChannelHtmlMessage(token: string, channelId: string, htmlText: string): Promise<boolean> {
  const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: channelId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!resp.ok) {
    console.warn(`[ChannelPoster] sendMessage HTTP ${resp.status}`);
    return false;
  }
  const data = (await resp.json().catch(() => null)) as { ok?: boolean } | null;
  return Boolean(data?.ok);
}

async function sendChannelPhoto(
  token: string,
  channelId: string,
  photoBuffer: Buffer,
  filename: string,
  captionHtml: string
): Promise<boolean> {
  const form = new FormData();
  form.append('chat_id', channelId);
  form.append(
    'photo',
    new Blob([new Uint8Array(photoBuffer)], { type: getMimeTypeForImage(filename) }),
    filename
  );
  if (captionHtml) {
    form.append('caption', captionHtml.slice(0, MAX_CAPTION_CHARS));
    form.append('parse_mode', 'HTML');
  }
  const resp = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!resp.ok) {
    console.warn(`[ChannelPoster] sendPhoto HTTP ${resp.status}`);
    return false;
  }
  const data = (await resp.json().catch(() => null)) as { ok?: boolean } | null;
  return Boolean(data?.ok);
}

async function sendChannelVoice(
  token: string,
  channelId: string,
  oggBuffer: Buffer,
  caption: string
): Promise<boolean> {
  const form = new FormData();
  form.append('chat_id', channelId);
  form.append('voice', new Blob([new Uint8Array(oggBuffer)], { type: 'audio/ogg' }), 'scripture.ogg');
  if (caption) {
    form.append('caption', caption.slice(0, 900));
  }
  const resp = await fetch(`https://api.telegram.org/bot${token}/sendVoice`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!resp.ok) {
    console.warn(`[ChannelPoster] sendVoice HTTP ${resp.status}`);
    return false;
  }
  const data = (await resp.json().catch(() => null)) as { ok?: boolean } | null;
  return Boolean(data?.ok);
}

export async function postNextScriptureToChannel(options?: {
  token?: string;
  channelId?: string;
  stateFile?: string;
  withVoice?: boolean;
  adapter?: TelegramAdapter;
}): Promise<{ ok: boolean; reference?: string; withPhoto?: boolean }> {
  const token = (options?.token ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const channelId = (
    options?.channelId ??
    process.env.TELEGRAM_CHANNEL_ID ??
    process.env.TG_REQUIRED_CHAT_ID ??
    ''
  ).trim();
  const stateFile = (
    options?.stateFile ??
    process.env.TELEGRAM_CHANNEL_STATE_FILE ??
    '/tmp/piligrim-channel-poster.json'
  ).trim();
  const withVoice =
    options?.withVoice ?? isTruthyEnv(process.env.TELEGRAM_CHANNEL_VOICE, '0');

  if (!token || !channelId) return { ok: false };
  const verses = loadScriptureVerses();
  if (verses.length === 0) return { ok: false };

  const state = readPosterState(stateFile);
  const idx = state.nextIndex % verses.length;
  const item = verses[idx];

  let sent = false;
  let withPhoto = false;
  const imagePath = resolveVerseImagePath(item.imageFile);

  if (imagePath) {
    try {
      const photoBuf = fs.readFileSync(imagePath);
      const { caption, followUpHtml } = formatScriptureCaptionParts(item);
      const photoOk = await sendChannelPhoto(token, channelId, photoBuf, path.basename(imagePath), caption);
      if (photoOk) {
        sent = true;
        withPhoto = true;
        if (followUpHtml) {
          await sendChannelHtmlMessage(token, channelId, followUpHtml);
        }
      }
    } catch (err) {
      console.warn('[ChannelPoster] photo send fallback to text:', err instanceof Error ? err.message : err);
    }
  }

  if (!sent) {
    const html = formatScripturePostHtml(item);
    sent = await sendChannelHtmlMessage(token, channelId, html);
  }
  if (!sent) return { ok: false };

  if (withVoice && options?.adapter) {
    try {
      const audioBuf = await synthesizeForChat(channelId, formatScriptureSpeechText(item));
      if (audioBuf && audioBuf.length > 0) {
        const oggBuf = await options.adapter.convertMp3ToOggOpus(audioBuf);
        await sendChannelVoice(token, channelId, oggBuf, item.reference);
      }
    } catch (err) {
      console.warn('[ChannelPoster] optional voice skipped:', err instanceof Error ? err.message : err);
    }
  }

  return { ok: true, reference: item.reference, withPhoto };
}

export async function postLiveMarketDigestToChannel(options?: {
  token?: string;
  channelId?: string;
  tz?: string;
}): Promise<{ ok: boolean }> {
  const token = (options?.token ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const channelId = (
    options?.channelId ??
    process.env.TELEGRAM_CHANNEL_ID ??
    process.env.TG_REQUIRED_CHAT_ID ??
    ''
  ).trim();
  const tz = (options?.tz ?? process.env.TELEGRAM_CHANNEL_TZ ?? DEFAULT_TZ).trim() || DEFAULT_TZ;

  if (!token || !channelId) return { ok: false };
  const html = await buildLiveMarketDigestHtml(tz);
  if (!html) {
    console.warn('[ChannelPoster] market digest skipped: all open sources unavailable');
    return { ok: false };
  }
  const ok = await sendChannelHtmlMessage(token, channelId, html);
  return { ok };
}

export function startChannelAutoPoster(adapter?: TelegramAdapter): () => void {
  const enabled = isTruthyEnv(process.env.TELEGRAM_CHANNEL_AUTOPOST, '0');
  const marketEnabled = enabled && isTruthyEnv(process.env.TELEGRAM_MARKET_AUTOPOST, '1');
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const channelId = (process.env.TELEGRAM_CHANNEL_ID ?? process.env.TG_REQUIRED_CHAT_ID ?? '').trim();
  const tz = (process.env.TELEGRAM_CHANNEL_TZ ?? DEFAULT_TZ).trim() || DEFAULT_TZ;
  const scriptureSlots = parseScheduleTimes(process.env.TELEGRAM_CHANNEL_POST_TIMES ?? DEFAULT_POST_TIMES);
  const marketSlots = marketEnabled
    ? parseScheduleTimes(process.env.TELEGRAM_MARKET_POST_TIMES ?? DEFAULT_MARKET_POST_TIMES)
    : [];
  const stateFile = (
    process.env.TELEGRAM_CHANNEL_STATE_FILE ?? '/tmp/piligrim-channel-poster.json'
  ).trim();
  const verses = loadScriptureVerses();
  const versesCount = verses.length;
  const imagesCount = verses.filter((v) => Boolean(resolveVerseImagePath(v.imageFile))).length;

  const canPostScripture = scriptureSlots.length > 0 && versesCount > 0;
  const canPostMarket = marketSlots.length > 0;

  if (!enabled || !token || !channelId || (!canPostScripture && !canPostMarket)) {
    console.log(
      `[ChannelPoster] inactive enabled=${enabled} token=${Boolean(token)} channel=${Boolean(channelId)} scriptureSlots=${scriptureSlots.length} marketSlots=${marketSlots.length} verses=${versesCount}`
    );
    return () => {};
  }

  console.log(
    `[ChannelPoster] active tz=${tz} scripture=${scriptureSlots.join(',')} (${versesCount} verses, ${imagesCount} photos) market=${marketSlots.join(',') || 'off'} voice=${isTruthyEnv(process.env.TELEGRAM_CHANNEL_VOICE, '0')}`
  );

  let posting = false;
  const tick = async () => {
    if (posting) return;
    const { dateStr, timeStr } = getLocalDateAndTime(tz);
    let state = readPosterState(stateFile);
    const dueScripture =
      canPostScripture && shouldSendSlot(state, dateStr, timeStr, scriptureSlots, 'scripture');
    const dueMarket =
      canPostMarket && shouldSendSlot(state, dateStr, timeStr, marketSlots, 'market');

    if (!dueScripture && !dueMarket) return;

    posting = true;
    try {
      if (dueScripture) {
        const result = await postNextScriptureToChannel({ token, channelId, stateFile, adapter });
        if (result.ok) {
          state = markSlotSent(state, dateStr, timeStr, versesCount, 'scripture');
          writePosterState(stateFile, state);
          console.log(
            `[ChannelPoster] posted scripture slot=${dateStr} ${timeStr} photo=${Boolean(result.withPhoto)} ref="${result.reference}"`
          );
        }
      }

      if (dueMarket) {
        const result = await postLiveMarketDigestToChannel({ token, channelId, tz });
        if (result.ok) {
          state = markSlotSent(state, dateStr, timeStr, versesCount, 'market');
          writePosterState(stateFile, state);
          console.log(`[ChannelPoster] posted market digest slot=${dateStr} ${timeStr}`);
        }
      }
    } catch (err) {
      console.error('[ChannelPoster] tick error:', err instanceof Error ? err.message : err);
    } finally {
      posting = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, CHECK_INTERVAL_MS);
  timer.unref?.();

  // Check shortly after startup in case boot landed inside a scheduled minute
  const bootTimer = setTimeout(() => {
    void tick();
  }, 5_000);
  bootTimer.unref?.();

  return () => {
    clearInterval(timer);
    clearTimeout(bootTimer);
  };
}
