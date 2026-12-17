import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { buildSupportSystemPrompt } from './src/data/appSupportKnowledge.ts';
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

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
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
