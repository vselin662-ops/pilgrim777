import { type ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  ImagePlus,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Trash2,
  User,
  Wand2,
} from 'lucide-react';
import {
  buildFilmBibleText,
  CAMERA_MOVE_LABELS,
  createProjectSkeleton,
  formatRuntimeSeconds,
  generateShotsForScene,
  generateStructuredActs,
  getAspectClass,
  getStepsForMode,
  makeId,
  SHOT_PLAN_LABELS,
  SHOT_STATUS_LABELS,
} from '../../data/filmStudioConfig';
import type {
  CameraMove,
  FilmAspectRatio,
  FilmCharacter,
  FilmLocation,
  FilmProject,
  FilmShot,
  FilmStepId,
  ShotPlan,
  ShotStatus,
  SoundCue,
  StudioMode,
} from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { readAndCompressImage } from '../../utils/imageResize';
import { useVoiceDictation } from '../../utils/studioVoice';
import { FrameToFramePanel } from './FrameToFramePanel';
import { StepCoachPanel } from './StepCoachPanel';
import { StudioDirectorHub } from './StudioDirectorHub';
import type { StepCellActionId } from '../../data/filmStepGuides';

const STORAGE_KEY = 'pilgrim_nagrani_ai_projects_v1';

function loadSavedProjects(): FilmProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function downloadBlobFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface NaGraniAiStudioProps {
  lang: AppLanguage;
}

export function NaGraniAiStudio({ lang }: NaGraniAiStudioProps) {
  const isEn = lang === 'en';
  const [projects, setProjects] = useState<FilmProject[]>(loadSavedProjects);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [selectedShotId, setSelectedShotId] = useState<string | null>(null);
  const [directorDraft, setDirectorDraft] = useState('');
  const [timelinePlaying, setTimelinePlaying] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Storage quota fallback — images are compressed to stay compact
    }
  }, [projects]);

  const showToast = (msg: string) => {
    setToastText(msg);
    window.setTimeout(() => setToastText(null), 2400);
  };

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [activeProjectId, projects]
  );

  const steps = useMemo(
    () => (activeProject ? getStepsForMode(activeProject.mode) : []),
    [activeProject]
  );

  const updateProject = (updater: (project: FilmProject) => FilmProject) => {
    if (!activeProjectId) return;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? { ...updater(p), updatedAt: new Date().toISOString() }
          : p
      )
    );
  };

  const allScenes = useMemo(() => {
    if (!activeProject) return [];
    return activeProject.acts.flatMap((act) =>
      act.scenes.map((scene) => ({ actId: act.id, actTitle: act.title, scene }))
    );
  }, [activeProject]);

  const currentSceneEntry = useMemo(() => {
    if (!allScenes.length) return null;
    return allScenes.find((s) => s.scene.id === selectedSceneId) ?? allScenes[0];
  }, [allScenes, selectedSceneId]);

  const currentShot = useMemo(() => {
    if (!activeProject?.shots.length) return null;
    return (
      activeProject.shots.find((sh) => sh.id === selectedShotId) ??
      activeProject.shots[0]
    );
  }, [activeProject, selectedShotId]);

  const totalShotSeconds = useMemo(
    () =>
      activeProject
        ? activeProject.shots.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0)
        : 0,
    [activeProject]
  );

  // Timeline playback stepper
  useEffect(() => {
    if (!timelinePlaying || !activeProject?.shots.length) return;
    const shots = activeProject.shots;
    const idx = Math.max(
      0,
      shots.findIndex((sh) => sh.id === currentShot?.id)
    );
    const delayMs = Math.max(1200, Math.min(4500, (shots[idx]?.durationSec || 4) * 500));
    const timer = window.setTimeout(() => {
      if (idx + 1 < shots.length) {
        setSelectedShotId(shots[idx + 1].id);
      } else {
        setTimelinePlaying(false);
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [activeProject, currentShot?.id, timelinePlaying]);

  const applyDirectorText = (raw: string) => {
    const text = raw.trim();
    if (!text || !activeProject) return;

    updateProject((p) => {
      if (p.activeStep === 'idea') {
        return {
          ...p,
          logline: p.logline ? `${p.logline.trim()} ${text}` : text,
        };
      }
      if (p.activeStep === 'script' && currentSceneEntry) {
        return {
          ...p,
          acts: p.acts.map((act) => ({
            ...act,
            scenes: act.scenes.map((sc) =>
              sc.id === currentSceneEntry.scene.id
                ? { ...sc, scriptText: sc.scriptText ? `${sc.scriptText}\n${text}` : text }
                : sc
            ),
          })),
        };
      }
      if (p.activeStep === 'storyboard' || p.activeStep === 'frame2frame') {
        if (currentShot) {
          return {
            ...p,
            shots: p.shots.map((sh) =>
              sh.id === currentShot.id
                ? {
                    ...sh,
                    visualPrompt: sh.visualPrompt ? `${sh.visualPrompt.trim()} ${text}` : text,
                    transitionNote:
                      p.activeStep === 'frame2frame'
                        ? sh.transitionNote
                          ? `${sh.transitionNote.trim()} ${text}`
                          : text
                        : sh.transitionNote,
                  }
                : sh
            ),
          };
        }
      }
      if (p.activeStep === 'audio') {
        const newCue: SoundCue = {
          id: makeId('snd'),
          title: text.slice(0, 42),
          type: 'music',
          sceneId: currentSceneEntry?.scene.id ?? '',
          mood: text,
          note: '',
        };
        return { ...p, soundCues: [...p.soundCues, newCue] };
      }
      if (p.activeStep === 'cast') {
        const newChar: FilmCharacter = {
          id: makeId('chr'),
          name: text.split(/[.,—-]/)[0].trim().slice(0, 32) || (isEn ? 'New Hero' : 'Новый герой'),
          role: isEn ? 'Supporting' : 'Роль второго плана',
          age: '',
          appearance: text,
          costume: '',
          voiceProfile: '',
          notes: '',
        };
        return { ...p, characters: [...p.characters, newChar] };
      }
      if (p.activeStep === 'lookbook') {
        const newLoc: FilmLocation = {
          id: makeId('loc'),
          name: text.split(/[.,—-]/)[0].trim().slice(0, 36) || (isEn ? 'New Location' : 'Новая локация'),
          era: isEn ? 'Contemporary' : 'Современность',
          lighting: '',
          palette: '',
          description: text,
        };
        return { ...p, locations: [...p.locations, newLoc] };
      }
      return p;
    });
  };

  const inlineVoice = useVoiceDictation(lang, (chunk) => {
    setDirectorDraft((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
  });

  const handleStartProject = (mode: StudioMode, initialIdea: string) => {
    const project = createProjectSkeleton(mode, initialIdea, lang);
    setProjects((prev) => [project, ...prev]);
    setActiveProjectId(project.id);
    setSelectedSceneId(project.acts[0]?.scenes[0]?.id ?? null);
    setSelectedShotId(project.shots[0]?.id ?? null);
    setTimelinePlaying(false);
  };

  const handleOpenProject = (projectId: string) => {
    const found = projects.find((p) => p.id === projectId);
    setActiveProjectId(projectId);
    setSelectedSceneId(found?.acts[0]?.scenes[0]?.id ?? null);
    setSelectedShotId(found?.shots[0]?.id ?? null);
    setTimelinePlaying(false);
  };

  const handleDeleteProject = (projectId: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
  };

  if (!activeProject) {
    return (
      <StudioDirectorHub
        lang={lang}
        projects={projects}
        onStartProject={handleStartProject}
        onOpenProject={handleOpenProject}
        onDeleteProject={handleDeleteProject}
      />
    );
  }

  const activeStepMeta = steps.find((s) => s.id === activeProject.activeStep) ?? steps[0];
  const activeStepIndex = steps.findIndex((s) => s.id === activeStepMeta.id);

  const isStepComplete = (stepId: FilmStepId): boolean => {
    switch (stepId) {
      case 'idea':
        return Boolean(activeProject.title.trim() && activeProject.logline.trim());
      case 'script':
        return activeProject.acts.some((a) =>
          a.scenes.some((sc) => Boolean(sc.summary.trim() || sc.scriptText.trim()))
        );
      case 'cast':
        return activeProject.characters.some((c) =>
          Boolean(c.avatarDataUrl || c.appearance.trim() || c.voiceProfile.trim())
        );
      case 'lookbook':
        return activeProject.locations.some((l) => Boolean(l.imageDataUrl || l.lighting.trim()));
      case 'storyboard':
        return activeProject.shots.length > 0 && activeProject.shots.some((sh) => Boolean(sh.visualPrompt.trim()));
      case 'frame2frame':
        return activeProject.shots.some((sh) => Boolean(sh.startFrameUrl || sh.endFrameUrl));
      case 'audio':
        return activeProject.soundCues.length > 0 || activeProject.shots.some((sh) => Boolean(sh.dialogue.trim()));
      case 'timeline':
        return activeProject.shots.length >= 2;
      case 'export':
        return false;
    }
  };

  const goStep = (id: FilmStepId) => {
    setTimelinePlaying(false);
    updateProject((p) => ({ ...p, activeStep: id }));
  };

  // 1-click Build Script & Acts
  const handleAutoBuildScript = () => {
    const newActs = generateStructuredActs(activeProject, lang);
    updateProject((p) => ({ ...p, acts: newActs, activeStep: 'script' }));
    setSelectedSceneId(newActs[0]?.scenes[0]?.id ?? null);
    showToast(
      isEn
        ? `Built ${newActs.length} acts ready to customize`
        : `Готово: собрали ${newActs.length} ${newActs.length === 1 ? 'план ролика' : 'акта'} с расчётом сцен`
    );
  };

  // 1-click Auto-Break Scene into 4 Shots
  const handleAutoBreakScene = (actId: string, sceneId: string) => {
    const generated = generateShotsForScene(activeProject, actId, sceneId, lang);
    updateProject((p) => ({
      ...p,
      shots: [...p.shots, ...generated],
      activeStep: 'storyboard',
    }));
    setSelectedShotId(generated[0]?.id ?? null);
    showToast(isEn ? 'Added 4 storyboard shots' : 'Добавили 4 готовых шота из сцены');
  };

  const handleUploadCharacterAvatar = async (charId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readAndCompressImage(file, 560, 0.82);
      updateProject((p) => ({
        ...p,
        characters: p.characters.map((c) =>
          c.id === charId ? { ...c, avatarDataUrl: dataUrl } : c
        ),
      }));
    } catch {
      showToast(isEn ? 'Could not read photo' : 'Не удалось загрузить фото');
    }
  };

  const handleUploadLocationPhoto = async (locId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readAndCompressImage(file, 760, 0.82);
      updateProject((p) => ({
        ...p,
        locations: p.locations.map((l) =>
          l.id === locId ? { ...l, imageDataUrl: dataUrl } : l
        ),
      }));
    } catch {
      showToast(isEn ? 'Could not read photo' : 'Не удалось загрузить фото');
    }
  };

  const addAct = () => {
    const newActId = makeId('act');
    const newSceneId = makeId('scn');
    updateProject((p) => ({
      ...p,
      acts: [
        ...p.acts,
        {
          id: newActId,
          title: isEn ? `Act ${p.acts.length + 1}` : `Акт ${p.acts.length + 1}`,
          goal: '',
          scenes: [
            {
              id: newSceneId,
              title: isEn ? 'New Scene' : 'Новая сцена',
              locationId: p.locations[0]?.id ?? '',
              timeOfDay: isEn ? 'Day' : 'День',
              summary: '',
              scriptText: '',
            },
          ],
        },
      ],
    }));
    setSelectedSceneId(newSceneId);
  };

  const addScene = (actId: string) => {
    const newSceneId = makeId('scn');
    updateProject((p) => ({
      ...p,
      acts: p.acts.map((act) =>
        act.id === actId
          ? {
              ...act,
              scenes: [
                ...act.scenes,
                {
                  id: newSceneId,
                  title: isEn ? `Scene ${act.scenes.length + 1}` : `Сцена ${act.scenes.length + 1}`,
                  locationId: p.locations[0]?.id ?? '',
                  timeOfDay: isEn ? 'Day' : 'День',
                  summary: '',
                  scriptText: '',
                },
              ],
            }
          : act
      ),
    }));
    setSelectedSceneId(newSceneId);
  };

  const addShot = (openFrame2Frame = false) => {
    const target = currentSceneEntry;
    const newShotId = makeId('sht');
    const newShot: FilmShot = {
      id: newShotId,
      actId: target?.actId ?? activeProject.acts[0]?.id ?? '',
      sceneId: target?.scene.id ?? activeProject.acts[0]?.scenes[0]?.id ?? '',
      title: isEn
        ? `Shot ${activeProject.shots.length + 1}`
        : `Шот ${activeProject.shots.length + 1}`,
      durationSec: 5,
      plan: 'medium',
      cameraMove: 'static',
      visualPrompt: '',
      dialogue: '',
      speakerId: activeProject.characters[0]?.id ?? '',
      audioNote: '',
      transitionStyle: 'smooth',
      status: 'idea',
    };
    updateProject((p) => ({
      ...p,
      shots: [...p.shots, newShot],
      activeStep: openFrame2Frame ? 'frame2frame' : p.activeStep,
    }));
    setSelectedShotId(newShotId);
  };

  const moveShot = (shotId: string, dir: -1 | 1) => {
    updateProject((p) => {
      const idx = p.shots.findIndex((s) => s.id === shotId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= p.shots.length) return p;
      const copy = [...p.shots];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return { ...p, shots: copy };
    });
  };

  const handleStepCellAction = (actionId: StepCellActionId) => {
    switch (actionId) {
      case 'build-script':
        handleAutoBuildScript();
        break;
      case 'add-act':
        addAct();
        break;
      case 'break-scene':
        if (currentSceneEntry) {
          handleAutoBreakScene(currentSceneEntry.actId, currentSceneEntry.scene.id);
        }
        break;
      case 'add-hero':
        updateProject((p) => ({
          ...p,
          characters: [
            ...p.characters,
            {
              id: makeId('chr'),
              name: isEn ? 'New Hero' : 'Новый герой',
              role: isEn ? 'Supporting' : 'Роль второго плана',
              age: '',
              appearance: '',
              costume: '',
              voiceProfile: '',
              notes: '',
            },
          ],
        }));
        showToast(isEn ? 'Hero card added' : 'Добавлена карточка героя');
        break;
      case 'add-location':
        updateProject((p) => ({
          ...p,
          locations: [
            ...p.locations,
            {
              id: makeId('loc'),
              name: isEn ? 'New Location' : 'Новое место',
              era: isEn ? 'Contemporary' : 'Современность',
              lighting: '',
              palette: '',
              description: '',
            },
          ],
        }));
        showToast(isEn ? 'Location added' : 'Добавлено новое место');
        break;
      case 'add-shot':
        addShot(false);
        break;
      case 'open-f2f-new':
        addShot(true);
        break;
      case 'add-sound-cue':
        updateProject((p) => ({
          ...p,
          soundCues: [
            ...p.soundCues,
            {
              id: makeId('snd'),
              title: isEn ? 'New Sound Cue' : 'Новый музыкальный акцент',
              type: 'music',
              sceneId: currentSceneEntry?.scene.id ?? '',
              mood: '',
              note: '',
            },
          ],
        }));
        showToast(isEn ? 'Sound cue added' : 'Добавлена звуковая задача');
        break;
      case 'play-timeline':
        setTimelinePlaying((v) => !v);
        break;
      case 'download-plan': {
        const text = buildFilmBibleText(activeProject, lang);
        downloadBlobFile(
          `${activeProject.title.replace(/\s+/g, '_').toLowerCase() || 'film'}_plan.txt`,
          text,
          'text/plain;charset=utf-8'
        );
        break;
      }
      case 'export-json':
        downloadBlobFile(
          `${activeProject.title.replace(/\s+/g, '_').toLowerCase() || 'film'}_project.json`,
          JSON.stringify(activeProject, null, 2),
          'application/json;charset=utf-8'
        );
        break;
      case 'focus-f2f-note':
        break;
    }
  };

  const readinessItems = steps
    .filter((s) => s.id !== 'export')
    .map((s) => ({
      step: s,
      done: isStepComplete(s.id),
    }));
  const completedCount = readinessItems.filter((i) => i.done).length;

  const activeSpeaker = activeProject.characters.find((c) => c.id === currentShot?.speakerId);
  const currentShotLocation = (() => {
    if (!currentShot) return null;
    const sceneMatch = allScenes.find((s) => s.scene.id === currentShot.sceneId);
    if (!sceneMatch) return null;
    return activeProject.locations.find((l) => l.id === sceneMatch.scene.locationId) ?? null;
  })();

  const monitorPreviewUrl =
    currentShot?.startFrameUrl ??
    activeSpeaker?.avatarDataUrl ??
    currentShotLocation?.imageDataUrl;

  const modeLabel =
    activeProject.mode === 'film'
      ? isEn
        ? 'Feature Film'
        : 'Кинопродакшн'
      : activeProject.mode === 'frame2frame'
        ? isEn
          ? 'Frame → Frame'
          : 'Кадр → Кадр'
        : activeProject.mode === 'short'
          ? isEn
            ? 'Short Video'
            : 'Короткий ролик'
          : isEn
            ? 'Photo / Frame'
            : 'Фото / Кадр';

  const estimatedTotalShots =
    activeProject.mode === 'film'
      ? Math.round((activeProject.targetMinutes * 60) / 5)
      : activeProject.mode === 'short'
        ? Math.round(activeProject.targetSeconds / 4)
        : 1;

  const durationPresets =
    activeProject.mode === 'short'
      ? [
          { label: isEn ? '15 sec' : '15 сек', min: 0, sec: 15 },
          { label: isEn ? '30 sec' : '30 сек', min: 0, sec: 30 },
          { label: isEn ? '60 sec' : '60 сек', min: 0, sec: 60 },
        ]
      : [
          { label: isEn ? '20 min' : '20 мин', min: 20, sec: 20 * 60 },
          { label: isEn ? '60 min' : '60 мин', min: 60, sec: 60 * 60 },
          { label: isEn ? '90 min' : '90 мин', min: 90, sec: 90 * 60 },
          { label: isEn ? '120 min' : '120 мин', min: 120, sec: 120 * 60 },
        ];

  const handleVoiceBarSubmit = () => {
    if (!directorDraft.trim()) return;
    applyDirectorText(directorDraft);
    setDirectorDraft('');
    inlineVoice.stop();
  };

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] flex flex-col pb-24 lg:pb-0">
      {/* Minimal Project Top Strip */}
      <header className="px-4 sm:px-6 lg:px-8 py-3.5 border-b border-white/[0.08] bg-[#070A12]/80 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              inlineVoice.stop();
              setTimelinePlaying(false);
              setActiveProjectId(null);
            }}
            className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-[#C8B99B] hover:text-[#FFF3D6] hover:bg-white/[0.05] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isEn ? 'Studio' : 'В студию'}</span>
          </button>

          <span className="h-5 w-px bg-white/[0.1] shrink-0" aria-hidden="true" />

          <input
            type="text"
            value={activeProject.title}
            onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value }))}
            aria-label={isEn ? 'Project title' : 'Название проекта'}
            className="bg-transparent font-luxury text-xl sm:text-2xl font-semibold text-[#F4EFE6] outline-none min-w-0 flex-1 truncate"
          />
        </div>

        <div className="flex items-center gap-4 text-xs text-[#9B9488] shrink-0">
          {toastText ? (
            <span className="text-[#FFF3D6] font-medium whitespace-nowrap">{toastText}</span>
          ) : (
            <span className="hidden sm:inline whitespace-nowrap tabular-nums">
              {modeLabel} · {activeProject.aspectRatio}
            </span>
          )}
          <span className="text-[#C8B99B] whitespace-nowrap">
            {isEn ? 'Saved' : 'Сохранено'}
          </span>
        </div>
      </header>

      {/* Mobile horizontal step switcher */}
      <div className="lg:hidden overflow-x-auto border-b border-white/[0.07] px-4 py-2 flex gap-2">
        {steps.map((step) => {
          const active = step.id === activeStepMeta.id;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => goStep(step.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#D6B87C] text-[#080A0F]'
                  : 'bg-[#0E1320] text-[#B8B1A5]'
              }`}
            >
              {step.index}. {isEn ? step.labelEn : step.labelRu}
            </button>
          );
        })}
      </div>

      {/* 3-Pane Production Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left: Guided Production Steps */}
        <aside className="hidden lg:flex lg:col-span-2 lg:flex-col border-r border-white/[0.07] py-5 px-3 gap-1 bg-[#070A11]/60">
          <div className="px-3 pb-2 text-[11px] font-medium text-[#7E7A72]">
            {isEn ? 'Production Route' : 'Шаги фильма'}
          </div>
          {steps.map((step) => {
            const active = step.id === activeStepMeta.id;
            const done = isStepComplete(step.id);
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => goStep(step.id)}
                className={`w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#141B2B] text-[#FFF3D6]'
                    : 'text-[#9B9488] hover:text-[#F4EFE6] hover:bg-white/[0.03]'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[10px] font-mono inline-flex items-center justify-center shrink-0 ${
                    done
                      ? 'bg-[#D6B87C]/20 text-[#E7CFA2]'
                      : active
                        ? 'bg-[#D6B87C] text-[#080A0F]'
                        : 'text-[#7E7A72]'
                  }`}
                >
                  {done && !active ? <Check className="w-3 h-3" /> : step.index}
                </span>
                <span className="truncate">{isEn ? step.labelEn : step.labelRu}</span>
              </button>
            );
          })}
        </aside>

        {/* Center: Active Step Editor + Inline Director Voice Bar */}
        <section className="lg:col-span-6 xl:col-span-7 flex flex-col justify-between min-w-0">
          <div className="p-5 sm:p-7 space-y-6 flex-1 overflow-y-auto">
            {/* Step Coach Header */}
            <header className="space-y-1.5 border-b border-white/[0.07] pb-4">
              <div className="text-xs text-[#C8B99B] tabular-nums">
                {isEn
                  ? `Step ${activeStepIndex + 1} of ${steps.length}`
                  : `Шаг ${activeStepIndex + 1} из ${steps.length}`}
              </div>
              <h2 className="font-luxury text-2xl sm:text-3xl font-semibold text-[#F4EFE6]">
                {isEn ? activeStepMeta.labelEn : activeStepMeta.labelRu}
              </h2>
              <p className="text-sm text-[#A8A095] leading-relaxed">
                {isEn ? activeStepMeta.hintEn : activeStepMeta.hintRu}
              </p>
            </header>

            {/* Interactive collapsed step-by-step cells */}
            <StepCoachPanel
              stepId={activeStepMeta.id}
              lang={lang}
              onCellAction={handleStepCellAction}
            />

            {/* STEP 1: IDEA & 1-CLICK SCRIPT */}
            {activeStepMeta.id === 'idea' && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="film-logline" className="text-xs font-medium text-[#DFD8CA]">
                    {isEn ? 'What is your film about?' : 'Расскажите простыми словами, о чём фильм'}
                  </label>
                  <textarea
                    id="film-logline"
                    rows={4}
                    value={activeProject.logline}
                    onChange={(e) => updateProject((p) => ({ ...p, logline: e.target.value }))}
                    placeholder={
                      isEn
                        ? 'Example: A father searches for his lost son across a snowy valley and finds unexpected hope…'
                        : 'Например: отец ищет пропавшего сына в заснеженных горах и находит неожиданную надежду…'
                    }
                    className="w-full rounded-xl bg-[#0B0F18] border border-white/[0.1] focus:border-[#D6B87C]/55 px-4 py-3 text-sm text-[#F4EFE6] outline-none resize-y leading-relaxed"
                  />
                </div>

                {activeProject.mode !== 'photo' && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[#DFD8CA]">
                      {isEn ? 'Length' : 'Длина фильма'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {durationPresets.map((preset) => {
                        const selected =
                          activeProject.mode === 'short'
                            ? activeProject.targetSeconds === preset.sec
                            : activeProject.targetMinutes === preset.min;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              updateProject((p) => ({
                                ...p,
                                targetMinutes: preset.min,
                                targetSeconds: preset.sec,
                              }))
                            }
                            className={`min-h-[40px] px-4 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                                : 'bg-[#0E1320] text-[#C8C1B4] hover:text-[#F4EFE6]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    {activeProject.mode === 'film' && (
                      <p className="text-xs text-[#8F897F] leading-relaxed">
                        {isEn
                          ? `A ${activeProject.targetMinutes}-minute movie is built calmly out of ~${estimatedTotalShots} short 5-second shots across 3 acts — we organize everything for you.`
                          : `Честный ориентир: фильм на ${activeProject.targetMinutes} минут состоит примерно из ~${estimatedTotalShots} коротких сцен-шотов по 5 секунд, разложенных по 3 актам. Делать это по шагам легко и спокойно.`}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#DFD8CA]">
                    {isEn ? 'Screen format' : 'Форма экрана'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['2.39:1', '16:9', '9:16', '1:1'] as FilmAspectRatio[]).map((ratio) => {
                      const active = activeProject.aspectRatio === ratio;
                      const label =
                        ratio === '2.39:1'
                          ? isEn
                            ? '2.39:1 Cinema'
                            : '2.39:1 Как в кинотеатре'
                          : ratio === '16:9'
                            ? isEn
                              ? '16:9 Wide'
                              : '16:9 Горизонтальный'
                            : ratio === '9:16'
                              ? isEn
                                ? '9:16 Vertical'
                                : '9:16 Для телефона'
                              : isEn
                                ? '1:1 Square'
                                : '1:1 Квадрат';
                      return (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => updateProject((p) => ({ ...p, aspectRatio: ratio }))}
                          className={`min-h-[40px] px-4 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                              : 'bg-[#0E1320] text-[#C8C1B4] hover:text-[#F4EFE6]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeProject.mode !== 'photo' && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleAutoBuildScript}
                      className="min-h-[46px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Wand2 className="w-4 h-4" />
                      <span>
                        {isEn ? 'Build Script & Acts in 1 Click' : 'Собрать сценарий и акты в 1 клик'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: SCRIPT & ACTS */}
            {activeStepMeta.id === 'script' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleAutoBuildScript}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] text-xs font-semibold text-[#080A0F] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Rebuild 3-Act Outline' : 'Пересобрать акты'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={addAct}
                    className="min-h-[38px] px-3 rounded-lg bg-[#141A29] hover:bg-[#1E273D] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Add Act' : 'Добавить акт'}</span>
                  </button>
                </div>

                <div className="space-y-5">
                  {activeProject.acts.map((act) => (
                    <div key={act.id} className="border-t border-white/[0.08] pt-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={act.title}
                          onChange={(e) =>
                            updateProject((p) => ({
                              ...p,
                              acts: p.acts.map((a) =>
                                a.id === act.id ? { ...a, title: e.target.value } : a
                              ),
                            }))
                          }
                          className="bg-transparent text-base font-semibold text-[#F4EFE6] outline-none flex-1 min-w-0"
                        />
                        <button
                          type="button"
                          onClick={() => addScene(act.id)}
                          className="text-xs text-[#E7CFA2] hover:text-[#FFF3D6] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Add Scene' : 'Сцена'}</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        value={act.goal}
                        onChange={(e) =>
                          updateProject((p) => ({
                            ...p,
                            acts: p.acts.map((a) =>
                              a.id === act.id ? { ...a, goal: e.target.value } : a
                            ),
                          }))
                        }
                        placeholder={isEn ? 'What must happen in this act…' : 'Главная задача этого акта…'}
                        className="w-full bg-transparent text-xs text-[#9B9488] outline-none"
                      />

                      <div className="space-y-2.5">
                        {act.scenes.map((scene) => {
                          const isSelected = currentSceneEntry?.scene.id === scene.id;
                          return (
                            <div
                              key={scene.id}
                              onClick={() => setSelectedSceneId(scene.id)}
                              className={`rounded-xl p-4 space-y-3 border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#0E1422] border-[#D6B87C]/40'
                                  : 'bg-[#0A0E17] border-white/[0.07] hover:border-white/[0.14]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2.5">
                                <input
                                  type="text"
                                  value={scene.title}
                                  onChange={(e) =>
                                    updateProject((p) => ({
                                      ...p,
                                      acts: p.acts.map((a) =>
                                        a.id === act.id
                                          ? {
                                              ...a,
                                              scenes: a.scenes.map((sc) =>
                                                sc.id === scene.id
                                                  ? { ...sc, title: e.target.value }
                                                  : sc
                                              ),
                                            }
                                          : a
                                      ),
                                    }))
                                  }
                                  className="bg-transparent text-sm font-medium text-[#F4EFE6] outline-none flex-1 min-w-[160px]"
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAutoBreakScene(act.id, scene.id);
                                  }}
                                  className="text-[11px] font-medium text-[#E7CFA2] hover:text-[#FFF3D6] px-2.5 py-1 rounded-lg bg-[#161E31] cursor-pointer whitespace-nowrap"
                                >
                                  {isEn ? '→ Break into 4 shots' : '→ Разбить на 4 шота'}
                                </button>
                              </div>

                              <textarea
                                rows={isSelected ? 3 : 2}
                                value={scene.scriptText || scene.summary}
                                onChange={(e) =>
                                  updateProject((p) => ({
                                    ...p,
                                    acts: p.acts.map((a) =>
                                      a.id === act.id
                                        ? {
                                            ...a,
                                            scenes: a.scenes.map((sc) =>
                                              sc.id === scene.id
                                                ? { ...sc, scriptText: e.target.value, summary: e.target.value }
                                                : sc
                                            ),
                                          }
                                        : a
                                    ),
                                  }))
                                }
                                placeholder={
                                  isEn
                                    ? 'What happens here and what do characters say…'
                                    : 'Что происходит в сцене и что говорят герои…'
                                }
                                className="w-full rounded-lg bg-[#070A12] border border-white/[0.06] px-3 py-2 text-sm text-[#DFD8CA] outline-none resize-y leading-relaxed"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 3: CHARACTERS & REAL AVATAR UPLOAD */}
            {activeStepMeta.id === 'cast' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#9B9488]">
                    {activeProject.characters.length} {isEn ? 'heroes' : 'героев'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next: FilmCharacter = {
                        id: makeId('chr'),
                        name: isEn ? 'New Character' : 'Новый герой',
                        role: isEn ? 'Supporting' : 'Роль второго плана',
                        age: '',
                        appearance: '',
                        costume: '',
                        voiceProfile: '',
                        notes: '',
                      };
                      updateProject((p) => ({ ...p, characters: [...p.characters, next] }));
                    }}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] text-xs font-semibold text-[#080A0F] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Add Hero' : 'Добавить героя'}</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {activeProject.characters.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-2xl bg-[#0B0F18] border border-white/[0.08] p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-start"
                    >
                      {/* Clean Avatar Upload Tile */}
                      <label className="group relative w-20 h-20 rounded-2xl bg-[#070A12] border border-dashed border-white/[0.16] hover:border-[#D6B87C]/60 overflow-hidden flex flex-col items-center justify-center shrink-0 cursor-pointer transition-colors">
                        {ch.avatarDataUrl ? (
                          <img
                            src={ch.avatarDataUrl}
                            alt={ch.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <>
                            <User className="w-6 h-6 text-[#C8B99B]" />
                            <span className="text-[10px] text-[#9B9488] mt-1">
                              {isEn ? 'Photo' : 'Фото'}
                            </span>
                          </>
                        )}
                        <span className="pointer-events-none absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Camera className="w-5 h-5 text-[#FFF3D6]" />
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleUploadCharacterAvatar(ch.id, e)}
                          className="sr-only"
                        />
                      </label>

                      <div className="flex-1 min-w-0 w-full space-y-3">
                        <div className="flex items-center gap-3">
                          <input
                            type="text"
                            value={ch.name}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                characters: p.characters.map((item) =>
                                  item.id === ch.id ? { ...item, name: e.target.value } : item
                                ),
                              }))
                            }
                            className="bg-transparent text-base font-semibold text-[#F4EFE6] outline-none flex-1 min-w-0"
                          />
                          <label className="min-h-[32px] px-2.5 rounded-lg bg-[#141A29] hover:bg-[#1E273D] border border-white/[0.08] text-[11px] font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                            <Camera className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {ch.avatarDataUrl
                                ? isEn
                                  ? 'Change'
                                  : 'Сменить фото'
                                : isEn
                                  ? 'Upload'
                                  : 'Загрузить фото'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => void handleUploadCharacterAvatar(ch.id, e)}
                              className="sr-only"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              updateProject((p) => ({
                                ...p,
                                characters: p.characters.filter((item) => item.id !== ch.id),
                              }))
                            }
                            aria-label={isEn ? 'Delete hero' : 'Удалить героя'}
                            className="p-1.5 text-[#7E7A72] hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={ch.appearance}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                characters: p.characters.map((item) =>
                                  item.id === ch.id ? { ...item, appearance: e.target.value } : item
                                ),
                              }))
                            }
                            placeholder={isEn ? 'Age, face, mood…' : 'Возраст, внешность, характер…'}
                            className="min-h-[38px] rounded-lg bg-[#070A12] border border-white/[0.06] px-3 text-xs text-[#DFD8CA] outline-none"
                          />
                          <input
                            type="text"
                            value={ch.voiceProfile}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                characters: p.characters.map((item) =>
                                  item.id === ch.id
                                    ? { ...item, voiceProfile: e.target.value }
                                    : item
                                ),
                              }))
                            }
                            placeholder={isEn ? 'Voice sound…' : 'Какой голос у героя…'}
                            className="min-h-[38px] rounded-lg bg-[#070A12] border border-white/[0.06] px-3 text-xs text-[#DFD8CA] outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 4: LOCATIONS & REAL REFERENCE PHOTO */}
            {activeStepMeta.id === 'lookbook' && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="film-style" className="text-xs font-medium text-[#DFD8CA]">
                    {isEn ? 'Overall mood & visual style' : 'Общее настроение и стиль картинки'}
                  </label>
                  <textarea
                    id="film-style"
                    rows={2}
                    value={activeProject.visualStyle}
                    onChange={(e) => updateProject((p) => ({ ...p, visualStyle: e.target.value }))}
                    className="w-full rounded-xl bg-[#0B0F18] border border-white/[0.1] px-4 py-3 text-sm text-[#F4EFE6] outline-none resize-y"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
                  <span className="text-xs font-medium text-[#DFD8CA]">
                    {isEn ? 'Locations & Reference Photos' : 'Места действия (можно загрузить свои фото)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const loc: FilmLocation = {
                        id: makeId('loc'),
                        name: isEn ? 'New Location' : 'Новое место',
                        era: isEn ? 'Contemporary' : 'Современность',
                        lighting: '',
                        palette: '',
                        description: '',
                      };
                      updateProject((p) => ({ ...p, locations: [...p.locations, loc] }));
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-[#141A29] hover:bg-[#1E273D] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Add Location' : 'Добавить место'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeProject.locations.map((loc) => (
                    <div
                      key={loc.id}
                      className="rounded-2xl bg-[#0B0F18] border border-white/[0.08] overflow-hidden space-y-3 pb-4"
                    >
                      <label className="group relative block w-full aspect-video bg-[#070A12] border-b border-white/[0.07] cursor-pointer overflow-hidden">
                        {loc.imageDataUrl ? (
                          <img
                            src={loc.imageDataUrl}
                            alt={loc.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-4">
                            <ImagePlus className="w-6 h-6 text-[#C8B99B]" />
                            <span className="text-xs text-[#A8A095]">
                              {isEn ? 'Upload location photo' : 'Загрузить фото локации'}
                            </span>
                          </div>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleUploadLocationPhoto(loc.id, e)}
                          className="sr-only"
                        />
                      </label>

                      <div className="px-4 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={loc.name}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                locations: p.locations.map((l) =>
                                  l.id === loc.id ? { ...l, name: e.target.value } : l
                                ),
                              }))
                            }
                            className="bg-transparent text-sm font-semibold text-[#F4EFE6] outline-none flex-1 min-w-0"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateProject((p) => ({
                                ...p,
                                locations: p.locations.filter((l) => l.id !== loc.id),
                              }))
                            }
                            aria-label={isEn ? 'Delete location' : 'Удалить'}
                            className="p-1 text-[#7E7A72] hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={loc.lighting}
                          onChange={(e) =>
                            updateProject((p) => ({
                              ...p,
                              locations: p.locations.map((l) =>
                                l.id === loc.id ? { ...l, lighting: e.target.value } : l
                              ),
                            }))
                          }
                          placeholder={isEn ? 'Light & time of day…' : 'Свет и время суток…'}
                          className="w-full min-h-[36px] rounded-lg bg-[#070A12] border border-white/[0.06] px-3 text-xs text-[#DFD8CA] outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 5: STORYBOARD */}
            {activeStepMeta.id === 'storyboard' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (currentSceneEntry) {
                          handleAutoBreakScene(currentSceneEntry.actId, currentSceneEntry.scene.id);
                        }
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-[#161E31] hover:bg-[#1E2A45] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Auto-add 4 shots' : 'Добавить 4 шота из сцены'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addShot(false)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] text-xs font-semibold text-[#080A0F] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isEn ? 'New Shot' : 'Новый шот'}</span>
                    </button>
                  </div>
                  <span className="text-xs text-[#9B9488] tabular-nums">
                    {activeProject.shots.length} {isEn ? 'shots' : 'шотов'} ·{' '}
                    {formatRuntimeSeconds(totalShotSeconds)}
                  </span>
                </div>

                <div className="space-y-3">
                  {activeProject.shots.map((shot, idx) => {
                    const active = currentShot?.id === shot.id;
                    return (
                      <div
                        key={shot.id}
                        onClick={() => setSelectedShotId(shot.id)}
                        className={`rounded-xl p-4 space-y-3 border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0E1422] border-[#D6B87C]/45'
                            : 'bg-[#0A0E17] border-white/[0.07] hover:border-white/[0.15]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          {shot.startFrameUrl && (
                            <img
                              src={shot.startFrameUrl}
                              alt=""
                              className="w-12 h-8 rounded object-cover shrink-0 border border-white/[0.12]"
                            />
                          )}
                          <span className="text-xs font-mono text-[#C8B99B] tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <input
                            type="text"
                            value={shot.title}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                shots: p.shots.map((s) =>
                                  s.id === shot.id ? { ...s, title: e.target.value } : s
                                ),
                              }))
                            }
                            className="bg-transparent text-sm font-semibold text-[#F4EFE6] outline-none flex-1 min-w-[120px]"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedShotId(shot.id);
                              goStep('frame2frame');
                            }}
                            className="text-[11px] font-medium text-[#E7CFA2] hover:text-[#FFF3D6] px-2.5 py-1 rounded-lg bg-[#161E31] cursor-pointer whitespace-nowrap"
                          >
                            {isEn ? 'Frames → Video' : 'Кадр → Кадр'}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateProject((p) => ({
                                ...p,
                                shots: p.shots.filter((s) => s.id !== shot.id),
                              }));
                            }}
                            aria-label={isEn ? 'Delete shot' : 'Удалить шот'}
                            className="p-1 text-[#7E7A72] hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={shot.plan}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                shots: p.shots.map((s) =>
                                  s.id === shot.id ? { ...s, plan: e.target.value as ShotPlan } : s
                                ),
                              }))
                            }
                            className="min-h-[36px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2.5 text-xs text-[#DFD8CA] outline-none"
                          >
                            {(Object.keys(SHOT_PLAN_LABELS) as ShotPlan[]).map((k) => (
                              <option key={k} value={k}>
                                {isEn ? SHOT_PLAN_LABELS[k].en : SHOT_PLAN_LABELS[k].ru}
                              </option>
                            ))}
                          </select>

                          <select
                            value={shot.cameraMove}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                shots: p.shots.map((s) =>
                                  s.id === shot.id
                                    ? { ...s, cameraMove: e.target.value as CameraMove }
                                    : s
                                ),
                              }))
                            }
                            className="min-h-[36px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2.5 text-xs text-[#DFD8CA] outline-none"
                          >
                            {(Object.keys(CAMERA_MOVE_LABELS) as CameraMove[]).map((k) => (
                              <option key={k} value={k}>
                                {isEn ? CAMERA_MOVE_LABELS[k].en : CAMERA_MOVE_LABELS[k].ru}
                              </option>
                            ))}
                          </select>

                          <select
                            value={shot.status}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                shots: p.shots.map((s) =>
                                  s.id === shot.id ? { ...s, status: e.target.value as ShotStatus } : s
                                ),
                              }))
                            }
                            className="min-h-[36px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2.5 text-xs text-[#E7CFA2] outline-none"
                          >
                            {(Object.keys(SHOT_STATUS_LABELS) as ShotStatus[]).map((k) => (
                              <option key={k} value={k}>
                                {isEn ? SHOT_STATUS_LABELS[k].en : SHOT_STATUS_LABELS[k].ru}
                              </option>
                            ))}
                          </select>
                        </div>

                        <textarea
                          rows={2}
                          value={shot.visualPrompt}
                          onChange={(e) =>
                            updateProject((p) => ({
                              ...p,
                              shots: p.shots.map((s) =>
                                s.id === shot.id ? { ...s, visualPrompt: e.target.value } : s
                              ),
                            }))
                          }
                          placeholder={
                            isEn ? 'What do we see in this shot…' : 'Что происходит в этом кадре…'
                          }
                          className="w-full rounded-lg bg-[#070A12] border border-white/[0.06] px-3 py-2 text-xs text-[#DFD8CA] outline-none resize-y leading-relaxed"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 6: FRAME -> FRAME (PHOTO TO VIDEO) */}
            {activeStepMeta.id === 'frame2frame' && (
              <div className="space-y-5">
                {activeProject.shots.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {activeProject.shots.map((sh, idx) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => setSelectedShotId(sh.id)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                          currentShot?.id === sh.id
                            ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                            : 'bg-[#0F1524] text-[#B8B1A5]'
                        }`}
                      >
                        {idx + 1}. {sh.title}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => addShot(true)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#141B2B] text-xs text-[#E7CFA2] whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isEn ? 'New' : 'Ещё'}</span>
                    </button>
                  </div>
                )}

                <FrameToFramePanel
                  lang={lang}
                  shot={currentShot}
                  aspectRatio={activeProject.aspectRatio}
                  characters={activeProject.characters}
                  locations={activeProject.locations}
                  onUpdateShot={(patch) => {
                    if (!currentShot) return;
                    updateProject((p) => ({
                      ...p,
                      shots: p.shots.map((s) =>
                        s.id === currentShot.id ? { ...s, ...patch } : s
                      ),
                    }));
                  }}
                  onAddNewTransitionShot={() => addShot(true)}
                />
              </div>
            )}

            {/* STEP 7: AUDIO & VOICES */}
            {activeStepMeta.id === 'audio' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <div className="text-xs font-medium text-[#DFD8CA]">
                    {isEn ? 'Dialogue Lines' : 'Реплики героев'}
                  </div>
                  {activeProject.shots.filter((sh) => sh.dialogue.trim()).length === 0 ? (
                    <p className="text-sm text-[#8F897F]">
                      {isEn
                        ? 'Add dialogue lines to shots to hear and assign voices later.'
                        : 'Добавьте реплики к шотам, чтобы позже распределить их по голосам героев.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.07]">
                      {activeProject.shots
                        .filter((sh) => sh.dialogue.trim())
                        .map((sh) => {
                          const sp = activeProject.characters.find((c) => c.id === sh.speakerId);
                          return (
                            <div key={sh.id} className="py-3 space-y-1">
                              <div className="text-xs text-[#C8B99B]">
                                {sp?.name ?? (isEn ? 'Narrator' : 'Голос за кадром')} · {sh.title}
                              </div>
                              <p className="text-sm text-[#F4EFE6]">«{sh.dialogue}»</p>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-4 border-t border-white/[0.07]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#DFD8CA]">
                      {isEn ? 'Music & Sound Cues' : 'Музыка и звуки'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateProject((p) => ({
                          ...p,
                          soundCues: [
                            ...p.soundCues,
                            {
                              id: makeId('snd'),
                              title: isEn ? 'New Sound' : 'Новый музыкальный акцент',
                              type: 'music',
                              sceneId: currentSceneEntry?.scene.id ?? '',
                              mood: '',
                              note: '',
                            },
                          ],
                        }))
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-[#141A29] text-xs text-[#E7CFA2] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Add' : 'Добавить'}</span>
                    </button>
                  </div>

                  {activeProject.soundCues.map((cue) => (
                    <div
                      key={cue.id}
                      className="rounded-xl bg-[#0B0F18] border border-white/[0.08] p-3.5 flex flex-col sm:flex-row gap-3 items-start sm:items-center"
                    >
                      <input
                        type="text"
                        value={cue.title}
                        onChange={(e) =>
                          updateProject((p) => ({
                            ...p,
                            soundCues: p.soundCues.map((c) =>
                              c.id === cue.id ? { ...c, title: e.target.value } : c
                            ),
                          }))
                        }
                        className="bg-transparent text-sm font-medium text-[#F4EFE6] outline-none flex-1 min-w-0"
                      />
                      <select
                        value={cue.type}
                        onChange={(e) =>
                          updateProject((p) => ({
                            ...p,
                            soundCues: p.soundCues.map((c) =>
                              c.id === cue.id
                                ? { ...c, type: e.target.value as SoundCue['type'] }
                                : c
                            ),
                          }))
                        }
                        className="min-h-[34px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2.5 text-xs text-[#C8C1B4] outline-none"
                      >
                        <option value="music">{isEn ? 'Music' : 'Музыка'}</option>
                        <option value="ambience">{isEn ? 'Ambience' : 'Фон'}</option>
                        <option value="sfx">{isEn ? 'SFX' : 'Шумы'}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          updateProject((p) => ({
                            ...p,
                            soundCues: p.soundCues.filter((c) => c.id !== cue.id),
                          }))
                        }
                        aria-label={isEn ? 'Remove' : 'Удалить'}
                        className="p-1 text-[#7E7A72] hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 8: TIMELINE */}
            {activeStepMeta.id === 'timeline' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setTimelinePlaying((v) => !v)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {timelinePlaying ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>{isEn ? 'Pause' : 'Пауза'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>{isEn ? 'Play Cut' : 'Посмотреть сборку'}</span>
                      </>
                    )}
                  </button>

                  <span className="text-xs font-mono text-[#C8B99B] tabular-nums">
                    {formatRuntimeSeconds(totalShotSeconds)}
                  </span>
                </div>

                <div className="rounded-xl bg-[#070A12] border border-white/[0.08] p-4 overflow-x-auto">
                  <div className="flex items-stretch gap-2.5 min-w-max">
                    {activeProject.shots.map((shot, idx) => {
                      const active = currentShot?.id === shot.id;
                      const widthPx = Math.max(120, Math.min(240, shot.durationSec * 24));
                      return (
                        <div
                          key={shot.id}
                          style={{ width: `${widthPx}px` }}
                          className={`rounded-xl overflow-hidden border flex flex-col justify-between transition-colors ${
                            active
                              ? 'bg-[#182135] border-[#D6B87C]'
                              : 'bg-[#0F1523] border-white/[0.08]'
                          }`}
                        >
                          {shot.startFrameUrl && (
                            <img
                              src={shot.startFrameUrl}
                              alt=""
                              className="w-full h-14 object-cover border-b border-white/[0.06]"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setTimelinePlaying(false);
                              setSelectedShotId(shot.id);
                            }}
                            className="p-2.5 text-left space-y-0.5 cursor-pointer"
                          >
                            <div className="text-[11px] font-mono text-[#C8B99B] tabular-nums">
                              {String(idx + 1).padStart(2, '0')} · {shot.durationSec}s
                            </div>
                            <div className="text-xs font-medium text-[#F4EFE6] truncate">
                              {shot.title}
                            </div>
                          </button>

                          <div className="px-2 pb-2 flex items-center justify-between border-t border-white/[0.05] pt-1.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveShot(shot.id, -1)}
                              aria-label={isEn ? 'Move left' : 'Влево'}
                              className="p-1 text-[#9B9488] hover:text-[#F4EFE6] disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeProject.shots.length - 1}
                              onClick={() => moveShot(shot.id, 1)}
                              aria-label={isEn ? 'Move right' : 'Вправо'}
                              className="p-1 text-[#9B9488] hover:text-[#F4EFE6] disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 9: EXPORT */}
            {activeStepMeta.id === 'export' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <div className="text-xs text-[#C8B99B] tabular-nums">
                    {isEn
                      ? `Completed: ${completedCount} / ${readinessItems.length}`
                      : `Готово шагов: ${completedCount} из ${readinessItems.length}`}
                  </div>
                  <div className="divide-y divide-white/[0.07]">
                    {readinessItems.map(({ step, done }) => (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => goStep(step.id)}
                        className="w-full py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
                      >
                        <span className="text-sm text-[#F4EFE6]">
                          {step.index}. {isEn ? step.labelEn : step.labelRu}
                        </span>
                        <span className={`text-xs ${done ? 'text-[#E7CFA2]' : 'text-[#7E7A72]'}`}>
                          {done ? (isEn ? 'Ready' : 'Готово') : isEn ? 'Open' : 'Открыть'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-white/[0.08] flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const text = buildFilmBibleText(activeProject, lang);
                      downloadBlobFile(
                        `${activeProject.title.replace(/\s+/g, '_').toLowerCase() || 'film'}_plan.txt`,
                        text,
                        'text/plain;charset=utf-8'
                      );
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isEn ? 'Download Film Plan (.txt)' : 'Скачать план фильма (.txt)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadBlobFile(
                        `${activeProject.title.replace(/\s+/g, '_').toLowerCase() || 'film'}_project.json`,
                        JSON.stringify(activeProject, null, 2),
                        'application/json;charset=utf-8'
                      );
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-[#111726] hover:bg-[#192238] border border-white/[0.1] text-sm text-[#F4EFE6] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Film className="w-4 h-4 text-[#E7CFA2]" />
                    <span>{isEn ? 'Export Project File' : 'Экспорт для видео-движка'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Calm Pinned Voice Director Bar */}
          {activeStepMeta.id !== 'export' && (
            <div className="p-4 sm:px-7 border-t border-white/[0.07] bg-[#070A11]/90 backdrop-blur-md space-y-2">
              {inlineVoice.isListening && inlineVoice.interimText && (
                <div className="text-xs text-[#E7CFA2] italic">{inlineVoice.interimText}…</div>
              )}
              {inlineVoice.error && (
                <div className="text-xs text-[#F0B49A]">{inlineVoice.error}</div>
              )}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={inlineVoice.toggle}
                  aria-label={isEn ? 'Voice input' : 'Голосовой ввод'}
                  aria-pressed={inlineVoice.isListening}
                  className={`min-h-[42px] min-w-[42px] rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    inlineVoice.isListening
                      ? 'bg-[#C94A4A] text-white'
                      : 'bg-[#141B2B] hover:bg-[#1E273D] text-[#E7CFA2]'
                  }`}
                >
                  {inlineVoice.isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="text"
                  value={directorDraft}
                  onChange={(e) => setDirectorDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleVoiceBarSubmit();
                    }
                  }}
                  placeholder={
                    isEn
                      ? `Speak or add to “${activeStepMeta.labelEn}”…`
                      : `Надиктуйте голосом в «${activeStepMeta.labelRu}»…`
                  }
                  className="flex-1 min-h-[42px] rounded-xl bg-[#0D121E] border border-white/[0.08] focus:border-[#D6B87C]/50 px-3.5 text-sm text-[#F4EFE6] placeholder:text-[#7E7A72] outline-none"
                />
                <button
                  type="button"
                  onClick={handleVoiceBarSubmit}
                  className="min-h-[42px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {isEn ? 'Add' : 'Добавить'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right: Live Cinema Frame Monitor (shows real uploaded photos!) */}
        <aside className="lg:col-span-4 xl:col-span-3 border-t lg:border-t-0 lg:border-l border-white/[0.07] p-5 sm:p-6 bg-[#070A11]/55 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[#9B9488]">
              <span>{isEn ? 'Frame Preview' : 'Окно кадра'}</span>
              <span className="font-mono tabular-nums">{activeProject.aspectRatio}</span>
            </div>

            <div
              className={`relative w-full ${getAspectClass(
                activeProject.aspectRatio
              )} rounded-xl bg-gradient-to-b from-[#131926] via-[#0B0F18] to-[#06080E] border border-white/[0.12] overflow-hidden p-4 flex flex-col justify-between`}
            >
              {monitorPreviewUrl && (
                <>
                  <img
                    src={monitorPreviewUrl}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/40" />
                </>
              )}

              {!monitorPreviewUrl && (
                <div className="absolute inset-0 pointer-events-none opacity-15">
                  <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white" />
                  <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white" />
                  <div className="absolute top-1/3 left-0 right-0 h-px bg-white" />
                  <div className="absolute top-2/3 left-0 right-0 h-px bg-white" />
                </div>
              )}

              <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] text-[#FFF3D6]">
                <span className="truncate">
                  {currentShot
                    ? isEn
                      ? SHOT_PLAN_LABELS[currentShot.plan].en
                      : SHOT_PLAN_LABELS[currentShot.plan].ru
                    : activeProject.genre}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {currentShot ? `${currentShot.durationSec}s` : activeProject.aspectRatio}
                </span>
              </div>

              <div className="relative z-10 text-center px-2 space-y-1.5">
                {!monitorPreviewUrl && (
                  <p className="text-xs text-[#F4EFE6]/90 leading-relaxed line-clamp-3">
                    {currentShot?.visualPrompt ||
                      activeProject.logline ||
                      (isEn
                        ? 'Upload a photo or describe a frame.'
                        : 'Загрузите фото или опишите сцену.')}
                  </p>
                )}
                {currentShot?.dialogue && (
                  <p className="text-xs text-[#FFF3D6] italic line-clamp-2 drop-shadow">
                    «{currentShot.dialogue}»
                  </p>
                )}
              </div>

              <div className="relative z-10 flex items-center justify-between gap-2 text-[10px] text-[#E8DFCE]/90">
                <span className="truncate">
                  {currentShot
                    ? isEn
                      ? CAMERA_MOVE_LABELS[currentShot.cameraMove].en
                      : CAMERA_MOVE_LABELS[currentShot.cameraMove].ru
                    : activeProject.tone}
                </span>
                <span className="truncate">{currentShotLocation?.name ?? ''}</span>
              </div>
            </div>

            <dl className="space-y-2.5 text-xs pt-2 border-t border-white/[0.06]">
              <div className="flex justify-between gap-3">
                <dt className="text-[#8F897F]">{isEn ? 'Hero' : 'Герой'}</dt>
                <dd className="text-[#DFD8CA] text-right truncate">
                  {activeSpeaker?.name ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#8F897F]">{isEn ? 'Shots' : 'Шоты'}</dt>
                <dd className="text-[#DFD8CA] font-mono tabular-nums">
                  {activeProject.shots.length}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#8F897F]">{isEn ? 'Cut length' : 'Длина сборки'}</dt>
                <dd className="text-[#E7CFA2] font-mono tabular-nums">
                  {formatRuntimeSeconds(totalShotSeconds)}
                </dd>
              </div>
            </dl>
          </div>

          {activeStepIndex < steps.length - 1 && (
            <button
              type="button"
              onClick={() => goStep(steps[activeStepIndex + 1].id)}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>
                {isEn
                  ? `Next: ${steps[activeStepIndex + 1].labelEn}`
                  : `Дальше: ${steps[activeStepIndex + 1].labelRu}`}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
