import type { AppLanguage } from '../types/piligrim';
import type { CameraMove, FilmAspectRatio, VoiceActorId } from '../types/filmStudio';

export type AggregatorCategory = 'video' | 'photo' | 'audio' | 'enhance' | 'text';

export type AggregatorWorkflowMode =
  | 'text2video'
  | 'img2video'
  | 'start_end'
  | 'text2image'
  | 'img2image'
  | 'voice_tts'
  | 'sfx_music'
  | 'upscale_4k'
  | 'restore'
  | 'script_mentor';

export type AggregatorEngineSupport = 'live-builtin' | 'gpu-worker' | 'prompt-package';

export interface AggregatorModelSpec {
  id: string;
  category: AggregatorCategory;
  name: string;
  vendor: string;
  bestForRu: string;
  bestForEn: string;
  hintRu: string;
  hintEn: string;
  speedRu: string;
  speedEn: string;
  support: AggregatorEngineSupport;
  recommendedModes: AggregatorWorkflowMode[];
  maxDurationSec?: number;
}

export interface AggregatorCategoryMeta {
  id: AggregatorCategory;
  labelRu: string;
  labelEn: string;
  shortDescRu: string;
  shortDescEn: string;
  defaultMode: AggregatorWorkflowMode;
  defaultModelId: string;
}

export interface AggregatorModeMeta {
  id: AggregatorWorkflowMode;
  category: AggregatorCategory;
  labelRu: string;
  labelEn: string;
  needsStartFrame: boolean;
  needsEndFrame: boolean;
  startLabelRu?: string;
  startLabelEn?: string;
  endLabelRu?: string;
  endLabelEn?: string;
}

export interface AggregatorGenerationItem {
  id: string;
  createdAt: string;
  category: AggregatorCategory;
  mode: AggregatorWorkflowMode;
  modelId: string;
  modelName: string;
  prompt: string;
  aspectRatio: FilmAspectRatio;
  durationSec: number;
  cameraMove: CameraMove;
  resultKind: 'video' | 'audio' | 'image' | 'transition' | 'prompt';
  mediaUrl?: string;
  startFrameUrl?: string;
  endFrameUrl?: string;
  engineNote: string;
  voiceActor?: VoiceActorId;
}

export const AGGREGATOR_CATEGORIES: AggregatorCategoryMeta[] = [
  {
    id: 'video',
    labelRu: 'Видео',
    labelEn: 'Video',
    shortDescRu: 'Текст → клип, оживление фото, переход Старт → Финал',
    shortDescEn: 'Text to clip, animate photo, Start → End transition',
    defaultMode: 'text2video',
    defaultModelId: 'veo-3-1',
  },
  {
    id: 'photo',
    labelRu: 'Фото',
    labelEn: 'Photo',
    shortDescRu: 'Кинокадры, постеры, портреты и единый стиль героев',
    shortDescEn: 'Cinema frames, posters, portraits & hero consistency',
    defaultMode: 'text2image',
    defaultModelId: 'flux-1-gpu',
  },
  {
    id: 'audio',
    labelRu: 'Аудио',
    labelEn: 'Audio',
    shortDescRu: 'Живая озвучка реплик прямо здесь, шумы и саундтрек',
    shortDescEn: 'Live studio voice acting here, Foley SFX & score',
    defaultMode: 'voice_tts',
    defaultModelId: 'gemini-tts',
  },
  {
    id: 'enhance',
    labelRu: 'Апскейл',
    labelEn: 'Upscale',
    shortDescRu: 'Повышение резкости до 4K, чистка лиц и фактуры',
    shortDescEn: '4K sharpening, face detail recovery & texture cleanup',
    defaultMode: 'upscale_4k',
    defaultModelId: 'topaz-4k',
  },
  {
    id: 'text',
    labelRu: 'Сценарий',
    labelEn: 'Script',
    shortDescRu: 'ИИ-наставник, структура сцен и точные промпты под движки',
    shortDescEn: 'AI mentor, scene structure & engine-ready prompts',
    defaultMode: 'script_mentor',
    defaultModelId: 'gemini-helium-script',
  },
];

export const AGGREGATOR_MODES: AggregatorModeMeta[] = [
  {
    id: 'text2video',
    category: 'video',
    labelRu: 'Текст → Видео',
    labelEn: 'Text → Video',
    needsStartFrame: false,
    needsEndFrame: false,
  },
  {
    id: 'img2video',
    category: 'video',
    labelRu: 'Оживить фото',
    labelEn: 'Animate Photo',
    needsStartFrame: true,
    needsEndFrame: false,
    startLabelRu: 'Исходное фото',
    startLabelEn: 'Source photo',
  },
  {
    id: 'start_end',
    category: 'video',
    labelRu: 'Старт → Финал',
    labelEn: 'Start → End',
    needsStartFrame: true,
    needsEndFrame: true,
    startLabelRu: 'Первый кадр',
    startLabelEn: 'Start frame',
  },
  {
    id: 'text2image',
    category: 'photo',
    labelRu: 'Создать кадр',
    labelEn: 'Create Frame',
    needsStartFrame: false,
    needsEndFrame: false,
  },
  {
    id: 'img2image',
    category: 'photo',
    labelRu: 'По референсу',
    labelEn: 'From Reference',
    needsStartFrame: true,
    needsEndFrame: false,
    startLabelRu: 'Фото-референс',
    startLabelEn: 'Reference photo',
  },
  {
    id: 'voice_tts',
    category: 'audio',
    labelRu: 'Озвучить реплику',
    labelEn: 'Voice Line',
    needsStartFrame: false,
    needsEndFrame: false,
  },
  {
    id: 'sfx_music',
    category: 'audio',
    labelRu: 'Звуки и музыка',
    labelEn: 'SFX & Music',
    needsStartFrame: false,
    needsEndFrame: false,
  },
  {
    id: 'upscale_4k',
    category: 'enhance',
    labelRu: 'До 4K детализации',
    labelEn: '4K Upscale',
    needsStartFrame: true,
    needsEndFrame: false,
    startLabelRu: 'Кадр для улучшения',
    startLabelEn: 'Frame to upscale',
  },
  {
    id: 'restore',
    category: 'enhance',
    labelRu: 'Убрать шум / мыло',
    labelEn: 'Denoise / Restore',
    needsStartFrame: true,
    needsEndFrame: false,
    startLabelRu: 'Исходный кадр',
    startLabelEn: 'Original frame',
  },
  {
    id: 'script_mentor',
    category: 'text',
    labelRu: 'Разбор с наставником',
    labelEn: 'Mentor Breakdown',
    needsStartFrame: false,
    needsEndFrame: false,
  },
];

export const AGGREGATOR_MODELS: AggregatorModelSpec[] = [
  // VIDEO (14 models)
  {
    id: 'veo-3-1',
    category: 'video',
    name: 'Google Veo 3.1',
    vendor: 'Google',
    bestForRu: 'Физика света и плавные переходы Старт → Финал',
    bestForEn: 'Realistic light physics & smooth Start → End morphs',
    hintRu: 'Опишите 1 понятное движение камеры и физический свет.',
    hintEn: 'Describe 1 clear camera move and real physical light source.',
    speedRu: '1080p · 8с',
    speedEn: '1080p · 8s',
    support: 'prompt-package',
    recommendedModes: ['start_end', 'text2video', 'img2video'],
    maxDurationSec: 10,
  },
  {
    id: 'wan-2-2-open',
    category: 'video',
    name: 'Wan 2.2 (Open / ZeroGPU)',
    vendor: 'Alibaba Open',
    bestForRu: 'Лучшая открытая кинофизика — бесплатно на Hugging Face или своём GPU',
    bestForEn: 'Top open-source cinema motion — free on HF ZeroGPU or own GPU',
    hintRu: 'Опишите физическое действие на английском (шаг, ветер, свет).',
    hintEn: 'Write concrete physical action (gait, wind, light).',
    speedRu: '720p · 5–10с',
    speedEn: '720p · 5–10s',
    support: 'gpu-worker',
    recommendedModes: ['img2video', 'text2video', 'start_end'],
    maxDurationSec: 10,
  },
  {
    id: 'wan-2-1-gpu',
    category: 'video',
    name: 'Wan 2.1 I2V (GPU)',
    vendor: 'Open-Source',
    bestForRu: 'Прямой рендер MP4 на вашем GPU (RunPod / Vast.ai)',
    bestForEn: 'Direct MP4 render on your GPU worker (RunPod / Vast.ai)',
    hintRu: 'При подключённом GPU рендерит живой MP4 прямо в плеер.',
    hintEn: 'When your GPU is connected, outputs real MP4 right here.',
    speedRu: 'GPU ~40с',
    speedEn: 'GPU ~40s',
    support: 'gpu-worker',
    recommendedModes: ['img2video', 'start_end', 'text2video'],
    maxDurationSec: 8,
  },
  {
    id: 'seedance-2-6',
    category: 'video',
    name: 'Seedance 2.6',
    vendor: 'ByteDance',
    bestForRu: 'Посекундный таймкод, длинные дубли и мульти-референс',
    bestForEn: 'Second-by-second timecodes, long takes & multi-ref',
    hintRu: 'Разбейте сцену по секундам: 0–2с взгляд, 2–5с шаг и поворот.',
    hintEn: 'Split action by seconds: 0–2s gaze, 2–5s step & head turn.',
    speedRu: '1080p · 10с',
    speedEn: '1080p · 10s',
    support: 'prompt-package',
    recommendedModes: ['text2video', 'img2video', 'start_end'],
    maxDurationSec: 10,
  },
  {
    id: 'seedance-2-5-flash',
    category: 'video',
    name: 'Seedance 2.5 Flash',
    vendor: 'ByteDance',
    bestForRu: 'Сложные динамичные сцены и быстрые черновики',
    bestForEn: 'Dynamic action scenes & fast multi-detail iterations',
    hintRu: 'Отлично подходит для проверки композиции перед финалом.',
    hintEn: 'Great for testing blocking and pacing before final render.',
    speedRu: '720p · 10с',
    speedEn: '720p · 10s',
    support: 'prompt-package',
    recommendedModes: ['text2video', 'img2video'],
    maxDurationSec: 10,
  },
  {
    id: 'seedance-2-0-mini',
    category: 'video',
    name: 'Seedance 2.0 Mini',
    vendor: 'ByteDance',
    bestForRu: 'Быстрая генерация динамики из текста и фото',
    bestForEn: 'Lightweight fast text- and image-to-video',
    hintRu: 'Чёткое одно движение без лишней массовки.',
    hintEn: 'Keep one clear movement per clip.',
    speedRu: '480p · 10с',
    speedEn: '480p · 10s',
    support: 'prompt-package',
    recommendedModes: ['img2video', 'text2video'],
    maxDurationSec: 10,
  },
  {
    id: 'runway-gen-4',
    category: 'video',
    name: 'Runway Gen-4',
    vendor: 'Runway',
    bestForRu: 'Точный контроль пластики, рук и движения актёра',
    bestForEn: 'Precise motion, hand action & identity lock',
    hintRu: 'Отлично держит образ при прикреплённом первом фото.',
    hintEn: 'Locks subject identity tightly when start frame is attached.',
    speedRu: '720p · 10с',
    speedEn: '720p · 10s',
    support: 'prompt-package',
    recommendedModes: ['img2video', 'text2video'],
    maxDurationSec: 10,
  },
  {
    id: 'runway-act-two',
    category: 'video',
    name: 'Runway Act-Two',
    vendor: 'Runway',
    bestForRu: 'Перенос мимики и движений с референс-видео на героя',
    bestForEn: 'Transfers facial acting & movement from reference video',
    hintRu: 'Запишите 5–15 сек актёрской игры и перенесите на персонажа.',
    hintEn: 'Record real performance clip and drive the character face.',
    speedRu: '720p · 30с',
    speedEn: '720p · 30s',
    support: 'prompt-package',
    recommendedModes: ['img2video'],
    maxDurationSec: 30,
  },
  {
    id: 'kling-2-1',
    category: 'video',
    name: 'Kling 2.1 Pro',
    vendor: 'Kuaishou',
    bestForRu: 'Крупные лица, живая мимика и естественная динамика',
    bestForEn: 'Close-up faces, micro-expressions & natural motion',
    hintRu: 'Добавьте эмоцию в конце фразы: сдержанная улыбка, лёгкое дыхание.',
    hintEn: 'Close prompt with subtle acting cue: calm breath, faint smile.',
    speedRu: '1080p · 10с',
    speedEn: '1080p · 10s',
    support: 'prompt-package',
    recommendedModes: ['img2video', 'start_end'],
    maxDurationSec: 10,
  },
  {
    id: 'kling-motion-2-6',
    category: 'video',
    name: 'Kling Motion 2.6',
    vendor: 'Kuaishou',
    bestForRu: 'Перенос движений из видео-референса на персонажа',
    bestForEn: 'Motion control transfer onto portraits and scenes',
    hintRu: 'Удобно для сложных жестов, танца и ходьбы.',
    hintEn: 'Ideal for walking, choreography, and precise hand control.',
    speedRu: '720p · 10с',
    speedEn: '720p · 10s',
    support: 'prompt-package',
    recommendedModes: ['img2video'],
    maxDurationSec: 10,
  },
  {
    id: 'luma-ray-3-2',
    category: 'video',
    name: 'Luma Ray 3.2',
    vendor: 'Luma Labs',
    bestForRu: 'Сложные облёты камеры и воздушные 3D-пролёты',
    bestForEn: 'Complex camera orbits & sweeping 3D flythroughs',
    hintRu: 'Идеально для общих планов, архитектуры и пейзажей.',
    hintEn: 'Ideal for establishing shots, architecture & drone orbits.',
    speedRu: '1080p · 5с',
    speedEn: '1080p · 5s',
    support: 'prompt-package',
    recommendedModes: ['start_end', 'text2video'],
    maxDurationSec: 8,
  },
  {
    id: 'ltx-2-5',
    category: 'video',
    name: 'LTX 2.5 (Open)',
    vendor: 'Lightricks',
    bestForRu: 'Очень быстрые прогоны (в 2–3× быстрее конкурентов)',
    bestForEn: 'Ultra-fast open-source previews & camera experiments',
    hintRu: 'Бесплатно доступен на Hugging Face Spaces ZeroGPU.',
    hintEn: 'Available free on Hugging Face Spaces ZeroGPU.',
    speedRu: '720p · 10с',
    speedEn: '720p · 10s',
    support: 'prompt-package',
    recommendedModes: ['text2video', 'img2video'],
    maxDurationSec: 10,
  },
  {
    id: 'minimax-h3-max',
    category: 'video',
    name: 'MiniMax H3 Max',
    vendor: 'MiniMax',
    bestForRu: 'Выразительные сцены, плавная анимация и динамика',
    bestForEn: 'Expressive storytelling & fluid complex motion',
    hintRu: 'Хорошо держит свет и силуэты в сложных планах.',
    hintEn: 'Strong silhouette control and dramatic lighting.',
    speedRu: '720p · 10с',
    speedEn: '720p · 10s',
    support: 'prompt-package',
    recommendedModes: ['img2video', 'text2video'],
    maxDurationSec: 10,
  },
  {
    id: 'gemini-omni-flash',
    category: 'video',
    name: 'Gemini Omni Flash',
    vendor: 'Google',
    bestForRu: 'Видео по тексту, референсам и мульти-сценам',
    bestForEn: 'Reference-guided video generation & extension',
    hintRu: 'Поддерживает правку и продление ролика по шагам.',
    hintEn: 'Supports multi-turn editing and extension via API.',
    speedRu: '720p · 8–10с',
    speedEn: '720p · 8–10s',
    support: 'prompt-package',
    recommendedModes: ['text2video', 'img2video'],
    maxDurationSec: 10,
  },

  // PHOTO (9 models)
  {
    id: 'flux-1-gpu',
    category: 'photo',
    name: 'FLUX.1 (свой GPU)',
    vendor: 'Black Forest',
    bestForRu: 'Фотореализм, живая кожа и прямой рендер на своём GPU',
    bestForEn: 'Photoreal skin, cinema stills & direct GPU render',
    hintRu: 'Пишите как фотограф: 35mm, мягкий боковой свет, зерно.',
    hintEn: 'Write like a photographer: 35mm lens, soft side light, film grain.',
    speedRu: 'GPU ~6с',
    speedEn: 'GPU ~6s',
    support: 'gpu-worker',
    recommendedModes: ['text2image', 'img2image'],
  },
  {
    id: 'flux-2-pro',
    category: 'photo',
    name: 'FLUX 2 Pro',
    vendor: 'Black Forest',
    bestForRu: 'Максимальная детализация лиц, ткани и кинематографичный свет',
    bestForEn: 'Ultra-detailed faces, textures & natural optics',
    hintRu: 'Укажите объектив (50mm f/1.4) и характер источника света.',
    hintEn: 'Specify lens focal length and real light source.',
    speedRu: '2K–4K',
    speedEn: '2K–4K',
    support: 'prompt-package',
    recommendedModes: ['text2image', 'img2image'],
  },
  {
    id: 'nano-banana-3',
    category: 'photo',
    name: 'Nano Banana 3',
    vendor: 'Google',
    bestForRu: 'Правки кадра, смена света, одежды и единый герой',
    bestForEn: 'Consistent hero sheets, relighting & wardrobe edits',
    hintRu: 'Идеально для фиксации лица до отправки в видеомодель.',
    hintEn: 'Ideal for locking faces before sending to video models.',
    speedRu: '1K–4K',
    speedEn: '1K–4K',
    support: 'prompt-package',
    recommendedModes: ['img2image', 'text2image'],
  },
  {
    id: 'gpt-image-2-6',
    category: 'photo',
    name: 'GPT Image 2.6',
    vendor: 'OpenAI',
    bestForRu: 'Точное следование сложному сюжету и композиции',
    bestForEn: 'High-precision prompt adherence & complex scenes',
    hintRu: 'Хорошо понимает многообъектные сцены и надписи.',
    hintEn: 'Handles multi-subject layouts and exact text reliably.',
    speedRu: '4K',
    speedEn: '4K',
    support: 'prompt-package',
    recommendedModes: ['text2image', 'img2image'],
  },
  {
    id: 'krea-2-5-pro',
    category: 'photo',
    name: 'KREA 2.5 Pro',
    vendor: 'Krea',
    bestForRu: 'Живые кинокадры, портреты и текстурная фотография',
    bestForEn: 'Editorial cinema portraits & organic film texture',
    hintRu: 'Сильно работает со светом в контровом и вечернем кадре.',
    hintEn: 'Shines with backlighting and golden-hour realism.',
    speedRu: '2K',
    speedEn: '2K',
    support: 'prompt-package',
    recommendedModes: ['text2image', 'img2image'],
  },
  {
    id: 'ideogram-3',
    category: 'photo',
    name: 'Ideogram V4',
    vendor: 'Ideogram',
    bestForRu: 'Постеры, обложки и идеально читаемый текст без ошибок',
    bestForEn: 'Posters, covers & crisp error-free typography',
    hintRu: 'Укажите точный текст заголовка в кавычках.',
    hintEn: 'Put exact headline text inside quotes.',
    speedRu: '2K',
    speedEn: '2K',
    support: 'prompt-package',
    recommendedModes: ['text2image'],
  },
  {
    id: 'recraft-v3',
    category: 'photo',
    name: 'Recraft V4.1',
    vendor: 'Recraft',
    bestForRu: 'Чистый дизайн, вектор, иконки и фирменный стиль',
    bestForEn: 'Brand systems, clean vectors, icons & layouts',
    hintRu: 'Подходит для логотипов, обложек и единого стиля канала.',
    hintEn: 'Best for logo marks, editorial graphics & UI assets.',
    speedRu: 'SVG / 2K',
    speedEn: 'SVG / 2K',
    support: 'prompt-package',
    recommendedModes: ['text2image', 'img2image'],
  },
  {
    id: 'qwen-image-2',
    category: 'photo',
    name: 'Qwen Image 2 (Open)',
    vendor: 'Alibaba Open',
    bestForRu: 'Арт, иллюстрации и сильные многоязычные промпты',
    bestForEn: 'Rich illustrations & open-source multilingual prompts',
    hintRu: 'Отлично понимает русский и английский без перевода.',
    hintEn: 'Strong style versatility on open-source weights.',
    speedRu: 'Open · 2K',
    speedEn: 'Open · 2K',
    support: 'prompt-package',
    recommendedModes: ['text2image', 'img2image'],
  },
  {
    id: 'seedream-5-pro',
    category: 'photo',
    name: 'Seedream 5 Pro',
    vendor: 'ByteDance',
    bestForRu: 'Выразительные кадры для превью, YouTube и соцсетей',
    bestForEn: 'Vibrant high-contrast stills for covers & social',
    hintRu: 'Добавьте контрастную палитру из двух основных цветов.',
    hintEn: 'Pair two contrasting tones for strong thumbnail pop.',
    speedRu: '3K',
    speedEn: '3K',
    support: 'prompt-package',
    recommendedModes: ['text2image'],
  },

  // AUDIO (7 models)
  {
    id: 'gemini-tts',
    category: 'audio',
    name: 'Gemini Studio Voice',
    vendor: 'Google',
    bestForRu: 'Живая озвучка реплик прямо здесь с выгрузкой WAV',
    bestForEn: 'Live voice acting synthesis right here (WAV)',
    hintRu: 'Введите реплику (до 600 символов) и выберите голос.',
    hintEn: 'Type a dialogue line (up to 600 chars) and pick a voice.',
    speedRu: 'Живой WAV',
    speedEn: 'Live WAV',
    support: 'live-builtin',
    recommendedModes: ['voice_tts'],
  },
  {
    id: 'elevenlabs-48k',
    category: 'audio',
    name: 'ElevenLabs v4 48kHz',
    vendor: 'ElevenLabs',
    bestForRu: 'Кинодубляж, шёпот, дыхание и глубокие эмоции',
    bestForEn: 'Cinema dubbing, whispers, breaths & subtle acting',
    hintRu: 'Используйте паузы «...» и эмоцию голоса.',
    hintEn: 'Use ellipses for pacing and specify mic distance.',
    speedRu: '48 кГц',
    speedEn: '48 kHz',
    support: 'prompt-package',
    recommendedModes: ['voice_tts'],
  },
  {
    id: 'suno-v6',
    category: 'audio',
    name: 'Suno V6',
    vendor: 'Suno',
    bestForRu: 'Полноценные треки с вокалом, битом и инструментами',
    bestForEn: 'Full songs with vocals, arrangement & cinema mood',
    hintRu: 'Задайте жанр, темп, настроение и текст припева.',
    hintEn: 'Specify genre, tempo, mood, and optional lyrics.',
    speedRu: 'До 4 мин',
    speedEn: 'Up to 4m',
    support: 'prompt-package',
    recommendedModes: ['sfx_music'],
  },
  {
    id: 'lyria-4',
    category: 'audio',
    name: 'Lyria 4 Score',
    vendor: 'Google',
    bestForRu: 'Оригинальная музыка и саундтрек под настроение сцены',
    bestForEn: 'Original film score & instrumental stems by mood',
    hintRu: 'Укажите инструмент, динамику и эмоциональный тон.',
    hintEn: 'Specify lead instrument, pacing build & emotional tone.',
    speedRu: '45с–3 мин',
    speedEn: '45s–3m',
    support: 'prompt-package',
    recommendedModes: ['sfx_music'],
  },
  {
    id: 'hunyuan-foley',
    category: 'audio',
    name: 'HunyuanVideo-Foley',
    vendor: 'Tencent Open',
    bestForRu: 'Точные шумы шагов, дождя, дверей под готовое видео',
    bestForEn: 'Frame-synced footsteps, rain & ambient Foley SFX',
    hintRu: 'Опишите 3 слоя: фон, движение и близкий акцент.',
    hintEn: 'Describe 3 layers: ambience, action, and close accent.',
    speedRu: 'Стем SFX',
    speedEn: 'SFX stem',
    support: 'prompt-package',
    recommendedModes: ['sfx_music'],
  },
  {
    id: 'mirelo-atmos',
    category: 'audio',
    name: 'Mirelo Atmos SFX',
    vendor: 'Mirelo',
    bestForRu: 'Непрерывный Room Tone и атмосфера, склеивающие кадры',
    bestForEn: 'Continuous room tone & ambient acoustic glue',
    hintRu: 'Держите одну атмосферу под всей сценой без скачков.',
    hintEn: 'Keep one consistent ambient bed across cuts.',
    speedRu: 'Atmos',
    speedEn: 'Atmos',
    support: 'prompt-package',
    recommendedModes: ['sfx_music'],
  },
  {
    id: 'whisper-stt',
    category: 'audio',
    name: 'Whisper STT (Open)',
    vendor: 'OpenAI Open',
    bestForRu: 'Расшифровка речи в текст и субтитры SRT',
    bestForEn: 'Speech transcription & SRT subtitle timing',
    hintRu: 'Отлично подходит для субтитров YouTube и сценариев.',
    hintEn: 'Best for fast subtitles and dialogue transcripts.',
    speedRu: 'Open · SRT',
    speedEn: 'Open · SRT',
    support: 'prompt-package',
    recommendedModes: ['voice_tts'],
  },

  // ENHANCE / UPSCALE (5 models)
  {
    id: 'topaz-4k',
    category: 'enhance',
    name: 'Topaz Video 4K',
    vendor: 'Topaz',
    bestForRu: 'Подтягивает готовое видео до чёткого 4K без мерцания',
    bestForEn: 'Crisp 4K video upscaling & temporal stabilization',
    hintRu: 'Используйте после отбора дублей перед финальной покраской.',
    hintEn: 'Apply after picture lock before final color grade.',
    speedRu: '4K видео',
    speedEn: '4K video',
    support: 'prompt-package',
    recommendedModes: ['upscale_4k', 'restore'],
  },
  {
    id: 'recraft-clarity',
    category: 'enhance',
    name: 'Recraft Clarity 4K',
    vendor: 'Recraft',
    bestForRu: 'Максимальная чёткость портретов, глаз и кожи на фото',
    bestForEn: 'High-clarity portrait, eye & skin detail upscaling',
    hintRu: 'Сохраняйте естественное зерно без цифровой резкости.',
    hintEn: 'Keep sharpening balanced for natural skin texture.',
    speedRu: '4K фото',
    speedEn: '4K photo',
    support: 'prompt-package',
    recommendedModes: ['upscale_4k'],
  },
  {
    id: 'seedvr-2',
    category: 'enhance',
    name: 'SeedVR 2 Restore',
    vendor: 'ByteDance',
    bestForRu: 'Спасает тёмные ночные кадры и убирает цифровой шум',
    bestForEn: 'Recovers dark night footage & removes compression noise',
    hintRu: 'Полезно для ночных сцен под дождём и архивов.',
    hintEn: 'Best for rainy night clips and compressed footage.',
    speedRu: 'Денойз',
    speedEn: 'Denoise',
    support: 'prompt-package',
    recommendedModes: ['restore'],
  },
  {
    id: 'beeble-switchlight',
    category: 'enhance',
    name: 'Beeble SwitchLight 3.0',
    vendor: 'Beeble',
    bestForRu: 'Пересвет сцены (PBR Relighting) для стыковки разных ИИ-кадров',
    bestForEn: 'PBR relighting to match light across AI shots',
    hintRu: 'Выравнивает направление света между разными моделями.',
    hintEn: 'Aligns key light direction cleanly across cuts.',
    speedRu: 'PBR свет',
    speedEn: 'PBR light',
    support: 'prompt-package',
    recommendedModes: ['restore', 'upscale_4k'],
  },
  {
    id: 'bg-cleaner',
    category: 'enhance',
    name: 'Удаление фона / знаков',
    vendor: 'Open Tools',
    bestForRu: 'Чистый вырез героя на прозрачный PNG и очистка кадра',
    bestForEn: 'Clean subject cutout (PNG) & frame cleanup',
    hintRu: 'Удобно готовить референсы персонажей перед композицией.',
    hintEn: 'Prepare clean hero references before compositing.',
    speedRu: 'PNG / 4K',
    speedEn: 'PNG / 4K',
    support: 'prompt-package',
    recommendedModes: ['restore'],
  },

  // TEXT / SCRIPT (3 models)
  {
    id: 'gemini-helium-script',
    category: 'text',
    name: 'ИИ-Наставник (Gemini)',
    vendor: 'Google',
    bestForRu: 'Прямо здесь разбирает замысел, сцены и промпты',
    bestForEn: 'Live coaching right here with ready cinema prompts',
    hintRu: 'Опишите сцену или замысел — наставник разложит по шагам.',
    hintEn: 'Describe your story or scene — mentor structures every step.',
    speedRu: 'Работает',
    speedEn: 'Live now',
    support: 'live-builtin',
    recommendedModes: ['script_mentor'],
  },
  {
    id: 'film-crew-qc',
    category: 'text',
    name: 'Кинокоманда + ОТК',
    vendor: 'Piligrim',
    bestForRu: 'Полный фильм: сценарий, герои, локации, раскадровка',
    bestForEn: 'Full film package: script, heroes, sets & QC check',
    hintRu: 'Откройте для создания полноценного многосценового фильма.',
    hintEn: 'Use when building a multi-scene short or feature film.',
    speedRu: '9 шагов',
    speedEn: '9 steps',
    support: 'live-builtin',
    recommendedModes: ['script_mentor'],
  },
  {
    id: 'screenplay-pack',
    category: 'text',
    name: 'Сценарий под Claude / GPT',
    vendor: 'Universal',
    bestForRu: 'Готовый промпт-пакет для развёрнутого сценария и диалогов',
    bestForEn: 'Structured screenplay prompt pack for Claude / GPT',
    hintRu: 'Сохраняет полный драматический контекст, мир и персонажей.',
    hintEn: 'Preserves full story arc, world rules, and character voice.',
    speedRu: 'Сценарий',
    speedEn: 'Script',
    support: 'prompt-package',
    recommendedModes: ['script_mentor'],
  },
];

export interface InstantMentorTip {
  stageNumber: number;
  stageTitle: string;
  guidance: string;
  whyItHelps: string;
  checklist: string[];
  quickReplies: string[];
  nextActionLabel: string;
  nextActionKind: 'apply_prompt' | 'switch_model' | 'upload_frame' | 'set_ratio' | 'generate' | 'none';
}

export function getModesForCategory(category: AggregatorCategory): AggregatorModeMeta[] {
  return AGGREGATOR_MODES.filter((m) => m.category === category);
}

export function getModelsForCategory(category: AggregatorCategory): AggregatorModelSpec[] {
  return AGGREGATOR_MODELS.filter((m) => m.category === category);
}

export function getModelById(id: string): AggregatorModelSpec | undefined {
  return AGGREGATOR_MODELS.find((m) => m.id === id);
}

export function getInstantMentorTip(params: {
  lang: AppLanguage;
  category: AggregatorCategory;
  mode: AggregatorWorkflowMode;
  model: AggregatorModelSpec;
  prompt: string;
  hasStartFrame: boolean;
  hasEndFrame: boolean;
  hasResult: boolean;
  gpuConnected: boolean;
}): InstantMentorTip {
  const isEn = params.lang === 'en';
  const modeMeta = AGGREGATOR_MODES.find((m) => m.id === params.mode);
  const needsStart = Boolean(modeMeta?.needsStartFrame);
  const needsEnd = Boolean(modeMeta?.needsEndFrame);
  const promptLen = params.prompt.trim().length;

  if (params.hasResult) {
    return isEn
      ? {
          stageNumber: 4,
          stageTitle: '04. Review & Refine',
          guidance:
            'Your result is saved in the history below. Check light consistency and motion smoothness — or tap “Open in Cinema Studio” to continue into a full multi-shot reel.',
          whyItHelps: 'Iterating one detail at a time gives cleaner cinema quality than regenerating blindly.',
          checklist: [
            'Download or copy the finished prompt/media',
            'If motion feels rushed, try 5s → 8s or switch to Veo 3.1',
            'Move winning shots straight into a full project',
          ],
          quickReplies: [
            'How do I make this shot more cinematic?',
            'What sound effects fit this clip?',
            'Suggest the next shot in the sequence',
          ],
          nextActionLabel: 'Polish prompt with Mentor',
          nextActionKind: 'apply_prompt',
        }
      : {
          stageNumber: 4,
          stageTitle: '04. Проверка и доводка',
          guidance:
            'Результат уже сохранён в ленте истории ниже. Проверьте свет и плавность движения — или нажмите «В киностудию», чтобы продолжить сборку полноценного ролика.',
          whyItHelps: 'Точечная правка одного параметра даёт кинокачество быстрее, чем случайные перегенерации.',
          checklist: [
            'Скачайте файл или скопируйте готовый промпт',
            'Если движение резкое — смягчите камеру или увеличьте длину',
            'Перенесите удачный кадр в проект для монтажа',
          ],
          quickReplies: [
            'Как сделать этот кадр ещё кинематографичнее?',
            'Какой звук и шумы подойдут к этой сцене?',
            'Придумай следующий кадр для склейки',
          ],
          nextActionLabel: 'Усилить промпт через ИИ',
          nextActionKind: 'apply_prompt',
        };
  }

  if (needsStart && !params.hasStartFrame) {
    return isEn
      ? {
          stageNumber: 2,
          stageTitle: '02. Attach Your Frame',
          guidance: `Mode “${modeMeta?.labelEn}” works best when you upload a clear reference photo first. Tap the photo zone to lock the character's face and outfit.`,
          whyItHelps: 'A start frame eliminates AI face drift and makes motion predictable on the very first run.',
          checklist: [
            'Use a sharp photo with clear lighting',
            needsEnd ? 'Upload a second photo for the ending pose' : 'Check 16:9 or 9:16 framing',
            'Write one short action between frames',
          ],
          quickReplies: [
            'What kind of photo gives the best animation?',
            'Which model holds faces best?',
            'Write a prompt for a smooth camera move',
          ],
          nextActionLabel: 'Upload photo',
          nextActionKind: 'upload_frame',
        }
      : {
          stageNumber: 2,
          stageTitle: '02. Загрузите кадр-основу',
          guidance: `Для режима «${modeMeta?.labelRu}» сначала прикрепите чёткое фото. Это закрепит лицо, одежду и свет, чтобы нейросеть не «поплыла» при движении.`,
          whyItHelps: 'Стартовый кадр убирает искажения лица и экономит до 3–4 лишних попыток.',
          checklist: [
            'Выберите резкое фото без сильного размытия',
            needsEnd ? 'Добавьте конечное фото для точного финала' : 'Проверьте формат 16:9 или 9:16',
            'Опишите одно понятное действие в кадре',
          ],
          quickReplies: [
            'Какое фото лучше всего оживает в видео?',
            'Какая модель лучше держит лицо?',
            'Помоги описать движение камеры',
          ],
          nextActionLabel: 'Загрузить фото',
          nextActionKind: 'upload_frame',
        };
  }

  if (promptLen < 12) {
    const isVoice = params.category === 'audio' && params.mode === 'voice_tts';
    return isEn
      ? {
          stageNumber: 1,
          stageTitle: isVoice ? '01. Write the Spoken Line' : '01. Start With One Clear Idea',
          guidance: isVoice
            ? 'Type or dictate the exact line you want spoken (up to 600 chars). Gemini Studio Voice will synthesize a real downloadable WAV stem right here.'
            : `Write 1 simple sentence describing WHO is in frame, WHAT happens, and the LIGHT mood. I will upgrade it for ${params.model.name} automatically.`,
          whyItHelps: isVoice
            ? 'Short, punctuated lines sound far more human and expressive.'
            : 'Clear physical details beat vague buzzwords like “4k masterpiece”.',
          checklist: isVoice
            ? [
                'Keep lines natural and add pauses with “...”',
                'Pick a matching voice actor below',
                'Tap Generate to listen & download WAV',
              ]
            : [
                'Subject + clothing or key detail',
                '1 simple physical action or mood',
                'Light source (golden sun, rain neon, window)',
              ],
          quickReplies: isVoice
            ? [
                'Write a calm cinematic opening narration',
                'Make a tense thriller dialogue line',
                'Which voice actor fits a warm drama?',
              ]
            : [
                'Give me a strong 1-sentence scene idea',
                'Write a prompt for rainy night noir',
                'Which model should I pick for my task?',
              ],
          nextActionLabel: isVoice ? 'Draft a line with Mentor' : 'Write prompt with Mentor',
          nextActionKind: 'apply_prompt',
        }
      : {
          stageNumber: 1,
          stageTitle: isVoice ? '01. Напишите реплику' : '01. Начните с одной фразы',
          guidance: isVoice
            ? 'Введите или надиктуйте голосом точную фразу (до 600 символов). Встроенный студийный синтез сразу создаст живую дорожку WAV для скачивания.'
            : `Напишите простыми словами: КТО в кадре, ЧТО делает и КАКОЙ свет вокруг. Я сам доведу фразу до уровня кинопромпта под ${params.model.name}.`,
          whyItHelps: isVoice
            ? 'Живые паузы и знаки препинания делают интонацию по-настоящему актёрской.'
            : 'Физический свет и конкретное действие дают результат на порядок лучше слов вроде «4k masterpiece».',
          checklist: isVoice
            ? [
                'Добавьте естественные паузы через «...»',
                'Выберите голос актёра под характер героя',
                'Нажмите «Озвучить сейчас» и скачайте WAV',
              ]
            : [
                'Кто или что в кадре (внешность, одежда)',
                'Одно понятное действие или эмоция',
                'Источник света (окно, дождь, закат, лампа)',
              ],
          quickReplies: isVoice
            ? [
                'Напиши спокойную фразу для начала фильма',
                'Придумай напряжённую реплику триллера',
                'Какой голос лучше подойдёт для драмы?',
              ]
            : [
                'Подскажи сильную идею для сцены',
                'Собери промпт: ночной город и дождь',
                'Какую модель выбрать под мою задачу?',
              ],
          nextActionLabel: isVoice ? 'Придумать реплику' : 'Усилить идею с ИИ',
          nextActionKind: 'apply_prompt',
        };
  }

  return isEn
    ? {
        stageNumber: 3,
        stageTitle: '03. Ready to Launch',
        guidance:
          params.model.support === 'live-builtin'
            ? `Everything is set for ${params.model.name}. Tap the main gold button to run live synthesis right in this window.`
            : params.model.support === 'gpu-worker' && params.gpuConnected
              ? `Your virtual GPU worker is connected. Launch directly to render real media at raw GPU cost.`
              : `Your setup for ${params.model.name} is ready. You can either ask me to sharpen the prompt first, or launch now to save the live preview and engine-ready package.`,
        whyItHelps: 'Double-checking camera move and aspect ratio before launch prevents awkward framing.',
        checklist: [
          `Model: ${params.model.name}`,
          `Draft: ${promptLen} chars ready`,
          needsStart && params.hasStartFrame
            ? 'Start frame attached'
            : 'Format & camera move set',
        ],
        quickReplies: [
          'Double-check my prompt before launch',
          'Is a better model available for this shot?',
          'How do I lower render cost with my own GPU?',
        ],
        nextActionLabel: 'Launch now',
        nextActionKind: 'generate',
      }
    : {
        stageNumber: 3,
        stageTitle: '03. Готово к запуску',
        guidance:
          params.model.support === 'live-builtin'
            ? `Всё готово для ${params.model.name}. Нажимайте главную золотую кнопку — результат появится прямо здесь.`
            : params.model.support === 'gpu-worker' && params.gpuConnected
              ? `Ваша виртуальная видеокарта подключена. Нажмите запуск для прямого рендера без наценки.`
              : `Настройка под ${params.model.name} готова. Можно сначала усилить промпт через наставника или сразу нажать запуск, чтобы сохранить превью и готовый пакет в историю.`,
        whyItHelps: 'Проверка оптики и формата перед запуском убирает обрезку лиц и лишние переделки.',
        checklist: [
          `Движок: ${params.model.name}`,
          `Текст готов (${promptLen} симв.)`,
          needsStart && params.hasStartFrame
            ? 'Опорное фото прикреплено'
            : 'Формат и камера выставлены',
        ],
        quickReplies: [
          'Проверь мой промпт перед запуском',
          'Подходит ли выбранная модель?',
          'Как рендерить дешевле на своём GPU?',
        ],
        nextActionLabel: 'Запустить сейчас',
        nextActionKind: 'generate',
      };
}
