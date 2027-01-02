import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import type express from 'express';
import type { BotOrchestrator, TelegramMessageContext } from './telegramOrchestrator.ts';
import { synthesizeForChat, transcribeAudioBuffer } from './telegramVoiceService.ts';

const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const MAX_MEDIA_DURATION_SEC = 300;
const MAX_MESSAGE_LEN = 4000;
const FFMPEG_TIMEOUT_MS = 30_000;
const FETCH_TIMEOUT_MS = 20_000;

const PERSISTENT_PAY_KEYBOARD = {
  keyboard: [[{ text: 'Оплата VPN' }]],
  resize_keyboard: true,
  is_persistent: true,
};

interface TelegramUser {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramMedia {
  file_id?: string;
  file_size?: number;
  duration?: number;
  mime_type?: string;
}

interface TelegramMessage {
  chat?: { id?: number | string };
  from?: TelegramUser;
  text?: string;
  voice?: TelegramMedia;
  video_note?: TelegramMedia;
  photo?: Array<{ file_id?: string; file_size?: number }>;
}

interface TelegramUpdate {
  message?: TelegramMessage;
}

function timingSafeSecretEquals(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function cleanTextForTelegram(raw: string): string {
  // Preserve fenced code blocks intact when delivering code snippets to Telegram
  const segments = raw.replace(/\r\n/g, '\n').split(/(```[a-zA-Z0-9_-]*\n[\s\S]*?```)/g);
  const cleaned = segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      let part = seg;
      part = part.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
      part = part.replace(/`([^`]*)`/g, '$1');
      part = part.replace(/(\*\*|__|~~)/g, '');
      part = part.replace(/(^|\s)[*_](?=\S)([^*\n_]+)(?<=\S)[*_](?=\s|[.,!?;:]|$)/g, '$1$2');
      part = part.replace(/^[ \t]*#{1,6}[ \t]+/gm, '');
      part = part.replace(/^[ \t]*[-*•+][ \t]+/gm, '');
      return part;
    })
    .join('');

  let out = cleaned.replace(/\n{3,}/g, '\n\n').trim();
  if (out.length > MAX_MESSAGE_LEN) {
    out = `${out.slice(0, MAX_MESSAGE_LEN - 1)}…`;
  }
  return out;
}

export function cleanTextForSpeech(raw: string): string {
  let out = cleanTextForTelegram(raw);
  // Strip bracketed annotations and parenthetical remarks for smoother speech
  out = out.replace(/\[[^\]]*\]/g, ' ');
  out = out.replace(/\([^)]*\)/g, ' ');
  out = out.replace(/[<>{}]/g, ' ');
  out = out.replace(/[ \t]{2,}/g, ' ').replace(/\n+/g, '. ').trim();
  return out.slice(0, 1200);
}

function guessAudioMimeType(filePath: string, fallback = 'audio/ogg'): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.oga') || lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  return fallback;
}

function isSafeTelegramFilePath(filePath: string): boolean {
  if (!filePath || filePath.length > 512) return false;
  if (filePath.startsWith('/') || filePath.includes('..') || filePath.includes('\\')) return false;
  return /^[A-Za-z0-9_./-]+$/.test(filePath);
}

export class TelegramAdapter {
  public readonly token: string;
  public readonly webhookSecret: string;
  public readonly orchestrator: BotOrchestrator;
  public readonly baseUrl: string;
  private readonly publicUrl: string;
  private readonly alwaysVoice: boolean;

  constructor(orchestrator: BotOrchestrator) {
    this.token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    this.webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? '';
    this.publicUrl = (process.env.PUBLIC_URL?.trim() ?? '').replace(/\/+$/, '');
    this.alwaysVoice = !['0', 'false', 'no', 'off'].includes(
      (process.env.TELEGRAM_ALWAYS_VOICE?.trim() ?? '1').toLowerCase()
    );
    this.orchestrator = orchestrator;
    this.baseUrl = `https://api.telegram.org/bot${this.token}`;

    console.log(
      `[TelegramAdapter] init token=${Boolean(this.token)} secret=${Boolean(this.webhookSecret)} public=${this.publicUrl || 'unset'} alwaysVoice=${this.alwaysVoice}`
    );
  }

  async registerWebhook(): Promise<void> {
    if (!this.token || !this.publicUrl) {
      console.warn(
        `[TelegramAdapter] registerWebhook skipped (token=${Boolean(this.token)}, public=${Boolean(this.publicUrl)})`
      );
      return;
    }

    let parsedPublic: URL;
    try {
      parsedPublic = new URL(this.publicUrl);
    } catch {
      console.warn('[TelegramAdapter] registerWebhook skipped: PUBLIC_URL is not a valid URL');
      return;
    }
    if (parsedPublic.protocol !== 'https:') {
      console.warn('[TelegramAdapter] registerWebhook skipped: PUBLIC_URL must use https://');
      return;
    }

    const webhookUrl = `${this.publicUrl}/api/telegram/webhook`;
    const body: Record<string, unknown> = {
      url: webhookUrl,
      allowed_updates: ['message'],
    };
    if (this.webhookSecret) {
      body.secret_token = this.webhookSecret;
    }

    const resp = await fetch(`${this.baseUrl}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!resp.ok) {
      console.warn(`[TelegramAdapter] setWebhook HTTP ${resp.status}`);
      return;
    }

    const setResult = (await resp.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!setResult?.ok) {
      console.warn('[TelegramAdapter] setWebhook failed:', setResult?.description || 'unknown error');
      return;
    }

    const infoResp = await fetch(`${this.baseUrl}/getWebhookInfo`, {
      method: 'GET',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!infoResp.ok) {
      console.warn(`[TelegramAdapter] getWebhookInfo HTTP ${infoResp.status}`);
      return;
    }

    const infoJson = (await infoResp.json().catch(() => null)) as {
      ok?: boolean;
      result?: { url?: string; pending_update_count?: number };
    } | null;
    if (infoJson?.ok) {
      console.log(
        `[TelegramAdapter] webhook active url=${infoJson.result?.url || webhookUrl} pending_update_count=${infoJson.result?.pending_update_count ?? 0}`
      );
    }
  }

  async handleWebhook(req: express.Request, res: express.Response): Promise<void> {
    if (this.webhookSecret) {
      const headerVal = req.headers['x-telegram-bot-api-secret-token'];
      const provided = Array.isArray(headerVal) ? headerVal[0] ?? '' : String(headerVal ?? '');
      if (!provided || !timingSafeSecretEquals(this.webhookSecret, provided)) {
        res.status(403).json({ ok: false, error: 'forbidden' });
        return;
      }
    }

    try {
      const update = (req.body ?? {}) as TelegramUpdate;
      const message = update.message;
      const chatId = message?.chat?.id !== undefined && message?.chat?.id !== null
        ? String(message.chat.id).trim()
        : '';

      if (!message || !chatId) {
        res.status(200).json({ ok: true });
        return;
      }

      let userText = '';
      let isVoice = false;

      if (typeof message.text === 'string' && message.text.trim().length > 0) {
        userText = message.text.trim();
        isVoice = false;
      } else if (message.voice || message.video_note) {
        const media = message.voice ?? message.video_note;
        isVoice = true;
        const fileId = typeof media?.file_id === 'string' ? media.file_id.trim() : '';
        const fileSize = typeof media?.file_size === 'number' ? media.file_size : 0;
        const duration = typeof media?.duration === 'number' ? media.duration : 0;

        if (!fileId || fileSize > MAX_MEDIA_BYTES || duration > MAX_MEDIA_DURATION_SEC) {
          await this.sendMessage(chatId, 'Не разобрал голос, напиши текстом.');
          res.status(200).json({ ok: true });
          return;
        }

        const transcript = await this.downloadAndTranscribe(fileId);
        if (!transcript) {
          await this.sendMessage(chatId, 'Не разобрал голос, напиши текстом.');
          res.status(200).json({ ok: true });
          return;
        }
        userText = transcript;
      } else if (Array.isArray(message.photo) && message.photo.length > 0) {
        userText = '[фото]';
        isVoice = false;
      } else {
        res.status(200).json({ ok: true });
        return;
      }

      const context: TelegramMessageContext = {
        chatId,
        tenantId: `tg_${chatId}`,
        channel: 'telegram',
        isVoice,
        timestamp: Date.now(),
        firstName: message.from?.first_name,
        lastName: message.from?.last_name,
        username: message.from?.username,
      };

      const aiResponse = await this.orchestrator.processMessage(userText, context);
      const replyText = aiResponse?.text?.trim() || 'Извините, не удалось сформировать ответ. Попробуйте ещё раз.';
      const shouldSpeakVoice = isVoice || this.alwaysVoice;
      const speechSource = (
        typeof aiResponse === 'object' && aiResponse !== null && 'speechText' in aiResponse && typeof aiResponse.speechText === 'string'
          ? aiResponse.speechText
          : replyText
      );
      const hasCode =
        (typeof aiResponse === 'object' && aiResponse !== null && 'hasCode' in aiResponse && Boolean(aiResponse.hasCode)) ||
        /```[\s\S]*?```/.test(replyText);

      if (shouldSpeakVoice) {
        const speechText = cleanTextForSpeech(speechSource);
        let audioBuffer: Buffer | null = null;
        try {
          audioBuffer = speechText ? await synthesizeForChat(chatId, speechText) : null;
        } catch (err) {
          console.error('[TelegramAdapter] synthesizeForChat failed:', err instanceof Error ? err.message : err);
          audioBuffer = null;
        }

        let voiceSent = false;
        if (audioBuffer && audioBuffer.length > 0) {
          try {
            const oggBuffer = await this.convertMp3ToOggOpus(audioBuffer);
            voiceSent = await this.sendVoice(chatId, oggBuffer);
          } catch (err) {
            console.warn('[TelegramAdapter] OGG Opus conversion failed, falling back to sendAudio:', err instanceof Error ? err.message : err);
            voiceSent = await this.sendAudio(chatId, audioBuffer);
          }
        }

        // Send full readable text when voice failed OR when the reply contains code snippets to copy
        if (!voiceSent || hasCode) {
          await this.sendMessage(chatId, replyText);
        }
      } else {
        await this.sendMessage(chatId, replyText);
      }
    } catch (err) {
      console.error('[TelegramAdapter] handleWebhook error:', err instanceof Error ? err.message : err);
    }

    res.status(200).json({ ok: true });
  }

  async downloadAndTranscribe(fileId: string): Promise<string | null> {
    if (!this.token || !fileId) return null;
    try {
      const metaResp = await fetch(
        `${this.baseUrl}/getFile?file_id=${encodeURIComponent(fileId)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      );
      if (!metaResp.ok) return null;

      const metaJson = (await metaResp.json().catch(() => null)) as {
        ok?: boolean;
        result?: { file_path?: string; file_size?: number };
      } | null;

      const filePath = metaJson?.result?.file_path ?? '';
      const reportedSize = metaJson?.result?.file_size ?? 0;
      if (!metaJson?.ok || !isSafeTelegramFilePath(filePath) || reportedSize > MAX_MEDIA_BYTES) {
        return null;
      }

      const fileResp = await fetch(
        `https://api.telegram.org/file/bot${this.token}/${filePath}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      );
      if (!fileResp.ok) return null;

      const contentLength = Number(fileResp.headers.get('content-length') || 0);
      if (contentLength > MAX_MEDIA_BYTES) return null;

      const arrayBuf = await fileResp.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_MEDIA_BYTES) {
        return null;
      }

      const buffer = Buffer.from(arrayBuf);
      const mimeType = guessAudioMimeType(filePath, 'audio/ogg');
      return await transcribeAudioBuffer(buffer, mimeType);
    } catch (err) {
      console.error('[TelegramAdapter] downloadAndTranscribe error:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  async convertMp3ToOggOpus(buffer: Buffer): Promise<Buffer> {
    if (!ffmpegPath || typeof ffmpegPath !== 'string') {
      throw new Error('ffmpeg-static binary path is unavailable');
    }
    const id = crypto.randomBytes(12).toString('hex');
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `tg_in_${id}`);
    const outputPath = path.join(tmpDir, `tg_out_${id}.ogg`);

    try {
      await fs.writeFile(inputPath, buffer);
      await new Promise<void>((resolve, reject) => {
        const proc = spawn(
          ffmpegPath as string,
          ['-y', '-i', inputPath, '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1', outputPath],
          { stdio: ['ignore', 'ignore', 'pipe'] }
        );

        let stderr = '';
        const timer = setTimeout(() => {
          proc.kill('SIGKILL');
          reject(new Error('ffmpeg conversion timed out'));
        }, FFMPEG_TIMEOUT_MS);

        proc.stderr.on('data', (chunk: Buffer) => {
          if (stderr.length < 1024) {
            stderr += chunk.toString('utf8');
          }
        });
        proc.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        proc.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(0, 240)}`));
          }
        });
      });

      const oggBuffer = await fs.readFile(outputPath);
      if (oggBuffer.length === 0) {
        throw new Error('ffmpeg produced empty OGG file');
      }
      return oggBuffer;
    } finally {
      await fs.unlink(inputPath).catch(() => {});
      await fs.unlink(outputPath).catch(() => {});
    }
  }

  async sendMessage(chatId: string, text: string): Promise<boolean> {
    if (!this.token || !chatId) return false;
    const cleaned = cleanTextForTelegram(text);
    if (!cleaned) return false;

    try {
      const resp = await fetch(`${this.baseUrl}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: cleaned,
          reply_markup: PERSISTENT_PAY_KEYBOARD,
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!resp.ok) {
        console.warn(`[TelegramAdapter] sendMessage HTTP ${resp.status}`);
        return false;
      }
      return true;
    } catch (err) {
      console.error('[TelegramAdapter] sendMessage error:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  async sendVoice(chatId: string, oggBuffer: Buffer): Promise<boolean> {
    if (!this.token || !chatId || oggBuffer.length === 0) return false;
    try {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('voice', new Blob([new Uint8Array(oggBuffer)], { type: 'audio/ogg' }), 'voice.ogg');
      form.append('reply_markup', JSON.stringify(PERSISTENT_PAY_KEYBOARD));

      const resp = await fetch(`${this.baseUrl}/sendVoice`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!resp.ok) {
        console.warn(`[TelegramAdapter] sendVoice HTTP ${resp.status}`);
        return false;
      }
      return true;
    } catch (err) {
      console.error('[TelegramAdapter] sendVoice error:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  async sendAudio(chatId: string, mp3Buffer: Buffer): Promise<boolean> {
    if (!this.token || !chatId || mp3Buffer.length === 0) return false;
    try {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('audio', new Blob([new Uint8Array(mp3Buffer)], { type: 'audio/mpeg' }), 'voice.mp3');
      form.append('reply_markup', JSON.stringify(PERSISTENT_PAY_KEYBOARD));

      const resp = await fetch(`${this.baseUrl}/sendAudio`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!resp.ok) {
        console.warn(`[TelegramAdapter] sendAudio HTTP ${resp.status}`);
        return false;
      }
      return true;
    } catch (err) {
      console.error('[TelegramAdapter] sendAudio error:', err instanceof Error ? err.message : err);
      return false;
    }
  }
}
