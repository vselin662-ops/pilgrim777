import { makeId } from '../data/filmStudioConfig';
import type {
  FilmAct,
  FilmCharacter,
  FilmLocation,
  FilmProject,
  FilmShot,
  ShotProductionMode,
  SoundCue,
  VoiceActorId,
} from '../types/filmStudio';
import type { AppLanguage } from '../types/piligrim';
import type {
  CrewDraftPayload,
  CriticAuditPayload,
  FilmCrewBriefContext,
} from './filmCrewPrompt';
import { MESSENGER_RELAY_BASE_URL } from './piligrimMessengerBridge';

const CREW_REQUEST_TIMEOUT_MS = 65000;

export interface FilmCrewResponse {
  draft: CrewDraftPayload;
  audit: CriticAuditPayload;
  autoCorrected: boolean;
}

function resolveStudioEndpoint(subpath: string): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'appassets.androidplatform.net') {
      return `${MESSENGER_RELAY_BASE_URL}/studio/${subpath}`;
    }
  }
  return `/api/studio/${subpath}`;
}

export function projectToCrewContext(project: FilmProject): FilmCrewBriefContext {
  return {
    title: project.title,
    mode: project.mode,
    genre: project.genre,
    logline: project.logline,
    aspectRatio: project.aspectRatio,
    targetMinutes: project.targetMinutes,
    targetSeconds: project.targetSeconds,
    characters: project.characters.map((c) => ({
      name: c.name,
      role: c.role,
      age: c.age,
      appearance: c.appearance,
      costume: c.costume,
      voiceProfile: c.voiceProfile,
    })),
    locations: project.locations.map((l) => ({
      name: l.name,
      lighting: l.lighting,
      palette: l.palette,
    })),
    shotCount: project.shots.length,
  };
}

export async function requestFilmCrew(params: {
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  projectContext?: FilmCrewBriefContext;
  mode?: 'create' | 'preserve_import';
  lang: AppLanguage;
}): Promise<FilmCrewResponse> {
  const endpoint = resolveStudioEndpoint('crew');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CREW_REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        prompt: params.prompt,
        history: params.history.slice(-8),
        projectContext: params.projectContext,
        mode: params.mode ?? 'create',
        lang: params.lang,
      }),
    });

    type CrewApiPayload = {
      ok?: boolean;
      draft?: CrewDraftPayload;
      audit?: CriticAuditPayload;
      autoCorrected?: boolean;
      error?: string;
    };

    let payload: CrewApiPayload | null = null;

    try {
      payload = (await res.json()) as CrewApiPayload;
    } catch {
      payload = null;
    }

    if (!res.ok || !payload?.ok || !payload.draft) {
      throw new Error(
        payload?.error ||
          (params.lang === 'en'
            ? 'AI Film Crew could not complete this request.'
            : 'Кинокоманда ИИ не смогла обработать запрос. Проверьте соединение и повторите.')
      );
    }

    return {
      draft: payload.draft,
      audit: payload.audit ?? {
        passed: true,
        defectsFound: [],
        summaryLine: '',
      },
      autoCorrected: Boolean(payload.autoCorrected),
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        params.lang === 'en'
          ? 'Crew orchestration timed out. Please try a shorter scene or retry.'
          : 'Кинокоманда собирает сцену слишком долго. Повторите или сократите объём запроса.'
      );
    }
    throw err instanceof Error
      ? err
      : new Error(
          params.lang === 'en' ? 'Network error reaching AI Crew.' : 'Ошибка связи с сервером кинокоманды.'
        );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function requestVoiceSynthesis(params: {
  text: string;
  speakerName?: string;
  voiceActor?: VoiceActorId;
  voiceProfile?: string;
  lang: AppLanguage;
}): Promise<{ audioDataUrl: string; mimeType: string }> {
  const endpoint = resolveStudioEndpoint('tts');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 35000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(params),
    });

    type TtsPayload = {
      ok?: boolean;
      audioBase64?: string;
      mimeType?: string;
      error?: string;
    };

    const payload = (await res.json().catch(() => null)) as TtsPayload | null;
    if (!res.ok || !payload?.ok || !payload.audioBase64) {
      throw new Error(
        payload?.error ||
          (params.lang === 'en'
            ? 'Voice synthesis failed on server.'
            : 'Не удалось синтезировать голос на сервере.')
      );
    }

    const mime = payload.mimeType || 'audio/wav';
    return {
      audioDataUrl: `data:${mime};base64,${payload.audioBase64}`,
      mimeType: mime,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function requestShotPolish(params: {
  project: FilmProject;
  shot: FilmShot;
  lang: AppLanguage;
}): Promise<{
  visualPrompt: string;
  omniTimecode: string;
  recommendedModel: string;
  shotMode: ShotProductionMode;
  audioNote: string;
}> {
  const endpoint = resolveStudioEndpoint('polish-shot');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30000);

  const speaker = params.project.characters.find((c) => c.id === params.shot.speakerId);
  const scene = params.project.acts
    .flatMap((a) => a.scenes)
    .find((s) => s.id === params.shot.sceneId);
  const location = params.project.locations.find((l) => l.id === scene?.locationId);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        lang: params.lang,
        aspectRatio: params.project.aspectRatio,
        resolution: params.project.resolution ?? '4K',
        visualStyle: params.project.visualStyle,
        shot: {
          title: params.shot.title,
          durationSec: params.shot.durationSec,
          plan: params.shot.plan,
          cameraMove: params.shot.cameraMove,
          shotMode: params.shot.shotMode ?? 'omni',
          recommendedModel: params.shot.recommendedModel ?? 'Seedance 2.6',
          visualPrompt: params.shot.visualPrompt,
          dialogue: params.shot.dialogue,
        },
        character: speaker
          ? {
              name: speaker.name,
              age: speaker.age,
              appearance: speaker.appearance,
              costume: speaker.costume,
              voiceProfile: speaker.voiceProfile,
            }
          : null,
        location: location
          ? {
              name: location.name,
              lighting: location.lighting,
              palette: location.palette,
            }
          : null,
      }),
    });

    type PolishPayload = {
      ok?: boolean;
      visualPrompt?: string;
      omniTimecode?: string;
      recommendedModel?: string;
      shotMode?: ShotProductionMode;
      audioNote?: string;
      error?: string;
    };

    const payload = (await res.json().catch(() => null)) as PolishPayload | null;
    if (!res.ok || !payload?.ok || !payload.visualPrompt) {
      throw new Error(
        payload?.error ||
          (params.lang === 'en'
            ? 'Could not polish shot prompt.'
            : 'Не удалось усилить шот через режиссёра.')
      );
    }

    return {
      visualPrompt: payload.visualPrompt,
      omniTimecode: payload.omniTimecode || '',
      recommendedModel: payload.recommendedModel || params.shot.recommendedModel || 'Seedance 2.6',
      shotMode: payload.shotMode || params.shot.shotMode || 'omni',
      audioNote: payload.audioNote || params.shot.audioNote,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export interface GpuWorkerStatus {
  configured: boolean;
  connected: boolean;
  gpuName?: string;
  vramTotalGb?: number;
  vramFreeGb?: number;
  engineMode?: string;
  imageModel?: string;
  videoModel?: string;
  error?: string;
}

export class GpuNeedsConfigError extends Error {
  needsConfig = true;
}

export function resolveGpuEndpoint(subpath: string): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'appassets.androidplatform.net') {
      return `${MESSENGER_RELAY_BASE_URL}/gpu/${subpath}`;
    }
  }
  return `/api/gpu/${subpath}`;
}

export async function requestGpuStatus(): Promise<GpuWorkerStatus> {
  const endpoint = resolveGpuEndpoint('status');
  const res = await fetch(endpoint, { method: 'GET' });
  const payload = (await res.json().catch(() => null)) as (GpuWorkerStatus & { ok?: boolean }) | null;
  if (!res.ok || !payload) {
    return { configured: false, connected: false, error: 'Status check failed' };
  }
  return {
    configured: Boolean(payload.configured),
    connected: Boolean(payload.connected),
    gpuName: payload.gpuName,
    vramTotalGb: payload.vramTotalGb,
    vramFreeGb: payload.vramFreeGb,
    engineMode: payload.engineMode,
    imageModel: payload.imageModel,
    videoModel: payload.videoModel,
    error: payload.error,
  };
}

export async function requestGpuKeyframeRender(params: {
  prompt: string;
  aspectRatio: string;
  resolution: string;
  referenceImageBase64?: string;
  lang: AppLanguage;
}): Promise<{ imageDataUrl: string; gpuName?: string; renderMs?: number }> {
  const endpoint = resolveGpuEndpoint('render-keyframe');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 125_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(params),
    });
    const payload = (await res.json().catch(() => null)) as {
      ok?: boolean;
      needsConfig?: boolean;
      imageDataUrl?: string;
      gpuName?: string;
      renderMs?: number;
      error?: string;
    } | null;

    if (payload?.needsConfig) {
      throw new GpuNeedsConfigError(payload.error || 'GPU worker not configured');
    }
    if (!res.ok || !payload?.ok || !payload.imageDataUrl) {
      throw new Error(
        payload?.error ||
          (params.lang === 'en'
            ? 'GPU keyframe render failed.'
            : 'Не удалось отрендерить кадр на видеокарте.')
      );
    }
    return {
      imageDataUrl: payload.imageDataUrl,
      gpuName: payload.gpuName,
      renderMs: payload.renderMs,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function requestGpuVideoRender(params: {
  prompt: string;
  omniTimecode?: string;
  shotMode?: string;
  aspectRatio: string;
  resolution: string;
  durationSec: number;
  startFrameBase64?: string;
  endFrameBase64?: string;
  lang: AppLanguage;
}): Promise<{ videoBlobUrl: string; gpuName?: string; renderMs?: number }> {
  const endpoint = resolveGpuEndpoint('render-video');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 245_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(params),
    });
    const payload = (await res.json().catch(() => null)) as {
      ok?: boolean;
      needsConfig?: boolean;
      videoBase64?: string;
      mimeType?: string;
      gpuName?: string;
      renderMs?: number;
      error?: string;
    } | null;

    if (payload?.needsConfig) {
      throw new GpuNeedsConfigError(payload.error || 'GPU worker not configured');
    }
    if (!res.ok || !payload?.ok || !payload.videoBase64) {
      throw new Error(
        payload?.error ||
          (params.lang === 'en'
            ? 'GPU video render failed.'
            : 'Не удалось отрендерить видео на видеокарте.')
      );
    }

    const bin = atob(payload.videoBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: payload.mimeType || 'video/mp4' });
    return {
      videoBlobUrl: URL.createObjectURL(blob),
      gpuName: payload.gpuName,
      renderMs: payload.renderMs,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export function applyCrewDraftToProject(params: {
  draft: CrewDraftPayload;
  audit?: CriticAuditPayload;
  autoCorrected?: boolean;
  existingProject?: FilmProject | null;
  lang: AppLanguage;
}): FilmProject {
  const { draft, audit, autoCorrected = false, existingProject, lang } = params;
  const now = new Date().toISOString();

  // Preserve uploaded character photos when names/indices match
  const characters: FilmCharacter[] = (draft.characters ?? []).map((c, idx) => {
    const matched =
      existingProject?.characters.find(
        (old) => old.name.trim().toLowerCase() === c.name.trim().toLowerCase()
      ) ?? existingProject?.characters[idx];

    return {
      id: matched?.id ?? makeId('chr'),
      name: c.name || matched?.name || (lang === 'en' ? 'Hero' : 'Герой'),
      role: c.role || '',
      age: c.age || '',
      appearance: c.appearance || '',
      costume: c.costume || '',
      voiceProfile: c.voiceProfile || '',
      voiceActor: matched?.voiceActor ?? 'Charon',
      avatarDataUrl: matched?.avatarDataUrl,
      notes: matched?.notes ?? '',
    };
  });

  // Preserve uploaded location photos when names/indices match
  const locations: FilmLocation[] = (draft.locations ?? []).map((l, idx) => {
    const matched =
      existingProject?.locations.find(
        (old) => old.name.trim().toLowerCase() === l.name.trim().toLowerCase()
      ) ?? existingProject?.locations[idx];

    return {
      id: matched?.id ?? makeId('loc'),
      name: l.name || matched?.name || (lang === 'en' ? 'Main Set' : 'Локация'),
      era: l.era || (lang === 'en' ? 'Contemporary' : 'Современность'),
      lighting: l.lighting || '',
      palette: l.palette || '',
      imageDataUrl: matched?.imageDataUrl,
      description: l.description || '',
    };
  });

  const locIdByName = new Map(locations.map((l) => [l.name.trim().toLowerCase(), l.id]));
  const charIdByName = new Map(characters.map((c) => [c.name.trim().toLowerCase(), c.id]));

  const acts: FilmAct[] = (draft.acts ?? []).map((a) => ({
    id: makeId('act'),
    title: a.title,
    goal: a.goal,
    scenes: (a.scenes ?? []).map((sc) => ({
      id: makeId('scn'),
      title: sc.title,
      locationId:
        locIdByName.get((sc.locationName ?? '').trim().toLowerCase()) ??
        locations[0]?.id ??
        '',
      timeOfDay: sc.timeOfDay || (lang === 'en' ? 'Day' : 'День'),
      summary: sc.summary || '',
      scriptText: sc.scriptText || sc.summary || '',
    })),
  }));

  const sceneRefs = acts.flatMap((a) =>
    a.scenes.map((sc) => ({ actId: a.id, sceneId: sc.id, title: sc.title.trim().toLowerCase() }))
  );

  // Preserve user-uploaded Start/End frames on shots if updating existing project
  const shots: FilmShot[] = (draft.shots ?? []).map((sh, idx) => {
    const sceneMatch =
      sceneRefs.find((s) => s.title === (sh.sceneTitle ?? '').trim().toLowerCase()) ??
      sceneRefs[Math.min(idx, Math.max(0, sceneRefs.length - 1))];

    const oldShot =
      existingProject?.shots.find(
        (prev) => prev.title.trim().toLowerCase() === sh.title.trim().toLowerCase()
      ) ?? existingProject?.shots[idx];

    const speakerId =
      charIdByName.get((sh.speakerName ?? '').trim().toLowerCase()) ??
      (sh.dialogue?.trim() ? characters[0]?.id ?? '' : '');

    return {
      id: oldShot?.id ?? makeId('sht'),
      actId: sceneMatch?.actId ?? acts[0]?.id ?? '',
      sceneId: sceneMatch?.sceneId ?? acts[0]?.scenes[0]?.id ?? '',
      title: sh.title,
      durationSec: Number.isFinite(sh.durationSec) && sh.durationSec > 0 ? Math.round(sh.durationSec) : 4,
      plan: sh.plan || 'medium',
      cameraMove: sh.cameraMove || 'static',
      shotMode: sh.shotMode || oldShot?.shotMode || 'omni',
      recommendedModel: sh.recommendedModel || 'Seedance 2.6',
      visualPrompt: sh.visualPrompt || '',
      omniTimecode: sh.omniTimecode || oldShot?.omniTimecode || '',
      dialogue: sh.dialogue || '',
      speakerId,
      audioNote: sh.audioNote || '',
      startFrameUrl: oldShot?.startFrameUrl,
      endFrameUrl: oldShot?.endFrameUrl,
      transitionStyle: oldShot?.transitionStyle ?? 'smooth',
      transitionNote: sh.transitionNote || oldShot?.transitionNote || '',
      status: oldShot?.status ?? 'idea',
    };
  });

  const soundCues: SoundCue[] = (draft.soundCues ?? []).map((cue) => {
    const sceneMatch =
      sceneRefs.find((s) => s.title === (cue.sceneTitle ?? '').trim().toLowerCase()) ??
      sceneRefs[0];
    return {
      id: makeId('snd'),
      title: cue.title,
      type: cue.type || 'ambience',
      sceneId: sceneMatch?.sceneId ?? '',
      tool: cue.tool || 'Mirelo SFX',
      mood: cue.mood || '',
      note: cue.note || '',
    };
  });

  const inferredMode =
    existingProject?.mode ??
    (draft.targetMinutes >= 10 || acts.length >= 2 ? 'film' : 'short');

  return {
    id: existingProject?.id ?? makeId('prj'),
    mode: inferredMode,
    title: draft.projectTitle || existingProject?.title || (lang === 'en' ? 'Untitled Film' : 'Новый фильм'),
    logline: draft.logline || existingProject?.logline || '',
    genre: draft.genre || existingProject?.genre || (lang === 'en' ? 'Drama' : 'Драма'),
    targetMinutes:
      Number.isFinite(draft.targetMinutes) && draft.targetMinutes >= 0
        ? draft.targetMinutes
        : existingProject?.targetMinutes ?? 1,
    targetSeconds:
      Number.isFinite(draft.targetSeconds) && draft.targetSeconds > 0
        ? draft.targetSeconds
        : existingProject?.targetSeconds ?? 45,
    aspectRatio: draft.aspectRatio || existingProject?.aspectRatio || '2.39:1',
    resolution: existingProject?.resolution ?? '4K',
    visualStyle: draft.visualStyle || existingProject?.visualStyle || '',
    tone: draft.tone || existingProject?.tone || '',
    activeStep: existingProject ? existingProject.activeStep : 'storyboard',
    updatedAt: now,
    crewNotes: {
      showrunnerSummary: draft.showrunnerMessage,
      criticSummary: audit?.summaryLine || '',
      autoCorrected,
      updatedAt: now,
    },
    acts: acts.length ? acts : existingProject?.acts ?? [],
    characters: characters.length ? characters : existingProject?.characters ?? [],
    locations: locations.length ? locations : existingProject?.locations ?? [],
    shots: shots.length ? shots : existingProject?.shots ?? [],
    soundCues: soundCues.length ? soundCues : existingProject?.soundCues ?? [],
  };
}
