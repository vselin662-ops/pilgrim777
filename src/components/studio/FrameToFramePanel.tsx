import { type ChangeEvent, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Cpu,
  ImagePlus,
  Pause,
  Play,
  Trash2,
} from 'lucide-react';
import {
  getAspectClass,
  TRANSITION_STYLE_LABELS,
} from '../../data/filmStudioConfig';
import type {
  FilmAspectRatio,
  FilmCharacter,
  FilmLocation,
  FilmShot,
  TransitionStyle,
} from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { readAndCompressImage } from '../../utils/imageResize';

interface FrameToFramePanelProps {
  lang: AppLanguage;
  shot: FilmShot | null;
  aspectRatio: FilmAspectRatio;
  characters: FilmCharacter[];
  locations: FilmLocation[];
  onUpdateShot: (patch: Partial<FilmShot>) => void;
  onAddNewTransitionShot: () => void;
  onRenderVideoGpu?: () => void;
  gpuBusy?: boolean;
}

const DURATION_OPTIONS = [3, 5, 8, 10] as const;

export function FrameToFramePanel({
  lang,
  shot,
  aspectRatio,
  characters,
  locations,
  onUpdateShot,
  onAddNewTransitionShot,
  onRenderVideoGpu,
  gpuBusy = false,
}: FrameToFramePanelProps) {
  const isEn = lang === 'en';
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..100
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'start' | 'end' | null>(null);

  const startUrl = shot?.startFrameUrl;
  const endUrl = shot?.endFrameUrl;
  const durationSec = shot?.durationSec || 5;
  const style: TransitionStyle = shot?.transitionStyle ?? 'smooth';

  // Library of already uploaded photos from characters & locations
  const libraryItems: Array<{ id: string; label: string; url: string }> = [
    ...characters
      .filter((c) => c.avatarDataUrl)
      .map((c) => ({ id: c.id, label: c.name, url: c.avatarDataUrl! })),
    ...locations
      .filter((l) => l.imageDataUrl)
      .map((l) => ({ id: l.id, label: l.name, url: l.imageDataUrl! })),
  ];

  useEffect(() => {
    if (!isPlaying) return;
    const totalMs = Math.max(2000, durationSec * 1000);
    let raf = 0;
    const startTime = performance.now() - (progress / 100) * totalMs;

    const tick = (now: number) => {
      const pct = Math.min(100, ((now - startTime) / totalMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        setIsPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [durationSec, isPlaying]);

  const handleUpload = async (slot: 'start' | 'end', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await readAndCompressImage(file, 760, 0.82);
      if (slot === 'start') {
        onUpdateShot({ startFrameUrl: dataUrl, status: endUrl ? 'keyframe' : 'idea' });
      } else {
        onUpdateShot({ endFrameUrl: dataUrl, status: startUrl ? 'keyframe' : 'idea' });
      }
      setProgress(0);
    } catch {
      setUploadError(
        isEn ? 'Could not read image. Try JPG, PNG, or WebP.' : 'Не удалось прочитать фото. Попробуйте JPG, PNG или WebP.'
      );
    }
  };

  const handleSwap = () => {
    onUpdateShot({ startFrameUrl: endUrl, endFrameUrl: startUrl });
    setProgress(0);
    setIsPlaying(false);
  };

  const handleCreateTransition = () => {
    if (!startUrl && !endUrl) return;
    onUpdateShot({ status: 'video' });
    setProgress(0);
    setIsPlaying(true);
  };

  const t = progress / 100;
  // Subtle motion transform based on selected camera style
  const scale =
    style === 'dolly-in'
      ? 1 + t * 0.14
      : style === 'dynamic'
        ? 1 + Math.sin(t * Math.PI) * 0.12
        : style === 'gentle'
          ? 1 + t * 0.05
          : 1 + t * 0.03;
  const shiftX = style === 'pan' ? (t - 0.5) * -8 : 0;

  if (!shot) {
    return (
      <div className="py-12 text-center space-y-4">
        <p className="text-sm text-[#A8A095]">
          {isEn
            ? 'Create your first Frame → Frame shot to turn two photos into motion.'
            : 'Создайте первый шот «Кадр → Кадр», чтобы превратить две фотографии в видео.'}
        </p>
        <button
          type="button"
          onClick={onAddNewTransitionShot}
          className="min-h-[44px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold cursor-pointer"
        >
          {isEn ? 'New Transition Shot' : 'Создать переход'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Two Photo Slots Side-by-Side */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
        {/* Start Frame */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#E7CFA2]">
              {isEn ? '1. Start photo' : '1. Начальное фото'}
            </span>
            {startUrl && (
              <button
                type="button"
                onClick={() => {
                  onUpdateShot({ startFrameUrl: undefined });
                  setIsPlaying(false);
                }}
                aria-label={isEn ? 'Remove start photo' : 'Убрать первое фото'}
                className="text-[#7E7A72] hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <label className="group relative block w-full aspect-video rounded-2xl bg-[#070A12] border border-dashed border-white/[0.16] hover:border-[#D6B87C]/60 overflow-hidden cursor-pointer transition-colors">
            {startUrl ? (
              <img
                src={startUrl}
                alt={isEn ? 'Start frame' : 'Первый кадр'}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                <ImagePlus className="w-7 h-7 text-[#C8B99B] group-hover:text-[#FFF3D6] transition-colors" />
                <span className="text-xs font-medium text-[#DFD8CA]">
                  {isEn ? 'Upload first photo' : 'Нажмите и выберите фото'}
                </span>
              </div>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handleUpload('start', e)}
              className="sr-only"
            />
          </label>
          {libraryItems.length > 0 && (
            <button
              type="button"
              onClick={() => setPickerTarget(pickerTarget === 'start' ? null : 'start')}
              className="text-[11px] text-[#C8B99B] hover:text-[#FFF3D6] cursor-pointer"
            >
              {isEn ? 'Pick from project photos' : 'Выбрать из героев / локаций'}
            </button>
          )}
        </div>

        {/* Center arrow & swap */}
        <div className="flex md:flex-col items-center justify-center gap-2">
          <ArrowRight className="w-5 h-5 text-[#E7CFA2] hidden md:block" />
          <button
            type="button"
            onClick={handleSwap}
            disabled={!startUrl && !endUrl}
            aria-label={isEn ? 'Swap photos' : 'Поменять местами'}
            title={isEn ? 'Swap start and end' : 'Поменять кадры местами'}
            className="min-h-[36px] min-w-[36px] rounded-full bg-[#121827] hover:bg-[#1A2338] disabled:opacity-30 text-[#E7CFA2] inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>

        {/* End Frame */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#E7CFA2]">
              {isEn ? '2. End photo' : '2. Конечное фото'}
            </span>
            {endUrl && (
              <button
                type="button"
                onClick={() => {
                  onUpdateShot({ endFrameUrl: undefined });
                  setIsPlaying(false);
                }}
                aria-label={isEn ? 'Remove end photo' : 'Убрать второе фото'}
                className="text-[#7E7A72] hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <label className="group relative block w-full aspect-video rounded-2xl bg-[#070A12] border border-dashed border-white/[0.16] hover:border-[#D6B87C]/60 overflow-hidden cursor-pointer transition-colors">
            {endUrl ? (
              <img
                src={endUrl}
                alt={isEn ? 'End frame' : 'Второй кадр'}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                <ImagePlus className="w-7 h-7 text-[#C8B99B] group-hover:text-[#FFF3D6] transition-colors" />
                <span className="text-xs font-medium text-[#DFD8CA]">
                  {isEn ? 'Upload final pose (optional)' : 'Вторая поза (или оставьте пустым)'}
                </span>
              </div>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handleUpload('end', e)}
              className="sr-only"
            />
          </label>
          {libraryItems.length > 0 && (
            <button
              type="button"
              onClick={() => setPickerTarget(pickerTarget === 'end' ? null : 'end')}
              className="text-[11px] text-[#C8B99B] hover:text-[#FFF3D6] cursor-pointer"
            >
              {isEn ? 'Pick from project photos' : 'Выбрать из героев / локаций'}
            </button>
          )}
        </div>
      </div>

      {/* Inline library picker when user wants to reuse hero avatars / location photos */}
      {pickerTarget && libraryItems.length > 0 && (
        <div className="rounded-xl bg-[#0B0F18] border border-[#D6B87C]/30 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-[#C8B99B]">
            <span>
              {pickerTarget === 'start'
                ? isEn
                  ? 'Select Start Photo'
                  : 'Выберите фото для начала'
                : isEn
                  ? 'Select End Photo'
                  : 'Выберите фото для конца'}
            </span>
            <button
              type="button"
              onClick={() => setPickerTarget(null)}
              className="text-[#9B9488] hover:text-[#F4EFE6] cursor-pointer"
            >
              {isEn ? 'Close' : 'Закрыть'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {libraryItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onUpdateShot(
                    pickerTarget === 'start'
                      ? { startFrameUrl: item.url }
                      : { endFrameUrl: item.url }
                  );
                  setPickerTarget(null);
                  setProgress(0);
                }}
                className="flex items-center gap-2 p-1.5 pr-3 rounded-xl bg-[#121827] hover:bg-[#1B243B] border border-white/[0.08] cursor-pointer"
              >
                <img
                  src={item.url}
                  alt={item.label}
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <span className="text-xs text-[#F4EFE6]">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {uploadError && <p className="text-xs text-rose-300">{uploadError}</p>}

      {/* Simple human controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="text-xs font-medium text-[#DFD8CA]">
            {isEn ? 'Clip length' : 'Длина видео'}
          </div>
          <div className="flex flex-wrap gap-2">
            {DURATION_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdateShot({ durationSec: sec })}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  durationSec === sec
                    ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                    : 'bg-[#0E1320] text-[#C8C1B4] hover:text-[#F4EFE6]'
                }`}
              >
                {sec} {isEn ? 'sec' : 'сек'}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-[#DFD8CA]">
            {isEn ? 'How camera moves' : 'Движение камеры'}
          </div>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TRANSITION_STYLE_LABELS) as TransitionStyle[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onUpdateShot({ transitionStyle: key })}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  style === key
                    ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                    : 'bg-[#0E1320] text-[#C8C1B4] hover:text-[#F4EFE6]'
                }`}
              >
                {isEn ? TRANSITION_STYLE_LABELS[key].en : TRANSITION_STYLE_LABELS[key].ru}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="f2f-note" className="text-xs font-medium text-[#DFD8CA]">
          {isEn ? 'What happens between the two photos?' : 'Что происходит между кадрами?'}
        </label>
        <input
          id="f2f-note"
          type="text"
          value={shot.transitionNote ?? shot.visualPrompt ?? ''}
          onChange={(e) =>
            onUpdateShot({
              transitionNote: e.target.value,
              visualPrompt: e.target.value,
            })
          }
          placeholder={
            isEn
              ? 'Example: The person slowly turns their head and smiles as warm light enters…'
              : 'Например: человек медленно поворачивает голову, улыбается, свет становится теплее…'
          }
          className="w-full min-h-[44px] px-4 rounded-xl bg-[#070A12] border border-white/[0.1] focus:border-[#D6B87C]/60 text-sm text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none"
        />
      </div>

      {/* Main single clear CTA */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!startUrl && !endUrl}
          onClick={handleCreateTransition}
          className="min-h-[48px] px-6 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-40 text-[#080A0F] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Play className="w-4 h-4" />
          <span>{isEn ? 'Create Frame → Frame' : 'От кадра в кадр'}</span>
        </button>

        {(startUrl || endUrl) && (
          <button
            type="button"
            onClick={() => {
              if (progress >= 99) setProgress(0);
              setIsPlaying((p) => !p);
            }}
            className="min-h-[48px] px-4 rounded-xl bg-[#111726] hover:bg-[#19233B] border border-white/[0.1] text-xs font-medium text-[#F4EFE6] inline-flex items-center gap-2 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 text-[#E7CFA2]" />}
            <span>{isPlaying ? (isEn ? 'Pause' : 'Пауза') : isEn ? 'Preview' : 'Просмотр'}</span>
          </button>
        )}

        {onRenderVideoGpu && (
          <button
            type="button"
            disabled={gpuBusy}
            onClick={onRenderVideoGpu}
            className="min-h-[48px] px-4 rounded-xl bg-[#141B2B] hover:bg-[#1E273D] disabled:opacity-45 border border-[#D6B87C]/35 text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-2 cursor-pointer"
          >
            <Cpu className="w-4 h-4" />
            <span>
              {gpuBusy
                ? isEn
                  ? 'Rendering on GPU…'
                  : 'Рендер на GPU…'
                : isEn
                  ? 'Render MP4 on GPU'
                  : 'Собрать MP4 на GPU'}
            </span>
          </button>
        )}
      </div>

      {/* Live Animated Frame-to-Frame Preview Player */}
      {(startUrl || endUrl) && (
        <div className="space-y-3 pt-2 border-t border-white/[0.07]">
          <div
            className={`relative w-full ${getAspectClass(
              aspectRatio
            )} rounded-2xl bg-[#05070B] border border-white/[0.12] overflow-hidden`}
          >
            {startUrl && (
              <img
                src={startUrl}
                alt="Start preview"
                style={{
                  transform: `scale(${scale}) translateX(${shiftX}%)`,
                  opacity: endUrl ? 1 - t : 1,
                }}
                className="absolute inset-0 w-full h-full object-cover transition-[opacity] duration-75 will-change-transform"
              />
            )}
            {endUrl && (
              <img
                src={endUrl}
                alt="End preview"
                style={{
                  transform: `scale(${scale}) translateX(${shiftX}%)`,
                  opacity: startUrl ? t : 1,
                }}
                className="absolute inset-0 w-full h-full object-cover transition-[opacity] duration-75 will-change-transform"
              />
            )}
          </div>

          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={100}
              value={progress}
              onChange={(e) => {
                setIsPlaying(false);
                setProgress(Number(e.target.value));
              }}
              aria-label={isEn ? 'Transition scrubber' : 'Бегунок перехода'}
              className="flex-1 accent-[#D6B87C] cursor-pointer"
            />
            <span className="text-xs font-mono text-[#E7CFA2] tabular-nums w-16 text-right">
              {((progress / 100) * durationSec).toFixed(1)}s / {durationSec}s
            </span>
          </div>

          <p className="text-xs text-[#8F897F] leading-relaxed">
            {isEn
              ? 'Live in-studio transition preview between your real uploaded photos. Both keyframes and motion note are saved in your project ready for Seedance 2.6 / Google Veo 3.1 / Luma Ray 3.2 rendering.'
              : 'Живой предпросмотр перехода между вашими реальными фотографиями. Оба кадра и описание движения сохранены в проекте и готовы для просчёта в Seedance 2.6 / Google Veo 3.1 / Luma Ray 3.2.'}
          </p>
        </div>
      )}
    </div>
  );
}
