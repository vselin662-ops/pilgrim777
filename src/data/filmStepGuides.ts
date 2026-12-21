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
    title: 'Пошаговый разбор идеи фильма',
    formulaLabel: 'Формула',
    formulaText: 'Герой + цель + препятствие + ставка',
    cells: [
      {
        id: 'idea-1',
        title: 'Сформулируйте историю в 1–2 фразах',
        detail: 'Если идею нельзя пересказать за 15 секунд, зрителю будет тяжело понять, за чем следить.',
        example: '«Смотритель маяка ловит по старому радио голос пропавшего брата и за одну штормовую ночь должен решить: бросить пост или идти на зов».',
        warning: 'Избегайте размытых тем вроде «фильм про жизнь и смысл» без конкретного события.',
      },
      {
        id: 'idea-2',
        title: 'Задайте одну главную цель героя',
        detail: 'Спасти близкого, доставить правду, вернуться домой — без ясной цели сцены распадаются на случайные кадры.',
      },
      {
        id: 'idea-3',
        title: 'Выберите длину и форму экрана',
        detail: 'Ролик: 15–60 сек. Короткий метр: 20 мин. Полный фильм: 90–120 мин. 2.39:1 даёт масштаб кинотеатра, 9:16 — формат телефона.',
      },
      {
        id: 'idea-4',
        title: 'Соберите каркас сценария и актов',
        detail: 'Когда идея и длина готовы, разложите историю на 3 акта с ориентиром по минутам и сценам.',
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
        title: 'Проверьте, что каждая сцена что-то меняет',
        detail: 'Если в финале сцены ситуация та же, что в начале — её стоит убрать или обострить.',
        warning: 'Не затягивайте знакомство: начинайте прямо с действия или вопроса.',
      },
      {
        id: 'script-2',
        title: 'Показывайте поступком, а не длинной речью',
        detail: 'Вместо «мне страшно» опишите действие: «рука дрожит, ключи падают на пол».',
        example: '«В полночь рация шипит. Из помех звучит детский смех. Герой замирает и прибавляет звук».',
      },
      {
        id: 'script-3',
        title: 'Держите реплики короткими',
        detail: 'Одна живая фраза из 4–9 слов звучит сильнее, чем монолог на полстраницы.',
        actionId: 'add-act',
        actionLabel: 'Добавить новый акт',
      },
      {
        id: 'script-4',
        title: 'Разбейте сцену на готовые шоты',
        detail: 'Превратите выбранную сцену в 4 отдельных кадра (1 минута фильма ≈ 12 шотов по 5 сек).',
        actionId: 'break-scene',
        actionLabel: 'Разбить сцену на 4 шота',
      },
    ],
  },
  cast: {
    title: 'Как создать героев и аватары',
    formulaLabel: 'Постоянство лица',
    formulaText: '1 чистый портрет + 3 приметы + 1 характер голоса',
    cells: [
      {
        id: 'cast-1',
        title: 'Загрузите чёткое фото героя',
        detail: 'Лучше всего работает лицо прямо или в три четверти при ровном свете, без тёмных очков и фильтров.',
        warning: 'Размытые фото издалека заставляют нейросеть каждый раз менять лицо героя.',
      },
      {
        id: 'cast-2',
        title: 'Зафиксируйте 2–3 постоянные детали одежды',
        detail: 'Например: седые виски, потёртая синяя куртка, старый шарф. Повторяйте их в описаниях сцен.',
        example: '«Илья, 54 года: зелёная парка, спокойный уставший взгляд».',
      },
      {
        id: 'cast-3',
        title: 'Опишите голос и манеру речи',
        detail: 'Низкий или высокий, мягкий или строгий, говорит с паузами или быстро — так зритель легко различает героев.',
      },
      {
        id: 'cast-4',
        title: 'Добавьте следующего персонажа',
        detail: 'Держите карточки всех главных героев в одном месте перед переходом к раскадровке.',
        actionId: 'add-hero',
        actionLabel: 'Добавить героя',
      },
    ],
  },
  lookbook: {
    title: 'Как задать места и визуальный стиль',
    formulaLabel: 'Правило трёх цветов',
    formulaText: 'Основной фон + второй тон + один тёплый акцент',
    cells: [
      {
        id: 'look-1',
        title: 'Добавьте реальное фото локации',
        detail: '1–2 референса комнаты, улицы или пейзажа точнее передают атмосферу, чем длинные описания.',
      },
      {
        id: 'look-2',
        title: 'Назовите конкретный источник света',
        detail: 'Вместо «красивый свет» пишите точно: «мягкий рассвет через окно» или «дождь и тёплый фонарь».',
        example: '«Штормовой сине-серый фон, холодный камень, акцент — янтарная лампа».',
      },
      {
        id: 'look-3',
        title: 'Держите единую палитру на весь фильм',
        detail: 'Одинаковая цветовая основа связывает даже 90 минут видео в одно цельное кино.',
        warning: 'Не смешивайте кислотный неон, яркий день и нуар в одной сцене без причины.',
      },
      {
        id: 'look-4',
        title: 'Укажите материалы и создайте новое место',
        detail: 'Называйте живые фактуры: дерево, мокрый камень, шерсть, старая краска.',
        actionId: 'add-location',
        actionLabel: 'Добавить место',
      },
    ],
  },
  storyboard: {
    title: 'Как собрать раскадровку сцены',
    formulaLabel: 'Связка 4 планов',
    formulaText: 'Общий → Средний → Крупный → Деталь',
    cells: [
      {
        id: 'sb-1',
        title: 'Начните с общего плана пространства',
        detail: 'Первые 4–5 секунд зритель должен понять, где мы находимся и какое время суток.',
        example: '1) Дом в снегу (5с) → 2) Открывается дверь (4с) → 3) Глаза героя (4с) → 4) Фонарь на снегу (3с).',
      },
      {
        id: 'sb-2',
        title: 'Чередуйте крупность соседних кадров',
        detail: 'Не ставьте два одинаковых плана подряд — склейка «дёрнется».',
        warning: 'Пять подряд средних планов по 15 секунд превращают сцену в скучное слайд-шоу.',
      },
      {
        id: 'sb-3',
        title: 'Соблюдайте правило стороны (180°)',
        detail: 'Если в диалоге герой А смотрит вправо, а Б — влево, держите это направление до конца сцены.',
      },
      {
        id: 'sb-4',
        title: 'Добавляйте короткие шоты по 3–6 секунд',
        detail: 'Один шот — одно понятное действие. Так кадр легко оживить на следующем этапе.',
        actionId: 'add-shot',
        actionLabel: 'Добавить новый шот',
      },
    ],
  },
  frame2frame: {
    title: 'Как превратить два фото в живое видео',
    formulaLabel: 'Формула перехода',
    formulaText: 'Один ракурс + один свет + 1 движение + 3–8 сек',
    cells: [
      {
        id: 'f2f-1',
        title: 'Загрузите два близких по кадру фото',
        detail: 'Начальное фото — поза А, конечное фото — поза Б. Одежда, фон и свет должны совпадать.',
        example: 'Кадр 1: герой смотрит вниз у окна. Кадр 2: поворачивается к свету и улыбается.',
        warning: 'Не соединяйте две разные сцены (ночной лес и дневной пляж) — вместо движения будет размытая каша.',
      },
      {
        id: 'f2f-2',
        title: 'Выберите длину перехода',
        detail: '3–5 сек подходит для поворота головы, взгляда или шага. 8–10 сек — для медленного прохода камеры.',
      },
      {
        id: 'f2f-3',
        title: 'Задайте одно естественное движение камеры',
        detail: '«Наезд камеры» усиливает эмоцию, «Проезд вбок» открывает пространство, «Медленное дыхание» оживляет портрет.',
      },
      {
        id: 'f2f-4',
        title: 'Опишите, что происходит между кадрами',
        detail: 'Напишите одно простое действие и проверьте плавность бегунком. Для новой пары фото создайте ещё один переход.',
        actionId: 'open-f2f-new',
        actionLabel: 'Новый переход',
      },
    ],
  },
  audio: {
    title: 'Как выстроить звук и голоса',
    formulaLabel: 'Три слоя кино-звука',
    formulaText: 'Голос + фон места + сдержанная музыка',
    cells: [
      {
        id: 'aud-1',
        title: 'Уберите мёртвую тишину',
        detail: 'Даже в паузах должен звучать лёгкий фон: комната, ветер, дождь за стеклом или далёкая улица.',
      },
      {
        id: 'aud-2',
        title: 'Сделайте тишину перед главным моментом',
        detail: 'Выключите музыку за 1–2 секунды до ключевой фразы — внимание зрителя сразу обострится.',
        example: 'Шторм стихает, слышно только дыхание героя и редкий сигнал рации.',
      },
      {
        id: 'aud-3',
        title: 'Держите музыку тише речи',
        detail: 'Во время диалогов оставляйте простую тему, чтобы каждое слово читалось с первого раза.',
        warning: 'Громкая пафосная музыка поверх всего фильма утомляет зрителя уже через 10 минут.',
      },
      {
        id: 'aud-4',
        title: 'Добавьте музыкальную или шумовую задачу',
        detail: 'Зафиксируйте нужное настроение звука прямо для этой сцены.',
        actionId: 'add-sound-cue',
        actionLabel: 'Добавить звук / музыку',
      },
    ],
  },
  timeline: {
    title: 'Как смонтировать живой ритм',
    formulaLabel: 'Правило монтажа',
    formulaText: 'Режь на движении · меняй ритм · убирай пустоту',
    cells: [
      {
        id: 'tl-1',
        title: 'Обрезайте пустые паузы в начале и конце',
        detail: 'Входите в сцену как можно позже и выходите сразу после смысла — без лишнего ожидания.',
      },
      {
        id: 'tl-2',
        title: 'Делайте склейку в момент движения',
        detail: 'Переключайте кадр, пока герой поворачивается, садится или открывает дверь — стык станет незаметным.',
      },
      {
        id: 'tl-3',
        title: 'Чередуйте спокойные и короткие планы',
        detail: 'После 6-секундного кадра дайте серию по 2–3 секунды, чтобы ритм дышал.',
        warning: 'Одинаковые отрезки ровно по 5 сек выглядят как сухое слайд-шоу.',
      },
      {
        id: 'tl-4',
        title: 'Проверьте последовательность в действии',
        detail: 'Переставьте стрелками неудачные места и запустите сквозной просмотр.',
        actionId: 'play-timeline',
        actionLabel: 'Посмотреть сборку',
      },
    ],
  },
  export: {
    title: 'Финальная проверка перед выпуском',
    formulaLabel: 'Чек-лист',
    formulaText: 'Идея → Герои → Кадры → Звук → Ритм',
    cells: [
      {
        id: 'exp-1',
        title: 'Проверьте незаполненные шаги',
        detail: 'Нажмите на любой открытый пункт в списке выше, если нужно дописать сцену или добавить фото.',
      },
      {
        id: 'exp-2',
        title: 'Выпускайте фильм блоками по 1–3 минуты',
        detail: 'Даже полнометражное кино собирают и утверждают по сценам, а не целиком вслепую.',
        warning: 'Не пытайтесь просчитать 90 минут за один запуск без проверки первой сцены.',
      },
      {
        id: 'exp-3',
        title: 'Скачайте понятный план фильма',
        detail: 'Текстовый документ удобно читать, править и передавать команде.',
        actionId: 'download-plan',
        actionLabel: 'Скачать план (.txt)',
      },
      {
        id: 'exp-4',
        title: 'Выгрузите пакет проекта для видео-движка',
        detail: 'Файл хранит все сцены, шоты, аватары и пары фотографий «Кадр → Кадр».',
        actionId: 'export-json',
        actionLabel: 'Экспорт проекта',
      },
    ],
  },
};

const GUIDES_EN: Record<FilmStepId, StepGuideContent> = {
  idea: {
    title: 'Step-by-step idea builder',
    formulaLabel: 'Formula',
    formulaText: 'Hero + Goal + Obstacle + Stakes',
    cells: [
      {
        id: 'idea-1',
        title: 'Write the story in 1–2 sentences',
        detail: 'If it cannot be told in 15 seconds, viewers may lose the thread.',
        example: '“An aging lighthouse keeper hears his lost brother on the radio and must decide during a storm whether to leave his post.”',
        warning: 'Avoid vague ideas like “a film about life” with no concrete event.',
      },
      {
        id: 'idea-2',
        title: 'Give the hero one clear goal',
        detail: 'Save someone, deliver a truth, return home — clear goals pull scenes forward.',
      },
      {
        id: 'idea-3',
        title: 'Pick an honest length and frame ratio',
        detail: '15–60s teaser, 20m short, 90–120m feature. 2.39:1 for cinema, 9:16 for mobile.',
      },
      {
        id: 'idea-4',
        title: 'Build your 3-act outline',
        detail: 'Turn your premise into acts and scenes in one click.',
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
        title: 'Every scene must change something',
        detail: 'If a scene ends in the exact same state it started, sharpen or cut it.',
      },
      {
        id: 'script-2',
        title: 'Show action instead of speeches',
        detail: 'Replace “I am scared” with visible behavior like trembling hands or dropped keys.',
        example: '“The radio crackles with laughter. He freezes and slowly turns up the dial.”',
      },
      {
        id: 'script-3',
        title: 'Keep dialogue tight',
        detail: 'Short spoken lines (4–9 words) hit harder than long monologues.',
        actionId: 'add-act',
        actionLabel: 'Add Act',
      },
      {
        id: 'script-4',
        title: 'Break a scene into 4 shots',
        detail: 'Convert the selected scene directly into shot cards (~12 shots per minute).',
        actionId: 'break-scene',
        actionLabel: 'Break into 4 shots',
      },
    ],
  },
  cast: {
    title: 'How to set up characters & avatars',
    formulaLabel: 'Face Consistency',
    formulaText: '1 clear portrait + 3 fixed traits + 1 voice',
    cells: [
      {
        id: 'cast-1',
        title: 'Upload a sharp, evenly lit portrait',
        detail: 'Front or three-quarter angle without sunglasses or heavy shadows.',
        warning: 'Blurry distant photos break face consistency across shots.',
      },
      {
        id: 'cast-2',
        title: 'Lock 2–3 wardrobe traits',
        detail: 'Repeat the same jacket, hair, and key props inside scene prompts.',
      },
      {
        id: 'cast-3',
        title: 'Define voice tone & pace',
        detail: 'Distinct vocal profiles keep speakers easy to tell apart.',
      },
      {
        id: 'cast-4',
        title: 'Add your next character',
        detail: 'Organize every recurring hero before storyboarding.',
        actionId: 'add-hero',
        actionLabel: 'Add Hero',
      },
    ],
  },
  lookbook: {
    title: 'How to lock locations & visual style',
    formulaLabel: '3-Color Rule',
    formulaText: 'Base tone + secondary tone + 1 warm accent',
    cells: [
      {
        id: 'look-1',
        title: 'Upload 1–2 real location photos',
        detail: 'Real references lock mood faster than paragraphs of description.',
      },
      {
        id: 'look-2',
        title: 'Name the actual light source',
        detail: 'Use “soft dawn window” or “rain + warm lamp” instead of “nice lighting”.',
      },
      {
        id: 'look-3',
        title: 'Repeat one unified color palette',
        detail: 'Consistent tones unify long feature-length edits.',
      },
      {
        id: 'look-4',
        title: 'Add another location',
        detail: 'Capture every key setting with textures and lighting notes.',
        actionId: 'add-location',
        actionLabel: 'Add Location',
      },
    ],
  },
  storyboard: {
    title: 'How to build your storyboard',
    formulaLabel: '4-Shot Pattern',
    formulaText: 'Wide → Medium → Close-up → Detail',
    cells: [
      {
        id: 'sb-1',
        title: 'Start with a wide establishing view',
        detail: 'Show where the scene happens and the time of day in 4–5 seconds.',
      },
      {
        id: 'sb-2',
        title: 'Alternate shot sizes',
        detail: 'Avoid putting two identical framings back to back.',
      },
      {
        id: 'sb-3',
        title: 'Keep screen direction (180° rule)',
        detail: 'Keep dialogue eye-lines facing consistently throughout the scene.',
      },
      {
        id: 'sb-4',
        title: 'Keep shots short (3–6s)',
        detail: 'One clear action per shot animates cleanly.',
        actionId: 'add-shot',
        actionLabel: 'Add Shot',
      },
    ],
  },
  frame2frame: {
    title: 'How to turn 2 photos into motion',
    formulaLabel: 'Transition Rule',
    formulaText: 'Matched angle + matched light + 1 move + 3–8s',
    cells: [
      {
        id: 'f2f-1',
        title: 'Pick two closely matched photos',
        detail: 'Start pose and end pose should share background, outfit, and light.',
        example: 'Frame 1: looking down by the window. Frame 2: turns into warm light and smiles.',
        warning: 'Mixing unrelated scenes creates messy dissolves instead of real motion.',
      },
      {
        id: 'f2f-2',
        title: 'Choose clip duration',
        detail: '3–5s suits glances and steps; 8–10s suits slow camera glides.',
      },
      {
        id: 'f2f-3',
        title: 'Pick one natural camera move',
        detail: 'Push-in builds focus; lateral glide reveals the room.',
      },
      {
        id: 'f2f-4',
        title: 'Describe the motion in between',
        detail: 'Write one simple movement and scrub the preview bar to verify.',
        actionId: 'open-f2f-new',
        actionLabel: 'New Transition',
      },
    ],
  },
  audio: {
    title: 'How to layer voice & sound',
    formulaLabel: '3 Audio Layers',
    formulaText: 'Dialogue + Ambience + Restrained Score',
    cells: [
      {
        id: 'aud-1',
        title: 'Avoid dead digital silence',
        detail: 'Add subtle room tone, wind, or rain under every scene.',
      },
      {
        id: 'aud-2',
        title: 'Pause music before key lines',
        detail: 'One second of quiet makes important dialogue unforgettable.',
      },
      {
        id: 'aud-3',
        title: 'Keep music softer than speech',
        detail: 'Ensure words read effortlessly on the first listen.',
      },
      {
        id: 'aud-4',
        title: 'Add a sound or score cue',
        detail: 'Log music, ambience, or SFX notes right inside the project.',
        actionId: 'add-sound-cue',
        actionLabel: 'Add Sound Cue',
      },
    ],
  },
  timeline: {
    title: 'How to edit natural pacing',
    formulaLabel: 'Editing Rule',
    formulaText: 'Cut on motion · vary rhythm · trim dead air',
    cells: [
      {
        id: 'tl-1',
        title: 'Enter scenes late, leave early',
        detail: 'Trim waiting time before and after the main beat.',
      },
      {
        id: 'tl-2',
        title: 'Cut inside movement',
        detail: 'Switch shots mid-turn or mid-step so cuts feel invisible.',
      },
      {
        id: 'tl-3',
        title: 'Vary shot durations',
        detail: 'Alternate calm 6s frames with brisk 2–3s reactions.',
      },
      {
        id: 'tl-4',
        title: 'Run a full sequence preview',
        detail: 'Reorder shots with the arrows and watch the flow.',
        actionId: 'play-timeline',
        actionLabel: 'Play Cut',
      },
    ],
  },
  export: {
    title: 'Final check before rendering',
    formulaLabel: 'Release Check',
    formulaText: 'Idea → Cast → Shots → Sound → Cut',
    cells: [
      {
        id: 'exp-1',
        title: 'Review any open steps',
        detail: 'Tap any unfinished stage to polish missing details.',
      },
      {
        id: 'exp-2',
        title: 'Render in 1–3 minute blocks',
        detail: 'Lock Scene 1 completely before generating Scene 2.',
      },
      {
        id: 'exp-3',
        title: 'Download readable Film Plan',
        detail: 'Clean text document with acts, cast, lookbook, and shots.',
        actionId: 'download-plan',
        actionLabel: 'Download Plan (.txt)',
      },
      {
        id: 'exp-4',
        title: 'Export engine project file',
        detail: 'Structured JSON package holding all assets and Frame→Frame pairs.',
        actionId: 'export-json',
        actionLabel: 'Export Project',
      },
    ],
  },
};

export function getStepGuide(stepId: FilmStepId, lang: AppLanguage): StepGuideContent {
  return lang === 'en' ? GUIDES_EN[stepId] : GUIDES_RU[stepId];
}
