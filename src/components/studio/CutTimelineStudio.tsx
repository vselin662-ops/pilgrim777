import { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ListOrdered,
  Mic,
  MicOff,
  Pause,
  Play,
  Redo2,
  Scissors,
  Sparkles,
  Subtitles,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-react';
import {
  COLOR_GRADE_LABELS,
  CUT_TRANSITION_LABELS,
  formatRuntimeSeconds,
  makeId,
} from '../../data/filmStudioConfig';
import type {
  CutTransitionType,
  FilmProject,
  FilmShot,
  ShotColorGrade,
} from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { useVoiceDictation } from '../../utils/studioVoice';
import {
  autoAssembleByScript,
  autoGenerateSoundDesign,
  buildMulticamVariant,
  computeShotTimings,
  formatTimecodeShort,
  type MulticamPreset,
  parseAndApplyTimelineCommand,
  splitShotAtMidpoint,
} from '../../utils/timelineCommands';
import { StagePrevisPanel } from './StagePrevisPanel';

interface CutTimelineStudioProps {
  lang: AppLanguage;
  project: FilmProject;
  selectedShotId: string | null;
  timelinePlaying: boolean;
  showSubtitles: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onToggleSubtitles: (value?: boolean) => void;
  onSelectShot: (shotId: string) => void;
  onApplyProjectMutation: (nextProject: FilmProject, toastMessage?: string) => void;
  onExportSrt: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function CutTimelineStudio({
  lang,
  project,
  selectedShotId,
  timelinePlaying,
  showSubtitles,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onTogglePlay,
  onToggleSubtitles,
  onSelectShot,
  onApplyProjectMutation,
  onExportSrt,
}: CutTimelineStudioProps) {
  const isEn = lang === 'en';
  const [commandText, setCommandText] = useState('');
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);
  const [onlyApproved, setOnlyApproved] = useState(false);
  const [showPrevis, setShowPrevis] = useState(false);

  const voice = useVoiceDictation(lang, (chunk) => {
    setCommandText((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
  });

  const timedShots = useMemo(() => {
    const base = onlyApproved
      ? project.shots.filter((s) => s.approved)
      : project.shots;
    return computeShotTimings(base);
  }, [onlyApproved, project.shots]);

  const totalSec = timedShots.length ? timedShots[timedShots.length - 1].endSec : 0;
  const pxPerSec = 34;
  const timelineWidth = Math.max(540, Math.round(totalSec * pxPerSec) + 24);

  const selectedShot =
    project.shots.find((s) => s.id === selectedShotId) ?? project.shots[0] ?? null;
  const selectedIndex = selectedShot
    ? project.shots.findIndex((s) => s.id === selectedShot.id)
    : -1;
  const selectedHero = project.characters.find((c) => c.id === selectedShot?.speakerId);

  const updateShot = (shotId: string, patch: Partial<FilmShot>) => {
    onApplyProjectMutation({
      ...project,
      shots: project.shots.map((s) => (s.id === shotId ? { ...s, ...patch } : s)),
    });
  };

  const moveShot = (shotId: string, dir: -1 | 1) => {
    const idx = project.shots.findIndex((s) => s.id === shotId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= project.shots.length) return;
    const copy = [...project.shots];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    onApplyProjectMutation({ ...project, shots: copy });
  };

  const handleSplitSelected = () => {
    if (!selectedShot) return;
    const idx = project.shots.findIndex((s) => s.id === selectedShot.id);
    if (idx < 0) return;
    const [p1, p2] = splitShotAtMidpoint(selectedShot, lang);
    const copy = [...project.shots];
    copy.splice(idx, 1, p1, p2);
    onApplyProjectMutation(
      { ...project, shots: copy },
      isEn ? 'Shot split into two beats' : 'Шот разрезан на 2 части'
    );
    onSelectShot(p2.id);
  };

  const handleDuplicateSelected = () => {
    if (!selectedShot) return;
    const idx = project.shots.findIndex((s) => s.id === selectedShot.id);
    const clone: FilmShot = {
      ...selectedShot,
      id: makeId('sht'),
      title: `${selectedShot.title} (2)`,
      approved: false,
    };
    const copy = [...project.shots];
    copy.splice(idx + 1, 0, clone);
    onApplyProjectMutation(
      { ...project, shots: copy },
      isEn ? 'Take duplicated' : 'Дубль скопирован на таймлайн'
    );
    onSelectShot(clone.id);
  };

  const handleDeleteSelected = () => {
    if (!selectedShot || project.shots.length <= 1) return;
    const idx = project.shots.findIndex((s) => s.id === selectedShot.id);
    const next = project.shots.filter((s) => s.id !== selectedShot.id);
    onApplyProjectMutation(
      { ...project, shots: next },
      isEn ? 'Shot removed from cut' : 'Шот удалён из монтажа'
    );
    onSelectShot(next[Math.min(idx, next.length - 1)].id);
  };

  const handleAutoSound = () => {
    const cues = autoGenerateSoundDesign(project, lang);
    onApplyProjectMutation(
      { ...project, soundCues: cues },
      isEn ? `Auto sound: ${cues.length} tracks synced` : `Звук подобран: ${cues.length} дорожек в тайминг`
    );
    setCommandFeedback(
      isEn
        ? `Synced ${cues.length} sound layers (Room Tone + Foley + Music)`
        : `Подобрано ${cues.length} звуковых слоёв (фон + Foley + музыка)`
    );
  };

  const handleAutoAssemble = () => {
    const assembled = autoAssembleByScript(project);
    onApplyProjectMutation(
      assembled,
      isEn ? 'Snapped to script order' : 'Шоты выстроены по сценарию'
    );
    setCommandFeedback(
      isEn ? 'Approved shots aligned in act & scene order.' : 'Кадры расставлены строго по порядку актов и сцен.'
    );
  };

  const handleCloneMulticam = (preset: MulticamPreset) => {
    if (!selectedShot) return;
    const idx = project.shots.findIndex((s) => s.id === selectedShot.id);
    const variant = buildMulticamVariant(selectedShot, preset, lang);
    const copy = [...project.shots];
    copy.splice(idx + 1, 0, variant);
    onApplyProjectMutation(
      { ...project, shots: copy },
      isEn ? 'Multicam angle added' : 'Добавлен ракурс мультикамеры'
    );
    onSelectShot(variant.id);
  };

  const runCommand = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const result = parseAndApplyTimelineCommand(
      project,
      trimmed,
      selectedShot?.id ?? null,
      lang
    );
    if (result.action === 'undo') onUndo();
    else if (result.action === 'redo') onRedo();
    else if (result.action === 'play' && !timelinePlaying) onTogglePlay();
    else if (result.action === 'pause' && timelinePlaying) onTogglePlay();

    if (typeof result.toggleSubtitles === 'boolean') {
      onToggleSubtitles(result.toggleSubtitles);
    }
    if (result.changed && result.nextProject) {
      onApplyProjectMutation(result.nextProject, result.summary);
    }
    if (result.selectShotId) {
      onSelectShot(result.selectShotId);
    }
    setCommandFeedback(result.summary);
    setCommandText('');
    voice.stop();
  };

  const quickCommands = isEn
    ? [
        'shorten shot 2',
        'slow mo',
        'split shot 1',
        'auto sound',
        'cinema rhythm',
        'assemble by script',
      ]
    : [
        'укороти 2 шот',
        'слоумо',
        'разрежь 1 шот',
        'озвучь монтаж',
        'выровняй ритм',
        'собери по сценарию',
      ];

  const tickMarks = useMemo(() => {
    const marks: number[] = [];
    const step = totalSec > 40 ? 5 : 2;
    for (let t = 0; t <= Math.ceil(totalSec); t += step) {
      marks.push(t);
    }
    return marks;
  }, [totalSec]);

  const approvedCount = project.shots.filter((s) => s.approved).length;
  const timedSoundCues = project.soundCues.filter(
    (c) => typeof c.startSec === 'number' && typeof c.endSec === 'number'
  );

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Play, Undo/Redo, Auto-Assemble, Auto-Sound, SRT */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="min-h-[38px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {timelinePlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>{isEn ? 'Pause' : 'Пауза'}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>{isEn ? 'Play Cut' : 'Смотреть сборку'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label={isEn ? 'Undo edit' : 'Отменить'}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#0F1524] hover:bg-[#182135] border border-white/[0.08] text-[#DFD8CA] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label={isEn ? 'Redo edit' : 'Повторить'}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#0F1524] hover:bg-[#182135] border border-white/[0.08] text-[#DFD8CA] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleAutoAssemble}
            className="min-h-[38px] px-3 rounded-xl bg-[#101624] hover:bg-[#192338] border border-white/[0.08] text-xs text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ListOrdered className="w-3.5 h-3.5 text-[#E7CFA2]" />
            <span>{isEn ? 'Script Order' : 'По сценарию'}</span>
          </button>

          <button
            type="button"
            onClick={handleAutoSound}
            className="min-h-[38px] px-3 rounded-xl bg-[#101624] hover:bg-[#192338] border border-[#D6B87C]/30 text-xs text-[#FFF3D6] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#E7CFA2]" />
            <span>{isEn ? 'Auto Sound' : 'Звук в 1 клик'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onToggleSubtitles()}
            aria-pressed={showSubtitles}
            className={`min-h-[34px] px-2.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
              showSubtitles
                ? 'bg-[#D6B87C]/18 border-[#D6B87C]/45 text-[#FFF3D6]'
                : 'bg-[#0C111C] border-white/[0.08] text-[#9B9488]'
            }`}
          >
            <Subtitles className="w-3.5 h-3.5" />
            <span>{isEn ? 'Subs' : 'Субтитры'}</span>
          </button>

          <button
            type="button"
            onClick={onExportSrt}
            className="min-h-[34px] px-2.5 rounded-lg bg-[#0C111C] hover:bg-[#161E31] border border-white/[0.08] text-[#C8B99B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>SRT</span>
          </button>

          <span className="font-mono text-[#C8B99B] tabular-nums pl-1">
            {formatRuntimeSeconds(totalSec)}
          </span>
        </div>
      </div>

      {/* Conversational Cut Bar (Plumar One #m-cut core!) */}
      <div className="rounded-2xl bg-[#0B0F18] border border-[#D6B87C]/25 p-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={voice.toggle}
            aria-label={isEn ? 'Voice edit command' : 'Голосовая команда монтажа'}
            className={`min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              voice.isListening
                ? 'bg-[#C94A4A] text-white'
                : 'bg-[#141B2B] hover:bg-[#1E273D] text-[#E7CFA2]'
            }`}
          >
            {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={commandText}
            onChange={(e) => setCommandText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                runCommand(commandText);
              }
            }}
            placeholder={
              isEn
                ? 'Edit by words: “shorten shot 2”, “swap 1 and 2”, “slow mo”, “auto sound”…'
                : 'Правка словами: «сделай 2 шот короче», «поменяй 1 и 2 местами», «слоумо», «озвучь монтаж»…'
            }
            className="flex-1 min-h-[38px] rounded-xl bg-[#070A12] border border-white/[0.08] focus:border-[#D6B87C]/55 px-3 text-xs sm:text-sm text-[#F4EFE6] placeholder:text-[#7E7A72] outline-none"
          />
          <button
            type="button"
            onClick={() => runCommand(commandText)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isEn ? 'Apply' : 'Применить'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {quickCommands.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => runCommand(cmd)}
                className="min-h-[26px] px-2.5 rounded-md bg-white/[0.04] hover:bg-[#D6B87C]/15 border border-white/[0.07] text-[11px] text-[#C8B99B] hover:text-[#FFF3D6] cursor-pointer whitespace-nowrap"
              >
                {cmd}
              </button>
            ))}
          </div>
          {commandFeedback && (
            <span className="text-[11px] text-[#E7CFA2]">{commandFeedback}</span>
          )}
        </div>
      </div>

      {/* Filter Bar: All takes vs Approved takes */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9B9488]">
        <div className="flex items-center gap-1 p-0.5 bg-[#0A0E17] rounded-lg border border-white/[0.07]">
          <button
            type="button"
            onClick={() => setOnlyApproved(false)}
            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              !onlyApproved ? 'bg-[#192236] text-[#FFF3D6]' : 'text-[#9B9488] hover:text-[#F4EFE6]'
            }`}
          >
            {isEn ? `All shots (${project.shots.length})` : `Все дубли (${project.shots.length})`}
          </button>
          <button
            type="button"
            onClick={() => setOnlyApproved(true)}
            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              onlyApproved ? 'bg-[#192236] text-[#FFF3D6]' : 'text-[#9B9488] hover:text-[#F4EFE6]'
            }`}
          >
            {isEn ? `Approved (${approvedCount})` : `Утверждённые (${approvedCount})`}
          </button>
        </div>
        <span className="tabular-nums">
          {project.soundCues.length} {isEn ? 'audio cues' : 'звуковых дорожек'} ·{' '}
          {project.shots.filter((s) => s.dialogue.trim()).length}{' '}
          {isEn ? 'subtitle lines' : 'реплик'}
        </span>
      </div>

      {/* Multi-Track Visual Timeline: Ruler + V1 Video + A1 Dialogue + A2 SFX/Music + T1 Subs */}
      <div className="rounded-2xl bg-[#070A12] border border-white/[0.09] p-3.5 overflow-x-auto">
        {timedShots.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#8F897F]">
            {isEn
              ? 'No approved shots yet — mark takes as Approved or switch to All shots.'
              : 'Пока нет утверждённых дублей — отметьте кадры кнопкой «Утвердить» или переключитесь на «Все дубли».'}
          </div>
        ) : (
          <div className="space-y-2" style={{ width: `${timelineWidth}px` }}>
            {/* Timecode Ruler */}
            <div className="relative h-5 border-b border-white/[0.08] text-[10px] font-mono text-[#7E7A72] tabular-nums">
              {tickMarks.map((t) => (
                <div
                  key={t}
                  style={{ left: `${t * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-white/[0.1] pl-1"
                >
                  {formatTimecodeShort(t).slice(0, 5)}
                </div>
              ))}
            </div>

            {/* V1: Picture Track */}
            <div className="space-y-1">
              <div className="text-[10px] text-[#C8B99B]">
                V1 · {isEn ? 'Picture & Transitions' : 'Видео и склейки'}
              </div>
              <div className="relative h-[78px]">
                {timedShots.map((item) => {
                  const active = selectedShot?.id === item.shot.id;
                  const leftPx = item.startSec * pxPerSec;
                  const widthPx = Math.max(58, item.effectiveDurationSec * pxPerSec - 4);
                  const speed = item.shot.speedRate && item.shot.speedRate !== 1 ? ` ${item.shot.speedRate}×` : '';
                  const trans = item.shot.cutTransition && item.shot.cutTransition !== 'cut'
                    ? item.shot.cutTransition
                    : '';
                  return (
                    <button
                      key={item.shot.id}
                      type="button"
                      onClick={() => onSelectShot(item.shot.id)}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      className={`absolute top-0 h-[74px] rounded-xl overflow-hidden border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                        active
                          ? 'bg-[#1A243B] border-[#D6B87C]'
                          : 'bg-[#0F1523] border-white/[0.1] hover:border-white/[0.25]'
                      }`}
                    >
                      {item.shot.startFrameUrl && (
                        <img
                          src={item.shot.startFrameUrl}
                          alt=""
                          className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
                        />
                      )}
                      <div className="relative z-10 px-2 pt-1.5 flex items-center justify-between gap-1 text-[10px] font-mono text-[#E7CFA2] tabular-nums">
                        <span>
                          {String(item.index + 1).padStart(2, '0')} · {item.effectiveDurationSec.toFixed(1)}s{speed}
                        </span>
                        {item.shot.approved && <Check className="w-3 h-3 text-[#FFF3D6] shrink-0" />}
                      </div>
                      <div className="relative z-10 px-2 pb-1.5 space-y-0.5">
                        <div className="text-[11px] font-medium text-[#F4EFE6] truncate">
                          {item.shot.title}
                        </div>
                        {trans && (
                          <div className="text-[9px] text-[#C8B99B] truncate">{trans}</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* A1: Dialogue / Subtitles Track */}
            <div className="space-y-1">
              <div className="text-[10px] text-[#8F897F]">
                A1 / T1 · {isEn ? 'Dialogue & Timed Subtitles' : 'Речь (DX) и субтитры'}
              </div>
              <div className="relative h-7 rounded-lg bg-[#0A0E17] border border-white/[0.05]">
                {timedShots.map((item) => {
                  if (!item.shot.dialogue.trim()) return null;
                  const leftPx = item.startSec * pxPerSec;
                  const widthPx = Math.max(46, item.effectiveDurationSec * pxPerSec - 4);
                  return (
                    <button
                      key={`dx-${item.shot.id}`}
                      type="button"
                      onClick={() => onSelectShot(item.shot.id)}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      className="absolute top-0.5 bottom-0.5 rounded-md bg-[#D6B87C]/20 border border-[#D6B87C]/40 px-1.5 text-[10px] text-[#FFF3D6] truncate text-left cursor-pointer"
                    >
                      {item.shot.dialogue}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* A2: Sound Design / Foley / Atmos Track */}
            <div className="space-y-1">
              <div className="text-[10px] text-[#8F897F]">
                A2 · {isEn ? 'Sound Design (Atmos / Foley / Music)' : 'Саунд-дизайн (фон / шумы / музыка)'}
              </div>
              <div className="relative h-7 rounded-lg bg-[#0A0E17] border border-white/[0.05]">
                {timedSoundCues.map((cue) => {
                  const leftPx = (cue.startSec ?? 0) * pxPerSec;
                  const dur = Math.max(1, (cue.endSec ?? totalSec) - (cue.startSec ?? 0));
                  const widthPx = Math.max(54, dur * pxPerSec - 4);
                  const styleCls =
                    cue.type === 'ambience'
                      ? 'bg-sky-500/15 border-sky-400/35 text-sky-100'
                      : cue.type === 'sfx'
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-100'
                        : 'bg-amber-500/15 border-amber-400/35 text-amber-100';
                  return (
                    <div
                      key={cue.id}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      title={cue.title}
                      className={`absolute top-0.5 bottom-0.5 rounded-md border px-1.5 text-[10px] truncate flex items-center ${styleCls}`}
                    >
                      {cue.title}
                    </div>
                  );
                })}
                {timedSoundCues.length === 0 && (
                  <div className="px-2 h-full flex items-center text-[10px] text-[#6E6A63]">
                    {isEn
                      ? 'Tap “Auto Sound” above to sync ambience, Foley & music to every shot.'
                      : 'Нажмите «Звук в 1 клик» выше, чтобы автоматически подложить фон, шумы и музыку.'}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Selected Shot Cut Inspector */}
      {selectedShot && (
        <div className="rounded-2xl bg-[#0B0F18] border border-white/[0.09] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-[#C8B99B] tabular-nums">
                {isEn ? 'Shot' : 'Шот'} {String(selectedIndex + 1).padStart(2, '0')} ·{' '}
                {selectedShot.durationSec}s
                {selectedShot.speedRate && selectedShot.speedRate !== 1
                  ? ` @ ${selectedShot.speedRate}×`
                  : ''}
              </div>
              <div className="text-sm font-semibold text-[#F4EFE6] truncate">
                {selectedShot.title}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={selectedIndex <= 0}
                onClick={() => moveShot(selectedShot.id, -1)}
                aria-label={isEn ? 'Move left' : 'Сдвинуть влево'}
                className="min-h-[32px] min-w-[32px] rounded-lg bg-[#141A29] text-[#DFD8CA] disabled:opacity-25 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={selectedIndex >= project.shots.length - 1}
                onClick={() => moveShot(selectedShot.id, 1)}
                aria-label={isEn ? 'Move right' : 'Сдвинуть вправо'}
                className="min-h-[32px] min-w-[32px] rounded-lg bg-[#141A29] text-[#DFD8CA] disabled:opacity-25 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleSplitSelected}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#141A29] hover:bg-[#1E2A45] text-[11px] text-[#E7CFA2] inline-flex items-center gap-1 cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>{isEn ? 'Split' : 'Разрезать'}</span>
              </button>
              <button
                type="button"
                onClick={handleDuplicateSelected}
                aria-label={isEn ? 'Duplicate shot' : 'Дублировать'}
                className="min-h-[32px] min-w-[32px] rounded-lg bg-[#141A29] hover:bg-[#1E2A45] text-[#DFD8CA] inline-flex items-center justify-center cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => updateShot(selectedShot.id, { approved: !selectedShot.approved })}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer border ${
                  selectedShot.approved
                    ? 'bg-[#D6B87C] border-[#D6B87C] text-[#080A0F]'
                    : 'bg-[#141A29] border-white/[0.08] text-[#E7CFA2]'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {selectedShot.approved
                    ? isEn ? 'Approved' : 'Утверждён'
                    : isEn ? 'Approve' : 'Утвердить'}
                </span>
              </button>
              <button
                type="button"
                disabled={project.shots.length <= 1}
                onClick={handleDeleteSelected}
                aria-label={isEn ? 'Delete shot' : 'Удалить'}
                className="min-h-[32px] min-w-[32px] rounded-lg bg-[#141A29] hover:bg-rose-950/60 text-[#9B9488] hover:text-rose-300 disabled:opacity-25 inline-flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {/* Trim Duration */}
            <label className="space-y-1">
              <span className="text-[11px] text-[#9B9488] flex justify-between tabular-nums">
                <span>{isEn ? 'Trim length' : 'Длина кадра'}</span>
                <span className="font-mono text-[#E7CFA2]">{selectedShot.durationSec}s</span>
              </span>
              <input
                type="range"
                min={1}
                max={15}
                step={0.5}
                value={selectedShot.durationSec}
                onChange={(e) => updateShot(selectedShot.id, { durationSec: Number(e.target.value) })}
                className="w-full accent-[#D6B87C]"
              />
            </label>

            {/* Cut Transition */}
            <label className="space-y-1">
              <span className="text-[11px] text-[#9B9488]">
                {isEn ? 'Transition' : 'Склейка / переход'}
              </span>
              <select
                value={selectedShot.cutTransition ?? 'cut'}
                onChange={(e) =>
                  updateShot(selectedShot.id, { cutTransition: e.target.value as CutTransitionType })
                }
                className="w-full min-h-[34px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2 text-xs text-[#DFD8CA] outline-none"
              >
                {(Object.keys(CUT_TRANSITION_LABELS) as CutTransitionType[]).map((k) => (
                  <option key={k} value={k}>
                    {isEn ? CUT_TRANSITION_LABELS[k].en : CUT_TRANSITION_LABELS[k].ru}
                  </option>
                ))}
              </select>
            </label>

            {/* Speed / Slow-mo */}
            <label className="space-y-1">
              <span className="text-[11px] text-[#9B9488]">
                {isEn ? 'Speed / Slow-mo' : 'Скорость'}
              </span>
              <select
                value={selectedShot.speedRate ?? 1}
                onChange={(e) => updateShot(selectedShot.id, { speedRate: Number(e.target.value) })}
                className="w-full min-h-[34px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2 text-xs text-[#E7CFA2] outline-none font-mono"
              >
                {SPEED_OPTIONS.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}× {rate < 1 ? (isEn ? '(Slow-mo)' : '(Замедление)') : rate > 1 ? (isEn ? '(Fast)' : '(Ускорение)') : ''}
                  </option>
                ))}
              </select>
            </label>

            {/* Color Grade */}
            <label className="space-y-1">
              <span className="text-[11px] text-[#9B9488]">
                {isEn ? 'Color look' : 'Цветокоррекция'}
              </span>
              <select
                value={selectedShot.colorGrade ?? 'natural'}
                onChange={(e) =>
                  updateShot(selectedShot.id, { colorGrade: e.target.value as ShotColorGrade })
                }
                className="w-full min-h-[34px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2 text-xs text-[#DFD8CA] outline-none"
              >
                {(Object.keys(COLOR_GRADE_LABELS) as ShotColorGrade[]).map((k) => (
                  <option key={k} value={k}>
                    {isEn ? COLOR_GRADE_LABELS[k].en : COLOR_GRADE_LABELS[k].ru}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
            <div className="text-[11px] text-[#8F897F] flex flex-wrap items-center gap-3 tabular-nums">
              <span>Roll: {selectedShot.cameraRollDeg ?? 0}°</span>
              <span>Dyn: {selectedShot.dynamicCamera ?? 0}%</span>
              <span>{selectedShot.lensMm ?? 35}mm</span>
            </div>
            <button
              type="button"
              onClick={() => setShowPrevis((v) => !v)}
              className="min-h-[32px] px-3 rounded-lg bg-[#141A29] hover:bg-[#1E2A45] text-[11px] text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>
                {showPrevis
                  ? isEn ? 'Hide 3D Previs' : 'Скрыть 3D-превиз'
                  : isEn ? '3D Previs & Multicam' : '3D-превиз и мультикамера'}
              </span>
            </button>
          </div>

          {showPrevis && (
            <StagePrevisPanel
              lang={lang}
              shot={selectedShot}
              heroName={selectedHero?.name}
              onUpdateShot={(patch) => updateShot(selectedShot.id, patch)}
              onCloneMulticam={handleCloneMulticam}
            />
          )}
        </div>
      )}
    </div>
  );
}
