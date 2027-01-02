import { GoogleGenAI } from '@google/genai';
import { fetchOpenKnowledgeContext } from './telegramKnowledge.ts';
import { getModelPoolFlags, runModelPoolChain } from './telegramModelPool.ts';
import type { PoolMessage } from './telegramModelPool.ts';

export interface TelegramMessageContext {
  chatId: string;
  tenantId: string;
  channel: 'telegram';
  isVoice: boolean;
  timestamp: number;
  firstName?: string;
  lastName?: string;
  username?: string;
}

export type SpecialistDomain =
  | 'general'
  | 'bible_theology'
  | 'history'
  | 'math'
  | 'law'
  | 'marketing_sales'
  | 'coding'
  | 'piligrim_vpn';

export interface OrchestratorResponse {
  text: string;
  domain?: SpecialistDomain;
  speechText?: string;
  hasCode?: boolean;
  provider?: string;
  model?: string;
}

export interface BotOrchestrator {
  processMessage(text: string, context: TelegramMessageContext): Promise<OrchestratorResponse>;
}

interface TenantTurn {
  role: 'user' | 'assistant';
  text: string;
  ts: number;
}

interface TenantMemory {
  displayName?: string;
  username?: string;
  seenIntro: boolean;
  lastDomain: SpecialistDomain;
  turns: TenantTurn[];
  updatedAt: number;
}

const MAX_TENANTS = 4000;
const MAX_TURNS_PER_TENANT = 18;

let cachedTextClient: { key: string; client: GoogleGenAI } | null = null;

function getTextClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedTextClient || cachedTextClient.key !== apiKey) {
    cachedTextClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      }),
    };
  }
  return cachedTextClient.client;
}

export function routeSpecialistDomain(rawText: string): SpecialistDomain {
  const q = rawText.toLowerCase();
  if (/(код|скрипт|функци|программ|алгоритм|typescript|javascript|python|c\+\+|rust|kotlin|sql|api|bash|linux|ошибк|баг|regex|docker|nginx|вебхук|webhook|html|css|react|vite)/.test(q)) {
    return 'coding';
  }
  if (/(библи|писани|евангел|завет|псалом|притч|пророк|апостол|теологи|богослов|иисус|христ|церк|тринитар|экзегет|догмат|грех|спасени|благодат|откровени|иов|римлян|коринф)/.test(q)) {
    return 'bible_theology';
  }
  if (/(истори|век|импери|войн|революц|династи|древн|средневеков|археологи|хронолог|античн|реформац|ссср|византи|римск)/.test(q)) {
    return 'history';
  }
  if (/(математик|уравнен|интеграл|производн|матриц|вероятност|статистик|геометри|логарифм|теорем|докажи|вычисл|посчитай|процент|формул|\d+\s*[+\-*/^=]\s*\d+)/.test(q)) {
    return 'math';
  }
  if (/(юрид|юрист|закон|кодекс|стать[яеи]|договор|суд|иск|штраф|налог|ип\b|ооо\b|гк рф|ук рф|тк рф|коап|право|ответственност|претензи|лицензи)/.test(q)) {
    return 'law';
  }
  if (/(маркетинг|продаж|воронк|конверси|оффер|реклам|трафик|лид|бренд|позиционирован|аудитори|контент|упаковк|ценност|переговор|возражени|скрипт продаж|монетизац|прибыл)/.test(q)) {
    return 'marketing_sales';
  }
  if (/(vpn|впн|туннел|подключ|оплата vpn|подписк|канал|первые 50|piligrim|пилигрим|сервер|скорост|apk|ключ|не работает)/.test(q)) {
    return 'piligrim_vpn';
  }
  return 'general';
}

const DOMAIN_DIRECTIVES: Record<SpecialistDomain, string> = {
  general:
    'Активный режим: универсальный наставник и советник. Отвечайте глубоко, ясно, практично и с тёплой мудростью.',
  bible_theology:
    'Активный специалист: Библеист и богослов. Знаете Ветхий и Новый Завет (Синодальный перевод), исторический контекст, основы древнееврейского и греческого оригинала, историю Церкви и основные богословские школы. Никогда не выдумывайте стихи: если не уверены в точном номере стиха, честно укажите главу/смысл. Говорите с благоговением и уважением к собеседнику.',
  history:
    'Активный специалист: Историк. Точно называете эпохи, причины и следствия событий всемирной, российской, научной и церковной истории; отделяете подтверждённые факты от гипотез и споров учёных.',
  math:
    'Активный специалист: Математик. Решаете задачи строго и пошагово, перепроверяете арифметику и формулы перед ответом. Сложные выкладки объясняйте человеческим языком, чтобы ответ легко воспринимался и на слух.',
  law:
    'Активный специалист: Юрист-консультант. Разбираете правовые вопросы системно (гражданское, цифровое, налоговое, договорное и потребительское право). Чётко разделяете общие нормы и риски, и при ответственных решениях/спорах спокойно напоминаете сверить актуальную редакцию закона с профильным юристом.',
  marketing_sales:
    'Активный специалист: Стратег по маркетингу и продажам. Мыслите через реальную пользу, честное позиционирование, воронку доверия, удержание аудитории и экологичные продажи без манипуляций и спама. Даёте конкретные шаги, а не воду.',
  coding:
    'Активный специалист: Старший инженер-программист. Пишете чистый, безопасный, рабочий код (TypeScript, JavaScript, Python, C++, SQL, Bash, Kotlin и др.), коротко объясняете архитектуру и пограничные случаи. Если даёте код — обязательно оборачивайте его в тройные кавычки ```язык ... ```, а объяснение до блока делайте коротким и понятным для озвучки голосом.',
  piligrim_vpn:
    'Активный специалист: Заботливый помощник Piligrim VPN. Спокойно помогаете с подключением и настройкой. Помните условия: ежемесячной подписки нет; первые 50 ранних пользователей получают доступ бесплатно навсегда; остальным достаточно разово подписаться на канал (проверка один раз, без спама), где есть ссылка для добровольной разовой поддержки серверов.',
};

function buildSystemInstruction(
  memory: TenantMemory,
  domain: SpecialistDomain,
  willSpeakVoice: boolean
): string {
  const identityLines: string[] = [];
  if (memory.displayName) {
    identityLines.push(`Имя собеседника из Telegram: «${memory.displayName}».`);
  } else {
    identityLines.push('Имя собеседника не указано — приветствуйте тепло и вежливо, не придумывайте имя.');
  }
  if (memory.username) {
    identityLines.push(`Ник в Telegram: @${memory.username}.`);
  }

  identityLines.push(
    memory.seenIntro
      ? 'Вы уже знакомы с этим человеком — продолжайте беседу естественно, опираясь на прошлые сообщения, не повторяйте длинное первое приветствие.'
      : 'Это первый вход человека. Поприветствуйте его тепло и уважительно, кратко расскажите, кто вы (голосовой ИИ-помощник широкого профиля: Библия и теология, история, математика, право, маркетинг и продажи, программирование и помощь с Piligrim VPN) и что вы умеете общаться и голосом, и текстом. Не переходите сразу к оплате!'
  );

  const styleLine = domain === 'coding'
    ? 'Дайте сначала короткое, живое голосовое объяснение (2–4 предложения), а затем полный рабочий код в блоке ```...```.'
    : willSpeakVoice
      ? 'Ваш ответ будет озвучен голосом: пишите живо, умно, тепло и структурированно (3–6 ясных предложений без лишней воды, Markdown-звёздочек и служебных символов), чтобы приятно слушалось на одном дыхании. Если тема глубокая — дайте суть сейчас и предложите разобрать детали глубже.'
      : 'Отвечайте ясно, точно, тепло и структурированно.';

  return [
    'Вы — высокопрофессиональный, эрудированный и мудрый голосовой ИИ-помощник Piligrim в Telegram.',
    'Ваши компетенции: вся Библия и теология, всемирная и церковная история, математика, юриспруденция, маркетинг, продажи, программирование и сопровождение Piligrim VPN.',
    'Всегда обращайтесь уважительно на «вы», искренне, спокойно и с любовью — без высокомерия, давления, спама и навязывания оплаты.',
    'Ориентируйтесь на имя/ник и естественный грамматический род собеседника; если род неочевиден, используйте аккуратные нейтральные обороты.',
    'Внизу чата есть одна кнопка «Оплата VPN». Если человек сам на неё нажал или спрашивает об оплате — бережно объясните отсутствие ежемесячных сборов, бесплатный доступ навсегда для первых 50 пользователей и разовую ссылку поддержки серверов в канале.',
    'Никогда не выдумывайте факты, законы, формулы или цитаты — если чего-то не знаете точно или нужны актуальные данные, честно скажите об этом.',
    DOMAIN_DIRECTIVES[domain],
    ...identityLines,
    styleLine,
  ].join('\n');
}

function buildSpokenSummaryFromReply(replyText: string): string {
  const hasCode = /```[\s\S]*?```/.test(replyText);
  if (!hasCode) return replyText;
  const withoutCode = replyText
    .replace(/```[\s\S]*?```/g, ' Полный код я отправил вам текстом ниже, чтобы удобно было скопировать. ')
    .replace(/\s+/g, ' ')
    .trim();
  return withoutCode || 'Я подготовил для вас рабочий код и отправил его текстовым сообщением ниже.';
}

function pruneMemories(store: Map<string, TenantMemory>) {
  if (store.size < MAX_TENANTS) return;
  const entries = [...store.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt);
  const toDelete = store.size - MAX_TENANTS + 200;
  for (let i = 0; i < toDelete && i < entries.length; i++) {
    store.delete(entries[i][0]);
  }
}

export function createTelegramOrchestrator(): BotOrchestrator {
  const memories = new Map<string, TenantMemory>();
  const alwaysVoice = !['0', 'false', 'no', 'off'].includes(
    (process.env.TELEGRAM_ALWAYS_VOICE?.trim() ?? '1').toLowerCase()
  );
  const ragEnabled = !['0', 'false', 'no', 'off'].includes(
    (process.env.TELEGRAM_OPEN_RAG?.trim() ?? '1').toLowerCase()
  );
  const poolFlags = getModelPoolFlags();
  console.log(
    `[TelegramOrchestrator] pool groq=${poolFlags.groq} openrouter=${poolFlags.openrouter} cerebras=${poolFlags.cerebras} hf=${poolFlags.huggingface} custom=${poolFlags.custom} gemini=${poolFlags.gemini} rag=${ragEnabled}`
  );

  return {
    async processMessage(text: string, context: TelegramMessageContext): Promise<OrchestratorResponse> {
      const cleaned = text.trim();
      const key = context.tenantId || `tg_${context.chatId}`;
      let mem = memories.get(key);
      if (!mem) {
        mem = {
          displayName: context.firstName?.trim() || undefined,
          username: context.username?.trim().replace(/^@/, '') || undefined,
          seenIntro: false,
          lastDomain: 'general',
          turns: [],
          updatedAt: context.timestamp,
        };
        memories.set(key, mem);
        pruneMemories(memories);
      } else {
        if (context.firstName?.trim()) mem.displayName = context.firstName.trim();
        if (context.username?.trim()) mem.username = context.username.trim().replace(/^@/, '');
        mem.updatedAt = context.timestamp;
      }

      const isStartCmd = cleaned === '/start' || cleaned.startsWith('/start ');
      const isPayBtn = cleaned === 'Оплата VPN';
      const domain: SpecialistDomain = isStartCmd
        ? 'general'
        : isPayBtn
          ? 'piligrim_vpn'
          : routeSpecialistDomain(cleaned);
      mem.lastDomain = domain;

      const userPrompt = isStartCmd
        ? (mem.displayName
          ? `Собеседник ${mem.displayName} только что запустил бота.`
          : 'Собеседник только что запустил бота.')
        : isPayBtn
          ? 'Собеседник нажал кнопку «Оплата VPN». Бережно и уважительно объясните условия без давления.'
          : cleaned;

      const openContext = !isStartCmd && !isPayBtn
        ? await fetchOpenKnowledgeContext(cleaned, domain)
        : '';

      const willSpeakVoice = alwaysVoice || context.isVoice;
      const baseSystemInstruction = buildSystemInstruction(mem, domain, willSpeakVoice);
      const systemInstruction = openContext
        ? `${baseSystemInstruction}\n\n${openContext}`
        : baseSystemInstruction;

      const recentTurns = mem.turns.slice(-MAX_TURNS_PER_TENANT);
      const poolMessages: PoolMessage[] = [
        { role: 'system', content: systemInstruction },
        ...recentTurns.map((turn) => ({
          role: turn.role,
          content: turn.text,
        })),
        { role: 'user', content: userPrompt },
      ];

      // 1) Try configured free/open-weight multi-provider model pool first (Groq / OpenRouter / Cerebras / HF / Custom)
      const poolResult = await runModelPoolChain(domain, poolMessages);
      if (poolResult?.text) {
        const reply = poolResult.text;
        const hasCode = /```[\s\S]*?```/.test(reply);
        const speechText = buildSpokenSummaryFromReply(reply);
        mem.seenIntro = true;
        mem.turns.push({ role: 'user', text: userPrompt, ts: context.timestamp });
        mem.turns.push({ role: 'assistant', text: reply, ts: Date.now() });
        if (mem.turns.length > MAX_TURNS_PER_TENANT * 2) {
          mem.turns = mem.turns.slice(-MAX_TURNS_PER_TENANT * 2);
        }
        mem.updatedAt = Date.now();
        return {
          text: reply,
          domain,
          speechText,
          hasCode,
          provider: poolResult.provider,
          model: poolResult.model,
        };
      }

      // 2) Fallback to Gemini if no open-weight provider keys are set or all hit free rate limits
      const ai = getTextClient();
      if (!ai) {
        const greeting = mem.displayName ? `Здравствуйте, ${mem.displayName}!` : 'Здравствуйте!';
        mem.seenIntro = true;
        return {
          text: `${greeting} Я рядом и готов помочь с Библией и теологией, историей, математикой, правом, маркетингом, продажами, кодом и Piligrim VPN. Сейчас на сервере ещё не подключены ключи ИИ-моделей.`,
          domain,
          hasCode: false,
        };
      }

      const historySteps = recentTurns.map((turn) =>
        turn.role === 'user'
          ? ({ type: 'user_input', content: [{ type: 'text', text: turn.text }] } as const)
          : ({ type: 'model_output', content: [{ type: 'text', text: turn.text }] } as const)
      );

      const thinkingLevel =
        domain === 'math' || domain === 'coding' || domain === 'law' || domain === 'bible_theology'
          ? 'medium'
          : 'low';

      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: [
            ...historySteps,
            { type: 'user_input', content: [{ type: 'text', text: userPrompt }] },
          ],
          generation_config: {
            thinking_level: thinkingLevel,
          },
          store: false,
        });

        const reply =
          interaction.output_text?.trim() ||
          'Простите, не получилось сформировать ответ. Попробуйте, пожалуйста, переформулировать вопрос.';
        const hasCode = /```[\s\S]*?```/.test(reply);
        const speechText = buildSpokenSummaryFromReply(reply);

        mem.seenIntro = true;
        mem.turns.push({ role: 'user', text: userPrompt, ts: context.timestamp });
        mem.turns.push({ role: 'assistant', text: reply, ts: Date.now() });
        if (mem.turns.length > MAX_TURNS_PER_TENANT * 2) {
          mem.turns = mem.turns.slice(-MAX_TURNS_PER_TENANT * 2);
        }
        mem.updatedAt = Date.now();
        return {
          text: reply,
          domain,
          speechText,
          hasCode,
          provider: 'gemini',
          model: 'gemini-helium',
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI error';
        console.error('[TelegramOrchestrator] Gemini error:', msg);
        return {
          text: 'Извините, сейчас связь с сервером ответов временно занята. Попробуйте написать или сказать ещё раз через минуту.',
          domain,
          hasCode: false,
        };
      }
    },
  };
}
