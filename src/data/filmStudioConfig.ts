import type { AppLanguage } from '../types/piligrim';
import type {
  CameraHeight,
  CameraLensMm,
  CameraMove,
  CutTransitionType,
  FilmAct,
  FilmAspectRatio,
  FilmProject,
  FilmShot,
  FilmStepId,
  ResolutionTarget,
  ShotColorGrade,
  ShotPlan,
  ShotProductionMode,
  ShotStatus,
  StudioMode,
  TransitionStyle,
  VoiceActorId,
} from '../types/filmStudio';

export interface StudioStepMeta {
  id: FilmStepId;
  index: string;
  labelRu: string;
  labelEn: string;
  hintRu: string;
  hintEn: string;
}

export const ALL_STUDIO_STEPS: StudioStepMeta[] = [
  {
    id: 'idea',
    index: '01',
    labelRu: 'Идея и мир',
    labelEn: 'Concept & World',
    hintRu: 'Опишите историю целиком: герой, конфликт, эпоха, атмосфера, тон и финальный смысл — на этом строится вся библия фильма.',
    hintEn: 'Write the complete premise: protagonist, conflict, era, atmosphere, tone, and ending arc — the foundation of the film bible.',
  },
  {
    id: 'script',
    index: '02',
    labelRu: 'Сценарий и акты',
    labelEn: 'Script & Acts',
    hintRu: 'Полноценная структура по актам и сценам: экспозиция, поворотные точки, подтекст, диалоги и физическое действие.',
    hintEn: 'Full act-and-scene screenplay structure: setup, turning points, subtext, dialogue, and physical blocking.',
  },
  {
    id: 'cast',
    index: '03',
    labelRu: 'Герои и референсы',
    labelEn: 'Cast & References',
    hintRu: 'Карточки персонажей, внешность, одежда, возраст, мотивы и референсы — чтобы лица и характер не менялись между сценами.',
    hintEn: 'Character sheets, age, wardrobe anchors, psychology, and photo references for identity lock across every cut.',
  },
  {
    id: 'lookbook',
    index: '04',
    labelRu: 'Локации и стиль',
    labelEn: 'Locations & Look',
    hintRu: 'Локации, оптика, источники света, фактуры и цветовая палитра — единый визуальный язык для всех сцен.',
    hintEn: 'Sets, lenses, practical light sources, textures, and color palette — one cohesive visual language across every scene.',
  },
  {
    id: 'storyboard',
    index: '05',
    labelRu: 'Раскадровка',
    labelEn: 'Storyboard',
    hintRu: 'Последовательный лист шотов с крупностью, движением камеры, длительностью и подбором подходящей модели под каждый кадр.',
    hintEn: 'Ordered shot list with framing, camera move, duration, and model routing matched to each shot.',
  },
  {
    id: 'frame2frame',
    index: '06',
    labelRu: 'Кадр → Кадр',
    labelEn: 'Frame → Frame',
    hintRu: 'Управляемые переходы между начальным и финальным кадром с точной траекторией камеры и физикой движения.',
    hintEn: 'Controlled keyframe transitions between start and end frames with explicit camera path and motion physics.',
  },
  {
    id: 'audio',
    index: '07',
    labelRu: 'Звук и голоса',
    labelEn: 'Sound & Voice',
    hintRu: 'Раздельное производство звука 48 kHz: чистая речь (DX), синхрон губ, Foley-эффекты, атмосфера и музыка.',
    hintEn: 'Discrete 48 kHz audio pipeline: clean dialogue (DX), lip-sync, Foley FX, room tone, and score.',
  },
  {
    id: 'timeline',
    index: '08',
    labelRu: 'Монтаж',
    labelEn: 'Timeline',
    hintRu: 'Порядок планов, ритм склеек, выравнивание света, очистка мерцания и подготовка к финальному 4K-мастеру.',
    hintEn: 'Shot order, cut pacing, relighting, deflicker, and preparation for final 4K mastering.',
  },
  {
    id: 'export',
    index: '09',
    labelRu: 'Экспорт и ОТК',
    labelEn: 'Export & QC',
    hintRu: 'Финальный контроль качества, библия производства (.txt) и пакет проекта (.json / OpenTimelineIO) для монтажа.',
    hintEn: 'Final quality check, production bible (.txt), and project package (.json / OpenTimelineIO) for finishing.',
  },
];

export function getStepsForMode(mode: StudioMode): StudioStepMeta[] {
  if (mode === 'photo') {
    return ALL_STUDIO_STEPS.filter((s) => ['idea', 'lookbook', 'export'].includes(s.id));
  }
  if (mode === 'frame2frame') {
    return ALL_STUDIO_STEPS.filter((s) =>
      ['frame2frame', 'audio', 'timeline', 'export'].includes(s.id)
    );
  }
  if (mode === 'short') {
    return ALL_STUDIO_STEPS.filter((s) =>
      ['idea', 'script', 'cast', 'storyboard', 'frame2frame', 'audio', 'timeline', 'export'].includes(
        s.id
      )
    );
  }
  return ALL_STUDIO_STEPS;
}

export const SHOT_PLAN_LABELS: Record<ShotPlan, { ru: string; en: string }> = {
  wide: { ru: 'Вся сцена (общий)', en: 'Wide' },
  medium: { ru: 'По пояс (средний)', en: 'Medium' },
  close: { ru: 'Лицо (крупный)', en: 'Close-up' },
  detail: { ru: 'Деталь', en: 'Detail' },
  aerial: { ru: 'Сверху (с воздуха)', en: 'Aerial' },
};

export const CAMERA_MOVE_LABELS: Record<CameraMove, { ru: string; en: string }> = {
  static: { ru: 'Камера стоит', en: 'Static' },
  'dolly-in': { ru: 'Подъезжает ближе', en: 'Dolly in' },
  'dolly-out': { ru: 'Отъезжает назад', en: 'Dolly out' },
  pan: { ru: 'Поворот в сторону', en: 'Pan' },
  tracking: { ru: 'Идёт за героем', en: 'Tracking' },
  handheld: { ru: 'Живая съёмка с руки', en: 'Handheld' },
};

export const TRANSITION_STYLE_LABELS: Record<TransitionStyle, { ru: string; en: string }> = {
  smooth: { ru: 'Плавный переход', en: 'Smooth morph' },
  'dolly-in': { ru: 'Наезд камеры', en: 'Camera push' },
  pan: { ru: 'Проезд вбок', en: 'Lateral glide' },
  dynamic: { ru: 'Динамичный', en: 'Dynamic' },
  gentle: { ru: 'Медленное дыхание', en: 'Slow drift' },
};

export const SHOT_MODE_LABELS: Record<ShotProductionMode, { ru: string; en: string }> = {
  omni: { ru: 'Omni-таймкод (Seedance 2.6)', en: 'Omni Ref (Seedance 2.6)' },
  keyframes: { ru: 'Ключи (Кадр 1 → 2)', en: 'Keyframes (Start → End)' },
  'video-edit': { ru: 'Правка фрагмента (4–30с)', en: 'Video Edit (4–30s)' },
  'video-extend': { ru: 'Продление сцены', en: 'Video Extend' },
};

export const VOICE_ACTOR_OPTIONS: Array<{ id: VoiceActorId; ru: string; en: string }> = [
  { id: 'Charon', ru: 'Харон — глубокий баритон', en: 'Charon — deep grounded baritone' },
  { id: 'Kore', ru: 'Кора — тёплое драматическое меццо', en: 'Kore — warm dramatic mezzo' },
  { id: 'Fenrir', ru: 'Фенрир — напряжённый низкий', en: 'Fenrir — intense low timbre' },
  { id: 'Puck', ru: 'Пак — живой, лёгкий', en: 'Puck — bright natural voice' },
  { id: 'Zephyr', ru: 'Зефир — мягкий доверительный', en: 'Zephyr — calm intimate voice' },
];

export const RESOLUTION_OPTIONS: ResolutionTarget[] = ['720p', '1080p', '4K'];

export const SHOT_STATUS_LABELS: Record<ShotStatus, { ru: string; en: string }> = {
  idea: { ru: 'Задумка', en: 'Idea' },
  keyframe: { ru: 'Фото готовы', en: 'Frames ready' },
  video: { ru: 'Видео готово', en: 'Motion ready' },
  audio: { ru: 'Озвучено', en: 'Voiced' },
  timeline: { ru: 'В монтаже', en: 'In cut' },
};

export const CAMERA_HEIGHT_LABELS: Record<CameraHeight, { ru: string; en: string }> = {
  low: { ru: 'Снизу вверх', en: 'Low angle' },
  eye: { ru: 'Уровень глаз', en: 'Eye level' },
  high: { ru: 'Сверху вниз', en: 'High angle' },
  'birds-eye': { ru: 'Птичий полёт', en: 'Bird’s eye' },
};

export const CAMERA_LENS_OPTIONS: Array<{ mm: CameraLensMm; ru: string; en: string }> = [
  { mm: 24, ru: '24 мм · Широкий', en: '24mm · Wide' },
  { mm: 35, ru: '35 мм · Кино', en: '35mm · Classic' },
  { mm: 50, ru: '50 мм · Взгляд', en: '50mm · Natural' },
  { mm: 85, ru: '85 мм · Портрет', en: '85mm · Portrait' },
  { mm: 135, ru: '135 мм · Теле', en: '135mm · Tele' },
];

export const CUT_TRANSITION_LABELS: Record<CutTransitionType, { ru: string; en: string }> = {
  cut: { ru: 'Прямая склейка', en: 'Hard cut' },
  crossfade: { ru: 'Наплыв', en: 'Crossfade' },
  'fade-black': { ru: 'Через чёрный', en: 'Fade black' },
  whip: { ru: 'Хлёсткий сдвиг', en: 'Whip pan' },
  'j-cut': { ru: 'J-cut (звук раньше)', en: 'J-cut (audio lead)' },
  'l-cut': { ru: 'L-cut (звук дальше)', en: 'L-cut (audio trail)' },
};

export const COLOR_GRADE_LABELS: Record<ShotColorGrade, { ru: string; en: string }> = {
  natural: { ru: 'Натуральный', en: 'Natural' },
  'warm-gold': { ru: 'Тёплое золото', en: 'Warm gold' },
  noir: { ru: 'Нуар (ч/б)', en: 'Noir B&W' },
  'teal-orange': { ru: 'Киноконтраст', en: 'Teal & Amber' },
  dawn: { ru: 'Мягкий рассвет', en: 'Soft dawn' },
};

export function getColorGradeFilter(grade?: ShotColorGrade): string {
  switch (grade) {
    case 'warm-gold':
      return 'sepia(0.22) saturate(1.18) contrast(1.06)';
    case 'noir':
      return 'grayscale(1) contrast(1.22) brightness(0.96)';
    case 'teal-orange':
      return 'contrast(1.15) saturate(1.12) hue-rotate(-6deg)';
    case 'dawn':
      return 'brightness(1.07) saturate(0.92) sepia(0.12)';
    case 'natural':
    default:
      return 'none';
  }
}

export function createNextEpisodeProject(source: FilmProject, lang: AppLanguage): FilmProject {
  const isEn = lang === 'en';
  const prevEp = source.seriesBible?.episodeNumber ?? 1;
  const nextEp = prevEp + 1;
  const baseTitle = source.title.replace(/\s*(?:·|—|-)?\s*(?:Серия|Episode|Ep\.?)\s*\d+$/i, '').trim();
  const prevSummary = source.logline.trim() || source.acts.flatMap((a) => a.scenes.map((s) => s.title)).slice(0, 3).join(', ');
  const prevRecap = source.seriesBible?.recap?.trim();
  const recap = prevRecap
    ? `${prevRecap}\n${isEn ? `Episode ${prevEp}` : `Серия ${prevEp}`}: ${prevSummary}`
    : `${isEn ? `Episode ${prevEp}` : `Серия ${prevEp}`}: ${prevSummary}`;

  const draft: FilmProject = {
    id: makeId('prj'),
    mode: source.mode === 'photo' || source.mode === 'frame2frame' ? 'short' : source.mode,
    title: `${baseTitle || (isEn ? 'Series' : 'Сериал')} · ${isEn ? `Ep. ${nextEp}` : `Серия ${nextEp}`}`,
    logline: '',
    genre: source.genre,
    targetMinutes: source.targetMinutes,
    targetSeconds: source.targetSeconds,
    aspectRatio: source.aspectRatio,
    resolution: source.resolution,
    visualStyle: source.visualStyle,
    tone: source.tone,
    activeStep: 'idea',
    updatedAt: new Date().toISOString(),
    seriesBible: {
      episodeNumber: nextEp,
      seasonLabel: source.seriesBible?.seasonLabel ?? (isEn ? 'Season 1' : 'Сезон 1'),
      recap: recap.slice(0, 1200),
      pinnedNotes: [...(source.seriesBible?.pinnedNotes ?? [])],
    },
    characters: source.characters.map((c) => ({ ...c })),
    locations: source.locations.map((l) => ({ ...l })),
    acts: [],
    shots: [],
    soundCues: [],
  };
  draft.acts = generateStructuredActs(draft, lang);
  const firstAct = draft.acts[0];
  const firstScene = firstAct?.scenes[0];
  if (firstAct && firstScene) {
    draft.shots = generateShotsForScene(draft, firstAct.id, firstScene.id, lang).slice(0, 2);
  }
  return draft;
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function detectStudioIntent(input: string): StudioMode {
  const lower = input.toLowerCase();
  if (/кадр в кадр|два фото|две фото|оживи|из фото|переход|frame to frame|morph/.test(lower)) {
    return 'frame2frame';
  }
  if (
    /фото|постер|обложк|картинк|референс|портрет|афиш|photo|poster|still|reference/.test(lower) &&
    !/фильм|сериал|час|ролик|тизер|трейлер|клип|сценари|film|movie|series|teaser|trailer/.test(lower)
  ) {
    return 'photo';
  }
  if (
    /тизер|трейлер|триллер|клип|ролик|15|30|60|сек|коротк|teaser|trailer|clip|short|reel/.test(lower) &&
    !/полн|метр|сериал|час|90|120|feature|hour/.test(lower)
  ) {
    return 'short';
  }
  return 'film';
}

export function formatRuntimeSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Generates a real, scaled 3-Act Hollywood-style outline (8 sequences for feature films)
 * with realistic minute allocations so anyone can go from 1 sentence to a structured movie in 1 click.
 */
export function generateStructuredActs(project: FilmProject, lang: AppLanguage): FilmAct[] {
  const isEn = lang === 'en';
  const locId = project.locations[0]?.id ?? '';
  const ideaSnippet = project.logline.trim() || project.title.trim();

  if (project.mode === 'short') {
    const actId = makeId('act');
    return [
      {
        id: actId,
        title: isEn ? 'Short Story Arc' : 'План ролика',
        goal: isEn
          ? 'Instant hook, tension build, and memorable final image.'
          : 'Мгновенная зацепка, нарастание и запоминающийся финал.',
        scenes: [
          {
            id: makeId('scn'),
            title: isEn ? '01. Hook (first 5 sec)' : '01. Зацепка (первые 5 сек)',
            locationId: locId,
            timeOfDay: isEn ? 'Dusk' : 'Сумерки',
            summary: ideaSnippet,
            scriptText: ideaSnippet
              ? `${ideaSnippet} — начинается с неожиданной детали, притягивающей взгляд.`
              : isEn
                ? 'Striking opening image that raises one immediate question.'
                : 'Сильный первый кадр, который сразу рождает вопрос у зрителя.',
          },
          {
            id: makeId('scn'),
            title: isEn ? '02. Escalation' : '02. Разгон и напряжение',
            locationId: locId,
            timeOfDay: isEn ? 'Night' : 'Ночь',
            summary: '',
            scriptText: isEn
              ? 'Fast rhythm, rising sound, closer faces and decisive movement.'
              : 'Ускоряется ритм, музыка нарастает, планы становятся крупнее.',
          },
          {
            id: makeId('scn'),
            title: isEn ? '03. Final Hit & Title' : '03. Финальный аккорд и титр',
            locationId: locId,
            timeOfDay: isEn ? 'Dawn' : 'Рассвет',
            summary: '',
            scriptText: isEn
              ? 'Sudden quiet moment, lasting hero frame, and title reveal.'
              : 'Резкая тишина, выразительный финальный кадр и название.',
          },
        ],
      },
    ];
  }

  // Feature film scaled to targetMinutes (e.g., 20, 60, 90, 120 min)
  const totalMin = Math.max(15, project.targetMinutes || 90);
  const a1 = Math.round(totalMin * 0.25);
  const a2 = Math.round(totalMin * 0.5);
  const a3 = Math.max(5, totalMin - a1 - a2);

  return [
    {
      id: makeId('act'),
      title: isEn ? `Act I — The Beginning (${a1} min)` : `Акт I — Завязка (${a1} мин)`,
      goal: isEn
        ? 'Introduce the hero, their ordinary world, and the event that starts the journey.'
        : 'Познакомить с героем, показать его мир и событие, после которого нельзя жить по-старому.',
      scenes: [
        {
          id: makeId('scn'),
          title: isEn ? '1. Opening Image' : '1. Первый образ фильма',
          locationId: locId,
          timeOfDay: isEn ? 'Dawn' : 'Рассвет',
          minutesEstimate: Math.max(2, Math.round(a1 * 0.2)),
          summary: ideaSnippet,
          scriptText: ideaSnippet
            ? `${ideaSnippet}. Камера медленно открывает атмосферу мира.`
            : isEn
              ? 'Show the mood and core world of the film in silence.'
              : 'Показываем атмосферу мира без лишних слов.',
        },
        {
          id: makeId('scn'),
          title: isEn ? '2. The Call / Inciting Event' : '2. Событие, которое всё меняет',
          locationId: locId,
          timeOfDay: isEn ? 'Day' : 'День',
          minutesEstimate: Math.max(3, Math.round(a1 * 0.4)),
          summary: '',
          scriptText: isEn
            ? 'An unexpected message, encounter, or loss forces the hero to act.'
            : 'Неожиданное известие, встреча или испытание вырывает героя из привычной жизни.',
        },
        {
          id: makeId('scn'),
          title: isEn ? '3. Crossing the Threshold' : '3. Решение идти в путь',
          locationId: locId,
          timeOfDay: isEn ? 'Evening' : 'Вечер',
          minutesEstimate: Math.max(3, Math.round(a1 * 0.4)),
          summary: '',
          scriptText: isEn
            ? 'The hero makes a clear choice and leaves the safe zone behind.'
            : 'Герой принимает решение и делает первый шаг в неизвестность.',
        },
      ],
    },
    {
      id: makeId('act'),
      title: isEn ? `Act II — The Journey & Crisis (${a2} min)` : `Акт II — Испытания и поворот (${a2} мин)`,
      goal: isEn
        ? 'Allies, escalating obstacles, midpoint revelation, and the darkest hour.'
        : 'Союзники, всё более трудные препятствия, большой поворот в середине и момент кризиса.',
      scenes: [
        {
          id: makeId('scn'),
          title: isEn ? '4. First Trials & Allies' : '4. Первые трудности и союзники',
          locationId: locId,
          timeOfDay: isEn ? 'Day' : 'День',
          minutesEstimate: Math.max(4, Math.round(a2 * 0.25)),
          summary: '',
          scriptText: isEn
            ? 'The hero tests new rules, meets companions, and faces early failures.'
            : 'Герой сталкивается с первыми препятствиями и встречает тех, кто поможет или предаст.',
        },
        {
          id: makeId('scn'),
          title: isEn ? '5. Midpoint Turn' : '5. Главный поворот середины',
          locationId: locId,
          timeOfDay: isEn ? 'Night' : 'Ночь',
          minutesEstimate: Math.max(4, Math.round(a2 * 0.25)),
          summary: '',
          scriptText: isEn
            ? 'A major truth is revealed — the stakes suddenly double.'
            : 'Раскрывается правда, которая меняет понимание всей истории — ставки удваиваются.',
        },
        {
          id: makeId('scn'),
          title: isEn ? '6. Pressure & Loss' : '6. Давление и потеря',
          locationId: locId,
          timeOfDay: isEn ? 'Storm / Dusk' : 'Ненастье / Сумерки',
          minutesEstimate: Math.max(4, Math.round(a2 * 0.25)),
          summary: '',
          scriptText: isEn
            ? 'The plan collapses and the hero confronts their deepest weakness.'
            : 'План рушится — герой остаётся один на один со своим главным страхом.',
        },
        {
          id: makeId('scn'),
          title: isEn ? '7. Quiet Awakening' : '7. Тишина перед выбором',
          locationId: locId,
          timeOfDay: isEn ? 'Night' : 'Ночь',
          minutesEstimate: Math.max(3, Math.round(a2 * 0.25)),
          summary: '',
          scriptText: isEn
            ? 'One honest conversation sparks the resolve to finish the journey.'
            : 'Короткий честный разговор даёт герою силы идти до конца.',
        },
      ],
    },
    {
      id: makeId('act'),
      title: isEn ? `Act III — Climax & Finale (${a3} min)` : `Акт III — Кульминация и финал (${a3} мин)`,
      goal: isEn
        ? 'Final decisive test, emotional payoff, and closing image.'
        : 'Решающий момент, цена победы и сильный финальный образ.',
      scenes: [
        {
          id: makeId('scn'),
          title: isEn ? '8. The Climax' : '8. Главная кульминация',
          locationId: locId,
          timeOfDay: isEn ? 'Night / Dawn' : 'Ночь / Рассвет',
          minutesEstimate: Math.max(4, Math.round(a3 * 0.6)),
          summary: '',
          scriptText: isEn
            ? 'Everything converges in the final confrontation and the hero’s defining choice.'
            : 'Все линии истории сходятся в одной точке — герой совершает главный поступок.',
        },
        {
          id: makeId('scn'),
          title: isEn ? '9. Closing Image' : '9. Финальный образ',
          locationId: locId,
          timeOfDay: isEn ? 'Morning' : 'Утро',
          minutesEstimate: Math.max(2, Math.round(a3 * 0.4)),
          summary: '',
          scriptText: isEn
            ? 'Mirror the opening scene to show how deeply the hero and world have changed.'
            : 'Рифма с первым кадром фильма: зритель ясно видит, как изменился герой.',
        },
      ],
    },
  ];
}

/**
 * Turns a single scene into a crisp 4-shot sequence in 1 click.
 */
export function generateShotsForScene(
  project: FilmProject,
  actId: string,
  sceneId: string,
  lang: AppLanguage
): FilmShot[] {
  const isEn = lang === 'en';
  const scene = project.acts
    .find((a) => a.id === actId)
    ?.scenes.find((s) => s.id === sceneId);
  const hero = project.characters[0];
  const baseText = scene?.scriptText?.trim() || scene?.summary?.trim() || project.logline.trim();
  const shortLabel = scene?.title?.slice(0, 26) || (isEn ? 'Scene' : 'Сцена');

  return [
    {
      id: makeId('sht'),
      actId,
      sceneId,
      title: `${shortLabel} · 1. ${isEn ? 'Establishing' : 'Вся сцена'}`,
      durationSec: 5,
      plan: 'wide',
      cameraMove: 'dolly-in',
      shotMode: 'omni',
      recommendedModel: 'Seedance 2.6',
      visualPrompt: baseText
        ? `${baseText}`
        : isEn
          ? 'Wide view establishing the place, light, and mood.'
          : 'Общий вид: знакомимся с местом, светом и настроением сцены.',
      omniTimecode: isEn
        ? `00:00-00:02 [Ref:Set] Wide establishing frame, natural lighting · 00:02-00:05 Gentle dolly-in`
        : `00:00–00:02 @Локация общий план, физический свет · 00:02–00:05 плавный наезд камеры`,
      dialogue: '',
      speakerId: hero?.id ?? '',
      audioNote: isEn ? 'Continuous Room Tone (Mirelo SFX)' : 'Единый фон места / Room Tone (Mirelo SFX)',
      status: 'idea',
    },
    {
      id: makeId('sht'),
      actId,
      sceneId,
      title: `${shortLabel} · 2. ${isEn ? 'Action' : 'Действие'}`,
      durationSec: 5,
      plan: 'medium',
      cameraMove: 'tracking',
      recommendedModel: 'Luma Ray 3.2',
      visualPrompt: isEn
        ? `${hero?.name || 'Hero'} enters the frame and moves purposefully through the scene.`
        : `${hero?.name || 'Герой'} появляется в кадре и начинает главное действие сцены.`,
      dialogue: '',
      speakerId: hero?.id ?? '',
      audioNote: isEn ? 'Frame-accurate Foley (HunyuanVideo-Foley)' : 'Кадр-в-кадр Foley движения (HunyuanVideo-Foley)',
      status: 'idea',
    },
    {
      id: makeId('sht'),
      actId,
      sceneId,
      title: `${shortLabel} · 3. ${isEn ? 'Emotion' : 'Эмоция (лицо)'}`,
      durationSec: 4,
      plan: 'close',
      cameraMove: 'static',
      recommendedModel: 'Muse Video 2 (muted)',
      visualPrompt: isEn
        ? `Close-up on ${hero?.name || 'the hero'} reacting — subtle emotion in eyes and breathing.`
        : `Крупный план лица: ${hero?.name || 'герой'} реагирует на происходящее.`,
      dialogue: '',
      speakerId: hero?.id ?? '',
      audioNote: isEn ? 'Muted video + ElevenLabs v3/v4 + Sync Labs' : 'Видео без звука + голос ElevenLabs v3/v4 + Sync Labs',
      status: 'idea',
    },
    {
      id: makeId('sht'),
      actId,
      sceneId,
      title: `${shortLabel} · 4. ${isEn ? 'Turn' : 'Деталь / переход'}`,
      durationSec: 4,
      plan: 'detail',
      cameraMove: 'pan',
      recommendedModel: 'Google Veo 3.1',
      visualPrompt: isEn
        ? 'Meaningful detail that leads the eye naturally into the next scene.'
        : 'Выразительная деталь, которая плавно переводит зрителя в следующую сцену.',
      dialogue: '',
      speakerId: '',
      audioNote: isEn ? 'Shared reverb bridge (DaVinci Fairlight)' : 'Звуковой переход и общий объём (DaVinci Fairlight)',
      status: 'idea',
    },
  ];
}

export function createProjectSkeleton(
  mode: StudioMode,
  rawIdea: string,
  lang: AppLanguage
): FilmProject {
  const isEn = lang === 'en';
  const trimmed = rawIdea.trim();
  const titleFromIdea = trimmed
    ? trimmed.split(/[.!?\n]/)[0].trim().slice(0, 48)
    : mode === 'photo'
      ? isEn
        ? 'New Frame'
        : 'Новый кадр'
      : mode === 'frame2frame'
        ? isEn
          ? 'Frame to Frame Clip'
          : 'Видео из двух фото'
        : mode === 'short'
          ? isEn
            ? 'New Short Video'
            : 'Новый ролик'
          : isEn
            ? 'New Feature Film'
            : 'Новый фильм';

  const now = new Date().toISOString();
  const actId = makeId('act');
  const sceneId = makeId('scn');
  const locId = makeId('loc');
  const heroId = makeId('chr');

  if (mode === 'frame2frame') {
    return {
      id: makeId('prj'),
      mode: 'frame2frame',
      title: titleFromIdea,
      logline: trimmed,
      genre: isEn ? 'Frame → Frame' : 'Кадр → Кадр',
      targetMinutes: 0,
      targetSeconds: 5,
      aspectRatio: '16:9',
      visualStyle: isEn ? 'Smooth natural motion between uploaded frames' : 'Плавное живое движение между вашими фото',
      tone: isEn ? 'Natural' : 'Естественный',
      activeStep: 'frame2frame',
      updatedAt: now,
      acts: [
        {
          id: actId,
          title: isEn ? 'Clip' : 'Ролик',
          goal: '',
          scenes: [
            {
              id: sceneId,
              title: isEn ? 'Transition Shot' : 'Переход между фото',
              locationId: locId,
              timeOfDay: isEn ? 'Day' : 'День',
              summary: trimmed,
              scriptText: trimmed,
            },
          ],
        },
      ],
      characters: [],
      locations: [],
      shots: [
        {
          id: makeId('sht'),
          actId,
          sceneId,
          title: isEn ? 'Transition 1' : 'Переход 1',
          durationSec: 5,
          plan: 'medium',
          cameraMove: 'dolly-in',
          visualPrompt: trimmed,
          dialogue: '',
          speakerId: '',
          audioNote: '',
          transitionStyle: 'smooth',
          transitionNote: trimmed,
          status: 'idea',
        },
      ],
      soundCues: [],
    };
  }

  if (mode === 'photo') {
    return {
      id: makeId('prj'),
      mode: 'photo',
      title: titleFromIdea,
      logline: trimmed,
      genre: isEn ? 'Poster / Reference' : 'Постер / Референс',
      targetMinutes: 0,
      targetSeconds: 0,
      aspectRatio: '16:9',
      visualStyle: isEn ? 'Soft cinematic light, 35mm texture' : 'Мягкий кино-свет, живая фактура 35 мм',
      tone: isEn ? 'Atmospheric' : 'Атмосферный',
      activeStep: 'idea',
      updatedAt: now,
      acts: [
        {
          id: actId,
          title: isEn ? 'Frame Sheet' : 'Кадр',
          goal: '',
          scenes: [
            {
              id: sceneId,
              title: isEn ? 'Main Frame' : 'Главный кадр',
              locationId: locId,
              timeOfDay: isEn ? 'Golden hour' : 'Золотой час',
              summary: trimmed,
              scriptText: trimmed,
            },
          ],
        },
      ],
      characters: [],
      locations: [
        {
          id: locId,
          name: isEn ? 'Main Setting' : 'Основная локация',
          era: isEn ? 'Contemporary' : 'Современность',
          lighting: isEn ? 'Soft warm light' : 'Мягкий тёплый свет',
          palette: isEn ? 'Warm ivory & deep shadows' : 'Тёплый свет и глубокие тени',
          description: '',
        },
      ],
      shots: [
        {
          id: makeId('sht'),
          actId,
          sceneId,
          title: isEn ? 'Main Frame' : 'Главный кадр',
          durationSec: 4,
          plan: 'wide',
          cameraMove: 'static',
          visualPrompt: trimmed,
          dialogue: '',
          speakerId: '',
          audioNote: '',
          status: 'idea',
        },
      ],
      soundCues: [],
    };
  }

  const isShort = mode === 'short';
  const baseProject: FilmProject = {
    id: makeId('prj'),
    mode,
    title: titleFromIdea,
    logline: trimmed,
    genre: isShort ? (isEn ? 'Teaser / Thriller' : 'Тизер / Триллер') : isEn ? 'Drama' : 'Драма',
    targetMinutes: isShort ? 0 : 90,
    targetSeconds: isShort ? 30 : 90 * 60,
    aspectRatio: isShort ? '16:9' : '2.39:1',
    resolution: '4K',
    visualStyle: isEn
      ? 'Realistic cinema look, warm highlights, calm shadows'
      : 'Настоящее кино, живой свет, благородные тени',
    tone: isShort ? (isEn ? 'Intense' : 'Напряжённый') : isEn ? 'Deep & human' : 'Глубокий и живой',
    activeStep: 'idea',
    updatedAt: now,
    acts: [],
    characters: [
      {
        id: heroId,
        name: isEn ? 'Main Hero' : 'Главный герой',
        role: isEn ? 'Lead' : 'Главная роль',
        age: '',
        appearance: '',
        costume: '',
        voiceProfile: isEn ? 'Warm, calm voice' : 'Спокойный, живой голос',
        voiceActor: 'Charon',
        notes: '',
      },
    ],
    locations: [
      {
        id: locId,
        name: isEn ? 'Starting Place' : 'Первое место действия',
        era: isEn ? 'Contemporary' : 'Современность',
        lighting: isEn ? 'Natural dawn light' : 'Естественный утренний свет',
        palette: isEn ? 'Deep obsidian & champagne gold' : 'Глубокие тени и тёплый золотой свет',
        description: '',
      },
    ],
    shots: [],
    soundCues: [],
  };

  baseProject.acts = generateStructuredActs(baseProject, lang);
  const firstAct = baseProject.acts[0];
  const firstScene = firstAct?.scenes[0];
  if (firstAct && firstScene) {
    baseProject.shots = generateShotsForScene(baseProject, firstAct.id, firstScene.id, lang).slice(
      0,
      isShort ? 3 : 2
    );
  }
  baseProject.soundCues = [
    {
      id: makeId('snd'),
      title: isEn ? 'Room Tone & Acoustic Space' : 'Тон комнаты и пространство (Atmos)',
      type: 'ambience',
      sceneId: firstScene?.id ?? '',
      tool: 'Mirelo SFX + DaVinci Fairlight',
      mood: isShort ? (isEn ? 'Tight night air' : 'Живой воздух и тишина перед бурей') : isEn ? 'Natural room atmosphere' : 'Живое пространство и мягкий ветер',
      note: isEn ? 'Continuous 48kHz base layer across all cuts.' : 'Непрерывная дорожка 48 kHz поверх всех склеек.',
    },
  ];
  return baseProject;
}

export function getAspectClass(ratio: FilmAspectRatio): string {
  switch (ratio) {
    case '2.39:1':
      return 'aspect-[239/100]';
    case '21:9':
      return 'aspect-[21/9]';
    case '4:3':
      return 'aspect-[4/3] max-h-[320px] mx-auto';
    case '9:16':
      return 'aspect-[9/16] max-h-[340px] mx-auto';
    case '1:1':
      return 'aspect-square max-h-[300px] mx-auto';
    case '16:9':
    default:
      return 'aspect-video';
  }
}

export function buildFilmBibleText(project: FilmProject, lang: AppLanguage): string {
  const isEn = lang === 'en';
  const lines: string[] = [];
  lines.push(`${project.title.toUpperCase()}`);
  lines.push(
    `${project.genre} · ${project.aspectRatio} · ${
      project.mode === 'film'
        ? `${project.targetMinutes} ${isEn ? 'min' : 'мин'}`
        : project.mode === 'short' || project.mode === 'frame2frame'
          ? `${project.targetSeconds} ${isEn ? 'sec' : 'сек'}`
          : isEn
            ? 'Frame / Poster'
            : 'Кадр / Постер'
    }`
  );
  if (project.logline) lines.push(`\n${isEn ? 'Idea' : 'Идея'}: ${project.logline}`);
  if (project.visualStyle) lines.push(`${isEn ? 'Style' : 'Стиль'}: ${project.visualStyle}`);

  if (project.characters.length) {
    lines.push(`\n=== ${isEn ? 'CHARACTER LOCKS (Nano Banana Pro)' : 'ГЕРОИ И ФИКСАЦИЯ ОБРАЗА (Nano Banana Pro)'} ===`);
    project.characters.forEach((c) => {
      const agePart = c.age ? `, ${c.age}` : '';
      lines.push(`- ${c.name}${agePart} (${c.role}${c.avatarDataUrl ? ' · фото загружено' : ''})`);
      if (c.appearance) lines.push(`  ${isEn ? 'Look' : 'Внешность'}: ${c.appearance}`);
      if (c.costume) lines.push(`  ${isEn ? 'Wardrobe' : 'Костюм'}: ${c.costume}`);
      if (c.voiceProfile) lines.push(`  ${isEn ? 'Voice (DX)' : 'Голос (DX)'}: ${c.voiceProfile}`);
    });
  }

  if (project.locations.length) {
    lines.push(`\n=== ${isEn ? 'LOCATIONS & LIGHTING' : 'ЛОКАЦИИ И СВЕТ'} ===`);
    project.locations.forEach((l) => {
      lines.push(`- ${l.name} (${l.era})`);
      if (l.lighting) lines.push(`  ${isEn ? 'Light' : 'Свет'}: ${l.lighting}`);
      if (l.palette) lines.push(`  ${isEn ? 'Palette' : 'Палитра'}: ${l.palette}`);
      if (l.description) lines.push(`  ${l.description}`);
    });
  }

  lines.push(`\n=== ${isEn ? 'SCRIPT & ACTS' : 'СЦЕНАРИЙ И АКТЫ'} ===`);
  project.acts.forEach((act) => {
    lines.push(`\n${act.title}`);
    if (act.goal) lines.push(`  ${act.goal}`);
    act.scenes.forEach((sc) => {
      lines.push(`  * ${sc.title} [${sc.timeOfDay}${sc.minutesEstimate ? ` · ~${sc.minutesEstimate} мин` : ''}]`);
      if (sc.scriptText || sc.summary) lines.push(`    ${sc.scriptText || sc.summary}`);
    });
  });

  lines.push(`\n=== ${isEn ? 'SHOTS & MODEL ROUTING' : 'РАСКАДРОВКА И РОУТИНГ МОДЕЛЕЙ'} ===`);
  project.shots.forEach((sh, i) => {
    const modelTag = sh.recommendedModel ? ` · ${sh.recommendedModel}` : '';
    lines.push(
      `${String(i + 1).padStart(3, '0')}. ${sh.title} (${sh.durationSec}s · ${sh.plan} · ${sh.cameraMove}${modelTag})`
    );
    if (sh.startFrameUrl || sh.endFrameUrl) {
      lines.push(
        `     [${sh.startFrameUrl ? 'Кадр 1: есть' : 'Кадр 1: нет'} → ${
          sh.endFrameUrl ? 'Кадр 2: есть' : 'Кадр 2: нет'
        }]`
      );
    }
    if (sh.visualPrompt) lines.push(`     Visual: ${sh.visualPrompt}`);
    if (sh.dialogue) lines.push(`     DX: «${sh.dialogue}»`);
    if (sh.audioNote) lines.push(`     Audio: ${sh.audioNote}`);
  });

  if (project.soundCues.length) {
    lines.push(`\n=== ${isEn ? '4-STEM CINEMA SOUND (48 kHz / 24-bit)' : 'КИНОЗВУК 48 kHz / 24-bit (4 ДОРОЖКИ)'} ===`);
    project.soundCues.forEach((cue) => {
      const toolTag = cue.tool ? ` · ${cue.tool}` : '';
      lines.push(`- [${cue.type.toUpperCase()}${toolTag}] ${cue.title}${cue.mood ? ` — ${cue.mood}` : ''}`);
      if (cue.note) lines.push(`  ${cue.note}`);
    });
  }

  return lines.join('\n');
}
