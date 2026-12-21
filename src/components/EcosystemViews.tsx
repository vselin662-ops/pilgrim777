import { useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Film,
  Image as ImageIcon,
  Mic,
  ShieldCheck,
  Speaker,
  Terminal,
  Volume2,
  Wallet,
} from 'lucide-react';
import type { AppLanguage } from '../types/piligrim';

interface ModuleProps {
  lang: AppLanguage;
}

const SIZE_PRESETS = [
  { id: '1280x720', label: '16:9 · 1280×720', w: 1280, h: 720 },
  { id: '1024x1024', label: '1:1 · 1024×1024', w: 1024, h: 1024 },
  { id: '768x1280', label: '9:16 · 768×1280', w: 768, h: 1280 },
] as const;

export function AiStudioView({ lang }: ModuleProps) {
  const isEn = lang === 'en';
  const [prompt, setPrompt] = useState(
    'Кинематографичный горный пейзаж на рассвете, мягкий золотой свет, реалистичные текстуры, без текста и водяных знаков'
  );
  const [negative, setNegative] = useState('blurry, low quality, text, watermark, distorted anatomy');
  const [sizeId, setSizeId] = useState<(typeof SIZE_PRESETS)[number]['id']>('1280x720');
  const [seed, setSeed] = useState('42026');
  const [outputName, setOutputName] = useState('piligrim_frame_01.png');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const activeSize = SIZE_PRESETS.find((p) => p.id === sizeId) ?? SIZE_PRESETS[0];

  const workflowJson = useMemo(() => {
    return JSON.stringify(
      {
        prompt: {
          '1': { class_type: 'UnetLoaderGGUF', inputs: { unet_name: 'z_image_turbo-Q6_K.gguf' } },
          '2': {
            class_type: 'CLIPLoaderGGUF',
            inputs: { clip_name: 'Qwen3-4B-Q6_K.gguf', type: 'lumina2' },
          },
          '3': { class_type: 'VAELoader', inputs: { vae_name: 'ae.safetensors' } },
          '4': { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['2', 0] } },
          '5': { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['2', 0] } },
          '6': {
            class_type: 'EmptySD3LatentImage',
            inputs: { width: activeSize.w, height: activeSize.h, batch_size: 1 },
          },
          '7': {
            class_type: 'KSampler',
            inputs: {
              seed: Number(seed) || 0,
              steps: 8,
              cfg: 1.0,
              sampler_name: 'euler',
              scheduler: 'simple',
              denoise: 1.0,
              model: ['1', 0],
              positive: ['4', 0],
              negative: ['5', 0],
              latent_image: ['6', 0],
            },
          },
          '8': { class_type: 'VAEDecode', inputs: { samples: ['7', 0], vae: ['3', 0] } },
          '9': {
            class_type: 'SaveImage',
            inputs: { filename_prefix: 'cpp_out', images: ['8', 0] },
          },
        },
      },
      null,
      2
    );
  }, [activeSize.h, activeSize.w, negative, prompt, seed]);

  const cliCommand = useMemo(() => {
    const safePos = prompt.replace(/"/g, '\\"');
    const safeNeg = negative.replace(/"/g, '\\"');
    const safeSeed = String(Number(seed) || 0);
    const safeOut = outputName.trim() || 'piligrim_frame_01.png';
    return `./engine "${safePos}" "${safeNeg}" ${activeSize.w} ${activeSize.h} ${safeSeed} "${safeOut}"`;
  }, [activeSize.h, activeSize.w, negative, outputName, prompt, seed]);

  const copyText = (value: string, target: 'cmd' | 'json') => {
    navigator.clipboard?.writeText(value).catch(() => {});
    if (target === 'cmd') {
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } else {
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    }
  };

  return (
    <div className="space-y-6 pb-28 lg:pb-10">
      <header className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-luxury text-3xl font-semibold tracking-tight text-[#F4EFE6]">
            AI Studio
          </h1>
          <p className="text-sm text-[#A8A095] mt-1">
            {isEn
              ? 'Scene builder & local ComfyUI workflow generator for your C++20 render node.'
              : 'Конструктор сцен и задач для вашего локального C++20 рендер-узла (ComfyUI).'}
          </p>
        </div>
        <div className="text-xs text-[#C8B99B] whitespace-nowrap shrink-0">
          {isEn
            ? 'z_image_turbo-Q6_K · Qwen3-4B · Local GPU bridge pending'
            : 'z_image_turbo-Q6_K · Qwen3-4B · Ожидает привязки GPU-узла'}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Scene parameters */}
        <section className="lg:col-span-6 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="ai-prompt" className="text-xs font-medium text-[#E7CFA2]">
              {isEn ? 'Positive prompt' : 'Описание кадра'}
            </label>
            <textarea
              id="ai-prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-xl bg-[#070A12] border border-white/[0.1] focus:border-[#D6B87C]/60 px-3.5 py-2.5 text-sm text-[#F4EFE6] outline-none resize-y leading-relaxed"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ai-negative" className="text-xs font-medium text-[#A8A095]">
              {isEn ? 'Exclude (negative prompt)' : 'Исключить из кадра'}
            </label>
            <input
              id="ai-negative"
              type="text"
              value={negative}
              onChange={(e) => setNegative(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#070A12] border border-white/[0.1] focus:border-[#D6B87C]/60 px-3.5 text-sm text-[#DFD8CA] outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#A8A095]">
              {isEn ? 'Canvas format' : 'Формат кадра'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SIZE_PRESETS.map((preset) => {
                const active = preset.id === sizeId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSizeId(preset.id)}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-mono tabular-nums border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#D6B87C] text-[#080A0F] border-[#E7CFA2] font-semibold'
                        : 'bg-[#070A12] text-[#C8C1B4] border-white/[0.08] hover:border-white/[0.18]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="ai-seed" className="text-xs font-medium text-[#A8A095]">
                Seed
              </label>
              <input
                id="ai-seed"
                type="number"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#070A12] border border-white/[0.1] focus:border-[#D6B87C]/60 px-3.5 text-sm font-mono tabular-nums text-[#F4EFE6] outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ai-out" className="text-xs font-medium text-[#A8A095]">
                {isEn ? 'Output filename' : 'Имя файла'}
              </label>
              <input
                id="ai-out"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#070A12] border border-white/[0.1] focus:border-[#D6B87C]/60 px-3.5 text-sm font-mono text-[#F4EFE6] outline-none"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-white/[0.07] grid grid-cols-2 gap-3 text-xs text-[#9B9488]">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#E7CFA2] shrink-0" />
              <span>{isEn ? 'Frames: ready via CLI' : 'Кадры: через engine.cpp'}</span>
            </div>
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-[#9B9488] shrink-0" />
              <span>{isEn ? 'Video: next cluster step' : 'Мини-фильмы: следующий этап'}</span>
            </div>
          </div>
        </section>

        {/* Right: Launch command & ComfyUI payload */}
        <section className="lg:col-span-6 space-y-5">
          <div className="bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4EFE6]">
                <Terminal className="w-4 h-4 text-[#E7CFA2]" />
                <span>{isEn ? 'Run command (engine.cpp)' : 'Команда запуска (engine.cpp)'}</span>
              </div>
              <button
                type="button"
                onClick={() => copyText(cliCommand, 'cmd')}
                className="min-h-[36px] px-3 rounded-lg bg-[#141A29] hover:bg-[#1C2438] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCmd ? (isEn ? 'Copied' : 'Скопировано') : isEn ? 'Copy' : 'Копировать'}</span>
              </button>
            </div>
            <pre className="rounded-xl bg-[#06080E] border border-white/[0.06] p-3.5 text-xs font-mono text-[#E8DFCE] overflow-x-auto whitespace-pre-wrap break-all">
              {cliCommand}
            </pre>
            <p className="text-xs text-[#9B9488] leading-relaxed">
              {isEn
                ? 'Target endpoint in engine.cpp is 127.0.0.1:8188 (steps: 8, cfg: 1.0, euler/simple). Note: double-quotes and backslashes inside prompt should be JSON-escaped in C++ before writing /tmp/wf.json.'
                : 'Код обращается к локальному ComfyUI на 127.0.0.1:8188 (8 шагов, cfg 1.0, euler/simple). Внимание: в текущем engine.cpp нужно экранировать кавычки в промпте перед записью в /tmp/wf.json и убрать блокирующий цикл ожидания.'}
            </p>
          </div>

          <div className="bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-[#F4EFE6]">
                {isEn ? 'ComfyUI Workflow JSON' : 'Payload для ComfyUI (/prompt)'}
              </div>
              <button
                type="button"
                onClick={() => copyText(workflowJson, 'json')}
                className="min-h-[36px] px-3 rounded-lg bg-[#141A29] hover:bg-[#1C2438] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedJson ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedJson ? (isEn ? 'Copied' : 'Скопировано') : isEn ? 'Copy JSON' : 'Копировать JSON'}</span>
              </button>
            </div>
            <pre className="rounded-xl bg-[#06080E] border border-white/[0.06] p-3.5 text-[11px] font-mono text-[#CFC6B4] max-h-64 overflow-auto">
              {workflowJson}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}

export function AiSpeakerView({ lang }: ModuleProps) {
  const isEn = lang === 'en';
  return (
    <div className="space-y-6 pb-28 lg:pb-10">
      <header className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-luxury text-3xl font-semibold tracking-tight text-[#F4EFE6]">
            {isEn ? 'AI Speaker' : 'AI Колонка'}
          </h1>
          <p className="text-sm text-[#A8A095] mt-1">
            {isEn
              ? 'Voice companion module inside the unified Piligrim ecosystem.'
              : 'Голосовой модуль внутри единого приложения PILIGRIM.'}
          </p>
        </div>
        <span className="text-xs text-[#C8B99B] whitespace-nowrap shrink-0">
          {isEn ? 'In development' : 'На этапе подготовки'}
        </span>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#D6B87C]/12 border border-[#D6B87C]/30 flex items-center justify-center text-[#E7CFA2]">
              <Speaker className="w-6 h-6" />
            </div>
            <h2 className="font-luxury text-2xl font-semibold text-[#F4EFE6]">
              {isEn ? 'Hardware & voice core not yet connected' : 'Голосовое ядро и устройство пока не подключены'}
            </h2>
            <p className="text-sm text-[#B8B1A5] leading-relaxed max-w-2xl">
              {isEn
                ? 'This tab reserves the unified control room for the Piligrim AI Speaker: pairing local microphone/speaker hardware, voice wake settings, and Scripture reading queues once the backend voice service is deployed.'
                : 'Этот раздел закреплён в едином приложении под будущую AI-колонку: привязка устройства, голосовое управление, чтение Писания вслух и сценарии для дома откроются после запуска голосового сервера.'}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/[0.07] text-xs text-[#A8A095]">
            <div className="flex items-center gap-2.5">
              <Mic className="w-4 h-4 text-[#E7CFA2] shrink-0" />
              <span>{isEn ? 'Voice input & commands' : 'Голосовой ввод и сценарии'}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Volume2 className="w-4 h-4 text-[#E7CFA2] shrink-0" />
              <span>{isEn ? 'Audio readings & reminders' : 'Озвучка стихов и напоминания'}</span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#F4EFE6]">
            {isEn ? 'Launch sequence' : 'Порядок запуска'}
          </h3>
          <ol className="space-y-3 text-sm text-[#C8C1B4] divide-y divide-white/[0.06]">
            <li className="pt-0 pb-3">
              <div className="font-medium text-[#F4EFE6]">
                {isEn ? '01. Core network & calls' : '01. VPN SLN-3 и видеосвязь'}
              </div>
              <div className="text-xs text-[#9B9488] mt-0.5">
                {isEn ? 'Android & desktop clients live first' : 'Стабильный запуск на Android, Windows, Linux и Mac'}
              </div>
            </li>
            <li className="py-3">
              <div className="font-medium text-[#F4EFE6]">
                {isEn ? '02. Voice server endpoint' : '02. Голосовой сервер (STT/TTS)'}
              </div>
              <div className="text-xs text-[#9B9488] mt-0.5">
                {isEn ? 'Dedicated audio pipeline inside relay' : 'Подключение потокового распознавания и синтеза речи'}
              </div>
            </li>
            <li className="pt-3">
              <div className="font-medium text-[#F4EFE6]">
                {isEn ? '03. Speaker hardware pairing' : '03. Привязка колонки'}
              </div>
              <div className="text-xs text-[#9B9488] mt-0.5">
                {isEn ? '6-digit code pairing like desktop VPN' : 'Активация по короткому коду без ручного ввода ключей'}
              </div>
            </li>
          </ol>
        </section>
      </div>
    </div>
  );
}

export function CryptoRoadmapView({ lang }: ModuleProps) {
  const isEn = lang === 'en';
  return (
    <div className="space-y-6 pb-28 lg:pb-10">
      <header className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-luxury text-3xl font-semibold tracking-tight text-[#F4EFE6]">
            {isEn ? 'Crypto & Wallet' : 'Криптовалюта'}
          </h1>
          <p className="text-sm text-[#A8A095] mt-1">
            {isEn
              ? 'Planned module for digital assets and cross-border transfers.'
              : 'Будущий раздел для цифровых активов и переводов внутри единого приложения.'}
          </p>
        </div>
        <span className="text-xs text-[#C8B99B] whitespace-nowrap shrink-0">
          {isEn ? 'Future release' : 'В будущем'}
        </span>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#D6B87C]/12 border border-[#D6B87C]/30 flex items-center justify-center text-[#E7CFA2]">
              <Wallet className="w-6 h-6" />
            </div>
            <h2 className="font-luxury text-2xl font-semibold text-[#F4EFE6]">
              {isEn ? 'No active wallets or balances yet' : 'Кошелёк ещё не запущен'}
            </h2>
            <p className="text-sm text-[#B8B1A5] leading-relaxed max-w-2xl">
              {isEn
                ? 'We keep this section completely honest: no simulated balances, charts, or fake addresses. Wallet generation, encrypted key storage, and transfers will be enabled after security audit and card infrastructure launch.'
                : 'Здесь нет выдуманных балансов, графиков и фейковых адресов. Создание кошелька, локальное шифрование ключей и переводы появятся после завершения аудита безопасности и запуска платёжного контура.'}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/[0.07] text-xs text-[#A8A095]">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#E7CFA2] shrink-0" />
              <span>{isEn ? 'Non-custodial key storage' : 'Ключи только на устройстве'}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Coins className="w-4 h-4 text-[#E7CFA2] shrink-0" />
              <span>{isEn ? 'Linked to Card & Transfers' : 'Связка с разделом «Карта и переводы»'}</span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F4EFE6]">
            {isEn ? 'Prerequisites before launch' : 'Что требуется перед запуском'}
          </h3>
          <ul className="space-y-3 text-sm text-[#C8C1B4] divide-y divide-white/[0.06]">
            <li className="pb-3">
              <div className="font-medium text-[#F4EFE6]">
                {isEn ? 'Independent security audit' : 'Проверка безопасности хранения ключей'}
              </div>
              <div className="text-xs text-[#9B9488] mt-0.5">
                {isEn ? 'No plaintext seed phrases on servers' : 'Сид-фразы и приватные ключи не уходят на сервер'}
              </div>
            </li>
            <li className="py-3">
              <div className="font-medium text-[#F4EFE6]">
                {isEn ? 'Unified legal & payment rail' : 'Интеграция с картой и переводами'}
              </div>
              <div className="text-xs text-[#9B9488] mt-0.5">
                {isEn ? 'Single balance UX inside Piligrim' : 'Единая история операций внутри PILIGRIM'}
              </div>
            </li>
            <li className="pt-3">
              <div className="font-medium text-[#F4EFE6]">
                {isEn ? 'Cross-platform desktop & mobile signing' : 'Подпись операций с ПК и телефона'}
              </div>
              <div className="text-xs text-[#9B9488] mt-0.5">
                {isEn ? 'Synchronized across Windows, macOS, Linux, Android' : 'Поддержка всех устройств в одном аккаунте'}
              </div>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
