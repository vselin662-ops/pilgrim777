import type { FilmProject } from '../types/filmStudio';
import type { AppLanguage } from '../types/piligrim';

export interface FilmCrewBriefContext {
  title?: string;
  mode?: FilmProject['mode'];
  genre?: string;
  logline?: string;
  aspectRatio?: FilmProject['aspectRatio'];
  targetMinutes?: number;
  targetSeconds?: number;
  characters?: Array<{
    name: string;
    role: string;
    age: string;
    appearance: string;
    costume: string;
    voiceProfile: string;
  }>;
  locations?: Array<{
    name: string;
    lighting: string;
    palette: string;
  }>;
  shotCount?: number;
}

export interface CrewDraftPayload {
  showrunnerMessage: string;
  crewLog: Array<{
    role: 'Продюсер' | 'Сценарист' | 'Стилист' | 'Постановщик' | 'Звукорежиссёр' | 'Producer' | 'Writer' | 'Stylist' | 'Director' | 'Sound';
    decision: string;
  }>;
  projectTitle: string;
  genre: string;
  tone: string;
  visualStyle: string;
  aspectRatio: '2.39:1' | '21:9' | '16:9' | '4:3' | '9:16' | '1:1';
  targetMinutes: number;
  targetSeconds: number;
  logline: string;
  characters: Array<{
    name: string;
    role: string;
    age: string;
    appearance: string;
    costume: string;
    voiceProfile: string;
  }>;
  locations: Array<{
    name: string;
    era: string;
    lighting: string;
    palette: string;
    description: string;
  }>;
  acts: Array<{
    title: string;
    goal: string;
    scenes: Array<{
      title: string;
      locationName: string;
      timeOfDay: string;
      summary: string;
      scriptText: string;
    }>;
  }>;
  shots: Array<{
    title: string;
    sceneTitle: string;
    durationSec: number;
    plan: 'wide' | 'medium' | 'close' | 'detail' | 'aerial';
    cameraMove: 'static' | 'dolly-in' | 'dolly-out' | 'pan' | 'tracking' | 'handheld';
    shotMode: 'keyframes' | 'omni' | 'video-edit' | 'video-extend';
    recommendedModel:
      | 'Nano Banana 3'
      | 'Muse Video 2 (muted)'
      | 'Seedance 2.6'
      | 'Luma Ray 3.2'
      | 'Google Veo 3.1'
      | 'Runway Gen-4'
      | 'Topaz Starlight';
    visualPrompt: string;
    omniTimecode: string;
    speakerName: string;
    dialogue: string;
    audioNote: string;
    transitionNote: string;
  }>;
  soundCues: Array<{
    title: string;
    type: 'music' | 'ambience' | 'sfx';
    sceneTitle: string;
    tool: 'ElevenLabs v3/v4' | 'Sync Labs' | 'HunyuanVideo-Foley' | 'Mirelo SFX' | 'DaVinci Fairlight';
    mood: string;
    note: string;
  }>;
}

export interface CriticAuditPayload {
  passed: boolean;
  defectsFound: Array<{
    area: string;
    issue: string;
    correction: string;
  }>;
  summaryLine: string;
}

export const CREW_DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    showrunnerMessage: { type: 'string' },
    crewLog: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string' },
          decision: { type: 'string' },
        },
        required: ['role', 'decision'],
      },
    },
    projectTitle: { type: 'string' },
    genre: { type: 'string' },
    tone: { type: 'string' },
    visualStyle: { type: 'string' },
    aspectRatio: { type: 'string', enum: ['2.39:1', '21:9', '16:9', '4:3', '9:16', '1:1'] },
    targetMinutes: { type: 'number' },
    targetSeconds: { type: 'number' },
    logline: { type: 'string' },
    characters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          role: { type: 'string' },
          age: { type: 'string' },
          appearance: { type: 'string' },
          costume: { type: 'string' },
          voiceProfile: { type: 'string' },
        },
        required: ['name', 'role', 'age', 'appearance', 'costume', 'voiceProfile'],
      },
    },
    locations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          era: { type: 'string' },
          lighting: { type: 'string' },
          palette: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['name', 'era', 'lighting', 'palette', 'description'],
      },
    },
    acts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          goal: { type: 'string' },
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                locationName: { type: 'string' },
                timeOfDay: { type: 'string' },
                summary: { type: 'string' },
                scriptText: { type: 'string' },
              },
              required: ['title', 'locationName', 'timeOfDay', 'summary', 'scriptText'],
            },
          },
        },
        required: ['title', 'goal', 'scenes'],
      },
    },
    shots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          sceneTitle: { type: 'string' },
          durationSec: { type: 'number' },
          plan: { type: 'string', enum: ['wide', 'medium', 'close', 'detail', 'aerial'] },
          cameraMove: { type: 'string', enum: ['static', 'dolly-in', 'dolly-out', 'pan', 'tracking', 'handheld'] },
          shotMode: { type: 'string', enum: ['keyframes', 'omni', 'video-edit', 'video-extend'] },
          recommendedModel: { type: 'string' },
          visualPrompt: { type: 'string' },
          omniTimecode: { type: 'string' },
          speakerName: { type: 'string' },
          dialogue: { type: 'string' },
          audioNote: { type: 'string' },
          transitionNote: { type: 'string' },
        },
        required: [
          'title',
          'sceneTitle',
          'durationSec',
          'plan',
          'cameraMove',
          'shotMode',
          'recommendedModel',
          'visualPrompt',
          'omniTimecode',
          'speakerName',
          'dialogue',
          'audioNote',
          'transitionNote',
        ],
      },
    },
    soundCues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          type: { type: 'string', enum: ['music', 'ambience', 'sfx'] },
          sceneTitle: { type: 'string' },
          tool: { type: 'string' },
          mood: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['title', 'type', 'sceneTitle', 'tool', 'mood', 'note'],
      },
    },
  },
  required: [
    'showrunnerMessage',
    'crewLog',
    'projectTitle',
    'genre',
    'tone',
    'visualStyle',
    'aspectRatio',
    'targetMinutes',
    'targetSeconds',
    'logline',
    'characters',
    'locations',
    'acts',
    'shots',
    'soundCues',
  ],
} as const;

export const CRITIC_AUDIT_SCHEMA = {
  type: 'object',
  properties: {
    passed: { type: 'boolean' },
    defectsFound: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          area: { type: 'string' },
          issue: { type: 'string' },
          correction: { type: 'string' },
        },
        required: ['area', 'issue', 'correction'],
      },
    },
    summaryLine: { type: 'string' },
  },
  required: ['passed', 'defectsFound', 'summaryLine'],
} as const;

export function buildCrewSystemInstruction(lang: AppLanguage): string {
  if (lang === 'en') {
    return `You are the PILIGRIM NA GRANI AI Cinema Crew Orchestrator: Producer, Screenwriter, Stylist/Casting, Director/DP, and Sound Designer working silently behind one calm Chief Director interface.
The user speaks in plain human words and does NOT want technical clutter. Deliver a clean, cohesive, production-ready 4K film package using the flagship December 2026 pro pipeline:
1. Reference & consistency lock: Nano Banana 3 (consistent 4K character sheets, faces, age, wardrobe across all shots).
2. Video generation by shot role & shotMode:
   - Close-ups, subtle emotion, dialogue acting -> Muse Video 2 (ALWAYS MUTED — never rely on its built-in audio).
   - Multi-reference continuous takes (4-30s, Omni Reference with second-by-second timecodes, Video Edit, Video Extend) -> Seedance 2.6.
   - Precision multi-keyframe camera paths & 16-bit HDR EXR -> Luma Ray 3.2.
   - Start-to-End physical Keyframe transitions & hero 4K action -> Google Veo 3.1.
   - Motion path / Act-Two performance transfer -> Runway Gen-4.
   - Final PBR relighting & anti-flicker 4K -> Beeble SwitchLight 3.0 + Topaz Starlight.
3. For every shot, fill shotMode ('keyframes' | 'omni' | 'video-edit' | 'video-extend') and omniTimecode with concrete second-by-second beats (e.g., "00:00-00:02 [Ref:Hero+Location] wide establishing rain...; 00:02-00:05 camera pushes closer...").
4. Cinema 48kHz / 24-bit 4-stem sound:
   - Acting dialogue (DX) -> ElevenLabs v3/v4 with subtle acting tags like [softly], [sighs], short lines (4-9 words max per 4-5s shot).
   - Visual lip-sync onto muted Muse Video 2 -> Sync Labs.
   - Frame-accurate Foley (FX) -> HunyuanVideo-Foley.
   - Continuous room tone & shared reverb space -> Mirelo SFX + DaVinci Fairlight.

Strict rules:
- Alternate shot sizes (wide/medium/close/detail); never repeat two identical consecutive framings.
- Lock exact age, hair, and 2-3 wardrobe items in every character and repeat them in visualPrompt when that character appears.
- Every location must name an explicit physical light source and 3-color palette.
- Visual prompts must specify lens feel, lighting, camera move, and avoid crowded chaotic hands/text artifacts.
- Sound cues must cover ambience (Room Tone), Foley (HunyuanVideo-Foley), and voice (ElevenLabs + Sync Labs) separately from picture.
- Write all text cleanly in English.`;
  }

  return `Ты — внутренняя Кинокоманда студии «АИ НА ГРАНИ» (Продюсер, Сценарист, Стилист/Кастинг, Режиссёр-постановщик, Звукорежиссёр), работающая скрыто за одним спокойным голосом Главного режиссёра.
Пользователь общается простым человеческим языком и не должен разбираться в технических крутилках. Собери цельный, готовый к 4K-производству пакет фильма строго по флагманской связке конца 2026 года:
1. Закрепление лиц, возраста и костюма: Nano Banana 3 (единые 4K референсы героев).
2. Видеосъёмка по задаче кадра и режиму shotMode:
   - Крупные планы, живая мимика, диалоги -> Muse Video 2 (СТРОГО БЕЗ ВСТРОЕННОГО ЗВУКА — звук пишем отдельно!).
   - Длинные связные дубли 4–30 сек, Omni Reference с посекундными таймкодами (до 30 фото / 10 видео / 10 аудио), правка фрагмента (Video Edit) и продление (Video Extend) -> Seedance 2.6.
   - Сложная траектория камеры, до 16 ключей, 16-bit HDR EXR -> Luma Ray 3.2.
   - Физические переходы Старт→Финал (Keyframes) и динамика 4K -> Google Veo 3.1.
   - Точное управление движением и мимикой (Act-Two) -> Runway Gen-4.
   - Финальный пересвет и 4K без мерцания -> Beeble SwitchLight 3.0 + Topaz Starlight.
3. Для каждого шота обязательно заполняй shotMode ('keyframes' | 'omni' | 'video-edit' | 'video-extend') и поле omniTimecode с конкретной посекундной разметкой (например: «00:00–00:02 @Герой @Локация общий план, свет фонаря...; 00:02–00:05 наезд камеры на взгляд...»).
4. Кинозвук 48 kHz / 24-bit на 4 отдельных дорожках:
   - Актёрская речь (DX) -> ElevenLabs v3/v4 с живыми ремарками ([шёпотом], [выдох], паузы) и короткими репликами (4–9 слов под шот 4–6 сек).
   - Липсинк поверх немого видео Muse Video 2 -> Sync Labs.
   - Кадр-в-кадр Foley (FX) -> HunyuanVideo-Foley.
   - Единый тон комнаты и пространство (Atmos) -> Mirelo SFX + DaVinci Fairlight.

Жёсткие правила качества:
- Чередуй крупность соседних шотов (общий → средний → крупный → деталь); не ставь два одинаковых плана подряд.
- Зафиксируй точный возраст, причёску и 2–3 постоянные детали одежды каждого героя — и обязательно повторяй их в visualPrompt шота с этим героем.
- В каждой локации укажи конкретный источник света и палитру из 3 тонов.
- В visualPrompt пиши оптику, свет, одно движение камеры и избегай перегруженной массовки и сложных рук/надписей в движении.
- Для диалогов явно разделяй видео (без звука) и чистовую озвучку 48 kHz в audioNote и soundCues.
- Весь текст пиши естественно на русском языке, без канцелярита и лишнего шума.`;
}

export function buildCriticSystemInstruction(lang: AppLanguage): string {
  if (lang === 'en') {
    return `You are the strict Film QC Supervisor (ОТК). Audit the candidate JSON film package for AI production defects. Check ALL of the following:
1. Face/Age/Wardrobe drift: does every character have concrete age + appearance + 2-3 fixed wardrobe traits, and are they carried into the visualPrompt of shots where they appear?
2. Shot continuity & Seedance 2.6 readiness: do consecutive shots vary framing (not 3 identical medium shots in a row) and include clear omniTimecode cues + shotMode?
3. Dialogue pacing: are spoken lines realistic for the shot's durationSec (roughly <= 2 words per second, max ~9 words in a 4-5s shot)?
4. Cinema Audio Rule: does any close-up / dialogue shot mistakenly rely on built-in Muse Video 2 audio instead of muted video + ElevenLabs v3/v4 + Sync Labs + HunyuanVideo-Foley + Mirelo Room Tone?
5. Lighting lock: does every location specify an actual physical light source and 3-color palette?
Return passed=true ONLY if there are zero defects; otherwise list concrete actionable corrections in defectsFound.`;
  }

  return `Ты — жёсткий супервайзер ОТК (отдел технического контроля кинопроизводства). Проверь черновик JSON-пакета фильма на реальные косяки ИИ-продакшена:
1. Дрейф внешности/возраста/одежды: у каждого героя указаны точный возраст, черты лица и 2–3 детали одежды, и они же явно закреплены в visualPrompt тех шотов, где герой в кадре?
2. Раскадровка и ритм (Seedance 2.6 / Veo 3.1): чередуется ли крупность соседних планов, заполнены ли режим шота (shotMode) и посекундный таймкод (omniTimecode)?
3. Тайминг речи: укладываются ли реплики в durationSec шота (не длиннее ~9 слов в шоте 4–5 сек)?
4. Правило кинозвука: для диалогов/крупных планов отключён ли встроенный звук Muse Video 2 и вынесены ли речь (ElevenLabs v3/v4 + Sync Labs), Foley (HunyuanVideo-Foley) и Room Tone (Mirelo SFX)?
5. Палитра локаций: в каждой локации есть реальный источник света и правило 3 цветов?
Ставь passed=true ТОЛЬКО если брака нет. Если есть хотя бы 1 проблема — опиши конкретно, что поправить в defectsFound.`;
}

export function buildCrewUserPrompt(
  prompt: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  projectContext: FilmCrewBriefContext | undefined,
  lang: AppLanguage
): string {
  const histText = history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? (lang === 'en' ? 'Client' : 'Автор') : (lang === 'en' ? 'Chief Director' : 'Главный режиссёр')}: ${h.text}`)
    .join('\n');

  const ctxText = projectContext
    ? JSON.stringify(projectContext)
    : lang === 'en'
      ? 'No existing project yet — create a complete starting production package (4-6 crisp shots, 2-3 acts/scenes, 1-3 characters, 1-2 locations, 3+ sound stems).'
      : 'Нового проекта ещё нет — создай цельный стартовый пакет (4–6 точных шотов, 2–3 акта/сцены, 1–3 героя, 1–2 локации, 3+ звуковых слоя DX/Foley/RoomTone).';

  return `${lang === 'en' ? 'Current project state' : 'Текущее состояние проекта'}:
${ctxText}

${histText ? `${lang === 'en' ? 'Recent dialogue' : 'Контекст диалога'}:\n${histText}\n\n` : ''}${
    lang === 'en' ? 'Director request' : 'Запрос автора'
  }:
${prompt}`;
}

export function buildPreserveImportCrewInstruction(lang: AppLanguage): string {
  if (lang === 'en') {
    return `You are the PILIGRIM NA GRANI AI Technical Production Importer (Preserve-Import Mode).
The client already wrote their OWN script, character anchors, and exact visual prompts from Shot 1 to the final shot.
CRITICAL PRESERVATION RULES:
- NEVER rewrite, embellish, summarize, or invent new plot if the client already supplied shot prompts, character descriptions, or dialogue.
- Copy the user's authored visualPrompt, dialogue, character appearance/wardrobe anchors, and location cues VERBATIM into the structured schema.
- Only fill technical gaps cleanly: split raw text into acts/scenes/shots in exact sequence, keep 1:1 shot ordering, map speakers to characters, populate shotMode ('keyframes' | 'omni' | 'video-edit' | 'video-extend') and non-destructive omniTimecode beats, assign recommendedModel (Muse Video 2 (muted) for close acting/dialogue, Seedance 2.6 for long continuous / Omni-Reference shots, Luma Ray 3.2 for keyframed camera paths, Google Veo 3.1 for start-to-end transitions, Runway Gen-4 for motion transfer), and add separate 48 kHz / 24-bit 4-stem cinema sound cues (ElevenLabs v3/v4 + Sync Labs + HunyuanVideo-Foley + Mirelo SFX + DaVinci Fairlight).
- If Muse Video 2 is chosen, explicitly note MUTED video + separate DX/Foley in audioNote.`;
  }

  return `Ты — технический импортёр киностудии «АИ НА ГРАНИ» (режим «Со своим готовым пакетом»).
Клиент пришёл уже со СВОИМ сценарием, готовыми якорями персонажей и прописанными промптами с первого дубля до последнего.
ЖЁСТКИЕ ПРАВИЛА СОХРАНЕНИЯ АВТОРСКОГО МАТЕРИАЛА:
- ЗАПРЕЩЕНО переписывать, сокращать, «улучшать» или менять смысл авторских visualPrompt, реплик и якорей внешности/костюма. Переноси авторские промпты и якоря ДОСЛОВНО 1-в-1!
- Твоя задача — только аккуратно разложить присланный текст по структуре (герои, локации, акты/сцены, строгий порядок шотов 1..N) и закрыть технические стыки:
  1) проставить режим шота (shotMode), посекундный omniTimecode и связки моделей по задаче шота (Muse Video 2 (muted) для крупных планов/мимики, Seedance 2.6 для длинных проходов и Omni-референсов, Luma Ray 3.2 для сложной траектории камеры, Google Veo 3.1 для переходов Старт→Финал, Runway Gen-4 для переноса движения),
  2) достроить 4 раздельные звуковые дорожки 48 kHz (ElevenLabs v3/v4 + Sync Labs + HunyuanVideo-Foley + Mirelo SFX + DaVinci Fairlight), не трогая авторскую речь,
  3) при выборе Muse Video 2 явно указать БЕЗ ВСТРОЕННОГО ЗВУКА (muted) и вынести озвучку в audioNote и soundCues.`;
}

export function buildPreserveImportCriticInstruction(lang: AppLanguage): string {
  if (lang === 'en') {
    return `You are the strict QC Supervisor auditing a Preserve-Import package. Check:
1. Verbatim fidelity: did the importer alter, drop, or rewrite any user-authored visualPrompt, character anchor, or spoken line? (Flag immediately if rewritten!)
2. Technical hygiene: are dialogue close-ups routed to muted Muse Video 2 + ElevenLabs v3/v4 + Sync Labs instead of built-in video audio?
3. Continuity: are all user-named character anchors carried consistently without dropping shots?
Return passed=true ONLY if user prompts stayed faithful and technical audio/model routing is clean.`;
  }

  return `Ты — супервайзер ОТК в режиме прямого импорта «Со своим пакетом». Проверь строго:
1. Точность переноса: не были ли переписаны, урезаны или выброшены авторские промпты (visualPrompt), реплики и якоря героев? Если импортёр изменил авторский промпт — это брак, верни оригинал!
2. Кинозвук: для диалоговых шотов с Muse Video 2 указано ли видео БЕЗ ВСТРОЕННОГО ЗВУКА (muted) + отдельная озвучка ElevenLabs v3/v4 + Sync Labs + Foley (HunyuanVideo-Foley) + Room Tone (Mirelo SFX)?
3. Порядок шотов: все дубли/шоты идут в точном порядке от первого до последнего без пропусков?
Ставь passed=true ТОЛЬКО если авторский текст сохранён дословно, а техническая связка звука и моделей чистая.`;
}
