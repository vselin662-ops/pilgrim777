import { makeId } from '../data/filmStudioConfig';
import type {
  CameraMove,
  FilmAct,
  FilmAspectRatio,
  FilmCharacter,
  FilmLocation,
  FilmProject,
  FilmScene,
  FilmShot,
  ShotPlan,
  SoundCue,
} from '../types/filmStudio';
import type { AppLanguage } from '../types/piligrim';

export interface ReadyHeroUpload {
  id: string;
  name: string;
  anchorText: string;
  avatarDataUrl: string;
}

export interface ReadyFrameUpload {
  id: string;
  label: string;
  dataUrl: string;
}

export interface ParsedReadySummary {
  sourceFormat: 'json' | 'script-text';
  title: string;
  genre: string;
  aspectRatio: FilmAspectRatio;
  visualStyle: string;
  characters: FilmCharacter[];
  locations: FilmLocation[];
  acts: FilmAct[];
  shots: FilmShot[];
  soundCues: SoundCue[];
}

function detectModelTag(text: string): string | undefined {
  const low = text.toLowerCase();
  if (/muse\s*video/i.test(low)) return 'Muse Video 2 (muted)';
  if (/seedance/i.test(low)) return 'Seedance 2.6';
  if (/runway|gen-?4|act-?two/i.test(low)) return 'Runway Gen-4';
  if (/luma\s*ray|ray\s*3/i.test(low)) return 'Luma Ray 3.2';
  if (/veo/i.test(low)) return 'Google Veo 3.1';
  if (/nano\s*banana/i.test(low)) return 'Nano Banana 3';
  if (/topaz|starlight/i.test(low)) return 'Topaz Starlight';
  return undefined;
}

function detectPlan(text: string): ShotPlan {
  const low = text.toLowerCase();
  if (/(крупн|close[- ]?up|ecu|cu\b|портрет|лицо|глаза)/i.test(low)) return 'close';
  if (/(деталь|detail|macro|руки|предмет|insert)/i.test(low)) return 'detail';
  if (/(аэро|дрон|aerial|bird|сверху)/i.test(low)) return 'aerial';
  if (/(общ|wide|establishing|ws\b|ls\b|панорама)/i.test(low)) return 'wide';
  return 'medium';
}

function detectCameraMove(text: string): CameraMove {
  const low = text.toLowerCase();
  if (/(наезд|dolly[- ]?in|push[- ]?in|zoom in)/i.test(low)) return 'dolly-in';
  if (/(отъезд|dolly[- ]?out|pull[- ]?back)/i.test(low)) return 'dolly-out';
  if (/(проводк|слежен|tracking|follow|steadicam)/i.test(low)) return 'tracking';
  if (/(панорам|pan\b)/i.test(low)) return 'pan';
  if (/(с рук|handheld|шейк)/i.test(low)) return 'handheld';
  return 'static';
}

function extractDurationSec(text: string): number {
  const match = text.match(/(\d{1,2})\s*(?:s\b|sec\b|сек)/i);
  if (match) {
    const val = Number(match[1]);
    if (val >= 1 && val <= 60) return val;
  }
  return 5;
}

function extractAspectRatio(text: string): FilmAspectRatio {
  if (/2\.39:1|2\.35:1|scope/i.test(text)) return '2.39:1';
  if (/21:9/i.test(text)) return '21:9';
  if (/4:3/i.test(text)) return '4:3';
  if (/9:16|vertical|вертикал/i.test(text)) return '9:16';
  if (/1:1|square|квадрат/i.test(text)) return '1:1';
  return '16:9';
}

/**
 * Attaches user-uploaded hero photos and keyframe/location images without altering authored text.
 */
function mergeUploadedAssets(
  parsed: ParsedReadySummary,
  heroUploads: ReadyHeroUpload[],
  frameUploads: ReadyFrameUpload[],
  lang: AppLanguage
): ParsedReadySummary {
  const characters = [...parsed.characters];

  heroUploads.forEach((up, idx) => {
    const targetName = up.name.trim().toLowerCase();
    const matchIdx = characters.findIndex(
      (c, cIdx) =>
        (targetName && c.name.trim().toLowerCase() === targetName) ||
        (!targetName && cIdx === idx)
    );

    if (matchIdx >= 0) {
      characters[matchIdx] = {
        ...characters[matchIdx],
        name: up.name.trim() || characters[matchIdx].name,
        appearance: up.anchorText.trim() || characters[matchIdx].appearance,
        avatarDataUrl: up.avatarDataUrl,
      };
    } else {
      characters.push({
        id: makeId('chr'),
        name: up.name.trim() || (lang === 'en' ? `Hero ${characters.length + 1}` : `Герой ${characters.length + 1}`),
        role: lang === 'en' ? 'Locked Anchor' : 'Готовый якорь',
        age: '',
        appearance: up.anchorText.trim(),
        costume: '',
        voiceProfile: '',
        avatarDataUrl: up.avatarDataUrl,
        notes: '',
      });
    }
  });

  const shots = parsed.shots.map((sh, idx) => {
    const frame = frameUploads[idx];
    if (!frame) return sh;
    return {
      ...sh,
      startFrameUrl: sh.startFrameUrl || frame.dataUrl,
      status: sh.status === 'idea' ? ('keyframe' as const) : sh.status,
    };
  });

  const locations = [...parsed.locations];
  if (locations.length > 0 && !locations[0].imageDataUrl && frameUploads[0]) {
    locations[0] = {
      ...locations[0],
      imageDataUrl: frameUploads[0].dataUrl,
    };
  }

  return {
    ...parsed,
    characters,
    shots,
    locations,
  };
}

function tryParseJsonPackage(raw: string, lang: AppLanguage): ParsedReadySummary | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;

  try {
    const data = JSON.parse(trimmed) as Record<string, unknown> | Array<Record<string, unknown>>;
    const isEn = lang === 'en';

    const rawShots: Array<Record<string, unknown>> = Array.isArray(data)
      ? data
      : Array.isArray((data as { shots?: unknown }).shots)
        ? ((data as { shots: Array<Record<string, unknown>> }).shots)
        : [];

    const obj = Array.isArray(data) ? {} : data;

    const characters: FilmCharacter[] = Array.isArray(obj.characters)
      ? (obj.characters as Array<Record<string, unknown>>).map((c, idx) => ({
          id: typeof c.id === 'string' && c.id ? c.id : makeId('chr'),
          name: String(c.name || (isEn ? `Hero ${idx + 1}` : `Герой ${idx + 1}`)),
          role: String(c.role || (isEn ? 'Cast' : 'Персонаж')),
          age: String(c.age || ''),
          appearance: String(c.appearance || c.anchor || c.prompt || ''),
          costume: String(c.costume || c.wardrobe || ''),
          voiceProfile: String(c.voiceProfile || c.voice || ''),
          avatarDataUrl: typeof c.avatarDataUrl === 'string' ? c.avatarDataUrl : undefined,
          notes: String(c.notes || ''),
        }))
      : [];

    const locations: FilmLocation[] = Array.isArray(obj.locations)
      ? (obj.locations as Array<Record<string, unknown>>).map((l, idx) => ({
          id: typeof l.id === 'string' && l.id ? l.id : makeId('loc'),
          name: String(l.name || (isEn ? `Location ${idx + 1}` : `Локация ${idx + 1}`)),
          era: String(l.era || (isEn ? 'Contemporary' : 'Современность')),
          lighting: String(l.lighting || l.light || ''),
          palette: String(l.palette || ''),
          imageDataUrl: typeof l.imageDataUrl === 'string' ? l.imageDataUrl : undefined,
          description: String(l.description || ''),
        }))
      : [
          {
            id: makeId('loc'),
            name: isEn ? 'Author Set' : 'Авторская локация',
            era: isEn ? 'Contemporary' : 'Современность',
            lighting: '',
            palette: '',
            description: '',
          },
        ];

    const actId = makeId('act');
    const defaultSceneId = makeId('scn');

    const acts: FilmAct[] = Array.isArray(obj.acts) && obj.acts.length > 0
      ? (obj.acts as Array<Record<string, unknown>>).map((a, aIdx) => ({
          id: typeof a.id === 'string' && a.id ? a.id : makeId('act'),
          title: String(a.title || (isEn ? `Act ${aIdx + 1}` : `Акт ${aIdx + 1}`)),
          goal: String(a.goal || ''),
          scenes: Array.isArray(a.scenes)
            ? (a.scenes as Array<Record<string, unknown>>).map((sc, sIdx) => ({
                id: typeof sc.id === 'string' && sc.id ? sc.id : makeId('scn'),
                title: String(sc.title || (isEn ? `Scene ${sIdx + 1}` : `Сцена ${sIdx + 1}`)),
                locationId:
                  typeof sc.locationId === 'string' && sc.locationId
                    ? sc.locationId
                    : locations[0]?.id ?? '',
                timeOfDay: String(sc.timeOfDay || (isEn ? 'Day' : 'День')),
                summary: String(sc.summary || ''),
                scriptText: String(sc.scriptText || sc.summary || ''),
              }))
            : [],
        }))
      : [
          {
            id: actId,
            title: isEn ? 'Imported Sequence' : 'Импортированный сценарий',
            goal: '',
            scenes: [
              {
                id: defaultSceneId,
                title: String(obj.title || (isEn ? 'Scene 1' : 'Сцена 1')),
                locationId: locations[0]?.id ?? '',
                timeOfDay: isEn ? 'Day' : 'День',
                summary: String(obj.logline || ''),
                scriptText: String(obj.scriptText || obj.logline || ''),
              },
            ],
          },
        ];

    const shots: FilmShot[] = rawShots.map((sh, idx) => {
      const promptText = String(sh.visualPrompt || sh.prompt || sh.text || '');
      const dialogueText = String(sh.dialogue || sh.speech || '');
      return {
        id: typeof sh.id === 'string' && sh.id ? sh.id : makeId('sht'),
        actId: typeof sh.actId === 'string' && sh.actId ? sh.actId : acts[0]?.id ?? actId,
        sceneId:
          typeof sh.sceneId === 'string' && sh.sceneId
            ? sh.sceneId
            : acts[0]?.scenes[0]?.id ?? defaultSceneId,
        title: String(sh.title || `${isEn ? 'Shot' : 'Шот'} ${String(idx + 1).padStart(2, '0')}`),
        durationSec:
          typeof sh.durationSec === 'number' && sh.durationSec > 0
            ? sh.durationSec
            : extractDurationSec(promptText),
        plan: (sh.plan as ShotPlan) || detectPlan(promptText),
        cameraMove: (sh.cameraMove as CameraMove) || detectCameraMove(promptText),
        recommendedModel:
          typeof sh.recommendedModel === 'string' && sh.recommendedModel
            ? sh.recommendedModel
            : typeof sh.model === 'string' && sh.model
              ? sh.model
              : detectModelTag(promptText) || 'Seedance 2.5',
        visualPrompt: promptText,
        dialogue: dialogueText,
        speakerId: typeof sh.speakerId === 'string' ? sh.speakerId : '',
        audioNote: String(sh.audioNote || sh.audio || ''),
        startFrameUrl: typeof sh.startFrameUrl === 'string' ? sh.startFrameUrl : undefined,
        endFrameUrl: typeof sh.endFrameUrl === 'string' ? sh.endFrameUrl : undefined,
        transitionNote: typeof sh.transitionNote === 'string' ? sh.transitionNote : '',
        status: (sh.status as FilmShot['status']) || (sh.startFrameUrl ? 'keyframe' : 'idea'),
      };
    });

    const soundCues: SoundCue[] = Array.isArray(obj.soundCues)
      ? (obj.soundCues as Array<Record<string, unknown>>).map((cue, idx) => ({
          id: typeof cue.id === 'string' && cue.id ? cue.id : makeId('snd'),
          title: String(cue.title || `${isEn ? 'Audio Stem' : 'Звук'} ${idx + 1}`),
          type: (cue.type as SoundCue['type']) || 'ambience',
          sceneId: String(cue.sceneId || acts[0]?.scenes[0]?.id || ''),
          tool: typeof cue.tool === 'string' ? cue.tool : undefined,
          mood: String(cue.mood || ''),
          note: String(cue.note || ''),
        }))
      : [];

    if (!shots.length && !characters.length && !acts[0]?.scenes[0]?.scriptText) {
      return null;
    }

    return {
      sourceFormat: 'json',
      title: String(obj.title || (isEn ? 'Ready Script Project' : 'Готовый авторский пакет')),
      genre: String(obj.genre || (isEn ? 'Cinema' : 'Кино')),
      aspectRatio: extractAspectRatio(String(obj.aspectRatio || '16:9')),
      visualStyle: String(obj.visualStyle || ''),
      characters,
      locations,
      acts,
      shots,
      soundCues,
    };
  } catch {
    return null;
  }
}

export function parseReadyPackage(params: {
  rawText: string;
  heroUploads?: ReadyHeroUpload[];
  frameUploads?: ReadyFrameUpload[];
  lang: AppLanguage;
}): ParsedReadySummary {
  const { rawText, heroUploads = [], frameUploads = [], lang } = params;
  const isEn = lang === 'en';

  const jsonParsed = tryParseJsonPackage(rawText, lang);
  if (jsonParsed) {
    return mergeUploadedAssets(jsonParsed, heroUploads, frameUploads, lang);
  }

  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let genre = isEn ? 'Author Script' : 'Авторский сценарий';
  let aspectRatio: FilmAspectRatio = '2.39:1';
  let visualStyle = '';

  const characters: FilmCharacter[] = [];
  const locations: FilmLocation[] = [];
  const scenes: Array<{
    id: string;
    title: string;
    locationName: string;
    lines: string[];
  }> = [];

  type SectionMode = 'meta' | 'characters' | 'locations' | 'shots';
  let mode: SectionMode = 'meta';

  interface DraftShotBlock {
    title: string;
    sceneId: string;
    bodyLines: string[];
    dialogueLines: string[];
    audioNotes: string[];
    modelOverride?: string;
    durationOverride?: number;
  }

  const shotBlocks: DraftShotBlock[] = [];
  let currentShot: DraftShotBlock | null = null;
  const defaultSceneId = makeId('scn');
  let activeSceneId = defaultSceneId;

  const ensureCurrentScene = (heading?: string) => {
    if (heading) {
      const id = makeId('scn');
      scenes.push({ id, title: heading, locationName: '', lines: [] });
      activeSceneId = id;
    } else if (scenes.length === 0) {
      scenes.push({
        id: defaultSceneId,
        title: isEn ? 'Main Sequence' : 'Основная последовательность',
        locationName: '',
        lines: [],
      });
      activeSceneId = defaultSceneId;
    }
  };

  const flushShot = () => {
    if (currentShot && (currentShot.bodyLines.length > 0 || currentShot.dialogueLines.length > 0)) {
      shotBlocks.push(currentShot);
    }
    currentShot = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      if (mode === 'shots' && currentShot && currentShot.bodyLines.length > 0) {
        // Keep paragraph separation as discrete shots when no explicit shot header was used inside this block
        flushShot();
      }
      continue;
    }

    // Metadata key-value headers
    if (/^(?:название|title|проект)\s*[:—-]/i.test(line)) {
      title = line.replace(/^(?:название|title|проект)\s*[:—-]\s*/i, '').trim();
      continue;
    }
    if (/^(?:жанр|genre)\s*[:—-]/i.test(line)) {
      genre = line.replace(/^(?:жанр|genre)\s*[:—-]\s*/i, '').trim();
      continue;
    }
    if (/^(?:стиль|visual style|оптика|лук)\s*[:—-]/i.test(line)) {
      visualStyle = line.replace(/^(?:стиль|visual style|оптика|лук)\s*[:—-]\s*/i, '').trim();
      continue;
    }
    if (/^(?:формат|кадр|aspect)\s*[:—-]/i.test(line)) {
      aspectRatio = extractAspectRatio(line);
      continue;
    }

    // Section switches
    if (/^#{0,3}\s*(?:герои|персонажи|якоря персонажей|characters|cast|anchors)\b/i.test(line)) {
      flushShot();
      mode = 'characters';
      continue;
    }
    if (/^#{0,3}\s*(?:локации|места|locations|sets)\b/i.test(line)) {
      flushShot();
      mode = 'locations';
      continue;
    }
    if (/^#{0,3}\s*(?:раскадровка|шоты|кадры|промпты|storyboard|shots|prompts|дубли)\b/i.test(line)) {
      flushShot();
      mode = 'shots';
      continue;
    }

    if (/^(?:#{1,3}\s*)?(?:сцена|scene|int\.|ext\.|инт\.|экст\.)\b/i.test(line)) {
      flushShot();
      mode = 'shots';
      ensureCurrentScene(line.replace(/^#+\s*/, ''));
      continue;
    }

    if (mode === 'characters') {
      const cleaned = line.replace(/^[-*•\d.)]+\s*/, '');
      const [headPart, ...restParts] = cleaned.split(/\s*[:—|]\s*/);
      const charName = headPart.split(',')[0].trim() || (isEn ? `Hero ${characters.length + 1}` : `Герой ${characters.length + 1}`);
      const appearanceFull = restParts.length > 0 ? restParts.join(' · ') : cleaned;
      characters.push({
        id: makeId('chr'),
        name: charName.slice(0, 48),
        role: isEn ? 'Locked Anchor' : 'Якорь персонажа',
        age: (cleaned.match(/(\d{1,2}\s*(?:лет|года|год|yo|y\/o))/i) || [])[1] || '',
        appearance: appearanceFull,
        costume: '',
        voiceProfile: '',
        notes: '',
      });
      continue;
    }

    if (mode === 'locations') {
      const cleaned = line.replace(/^[-*•\d.)]+\s*/, '');
      const [locName, ...descParts] = cleaned.split(/\s*[:—|]\s*/);
      locations.push({
        id: makeId('loc'),
        name: locName.trim() || (isEn ? `Location ${locations.length + 1}` : `Локация ${locations.length + 1}`),
        era: isEn ? 'Author Set' : 'Авторская',
        lighting: descParts.join(' · '),
        palette: '',
        description: cleaned,
      });
      continue;
    }

    // Explicit shot header markers (Шот 01, Shot 1, Дубль 1, 01., 1), [Shot])
    const shotHeaderMatch = line.match(
      /^(?:[-*•]\s*)?(?:(?:шот|shot|дубль|кадр)\s*#?\s*\d{1,3}|#?\d{1,3}[.)])\s*[:—-]?\s*(.*)$/i
    );

    if (shotHeaderMatch) {
      flushShot();
      mode = 'shots';
      ensureCurrentScene();
      const headerRest = (shotHeaderMatch[1] || '').trim();
      const modelHint = detectModelTag(line);
      const durHint = /\d+\s*(?:s|sec|сек)/i.test(line) ? extractDurationSec(line) : undefined;
      currentShot = {
        title: headerRest.slice(0, 56) || `${isEn ? 'Shot' : 'Шот'} ${String(shotBlocks.length + 1).padStart(2, '0')}`,
        sceneId: activeSceneId,
        bodyLines: headerRest ? [headerRest] : [],
        dialogueLines: [],
        audioNotes: [],
        modelOverride: modelHint,
        durationOverride: durHint,
      };
      continue;
    }

    // Implicit switch into shots if no section headers were used at all
    if (mode === 'meta') {
      mode = 'shots';
      ensureCurrentScene();
    }

    if (!currentShot) {
      ensureCurrentScene();
      currentShot = {
        title: `${isEn ? 'Shot' : 'Шот'} ${String(shotBlocks.length + 1).padStart(2, '0')}`,
        sceneId: activeSceneId,
        bodyLines: [],
        dialogueLines: [],
        audioNotes: [],
      };
    }

    if (/^(?:реплика|диалог|голос|dialogue|dx)\s*[:—]/i.test(line)) {
      currentShot.dialogueLines.push(
        line.replace(/^(?:реплика|диалог|голос|dialogue|dx)\s*[:—]\s*/i, '').replace(/^[«"]|[»"]$/g, '')
      );
    } else if (/^(?:звук|audio|fx|sfx|foley)\s*[:—]/i.test(line)) {
      currentShot.audioNotes.push(line.replace(/^(?:звук|audio|fx|sfx|foley)\s*[:—]\s*/i, ''));
    } else if (/^(?:промпт|prompt|визуал|visual)\s*[:—]/i.test(line)) {
      currentShot.bodyLines.push(line.replace(/^(?:промпт|prompt|визуал|visual)\s*[:—]\s*/i, ''));
    } else {
      currentShot.bodyLines.push(line);
      scenes[scenes.length - 1]?.lines.push(line);
    }
  }

  flushShot();

  if (locations.length === 0) {
    locations.push({
      id: makeId('loc'),
      name: isEn ? 'Main Location' : 'Основная локация',
      era: isEn ? 'Author Set' : 'Авторская',
      lighting: '',
      palette: '',
      description: '',
    });
  }

  const actId = makeId('act');
  const finalScenes: FilmScene[] =
    scenes.length > 0
      ? scenes.map((s) => ({
          id: s.id,
          title: s.title,
          locationId: locations[0]?.id ?? '',
          timeOfDay: isEn ? 'As scripted' : 'По сценарию',
          summary: '',
          scriptText: s.lines.join('\n'),
        }))
      : [
          {
            id: defaultSceneId,
            title: isEn ? 'Scene 1' : 'Сцена 1',
            locationId: locations[0]?.id ?? '',
            timeOfDay: isEn ? 'As scripted' : 'По сценарию',
            summary: '',
            scriptText: rawText.trim(),
          },
        ];

  const finalShots: FilmShot[] = shotBlocks.map((blk, idx) => {
    const joinedPrompt = blk.bodyLines.join(' ').trim();
    const combinedText = `${blk.title} ${joinedPrompt}`;
    const detectedModel = blk.modelOverride || detectModelTag(combinedText) || 'Seedance 2.5';
    const dialogueText = blk.dialogueLines.join(' ').trim();
    const matchedSpeaker = characters.find((ch) =>
      joinedPrompt.toLowerCase().includes(ch.name.toLowerCase()) ||
      dialogueText.toLowerCase().startsWith(ch.name.toLowerCase())
    );

    return {
      id: makeId('sht'),
      actId,
      sceneId: blk.sceneId || finalScenes[0]?.id || defaultSceneId,
      title: blk.title || `${isEn ? 'Shot' : 'Шот'} ${String(idx + 1).padStart(2, '0')}`,
      durationSec: blk.durationOverride ?? extractDurationSec(combinedText),
      plan: detectPlan(combinedText),
      cameraMove: detectCameraMove(combinedText),
      recommendedModel: detectedModel,
      visualPrompt: joinedPrompt || blk.title,
      dialogue: dialogueText,
      speakerId: matchedSpeaker?.id ?? characters[0]?.id ?? '',
      audioNote:
        blk.audioNotes.join(' · ') ||
        (dialogueText
          ? isEn
            ? 'Muted video + ElevenLabs v3/v4 + Sync Labs'
            : 'Немое видео + голос ElevenLabs v3/v4 + Sync Labs'
          : ''),
      status: 'idea',
    };
  });

  const base: ParsedReadySummary = {
    sourceFormat: 'script-text',
    title: title || (isEn ? 'Imported Production' : 'Готовый сценарий и промпты'),
    genre,
    aspectRatio,
    visualStyle,
    characters,
    locations,
    acts: [
      {
        id: actId,
        title: isEn ? 'Ready Production Script' : 'Готовый сценарий автора',
        goal: isEn
          ? 'Authored prompts and character anchors preserved verbatim.'
          : 'Авторские промпты и якоря персонажей перенесены дословно.',
        scenes: finalScenes,
      },
    ],
    shots: finalShots,
    soundCues: [
      {
        id: makeId('snd'),
        title: isEn ? 'Continuous Room Tone (Atmos)' : 'Тон комнаты и пространство (Atmos)',
        type: 'ambience',
        sceneId: finalScenes[0]?.id ?? '',
        tool: 'Mirelo SFX + DaVinci Fairlight',
        mood: isEn ? 'Unified acoustic bed across all cuts' : 'Единый звуковой слой на все дубли',
        note: '',
      },
    ],
  };

  return mergeUploadedAssets(base, heroUploads, frameUploads, lang);
}

export function buildProjectFromParsedReady(
  parsed: ParsedReadySummary,
  rawSourceText: string,
  lang: AppLanguage
): FilmProject {
  const totalSec = parsed.shots.reduce((sum, s) => sum + (s.durationSec || 4), 0);
  const mode = totalSec >= 600 || parsed.acts.length >= 2 ? 'film' : 'short';

  return {
    id: makeId('prj'),
    mode,
    title: parsed.title,
    logline: rawSourceText.trim().split('\n').slice(0, 2).join(' ').slice(0, 260),
    genre: parsed.genre,
    targetMinutes: Math.max(0, Math.round(totalSec / 60)),
    targetSeconds: Math.max(15, totalSec),
    aspectRatio: parsed.aspectRatio,
    visualStyle: parsed.visualStyle,
    tone: lang === 'en' ? 'As authored' : 'По авторскому пакету',
    activeStep: 'storyboard',
    updatedAt: new Date().toISOString(),
    acts: parsed.acts,
    characters: parsed.characters,
    locations: parsed.locations,
    shots: parsed.shots,
    soundCues: parsed.soundCues,
  };
}

export function buildReadyTemplateText(lang: AppLanguage): string {
  if (lang === 'en') {
    return `Title: Northern Signal
Genre: Sci-Fi Drama
Format: 2.39:1
Style: 35mm film look, cold sodium light, zero AI gloss

CHARACTERS
- HERO_1 Ilya (54 y.o., silver temples, scar by left brow, worn olive parka, wool scarf) | voice: low gravelly baritone
- HERO_2 Anna (29 y.o., dark braided hair, heavy knit sweater, silver ring) | voice: calm quiet contralto

LOCATIONS
- Weather Station: frosted glass, amber desk lamp vs deep cobalt night outdoors

SHOTS
01. Wide Establishing (5s) [Seedance 2.5]: Snowstorm outside weathered timber weather station, HERO_1 Ilya in worn olive parka stands by frosted window looking out into blue-black night, amber desk lamp behind him.
Звук: Heavy arctic wind muffled by thick glass (Mirelo SFX)

02. Close Acting (4s) [Muse Video 2 (muted)]: Close-up on HERO_1 Ilya's weathered face lit by warm amber lamp, silver temples, slight exhale, eyes widen toward crackling radio.
Dialogue: HERO_1: "You shouldn't be on this frequency."
Audio: Muted video + ElevenLabs v3/v4 [softly] + Sync Labs + HunyuanVideo-Foley radio click

03. Detail Cut (3s) [Google Veo 3.1]: Tight insert on rough fingers turning brass radio dial, warm rim light on scratched metal.
`;
  }

  return `Название: Северный сигнал
Жанр: Драма / Триллер
Формат: 2.39:1
Стиль: 35mm плёнка, холодный ночной свет и тёплая лампа, без глянца

ГЕРОИ
- Илья: 54 года, седые виски, шрам у левой брови, потёртая оливковая парка, грубый шарф | голос: низкий хрипловатый баритон
- Анна: 29 лет, тёмные собранные волосы, тёплый свитер крупной вязки | голос: спокойный мягкий тембр

ЛОКАЦИИ
- Метеостанция: запотевшее окно, янтарная настольная лампа и глубокий синий снег снаружи

ШОТЫ
01. Общий вход (5 сек) [Seedance 2.5]: Старая деревянная метеостанция в пурге, Илья (54 года, оливковая парка, грубый шарф) стоит у замёрзшего окна, тёплая лампа за спиной, синий снег за стеклом.
Звук: Глухой ветер за толстым стеклом и тихий треск дерева (Mirelo SFX)

02. Крупный план (4 сек) [Muse Video 2 (muted)]: Лицо Ильи крупно в свете янтарной лампы, седые виски, лёгкий выдох, взгляд замирает на старой рации.
Реплика: «Тебя не должно быть на этой частоте».
Звук: Немое видео + голос ElevenLabs v3/v4 [шёпотом] + Sync Labs + HunyuanVideo-Foley

03. Деталь (3 сек) [Google Veo 3.1]: Крупно загрубевшие пальцы крутят латунную ручку приёмника, мягкий контровой свет.
`;
}
