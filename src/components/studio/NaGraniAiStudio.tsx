import { type ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Copy,
  Cpu,
  Download,
  Film,
  ImagePlus,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  Video,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  buildFilmBibleText,
  CAMERA_MOVE_LABELS,
  createNextEpisodeProject,
  createProjectSkeleton,
  formatRuntimeSeconds,
  generateShotsForScene,
  generateStructuredActs,
  getAspectClass,
  getColorGradeFilter,
  getStepsForMode,
  makeId,
  RESOLUTION_OPTIONS,
  SHOT_MODE_LABELS,
  SHOT_PLAN_LABELS,
  SHOT_STATUS_LABELS,
  VOICE_ACTOR_OPTIONS,
} from '../../data/filmStudioConfig';
import type {
  CameraMove,
  FilmAspectRatio,
  FilmCharacter,
  FilmLocation,
  FilmProject,
  FilmShot,
  FilmStepId,
  ResolutionTarget,
  ShotPlan,
  ShotProductionMode,
  ShotStatus,
  SoundCue,
  StudioMode,
  VoiceActorId,
} from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import {
  GpuNeedsConfigError,
  requestGpuKeyframeRender,
  requestGpuVideoRender,
  requestShotPolish,
  requestVoiceSynthesis,
} from '../../services/filmCrewService';
import {
  autoFixProjectQcDefects,
  buildOmniReferencePrompt,
  buildOpenTimelineIOJson,
  buildSubtitlesSrt,
  runProjectQcInspector,
} from '../../utils/cinemaExport';
import {
  buildMulticamVariant,
  getEffectiveShotDuration,
} from '../../utils/timelineCommands';
import { readAndCompressImage } from '../../utils/imageResize';
import { useVoiceDictation } from '../../utils/studioVoice';
import { AiAggregatorHub } from './AiAggregatorHub';
import { CutTimelineStudio } from './CutTimelineStudio';
import { FrameToFramePanel } from './FrameToFramePanel';
import { FilmCrewDirector } from './FilmCrewDirector';
import { ReadyPackageImporter } from './ReadyPackageImporter';
import { StagePrevisPanel } from './StagePrevisPanel';
import { StepCoachPanel } from './StepCoachPanel';
import { StudioDirectorHub } from './StudioDirectorHub';
import { VirtualGpuModal } from './VirtualGpuModal';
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
  const [crewOpen, setCrewOpen] = useState(false);
  const [crewSeedPrompt, setCrewSeedPrompt] = useState('');
  const [readyImportOpen, setReadyImportOpen] = useState(false);
  const [showClassicHub, setShowClassicHub] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const [shotAudioUrls, setShotAudioUrls] = useState<Record<string, string>>({});
  const [shotAudioBusyId, setShotAudioBusyId] = useState<string | null>(null);
  const [shotPolishBusyId, setShotPolishBusyId] = useState<string | null>(null);
  const [shotVideoUrls, setShotVideoUrls] = useState<Record<string, string>>({});
  const [gpuModalOpen, setGpuModalOpen] = useState(false);
  const [shotGpuFrameBusyId, setShotGpuFrameBusyId] = useState<string | null>(null);
  const [shotGpuVideoBusyId, setShotGpuVideoBusyId] = useState<string | null>(null);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [storyboardPrevisOpen, setStoryboardPrevisOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<FilmProject[]>([]);
  const [redoStack, setRedoStack] = useState<FilmProject[]>([]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Storage quota fallback — images are compressed to stay compact
    }
  }, [projects]);

  const showToast = (msg: string) => {
    setToastText(msg);
    window.setTimeout(() => setToastText(null), 2600);
  };

  const copyForEngine = async (text: string, label: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      showToast(isEn ? 'Copy unavailable' : 'Не удалось скопировать');
    }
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
        ? activeProject.shots.reduce((sum, s) => sum + getEffectiveShotDuration(s), 0)
        : 0,
    [activeProject]
  );

  const handleApplyTimelineMutation = (nextProject: FilmProject, toastMessage?: string) => {
    if (!activeProject) return;
    setUndoStack((prev) => [...prev.slice(-24), activeProject]);
    setRedoStack([]);
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? { ...nextProject, updatedAt: new Date().toISOString() }
          : p
      )
    );
    if (toastMessage) showToast(toastMessage);
  };

  const handleUndoTimeline = () => {
    if (!activeProject || undoStack.length === 0) return;
    const prevSnap = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r.slice(-24), activeProject]);
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? prevSnap : p)));
    showToast(isEn ? 'Undid last edit' : 'Отменено последнее изменение');
  };

  const handleRedoTimeline = () => {
    if (!activeProject || redoStack.length === 0) return;
    const nextSnap = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s.slice(-24), activeProject]);
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? nextSnap : p)));
    showToast(isEn ? 'Redid edit' : 'Действие возвращено');
  };

  const handleExportSrt = () => {
    if (!activeProject) return;
    const srt = buildSubtitlesSrt(activeProject);
    if (!srt.trim()) {
      showToast(isEn ? 'Add dialogue lines to export SRT' : 'Добавьте реплики к шотам для экспорта субтитров');
      return;
    }
    downloadBlobFile(
      `${activeProject.title.replace(/\s+/g, '_').toLowerCase() || 'film'}.srt`,
      srt,
      'application/x-subrip;charset=utf-8'
    );
    showToast(isEn ? 'Subtitles (.srt) exported' : 'Субтитры (.srt) скачаны');
  };

  const handleCreateNextEpisode = () => {
    if (!activeProject) return;
    const nextEp = createNextEpisodeProject(activeProject, lang);
    setProjects((prev) => [nextEp, ...prev]);
    setActiveProjectId(nextEp.id);
    setSelectedSceneId(nextEp.acts[0]?.scenes[0]?.id ?? null);
    setSelectedShotId(nextEp.shots[0]?.id ?? null);
    setUndoStack([]);
    setRedoStack([]);
    setTimelinePlaying(false);
    showToast(
      isEn
        ? `Episode ${nextEp.seriesBible?.episodeNumber ?? 2} created with cast & recap`
        : `Создана серия ${nextEp.seriesBible?.episodeNumber ?? 2} с героями, миром и кратким пересказом`
    );
  };

  const qcFindings = useMemo(
    () => (activeProject ? runProjectQcInspector(activeProject, lang) : []),
    [activeProject, lang]
  );

  const handleSynthesizeLine = async (shot: FilmShot) => {
    if (!activeProject || !shot.dialogue.trim() || shotAudioBusyId) return;
    const speaker = activeProject.characters.find((c) => c.id === shot.speakerId);
    setShotAudioBusyId(shot.id);
    try {
      const res = await requestVoiceSynthesis({
        text: shot.dialogue,
        speakerName: speaker?.name,
        voiceActor: speaker?.voiceActor ?? 'Charon',
        voiceProfile: speaker?.voiceProfile,
        lang,
      });
      setShotAudioUrls((prev) => ({ ...prev, [shot.id]: res.audioDataUrl }));
      updateProject((p) => ({
        ...p,
        shots: p.shots.map((s) => (s.id === shot.id ? { ...s, status: 'audio' } : s)),
      }));
      showToast(isEn ? 'Studio DX voice synthesized' : 'Реплика озвучена студийным голосом');
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Voice synthesis error'
            : 'Ошибка озвучки на сервере'
      );
    } finally {
      setShotAudioBusyId(null);
    }
  };

  const handlePolishShot = async (shot: FilmShot) => {
    if (!activeProject || shotPolishBusyId) return;
    setShotPolishBusyId(shot.id);
    try {
      const res = await requestShotPolish({ project: activeProject, shot, lang });
      updateProject((p) => ({
        ...p,
        shots: p.shots.map((s) =>
          s.id === shot.id
            ? {
                ...s,
                visualPrompt: res.visualPrompt,
                omniTimecode: res.omniTimecode,
                recommendedModel: res.recommendedModel,
                shotMode: res.shotMode,
                audioNote: res.audioNote,
              }
            : s
        ),
      }));
      showToast(isEn ? 'Shot upgraded with locks & timecode' : 'Шот усилен: якоря, модель и Omni-таймкод');
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not polish shot'
            : 'Не удалось усилить шот'
      );
    } finally {
      setShotPolishBusyId(null);
    }
  };

  const handleUploadShotVideo = (shotId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setShotVideoUrls((prev) => {
      if (prev[shotId]) URL.revokeObjectURL(prev[shotId]);
      return { ...prev, [shotId]: url };
    });
    updateProject((p) => ({
      ...p,
      shots: p.shots.map((s) => (s.id === shotId ? { ...s, status: 'video' } : s)),
    }));
    showToast(isEn ? 'Video clip attached to shot' : 'Видеофайл привязан к шоту');
  };

  const handleRenderShotKeyframeGpu = async (shot: FilmShot) => {
    if (!activeProject || shotGpuFrameBusyId) return;
    const speaker = activeProject.characters.find((c) => c.id === shot.speakerId);
    const scene = allScenes.find((s) => s.scene.id === shot.sceneId)?.scene;
    const location = activeProject.locations.find((l) => l.id === scene?.locationId);
    const promptParts = [
      activeProject.visualStyle,
      speaker ? `${speaker.name}: ${[speaker.appearance, speaker.costume].filter(Boolean).join(', ')}` : '',
      location ? `Location ${location.name}: ${location.lighting}` : '',
      shot.visualPrompt || shot.title,
    ].filter(Boolean);

    setShotGpuFrameBusyId(shot.id);
    try {
      const res = await requestGpuKeyframeRender({
        prompt: promptParts.join('. '),
        aspectRatio: activeProject.aspectRatio,
        resolution: activeProject.resolution ?? '1080p',
        referenceImageBase64: speaker?.avatarDataUrl ?? location?.imageDataUrl,
        lang,
      });
      updateProject((p) => ({
        ...p,
        shots: p.shots.map((s) =>
          s.id === shot.id
            ? { ...s, startFrameUrl: res.imageDataUrl, status: s.status === 'idea' ? 'keyframe' : s.status }
            : s
        ),
      }));
      setSelectedShotId(shot.id);
      showToast(
        isEn
          ? `Frame rendered on ${res.gpuName || 'GPU'}`
          : `Кадр готов на ${res.gpuName || 'виртуальном GPU'}`
      );
    } catch (err: unknown) {
      if (err instanceof GpuNeedsConfigError) {
        setGpuModalOpen(true);
        showToast(isEn ? 'Connect your virtual GPU first' : 'Сначала подключите виртуальную видеокарту');
      } else {
        showToast(err instanceof Error ? err.message : isEn ? 'GPU frame error' : 'Ошибка рендера кадра');
      }
    } finally {
      setShotGpuFrameBusyId(null);
    }
  };

  const handleRenderShotVideoGpu = async (shot: FilmShot) => {
    if (!activeProject || shotGpuVideoBusyId) return;
    const speaker = activeProject.characters.find((c) => c.id === shot.speakerId);
    const promptParts = [
      speaker ? `${speaker.name}: ${[speaker.appearance, speaker.costume].filter(Boolean).join(', ')}` : '',
      shot.visualPrompt || shot.transitionNote || shot.title,
    ].filter(Boolean);

    setShotGpuVideoBusyId(shot.id);
    try {
      const res = await requestGpuVideoRender({
        prompt: promptParts.join('. '),
        omniTimecode: shot.omniTimecode,
        shotMode: shot.shotMode ?? 'omni',
        aspectRatio: activeProject.aspectRatio,
        resolution: activeProject.resolution ?? '1080p',
        durationSec: shot.durationSec || 5,
        startFrameBase64: shot.startFrameUrl ?? speaker?.avatarDataUrl,
        endFrameBase64: shot.endFrameUrl,
        lang,
      });
      setShotVideoUrls((prev) => {
        if (prev[shot.id]) URL.revokeObjectURL(prev[shot.id]);
        return { ...prev, [shot.id]: res.videoBlobUrl };
      });
      updateProject((p) => ({
        ...p,
        shots: p.shots.map((s) => (s.id === shot.id ? { ...s, status: 'video' } : s)),
      }));
      setSelectedShotId(shot.id);
      showToast(
        isEn
          ? `MP4 rendered on ${res.gpuName || 'GPU'}`
          : `Видео MP4 готово на ${res.gpuName || 'виртуальном GPU'}`
      );
    } catch (err: unknown) {
      if (err instanceof GpuNeedsConfigError) {
        setGpuModalOpen(true);
        showToast(isEn ? 'Connect your virtual GPU first' : 'Сначала подключите виртуальную видеокарту');
      } else {
        showToast(err instanceof Error ? err.message : isEn ? 'GPU video error' : 'Ошибка видеорендера');
      }
    } finally {
      setShotGpuVideoBusyId(null);
    }
  };

  // Timeline playback stepper
  useEffect(() => {
    if (!timelinePlaying || !activeProject?.shots.length) return;
    const shots = activeProject.shots;
    const idx = Math.max(
      0,
      shots.findIndex((sh) => sh.id === currentShot?.id)
    );
    const current = shots[idx];
    const effDur = current ? getEffectiveShotDuration(current) : 4;
    const delayMs = Math.max(900, Math.min(6000, effDur * 550));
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

  const handleStartProject = (
    mode: StudioMode,
    initialIdea: string,
    extras?: {
      aspectRatio?: FilmAspectRatio;
      durationSec?: number;
      cameraMove?: CameraMove;
      startFrameUrl?: string;
      endFrameUrl?: string;
      modelName?: string;
    }
  ) => {
    const baseProject = createProjectSkeleton(mode, initialIdea, lang);
    const project: FilmProject = extras
      ? {
          ...baseProject,
          aspectRatio: extras.aspectRatio ?? baseProject.aspectRatio,
          shots: baseProject.shots.map((sh, idx) =>
            idx === 0
              ? {
                  ...sh,
                  durationSec: extras.durationSec ?? sh.durationSec,
                  cameraMove: extras.cameraMove ?? sh.cameraMove,
                  startFrameUrl: extras.startFrameUrl ?? sh.startFrameUrl,
                  endFrameUrl: extras.endFrameUrl ?? sh.endFrameUrl,
                  recommendedModel: extras.modelName ?? sh.recommendedModel,
                  visualPrompt: initialIdea || sh.visualPrompt,
                }
              : sh
          ),
        }
      : baseProject;
    setProjects((prev) => [project, ...prev]);
    setActiveProjectId(project.id);
    setShowClassicHub(false);
    setSelectedSceneId(project.acts[0]?.scenes[0]?.id ?? null);
    setSelectedShotId(project.shots[0]?.id ?? null);
    setTimelinePlaying(false);
  };

  const handleOpenProject = (projectId: string) => {
    const found = projects.find((p) => p.id === projectId);
    setActiveProjectId(projectId);
    setSelectedSceneId(found?.acts[0]?.scenes[0]?.id ?? null);
    setSelectedShotId(found?.shots[0]?.id ?? null);
    setUndoStack([]);
    setRedoStack([]);
    setTimelinePlaying(false);
  };

  const handleDeleteProject = (projectId: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
  };

  const handleApproveCrewProject = (nextProject: FilmProject) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === nextProject.id);
      return exists
        ? prev.map((p) => (p.id === nextProject.id ? nextProject : p))
        : [nextProject, ...prev];
    });
    setActiveProjectId(nextProject.id);
    setSelectedSceneId(nextProject.acts[0]?.scenes[0]?.id ?? null);
    setSelectedShotId(nextProject.shots[0]?.id ?? null);
    setCrewOpen(false);
    setCrewSeedPrompt('');
    setReadyImportOpen(false);
    setTimelinePlaying(false);
    showToast(isEn ? 'Project loaded & ready' : 'Проект собран и готов к работе');
  };

  if (readyImportOpen) {
    return (
      <ReadyPackageImporter
        lang={lang}
        onBack={() => setReadyImportOpen(false)}
        onImportProject={handleApproveCrewProject}
      />
    );
  }

  if (crewOpen) {
    return (
      <FilmCrewDirector
        lang={lang}
        initialPrompt={activeProject ? undefined : crewSeedPrompt}
        existingProject={activeProject}
        onBack={() => {
          setCrewOpen(false);
          setCrewSeedPrompt('');
        }}
        onApproveProject={handleApproveCrewProject}
      />
    );
  }

  if (!activeProject) {
    if (showClassicHub) {
      return (
        <StudioDirectorHub
          lang={lang}
          projects={projects}
          onStartProject={handleStartProject}
          onOpenCrew={(seed) => {
            setCrewSeedPrompt(seed);
            setCrewOpen(true);
          }}
          onOpenReadyImport={() => setReadyImportOpen(true)}
          onOpenProject={(pid) => {
            setShowClassicHub(false);
            handleOpenProject(pid);
          }}
          onDeleteProject={handleDeleteProject}
          initialShowProjects
          onBackToAggregator={() => setShowClassicHub(false)}
        />
      );
    }

    return (
      <AiAggregatorHub
        lang={lang}
        projects={projects}
        onStartProject={handleStartProject}
        onOpenCrew={(seed) => {
          setCrewSeedPrompt(seed);
          setCrewOpen(true);
        }}
        onOpenReadyImport={() => setReadyImportOpen(true)}
        onOpenProjectsList={() => setShowClassicHub(true)}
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
      <header className="px-3.5 sm:px-6 lg:px-8 h-14 border-b border-white/[0.07] bg-[#070A12]/90 backdrop-blur-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              inlineVoice.stop();
              setTimelinePlaying(false);
              setActiveProjectId(null);
            }}
            aria-label={isEn ? 'Back to studio' : 'Назад'}
            className="min-h-[38px] px-2 sm:px-3 rounded-lg text-xs font-medium text-[#C8B99B] hover:text-[#FFF3D6] hover:bg-white/[0.05] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{isEn ? 'Studio' : 'В студию'}</span>
          </button>

          <input
            type="text"
            value={activeProject.title}
            onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value }))}
            aria-label={isEn ? 'Project title' : 'Название проекта'}
            className="bg-transparent font-luxury text-lg sm:text-2xl font-medium text-[#F4EFE6] outline-none min-w-0 flex-1 truncate"
          />
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 text-xs text-[#9B9488] shrink-0">
          {toastText ? (
            <span className="hidden sm:inline text-[#FFF3D6] font-medium whitespace-nowrap">
              {toastText}
            </span>
          ) : (
            <span className="hidden md:inline whitespace-nowrap tabular-nums">
              {modeLabel} · {activeProject.aspectRatio} · {activeProject.resolution ?? '4K'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setGpuModalOpen(true)}
            aria-label={isEn ? 'My GPU' : 'Свой GPU'}
            className="min-h-[36px] px-2.5 sm:px-3 rounded-lg hover:bg-white/[0.06] border border-white/[0.09] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Cpu className="w-3.5 h-3.5 text-[#D6B87C] shrink-0" />
            <span className="hidden sm:inline">{isEn ? 'My GPU' : 'Свой GPU'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              inlineVoice.stop();
              setTimelinePlaying(false);
              setCrewSeedPrompt('');
              setCrewOpen(true);
            }}
            className="min-h-[36px] px-2.5 sm:px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-[#E7CFA2] cursor-pointer whitespace-nowrap transition-colors"
          >
            <span className="sm:hidden">{isEn ? 'Crew' : 'Команда'}</span>
            <span className="hidden sm:inline">{isEn ? 'Film Crew' : 'Кинокоманда'}</span>
          </button>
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
                    {isEn ? 'Screen format (Seedance 2.6 / Cinema)' : 'Форма экрана'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['2.39:1', '21:9', '16:9', '4:3', '9:16', '1:1'] as FilmAspectRatio[]).map((ratio) => {
                      const active = activeProject.aspectRatio === ratio;
                      const label =
                        ratio === '2.39:1'
                          ? isEn
                            ? '2.39:1 Cinema'
                            : '2.39:1 Кинотеатр'
                          : ratio === '21:9'
                            ? '21:9 UltraWide'
                            : ratio === '16:9'
                              ? isEn
                                ? '16:9 Wide'
                                : '16:9 Стандарт'
                              : ratio === '4:3'
                                ? isEn
                                  ? '4:3 Classic'
                                  : '4:3 Классика'
                                : ratio === '9:16'
                                  ? isEn
                                    ? '9:16 Vertical'
                                    : '9:16 Вертикаль'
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

                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#DFD8CA]">
                    {isEn ? 'Master Render Quality' : 'Качество вывода'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {RESOLUTION_OPTIONS.map((resOpt: ResolutionTarget) => {
                      const active = (activeProject.resolution ?? '4K') === resOpt;
                      return (
                        <button
                          key={resOpt}
                          type="button"
                          onClick={() => updateProject((p) => ({ ...p, resolution: resOpt }))}
                          className={`min-h-[38px] px-4 rounded-xl text-xs font-mono transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                              : 'bg-[#0E1320] text-[#C8C1B4] hover:text-[#F4EFE6]'
                          }`}
                        >
                          {resOpt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeProject.mode !== 'photo' && (
                  <div className="pt-2 flex flex-wrap gap-3">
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
                    <button
                      type="button"
                      onClick={handleCreateNextEpisode}
                      className="min-h-[46px] px-4 rounded-xl bg-[#111726] hover:bg-[#1A243A] border border-white/[0.1] text-sm font-medium text-[#E7CFA2] inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        {isEn
                          ? `Next Episode (carry cast)`
                          : `Новая серия (перенести героев)`}
                      </span>
                    </button>
                  </div>
                )}

                {/* Series Bible & Recap Continuity (Plumar One multi-episode memory) */}
                {(activeProject.seriesBible || activeProject.mode === 'film') && (
                  <div className="rounded-2xl bg-[#090D16] border border-white/[0.08] p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#E7CFA2]">
                        {isEn ? 'Series Bible & Recap' : 'Библия серии и континуитет'}
                      </span>
                      <span className="text-[#9B9488] tabular-nums">
                        {activeProject.seriesBible?.seasonLabel || (isEn ? 'Season 1' : 'Сезон 1')} ·{' '}
                        {isEn
                          ? `Episode ${activeProject.seriesBible?.episodeNumber ?? 1}`
                          : `Серия ${activeProject.seriesBible?.episodeNumber ?? 1}`}
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={activeProject.seriesBible?.recap ?? ''}
                      onChange={(e) =>
                        updateProject((p) => ({
                          ...p,
                          seriesBible: {
                            episodeNumber: p.seriesBible?.episodeNumber ?? 1,
                            seasonLabel: p.seriesBible?.seasonLabel ?? (isEn ? 'Season 1' : 'Сезон 1'),
                            recap: e.target.value,
                            pinnedNotes: p.seriesBible?.pinnedNotes ?? [],
                          },
                        }))
                      }
                      placeholder={
                        isEn
                          ? 'Previously on… key continuity facts carried automatically into the next episode.'
                          : 'Что было раньше и что нельзя забыть — автоматически переносится в следующую серию.'
                      }
                      className="w-full rounded-xl bg-[#070A12] border border-white/[0.07] px-3 py-2 text-xs text-[#DFD8CA] outline-none resize-y"
                    />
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

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                            placeholder={isEn ? 'Age, face, wardrobe…' : 'Возраст, внешность, костюм…'}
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
                            placeholder={isEn ? 'Voice acting style…' : 'Подача голоса…'}
                            className="min-h-[38px] rounded-lg bg-[#070A12] border border-white/[0.06] px-3 text-xs text-[#DFD8CA] outline-none"
                          />
                          <select
                            value={ch.voiceActor ?? 'Charon'}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                characters: p.characters.map((item) =>
                                  item.id === ch.id
                                    ? { ...item, voiceActor: e.target.value as VoiceActorId }
                                    : item
                                ),
                              }))
                            }
                            aria-label={isEn ? 'Studio Voice Timbre' : 'Тембр озвучки'}
                            className="min-h-[38px] rounded-lg bg-[#070A12] border border-white/[0.06] px-2.5 text-xs text-[#E7CFA2] outline-none"
                          >
                            {VOICE_ACTOR_OPTIONS.map((v) => (
                              <option key={v.id} value={v.id}>
                                {isEn ? v.en : v.ru}
                              </option>
                            ))}
                          </select>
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

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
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
                            value={shot.shotMode ?? 'omni'}
                            onChange={(e) =>
                              updateProject((p) => ({
                                ...p,
                                shots: p.shots.map((s) =>
                                  s.id === shot.id
                                    ? { ...s, shotMode: e.target.value as ShotProductionMode }
                                    : s
                                ),
                              }))
                            }
                            className="min-h-[36px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2.5 text-xs text-[#DFD8CA] outline-none"
                          >
                            {(Object.keys(SHOT_MODE_LABELS) as ShotProductionMode[]).map((k) => (
                              <option key={k} value={k}>
                                {isEn ? SHOT_MODE_LABELS[k].en : SHOT_MODE_LABELS[k].ru}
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

                        <input
                          type="text"
                          value={shot.omniTimecode ?? ''}
                          onChange={(e) =>
                            updateProject((p) => ({
                              ...p,
                              shots: p.shots.map((s) =>
                                s.id === shot.id ? { ...s, omniTimecode: e.target.value } : s
                              ),
                            }))
                          }
                          placeholder={
                            isEn
                              ? 'Seedance 2.6 Omni timecode beats (e.g. 00:00–00:02 @Hero enters; 00:02–00:05 dolly-in)…'
                              : 'Таймкод Seedance 2.6 (например: 00:00–00:02 @Герой вход; 00:02–00:05 наезд камеры)…'
                          }
                          className="w-full min-h-[34px] rounded-lg bg-[#070A12] border border-white/[0.05] px-3 text-[11px] font-mono text-[#C8B99B] placeholder:text-[#6E6A63] outline-none"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9B9488] pt-0.5">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {shot.recommendedModel && (
                              <span className="font-mono text-[#E7CFA2]">{shot.recommendedModel}</span>
                            )}
                            {shot.audioNote && <span className="truncate">{shot.audioNote}</span>}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="min-h-[28px] px-2 rounded-md bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-[#DFD8CA] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Video className="w-3 h-3 text-[#E7CFA2]" />
                              <span>
                                {shotVideoUrls[shot.id]
                                  ? isEn
                                    ? 'Clip ready'
                                    : 'Видео есть'
                                  : isEn
                                    ? 'Attach MP4'
                                    : 'Загрузить видео'}
                              </span>
                              <input
                                type="file"
                                accept="video/mp4,video/webm,video/*"
                                onChange={(e) => handleUploadShotVideo(shot.id, e)}
                                className="sr-only"
                              />
                            </label>

                            <button
                              type="button"
                              disabled={shotGpuFrameBusyId === shot.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRenderShotKeyframeGpu(shot);
                              }}
                              className="min-h-[28px] px-2 rounded-md bg-white/[0.04] hover:bg-[#D6B87C]/15 text-[11px] text-[#E7CFA2] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                            >
                              <ImagePlus className="w-3 h-3" />
                              <span>
                                {shotGpuFrameBusyId === shot.id
                                  ? isEn
                                    ? 'Frame…'
                                    : 'Кадр…'
                                  : isEn
                                    ? 'Frame GPU'
                                    : 'Кадр GPU'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={shotGpuVideoBusyId === shot.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRenderShotVideoGpu(shot);
                              }}
                              className="min-h-[28px] px-2 rounded-md bg-[#161E31] hover:bg-[#1E2A45] border border-[#D6B87C]/25 text-[11px] text-[#FFF3D6] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                            >
                              <Cpu className="w-3 h-3 text-[#E7CFA2]" />
                              <span>
                                {shotGpuVideoBusyId === shot.id
                                  ? isEn
                                    ? 'Rendering…'
                                    : 'Рендер…'
                                  : isEn
                                    ? 'Video GPU'
                                    : 'Видео GPU'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={shotPolishBusyId === shot.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handlePolishShot(shot);
                              }}
                              className="min-h-[28px] px-2 rounded-md bg-white/[0.04] hover:bg-[#D6B87C]/15 text-[11px] text-[#E7CFA2] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                            >
                              <Wand2 className="w-3 h-3" />
                              <span>
                                {shotPolishBusyId === shot.id
                                  ? isEn
                                    ? 'Polishing…'
                                    : 'Усиляю…'
                                  : isEn
                                    ? 'Director Polish'
                                    : 'Усилить шот'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void copyForEngine(
                                  buildOmniReferencePrompt(activeProject, shot, lang),
                                  isEn
                                    ? 'Seedance 2.6 Omni-Reference pack copied'
                                    : 'Omni-таймкод (Seedance 2.6) скопирован'
                                );
                              }}
                              className="min-h-[28px] px-2 rounded-md bg-[#141A29] hover:bg-[#1E273D] text-[11px] text-[#E7CFA2] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{isEn ? 'Omni Pack' : 'Omni-код'}</span>
                            </button>

                            {shot.visualPrompt.trim() && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const sp = activeProject.characters.find((c) => c.id === shot.speakerId);
                                  const lockLine = sp
                                    ? `${sp.name}${sp.age ? `, ${sp.age}` : ''}: ${[sp.appearance, sp.costume]
                                        .filter(Boolean)
                                        .join(', ')}`
                                    : '';
                                  const bundle = [
                                    shot.recommendedModel ? `[${shot.recommendedModel} · ${shot.durationSec}s]` : '',
                                    lockLine,
                                    shot.visualPrompt.trim(),
                                    shot.dialogue ? `DX (ElevenLabs): «${shot.dialogue}»` : '',
                                  ]
                                    .filter(Boolean)
                                    .join('\n');
                                  void copyForEngine(
                                    bundle,
                                    shot.recommendedModel
                                      ? isEn
                                        ? `Copied for ${shot.recommendedModel}`
                                        : `Скопировано для ${shot.recommendedModel}`
                                      : isEn
                                        ? 'Prompt copied'
                                        : 'Промпт скопирован'
                                  );
                                }}
                                className="text-[11px] text-[#C8B99B] hover:text-[#FFF3D6] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{isEn ? 'Prompt' : 'Промпт'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Expandable 3D Previs & Multicam Blocking Stage for the selected shot */}
                {currentShot && (
                  <div className="pt-2 space-y-3">
                    <button
                      type="button"
                      onClick={() => setStoryboardPrevisOpen((v) => !v)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#101624] hover:bg-[#192338] border border-white/[0.09] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>
                        {storyboardPrevisOpen
                          ? isEn ? 'Hide 3D Previs & Camera Plan' : 'Скрыть 3D-превиз и план камеры'
                          : isEn
                            ? `3D Previs & Multicam · ${currentShot.title}`
                            : `3D-превиз и мультикамера · ${currentShot.title}`}
                      </span>
                    </button>

                    {storyboardPrevisOpen && (
                      <StagePrevisPanel
                        lang={lang}
                        shot={currentShot}
                        heroName={activeSpeaker?.name}
                        onUpdateShot={(patch) =>
                          updateProject((p) => ({
                            ...p,
                            shots: p.shots.map((s) =>
                              s.id === currentShot.id ? { ...s, ...patch } : s
                            ),
                          }))
                        }
                        onCloneMulticam={(preset) => {
                          const variant = buildMulticamVariant(currentShot, preset, lang);
                          updateProject((p) => {
                            const idx = p.shots.findIndex((s) => s.id === currentShot.id);
                            const copy = [...p.shots];
                            copy.splice(idx + 1, 0, variant);
                            return { ...p, shots: copy };
                          });
                          setSelectedShotId(variant.id);
                          showToast(isEn ? 'Multicam angle added' : 'Добавлен ракурс мультикамеры');
                        }}
                      />
                    )}
                  </div>
                )}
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
                  onRenderVideoGpu={
                    currentShot ? () => void handleRenderShotVideoGpu(currentShot) : undefined
                  }
                  gpuBusy={Boolean(currentShot && shotGpuVideoBusyId === currentShot.id)}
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
                        .map((sh, idx) => {
                          const sp = activeProject.characters.find((c) => c.id === sh.speakerId);
                          const audioUrl = shotAudioUrls[sh.id];
                          const isSynth = shotAudioBusyId === sh.id;
                          return (
                            <div key={sh.id} className="py-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-1 min-w-0 flex-1">
                                  <div className="text-xs text-[#C8B99B]">
                                    {sp?.name ?? (isEn ? 'Narrator' : 'Голос за кадром')} · {sh.title}
                                  </div>
                                  <p className="text-sm text-[#F4EFE6]">«{sh.dialogue}»</p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={Boolean(shotAudioBusyId)}
                                    onClick={() => void handleSynthesizeLine(sh)}
                                    className="min-h-[34px] px-3 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-45 text-[#080A0F] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Volume2 className="w-3.5 h-3.5" />
                                    <span>
                                      {isSynth
                                        ? isEn
                                          ? 'Voicing…'
                                          : 'Озвучиваю…'
                                        : audioUrl
                                          ? isEn
                                            ? 'Re-voice DX'
                                            : 'Переозвучить'
                                          : isEn
                                            ? 'Voice DX (WAV)'
                                            : 'Озвучить DX'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyForEngine(
                                        `${sp?.voiceProfile ? `[${sp.voiceProfile}] ` : ''}${sh.dialogue}`,
                                        isEn ? 'Copied for ElevenLabs DX' : 'Реплика скопирована для ElevenLabs'
                                      )
                                    }
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[#141A29] hover:bg-[#1E273D] text-[11px] text-[#E7CFA2] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>{isEn ? 'Copy DX' : 'DX'}</span>
                                  </button>
                                </div>
                              </div>
                              {audioUrl && (
                                <div className="flex flex-wrap items-center gap-3 pt-1">
                                  <audio controls src={audioUrl} className="h-8 flex-1 min-w-[200px]" />
                                  <a
                                    href={audioUrl}
                                    download={`dx_${String(idx + 1).padStart(2, '0')}.wav`}
                                    className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#E7CFA2] inline-flex items-center gap-1"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>WAV</span>
                                  </a>
                                </div>
                              )}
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
                      <div className="flex-1 min-w-0 w-full space-y-1">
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
                          className="bg-transparent text-sm font-medium text-[#F4EFE6] outline-none w-full"
                        />
                        {(cue.tool || cue.mood) && (
                          <div className="text-[11px] text-[#9B9488] truncate">
                            {cue.tool && (
                              <span className="font-mono text-[#E7CFA2] mr-2">{cue.tool}</span>
                            )}
                            {cue.mood}
                          </div>
                        )}
                      </div>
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

            {/* STEP 8: TIMELINE (Plumar One #m-cut studio) */}
            {activeStepMeta.id === 'timeline' && (
              <CutTimelineStudio
                lang={lang}
                project={activeProject}
                selectedShotId={currentShot?.id ?? null}
                timelinePlaying={timelinePlaying}
                showSubtitles={showSubtitles}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onUndo={handleUndoTimeline}
                onRedo={handleRedoTimeline}
                onTogglePlay={() => setTimelinePlaying((v) => !v)}
                onToggleSubtitles={(value) =>
                  setShowSubtitles((prev) => (typeof value === 'boolean' ? value : !prev))
                }
                onSelectShot={(shotId) => {
                  setTimelinePlaying(false);
                  setSelectedShotId(shotId);
                }}
                onApplyProjectMutation={handleApplyTimelineMutation}
                onExportSrt={handleExportSrt}
              />
            )}

            {/* STEP 9: EXPORT */}
            {activeStepMeta.id === 'export' && (
              <div className="space-y-6">
                {/* Automated Pre-Flight QC Inspector */}
                <div className="rounded-2xl bg-[#0B0F18] border border-white/[0.1] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#E7CFA2]">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {qcFindings.length === 0
                          ? isEn
                            ? 'Pre-Flight QC Passed · Zero technical flaws detected'
                            : 'Авто-ОТК пройден · технических дефектов не найдено'
                          : isEn
                            ? `Pre-Flight QC Inspector: ${qcFindings.length} note(s) before final render`
                            : `Инспектор ОТК перед рендером: найдено замечаний — ${qcFindings.length}`}
                      </span>
                    </div>
                    {qcFindings.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          updateProject((p) => autoFixProjectQcDefects(p, lang));
                          showToast(
                            isEn
                              ? 'Applied QC fixes (muted Muse Video 2, Omni timecodes & audio stems)'
                              : 'ОТК автоматически проставил Mute, Omni-таймкоды и звуковые слои'
                          );
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold cursor-pointer"
                      >
                        {isEn ? 'Auto-Fix Technical Notes' : 'Исправить автоматически'}
                      </button>
                    )}
                  </div>

                  {qcFindings.length > 0 && (
                    <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                      {qcFindings.slice(0, 6).map((f) => (
                        <div key={f.id} className="py-2 text-xs flex flex-wrap justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-[#E7CFA2] mr-2">{f.area}</span>
                            <span className="text-[#DFD8CA]">{f.message}</span>
                          </div>
                          <span className="text-[#8F897F] shrink-0">{f.fixHint}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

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
                    <span>{isEn ? 'Production Bible (.txt)' : 'Библия фильма (.txt)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const otio = buildOpenTimelineIOJson(activeProject);
                      downloadBlobFile(
                        `${activeProject.title.replace(/\s+/g, '_').toLowerCase() || 'film'}.otio`,
                        otio,
                        'application/json;charset=utf-8'
                      );
                      showToast(
                        isEn
                          ? 'OpenTimelineIO (.otio) exported for Resolve / Premiere'
                          : 'Экспортирован OpenTimelineIO (.otio) для DaVinci / Premiere'
                      );
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-[#161E31] hover:bg-[#1E2A45] border border-[#D6B87C]/35 text-sm font-medium text-[#FFF3D6] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Film className="w-4 h-4 text-[#E7CFA2]" />
                    <span>{isEn ? 'OpenTimelineIO (.otio)' : 'Монтаж DaVinci / Premiere (.otio)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportSrt}
                    className="min-h-[44px] px-5 rounded-xl bg-[#111726] hover:bg-[#192238] border border-white/[0.1] text-sm text-[#F4EFE6] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#E7CFA2]" />
                    <span>{isEn ? 'Subtitles (.srt)' : 'Субтитры (.srt)'}</span>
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
                    <Download className="w-4 h-4 text-[#E7CFA2]" />
                    <span>{isEn ? 'Studio Package (.json)' : 'Пакет проекта (.json)'}</span>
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

        {/* Right: Live Cinema Screening Monitor */}
        <aside className="lg:col-span-4 xl:col-span-3 border-t lg:border-t-0 lg:border-l border-white/[0.07] p-5 sm:p-6 bg-[#070A11]/55 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs text-[#9B9488]">
              <span>{isEn ? 'Screening Monitor' : 'Окно просмотра'}</span>
              <div className="flex items-center gap-2.5">
                {activeProject.shots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTimelinePlaying((v) => !v)}
                    className="text-[11px] font-medium text-[#E7CFA2] hover:text-[#FFF3D6] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {timelinePlaying ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>{isEn ? 'Pause' : 'Пауза'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>{isEn ? 'Play Reel' : 'Смотреть'}</span>
                      </>
                    )}
                  </button>
                )}
                <span className="font-mono tabular-nums">
                  {activeProject.aspectRatio} · {activeProject.resolution ?? '4K'}
                </span>
              </div>
            </div>

            <div
              className={`relative w-full ${getAspectClass(
                activeProject.aspectRatio
              )} rounded-xl bg-gradient-to-b from-[#131926] via-[#0B0F18] to-[#06080E] border ${
                timelinePlaying ? 'border-[#D6B87C]/60' : 'border-white/[0.12]'
              } overflow-hidden p-4 flex flex-col justify-between transition-colors`}
            >
              {currentShot && shotVideoUrls[currentShot.id] ? (
                <>
                  <video
                    key={shotVideoUrls[currentShot.id]}
                    src={shotVideoUrls[currentShot.id]}
                    autoPlay
                    loop
                    muted={Boolean(shotAudioUrls[currentShot.id])}
                    playsInline
                    style={{
                      filter: getColorGradeFilter(currentShot.colorGrade),
                      transform: currentShot.cameraRollDeg
                        ? `scale(1.1) rotate(${currentShot.cameraRollDeg}deg)`
                        : undefined,
                    }}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35" />
                </>
              ) : (
                monitorPreviewUrl && (
                  <>
                    <img
                      src={monitorPreviewUrl}
                      alt=""
                      style={{
                        filter: getColorGradeFilter(currentShot?.colorGrade),
                        transform: `${
                          timelinePlaying
                            ? currentShot?.cameraMove === 'dolly-in'
                              ? 'scale(1.14)'
                              : currentShot?.cameraMove === 'dolly-out'
                                ? 'scale(1.02)'
                                : currentShot?.cameraMove === 'pan' || currentShot?.cameraMove === 'tracking'
                                  ? 'scale(1.1) translateX(-3%)'
                                  : 'scale(1.06)'
                            : currentShot?.cameraMove === 'dolly-out'
                              ? 'scale(1.12)'
                              : currentShot?.cameraRollDeg
                                ? 'scale(1.12)'
                                : 'scale(1.0)'
                        }${currentShot?.cameraRollDeg ? ` rotate(${currentShot.cameraRollDeg}deg)` : ''}`,
                      }}
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-[2600ms] ease-out will-change-transform"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/45" />
                  </>
                )
              )}

              {timelinePlaying && currentShot && shotAudioUrls[currentShot.id] && (
                <audio key={shotAudioUrls[currentShot.id]} src={shotAudioUrls[currentShot.id]} autoPlay />
              )}

              {!monitorPreviewUrl && !(currentShot && shotVideoUrls[currentShot.id]) && (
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
                {!monitorPreviewUrl && !(currentShot && shotVideoUrls[currentShot.id]) && (
                  <p className="text-xs text-[#F4EFE6]/90 leading-relaxed line-clamp-3">
                    {currentShot?.visualPrompt ||
                      activeProject.logline ||
                      (isEn
                        ? 'Upload a photo or describe a frame.'
                        : 'Загрузите фото или опишите сцену.')}
                  </p>
                )}
                {showSubtitles && currentShot?.dialogue && (
                  <p className="text-xs text-[#FFF3D6] italic line-clamp-2 drop-shadow bg-black/50 rounded px-2 py-1">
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
              {currentShot?.recommendedModel && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#8F897F]">{isEn ? 'Engine' : 'Модель'}</dt>
                  <dd className="text-[#E7CFA2] font-mono text-[11px] text-right truncate">
                    {currentShot.recommendedModel}
                  </dd>
                </div>
              )}
              {currentShot?.shotMode && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#8F897F]">{isEn ? 'Mode' : 'Режим'}</dt>
                  <dd className="text-[#DFD8CA] text-right truncate">
                    {isEn
                      ? SHOT_MODE_LABELS[currentShot.shotMode].en
                      : SHOT_MODE_LABELS[currentShot.shotMode].ru}
                  </dd>
                </div>
              )}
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

      <VirtualGpuModal
        lang={lang}
        open={gpuModalOpen}
        onClose={() => setGpuModalOpen(false)}
      />
    </div>
  );
}
