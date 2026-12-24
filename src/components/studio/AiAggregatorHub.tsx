import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Clapperboard,
  Compass,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  History,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  PanelLeft,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AGGREGATOR_CATEGORIES,
  AGGREGATOR_MODELS,
  getInstantMentorTip,
  getModelById,
  getModelsForCategory,
  getModesForCategory,
  type AggregatorCategory,
  type AggregatorGenerationItem,
  type AggregatorModelSpec,
  type AggregatorWorkflowMode,
} from '../../data/aggregatorModels';
import {
  CAMERA_MOVE_LABELS,
  makeId,
  VOICE_ACTOR_OPTIONS,
} from '../../data/filmStudioConfig';
import { requestMentorAdvice } from '../../services/aggregatorMentorService';
import {
  GpuNeedsConfigError,
  requestGpuKeyframeRender,
  requestGpuStatus,
  requestGpuVideoRender,
  requestVoiceSynthesis,
  type GpuWorkerStatus,
} from '../../services/filmCrewService';
import type {
  CameraMove,
  FilmAspectRatio,
  FilmProject,
  StudioMode,
  VoiceActorId,
} from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { readAndCompressImage } from '../../utils/imageResize';
import { useVoiceDictation } from '../../utils/studioVoice';
import { AiMentorRail, type MentorMessage } from './AiMentorRail';
import { VirtualGpuModal } from './VirtualGpuModal';

const HISTORY_STORAGE_KEY = 'pilgrim_aggregator_history_v1';

const RATIO_OPTIONS: FilmAspectRatio[] = ['16:9', '9:16', '2.39:1', '1:1'];
const DURATION_OPTIONS = [5, 8, 10] as const;

const CATEGORY_LABELS: Record<AggregatorCategory, { ru: string; en: string; promptRu: string; promptEn: string }> = {
  video: {
    ru: 'Видео',
    en: 'Video',
    promptRu: 'Какую сцену снимаем?',
    promptEn: 'What are we filming?',
  },
  photo: {
    ru: 'Фото',
    en: 'Photo',
    promptRu: 'Какой кадр создадим?',
    promptEn: 'What frame shall we create?',
  },
  audio: {
    ru: 'Аудио',
    en: 'Audio',
    promptRu: 'Какую реплику озвучим?',
    promptEn: 'What line shall we voice?',
  },
  enhance: {
    ru: 'Апскейл',
    en: 'Upscale',
    promptRu: 'Что улучшить в кадре?',
    promptEn: 'What should we sharpen?',
  },
  text: {
    ru: 'Текст',
    en: 'Script',
    promptRu: 'О чём будет история?',
    promptEn: 'What is the story about?',
  },
};

const SHORT_MODE_LABELS: Partial<Record<AggregatorWorkflowMode, { ru: string; en: string }>> = {
  text2video: { ru: 'Текст', en: 'Text' },
  img2video: { ru: 'Из фото', en: 'Photo' },
  start_end: { ru: 'Переход', en: 'Start→End' },
  text2image: { ru: 'С нуля', en: 'New' },
  img2image: { ru: 'По фото', en: 'Ref' },
  voice_tts: { ru: 'Озвучка', en: 'Voice' },
  sfx_music: { ru: 'Музыка', en: 'SFX' },
  upscale_4k: { ru: 'До 4K', en: '4K' },
  restore: { ru: 'Чистка', en: 'Denoise' },
  script_mentor: { ru: 'Разбор', en: 'Breakdown' },
};

interface FreePlatformItem {
  id: string;
  name: string;
  models: string;
  quotaRu: string;
  quotaEn: string;
  noteRu: string;
  noteEn: string;
  url: string;
}

const FREE_PLATFORMS: FreePlatformItem[] = [
  {
    id: 'hf-wan',
    name: 'Hugging Face · Wan 2.2',
    models: 'Wan 2.2 I2V / T2V',
    quotaRu: '0 ₽ · Без водяного знака',
    quotaEn: 'Free · No watermark',
    noteRu: 'Открытая модель на бесплатных ZeroGPU. Загрузите кадр и вставьте промпт на английском.',
    noteEn: 'Open-weights on free ZeroGPU. Upload a start frame and paste your action prompt.',
    url: 'https://huggingface.co/spaces?search=wan+2.2',
  },
  {
    id: 'hf-ltx',
    name: 'Hugging Face · LTX 2.5',
    models: 'LTX Video 2.5',
    quotaRu: '0 ₽ · Быстрый рендер',
    quotaEn: 'Free · Fast previews',
    noteRu: 'Отлично подходит для быстрой проверки движения камеры и черновых дублей.',
    noteEn: 'Great for rapid camera-move checks and draft takes.',
    url: 'https://huggingface.co/spaces?search=ltx+video',
  },
  {
    id: 'kling',
    name: 'Kling AI',
    models: 'Kling 2.1 / Motion',
    quotaRu: 'Ежедневные кредиты',
    quotaEn: 'Daily free credits',
    noteRu: 'Сильная мимика и естественная пластика людей из одного стартового фото.',
    noteEn: 'Strong facial acting and natural human movement from a single photo.',
    url: 'https://klingai.com/',
  },
  {
    id: 'pixverse',
    name: 'PixVerse',
    models: 'PixVerse I2V',
    quotaRu: '30 кредитов в день',
    quotaEn: '30 daily credits',
    noteRu: 'Без банковской карты. Удобно оживлять отдельные сцены 5–8 секунд.',
    noteEn: 'No card required. Handy for animating 5–8 second shots.',
    url: 'https://app.pixverse.ai/',
  },
  {
    id: 'dreamina',
    name: 'Dreamina',
    models: 'Seedance / Seedream',
    quotaRu: 'Ежедневное пополнение',
    quotaEn: 'Daily free allowance',
    noteRu: 'Подходит для выразительных кинокадров, постеров и динамичных клипов.',
    noteEn: 'Solid for dramatic stills, posters, and dynamic short clips.',
    url: 'https://dreamina.capcut.com/',
  },
  {
    id: 'google-flow',
    name: 'Google Flow',
    models: 'Veo / Imagen',
    quotaRu: 'Лимит аккаунта Google',
    quotaEn: 'Google account quota',
    noteRu: 'Кинематографичная работа со светом и переходами между двумя кадрами.',
    noteEn: 'Cinematic light physics and smooth Start → End frame transitions.',
    url: 'https://labs.google/fx/tools/flow',
  },
];

function getModelTag(model: AggregatorModelSpec, isEn: boolean): string | null {
  if (model.support === 'live-builtin') return isEn ? 'Live' : 'Живой';
  if (model.support === 'gpu-worker') return 'GPU';
  if (model.vendor.toLowerCase().includes('open')) return 'Open';
  return null;
}

function loadHistory(): AggregatorGenerationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function downloadDataOrText(filename: string, urlOrContent: string, isUrl: boolean, mime = 'text/plain') {
  const a = document.createElement('a');
  if (isUrl) {
    a.href = urlOrContent;
  } else {
    const blob = new Blob([urlOrContent], { type: mime });
    a.href = URL.createObjectURL(blob);
  }
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (!isUrl) {
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
}

interface AiAggregatorHubProps {
  lang: AppLanguage;
  projects: FilmProject[];
  onStartProject: (mode: StudioMode, initialIdea: string, extras?: {
    aspectRatio?: FilmAspectRatio;
    durationSec?: number;
    cameraMove?: CameraMove;
    startFrameUrl?: string;
    endFrameUrl?: string;
    modelName?: string;
  }) => void;
  onOpenCrew: (initialIdea: string) => void;
  onOpenReadyImport: () => void;
  onOpenProjectsList: () => void;
}

export function AiAggregatorHub({
  lang,
  projects,
  onStartProject,
  onOpenCrew,
  onOpenReadyImport,
  onOpenProjectsList,
}: AiAggregatorHubProps) {
  const isEn = lang === 'en';
  const startInputRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState<AggregatorCategory>('video');
  const [mode, setMode] = useState<AggregatorWorkflowMode>('text2video');
  const [modelId, setModelId] = useState<string>('wan-2-2-open');
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<FilmAspectRatio>('16:9');
  const [durationSec, setDurationSec] = useState<number>(5);
  const [cameraMove, setCameraMove] = useState<CameraMove>('dolly-in');
  const [voiceActor, setVoiceActor] = useState<VoiceActorId>('Charon');
  const [startFrameUrl, setStartFrameUrl] = useState<string | undefined>();
  const [endFrameUrl, setEndFrameUrl] = useState<string | undefined>();

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [activeResult, setActiveResult] = useState<AggregatorGenerationItem | null>(null);
  const [history, setHistory] = useState<AggregatorGenerationItem[]>(loadHistory);

  // Overlays & modals
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mentorOpen, setMentorOpen] = useState(false);
  const [historyViewOpen, setHistoryViewOpen] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [freeSheetOpen, setFreeSheetOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [modelFilterCat, setModelFilterCat] = useState<'all' | AggregatorCategory>('all');

  // GPU bridge status
  const [gpuStatus, setGpuStatus] = useState<GpuWorkerStatus | null>(null);
  const [gpuModalOpen, setGpuModalOpen] = useState(false);

  // Mentor state
  const [mentorMessages, setMentorMessages] = useState<MentorMessage[]>([]);
  const [mentorBusy, setMentorBusy] = useState(false);

  const voice = useVoiceDictation(lang, (chunk) => {
    setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
  });

  useEffect(() => {
    void requestGpuStatus()
      .then((s) => setGpuStatus(s))
      .catch(() => null);
  }, []);

  useEffect(() => {
    try {
      const serializable = history.slice(0, 15).map((item) => ({
        ...item,
        mediaUrl: item.mediaUrl?.startsWith('blob:') ? undefined : item.mediaUrl,
      }));
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Storage quota fallback
    }
  }, [history]);

  const modes = useMemo(() => getModesForCategory(category), [category]);
  const models = useMemo(() => getModelsForCategory(category), [category]);
  const currentModeMeta = modes.find((m) => m.id === mode) ?? modes[0];
  const currentModel = getModelById(modelId) ?? models[0];
  const catMeta = CATEGORY_LABELS[category];

  const filteredModalModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return AGGREGATOR_MODELS.filter((m) => {
      if (modelFilterCat !== 'all' && m.category !== modelFilterCat) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.vendor.toLowerCase().includes(q) ||
        m.bestForRu.toLowerCase().includes(q) ||
        m.bestForEn.toLowerCase().includes(q) ||
        m.speedRu.toLowerCase().includes(q)
      );
    });
  }, [modelFilterCat, modelSearch]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2400);
  };

  const handleSelectCategory = (nextCat: AggregatorCategory) => {
    const meta = AGGREGATOR_CATEGORIES.find((c) => c.id === nextCat)!;
    setCategory(nextCat);
    setMode(meta.defaultMode);
    setModelId(meta.defaultModelId);
    setHistoryViewOpen(false);
    setDrawerOpen(false);
    setErrorMsg(null);
  };

  const handleSwitchModelById = (nextId: string) => {
    const found = getModelById(nextId);
    if (!found) return;
    if (found.category !== category) {
      setCategory(found.category);
      const catModes = getModesForCategory(found.category);
      if (found.recommendedModes.length > 0 && catModes.some((m) => m.id === found.recommendedModes[0])) {
        setMode(found.recommendedModes[0]);
      } else {
        setMode(catModes[0].id);
      }
    } else if (found.recommendedModes.length > 0 && !found.recommendedModes.includes(mode)) {
      setMode(found.recommendedModes[0]);
    }
    setModelId(found.id);
    setModelSheetOpen(false);
    setDrawerOpen(false);
    setHistoryViewOpen(false);
    setErrorMsg(null);
    notify(found.name);
  };

  const handleImageUpload = async (slot: 'start' | 'end', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await readAndCompressImage(file, 760, 0.82);
      if (slot === 'start') setStartFrameUrl(dataUrl);
      else setEndFrameUrl(dataUrl);
      notify(isEn ? 'Photo attached' : 'Фото добавлено');
    } catch {
      setErrorMsg(isEn ? 'Could not read image.' : 'Не удалось прочитать фото.');
    }
  };

  const mentorTip = useMemo(
    () =>
      getInstantMentorTip({
        lang,
        category,
        mode: currentModeMeta.id,
        model: currentModel,
        prompt,
        hasStartFrame: Boolean(startFrameUrl),
        hasEndFrame: Boolean(endFrameUrl),
        hasResult: Boolean(activeResult),
        gpuConnected: Boolean(gpuStatus?.connected),
      }),
    [
      activeResult,
      category,
      currentModeMeta.id,
      currentModel,
      endFrameUrl,
      gpuStatus?.connected,
      lang,
      prompt,
      startFrameUrl,
    ]
  );

  const handleAskMentor = async (question: string) => {
    if (mentorBusy) return;
    setMentorBusy(true);
    const displayQ =
      question.trim() ||
      (isEn
        ? 'Review my current setup and suggest the next step.'
        : 'Оцени настройку и подскажи следующий шаг.');

    setMentorMessages((prev) => [...prev, { id: makeId('mu'), role: 'user', text: displayQ }]);

    try {
      const advice = await requestMentorAdvice({
        lang,
        message: displayQ,
        history: mentorMessages
          .filter((m) => !m.error)
          .map((m) => ({ role: m.role, text: m.advice ? m.advice.guidance : m.text })),
        state: {
          category,
          mode: currentModeMeta.id,
          modelId: currentModel.id,
          modelName: currentModel.name,
          prompt,
          aspectRatio,
          durationSec,
          cameraMove,
          hasStartFrame: Boolean(startFrameUrl),
          hasEndFrame: Boolean(endFrameUrl),
          hasResult: Boolean(activeResult),
          historyCount: history.length,
          gpuConnected: Boolean(gpuStatus?.connected),
        },
      });
      setMentorMessages((prev) => [
        ...prev,
        { id: makeId('mm'), role: 'mentor', text: advice.guidance, advice },
      ]);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not reach AI Mentor.'
            : 'Наставник сейчас недоступен.';
      setMentorMessages((prev) => [
        ...prev,
        { id: makeId('me'), role: 'mentor', text: message, error: true },
      ]);
    } finally {
      setMentorBusy(false);
    }
  };

  const openMentorAndAsk = (question: string) => {
    setMentorOpen(true);
    void handleAskMentor(question);
  };

  const pushHistory = (item: AggregatorGenerationItem) => {
    setActiveResult(item);
    setHistoryViewOpen(false);
    setHistory((prev) => [item, ...prev].slice(0, 20));
  };

  const primaryActionLabel = useMemo(() => {
    if (currentModel.id === 'film-crew-qc') return isEn ? 'Open Crew' : 'Кинокоманда';
    if (category === 'text') return isEn ? 'Break down' : 'Разобрать';
    if (category === 'audio' && currentModel.id === 'gemini-tts') {
      return isEn ? 'Voice WAV' : 'Озвучить WAV';
    }
    if (currentModel.support === 'gpu-worker' && gpuStatus?.connected) {
      return isEn ? 'Render GPU' : 'Создать на GPU';
    }
    return isEn ? 'Build prompt' : 'Собрать промпт';
  }, [category, currentModel.id, currentModel.support, gpuStatus?.connected, isEn]);

  const handleGenerate = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt && !(currentModeMeta.needsStartFrame && startFrameUrl)) {
      setErrorMsg(isEn ? 'Enter a prompt or attach a photo.' : 'Опишите сцену или добавьте фото.');
      return;
    }

    setErrorMsg(null);
    voice.stop();

    if (currentModel.id === 'film-crew-qc') {
      onOpenCrew(cleanPrompt);
      return;
    }

    if (category === 'text') {
      openMentorAndAsk(
        cleanPrompt ||
          (isEn
            ? 'Break down my idea into scenes and prompts.'
            : 'Разбей идею на сцены и промпты.')
      );
      pushHistory({
        id: makeId('gen'),
        createdAt: new Date().toISOString(),
        category,
        mode: currentModeMeta.id,
        modelId: currentModel.id,
        modelName: currentModel.name,
        prompt: cleanPrompt,
        aspectRatio,
        durationSec,
        cameraMove,
        resultKind: 'prompt',
        engineNote: isEn ? 'Opened in Mentor' : 'Разбор у наставника',
      });
      return;
    }

    if (category === 'audio' && currentModel.id === 'gemini-tts') {
      setBusy(true);
      try {
        const res = await requestVoiceSynthesis({
          text: cleanPrompt,
          speakerName: VOICE_ACTOR_OPTIONS.find((v) => v.id === voiceActor)?.ru || 'Hero',
          voiceActor,
          lang,
        });
        pushHistory({
          id: makeId('gen'),
          createdAt: new Date().toISOString(),
          category,
          mode: currentModeMeta.id,
          modelId: currentModel.id,
          modelName: currentModel.name,
          prompt: cleanPrompt,
          aspectRatio,
          durationSec,
          cameraMove,
          resultKind: 'audio',
          mediaUrl: res.audioDataUrl,
          voiceActor,
          engineNote: isEn ? 'Live WAV ready' : 'Озвучка WAV готова',
        });
        notify(isEn ? 'Voice ready' : 'WAV готов');
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : isEn ? 'Voice error.' : 'Ошибка озвучки.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (currentModel.support === 'gpu-worker' && gpuStatus?.connected) {
      setBusy(true);
      try {
        if (category === 'photo') {
          const res = await requestGpuKeyframeRender({
            prompt: cleanPrompt,
            aspectRatio,
            resolution: '1080p',
            referenceImageBase64: startFrameUrl,
            lang,
          });
          pushHistory({
            id: makeId('gen'),
            createdAt: new Date().toISOString(),
            category,
            mode: currentModeMeta.id,
            modelId: currentModel.id,
            modelName: currentModel.name,
            prompt: cleanPrompt,
            aspectRatio,
            durationSec,
            cameraMove,
            resultKind: 'image',
            mediaUrl: res.imageDataUrl,
            startFrameUrl,
            engineNote: res.gpuName || 'GPU',
          });
          notify(isEn ? 'Frame ready' : 'Кадр готов');
        } else {
          const res = await requestGpuVideoRender({
            prompt: cleanPrompt,
            shotMode: currentModeMeta.id === 'start_end' ? 'keyframes' : 'omni',
            aspectRatio,
            resolution: '1080p',
            durationSec,
            startFrameBase64: startFrameUrl,
            endFrameBase64: endFrameUrl,
            lang,
          });
          pushHistory({
            id: makeId('gen'),
            createdAt: new Date().toISOString(),
            category,
            mode: currentModeMeta.id,
            modelId: currentModel.id,
            modelName: currentModel.name,
            prompt: cleanPrompt,
            aspectRatio,
            durationSec,
            cameraMove,
            resultKind: 'video',
            mediaUrl: res.videoBlobUrl,
            startFrameUrl,
            endFrameUrl,
            engineNote: res.gpuName || 'GPU',
          });
          notify(isEn ? 'Video ready' : 'Видео готово');
        }
      } catch (err: unknown) {
        if (err instanceof GpuNeedsConfigError) {
          setGpuModalOpen(true);
        } else {
          setErrorMsg(err instanceof Error ? err.message : isEn ? 'GPU error' : 'Ошибка GPU');
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    const packagedText = buildPackagedPrompt({
      model: currentModel.name,
      mode: isEn ? currentModeMeta.labelEn : currentModeMeta.labelRu,
      prompt: cleanPrompt,
      aspectRatio,
      durationSec,
      camera: isEn ? CAMERA_MOVE_LABELS[cameraMove].en : CAMERA_MOVE_LABELS[cameraMove].ru,
      category,
    });

    pushHistory({
      id: makeId('gen'),
      createdAt: new Date().toISOString(),
      category,
      mode: currentModeMeta.id,
      modelId: currentModel.id,
      modelName: currentModel.name,
      prompt: packagedText,
      aspectRatio,
      durationSec,
      cameraMove,
      resultKind: 'prompt',
      startFrameUrl,
      endFrameUrl,
      engineNote: isEn
        ? 'Prompt ready — paste into 0 ₽ platform or own GPU'
        : 'Промпт готов — вставьте на 0 ₽ площадке или своём GPU',
    });

    notify(isEn ? 'Prompt built' : 'Промпт собран');
  };

  const handleCopyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      notify(label);
    } catch {
      notify(isEn ? 'Copy failed' : 'Не удалось скопировать');
    }
  };

  const handleRestoreFromHistory = (item: AggregatorGenerationItem) => {
    setCategory(item.category);
    setMode(item.mode);
    setModelId(item.modelId);
    setPrompt(item.prompt);
    setAspectRatio(item.aspectRatio);
    setDurationSec(item.durationSec);
    setCameraMove(item.cameraMove);
    setStartFrameUrl(item.startFrameUrl);
    setEndFrameUrl(item.endFrameUrl);
    setActiveResult(item);
    setHistoryViewOpen(false);
    setDrawerOpen(false);
  };

  const handleSendToFullStudio = () => {
    const modeMap: Record<AggregatorCategory, StudioMode> = {
      video: startFrameUrl && endFrameUrl ? 'frame2frame' : 'short',
      photo: 'photo',
      audio: 'short',
      enhance: 'photo',
      text: 'film',
    };
    onStartProject(modeMap[category], prompt.trim(), {
      aspectRatio,
      durationSec,
      cameraMove,
      startFrameUrl,
      endFrameUrl,
      modelName: currentModel.name,
    });
  };

  const activePromptForCopy = activeResult?.resultKind === 'prompt' ? activeResult.prompt : prompt.trim();

  const mentorProps = {
    lang,
    activeStage: mentorTip.stageNumber,
    tip: mentorTip,
    messages: mentorMessages,
    busy: mentorBusy,
    onClose: () => setMentorOpen(false),
    onAskMentor: (q: string) => void handleAskMentor(q),
    onApplyPrompt: (nextPrompt: string) => {
      setPrompt(nextPrompt);
      notify(isEn ? 'Applied' : 'Подставлено');
    },
    onSwitchModel: handleSwitchModelById,
    onSetRatio: (ratio: FilmAspectRatio) => {
      setAspectRatio(ratio);
      notify(ratio);
    },
    onTriggerUpload: () => startInputRef.current?.click(),
    onTriggerGenerate: () => void handleGenerate(),
    onClearHistory: () => setMentorMessages([]),
  };

  // Studio-level sidebar (zero duplication with category underline strip!)
  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#090C12] text-[#E8E2D6]">
      <div className="px-4 h-14 flex items-center justify-between border-b border-white/[0.06] shrink-0">
        <span className="font-luxury text-lg font-semibold tracking-[0.05em] text-[#FFF8EB]">
          {isEn ? 'NA GRANI' : 'АИ НА ГРАНИ'}
        </span>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label={isEn ? 'Close menu' : 'Закрыть меню'}
          className="lg:hidden min-h-[40px] min-w-[40px] rounded-lg hover:bg-white/[0.06] text-[#9B9488] inline-flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-6">
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#6E6A63]">
            {isEn ? 'Production' : 'Производство'}
          </div>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onOpenCrew(prompt.trim());
            }}
            className="w-full min-h-[44px] px-2.5 rounded-lg flex items-center gap-3 text-[13px] text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB] transition-colors cursor-pointer"
          >
            <Clapperboard className="w-4 h-4 text-[#D6B87C] shrink-0" />
            <span className="truncate">{isEn ? 'Film Crew (9 steps)' : 'Кинокоманда'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onOpenReadyImport();
            }}
            className="w-full min-h-[44px] px-2.5 rounded-lg flex items-center gap-3 text-[13px] text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB] transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#8F897F] shrink-0" />
            <span className="truncate">{isEn ? 'Import script' : 'Импорт сценария'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onOpenProjectsList();
            }}
            className="w-full min-h-[44px] px-2.5 rounded-lg flex items-center justify-between gap-3 text-[13px] text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <FolderOpen className="w-4 h-4 text-[#8F897F] shrink-0" />
              <span className="truncate">{isEn ? 'Projects' : 'Проекты'}</span>
            </span>
            {projects.length > 0 && (
              <span className="text-[11px] font-mono text-[#8F897F] tabular-nums">
                {projects.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setHistoryViewOpen(true);
              setDrawerOpen(false);
            }}
            className={`w-full min-h-[44px] px-2.5 rounded-lg flex items-center justify-between gap-3 text-[13px] transition-colors cursor-pointer ${
              historyViewOpen
                ? 'bg-white/[0.08] text-[#FFF8EB] font-medium'
                : 'text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB]'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <History className={`w-4 h-4 shrink-0 ${historyViewOpen ? 'text-[#D6B87C]' : 'text-[#8F897F]'}`} />
              <span className="truncate">{isEn ? 'History' : 'История'}</span>
            </span>
            {history.length > 0 && (
              <span className="text-[11px] font-mono text-[#8F897F] tabular-nums">
                {history.length}
              </span>
            )}
          </button>
        </div>

        <div className="space-y-0.5">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#6E6A63]">
            {isEn ? 'Engines' : 'Генерация'}
          </div>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              setModelFilterCat('all');
              setModelSheetOpen(true);
            }}
            className="w-full min-h-[44px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-[13px] text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <SlidersHorizontal className="w-4 h-4 text-[#8F897F] shrink-0" />
              <span className="truncate">{isEn ? 'All models' : 'Все модели'}</span>
            </span>
            <span className="text-[11px] font-mono text-[#8F897F] tabular-nums">
              {AGGREGATOR_MODELS.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              setFreeSheetOpen(true);
            }}
            className="w-full min-h-[44px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-[13px] text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Sparkles className="w-4 h-4 text-[#D6B87C] shrink-0" />
              <span className="truncate">{isEn ? 'Free platforms' : '0 ₽ Площадки'}</span>
            </span>
            <span className="text-[11px] font-mono text-[#D6B87C] tabular-nums">
              {FREE_PLATFORMS.length}
            </span>
          </button>
        </div>
      </div>

      {/* Bottom footer (clears fixed mobile app bar) */}
      <div className="px-2.5 pt-3 pb-36 lg:pb-3 border-t border-white/[0.06] shrink-0">
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            setGpuModalOpen(true);
          }}
          className="w-full min-h-[44px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-[13px] text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Cpu className={`w-4 h-4 shrink-0 ${gpuStatus?.connected ? 'text-emerald-400' : 'text-[#8F897F]'}`} />
            <span className="truncate">{isEn ? 'My GPU' : 'Свой GPU'}</span>
          </span>
          <span className={`text-[11px] whitespace-nowrap ${gpuStatus?.connected ? 'text-emerald-400' : 'text-[#8F897F]'}`}>
            {gpuStatus?.connected ? (isEn ? 'On' : 'Вкл') : isEn ? 'Off' : 'Выкл'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100dvh-7rem)] lg:min-h-[calc(100dvh-2rem)] flex bg-[#05070B] bg-[radial-gradient(ellipse_at_top,rgba(214,184,124,0.08),transparent_58%)] text-[#F4EFE6]">
      {/* Desktop Permanent Slim Left Sidebar */}
      <aside className="hidden lg:block w-[232px] shrink-0 border-r border-white/[0.06] sticky top-0 h-[100dvh]">
        {renderSidebarContent()}
      </aside>

      {/* Center Studio Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Drawer | Framed Model Switcher | Mentor */}
        <header className="h-14 px-3.5 sm:px-6 flex items-center justify-between gap-2.5 shrink-0 border-b border-white/[0.05]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={isEn ? 'Open menu' : 'Открыть меню'}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 rounded-xl hover:bg-white/[0.06] text-[#C8C1B4] inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <PanelLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setModelFilterCat(category);
                setModelSheetOpen(true);
              }}
              className="min-h-[40px] max-w-[230px] sm:max-w-[320px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] inline-flex items-center gap-2 text-[13px] font-medium text-[#F4EFE6] min-w-0 cursor-pointer transition-colors"
            >
              <span className="truncate">{currentModel.name}</span>
              <span className="text-[11px] text-[#9B9488] hidden sm:inline shrink-0">
                {isEn ? 'Change' : 'Сменить'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#D6B87C] shrink-0" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMentorOpen((v) => !v)}
            aria-pressed={mentorOpen}
            className={`min-h-[40px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors border ${
              mentorOpen
                ? 'bg-[#D6B87C]/15 border-[#D6B87C]/40 text-[#FFF8EB]'
                : 'border-transparent text-[#CFC8BA] hover:bg-white/[0.05] hover:text-[#FFF8EB]'
            }`}
          >
            <Compass className="w-4 h-4 text-[#D6B87C] shrink-0" />
            <span>{isEn ? 'Mentor' : 'Наставник'}</span>
          </button>
        </header>

        {/* Single-Row Underline Category Strip (zero boxes, fits 360px cleanly) */}
        <nav
          aria-label={isEn ? 'Categories' : 'Категории'}
          className="px-3.5 sm:px-6 border-b border-white/[0.06] shrink-0"
        >
          <div className="max-w-[700px] mx-auto grid grid-cols-5">
            {AGGREGATOR_CATEGORIES.map((cat) => {
              const active = category === cat.id && !historyViewOpen;
              const label = isEn ? CATEGORY_LABELS[cat.id].en : CATEGORY_LABELS[cat.id].ru;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`min-h-[44px] px-1 text-[13px] font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap truncate ${
                    active
                      ? 'border-[#D6B87C] text-[#FFF8EB]'
                      : 'border-transparent text-[#8F897F] hover:text-[#DFD8CA]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Main Workspace Surface */}
        <main className="flex-1 w-full max-w-[700px] mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-32 lg:pb-16 flex flex-col gap-5">
          {historyViewOpen ? (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h1 className="font-luxury text-2xl sm:text-3xl text-[#FFF8EB] font-medium">
                  {isEn ? 'History' : 'История'}
                </h1>
                <button
                  type="button"
                  onClick={() => setHistoryViewOpen(false)}
                  className="min-h-[40px] px-2 text-xs text-[#A8A092] hover:text-[#FFF8EB] cursor-pointer"
                >
                  {isEn ? 'Back' : 'Назад'}
                </button>
              </div>

              {history.length === 0 ? (
                <p className="text-sm text-[#8F897F] py-8">
                  {isEn ? 'No saved prompts or renders yet.' : 'Пока нет сохранённых промптов и рендеров.'}
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
                  {history.map((item) => (
                    <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleRestoreFromHistory(item)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        {(item.startFrameUrl || (item.resultKind === 'image' && item.mediaUrl)) && (
                          <img
                            src={item.startFrameUrl || item.mediaUrl}
                            alt=""
                            className="w-12 h-9 rounded-md object-cover shrink-0 border border-white/[0.08]"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[#E8E2D6] group-hover:text-[#FFF8EB] truncate">
                            {item.modelName} · {item.aspectRatio}
                          </div>
                          <div className="text-xs text-[#8F897F] truncate">{item.prompt}</div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyText(item.prompt, isEn ? 'Copied' : 'Скопировано')}
                          aria-label={isEn ? 'Copy' : 'Копировать'}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#8F897F] hover:text-[#E7CFA2] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setHistory((prev) => prev.filter((x) => x.id !== item.id));
                            if (activeResult?.id === item.id) setActiveResult(null);
                          }}
                          aria-label={isEn ? 'Delete' : 'Удалить'}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#8F897F] hover:text-rose-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <>
              {/* Editorial Headline + Concise 1-Line Model Spec */}
              <div className="space-y-1.5">
                <h1 className="font-luxury text-[28px] sm:text-[36px] leading-[1.12] font-medium text-[#FFF8EB] tracking-[0.01em]">
                  {isEn ? catMeta.promptEn : catMeta.promptRu}
                </h1>
                <p className="text-[13px] text-[#A8A092] leading-snug flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-[#E7CFA2]">{currentModel.name}</span>
                  <span className="text-[#6E6A63]">·</span>
                  <span className="font-mono text-xs text-[#9B9488]">
                    {isEn ? currentModel.speedEn : currentModel.speedRu}
                  </span>
                  <span className="text-[#6E6A63]">·</span>
                  <span>{isEn ? currentModel.bestForEn : currentModel.bestForRu}</span>
                </p>
              </div>

              {/* Elevated Studio Composer */}
              <section className="rounded-2xl bg-[#0D1119] border border-white/[0.09] p-3.5 sm:p-5 space-y-4 focus-within:border-[#D6B87C]/45 transition-colors shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
                {/* Inline Frame Attachments (when mode expects photos) */}
                {currentModeMeta.needsStartFrame && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="relative min-h-[48px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] inline-flex items-center gap-2.5 text-xs text-[#E8E2D6] cursor-pointer transition-colors overflow-hidden">
                      {startFrameUrl ? (
                        <img
                          src={startFrameUrl}
                          alt={isEn ? 'Start frame' : 'Первый кадр'}
                          className="h-9 w-12 rounded-md object-cover -ml-1"
                        />
                      ) : (
                        <ImagePlus className="w-4 h-4 text-[#D6B87C] shrink-0" />
                      )}
                      <span>
                        {startFrameUrl
                          ? isEn
                            ? 'Start frame'
                            : 'Старт'
                          : isEn
                            ? currentModeMeta.startLabelEn || 'Add photo'
                            : currentModeMeta.startLabelRu || 'Добавить фото'}
                      </span>
                      <input
                        ref={startInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleImageUpload('start', e)}
                        className="sr-only"
                      />
                    </label>
                    {startFrameUrl && (
                      <button
                        type="button"
                        onClick={() => setStartFrameUrl(undefined)}
                        aria-label={isEn ? 'Remove start photo' : 'Убрать первый кадр'}
                        className="min-h-[40px] min-w-[40px] rounded-lg text-[#8F897F] hover:text-rose-300 hover:bg-white/[0.05] inline-flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}

                    {currentModeMeta.needsEndFrame && (
                      <>
                        <button
                          type="button"
                          disabled={!startFrameUrl && !endFrameUrl}
                          onClick={() => {
                            const prevStart = startFrameUrl;
                            setStartFrameUrl(endFrameUrl);
                            setEndFrameUrl(prevStart);
                          }}
                          aria-label={isEn ? 'Swap frames' : 'Поменять местами'}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#9B9488] hover:text-[#FFF8EB] hover:bg-white/[0.05] disabled:opacity-25 inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowLeftRight className="w-4 h-4" />
                        </button>

                        <label className="relative min-h-[48px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] inline-flex items-center gap-2.5 text-xs text-[#E8E2D6] cursor-pointer transition-colors overflow-hidden">
                          {endFrameUrl ? (
                            <img
                              src={endFrameUrl}
                              alt={isEn ? 'End frame' : 'Финал'}
                              className="h-9 w-12 rounded-md object-cover -ml-1"
                            />
                          ) : (
                            <ImagePlus className="w-4 h-4 text-[#A8A092] shrink-0" />
                          )}
                          <span>{isEn ? 'End frame' : 'Финал'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => void handleImageUpload('end', e)}
                            className="sr-only"
                          />
                        </label>
                        {endFrameUrl && (
                          <button
                            type="button"
                            onClick={() => setEndFrameUrl(undefined)}
                            aria-label={isEn ? 'Remove end photo' : 'Убрать конечный кадр'}
                            className="min-h-[40px] min-w-[40px] rounded-lg text-[#8F897F] hover:text-rose-300 hover:bg-white/[0.05] inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Comfortable Textarea */}
                <textarea
                  id="aggregator-prompt"
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      void handleGenerate();
                    }
                  }}
                  placeholder={
                    category === 'audio' && mode === 'voice_tts'
                      ? isEn
                        ? 'Enter the dialogue line to synthesize in WAV…'
                        : 'Введите текст реплики для живой озвучки в WAV…'
                      : isEn
                        ? 'Describe the scene, action, lighting and camera…'
                        : 'Опишите сцену, действие, свет и камеру…'
                  }
                  className="w-full bg-transparent text-[15px] text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none resize-none leading-relaxed min-h-[84px]"
                />

                {voice.isListening && voice.interimText && (
                  <p className="text-xs text-[#D6B87C] italic truncate">{voice.interimText}…</p>
                )}
                {voice.error && <p className="text-xs text-rose-300">{voice.error}</p>}
                {errorMsg && <p className="text-xs text-rose-300">{errorMsg}</p>}

                {/* Clean Aligned Equal-Width Controls Grid */}
                {(modes.length > 1 ||
                  category === 'video' ||
                  category === 'photo' ||
                  category === 'enhance' ||
                  (category === 'audio' && currentModel.id === 'gemini-tts')) && (
                  <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                    {category === 'video' && (
                      <div className="grid grid-cols-3 gap-2">
                        <SelectField
                          label={isEn ? 'Mode' : 'Режим'}
                          value={currentModeMeta.id}
                          onChange={(v) => setMode(v as AggregatorWorkflowMode)}
                          options={modes.map((m) => {
                            const s = SHORT_MODE_LABELS[m.id];
                            return {
                              value: m.id,
                              label: s ? (isEn ? s.en : s.ru) : isEn ? m.labelEn : m.labelRu,
                            };
                          })}
                        />
                        <SelectField
                          label={isEn ? 'Format' : 'Формат'}
                          value={aspectRatio}
                          onChange={(v) => setAspectRatio(v as FilmAspectRatio)}
                          mono
                          options={RATIO_OPTIONS.map((r) => ({ value: r, label: r }))}
                        />
                        <SelectField
                          label={isEn ? 'Length' : 'Длина'}
                          value={String(durationSec)}
                          onChange={(v) => setDurationSec(Number(v))}
                          mono
                          options={DURATION_OPTIONS.map((sec) => ({
                            value: String(sec),
                            label: `${sec}s`,
                          }))}
                        />
                      </div>
                    )}

                    {category === 'video' && (
                      <SelectField
                        label={isEn ? 'Camera move' : 'Движение камеры'}
                        value={cameraMove}
                        onChange={(v) => setCameraMove(v as CameraMove)}
                        options={(Object.keys(CAMERA_MOVE_LABELS) as CameraMove[]).map((key) => ({
                          value: key,
                          label: isEn ? CAMERA_MOVE_LABELS[key].en : CAMERA_MOVE_LABELS[key].ru,
                        }))}
                      />
                    )}

                    {(category === 'photo' || category === 'enhance') && (
                      <div className="grid grid-cols-2 gap-2">
                        {modes.length > 1 && (
                          <SelectField
                            label={isEn ? 'Mode' : 'Режим'}
                            value={currentModeMeta.id}
                            onChange={(v) => setMode(v as AggregatorWorkflowMode)}
                            options={modes.map((m) => {
                              const s = SHORT_MODE_LABELS[m.id];
                              return {
                                value: m.id,
                                label: s ? (isEn ? s.en : s.ru) : isEn ? m.labelEn : m.labelRu,
                              };
                            })}
                          />
                        )}
                        <SelectField
                          label={isEn ? 'Format' : 'Формат'}
                          value={aspectRatio}
                          onChange={(v) => setAspectRatio(v as FilmAspectRatio)}
                          mono
                          options={RATIO_OPTIONS.map((r) => ({ value: r, label: r }))}
                        />
                      </div>
                    )}

                    {category === 'audio' && (
                      <div className={`grid gap-2 ${currentModel.id === 'gemini-tts' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        <SelectField
                          label={isEn ? 'Mode' : 'Режим'}
                          value={currentModeMeta.id}
                          onChange={(v) => setMode(v as AggregatorWorkflowMode)}
                          options={modes.map((m) => {
                            const s = SHORT_MODE_LABELS[m.id];
                            return {
                              value: m.id,
                              label: s ? (isEn ? s.en : s.ru) : isEn ? m.labelEn : m.labelRu,
                            };
                          })}
                        />
                        {currentModel.id === 'gemini-tts' && (
                          <SelectField
                            label={isEn ? 'Voice' : 'Голос'}
                            value={voiceActor}
                            onChange={(v) => setVoiceActor(v as VoiceActorId)}
                            options={VOICE_ACTOR_OPTIONS.map((v) => ({
                              value: v.id,
                              label: isEn ? v.en : v.ru,
                            }))}
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Action Bar: Mic + Enhance + ONE Clear Labeled Primary CTA */}
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={voice.toggle}
                      aria-label={isEn ? 'Voice dictation' : 'Голосовой ввод'}
                      aria-pressed={voice.isListening}
                      className={`min-h-[44px] min-w-[44px] rounded-xl border inline-flex items-center justify-center cursor-pointer transition-colors ${
                        voice.isListening
                          ? 'bg-[#C94A4A] border-[#C94A4A] text-white'
                          : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.07] text-[#DFD8CA]'
                      }`}
                    >
                      {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      disabled={mentorBusy}
                      onClick={() =>
                        openMentorAndAsk(
                          isEn
                            ? 'Upgrade my prompt to cinema quality for the selected model.'
                            : 'Усиль мой промпт до киноуровня под выбранную модель.'
                        )
                      }
                      className="min-h-[44px] px-3 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.07] text-[13px] font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors whitespace-nowrap"
                    >
                      <Wand2 className="w-4 h-4 shrink-0" />
                      <span>{isEn ? 'Enhance' : 'Усилить'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGenerate()}
                    className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-45 text-[#080A0F] text-[13px] sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                    <span>{primaryActionLabel}</span>
                  </button>
                </div>
              </section>

              {/* Compact 3-Cell Quick Strip (only on clean start screen — zero nav duplication!) */}
              {!activeResult && (
                <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenCrew(prompt.trim())}
                    className="min-h-[58px] px-3.5 py-3 rounded-xl bg-[#0B0F16] hover:bg-[#111722] border border-white/[0.07] text-left flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Clapperboard className="w-4 h-4 text-[#D6B87C] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#F4EFE6] truncate">
                        {isEn ? 'Full Film Studio' : 'Кинофильм'}
                      </div>
                      <div className="text-[11px] text-[#8F897F] truncate">
                        {isEn ? '9-step screenplay & shots' : '9 шагов и раскадровка'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFreeSheetOpen(true)}
                    className="min-h-[58px] px-3.5 py-3 rounded-xl bg-[#0B0F16] hover:bg-[#111722] border border-white/[0.07] text-left flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-4 h-4 text-[#D6B87C] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#F4EFE6] truncate">
                        {isEn ? '0 ₽ Platforms' : '0 ₽ Площадки'}
                      </div>
                      <div className="text-[11px] text-[#8F897F] truncate">
                        {isEn ? 'Wan 2.2 · Kling · PixVerse' : 'Wan 2.2 · Kling · PixVerse'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGpuModalOpen(true)}
                    className="min-h-[58px] px-3.5 py-3 rounded-xl bg-[#0B0F16] hover:bg-[#111722] border border-white/[0.07] text-left flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Cpu className={`w-4 h-4 shrink-0 ${gpuStatus?.connected ? 'text-emerald-400' : 'text-[#A8A092]'}`} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#F4EFE6] truncate">
                        {isEn ? 'My GPU' : 'Свой GPU'}
                      </div>
                      <div className={`text-[11px] truncate ${gpuStatus?.connected ? 'text-emerald-400' : 'text-[#8F897F]'}`}>
                        {gpuStatus?.connected
                          ? isEn
                            ? 'Connected'
                            : 'Подключён'
                          : isEn
                            ? 'Direct MP4 render'
                            : 'Не подключён'}
                      </div>
                    </div>
                  </button>
                </section>
              )}

              {/* Honest Active Result Panel */}
              {activeResult && (
                <section className="space-y-4 pt-4 border-t border-white/[0.08]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#FFF8EB] truncate">
                        {activeResult.modelName} · {activeResult.aspectRatio}
                      </div>
                      <div className="text-xs text-[#9B9488] mt-0.5">{activeResult.engineNote}</div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(activeResult.prompt, isEn ? 'Copied' : 'Скопировано')}
                        aria-label={isEn ? 'Copy' : 'Копировать'}
                        className="min-h-[40px] min-w-[40px] rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-[#DFD8CA] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Copy className="w-4 h-4" />
                      </button>

                      {activeResult.mediaUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            const ext =
                              activeResult.resultKind === 'video'
                                ? 'mp4'
                                : activeResult.resultKind === 'audio'
                                  ? 'wav'
                                  : 'png';
                            downloadDataOrText(`piligrim_${activeResult.id}.${ext}`, activeResult.mediaUrl!, true);
                          }}
                          aria-label={isEn ? 'Download' : 'Скачать'}
                          className="min-h-[40px] min-w-[40px] rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-[#D6B87C] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleSendToFullStudio}
                        className="min-h-[40px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#E7CFA2] whitespace-nowrap cursor-pointer"
                      >
                        {isEn ? 'Studio' : 'В студию'}
                      </button>
                    </div>
                  </div>

                  {activeResult.resultKind === 'video' && activeResult.mediaUrl && (
                    <video
                      controls
                      playsInline
                      src={activeResult.mediaUrl}
                      className="w-full rounded-2xl bg-black max-h-[440px]"
                    />
                  )}

                  {activeResult.resultKind === 'audio' && activeResult.mediaUrl && (
                    <div className="space-y-3 rounded-xl bg-[#0C1017] border border-white/[0.06] p-4">
                      <audio controls src={activeResult.mediaUrl} className="w-full" />
                      <p className="text-[13px] text-[#DFD8CA] leading-relaxed">{activeResult.prompt}</p>
                    </div>
                  )}

                  {activeResult.resultKind === 'image' && activeResult.mediaUrl && (
                    <img
                      src={activeResult.mediaUrl}
                      alt={activeResult.prompt}
                      className="w-full rounded-2xl max-h-[460px] object-contain bg-[#0B0E14] border border-white/[0.06]"
                    />
                  )}

                  {activeResult.resultKind === 'prompt' && (
                    <div className="space-y-3">
                      <div className="rounded-xl bg-[#0D121B] border border-white/[0.08] p-4 text-[13px] text-[#F4EFE6] whitespace-pre-wrap leading-relaxed font-mono">
                        {activeResult.prompt}
                      </div>

                      {activeResult.startFrameUrl && (
                        <img
                          src={activeResult.startFrameUrl}
                          alt={isEn ? 'Reference frame' : 'Исходный кадр'}
                          className="w-full max-h-[260px] object-cover rounded-xl border border-white/[0.08]"
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyText(activeResult.prompt, isEn ? 'Prompt copied' : 'Промпт скопирован')}
                          className="min-h-[42px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Copy prompt' : 'Копировать промпт'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setFreeSheetOpen(true)}
                          className="min-h-[42px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] text-[#F4EFE6] text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#D6B87C]" />
                          <span>{isEn ? 'Open 0 ₽ platforms' : '0 ₽ Площадки'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setGpuModalOpen(true)}
                          className="min-h-[42px] px-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] text-[#C8C1B4] text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Cpu className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Connect GPU' : 'Подключить свой GPU'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* Desktop Right Slide-In Mentor Column */}
      {mentorOpen && (
        <aside className="hidden lg:block w-[340px] shrink-0 sticky top-0 h-[100dvh]">
          <AiMentorRail {...mentorProps} />
        </aside>
      )}

      {/* Mobile Left Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-[70] flex">
          <div className="relative z-10 w-[272px] max-w-[82vw] h-full shadow-2xl border-r border-white/[0.08]">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Searchable 38-Model Picker Modal */}
      {modelSheetOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={() => setModelSheetOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md sm:max-w-lg rounded-2xl bg-[#0B0F17] border border-white/[0.11] max-h-[82dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 pt-3.5 pb-3 border-b border-white/[0.07] space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#FFF8EB]">
                  {isEn
                    ? `Models · ${filteredModalModels.length}`
                    : `Модели · ${filteredModalModels.length}`}
                </h2>
                <button
                  type="button"
                  onClick={() => setModelSheetOpen(false)}
                  aria-label={isEn ? 'Close' : 'Закрыть'}
                  className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-white/[0.07] text-[#9B9488] inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#7E7A72] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder={
                    isEn
                      ? `Search all ${AGGREGATOR_MODELS.length} models…`
                      : `Поиск по ${AGGREGATOR_MODELS.length} моделям…`
                  }
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.08] focus:border-[#D6B87C]/50 outline-none text-[13px] text-[#F4EFE6] placeholder:text-[#6E6A63]"
                />
              </div>

              <div className="grid grid-cols-6 gap-1">
                <button
                  type="button"
                  onClick={() => setModelFilterCat('all')}
                  className={`min-h-[34px] rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    modelFilterCat === 'all'
                      ? 'bg-[#D6B87C] text-[#080A0F]'
                      : 'bg-white/[0.04] text-[#B5AE9E] hover:text-[#FFF8EB]'
                  }`}
                >
                  {isEn ? 'All' : 'Все'}
                </button>
                {AGGREGATOR_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setModelFilterCat(cat.id)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-medium transition-colors cursor-pointer truncate px-1 ${
                      modelFilterCat === cat.id
                        ? 'bg-[#D6B87C] text-[#080A0F]'
                        : 'bg-white/[0.04] text-[#B5AE9E] hover:text-[#FFF8EB]'
                    }`}
                  >
                    {isEn ? CATEGORY_LABELS[cat.id].en : CATEGORY_LABELS[cat.id].ru}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto px-2 py-2 divide-y divide-white/[0.04]">
              {filteredModalModels.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#8F897F]">
                  {isEn ? 'No matching models.' : 'Ничего не найдено.'}
                </p>
              ) : (
                filteredModalModels.map((m) => {
                  const selected = m.id === currentModel.id;
                  const tag = getModelTag(m, isEn);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSwitchModelById(m.id)}
                      className={`w-full min-h-[48px] px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        selected ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`text-[13px] font-medium truncate ${
                              selected ? 'text-[#FFF8EB]' : 'text-[#E8E2D6]'
                            }`}
                          >
                            {m.name}
                          </span>
                          {tag && (
                            <span
                              className={`text-[10px] font-mono uppercase tracking-[0.06em] shrink-0 ${
                                tag === 'Живой' || tag === 'Live'
                                  ? 'text-emerald-400'
                                  : tag === 'GPU'
                                    ? 'text-[#D6B87C]'
                                    : 'text-[#9B9488]'
                              }`}
                            >
                              {tag}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8F897F] truncate mt-0.5">
                          {isEn ? m.bestForEn : m.bestForRu}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-mono text-[#9B9488] tabular-nums whitespace-nowrap">
                          {isEn ? m.speedEn : m.speedRu}
                        </span>
                        {selected && <Check className="w-4 h-4 text-[#D6B87C]" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 0 ₽ Free Community Platforms Modal */}
      {freeSheetOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={() => setFreeSheetOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md sm:max-w-lg rounded-2xl bg-[#0B0F17] border border-white/[0.11] max-h-[82dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3.5 border-b border-white/[0.07] flex items-start justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-[#FFF8EB]">
                  {isEn ? '0 ₽ Free Video Platforms' : '0 ₽ Площадки для реального видео'}
                </h2>
                <p className="text-xs text-[#9B9488] mt-0.5">
                  {isEn
                    ? 'Copy your prompt and paste it on any free open-weights or daily-credit site.'
                    : 'Скопируйте промпт и создайте живой MP4 без затрат на открытых или ежедневных квотах.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFreeSheetOpen(false)}
                aria-label={isEn ? 'Close' : 'Закрыть'}
                className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-white/[0.07] text-[#9B9488] inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activePromptForCopy && (
              <div className="px-4 py-2.5 bg-[#0F1520] border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
                <p className="text-xs text-[#CFC8BA] truncate">{activePromptForCopy}</p>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(activePromptForCopy, isEn ? 'Prompt copied' : 'Промпт скопирован')
                  }
                  className="min-h-[36px] px-3 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Copy' : 'Копировать'}</span>
                </button>
              </div>
            )}

            <div className="overflow-y-auto px-2 py-2 divide-y divide-white/[0.05]">
              {FREE_PLATFORMS.map((site) => (
                <div key={site.id} className="px-3 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#FFF8EB]">{site.name}</div>
                    <div className="text-[11px] font-mono text-[#D6B87C] mt-0.5">
                      {isEn ? site.quotaEn : site.quotaRu} · {site.models}
                    </div>
                    <p className="text-xs text-[#9B9488] mt-1 leading-snug">
                      {isEn ? site.noteEn : site.noteRu}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <a
                      href={site.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-[#F4EFE6] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <span>{isEn ? 'Open' : 'Открыть'}</span>
                      <ExternalLink className="w-3 h-3 text-[#D6B87C]" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(site.url, isEn ? 'Link copied' : 'Ссылка скопирована')}
                      className="min-h-[30px] px-2 rounded-lg text-[11px] text-[#9B9488] hover:text-[#E7CFA2] cursor-pointer whitespace-nowrap"
                    >
                      {isEn ? 'Copy URL' : 'Копировать URL'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile AI Mentor Bottom Sheet */}
      {mentorOpen && (
        <div className="lg:hidden fixed inset-0 z-[70] flex items-end">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setMentorOpen(false)}
          />
          <div className="relative z-10 w-full">
            <AiMentorRail {...mentorProps} />
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-28 lg:bottom-6 left-1/2 -translate-x-1/2 z-[80] px-4 py-2 rounded-full bg-[#161B25] border border-white/[0.12] text-xs font-medium text-[#FFF8EB] shadow-2xl inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5 text-[#D6B87C]" />
          <span>{toastMsg}</span>
        </div>
      )}

      <VirtualGpuModal
        lang={lang}
        open={gpuModalOpen}
        onClose={() => setGpuModalOpen(false)}
        onStatusUpdated={(next) => setGpuStatus(next)}
      />
    </div>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
  mono = false,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (next: string) => void;
  mono?: boolean;
}) {
  return (
    <label className="relative flex flex-col justify-center min-h-[44px] px-2.5 py-1 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] cursor-pointer transition-colors min-w-0">
      <span className="text-[10px] uppercase tracking-[0.06em] text-[#7E7A72] leading-none mb-0.5 truncate">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full pr-4 bg-transparent text-xs text-[#F4EFE6] outline-none appearance-none cursor-pointer truncate ${
          mono ? 'font-mono' : 'font-medium'
        }`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-[#0D1119] text-[#F4EFE6]">
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-[#9B9488] absolute right-2 bottom-2 pointer-events-none" />
    </label>
  );
}

function buildPackagedPrompt(params: {
  model: string;
  mode: string;
  prompt: string;
  aspectRatio: FilmAspectRatio;
  durationSec: number;
  camera: string;
  category: AggregatorCategory;
}): string {
  const header =
    params.category === 'video'
      ? `[${params.model} · ${params.mode} · ${params.aspectRatio} · ${params.durationSec}s · ${params.camera}]`
      : `[${params.model} · ${params.mode} · ${params.aspectRatio}]`;
  return `${header}\n${params.prompt}`;
}
