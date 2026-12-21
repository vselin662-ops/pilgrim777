export type AppTab =
  | 'tunnel'
  | 'messenger'
  | 'card'
  | 'ai-studio'
  | 'ai-speaker'
  | 'crypto'
  | 'subscription'
  | 'settings';

export type AppLanguage = 'ru' | 'en';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

export type ProtocolMode =
  | 'Авто'
  | 'SLN-3 UDP'
  | 'SLN-3 Split-16K'
  | 'SLN-3 Bridge/TURN'
  | 'Резерв';

export interface VerseStudyPack {
  summary: string;
  historicalContext: string;
  exegesis: string;
  theologyAndLife: string;
  sourceAuthor: string;
}

export interface BibleVerse {
  text: string;
  reference: string;
  image?: string;
  era?: string;
  commentary?: string;
  deepDive?: VerseStudyPack;
}

export interface PlanTier {
  id: string;
  devicesLimit: number;
  label: string;
  priceRub: number;
  perMonthNote: string;
  speedPolicy: string;
}

export interface LinkedDevice {
  id: string;
  name: string;
  platform: string;
  addedAt: string;
  isCurrent: boolean;
  lastActive: string;
}

export interface SplitAppItem {
  id: string;
  name: string;
  packageName: string;
  bypassVpn: boolean;
}

export interface UserSettings {
  killSwitch: boolean;
}

export interface SupportMessage {
  id: string;
  sender: 'user' | 'support';
  text: string;
  time: string;
}
