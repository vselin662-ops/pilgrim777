import { makeId } from '../data/filmStudioConfig';
import type {
  CutTransitionType,
  FilmProject,
  FilmShot,
  ShotColorGrade,
  SoundCue,
} from '../types/filmStudio';
import type { AppLanguage } from '../types/piligrim';

export interface TimedShotItem {
  shot: FilmShot;
  index: number;
  startSec: number;
  endSec: number;
  effectiveDurationSec: number;
}

export interface TimelineCommandResult {
  nextProject?: FilmProject;
  summary: string;
  changed: boolean;
  selectShotId?: string;
  toggleSubtitles?: boolean;
  action?: 'undo' | 'redo' | 'play' | 'pause';
}

export function getEffectiveShotDuration(shot: FilmShot): number {
  const base = Math.max(1, Number(shot.durationSec) || 4);
  const speed = Math.min(2, Math.max(0.5, Number(shot.speedRate) || 1));
  return Math.max(0.5, Number((base / speed).toFixed(2)));
}

export function computeShotTimings(shots: FilmShot[]): TimedShotItem[] {
  let cursor = 0;
  return shots.map((shot, index) => {
    const effectiveDurationSec = getEffectiveShotDuration(shot);
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((cursor + effectiveDurationSec).toFixed(2));
    cursor = endSec;
    return { shot, index, startSec, endSec, effectiveDurationSec };
  });
}

export function formatTimecodeShort(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function splitShotAtMidpoint(shot: FilmShot, lang: AppLanguage): [FilmShot, FilmShot] {
  const isEn = lang === 'en';
  const total = Math.max(2, Number(shot.durationSec) || 4);
  const firstDur = Math.max(1, Number((total / 2).toFixed(1)));
  const secondDur = Math.max(1, Number((total - firstDur).toFixed(1)));

  const words = shot.dialogue.trim() ? shot.dialogue.trim().split(/\s+/) : [];
  const halfWords = Math.ceil(words.length / 2);

  const partA: FilmShot = {
    ...shot,
    durationSec: firstDur,
    title: `${shot.title} · A`,
    dialogue: words.length > 3 ? words.slice(0, halfWords).join(' ') : shot.dialogue,
  };

  const partB: FilmShot = {
    ...shot,
    id: makeId('sht'),
    durationSec: secondDur,
    title: `${shot.title} · B`,
    dialogue: words.length > 3 ? words.slice(halfWords).join(' ') : '',
    startFrameUrl: shot.endFrameUrl ?? shot.startFrameUrl,
    omniTimecode: isEn
      ? `00:00-00:${String(Math.round(secondDur)).padStart(2, '0')} Continuation beat from previous cut`
      : `00:00–00:${String(Math.round(secondDur)).padStart(2, '0')} Продолжение действия после склейки`,
    cutTransition: shot.cutTransition ?? 'cut',
  };

  return [partA, partB];
}

export function autoAssembleByScript(project: FilmProject): FilmProject {
  const orderMap = new Map<string, number>();
  let order = 0;
  for (const act of project.acts) {
    for (const sc of act.scenes) {
      orderMap.set(sc.id, order++);
    }
  }
  const sorted = [...project.shots].sort((a, b) => {
    const oa = orderMap.get(a.sceneId) ?? 9999;
    const ob = orderMap.get(b.sceneId) ?? 9999;
    if (oa !== ob) return oa - ob;
    return 0;
  });
  return { ...project, shots: sorted };
}

export type MulticamPreset = 'wide' | 'ots' | 'close' | 'low' | 'birds-eye';

export function buildMulticamVariant(
  source: FilmShot,
  preset: MulticamPreset,
  lang: AppLanguage
): FilmShot {
  const isEn = lang === 'en';
  const baseBlocking = source.blocking ?? { heroX: 50, heroZ: 48, camAngleDeg: 0, lightAngleDeg: -35 };

  const specs: Record<
    MulticamPreset,
    {
      suffix: string;
      plan: FilmShot['plan'];
      cameraHeight: NonNullable<FilmShot['cameraHeight']>;
      lensMm: NonNullable<FilmShot['lensMm']>;
      camAngleDeg: number;
      cameraMove: FilmShot['cameraMove'];
    }
  > = {
    wide: {
      suffix: isEn ? 'Cam A · Wide' : 'Кам. A · Общий',
      plan: 'wide',
      cameraHeight: 'eye',
      lensMm: 24,
      camAngleDeg: -10,
      cameraMove: 'static',
    },
    ots: {
      suffix: isEn ? 'Cam B · Over-Shoulder' : 'Кам. B · Из-за плеча',
      plan: 'medium',
      cameraHeight: 'eye',
      lensMm: 50,
      camAngleDeg: 32,
      cameraMove: 'handheld',
    },
    close: {
      suffix: isEn ? 'Cam C · Close-Up' : 'Кам. C · Крупный',
      plan: 'close',
      cameraHeight: 'eye',
      lensMm: 85,
      camAngleDeg: -22,
      cameraMove: 'dolly-in',
    },
    low: {
      suffix: isEn ? 'Cam D · Low Heroic' : 'Кам. D · Снизу',
      plan: 'medium',
      cameraHeight: 'low',
      lensMm: 35,
      camAngleDeg: 18,
      cameraMove: 'tracking',
    },
    'birds-eye': {
      suffix: isEn ? 'Cam E · Bird’s Eye' : 'Кам. E · Сверху',
      plan: 'aerial',
      cameraHeight: 'birds-eye',
      lensMm: 24,
      camAngleDeg: 0,
      cameraMove: 'dolly-out',
    },
  };

  const s = specs[preset];
  return {
    ...source,
    id: makeId('sht'),
    title: `${source.title.split(' · Кам.')[0].split(' · Cam ')[0]} · ${s.suffix}`,
    plan: s.plan,
    cameraHeight: s.cameraHeight,
    lensMm: s.lensMm,
    cameraMove: s.cameraMove,
    approved: false,
    blocking: { ...baseBlocking, camAngleDeg: s.camAngleDeg },
  };
}

/**
 * One-click automatic sound design synced directly to timeline shot cues (Plumar Sound methodology).
 */
export function autoGenerateSoundDesign(project: FilmProject, lang: AppLanguage): SoundCue[] {
  const isEn = lang === 'en';
  const timed = computeShotTimings(project.shots);
  const cues: SoundCue[] = [];

  if (timed.length === 0) return project.soundCues;

  const totalEnd = timed[timed.length - 1].endSec;
  const firstScene = project.acts[0]?.scenes[0];
  const loc = project.locations.find((l) => l.id === firstScene?.locationId);

  // 1. Continuous room tone / ambience bed across the entire cut
  cues.push({
    id: makeId('snd'),
    title: isEn
      ? `Room Tone · ${loc?.name || 'Main Space'}`
      : `Атмосфера места · ${loc?.name || 'Основная локация'}`,
    type: 'ambience',
    sceneId: firstScene?.id ?? '',
    startSec: 0,
    endSec: totalEnd,
    autoGenerated: true,
    tool: 'Mirelo SFX · 48kHz',
    mood: loc?.lighting || (isEn ? 'Unified acoustic bed' : 'Единый живой фон под всеми склейками'),
    note: isEn ? 'Eliminates audio gaps between cuts.' : 'Склеивает все кадры в единое звуковое пространство.',
  });

  // 2. Context-aware Foley FX matched to words inside each shot
  const foleyRules: Array<{ rx: RegExp; ru: string; en: string }> = [
    { rx: /дожд|ливень|storm|rain|мокр/i, ru: 'Шум дождя и капли', en: 'Rain & wet ambience' },
    { rx: /машин|авто|car|road|трасс|двигател|дорог/i, ru: 'Проезд автомобиля и шины', en: 'Passing car & tire roll' },
    { rx: /ветер|шторм|wind|маяк|lighthouse|мор|волн|sea|ocean/i, ru: 'Порывы ветра и шум волн', en: 'Wind gusts & ocean surf' },
    { rx: /шаг|идёт|бежит|footstep|walk|run|снег|snow/i, ru: 'Шаги (Foley в шаг)', en: 'Synced footsteps Foley' },
    { rx: /двер|люк|откры|закры|door|hatch|замок/i, ru: 'Скрип/щелчок двери и металла', en: 'Door / hatch mechanism SFX' },
    { rx: /радио|раци|кассет|телефон|radio|tape|phone|помех/i, ru: 'Щелчок и аналоговый шум радио', en: 'Radio click & tape static' },
    { rx: /огн|костёр|свеч|пожар|fire|flame/i, ru: 'Треск пламени и искры', en: 'Crackling fire & embers' },
    { rx: /толп|город|вокзал|кафе|crowd|city|station|street/i, ru: 'Далёкий гул города/людей', en: 'Distant city & crowd murmur' },
  ];

  for (const item of timed) {
    const blob = `${item.shot.title} ${item.shot.visualPrompt} ${item.shot.omniTimecode ?? ''}`;
    for (const rule of foleyRules) {
      if (rule.rx.test(blob)) {
        cues.push({
          id: makeId('snd'),
          title: `${isEn ? rule.en : rule.ru} (${formatTimecodeShort(item.startSec)})`,
          type: 'sfx',
          sceneId: item.shot.sceneId,
          shotId: item.shot.id,
          startSec: item.startSec,
          endSec: item.endSec,
          autoGenerated: true,
          tool: 'HunyuanVideo-Foley',
          mood: isEn ? `Shot ${item.index + 1}` : `Шот ${item.index + 1}`,
          note: isEn ? 'Synced automatically to on-screen action.' : 'Синхронизировано по действию в кадре.',
        });
        break; // max 1 primary Foley cue per shot for clean timeline
      }
    }

    // Add subtle music rise on wide opening, climax, or final shot
    if (
      item.index === 0 ||
      item.index === timed.length - 1 ||
      (item.shot.plan === 'close' && item.shot.cameraMove === 'dolly-in')
    ) {
      cues.push({
        id: makeId('snd'),
        title:
          item.index === 0
            ? isEn ? 'Opening Theme Pulse' : 'Вступительный музыкальный пульс'
            : item.index === timed.length - 1
              ? isEn ? 'Final Chord & Decay' : 'Финальный аккорд и затухание'
              : isEn ? 'Emotional Tension Swell' : 'Мягкое нарастание напряжения',
        type: 'music',
        sceneId: item.shot.sceneId,
        shotId: item.shot.id,
        startSec: item.startSec,
        endSec: item.endSec,
        autoGenerated: true,
        tool: 'DaVinci Fairlight',
        mood: project.tone || (isEn ? 'Cinematic underscore' : 'Кинематографичная подложка'),
        note: `${formatTimecodeShort(item.startSec)} → ${formatTimecodeShort(item.endSec)}`,
      });
    }
  }

  // Keep user's custom (non-autoGenerated) cues
  const manualCues = project.soundCues.filter((c) => !c.autoGenerated);
  return [...manualCues, ...cues];
}

function parseShotOrdinal(text: string, total: number, fallbackIdx: number): number {
  const low = text.toLowerCase();
  if (/последн|final|last/.test(low)) return Math.max(0, total - 1);
  if (/перв|first/.test(low)) return 0;
  if (/втор|second/.test(low)) return Math.min(total - 1, 1);
  if (/трет|third/.test(low)) return Math.min(total - 1, 2);
  if (/четв[её]рт|fourth/.test(low)) return Math.min(total - 1, 3);
  if (/пят|fifth/.test(low)) return Math.min(total - 1, 4);

  const numMatch = low.match(/(?:шот|кадр|план|shot|clip|#)\s*(\d+)/i) ?? low.match(/\b(\d+)\s*(?:-?[ймг]?)\s*(?:шот|кадр|план|shot)/i);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n >= 1 && n <= total) return n - 1;
  }
  return Math.max(0, Math.min(total - 1, fallbackIdx));
}

function extractSecondsValue(text: string): number | null {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(?:с(?:ек|екунд[уы]?)?|s(?:ec)?)\b/i);
  if (!m) return null;
  const val = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(val) && val > 0 ? val : null;
}

/**
 * Deterministic Russian & English conversational editing parser (Plumar One #m-cut style).
 */
export function parseAndApplyTimelineCommand(
  project: FilmProject,
  rawCommand: string,
  selectedShotId: string | null,
  lang: AppLanguage
): TimelineCommandResult {
  const isEn = lang === 'en';
  const text = rawCommand.trim();
  const low = text.toLowerCase();
  if (!text) {
    return { changed: false, summary: '' };
  }

  // Undo / Redo / Playback
  if (/^(?:отмени|отменить|назад|undo)\b/.test(low)) {
    return { changed: false, action: 'undo', summary: isEn ? 'Undid last edit' : 'Отменено последнее действие' };
  }
  if (/^(?:повтори|верни|redo)\b/.test(low)) {
    return { changed: false, action: 'redo', summary: isEn ? 'Redid edit' : 'Возвращено действие' };
  }
  if (/(?:поставь на паузу|пауз|останови|стоп|pause|stop)/.test(low)) {
    return { changed: false, action: 'pause', summary: isEn ? 'Paused preview' : 'Воспроизведение на паузе' };
  }
  if (/(?:включи|запусти|проиграй|смотреть|play)/.test(low)) {
    return { changed: false, action: 'play', summary: isEn ? 'Playing timeline' : 'Запущен просмотр сборки' };
  }

  // Subtitle toggles
  if (/(?:убери|скрой|спрячь|выключи|hide|off).*субтитр|subtitles?\s*off/.test(low)) {
    return { changed: false, toggleSubtitles: false, summary: isEn ? 'Subtitles hidden' : 'Субтитры скрыты' };
  }
  if (/(?:покажи|включи|добавь|show|enable).*субтитр|subtitles?\s*on/.test(low)) {
    return { changed: false, toggleSubtitles: true, summary: isEn ? 'Subtitles enabled' : 'Субтитры включены' };
  }

  // Auto sound design in 1 command
  if (/(?:подбери|добавь|создай|озвучь|auto).*?(?:звук|шум|фолей|foley|саунд|sound|атмосфер)|озвучь\s+монтаж/.test(low)) {
    const nextCues = autoGenerateSoundDesign(project, lang);
    return {
      changed: true,
      nextProject: { ...project, soundCues: nextCues },
      summary: isEn
        ? `Auto-synced ${nextCues.length} sound cues to timeline`
        : `Звук подобран: ${nextCues.length} синхронных дорожек на монтажном столе`,
    };
  }

  // Auto-assemble in script order
  if (/(?:собери|выстрой|упорядочь|assemble).*?(?:сценари|порядк|script|order)/.test(low)) {
    const assembled = autoAssembleByScript(project);
    return {
      changed: true,
      nextProject: assembled,
      summary: isEn ? 'Timeline snapped to script order' : 'Шоты выстроены строго по порядку сценария',
    };
  }

  const shots = project.shots;
  if (shots.length === 0) {
    return { changed: false, summary: isEn ? 'Add a shot first' : 'Сначала добавьте хотя бы один шот' };
  }

  const fallbackIdx = Math.max(0, shots.findIndex((s) => s.id === selectedShotId));
  const targetIdx = parseShotOrdinal(low, shots.length, fallbackIdx);
  const targetShot = shots[targetIdx];

  // Pace all shots evenly
  if (/(?:все|каждый|all|every).*?(?:шот|кадр|shot)/.test(low) && extractSecondsValue(low)) {
    const dur = Math.min(15, Math.max(1, extractSecondsValue(low)!));
    return {
      changed: true,
      nextProject: { ...project, shots: shots.map((s) => ({ ...s, durationSec: dur })) },
      summary: isEn ? `All shots set to ${dur}s` : `Все шоты выровнены по ${dur} сек`,
    };
  }
  if (/(?:выровняй|сделай).*ритм|dynamic\s+pac/.test(low)) {
    const paced = shots.map((s) => ({
      ...s,
      durationSec: s.plan === 'close' ? 3 : s.plan === 'detail' ? 2.5 : s.plan === 'wide' ? 5 : 4,
    }));
    return {
      changed: true,
      nextProject: { ...project, shots: paced },
      summary: isEn ? 'Applied cinema rhythm pacing' : 'Выровнен кино-ритм: общие длиннее, крупные и детали короче',
    };
  }

  // Swap two shots: "поменяй 1 и 2 шот местами"
  const swapMatch = low.match(/(?:поменяй|swap)\D*(\d+)\D+(\d+)/i);
  if (swapMatch) {
    const a = parseInt(swapMatch[1], 10) - 1;
    const b = parseInt(swapMatch[2], 10) - 1;
    if (a >= 0 && b >= 0 && a < shots.length && b < shots.length && a !== b) {
      const next = [...shots];
      [next[a], next[b]] = [next[b], next[a]];
      return {
        changed: true,
        nextProject: { ...project, shots: next },
        summary: isEn ? `Swapped shots ${a + 1} and ${b + 1}` : `Поменяли местами шоты ${a + 1} и ${b + 1}`,
      };
    }
  }

  // Move to start / end
  if (/(?:перенеси|передвинь|move).*?(?:начал|start|first)/.test(low)) {
    const next = [...shots];
    const [moved] = next.splice(targetIdx, 1);
    next.unshift(moved);
    return {
      changed: true,
      nextProject: { ...project, shots: next },
      selectShotId: moved.id,
      summary: isEn ? `Moved shot ${targetIdx + 1} to start` : `Шот ${targetIdx + 1} перенесён в начало`,
    };
  }
  if (/(?:перенеси|передвинь|move).*?(?:конец|end|last)/.test(low)) {
    const next = [...shots];
    const [moved] = next.splice(targetIdx, 1);
    next.push(moved);
    return {
      changed: true,
      nextProject: { ...project, shots: next },
      selectShotId: moved.id,
      summary: isEn ? `Moved shot ${targetIdx + 1} to end` : `Шот ${targetIdx + 1} перенесён в конец`,
    };
  }

  // Split shot
  if (/(?:разрежь|раздели|распили|split)/.test(low)) {
    const [p1, p2] = splitShotAtMidpoint(targetShot, lang);
    const next = [...shots];
    next.splice(targetIdx, 1, p1, p2);
    return {
      changed: true,
      nextProject: { ...project, shots: next },
      selectShotId: p2.id,
      summary: isEn ? `Split shot ${targetIdx + 1} into two` : `Шот ${targetIdx + 1} разрезан на 2 части`,
    };
  }

  // Duplicate shot
  if (/(?:продублируй|дублируй|скопируй|duplicate|clone)/.test(low)) {
    const copy: FilmShot = { ...targetShot, id: makeId('sht'), title: `${targetShot.title} (2)`, approved: false };
    const next = [...shots];
    next.splice(targetIdx + 1, 0, copy);
    return {
      changed: true,
      nextProject: { ...project, shots: next },
      selectShotId: copy.id,
      summary: isEn ? `Duplicated shot ${targetIdx + 1}` : `Создана копия шота ${targetIdx + 1}`,
    };
  }

  // Delete / remove shot
  if (/(?:удали|вырежи|убери|delete|remove|cut\s+out)/.test(low)) {
    if (shots.length <= 1) {
      return { changed: false, summary: isEn ? 'Cannot delete the only shot' : 'Нельзя удалить единственный шот' };
    }
    const next = shots.filter((_, idx) => idx !== targetIdx);
    return {
      changed: true,
      nextProject: { ...project, shots: next },
      selectShotId: next[Math.min(targetIdx, next.length - 1)]?.id,
      summary: isEn ? `Removed shot ${targetIdx + 1}` : `Удалён шот ${targetIdx + 1}`,
    };
  }

  // Approve take
  if (/(?:утверди|одобри|зафиксируй|approve|lock)/.test(low)) {
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, approved: true } : s)),
      },
      summary: isEn ? `Approved shot ${targetIdx + 1}` : `Шот ${targetIdx + 1} утверждён в чистовую сборку`,
    };
  }

  // Slow-mo / Speed
  if (/(?:слоумо|замедл|slow\s*mo|0[.,]5x)/.test(low)) {
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, speedRate: 0.5 } : s)),
      },
      summary: isEn ? `Shot ${targetIdx + 1} set to 0.5× slow motion` : `На шоте ${targetIdx + 1} включено замедление 0.5×`,
    };
  }
  if (/(?:ускор|speed\s*up|1[.,]5x|2x)/.test(low)) {
    const rate = /2x|вдвое/.test(low) ? 2 : 1.5;
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, speedRate: rate } : s)),
      },
      summary: isEn ? `Shot ${targetIdx + 1} sped up to ${rate}×` : `Шот ${targetIdx + 1} ускорен до ${rate}×`,
    };
  }

  // Shorten / lengthen / exact duration
  const secVal = extractSecondsValue(low);
  if (/(?:короч|укороти|сократи|обрежь|shorter|trim)/.test(low)) {
    const delta = secVal ?? 1;
    const nextDur = Math.max(1, Number((targetShot.durationSec - delta).toFixed(1)));
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, durationSec: nextDur } : s)),
      },
      selectShotId: targetShot.id,
      summary: isEn
        ? `Shot ${targetIdx + 1} trimmed to ${nextDur}s`
        : `Шот ${targetIdx + 1} стал короче: ${nextDur} сек`,
    };
  }
  if (/(?:длинн|удлини|продли|растяни|longer|extend)/.test(low)) {
    const delta = secVal ?? 1.5;
    const nextDur = Math.min(15, Number((targetShot.durationSec + delta).toFixed(1)));
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, durationSec: nextDur } : s)),
      },
      selectShotId: targetShot.id,
      summary: isEn
        ? `Shot ${targetIdx + 1} extended to ${nextDur}s`
        : `Шот ${targetIdx + 1} удлинён: ${nextDur} сек`,
    };
  }
  if (secVal !== null && /(?:сделай|поставь|длительность|set|duration)/.test(low)) {
    const nextDur = Math.min(15, Math.max(1, secVal));
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, durationSec: nextDur } : s)),
      },
      selectShotId: targetShot.id,
      summary: isEn ? `Shot ${targetIdx + 1} set to ${nextDur}s` : `Длина шота ${targetIdx + 1}: ${nextDur} сек`,
    };
  }

  // Transitions
  if (/(?:переход|склейк|наплыв|transition|crossfade|j-cut|l-cut|whip)/.test(low)) {
    let transition: CutTransitionType = 'crossfade';
    if (/ч[её]рн|black/.test(low)) transition = 'fade-black';
    else if (/ж[её]стк|прям|hard|cut\b/.test(low)) transition = 'cut';
    else if (/хл[её]ст|whip|резк/.test(low)) transition = 'whip';
    else if (/j-?cut/.test(low)) transition = 'j-cut';
    else if (/l-?cut/.test(low)) transition = 'l-cut';
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, cutTransition: transition } : s)),
      },
      selectShotId: targetShot.id,
      summary: isEn
        ? `Shot ${targetIdx + 1} transition → ${transition}`
        : `На шоте ${targetIdx + 1} установлен переход «${transition}»`,
    };
  }

  // Color grade
  if (/(?:нуар|ч\/б|черно-бел|noir|b&w)/.test(low)) {
    return setGrade(project, targetIdx, 'noir', isEn);
  }
  if (/(?:т[её]пл|золот|warm|gold)/.test(low)) {
    return setGrade(project, targetIdx, 'warm-gold', isEn);
  }
  if (/(?:рассвет|dawn)/.test(low)) {
    return setGrade(project, targetIdx, 'dawn', isEn);
  }

  // Plumar Dutch Angle (Roll) & Dynamic Camera
  if (/(?:наклон|голландск|roll|dutch)/.test(low)) {
    const deg = /убери|выровняй|0/.test(low) ? 0 : 10;
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, cameraRollDeg: deg } : s)),
      },
      selectShotId: targetShot.id,
      summary: isEn
        ? `Shot ${targetIdx + 1} Dutch angle ${deg}°`
        : `Шот ${targetIdx + 1}: наклон горизонта ${deg}°`,
    };
  }
  if (/(?:тряск|динамичн.*камер|ручн.*камер|dynamic\s+camera|shake)/.test(low)) {
    const weight = /убери|спокойн|штатив|0/.test(low) ? 0 : 65;
    return {
      changed: true,
      nextProject: {
        ...project,
        shots: shots.map((s, idx) => (idx === targetIdx ? { ...s, dynamicCamera: weight } : s)),
      },
      selectShotId: targetShot.id,
      summary: isEn
        ? `Shot ${targetIdx + 1} dynamic camera weight ${weight}%`
        : `Шот ${targetIdx + 1}: живая динамика камеры ${weight}%`,
    };
  }

  return {
    changed: false,
    summary: isEn
      ? 'Try: “shorten shot 2”, “split shot 1”, “slow mo”, “auto sound”, or “assemble by script”.'
      : 'Попробуйте: «укороти 2 шот», «разрежь 1 шот», «слоумо», «озвучь монтаж» или «собери по сценарию».',
  };
}

function setGrade(
  project: FilmProject,
  targetIdx: number,
  grade: ShotColorGrade,
  isEn: boolean
): TimelineCommandResult {
  return {
    changed: true,
    nextProject: {
      ...project,
      shots: project.shots.map((s, idx) => (idx === targetIdx ? { ...s, colorGrade: grade } : s)),
    },
    selectShotId: project.shots[targetIdx]?.id,
    summary: isEn ? `Shot ${targetIdx + 1} color grade → ${grade}` : `Шот ${targetIdx + 1}: цветокор «${grade}»`,
  };
}
