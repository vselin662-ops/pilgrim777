export type AppTab = 'tunnel' | 'messenger' | 'subscription' | 'settings';

export type AppLanguage = 'ru' | 'en';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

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
  autoConnect: boolean;
  killSwitch: boolean;
  seamlessRoaming: boolean;
  biometricDeviceApproval: boolean;
}

export interface SupportMessage {
  id: string;
  sender: 'user' | 'support';
  text: string;
  time: string;
}
