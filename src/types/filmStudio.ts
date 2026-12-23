export type StudioMode = 'photo' | 'frame2frame' | 'short' | 'film';

export type FilmAspectRatio = '2.39:1' | '21:9' | '16:9' | '4:3' | '9:16' | '1:1';

export type ResolutionTarget = '720p' | '1080p' | '4K';

export type ShotProductionMode = 'keyframes' | 'omni' | 'video-edit' | 'video-extend';

export type VoiceActorId = 'Charon' | 'Kore' | 'Fenrir' | 'Puck' | 'Zephyr';

export type FilmStepId =
  | 'idea'
  | 'script'
  | 'cast'
  | 'lookbook'
  | 'storyboard'
  | 'frame2frame'
  | 'audio'
  | 'timeline'
  | 'export';

export type ShotPlan = 'wide' | 'medium' | 'close' | 'detail' | 'aerial';

export type CameraMove =
  | 'static'
  | 'dolly-in'
  | 'dolly-out'
  | 'pan'
  | 'tracking'
  | 'handheld';

export type TransitionStyle = 'smooth' | 'dolly-in' | 'pan' | 'dynamic' | 'gentle';

export type ShotStatus = 'idea' | 'keyframe' | 'video' | 'audio' | 'timeline';

export interface FilmCharacter {
  id: string;
  name: string;
  role: string;
  age: string;
  appearance: string;
  costume: string;
  voiceProfile: string;
  voiceActor?: VoiceActorId;
  avatarDataUrl?: string;
  notes: string;
}

export interface FilmLocation {
  id: string;
  name: string;
  era: string;
  lighting: string;
  palette: string;
  imageDataUrl?: string;
  description: string;
}

export interface FilmScene {
  id: string;
  title: string;
  locationId: string;
  timeOfDay: string;
  minutesEstimate?: number;
  summary: string;
  scriptText: string;
}

export interface FilmAct {
  id: string;
  title: string;
  goal: string;
  scenes: FilmScene[];
}

export interface FilmShot {
  id: string;
  actId: string;
  sceneId: string;
  title: string;
  durationSec: number;
  plan: ShotPlan;
  cameraMove: CameraMove;
  shotMode?: ShotProductionMode;
  recommendedModel?: string;
  visualPrompt: string;
  omniTimecode?: string;
  dialogue: string;
  speakerId: string;
  audioNote: string;
  startFrameUrl?: string;
  endFrameUrl?: string;
  transitionStyle?: TransitionStyle;
  transitionNote?: string;
  status: ShotStatus;
}

export interface SoundCue {
  id: string;
  title: string;
  type: 'music' | 'ambience' | 'sfx';
  sceneId: string;
  tool?: string;
  mood: string;
  note: string;
}

export interface FilmCrewNotes {
  showrunnerSummary: string;
  criticSummary: string;
  autoCorrected: boolean;
  updatedAt: string;
}

export interface FilmProject {
  id: string;
  mode: StudioMode;
  title: string;
  logline: string;
  genre: string;
  targetMinutes: number;
  targetSeconds: number;
  aspectRatio: FilmAspectRatio;
  resolution?: ResolutionTarget;
  visualStyle: string;
  tone: string;
  activeStep: FilmStepId;
  updatedAt: string;
  crewNotes?: FilmCrewNotes;
  acts: FilmAct[];
  characters: FilmCharacter[];
  locations: FilmLocation[];
  shots: FilmShot[];
  soundCues: SoundCue[];
}
