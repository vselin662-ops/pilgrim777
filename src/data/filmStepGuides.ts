import type { FilmStepId } from '../types/filmStudio';
import type { AppLanguage } from '../types/piligrim';

export type StepCellActionId =
  | 'build-script'
  | 'add-act'
  | 'break-scene'
  | 'add-hero'
  | 'add-location'
  | 'add-shot'
  | 'open-f2f-new'
  | 'focus-f2f-note'
  | 'add-sound-cue'
  | 'play-timeline'
  | 'download-plan'
  | 'export-json';

export interface StepCellItem {
  id: string;
  title: string;
  detail: string;
  proTool?: string;
  example?: string;
  warning?: string;
  actionId?: StepCellActionId;
  actionLabel?: string;
}

export interface StepGuideContent {
  title: string;
  formulaLabel: string;
  formulaText: string;
  cells: StepCellItem[];
}

const GUIDES_RU: Record<FilmStepId, StepGuideContent> = {
  idea: {
    title: 'Концепция и основа фильма',
    formulaLabel: 'Архитектура истории',
    formulaText: 'Мир и эпоха + герой + конфликт + ставка + финал',
    cells: [
      {
        id: 'idea-1',
        title: 'Опишите замысел в полном объёме',
        detail: 'Фильм не умещается в пару фраз: зафиксируйте кто главный герой, его внутренний конфликт, мир, эпоху, атмосферу и поворот, к которому ведёт история.',
        proTool: 'Сценарист → Раскадровщик → Видео → Звук → Монтаж',
        example: '«Старый смотритель маяка в северном архипелаге 1970-х ловит по коротковолновому радио голос пропавшего брата. На фоне надвигающегося шторма он борется между долгом перед судами и надеждой, которую давно похоронил».',
        warning: 'Размытый синопсис без конкретного конфликта и цены ошибки даёт случайный набор сцен.',
      },
      {
        id: 'idea-2',
        title: 'Определите драматическую цель и препятствие',
        detail: 'Чего герой добивается на самом деле, что ему мешает и чем он рискует — именно это удерживает внимание зрителя от первой минуты до титров.',
      },
      {
        id: 'idea-3',
        title: 'Задайте жанр, хронометраж и формат кадра',
        detail: 'Короткий метр, сериал или полный фильм (90–120 мин). Выберите 2.39:1 для широкого киноэкрана, 16:9 для YouTube/ТВ или 9:16 для вертикали.',
      },
      {
        id: 'idea-4',
        title: 'Разверните замысел в акты и сцены',
        detail: 'Переходите к полноценной структуре сценария с развитием конфликта, эпизодами и точками поворота.',
        actionId: 'build-script',
        actionLabel: 'Собрать сценарий и акты',
      },
    ],
  },
  script: {
    title: 'Как выстроить сценарий и акты',
    formulaLabel: 'Правило трёх актов',
    formulaText: 'Акт I (25%) → Акт II (50%) → Акт III (25%)',
    cells: [
      {
        id: 'script-1',
        title: 'Проверьте, что каждая сцена меняет расклад',
        detail: 'Если в финале сцены ситуация та же, что в начале — её стоит убрать или обострить.',
        warning: 'Не затягивайте знакомство: начинайте прямо с действия, звука или вопроса.',
      },
      {
        id: 'script-2',
        title: 'Показывайте физическим действием',
        detail: 'Видеомодели идеально передают жест и предмет, а не абстрактные переживания. Пишите: «пальцы сжимают ключ», вместо «он волнуется».',
        proTool: 'Muse Video 2 (немой) · Seedance 2.6',
        example: '«В полночь рация шипит. Из помех звучит детский смех. Герой замирает и медленно прибавляет громкость».',
      },
      {
        id: 'script-3',
        title: 'Разбивайте длинные монологи на монтажные планы',
        detail: 'Пишите живой, полноценный диалог с паузами и подтекстом — а при съёмке распределяйте его по восьмёркам, реакциям и деталям (каждый шот 4–8 сек), не урезая сам сценарий.',
        proTool: 'ElevenLabs v3/v4 + Sync Labs',
        actionId: 'add-act',
        actionLabel: 'Добавить новый акт',
      },
      {
        id: 'script-4',
        title: 'Разбейте сцену на готовые шоты',
        detail: 'Превратите выбранную сцену в 4 разноплановых кадра (~12 шотов на 1 минуту фильма).',
        actionId: 'break-scene',
        actionLabel: 'Разбить сцену на 4 шота',
      },
    ],
  },
  cast: {
    title: 'Как закрепить лица и гардероб без «дрейфа»',
    formulaLabel: 'Постоянство героя',
    formulaText: 'Nano Banana 3 · 3 приметы · отдельный голос DX',
    cells: [
      {
        id: 'cast-1',
        title: 'Соберите единый лист персонажа (Model Sheet)',
        detail: 'Сначала закрепите лицо в анфас и три четверти при ровном свете (без фильтров и очков), и только потом несите его в видеомодели.',
        proTool: 'Nano Banana 3 (до 5 постоянных героев в кадре)',
        warning: 'Если менять лицо «из головы» на каждом кадре, к третьему плану это будет уже другой человек.',
      },
      {
        id: 'cast-2',
        title: 'Зафиксируйте точный возраст и 2–3 детали одежды',
        detail: 'Например: 54 года, шрам у левой брови, потёртая оливковая парка, грубый шарф. Повторяйте это в каждом шоте с героем.',
        example: '«Илья, 54 года: седые виски, морщины у глаз, тёмно-синий свитер крупной вязки».',
      },
      {
        id: 'cast-3',
        title: 'Отделите голос от видеогенератора',
        detail: 'Профессионалы никогда не берут голос со встроенного звука видео-ИИ: голос героя пишется чистым 48 kHz студийным стемом отдельно.',
        proTool: 'ElevenLabs v3/v4 (актёрские теги) + Sync Labs',
      },
      {
        id: 'cast-4',
        title: 'Добавьте следующего персонажа',
        detail: 'Соберите карточки всех главных героев до перехода к раскадровке.',
        actionId: 'add-hero',
        actionLabel: 'Добавить героя',
      },
    ],
  },
  lookbook: {
    title: 'Свет, палитра и единый мир без «нейро-пластика»',
    formulaLabel: 'Правило трёх цветов',
    formulaText: 'Фон + второй тон + 1 тёплый акцент + реальный свет',
    cells: [
      {
        id: 'look-1',
        title: 'Привяжите кадр к оптике и реальному свету',
        detail: '«ИИ-выглядит» сцена без физики света. Указывайте объектив (35mm, 85mm f/1.8) и источник: утреннее окно, натриевый фонарь, костёр.',
        proTool: 'Beeble SwitchLight 3.0 (PBR-пересвет перед 4K)',
      },
      {
        id: 'look-2',
        title: 'Зафиксируйте палитру из 3 тонов на локацию',
        detail: 'Когда цвет фона, теней и акцента прописан в библии сцены, разные нейросети стыкуются в один фильм.',
        example: '«Штормовой сине-серый, мокрый тёмный камень, один тёплый янтарный луч лампы».',
      },
      {
        id: 'look-3',
        title: 'Указывайте живые фактуры, а не глянец',
        detail: 'Прописывайте микродетали: поры кожи, ворс шерсти, царапины на металле, плёночное зерно 35mm — это убирает пластиковость.',
        warning: 'Избегайте слов-паразитов вроде “hyperrealistic 8k masterpiece”: они дают дешёвый цифровой блеск.',
      },
      {
        id: 'look-4',
        title: 'Добавьте новое место действия',
        detail: 'Закрепите свет, эпоху и текстуры для каждой ключевой локации.',
        actionId: 'add-location',
        actionLabel: 'Добавить место',
      },
    ],
  },
  storyboard: {
    title: 'Раскадровка и выбор модели под каждый шот',
    formulaLabel: 'Роутинг моделей 2026',
    formulaText: 'Общий → Средний → Крупный (Mute) → Деталь',
    cells: [
      {
        id: 'sb-1',
        title: 'Разделяйте задачи между сильными видеомоделями',
        detail: 'Одна модель не идеальна для всего: длинные проходы — Seedance 2.6; сложная траектория до 16 ключей и ACES EXR — Luma Ray 3.2; живые эмоции и диалог — Muse Video 2.',
        proTool: 'Muse Video 2 (muted) · Seedance 2.6 · Luma Ray 3.2',
        example: '1) Общий проход (Seedance 2.6, 6с) → 2) Средний шаг (Luma Ray 3.2, 4с) → 3) Крупно глаза (Muse Video 2 без звука, 4с).',
      },
      {
        id: 'sb-2',
        title: 'Правило тишины для Muse Video 2',
        detail: 'Muse Video 2 великолепно играет глазами и лицом, но его встроенный звук звучит сжато. Всегда берите картинку НЕМОЙ (Muted) и сводите чистый звук отдельно.',
        proTool: 'Muse Video 2 (Video Only) + Sync Labs',
        warning: 'Не оставляйте оригинальную дорожку из видеомодели в финале — именно она сразу выдаёт «ИИ-ролик».',
      },
      {
        id: 'sb-3',
        title: 'Чередуйте крупность и соблюдайте ось 180°',
        detail: 'Никогда не ставьте два одинаковых плана подряд; сохраняйте направление взглядов в диалоге.',
      },
      {
        id: 'sb-4',
        title: 'Держите шоты по 3–6 секунд (или цельный план)',
        detail: 'Один шот — одно чёткое физическое действие без лишней массовки и текста в кадре.',
        actionId: 'add-shot',
        actionLabel: 'Добавить новый шот',
      },
    ],
  },
  frame2frame: {
    title: 'Управляемый переход: Кадр 1 → Кадр 2',
    formulaLabel: 'Ключи без морфинга',
    formulaText: 'Veo 3.1 (Старт→Финал) · Luma Ray 3.2 (до 16 ключей)',
    cells: [
      {
        id: 'f2f-1',
        title: 'Подготовьте оба ключевых кадра в едином свете',
        detail: 'Фиксация первого и последнего кадра убирает «галлюцинации» середины. Освещение, одежда и фон должны совпадать.',
        proTool: 'Google Veo 3.1 · Luma Ray 3.2',
        example: 'Кадр 1: герой смотрит вниз у окна. Кадр 2: поворачивается к янтарному свету и выдыхает.',
        warning: 'Не соединяйте два разных времени суток или разную одежду — модель расплывётся в морфинг.',
      },
      {
        id: 'f2f-2',
        title: 'Выберите длину под амплитуду движения',
        detail: '3–5 сек — поворот головы, взгляд, жест рукой. 8–10 сек — медленный проезд камеры (tracking/dolly) в Seedance 2.6.',
      },
      {
        id: 'f2f-3',
        title: 'Задайте одно понятное движение камеры',
        detail: '«Наезд камеры» усиливает эмоцию, «Проезд вбок» открывает пространство, «Статика» даёт докудраму без тряски.',
      },
      {
        id: 'f2f-4',
        title: 'Опишите физику перехода между кадрами',
        detail: 'Укажите одно движение и проверьте логику. Для новой пары фото создайте следующий шот перехода.',
        actionId: 'open-f2f-new',
        actionLabel: 'Новый переход',
      },
    ],
  },
  audio: {
    title: 'Кинозвук 48 kHz / 24-bit: 4 чистых слоя вместо ИИ-шума',
    formulaLabel: '4 дорожки кино',
    formulaText: 'DX (ElevenLabs) + LipSync (Sync Labs) + FX (HunyuanVideo-Foley) + Atmos (Mirelo)',
    cells: [
      {
        id: 'aud-1',
        title: 'Слой 1 (DX): Речь отдельно в ElevenLabs v3/v4',
        detail: 'Генерируйте реплики только как чистый моно-голос 48 kHz с тегами подачи ([шёпотом], [выдох], паузы), затем вшивайте в немое лицо Muse Video 2 через Sync Labs.',
        proTool: 'ElevenLabs v3/v4 → Sync Labs / Flawless AI',
        warning: 'Никогда не используйте встроенный голос из видеомоделей — у него металлический «нейро-окрас».',
      },
      {
        id: 'aud-2',
        title: 'Слой 2 (FX): Кадр-в-кадр Foley под видео',
        detail: 'Шаги, скрип двери, ткань, дыхание, шорох бумаги генерируются строго по движению готового видеоклипа.',
        proTool: 'HunyuanVideo-Foley (привязка по видеопотоку)',
      },
      {
        id: 'aud-3',
        title: 'Слой 3 и 4 (Atmos + Score): Склейка пространства',
        detail: 'Непрерывный Room Tone одной комнаты (Mirelo SFX) + общий сдержанный ревербератор (DaVinci Fairlight) связывают разные ИИ-шоты в живую сцену. Музыку убирайте за 1 сек до ключевой фразы.',
        proTool: 'Mirelo SFX + DaVinci Fairlight (общий room tone & reverb)',
        example: 'За секунду до ответа шторм притихает, остаётся ровный тон комнаты, тихий вдох и сдержанная виолончель.',
      },
      {
        id: 'aud-4',
        title: 'Добавьте звуковую задачу по слоям',
        detail: 'Зафиксируйте точный звуковой слой (речь, Foley или атмосферу) для выбранной сцены.',
        actionId: 'add-sound-cue',
        actionLabel: 'Добавить звук / музыку',
      },
    ],
  },
  timeline: {
    title: 'Монтаж, апскейл 4K и сборка без мерцания',
    formulaLabel: 'Финиш-пайплайн',
    formulaText: 'Режь на движении · Beeble пересвет · Topaz Starlight 4K',
    cells: [
      {
        id: 'tl-1',
        title: 'Входите в сцену поздно, уходите рано',
        detail: 'Срезайте первые 0.5 сек статичного «разгона» ИИ-видео и хвосты без действия — монтаж сразу оживёт.',
      },
      {
        id: 'tl-2',
        title: 'Склеивайте планы внутри движения',
        detail: 'Режьте в момент поворота головы или шага. Переходите на деталь или крупный план, чтобы скрыть мелкие швы.',
      },
      {
        id: 'tl-3',
        title: 'Уберите мерцание и выведите 4K перед финишем',
        detail: 'После отбора дублей выровняйте свет в Beeble SwitchLight 3.0, прогоните через Topaz Starlight (дефликер и 4K) и красьте в ACES / DaVinci.',
        proTool: 'Beeble SwitchLight 3.0 → Topaz Starlight → DaVinci Resolve',
        warning: 'Одинаковые 5-секундные отрезки без перебивок выдают нейро-нарезку.',
      },
      {
        id: 'tl-4',
        title: 'Прогоните предпросмотр сборки',
        detail: 'Переставьте порядок шотов стрелками и проверьте сквозной ритм.',
        actionId: 'play-timeline',
        actionLabel: 'Посмотреть сборку',
      },
    ],
  },
  export: {
    title: 'Финальная проверка ОТК перед выпуском',
    formulaLabel: 'Чек-лист качества',
    formulaText: 'Лица (Nano Banana) → Видео (Mute) → 4 дорожки 48kHz → 4K',
    cells: [
      {
        id: 'exp-1',
        title: 'Проверьте, что ни один шаг не «сырой»',
        detail: 'Убедитесь, что у главных героев зафиксированы приметы, а в диалоговых шотах указана раздельная озвучка.',
      },
      {
        id: 'exp-2',
        title: 'Утверждайте сцены блоками по 1–3 минуты',
        detail: 'Собирайте, озвучивайте в 4 дорожки и пересвечивайте фильм по законченным сценам, не вслепую весь хронометраж.',
        warning: 'Не рендерьте финальный 4K-экспорт до проверки чистого Room Tone и липсинка.',
      },
      {
        id: 'exp-3',
        title: 'Скачайте библию производства (.txt)',
        detail: 'Чистый документ со связками моделей по каждому шоту, репликами DX и звуковыми стемами.',
        actionId: 'download-plan',
        actionLabel: 'Скачать план (.txt)',
      },
      {
        id: 'exp-4',
        title: 'Выгрузите OpenTimelineIO (.otio) для DaVinci / Premiere или JSON',
        detail: 'Файл .otio переносит ваши шоты, таймкоды, дорожки речи (DX) и Foley напрямую в профессиональный монтаж DaVinci Resolve / Premiere.',
        actionId: 'export-json',
        actionLabel: 'Экспорт проекта (.json)',
      },
    ],
  },
};

const GUIDES_EN: Record<FilmStepId, StepGuideContent> = {
  idea: {
    title: 'Film concept & world foundation',
    formulaLabel: 'Story architecture',
    formulaText: 'World & Era + Protagonist + Conflict + Stakes + Arc',
    cells: [
      {
        id: 'idea-1',
        title: 'Write the premise in full depth',
        detail: 'A real film does not fit in two sentences: define the protagonist, inner conflict, era, world rules, atmosphere, and intended ending arc.',
        proTool: 'Screenwriter → Storyboard → Video → Sound → Edit',
        example: '“In a 1970s northern archipelago, an aging lighthouse keeper picks up his lost brother’s voice on shortwave radio during an incoming storm, torn between his duty to ships and a hope he buried years ago.”',
        warning: 'Vague loglines without concrete conflict or stakes lead to disconnected scenes.',
      },
      {
        id: 'idea-2',
        title: 'Define dramatic objective & obstacle',
        detail: 'What the hero wants, what stands in the way, and what it costs to fail — the engine driving every scene.',
      },
      {
        id: 'idea-3',
        title: 'Set genre, runtime & aspect ratio',
        detail: 'Short, series, or feature (90–120 min). Choose 2.39:1 for theatrical scope, 16:9 for widescreen, or 9:16 for vertical.',
      },
      {
        id: 'idea-4',
        title: 'Expand into acts and scenes',
        detail: 'Move into full screenplay structure with scene beats, turning points, and dialogue.',
        actionId: 'build-script',
        actionLabel: 'Build Script & Acts',
      },
    ],
  },
  script: {
    title: 'How to shape your script & acts',
    formulaLabel: 'Three-Act Rule',
    formulaText: 'Act I (25%) → Act II (50%) → Act III (25%)',
    cells: [
      {
        id: 'script-1',
        title: 'Every scene must shift the situation',
        detail: 'If a scene ends in the exact same emotional or physical state it started, sharpen or cut it.',
      },
      {
        id: 'script-2',
        title: 'Write visible physical action',
        detail: 'Replace “he feels nervous” with “his fingers tighten around the brass key”. Video models animate physical behavior reliably.',
        proTool: 'Muse Video 2 (muted) · Seedance 2.6',
        example: '“The radio crackles with quiet laughter. He freezes and turns the dial.”',
      },
      {
        id: 'script-3',
        title: 'Cover full dialogue across multiple camera angles',
        detail: 'Write full, natural dialogue with pauses and subtext — then break long exchanges across over-the-shoulder shots, close-ups, and reactions (4–8s each) instead of cutting the script short.',
        proTool: 'ElevenLabs v3/v4 + Sync Labs',
        actionId: 'add-act',
        actionLabel: 'Add Act',
      },
      {
        id: 'script-4',
        title: 'Break a scene into 4 shots',
        detail: 'Convert the selected scene directly into varied shot cards (~12 shots per minute).',
        actionId: 'break-scene',
        actionLabel: 'Break into 4 shots',
      },
    ],
  },
  cast: {
    title: 'Lock faces & wardrobe without AI drift',
    formulaLabel: 'Identity Lock',
    formulaText: 'Nano Banana 3 · 3 Wardrobe Anchors · Separate DX Voice',
    cells: [
      {
        id: 'cast-1',
        title: 'Lock one clean character model sheet first',
        detail: 'Generate consistent front/3-quarter hero sheets in flat neutral light before sending them into motion models.',
        proTool: 'Nano Banana 3 (up to 5 consistent heroes)',
        warning: 'Generating faces from scratch per shot breaks identity by shot three.',
      },
      {
        id: 'cast-2',
        title: 'Fix exact age and 2–3 wardrobe anchors',
        detail: 'Repeat the same hair, skin details, coat, and signature props inside every visual shot prompt.',
      },
      {
        id: 'cast-3',
        title: 'Keep voice generation separate from video',
        detail: 'Record clean 48 kHz voice performance stems independently instead of relying on built-in video model audio.',
        proTool: 'ElevenLabs v3/v4 (acting tags) + Sync Labs',
      },
      {
        id: 'cast-4',
        title: 'Add your next hero',
        detail: 'Organize recurring characters before storyboarding.',
        actionId: 'add-hero',
        actionLabel: 'Add Hero',
      },
    ],
  },
  lookbook: {
    title: 'Physical light & texture — zero AI gloss',
    formulaLabel: '3-Color Rule',
    formulaText: 'Base tone + secondary tone + 1 warm accent + real light',
    cells: [
      {
        id: 'look-1',
        title: 'Specify lens & physical light source',
        detail: 'Replace “cinematic lighting” with “35mm film, cold overcast window + warm sodium streetlamp”.',
        proTool: 'Beeble SwitchLight 3.0 (PBR relighting)',
      },
      {
        id: 'look-2',
        title: 'Hold one 3-tone color palette per set',
        detail: 'Unifying background, mid-shadow, and accent colors binds multi-model cuts into one movie.',
      },
      {
        id: 'look-3',
        title: 'Prompt real surface imperfections',
        detail: 'Describe skin pores, wool weave, scratched paint, and subtle grain to avoid plastic AI surfaces.',
      },
      {
        id: 'look-4',
        title: 'Add another location',
        detail: 'Document key sets with light, era, and surface notes.',
        actionId: 'add-location',
        actionLabel: 'Add Location',
      },
    ],
  },
  storyboard: {
    title: 'Storyboard & smart 2026 model routing',
    formulaLabel: 'Model Routing',
    formulaText: 'Wide (Seedance) → Medium (Luma) → Close (Muse Muted)',
    cells: [
      {
        id: 'sb-1',
        title: 'Match each shot to its best model',
        detail: 'Use Seedance 2.6 for continuous multi-ref takes, Luma Ray 3.2 for multi-keyframe camera paths/EXR, and Muse Video 2 for subtle acting.',
        proTool: 'Muse Video 2 (muted) · Seedance 2.6 · Luma Ray 3.2',
      },
      {
        id: 'sb-2',
        title: 'Always keep Muse Video 2 muted',
        detail: 'Its facial acting shines, but built-in audio sounds compressed. Mute video output and dub 48 kHz cinema stems separately.',
        proTool: 'Muse Video 2 (Video Only) + Sync Labs',
        warning: 'Never leave native AI video audio in the final cut—sound is what immediately exposes an AI clip.',
      },
      {
        id: 'sb-3',
        title: 'Alternate shot sizes & honor 180° axis',
        detail: 'Never repeat identical framings back to back; keep screen direction consistent in dialogue.',
      },
      {
        id: 'sb-4',
        title: 'Keep shots crisp (3–6s)',
        detail: 'One clear physical action per shot animates cleanly without hand/crowd glitches.',
        actionId: 'add-shot',
        actionLabel: 'Add Shot',
      },
    ],
  },
  frame2frame: {
    title: 'Controlled Frame 1 → Frame 2 transitions',
    formulaLabel: 'Keyframe Control',
    formulaText: 'Veo 3.1 (Start→End) · Luma Ray 3.2 (up to 16 keys)',
    cells: [
      {
        id: 'f2f-1',
        title: 'Match wardrobe, set, and light in both frames',
        detail: 'Locking both start and end frames stops mid-clip hallucinations cleanly.',
        proTool: 'Google Veo 3.1 · Luma Ray 3.2',
        example: 'Frame 1: looking down by the window. Frame 2: turns into warm amber light and exhales.',
        warning: 'Mixing mismatched scenes causes blurry dissolves instead of true camera motion.',
      },
      {
        id: 'f2f-2',
        title: 'Pick clip duration for motion size',
        detail: '3–5s suits glances and hand gestures; 8–10s suits smooth continuous glides.',
      },
      {
        id: 'f2f-3',
        title: 'Choose one natural camera path',
        detail: 'Dolly-in sharpens focus; lateral track opens space; static keeps performance grounded.',
      },
      {
        id: 'f2f-4',
        title: 'Describe the bridge action cleanly',
        detail: 'Write one simple movement and verify continuity before creating the next transition.',
        actionId: 'open-f2f-new',
        actionLabel: 'New Transition',
      },
    ],
  },
  audio: {
    title: '48 kHz / 24-bit Cinema Sound: 4 Separate Stems',
    formulaLabel: '4-Stem Pipeline',
    formulaText: 'DX (ElevenLabs) + LipSync (Sync Labs) + FX (HunyuanVideo-Foley) + Atmos (Mirelo)',
    cells: [
      {
        id: 'aud-1',
        title: 'Stem 1 (DX): Clean acting dialogue',
        detail: 'Generate pure 48 kHz speech in ElevenLabs v3/v4 with subtle acting tags ([softly], [sighs]), then dub onto muted Muse Video 2 via Sync Labs.',
        proTool: 'ElevenLabs v3/v4 → Sync Labs / Flawless AI',
        warning: 'Never ship native audio from video generators—it breaks immersion immediately.',
      },
      {
        id: 'aud-2',
        title: 'Stem 2 (FX): Frame-accurate video Foley',
        detail: 'Generate footsteps, clothing rustle, doors, and props locked frame-for-frame to the finished video motion.',
        proTool: 'HunyuanVideo-Foley',
      },
      {
        id: 'aud-3',
        title: 'Stems 3 & 4 (Atmos + Score): Acoustic glue',
        detail: 'Run continuous Room Tone (Mirelo SFX) and a shared convolution reverb (DaVinci Fairlight) across every cut so all shots feel shot in one real room.',
        proTool: 'Mirelo SFX + DaVinci Fairlight',
      },
      {
        id: 'aud-4',
        title: 'Add a structured sound cue',
        detail: 'Log dialogue, Foley, ambience, or score notes directly on the scene.',
        actionId: 'add-sound-cue',
        actionLabel: 'Add Sound Cue',
      },
    ],
  },
  timeline: {
    title: 'Editing, 4K finish & anti-flicker polish',
    formulaLabel: 'Finishing Stack',
    formulaText: 'Cut on motion · Beeble relight · Topaz Starlight 4K',
    cells: [
      {
        id: 'tl-1',
        title: 'Trim AI startup lag (enter late, leave early)',
        detail: 'Cut dead half-seconds at the head and tail of every generated take.',
      },
      {
        id: 'tl-2',
        title: 'Cut inside physical movement',
        detail: 'Switch shots mid-turn or mid-step so AI cuts feel invisible.',
      },
      {
        id: 'tl-3',
        title: 'Relight & upscale cleanly before color grade',
        detail: 'Harmonize lighting in Beeble SwitchLight 3.0, denoise/upscale to 4K in Topaz Starlight, and finish in DaVinci Resolve.',
        proTool: 'Beeble SwitchLight 3.0 → Topaz Starlight → DaVinci Resolve',
      },
      {
        id: 'tl-4',
        title: 'Run a full cut preview',
        detail: 'Reorder shots cleanly and inspect rhythm end-to-end.',
        actionId: 'play-timeline',
        actionLabel: 'Play Cut',
      },
    ],
  },
  export: {
    title: 'Final QC sign-off before export',
    formulaLabel: 'Release Check',
    formulaText: 'Locks (Nano Banana) → Muted Video → 4 Stems 48kHz → 4K',
    cells: [
      {
        id: 'exp-1',
        title: 'Verify no shot lacks hero or light anchors',
        detail: 'Ensure visual prompts repeat hero clothing and set lighting cues.',
      },
      {
        id: 'exp-2',
        title: 'Ship scene-by-scene in 1–3 minute blocks',
        detail: 'Approve visuals, Foley, Room Tone, and color for Scene 1 before moving on.',
      },
      {
        id: 'exp-3',
        title: 'Download readable Production Plan (.txt)',
        detail: 'Complete text bible with model routing per shot and 4-stem audio plan.',
        actionId: 'download-plan',
        actionLabel: 'Download Plan (.txt)',
      },
      {
        id: 'exp-4',
        title: 'Export OpenTimelineIO (.otio) for Resolve / Premiere or JSON',
        detail: 'OpenTimelineIO carries V1 shots, A1 dialogue DX, and A2 Foley/Atmos straight into DaVinci Resolve or Premiere.',
        actionId: 'export-json',
        actionLabel: 'Export Project (.json)',
      },
    ],
  },
};

export function getStepGuide(stepId: FilmStepId, lang: AppLanguage): StepGuideContent {
  return lang === 'en' ? GUIDES_EN[stepId] : GUIDES_RU[stepId];
}
