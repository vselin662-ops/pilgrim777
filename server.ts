/*
 * ⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
 * ⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⠀⠀⠀
 * ⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⣿⣿⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
 *            ИИСУС ЖИВ!
 *  Секретов здесь нет. Доброго пути.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { buildSupportSystemPrompt } from './src/data/appSupportKnowledge.ts';
import {
  buildCrewSystemInstruction,
  buildCrewUserPrompt,
  buildCriticSystemInstruction,
  buildPreserveImportCrewInstruction,
  buildPreserveImportCriticInstruction,
  CREW_DRAFT_SCHEMA,
  CRITIC_AUDIT_SCHEMA,
  type CrewDraftPayload,
  type CriticAuditPayload,
  type FilmCrewBriefContext,
} from './src/services/filmCrewPrompt.ts';
import { createRelayRouter } from './relayRouter.ts';
import {
  appendSecurityLogLine,
  classifyProbePath,
  DECOY_HTML_PAGE,
  getDecoyPlainText,
  sanitizeForLog,
  sendCanaryTelegramAlert,
  type ProbeKind,
} from './securityBanner.ts';
import type { AppLanguage } from './src/types/piligrim.ts';
import { TelegramAdapter } from './telegramAdapter.ts';
import { startChannelAutoPoster } from './telegramChannelPoster.ts';
import { createTelegramOrchestrator } from './telegramOrchestrator.ts';

export const telegramAdapter = new TelegramAdapter(createTelegramOrchestrator());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface HistoryItem {
  sender: 'user' | 'support';
  text: string;
}

const sessionInteractionMap = new Map<string, { id: string; updatedAt: number }>();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Audio TTS models (gemini-3.8-flash-tts) require v1beta on @google/genai >= 3.0.0
function getAudioGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const MAX_SESSIONS = 2000;
const GPU_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const GPU_VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);
const GPU_ASPECT_RATIOS = new Set(['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', '2.39:1']);

function pruneOldSessions() {
  if (sessionInteractionMap.size < 500) return;
  const cutoff = Date.now() - 12 * 3600 * 1000;
  for (const [key, entry] of sessionInteractionMap.entries()) {
    if (entry.updatedAt < cutoff) {
      sessionInteractionMap.delete(key);
    }
  }
  if (sessionInteractionMap.size >= MAX_SESSIONS) {
    const excess = sessionInteractionMap.size - MAX_SESSIONS + 100;
    let removed = 0;
    for (const key of sessionInteractionMap.keys()) {
      sessionInteractionMap.delete(key);
      if (++removed >= excess) break;
    }
  }
}

const rateBuckets = new Map<string, number[]>();

function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number): express.RequestHandler {
  return (req, res, next) => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const recent = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      rateBuckets.set(key, recent);
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({
        ok: false,
        error: 'Слишком много запросов. Подождите немного и попробуйте снова.',
      });
      return;
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    if (rateBuckets.size > 5000) {
      for (const [k, list] of rateBuckets.entries()) {
        const alive = list.filter((ts) => now - ts < windowMs);
        if (alive.length === 0) rateBuckets.delete(k);
        else rateBuckets.set(k, alive);
      }
    }
    next();
  };
}

const DAILY_AI_BUDGET_CALLS = Math.max(10, Number(process.env.DAILY_AI_BUDGET_CALLS) || 500);
const DAILY_GPU_BUDGET_CALLS = Math.max(1, Number(process.env.DAILY_GPU_BUDGET_CALLS) || 50);
const dailyUsageCounters = new Map<string, { day: string; count: number }>();

function createDailyBudgetGuard(bucketName: string, dailyLimit: number): express.RequestHandler {
  return (_req, res, next) => {
    const today = new Date().toISOString().slice(0, 10);
    const current = dailyUsageCounters.get(bucketName);
    const entry = !current || current.day !== today ? { day: today, count: 0 } : current;
    if (entry.count >= dailyLimit) {
      res.status(429).json({
        ok: false,
        error: 'Дневной лимит использования достигнут. Попробуйте завтра.',
      });
      return;
    }
    entry.count += 1;
    dailyUsageCounters.set(bucketName, entry);
    next();
  };
}

function buildTranscriptInput(history: HistoryItem[], message: string): string {
  const recent = history
    .filter((m) => m && typeof m.text === 'string' && m.text.trim().length > 0)
    .slice(-10);

  if (recent.length === 0) {
    return message;
  }

  const transcript = recent
    .map((m) => `${m.sender === 'user' ? 'Пользователь' : 'Поддержка'}: ${m.text.trim()}`)
    .join('\n');

  return `Контекст предыдущего диалога:\n${transcript}\n\nНовый вопрос пользователя:\n${message}`;
}

async function handleSupportChat(req: express.Request, res: express.Response) {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'ИИ-поддержка временно недоступна: ключ сервиса не настроен на сервере.',
    });
    return;
  }

  const body = req.body as {
    message?: unknown;
    history?: unknown;
    sessionId?: unknown;
    lang?: unknown;
  };

  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) {
    res.status(400).json({ ok: false, error: 'Введите текст вопроса.' });
    return;
  }
  if (message.length > 2000) {
    res.status(400).json({ ok: false, error: 'Сообщение слишком длинное (максимум 2000 символов).' });
    return;
  }

  const lang: AppLanguage = body?.lang === 'en' ? 'en' : 'ru';
  const sessionId =
    typeof body?.sessionId === 'string' && body.sessionId.trim().length > 0
      ? body.sessionId.trim().slice(0, 80)
      : '';

  const history: HistoryItem[] = Array.isArray(body?.history)
    ? body.history
        .filter(
          (item): item is HistoryItem =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as HistoryItem).sender === 'user' || (item as HistoryItem).sender === 'support') &&
            typeof (item as HistoryItem).text === 'string'
        )
        .slice(-12)
    : [];

  const systemInstruction = buildSupportSystemPrompt(lang);
  const existingSession = sessionId ? sessionInteractionMap.get(sessionId) : undefined;

  try {
    let interaction;

    if (existingSession) {
      try {
        interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: message,
          previous_interaction_id: existingSession.id,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
        });
      } catch {
        // Fallback to stateless transcript replay if stored interaction expired or failed
        if (sessionId) sessionInteractionMap.delete(sessionId);
        interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: buildTranscriptInput(history, message),
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
        });
      }
    } else if (sessionId) {
      interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: buildTranscriptInput(history, message),
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
      });
    } else {
      interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: buildTranscriptInput(history, message),
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
    }

    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({
        ok: false,
        error: 'Сервис поддержки вернул пустой ответ. Попробуйте переформулировать вопрос.',
      });
      return;
    }

    if (sessionId && interaction.id) {
      pruneOldSessions();
      sessionInteractionMap.set(sessionId, { id: interaction.id, updatedAt: Date.now() });
    }

    res.json({ ok: true, reply });
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    const rawMsg = err instanceof Error ? err.message : 'Support service error';
    console.error('[support/chat] Gemini API error:', statusCode, rawMsg);

    if (statusCode === 400 || statusCode === 403) {
      res.status(statusCode).json({
        ok: false,
        error: 'Ошибка авторизации сервиса ИИ. Проверьте ключ API в настройках проекта.',
      });
      return;
    }
    if (statusCode === 429) {
      res.status(429).json({
        ok: false,
        error: 'Слишком много запросов к поддержке. Подождите несколько секунд и повторите.',
      });
      return;
    }
    res.status(502).json({
      ok: false,
      error: 'Не удалось получить ответ от ИИ-поддержки. Попробуйте ещё раз или напишите в Telegram @Selin777ru.',
    });
  }
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const obj = interaction as {
    output_text?: unknown;
    outputs?: Array<{ type?: string; text?: string }>;
  };
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj.outputs)) {
    const joined = obj.outputs
      .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
      .map((item) => item.text as string)
      .join('\n')
      .trim();
    if (joined) return joined;
  }
  return '';
}

function extractJson<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('Malformed JSON output from AI crew');
  }
}

async function runInteractionJson<T>(params: {
  ai: GoogleGenAI;
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
  thinkingLevel: 'low' | 'medium';
}): Promise<T> {
  const interaction = await params.ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: params.input,
    system_instruction: params.systemInstruction,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    },
    generation_config: { thinking_level: params.thinkingLevel },
    store: false,
  });

  const text = extractInteractionText(interaction);
  if (!text) {
    throw new Error('Empty JSON output from Gemini interaction');
  }
  return extractJson<T>(text);
}

async function handleStudioCrew(req: express.Request, res: express.Response) {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'Кинокоманда ИИ временно недоступна: GEMINI_API_KEY не настроен на сервере.',
    });
    return;
  }

  const body = req.body as {
    prompt?: unknown;
    history?: unknown;
    projectContext?: unknown;
    mode?: unknown;
    lang?: unknown;
  };

  const crewMode = body?.mode === 'preserve_import' ? 'preserve_import' : 'create';
  const maxPromptChars = crewMode === 'preserve_import' ? 40000 : 4000;

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) {
    res.status(400).json({ ok: false, error: 'Опишите задачу для кинокоманды.' });
    return;
  }
  if (prompt.length > maxPromptChars) {
    res.status(400).json({
      ok: false,
      error: `Текст слишком длинный (максимум ${maxPromptChars} символов).`,
    });
    return;
  }

  const lang: AppLanguage = body?.lang === 'en' ? 'en' : 'ru';
  const history = Array.isArray(body?.history)
    ? body.history
        .filter(
          (item): item is { role: 'user' | 'assistant'; text: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as { role?: string }).role === 'user' ||
              (item as { role?: string }).role === 'assistant') &&
            typeof (item as { text?: string }).text === 'string'
        )
        .slice(-8)
    : [];

  const projectContext =
    body?.projectContext && typeof body.projectContext === 'object'
      ? (body.projectContext as FilmCrewBriefContext)
      : undefined;

  const crewSystem =
    crewMode === 'preserve_import'
      ? buildPreserveImportCrewInstruction(lang)
      : buildCrewSystemInstruction(lang);
  const criticSystem =
    crewMode === 'preserve_import'
      ? buildPreserveImportCriticInstruction(lang)
      : buildCriticSystemInstruction(lang);
  const userInput = buildCrewUserPrompt(prompt, history, projectContext, lang);

  try {
    // Pass 1: Orchestrator Crew (Producer + Writer + Stylist + Director + Sound) builds initial package
    let draft = await runInteractionJson<CrewDraftPayload>({
      ai,
      systemInstruction: crewSystem,
      input: userInput,
      schema: CREW_DRAFT_SCHEMA as unknown as Record<string, unknown>,
      thinkingLevel: 'medium',
    });

    // Pass 2: Independent QC Critic Supervisor checks for AI drift, muted Muse Video 2 rule & framing/audio bugs
    const auditInput =
      lang === 'en'
        ? `Director request: ${prompt}\n\nCandidate Film Package JSON:\n${JSON.stringify(draft)}`
        : `Запрос автора: ${prompt}\n\nКандидат пакета фильма (JSON):\n${JSON.stringify(draft)}`;

    const audit = await runInteractionJson<CriticAuditPayload>({
      ai,
      systemInstruction: criticSystem,
      input: auditInput,
      schema: CRITIC_AUDIT_SCHEMA as unknown as Record<string, unknown>,
      thinkingLevel: 'low',
    });

    let autoCorrected = false;

    // Pass 3: If Critic found defects, silently force Crew to fix them BEFORE showing result to user
    if (!audit.passed && Array.isArray(audit.defectsFound) && audit.defectsFound.length > 0) {
      const defectsSummary = audit.defectsFound
        .map((d, idx) => `${idx + 1}. [${d.area}] ${d.issue} -> Fix: ${d.correction}`)
        .join('\n');

      const revisionPrompt =
        lang === 'en'
          ? `QC Supervisor rejected the first draft. Fix EVERY listed defect cleanly while keeping what works:\n${defectsSummary}\n\nPrevious Draft JSON:\n${JSON.stringify(
              draft
            )}\n\nOriginal Director Request:\n${prompt}`
          : `Отдел ОТК не пропустил первый черновик. Исправь КАЖДЫЙ найденный косяк без потери смысла:\n${defectsSummary}\n\nПредыдущий черновик JSON:\n${JSON.stringify(
              draft
            )}\n\nИсходный запрос автора:\n${prompt}`;

      draft = await runInteractionJson<CrewDraftPayload>({
        ai,
        systemInstruction: crewSystem,
        input: revisionPrompt,
        schema: CREW_DRAFT_SCHEMA as unknown as Record<string, unknown>,
        thinkingLevel: 'medium',
      });
      autoCorrected = true;
    }

    res.json({
      ok: true,
      draft,
      audit,
      autoCorrected,
    });
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    const rawMsg = err instanceof Error ? err.message : 'Crew orchestrator error';
    console.error('[studio/crew] Gemini API error:', statusCode, rawMsg);

    if (statusCode === 400 || statusCode === 403) {
      res.status(statusCode).json({
        ok: false,
        error:
          lang === 'en'
            ? 'AI authorization error. Check server GEMINI_API_KEY configuration.'
            : 'Ошибка авторизации ИИ-сервиса. Проверьте GEMINI_API_KEY на сервере.',
      });
      return;
    }
    if (statusCode === 429) {
      res.status(429).json({
        ok: false,
        error:
          lang === 'en'
            ? 'Rate limit reached. Please wait a few seconds and retry.'
            : 'Слишком много запросов к кинокоманде. Подождите пару секунд и повторите.',
      });
      return;
    }
    res.status(502).json({
      ok: false,
      error:
        lang === 'en'
          ? 'Could not assemble scene via AI crew. Please try again.'
          : 'Кинокоманда не смогла завершить сборку. Попробуйте повторить запрос.',
    });
  }
}

const ALLOWED_VOICE_ACTORS = new Set(['Charon', 'Kore', 'Fenrir', 'Puck', 'Zephyr']);

async function handleStudioTts(req: express.Request, res: express.Response) {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) {
    res.status(503).json({
      ok: false,
      error: 'Синтез речи недоступен: GEMINI_API_KEY не настроен на сервере.',
    });
    return;
  }

  const body = req.body as {
    text?: unknown;
    speakerName?: unknown;
    voiceActor?: unknown;
    voiceProfile?: unknown;
    lang?: unknown;
  };

  const lang: AppLanguage = body?.lang === 'en' ? 'en' : 'ru';
  const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    res.status(400).json({
      ok: false,
      error: lang === 'en' ? 'Dialogue line is empty.' : 'Введите текст реплики для озвучки.',
    });
    return;
  }
  if (rawText.length > 600) {
    res.status(400).json({
      ok: false,
      error: lang === 'en' ? 'Line too long (max 600 chars).' : 'Реплика слишком длинная (до 600 символов).',
    });
    return;
  }

  const voice =
    typeof body?.voiceActor === 'string' && ALLOWED_VOICE_ACTORS.has(body.voiceActor)
      ? body.voiceActor
      : 'Charon';
  const styleHint =
    typeof body?.voiceProfile === 'string' && body.voiceProfile.trim()
      ? body.voiceProfile.trim().slice(0, 160)
      : lang === 'en'
        ? 'Natural cinema voice acting, intimate microphone proximity, subtle emotional breath'
        : 'Живая киноактёрская подача, близкий студийный микрофон, естественное дыхание';

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: rawText,
          annotations: [
            {
              type: 'speech_metadata',
              style: styleHint,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: lang === 'en' ? 'en-US' : 'ru-RU',
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({
        ok: false,
        error:
          lang === 'en'
            ? 'Voice actor returned empty audio.'
            : 'Сервис озвучки вернул пустую аудиодорожку.',
      });
      return;
    }

    res.json({
      ok: true,
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    const rawMsg = err instanceof Error ? err.message : 'TTS error';
    console.error('[studio/tts] Gemini TTS error:', statusCode, rawMsg);
    res.status(statusCode === 400 || statusCode === 403 || statusCode === 429 ? statusCode : 502).json({
      ok: false,
      error:
        lang === 'en'
          ? 'Could not synthesize voice stem. Please retry.'
          : 'Не удалось озвучить реплику. Попробуйте повторить через пару секунд.',
    });
  }
}

const SHOT_POLISH_SCHEMA = {
  type: 'object',
  properties: {
    visualPrompt: { type: 'string' },
    omniTimecode: { type: 'string' },
    recommendedModel: { type: 'string' },
    shotMode: { type: 'string', enum: ['keyframes', 'omni', 'video-edit', 'video-extend'] },
    audioNote: { type: 'string' },
  },
  required: ['visualPrompt', 'omniTimecode', 'recommendedModel', 'shotMode', 'audioNote'],
} as const;

async function handleStudioPolishShot(req: express.Request, res: express.Response) {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'Усиление шота временно недоступно: GEMINI_API_KEY не настроен на сервере.',
    });
    return;
  }

  const body = req.body as {
    lang?: unknown;
    aspectRatio?: unknown;
    resolution?: unknown;
    visualStyle?: unknown;
    shot?: Record<string, unknown>;
    character?: Record<string, unknown> | null;
    location?: Record<string, unknown> | null;
  };

  const lang: AppLanguage = body?.lang === 'en' ? 'en' : 'ru';
  if (!body?.shot || typeof body.shot !== 'object') {
    res.status(400).json({ ok: false, error: 'Shot payload required.' });
    return;
  }

  const sys =
    lang === 'en'
      ? `You are the Chief Director & Cinematographer upgrading ONE shot to December 2026 flagship production quality:
- Lock character appearance, age, and wardrobe traits explicitly inside visualPrompt if character exists.
- Add real physical light source, lens feel (e.g. 35mm anamorphic or 85mm shallow DOF), texture, and one clean camera move.
- Route cleanly: close acting/dialogue -> Muse Video 2 (muted) + ElevenLabs 48kHz + Sync Labs; multi-ref / continuous / Video Edit / Video Extend -> Seedance 2.6; Start->End transitions -> Google Veo 3.1; complex keyframe paths -> Luma Ray 3.2; Act-Two motion -> Runway Gen-4.
- Write crisp second-by-second omniTimecode for the shot's duration.`
      : `Ты — Главный режиссёр и оператор-постановщик. Доведи ОДИН шот до уровня флагманского продакшена конца 2026 года:
- Явно закрепи внешность, возраст и одежду героя в visualPrompt (если герой передан).
- Укажи физический источник света, оптику (например 35mm или 85mm), живую фактуру и одно понятное движение камеры без глянца.
- Подбери модель и shotMode: крупная мимика/речь -> Muse Video 2 (muted) + звук отдельно; длинный дубль / Omni-таймкод / правка / продление -> Seedance 2.6; переход Старт→Финал -> Google Veo 3.1; сложная траектория камеры -> Luma Ray 3.2; перенос пластики -> Runway Gen-4.
- Заполни чёткий посекундный omniTimecode под длительность шота и правильный audioNote (для Muse Video 2 обязательно БЕЗ ЗВУКА + ElevenLabs + Sync Labs + HunyuanVideo-Foley).`;

  try {
    const polished = await runInteractionJson<{
      visualPrompt: string;
      omniTimecode: string;
      recommendedModel: string;
      shotMode: 'keyframes' | 'omni' | 'video-edit' | 'video-extend';
      audioNote: string;
    }>({
      ai,
      systemInstruction: sys,
      input: JSON.stringify({
        aspectRatio: body.aspectRatio,
        resolution: body.resolution,
        visualStyle: body.visualStyle,
        shot: body.shot,
        character: body.character,
        location: body.location,
      }),
      schema: SHOT_POLISH_SCHEMA as unknown as Record<string, unknown>,
      thinkingLevel: 'low',
    });

    res.json({ ok: true, ...polished });
  } catch (err: unknown) {
    console.error('[studio/polish-shot] Gemini error:', err);
    res.status(502).json({
      ok: false,
      error:
        lang === 'en'
          ? 'Could not polish shot right now.'
          : 'Не удалось усилить шот. Попробуйте повторить.',
    });
  }
}

const MENTOR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    stageNumber: { type: 'integer' },
    stageTitle: { type: 'string' },
    guidance: { type: 'string' },
    whyItHelps: { type: 'string' },
    improvedPrompt: { type: 'string' },
    recommendedModelId: { type: 'string' },
    recommendedModelReason: { type: 'string' },
    nextActionLabel: { type: 'string' },
    nextActionKind: {
      type: 'string',
      enum: ['apply_prompt', 'switch_model', 'upload_frame', 'set_ratio', 'generate', 'none'],
    },
    suggestedRatio: { type: 'string', enum: ['16:9', '9:16', '2.39:1', '1:1'] },
    checklist: {
      type: 'array',
      items: { type: 'string' },
    },
    quickReplies: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'stageNumber',
    'stageTitle',
    'guidance',
    'whyItHelps',
    'improvedPrompt',
    'recommendedModelId',
    'recommendedModelReason',
    'nextActionLabel',
    'nextActionKind',
    'checklist',
    'quickReplies',
  ],
} as const;

async function handleStudioMentor(req: express.Request, res: express.Response) {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'ИИ-наставник временно недоступен: GEMINI_API_KEY не настроен на сервере.',
    });
    return;
  }

  const body = req.body as {
    lang?: unknown;
    message?: unknown;
    history?: unknown;
    state?: {
      category?: string;
      mode?: string;
      modelId?: string;
      modelName?: string;
      prompt?: string;
      aspectRatio?: string;
      durationSec?: number;
      cameraMove?: string;
      hasStartFrame?: boolean;
      hasEndFrame?: boolean;
      hasResult?: boolean;
      historyCount?: number;
      gpuConnected?: boolean;
    };
  };

  const lang: AppLanguage = body?.lang === 'en' ? 'en' : 'ru';
  const userMessage = typeof body?.message === 'string' ? body.message.trim().slice(0, 1500) : '';
  const history = Array.isArray(body?.history)
    ? body.history
        .filter(
          (item): item is { role: 'user' | 'mentor'; text: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as { role?: string }).role === 'user' || (item as { role?: string }).role === 'mentor') &&
            typeof (item as { text?: string }).text === 'string'
        )
        .slice(-8)
    : [];
  const state = body?.state ?? {};

  const allowedModelIds = [
    'veo-3-1',
    'wan-2-2-open',
    'wan-2-1-gpu',
    'seedance-2-6',
    'seedance-2-5-flash',
    'seedance-2-0-mini',
    'runway-gen-4',
    'runway-act-two',
    'kling-2-1',
    'kling-motion-2-6',
    'luma-ray-3-2',
    'ltx-2-5',
    'minimax-h3-max',
    'gemini-omni-flash',
    'flux-1-gpu',
    'flux-2-pro',
    'nano-banana-3',
    'gpt-image-2-6',
    'krea-2-5-pro',
    'ideogram-3',
    'recraft-v3',
    'qwen-image-2',
    'seedream-5-pro',
    'gemini-tts',
    'elevenlabs-48k',
    'suno-v6',
    'lyria-4',
    'hunyuan-foley',
    'mirelo-atmos',
    'whisper-stt',
    'topaz-4k',
    'recraft-clarity',
    'seedvr-2',
    'beeble-switchlight',
    'bg-cleaner',
    'gemini-helium-script',
    'film-crew-qc',
    'screenplay-pack',
  ];

  const sys =
    lang === 'en'
      ? `You are a calm, practical, senior Film & AI Creation Mentor guiding the user step-by-step inside ONE studio window.
Speak in plain, encouraging English. No robotic jargon, no hype, no filler.
Analyze the user's CURRENT studio state (category, mode, selected model, prompt, aspect ratio, attached frames, history).
Tell them clearly:
1. Exactly what stage they are on (1=Idea & Goal, 2=Model & Format, 3=Prompt & Frames, 4=Generate & Polish).
2. One concrete next action to take right now and why it dramatically improves quality or saves cost.
3. If they have a draft prompt (or asked to write/improve one), return a vivid, cinema-ready improvedPrompt with real physical lighting, lens/framing, single clean camera move, and subject consistency locks. Never write placeholders.
4. Pick recommendedModelId ONLY from this exact list: ${allowedModelIds.join(', ')}. Leave empty string "" if the current model is already the best choice.
5. Keep guidance concise (2-4 short sentences), checklist to 3 crisp steps, and quickReplies to 2-3 short follow-up buttons.`
      : `Ты — спокойный, опытный и понятный ИИ-наставник по созданию видео, фото, звука и сценариев внутри единого окна студии «АИ НА ГРАНИ».
Пиши простым живым русским языком, без зауми, без воды и без пафоса. Пользователь часто работает с телефона — отвечай ёмко и по делу.
Посмотри на ТЕКУЩЕЕ состояние студии пользователя (категория, режим, выбранная модель, текст промпта, формат 16:9/9:16, прикреплены ли фото, есть ли результат).
Дай точный разбор:
1. На каком он этапе: 1 — Идея и цель, 2 — Выбор модели и формата, 3 — Кадр и промпт, 4 — Запуск и улучшение.
2. Конкретное следующее действие прямо сейчас (2–4 коротких предложения) и коротко почему это улучшит результат или сэкономит бюджет.
3. В improvedPrompt всегда отдавай готовый, сильный промпт (свет, оптика/план, одно движение камеры, детали внешности/фактуры), который можно сразу применить в 1 клик. Если это категория audio — верни чистую, выразительную реплику или описание звука.
4. recommendedModelId выбирай ТОЛЬКО из списка: ${allowedModelIds.join(', ')}. Если текущая модель уже оптимальна — верни пустую строку "".
5. checklist — 3 коротких понятных пункта (что проверить перед запуском).
6. quickReplies — 2–3 коротких кнопки-вопроса, которые пользователь может нажать следующим шагом.`;

  const contextLines = [
    `Current studio state: ${JSON.stringify(state)}`,
    history.length > 0
      ? `Recent dialogue:\n${history.map((h) => `${h.role === 'user' ? 'User' : 'Mentor'}: ${h.text}`).join('\n')}`
      : '',
    userMessage
      ? `User question / request: ${userMessage}`
      : lang === 'en'
        ? 'Review my current studio setup and tell me the exact next step to get the best result.'
        : 'Оцени мою текущую настройку в студии и подскажи точный следующий шаг для лучшего результата.',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const advice = await runInteractionJson<{
      stageNumber: number;
      stageTitle: string;
      guidance: string;
      whyItHelps: string;
      improvedPrompt: string;
      recommendedModelId: string;
      recommendedModelReason: string;
      nextActionLabel: string;
      nextActionKind: 'apply_prompt' | 'switch_model' | 'upload_frame' | 'set_ratio' | 'generate' | 'none';
      suggestedRatio?: '16:9' | '9:16' | '2.39:1' | '1:1';
      checklist: string[];
      quickReplies: string[];
    }>({
      ai,
      systemInstruction: sys,
      input: contextLines,
      schema: MENTOR_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
      thinkingLevel: 'low',
    });

    const cleanModelId = allowedModelIds.includes(advice.recommendedModelId)
      ? advice.recommendedModelId
      : '';

    res.json({
      ok: true,
      mentor: {
        ...advice,
        stageNumber: Math.max(1, Math.min(4, Number(advice.stageNumber) || 1)),
        recommendedModelId: cleanModelId,
        checklist: Array.isArray(advice.checklist) ? advice.checklist.slice(0, 4) : [],
        quickReplies: Array.isArray(advice.quickReplies) ? advice.quickReplies.slice(0, 3) : [],
      },
    });
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    console.error('[studio/mentor] Gemini error:', statusCode, err);
    if (statusCode === 400 || statusCode === 403) {
      res.status(statusCode).json({
        ok: false,
        error:
          lang === 'en'
            ? 'AI authorization error. Check GEMINI_API_KEY in Settings → Secrets.'
            : 'Ошибка авторизации ИИ. Проверьте ключ GEMINI_API_KEY в Settings → Secrets.',
      });
      return;
    }
    if (statusCode === 429) {
      res.status(429).json({
        ok: false,
        error:
          lang === 'en'
            ? 'Too many requests to mentor. Wait a few seconds and retry.'
            : 'Слишком много запросов к наставнику. Подождите пару секунд и повторите.',
      });
      return;
    }
    res.status(502).json({
      ok: false,
      error:
        lang === 'en'
          ? 'Could not reach AI Mentor right now. Please try again.'
          : 'ИИ-наставник временно не ответил. Попробуйте ещё раз.',
    });
  }
}

function isForbiddenWorkerHost(hostname: string): boolean {
  let host = hostname.toLowerCase().trim();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('0.') ||
    host.startsWith('::ffff:') ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') && host.includes(':') ||
    host.startsWith('fd') && host.includes(':')
  ) {
    return true;
  }
  const match172 = /^172\.(\d{1,3})\./.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const match100 = /^100\.(\d{1,3})\./.exec(host);
  if (match100) {
    const second = Number(match100[1]);
    if (second >= 64 && second <= 127) return true;
  }
  return false;
}

function getGpuWorkerConfig(): { url: string; token: string } | null {
  const rawUrl = process.env.GPU_WORKER_URL?.trim();
  const token = process.env.GPU_WORKER_TOKEN?.trim() || '';
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isForbiddenWorkerHost(parsed.hostname)) return null;
    return {
      url: parsed.origin + parsed.pathname.replace(/\/+$/, ''),
      token,
    };
  } catch {
    return null;
  }
}

const GPU_WORKER_DIR = path.resolve(__dirname, 'gpu-worker');
const ALLOWED_GPU_WORKER_FILES = new Map<string, string>([
  ['worker_server.py', 'text/x-python; charset=utf-8'],
  ['requirements.txt', 'text/plain; charset=utf-8'],
  ['Dockerfile', 'text/plain; charset=utf-8'],
  ['start.sh', 'text/x-shellscript; charset=utf-8'],
  ['README.md', 'text/markdown; charset=utf-8'],
]);

function handleGpuWorkerFile(req: express.Request, res: express.Response) {
  const name = typeof req.params?.name === 'string' ? req.params.name : '';
  const mime = ALLOWED_GPU_WORKER_FILES.get(name);
  if (!mime) {
    res.status(404).json({ ok: false, error: 'Worker file not found.' });
    return;
  }
  const resolved = path.resolve(GPU_WORKER_DIR, name);
  if (!resolved.startsWith(GPU_WORKER_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ ok: false, error: 'Worker file missing.' });
    return;
  }
  res.setHeader('Content-Type', mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(fs.readFileSync(resolved, 'utf8'));
}

async function handleGpuStatus(_req: express.Request, res: express.Response) {
  const cfg = getGpuWorkerConfig();
  if (!cfg) {
    res.json({
      ok: true,
      configured: false,
      connected: false,
    });
    return;
  }
  if (!cfg.token) {
    res.json({
      ok: true,
      configured: true,
      connected: false,
      error: 'Задайте GPU_WORKER_TOKEN в настройках Secrets.',
    });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(`${cfg.url}/health`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.token}` },
      redirect: 'error',
      signal: controller.signal,
    });
    const payload = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      gpuName?: string;
      vramTotalGb?: number;
      vramFreeGb?: number;
      engineMode?: string;
      imageModel?: string;
      videoModel?: string;
      detail?: string;
    } | null;

    if (!resp.ok || !payload?.ok) {
      res.json({
        ok: true,
        configured: true,
        connected: false,
        error: payload?.detail || `Воркер ответил кодом ${resp.status}.`,
      });
      return;
    }

    res.json({
      ok: true,
      configured: true,
      connected: true,
      gpuName: payload.gpuName || 'Cloud GPU',
      vramTotalGb: payload.vramTotalGb ?? 0,
      vramFreeGb: payload.vramFreeGb ?? 0,
      engineMode: payload.engineMode || 'diffusers',
      imageModel: payload.imageModel || 'FLUX.1-dev',
      videoModel: payload.videoModel || 'Wan2.1-I2V',
    });
  } catch {
    res.json({
      ok: true,
      configured: true,
      connected: false,
      error: 'Виртуальная видеокарта не отвечает. Проверьте, запущен ли воркер.',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function handleGpuRenderKeyframe(req: express.Request, res: express.Response) {
  const cfg = getGpuWorkerConfig();
  if (!cfg || !cfg.token) {
    res.status(503).json({
      ok: false,
      needsConfig: true,
      error: 'Виртуальная видеокарта не подключена. Добавьте GPU_WORKER_URL и GPU_WORKER_TOKEN в Secrets.',
    });
    return;
  }

  const body = req.body as {
    prompt?: unknown;
    aspectRatio?: unknown;
    resolution?: unknown;
    referenceImageBase64?: unknown;
  };

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (prompt.length < 2 || prompt.length > 2500) {
    res.status(400).json({ ok: false, error: 'Укажите описание кадра (2–2500 символов).' });
    return;
  }

  const rawAspect = typeof body?.aspectRatio === 'string' ? body.aspectRatio.trim() : '16:9';
  const aspectRatio = GPU_ASPECT_RATIOS.has(rawAspect) ? rawAspect : '16:9';
  const resolution =
    body?.resolution === '4K' || body?.resolution === '1080p' || body?.resolution === '720p'
      ? body.resolution
      : '1080p';
  const referenceImageBase64 =
    typeof body?.referenceImageBase64 === 'string' && body.referenceImageBase64.length <= 5_500_000
      ? body.referenceImageBase64
      : undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    const resp = await fetch(`${cfg.url}/generate/image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.token}`,
      },
      redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify({
        prompt,
        aspectRatio,
        resolution,
        referenceImageBase64,
      }),
    });

    const payload = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      imageBase64?: string;
      mimeType?: string;
      width?: number;
      height?: number;
      gpuName?: string;
      renderMs?: number;
      detail?: string;
    } | null;

    if (!resp.ok || !payload?.ok || !payload.imageBase64) {
      res.status(502).json({
        ok: false,
        error: payload?.detail || 'Воркер GPU не смог сгенерировать кадр.',
      });
      return;
    }

    const rawMime = typeof payload.mimeType === 'string' ? payload.mimeType.trim().toLowerCase() : '';
    const mime = GPU_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/png';
    res.json({
      ok: true,
      imageDataUrl: `data:${mime};base64,${payload.imageBase64}`,
      width: payload.width,
      height: payload.height,
      gpuName: payload.gpuName,
      renderMs: payload.renderMs,
    });
  } catch (err: unknown) {
    console.error('[gpu/render-keyframe] Worker error:', err);
    res.status(502).json({
      ok: false,
      error: 'Таймаут или ошибка связи с виртуальной видеокартой при рендере кадра.',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function handleGpuRenderVideo(req: express.Request, res: express.Response) {
  const cfg = getGpuWorkerConfig();
  if (!cfg || !cfg.token) {
    res.status(503).json({
      ok: false,
      needsConfig: true,
      error: 'Виртуальная видеокарта не подключена. Добавьте GPU_WORKER_URL и GPU_WORKER_TOKEN в Secrets.',
    });
    return;
  }

  const body = req.body as {
    prompt?: unknown;
    omniTimecode?: unknown;
    shotMode?: unknown;
    aspectRatio?: unknown;
    resolution?: unknown;
    durationSec?: unknown;
    startFrameBase64?: unknown;
    endFrameBase64?: unknown;
  };

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (prompt.length < 2 || prompt.length > 3000) {
    res.status(400).json({ ok: false, error: 'Укажите промпт шота для видеорендера.' });
    return;
  }

  const durationSecRaw = Number(body?.durationSec);
  const durationSec = Number.isFinite(durationSecRaw)
    ? Math.max(2, Math.min(10, Math.round(durationSecRaw)))
    : 5;
  const rawAspect = typeof body?.aspectRatio === 'string' ? body.aspectRatio.trim() : '16:9';
  const aspectRatio = GPU_ASPECT_RATIOS.has(rawAspect) ? rawAspect : '16:9';
  const resolution =
    body?.resolution === '4K' || body?.resolution === '1080p' || body?.resolution === '720p'
      ? body.resolution
      : '1080p';
  const omniTimecode = typeof body?.omniTimecode === 'string' ? body.omniTimecode.slice(0, 800) : '';
  const shotMode = typeof body?.shotMode === 'string' ? body.shotMode.slice(0, 32) : 'omni';
  const startFrameBase64 =
    typeof body?.startFrameBase64 === 'string' && body.startFrameBase64.length <= 5_500_000
      ? body.startFrameBase64
      : undefined;
  const endFrameBase64 =
    typeof body?.endFrameBase64 === 'string' && body.endFrameBase64.length <= 5_500_000
      ? body.endFrameBase64
      : undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 240_000);
  try {
    const resp = await fetch(`${cfg.url}/generate/video`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.token}`,
      },
      redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify({
        prompt,
        omniTimecode,
        shotMode,
        aspectRatio,
        resolution,
        durationSec,
        startFrameBase64,
        endFrameBase64,
      }),
    });

    const payload = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      videoBase64?: string;
      mimeType?: string;
      width?: number;
      height?: number;
      frames?: number;
      gpuName?: string;
      renderMs?: number;
      detail?: string;
    } | null;

    if (!resp.ok || !payload?.ok || !payload.videoBase64) {
      res.status(502).json({
        ok: false,
        error: payload?.detail || 'Воркер GPU не смог отрендерить видеоклип.',
      });
      return;
    }

    const rawMime = typeof payload.mimeType === 'string' ? payload.mimeType.trim().toLowerCase() : '';
    const videoMime = GPU_VIDEO_MIMES.has(rawMime) ? rawMime : 'video/mp4';
    res.json({
      ok: true,
      videoBase64: payload.videoBase64,
      mimeType: videoMime,
      width: payload.width,
      height: payload.height,
      frames: payload.frames,
      gpuName: payload.gpuName,
      renderMs: payload.renderMs,
    });
  } catch (err: unknown) {
    console.error('[gpu/render-video] Worker error:', err);
    res.status(502).json({
      ok: false,
      error: 'Таймаут или ошибка связи с виртуальной видеокартой при рендере видео.',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  // Telegram Bot API webhook — intentionally excluded from auth, rate-limit, and response-modification filters
  app.post('/api/telegram/webhook', express.json({ limit: '1mb' }), (req, res) => {
    void telegramAdapter.handleWebhook(req, res);
  });

  // Baseline security headers (intentionally omits X-Frame-Options to preserve iframe embedding)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');
    res.setHeader('X-Piligrim-Note', 'Iisus Zhiv!');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    }
    next();
  });

  const decoyHitTracker = new Map<string, { count: number; lastAt: number }>();

  function sendDecoyResponse(req: express.Request, res: express.Response, kind: Exclude<ProbeKind, 'none'> = 'decoy') {
    const ip = sanitizeForLog(req.ip || req.socket.remoteAddress || 'unknown', 64) || 'unknown';
    const safePath = sanitizeForLog((req.originalUrl || req.path || '/').split('?')[0], 120) || '/';
    const safeMethod = sanitizeForLog(req.method || 'GET', 10) || 'GET';
    const safeUa = sanitizeForLog(String(req.headers['user-agent'] || ''), 120);
    const now = Date.now();
    const prev = decoyHitTracker.get(ip);
    const count = prev && now - prev.lastAt < 60_000 ? prev.count + 1 : 1;
    decoyHitTracker.set(ip, { count, lastAt: now });
    if (decoyHitTracker.size > 4000) {
      const oldest = decoyHitTracker.keys().next();
      if (!oldest.done) decoyHitTracker.delete(oldest.value);
    }
    const tag = kind === 'canary' ? 'CANARY' : 'DECOY';
    if (kind === 'canary' || count === 1 || count === 5 || count % 25 === 0) {
      const logLine = `${new Date(now).toISOString()} [${tag}] blocked probe from=${ip} method=${safeMethod} path=${safePath} count=${count}`;
      console.warn(logLine);
      appendSecurityLogLine(logLine);
    }
    if (kind === 'canary' || count === 10) {
      void sendCanaryTelegramAlert({
        kind,
        ip,
        method: safeMethod,
        path: safePath,
        userAgent: safeUa,
        service: 'piligrim-web',
        hitCount: count,
      });
    }
    const wantsHtml = String(req.headers.accept || '').includes('text/html');
    res.status(404);
    res.setHeader('Cache-Control', 'no-store');
    if (wantsHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(DECOY_HTML_PAGE);
    } else {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send(getDecoyPlainText());
    }
  }

  // Safe fast-return decoy & canary traps for automated secret/admin/traversal/extension probes (zero self-DoS)
  app.use((req, res, next) => {
    const rawTarget = (req.originalUrl || req.path || '').split('?')[0];
    const kindA = classifyProbePath(req.path);
    const kindB = classifyProbePath(rawTarget);
    const probeKind: ProbeKind = kindA === 'canary' || kindB === 'canary'
      ? 'canary'
      : kindA === 'decoy' || kindB === 'decoy'
        ? 'decoy'
        : 'none';
    if (probeKind === 'none') {
      next();
      return;
    }
    sendDecoyResponse(req, res, probeKind);
  });

  const aiRateLimiter = createRateLimiter('ai', 40, 60_000);
  const gpuRateLimiter = createRateLimiter('gpu', 20, 60_000);
  const relayRateLimiter = createRateLimiter('relay', 240, 60_000);
  const aiBudgetGuard = createDailyBudgetGuard('ai', DAILY_AI_BUDGET_CALLS);
  const gpuBudgetGuard = createDailyBudgetGuard('gpu', DAILY_GPU_BUDGET_CALLS);

  app.use('/api/gpu', express.json({ limit: '12mb' }));
  app.use('/relay/gpu', express.json({ limit: '12mb' }));
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/relay', relayRateLimiter);
  app.use('/relay', (req, res, next) => {
    if (req.path === '/media') {
      next();
      return;
    }
    express.json({ limit: '1mb' })(req, res, next);
  });
  app.use('/relay', createRelayRouter());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'piligrim-support-server' });
  });

  app.post('/api/support/chat', aiRateLimiter, aiBudgetGuard, handleSupportChat);
  app.post('/relay/support/chat', aiRateLimiter, aiBudgetGuard, handleSupportChat);
  app.post('/api/studio/crew', aiRateLimiter, aiBudgetGuard, handleStudioCrew);
  app.post('/relay/studio/crew', aiRateLimiter, aiBudgetGuard, handleStudioCrew);
  app.post('/api/studio/tts', aiRateLimiter, aiBudgetGuard, handleStudioTts);
  app.post('/relay/studio/tts', aiRateLimiter, aiBudgetGuard, handleStudioTts);
  app.post('/api/studio/polish-shot', aiRateLimiter, aiBudgetGuard, handleStudioPolishShot);
  app.post('/relay/studio/polish-shot', aiRateLimiter, aiBudgetGuard, handleStudioPolishShot);
  app.post('/api/studio/mentor', aiRateLimiter, aiBudgetGuard, handleStudioMentor);
  app.post('/relay/studio/mentor', aiRateLimiter, aiBudgetGuard, handleStudioMentor);

  app.get('/api/gpu/status', handleGpuStatus);
  app.get('/relay/gpu/status', handleGpuStatus);
  app.get('/api/gpu/worker-file/:name', handleGpuWorkerFile);
  app.get('/relay/gpu/worker-file/:name', handleGpuWorkerFile);
  app.post('/api/gpu/render-keyframe', gpuRateLimiter, gpuBudgetGuard, handleGpuRenderKeyframe);
  app.post('/relay/gpu/render-keyframe', gpuRateLimiter, gpuBudgetGuard, handleGpuRenderKeyframe);
  app.post('/api/gpu/render-video', gpuRateLimiter, gpuBudgetGuard, handleGpuRenderVideo);
  app.post('/relay/gpu/render-video', gpuRateLimiter, gpuBudgetGuard, handleGpuRenderVideo);

  // Unknown API or relay routes return the decoy 404 instead of leaking framework errors or SPA HTML
  app.use('/api', (req, res) => sendDecoyResponse(req, res, 'decoy'));
  app.use('/relay', (req, res) => sendDecoyResponse(req, res, 'decoy'));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Piligrim server listening on http://0.0.0.0:${PORT}`);
    telegramAdapter.registerWebhook().catch((err) => {
      console.error('[TelegramAdapter] registerWebhook error:', err instanceof Error ? err.message : err);
    });
    startChannelAutoPoster(telegramAdapter);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Piligrim server:', err);
  process.exit(1);
});
