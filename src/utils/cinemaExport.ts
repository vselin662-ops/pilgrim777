import { makeId } from '../data/filmStudioConfig';
import type { FilmProject, FilmShot } from '../types/filmStudio';
import type { AppLanguage } from '../types/piligrim';

export interface ProjectQcFinding {
  id: string;
  severity: 'warn' | 'info';
  area: string;
  message: string;
  fixHint: string;
}

/**
 * Compiles a timecode-locked Seedance 2.6 Omni-Reference / Keyframes / Video Edit / Video Extend prompt
 * binding uploaded hero anchors, location lookbooks, and audio cues into a copy-ready production spec.
 */
export function buildOmniReferencePrompt(
  project: FilmProject,
  shot: FilmShot,
  lang: AppLanguage
): string {
  const isEn = lang === 'en';
  const speaker = project.characters.find((c) => c.id === shot.speakerId);
  const scene = project.acts
    .flatMap((a) => a.scenes)
    .find((s) => s.id === shot.sceneId);
  const location = project.locations.find((l) => l.id === scene?.locationId);

  const refs: string[] = [];
  if (speaker) {
    refs.push(
      `@img1(${speaker.name}${speaker.age ? `, ${speaker.age}` : ''}${
        speaker.appearance ? ` — ${speaker.appearance}` : ''
      }${speaker.costume ? `, ${speaker.costume}` : ''})`
    );
  }
  if (location) {
    refs.push(
      `@img${refs.length + 1}(${location.name}${location.lighting ? `, ${location.lighting}` : ''}${
        location.palette ? `, palette: ${location.palette}` : ''
      })`
    );
  }
  if (shot.startFrameUrl) {
    refs.push(`@start_frame(uploaded)`);
  }
  if (shot.endFrameUrl) {
    refs.push(`@end_frame(uploaded)`);
  }
  if (shot.dialogue.trim()) {
    refs.push(`@aud1(DX 48kHz ElevenLabs/Sync: «${shot.dialogue.trim()}»)`);
  }

  const dur = Math.max(2, shot.durationSec || 5);
  const midSec = Math.max(1, Math.floor(dur / 2));
  const modeTag =
    shot.shotMode === 'video-edit'
      ? 'VIDEO EDIT (4-30s)'
      : shot.shotMode === 'video-extend'
        ? 'VIDEO EXTEND'
        : shot.shotMode === 'keyframes'
          ? 'KEYFRAMES (Start→End)'
          : 'OMNI REFERENCE (Seedance 2.6)';

  const tc =
    shot.omniTimecode?.trim() ||
    (isEn
      ? `00:00-00:${String(midSec).padStart(2, '0')} Establish @img1 in @img2, ${shot.plan} framing, ${shot.cameraMove}; 00:${String(
          midSec
        ).padStart(2, '0')}-00:${String(dur).padStart(2, '0')} Complete motion cleanly without morphing`
      : `00:00–00:${String(midSec).padStart(2, '0')} В кадре @img1 и @img2, план ${shot.plan}, камера ${shot.cameraMove}; 00:${String(
          midSec
        ).padStart(2, '0')}–00:${String(dur).padStart(2, '0')} завершение физического действия без морфинга`);

  return [
    `[${shot.recommendedModel || 'Seedance 2.6'} · ${modeTag} · ${project.aspectRatio} · ${
      project.resolution || '4K'
    } · ${dur}s]`,
    refs.length ? `${isEn ? 'Refs' : 'Якоря'}: ${refs.join(' + ')}` : '',
    shot.visualPrompt.trim() ? `${isEn ? 'Action' : 'Кадр'}: ${shot.visualPrompt.trim()}` : '',
    `${isEn ? 'Timecodes' : 'Таймкод'}: ${tc}`,
    shot.audioNote ? `${isEn ? 'Audio Rule' : 'Звук'}: ${shot.audioNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Generates an Academy Software Foundation OpenTimelineIO (.otio) JSON timeline
 * compatible with DaVinci Resolve, Adobe Premiere, and pro post-production pipelines.
 */
export function buildOpenTimelineIOJson(project: FilmProject): string {
  const fps = 24;
  const rt = (seconds: number) => ({
    OTIO_SCHEMA: 'RationalTime.1',
    rate: fps,
    value: Math.max(1, Math.round(seconds * fps)),
  });

  const videoClips = project.shots.map((shot, idx) => {
    const dur = Math.max(1, Number(shot.durationSec) || 4);
    const speaker = project.characters.find((c) => c.id === shot.speakerId);
    return {
      OTIO_SCHEMA: 'Clip.1',
      name: `${String(idx + 1).padStart(2, '0')}_${shot.title}`,
      source_range: {
        OTIO_SCHEMA: 'TimeRange.1',
        start_time: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: 0 },
        duration: rt(dur),
      },
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: `renders/${String(idx + 1).padStart(2, '0')}_${
          (shot.recommendedModel || 'seedance_2_6').toLowerCase().replace(/[^a-z0-9]+/g, '_')
        }.mp4`,
        available_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: 0 },
          duration: rt(dur),
        },
      },
      metadata: {
        nagrani_ai: {
          shotMode: shot.shotMode ?? 'omni',
          recommendedModel: shot.recommendedModel ?? 'Seedance 2.6',
          plan: shot.plan,
          cameraMove: shot.cameraMove,
          speaker: speaker?.name ?? '',
          visualPrompt: shot.visualPrompt,
          omniTimecode: shot.omniTimecode ?? '',
          aspectRatio: project.aspectRatio,
          resolution: project.resolution ?? '4K',
        },
      },
    };
  });

  const dialogueItems = project.shots.map((shot, idx) => {
    const dur = Math.max(1, Number(shot.durationSec) || 4);
    if (!shot.dialogue.trim()) {
      return {
        OTIO_SCHEMA: 'Gap.1',
        name: `gap_${idx + 1}`,
        source_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: 0 },
          duration: rt(dur),
        },
      };
    }
    const speaker = project.characters.find((c) => c.id === shot.speakerId);
    return {
      OTIO_SCHEMA: 'Clip.1',
      name: `DX_${String(idx + 1).padStart(2, '0')}_${speaker?.name || 'Hero'}`,
      source_range: {
        OTIO_SCHEMA: 'TimeRange.1',
        start_time: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: 0 },
        duration: rt(dur),
      },
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: `audio/dx_${String(idx + 1).padStart(2, '0')}.wav`,
      },
      metadata: {
        nagrani_dx: {
          speaker: speaker?.name ?? '',
          voiceActor: speaker?.voiceActor ?? 'Charon',
          line: shot.dialogue,
          syncTool: 'Sync Labs / ElevenLabs 48kHz',
        },
      },
    };
  });

  const foleyItems = project.shots.map((shot, idx) => {
    const dur = Math.max(1, Number(shot.durationSec) || 4);
    return {
      OTIO_SCHEMA: 'Clip.1',
      name: `FX_${String(idx + 1).padStart(2, '0')}`,
      source_range: {
        OTIO_SCHEMA: 'TimeRange.1',
        start_time: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: 0 },
        duration: rt(dur),
      },
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: `audio/foley_${String(idx + 1).padStart(2, '0')}.wav`,
      },
      metadata: {
        nagrani_fx: {
          note: shot.audioNote || 'HunyuanVideo-Foley + Mirelo Room Tone 48kHz',
        },
      },
    };
  });

  const otio = {
    OTIO_SCHEMA: 'Timeline.1',
    name: project.title,
    global_start_time: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: 0 },
    metadata: {
      generator: 'PILIGRIM NA GRANI AI Studio',
      aspectRatio: project.aspectRatio,
      resolution: project.resolution ?? '4K',
      visualStyle: project.visualStyle,
      soundPipeline: '4-Stem 48kHz/24-bit (DX + Sync + Foley + Atmos)',
    },
    tracks: {
      OTIO_SCHEMA: 'Stack.1',
      name: 'tracks',
      children: [
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'V1 - AI Picture Master',
          kind: 'Video',
          children: videoClips,
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'A1 - Dialogue DX 48kHz',
          kind: 'Audio',
          children: dialogueItems,
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'A2 - Foley & Atmos 48kHz',
          kind: 'Audio',
          children: foleyItems,
        },
      ],
    },
  };

  return JSON.stringify(otio, null, 2);
}

/**
 * Deterministic Pre-Flight QC Inspector checking for real production flaws before rendering.
 */
export function runProjectQcInspector(
  project: FilmProject,
  lang: AppLanguage
): ProjectQcFinding[] {
  const isEn = lang === 'en';
  const findings: ProjectQcFinding[] = [];

  project.characters.forEach((ch) => {
    if (!ch.appearance.trim() && !ch.avatarDataUrl) {
      findings.push({
        id: `qc-char-${ch.id}`,
        severity: 'warn',
        area: isEn ? `Cast · ${ch.name}` : `Герой · ${ch.name}`,
        message: isEn
          ? 'No portrait or appearance anchor locked — character face will drift across cuts.'
          : 'Не загружен портрет и нет описания внешности — лицо «поплывёт» на 2–3 шоте.',
        fixHint: isEn ? 'Upload portrait or write age + wardrobe.' : 'Добавьте фото или приметы.',
      });
    }
  });

  project.locations.forEach((loc) => {
    if (!loc.lighting.trim() && !loc.imageDataUrl) {
      findings.push({
        id: `qc-loc-${loc.id}`,
        severity: 'info',
        area: isEn ? `Set · ${loc.name}` : `Локация · ${loc.name}`,
        message: isEn
          ? 'Missing physical light source (window, lantern, fire) — risk of glossy AI lighting.'
          : 'Не указан физический источник света (окно, фонарь, лампа) — картинка может дать «нейро-пластик».',
        fixHint: isEn ? 'Specify one real light source.' : 'Укажите реальный источник света.',
      });
    }
  });

  project.shots.forEach((sh, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const isMuse = /muse\s*video/i.test(sh.recommendedModel || '');
    if (isMuse && !/(mute|немой|без.*звук)/i.test(sh.audioNote || '')) {
      findings.push({
        id: `qc-muse-${sh.id}`,
        severity: 'warn',
        area: `${isEn ? 'Shot' : 'Шот'} ${num}`,
        message: isEn
          ? 'Muse Video 2 must be muted (Video Only) + dubbed via 48 kHz DX + Sync Labs.'
          : 'Для Muse Video 2 не отключён встроенный звук — речь зазвучит искусственно.',
        fixHint: isEn ? 'Auto-fix mutes picture & binds DX.' : 'Авто-фикс поставит Mute + отдельный звук.',
      });
    }

    if (sh.dialogue.trim()) {
      const words = sh.dialogue.trim().split(/\s+/).length;
      const maxWords = Math.max(4, Math.round((sh.durationSec || 4) * 2.3));
      if (words > maxWords) {
        findings.push({
          id: `qc-dx-${sh.id}`,
          severity: 'warn',
          area: `${isEn ? 'Shot' : 'Шот'} ${num} · DX`,
          message: isEn
            ? `Line has ${words} words for a ${sh.durationSec}s shot (lip-sync will rush).`
            : `Слишком длинная реплика (${words} сл.) для ${sh.durationSec}с — губы не успеют за текстом.`,
          fixHint: isEn ? 'Trim line or extend shot duration.' : 'Сократите фразу или увеличьте секунды.',
        });
      }
    }

    if (!sh.omniTimecode?.trim() && (sh.shotMode === 'omni' || !sh.shotMode)) {
      findings.push({
        id: `qc-tc-${sh.id}`,
        severity: 'info',
        area: `${isEn ? 'Shot' : 'Шот'} ${num} · Seedance 2.6`,
        message: isEn
          ? 'No second-by-second Omni timecode beats yet.'
          : 'Нет посекундной разметки Omni-таймкода для Seedance 2.6.',
        fixHint: isEn ? 'Auto-fix builds timecodes.' : 'Авто-фикс расставит таймкоды.',
      });
    }
  });

  if (project.soundCues.length === 0) {
    findings.push({
      id: 'qc-sound-empty',
      severity: 'warn',
      area: isEn ? '4-Stem Audio' : 'Кинозвук 48 kHz',
      message: isEn
        ? 'No Room Tone or Foley layers added — cuts will sound abrupt.'
        : 'Не добавлены дорожки Room Tone и Foley — склейки между шотами будут слышны.',
      fixHint: isEn ? 'Add Atmos + Foley stems.' : 'Авто-фикс добавит Room Tone и Foley.',
    });
  }

  return findings;
}

/**
 * Applies clean mechanical QC fixes (mutes Muse Video 2 audio notes, builds missing Omni timecodes, adds baseline Atmos/Foley stems).
 */
export function autoFixProjectQcDefects(
  project: FilmProject,
  lang: AppLanguage
): FilmProject {
  const isEn = lang === 'en';
  const fixedShots = project.shots.map((sh) => {
    const isMuse = /muse\s*video/i.test(sh.recommendedModel || '');
    const dur = Math.max(2, sh.durationSec || 5);
    const mid = Math.max(1, Math.floor(dur / 2));

    let nextAudioNote = sh.audioNote;
    if (isMuse && !/(mute|немой|без.*звук)/i.test(nextAudioNote || '')) {
      nextAudioNote = isEn
        ? 'MUTED video + ElevenLabs 48kHz DX + Sync Labs + HunyuanVideo-Foley'
        : 'Видео БЕЗ ЗВУКА (muted) + озвучка 48 kHz + Sync Labs + HunyuanVideo-Foley';
    }

    const nextTimecode =
      sh.omniTimecode?.trim() ||
      (isEn
        ? `00:00-00:${String(mid).padStart(2, '0')} Set ${sh.plan} framing (${sh.cameraMove}); 00:${String(
            mid
          ).padStart(2, '0')}-00:${String(dur).padStart(2, '0')} Deliver clean physical beat`
        : `00:00–00:${String(mid).padStart(2, '0')} План ${sh.plan}, камера ${sh.cameraMove}; 00:${String(
            mid
          ).padStart(2, '0')}–00:${String(dur).padStart(2, '0')} чистое завершение движения`);

    return {
      ...sh,
      shotMode: sh.shotMode ?? (sh.startFrameUrl || sh.endFrameUrl ? 'keyframes' : 'omni'),
      audioNote: nextAudioNote,
      omniTimecode: nextTimecode,
    };
  });

  const fixedCues =
    project.soundCues.length > 0
      ? project.soundCues
      : [
          {
            id: makeId('snd'),
            title: isEn ? 'Continuous Room Tone (Atmos)' : 'Единый тон комнаты (Room Tone)',
            type: 'ambience' as const,
            sceneId: project.acts[0]?.scenes[0]?.id ?? '',
            tool: 'Mirelo SFX + DaVinci Fairlight',
            mood: isEn ? 'Unified acoustic room floor' : 'Связное живое пространство без швов',
            note: isEn ? '48kHz base layer across all cuts.' : 'Слой 48 kHz под всей сценой.',
          },
          {
            id: makeId('snd'),
            title: isEn ? 'Frame-Accurate Foley (FX)' : 'Детали и шаги (Foley FX)',
            type: 'sfx' as const,
            sceneId: project.acts[0]?.scenes[0]?.id ?? '',
            tool: 'HunyuanVideo-Foley',
            mood: isEn ? 'Physical movement sync' : 'Точная синхронизация шагов и предметов',
            note: isEn ? 'Generated directly from finished video frames.' : 'Подкладывается по готовому видеопотоку.',
          },
        ];

  return {
    ...project,
    shots: fixedShots,
    soundCues: fixedCues,
  };
}
