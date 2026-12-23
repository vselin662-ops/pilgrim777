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
import type { AppLanguage } from './src/types/piligrim.ts';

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

function pruneOldSessions() {
  if (sessionInteractionMap.size < 500) return;
  const cutoff = Date.now() - 12 * 3600 * 1000;
  for (const [key, entry] of sessionInteractionMap.entries()) {
    if (entry.updatedAt < cutoff) {
      sessionInteractionMap.delete(key);
    }
  }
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

  const speakerLabel =
    typeof body?.speakerName === 'string' && body.speakerName.trim()
      ? body.speakerName.trim().slice(0, 48)
      : 'Hero';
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
      model: 'gemini-3.8-flash-tts',
      input: [
        {
          type: 'text',
          text: `${speakerLabel}: ${rawText}`,
          annotations: [
            {
              type: 'speech_metadata',
              speaker: speakerLabel,
              style: styleHint,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: {
          speakers: [
            {
              speaker: speakerLabel,
              voice,
            },
          ],
        },
      },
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

function isForbiddenWorkerHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.')
  ) {
    return true;
  }
  const match172 = /^172\.(\d{1,3})\./.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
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

  const aspectRatio = typeof body?.aspectRatio === 'string' ? body.aspectRatio : '16:9';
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

    const mime = payload.mimeType || 'image/png';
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
  const aspectRatio = typeof body?.aspectRatio === 'string' ? body.aspectRatio : '16:9';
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

    res.json({
      ok: true,
      videoBase64: payload.videoBase64,
      mimeType: payload.mimeType || 'video/mp4',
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
  app.set('trust proxy', true);
  app.use('/api/gpu', express.json({ limit: '12mb' }));
  app.use('/relay/gpu', express.json({ limit: '12mb' }));
  app.use('/api', express.json({ limit: '1mb' }));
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

  app.post('/api/support/chat', handleSupportChat);
  app.post('/relay/support/chat', handleSupportChat);
  app.post('/api/studio/crew', handleStudioCrew);
  app.post('/relay/studio/crew', handleStudioCrew);
  app.post('/api/studio/tts', handleStudioTts);
  app.post('/relay/studio/tts', handleStudioTts);
  app.post('/api/studio/polish-shot', handleStudioPolishShot);
  app.post('/relay/studio/polish-shot', handleStudioPolishShot);

  app.get('/api/gpu/status', handleGpuStatus);
  app.get('/relay/gpu/status', handleGpuStatus);
  app.get('/api/gpu/worker-file/:name', handleGpuWorkerFile);
  app.get('/relay/gpu/worker-file/:name', handleGpuWorkerFile);
  app.post('/api/gpu/render-keyframe', handleGpuRenderKeyframe);
  app.post('/relay/gpu/render-keyframe', handleGpuRenderKeyframe);
  app.post('/api/gpu/render-video', handleGpuRenderVideo);
  app.post('/relay/gpu/render-video', handleGpuRenderVideo);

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
  });
}

startServer().catch((err) => {
  console.error('Failed to start Piligrim server:', err);
  process.exit(1);
});
