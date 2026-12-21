import { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Clapperboard,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Mic,
  MicOff,
  Trash2,
} from 'lucide-react';
import {
  detectStudioIntent,
  formatRuntimeSeconds,
} from '../../data/filmStudioConfig';
import type { FilmProject, StudioMode } from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { useVoiceDictation } from '../../utils/studioVoice';

interface StudioDirectorHubProps {
  lang: AppLanguage;
  projects: FilmProject[];
  onStartProject: (mode: StudioMode, initialIdea: string) => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

export function StudioDirectorHub({
  lang,
  projects,
  onStartProject,
  onOpenProject,
  onDeleteProject,
}: StudioDirectorHubProps) {
  const isEn = lang === 'en';
  const [idea, setIdea] = useState('');
  const [showProjects, setShowProjects] = useState(false);

  const voice = useVoiceDictation(lang, (finalChunk) => {
    setIdea((prev) => (prev.trim() ? `${prev.trim()} ${finalChunk}` : finalChunk));
  });

  const handleComposerSubmit = () => {
    const text = idea.trim();
    const detected = detectStudioIntent(text);
    onStartProject(detected, text);
    setIdea('');
    voice.stop();
  };

  const detectedMode = idea.trim() ? detectStudioIntent(idea) : null;

  const modeCards: Array<{
    id: StudioMode | 'projects';
    icon: typeof Film;
    title: string;
    subtitle: string;
  }> = [
    {
      id: 'photo',
      icon: ImageIcon,
      title: isEn ? 'Photo / Frame' : 'Фото / Кадр',
      subtitle: isEn
        ? 'Poster, portrait, visual reference'
        : 'Быстрый контент, постер, референс',
    },
    {
      id: 'frame2frame',
      icon: ArrowLeftRight,
      title: isEn ? 'Frame → Frame' : 'Кадр → Кадр',
      subtitle: isEn
        ? 'Upload 2 photos and turn them into motion'
        : 'Два своих фото → живой видеопереход',
    },
    {
      id: 'short',
      icon: Clapperboard,
      title: isEn ? 'Short Video' : 'Короткий ролик',
      subtitle: isEn
        ? 'Teaser, thriller, clip 15–60 sec'
        : 'Тизер, трейлер, триллер, клип 15–60 сек',
    },
    {
      id: 'film',
      icon: Film,
      title: isEn ? 'Film Production' : 'Кинопродакшн',
      subtitle: isEn
        ? 'Full movie or series: 1 click to script & acts'
        : 'Полный метр: сценарий, акты и сборка в 1 клик',
    },
  ];

  if (showProjects) {
    return (
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 pb-28 lg:pb-12 space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setShowProjects(false)}
              className="text-xs font-medium text-[#C8B99B] hover:text-[#FFF3D6] transition-colors cursor-pointer"
            >
              {isEn ? '← Back to NA GRANI AI' : '← Назад в АИ НА ГРАНИ'}
            </button>
            <h1 className="font-luxury text-3xl sm:text-4xl font-semibold text-[#F4EFE6]">
              {isEn ? 'My Projects' : 'Мои проекты'}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onStartProject('film', '')}
            className="min-h-[42px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isEn ? 'New Film' : 'Новый фильм'}
          </button>
        </header>

        {projects.length === 0 ? (
          <div className="py-16 text-center space-y-4">
            <p className="text-base text-[#A8A095]">
              {isEn
                ? 'Start your first photo transition, teaser, or feature film from the main screen.'
                : 'Начните свой первый переход из фото, ролик или фильм на главном экране.'}
            </p>
            <button
              type="button"
              onClick={() => setShowProjects(false)}
              className="min-h-[42px] px-5 rounded-xl border border-white/[0.14] text-sm text-[#F4EFE6] hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              {isEn ? 'Create First Project' : 'Создать первый проект'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {projects.map((project) => {
              const totalSec = project.shots.reduce((acc, s) => acc + (s.durationSec || 0), 0);
              const modeLabel =
                project.mode === 'film'
                  ? isEn
                    ? 'Feature Film'
                    : 'Кинопродакшн'
                  : project.mode === 'frame2frame'
                    ? isEn
                      ? 'Frame → Frame'
                      : 'Кадр → Кадр'
                    : project.mode === 'short'
                      ? isEn
                        ? 'Short Video'
                        : 'Короткий ролик'
                      : isEn
                        ? 'Photo / Frame'
                        : 'Фото / Кадр';

              const thumb = project.shots.find((s) => s.startFrameUrl)?.startFrameUrl;

              return (
                <article
                  key={project.id}
                  className="group bg-[#0B0F18]/90 hover:bg-[#101624] border border-white/[0.08] hover:border-[#D6B87C]/35 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors"
                >
                  {thumb && (
                    <div className="aspect-[16/7] w-full bg-[#06080E] overflow-hidden">
                      <img src={thumb} alt={project.title} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#9B9488]">
                        <span>
                          {modeLabel} · {project.aspectRatio}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(project.id)}
                          aria-label={isEn ? 'Delete project' : 'Удалить проект'}
                          className="p-1.5 rounded-lg text-[#7E7A72] hover:text-rose-300 hover:bg-white/[0.04] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <h2 className="font-luxury text-2xl font-semibold text-[#F4EFE6] leading-snug line-clamp-2">
                        {project.title}
                      </h2>
                      {project.logline && (
                        <p className="text-sm text-[#A8A095] line-clamp-2 leading-relaxed">
                          {project.logline}
                        </p>
                      )}
                    </div>

                    <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
                      <span className="text-xs text-[#9B9488] tabular-nums">
                        {project.shots.length} {isEn ? 'shots' : 'шотов'} ·{' '}
                        {formatRuntimeSeconds(totalSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="text-sm font-medium text-[#E7CFA2] hover:text-[#FFF3D6] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <span>{isEn ? 'Open' : 'Открыть'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-10 sm:pt-14 pb-28 lg:pb-14 flex flex-col justify-center min-h-[calc(100dvh-4rem)] gap-9">
      {/* Masthead */}
      <header className="text-center space-y-3 max-w-2xl mx-auto">
        <div className="text-xs tracking-[0.22em] uppercase text-[#C8B99B]">
          {isEn ? 'PILGRIM Cinema Platform' : 'Киноплатформа PILGRIM'}
        </div>
        <h1 className="font-luxury text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-[0.06em] text-[#FFF8EB]">
          {isEn ? 'NA GRANI AI' : 'АИ НА ГРАНИ'}
        </h1>
        <p className="text-sm sm:text-base text-[#B8B1A5] leading-relaxed">
          {isEn
            ? 'No courses, no complicated knobs. Tap Voice or write one sentence — build a script, upload photos, and turn frames into cinema.'
            : 'Без курсов и сложных настроек. Скажите голосом или напишите пару слов — соберите сценарий, загрузите фото и соедините кадры в живое кино.'}
        </p>
      </header>

      {/* Director Voice + Text Composer */}
      <section className="bg-[#0B0F18]/92 border border-white/[0.1] focus-within:border-[#D6B87C]/45 rounded-3xl p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.45)] transition-colors space-y-4">
        <label htmlFor="director-idea-input" className="sr-only">
          {isEn ? 'Describe your film, video, or frame' : 'Опишите идею фильма, ролика или кадра'}
        </label>
        <textarea
          id="director-idea-input"
          rows={3}
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              handleComposerSubmit();
            }
          }}
          placeholder={
            isEn
              ? 'Example: A warm drama about a lighthouse keeper hearing his brother on an old radio…'
              : 'Например: добрый фильм о смотрителе маяка, который слышит голос пропавшего брата по старому радио…'
          }
          className="w-full bg-transparent text-base sm:text-lg text-[#F4EFE6] placeholder:text-[#7E7A72] outline-none resize-none leading-relaxed"
        />

        {voice.isListening && voice.interimText && (
          <p className="text-xs text-[#E7CFA2] italic leading-relaxed">
            {voice.interimText}…
          </p>
        )}

        {voice.error && (
          <div className="text-xs text-[#F0B49A] leading-relaxed">{voice.error}</div>
        )}

        <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={voice.toggle}
              aria-pressed={voice.isListening}
              className={`min-h-[44px] px-4 rounded-full inline-flex items-center gap-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                voice.isListening
                  ? 'bg-[#C94A4A] text-white'
                  : 'bg-[#151B2B] hover:bg-[#1E263B] text-[#F4EFE6] border border-white/[0.1]'
              }`}
            >
              {voice.isListening ? (
                <>
                  <MicOff className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Stop' : 'Стоп'}</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-[#E7CFA2] shrink-0" />
                  <span>{isEn ? 'Voice' : 'Голос'}</span>
                </>
              )}
            </button>

            <span className="text-xs text-[#8F897F] truncate">
              {voice.isListening
                ? isEn
                  ? 'Listening… speak naturally'
                  : 'Слушаю… говорите спокойно'
                : detectedMode
                  ? detectedMode === 'frame2frame'
                    ? isEn
                      ? 'Detected: Frame → Frame'
                      : 'Похоже на режим: Кадр → Кадр'
                    : detectedMode === 'photo'
                      ? isEn
                        ? 'Detected: Photo / Frame'
                        : 'Похоже на режим: Фото / Кадр'
                      : detectedMode === 'short'
                        ? isEn
                          ? 'Detected: Short Video'
                          : 'Похоже на режим: Короткий ролик'
                        : isEn
                          ? 'Detected: Film Production'
                          : 'Похоже на режим: Кинопродакшн'
                  : isEn
                    ? 'Works by voice or text'
                    : 'Работает голосом и текстом'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleComposerSubmit}
            className="min-h-[44px] px-6 rounded-full bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{isEn ? 'Start' : 'Начать'}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </section>

      {/* 4 Clean Primary Mode Cards */}
      <section
        aria-label={isEn ? 'Production modes' : 'Режимы студии'}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {modeCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                voice.stop();
                onStartProject(card.id as StudioMode, idea);
                setIdea('');
              }}
              className="group text-left bg-[#0B0F18]/85 hover:bg-[#111726] border border-white/[0.08] hover:border-[#D6B87C]/35 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer min-h-[138px]"
            >
              <Icon className="w-5 h-5 text-[#E7CFA2] transition-transform group-hover:scale-105" />
              <div className="space-y-1">
                <div className="text-base font-semibold text-[#F4EFE6]">{card.title}</div>
                <p className="text-xs text-[#9B9488] leading-relaxed">{card.subtitle}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Quiet link to saved projects */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => {
            voice.stop();
            setShowProjects(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium text-[#C8B99B] hover:text-[#FFF3D6] hover:bg-white/[0.04] transition-colors cursor-pointer"
        >
          <FolderOpen className="w-4 h-4" />
          <span>
            {isEn
              ? `My Projects (${projects.length})`
              : `Мои проекты (${projects.length})`}
          </span>
        </button>
      </div>
    </div>
  );
}
