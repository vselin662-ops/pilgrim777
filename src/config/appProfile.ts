export type AppProfile = 'vpn' | 'nagrani' | 'ai' | 'full';

const VALID_PROFILES: ReadonlyArray<AppProfile> = ['vpn', 'nagrani', 'ai', 'full'];

function normalizeProfile(raw: string | undefined | null): AppProfile | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if ((VALID_PROFILES as ReadonlyArray<string>).includes(clean)) {
    return clean as AppProfile;
  }
  return null;
}

/**
 * Compile-time profile set by VITE_APP_PROFILE during `vite build`.
 * When locked to a standalone build ('vpn', 'nagrani', or 'ai'), URL query
 * overrides are ignored so users cannot switch into removed modules.
 */
export const COMPILED_APP_PROFILE: AppProfile | null = normalizeProfile(
  import.meta.env.VITE_APP_PROFILE
);

export const INCLUDE_MESSENGER_BUNDLE =
  COMPILED_APP_PROFILE === null ||
  COMPILED_APP_PROFILE === 'full' ||
  COMPILED_APP_PROFILE === 'nagrani';

export const INCLUDE_AI_STUDIO_BUNDLE =
  COMPILED_APP_PROFILE === null ||
  COMPILED_APP_PROFILE === 'full' ||
  COMPILED_APP_PROFILE === 'ai';

export const INCLUDE_LEGACY_ECOSYSTEM_BUNDLE =
  COMPILED_APP_PROFILE === null || COMPILED_APP_PROFILE === 'full';

export function resolveAppProfile(): AppProfile {
  if (COMPILED_APP_PROFILE && COMPILED_APP_PROFILE !== 'full') {
    return COMPILED_APP_PROFILE;
  }
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = normalizeProfile(params.get('app'));
      if (fromQuery) return fromQuery;
      if (params.get('call')) return 'nagrani';
    } catch {
      // ignore malformed URL
    }
  }
  return COMPILED_APP_PROFILE ?? 'full';
}

export const PROFILE_TITLES: Record<AppProfile, { ru: string; en: string; descRu: string; descEn: string }> = {
  vpn: {
    ru: 'Pilgrim VPN',
    en: 'Pilgrim VPN',
    descRu: 'Защищённый туннель SLN-3, Синодальная Библия и глубокий разбор Писания.',
    descEn: 'Encrypted SLN-3 tunnel, Synodal Bible, and deep scripture study.',
  },
  nagrani: {
    ru: 'НА ГРАНИ',
    en: 'NA GRANI',
    descRu: 'Мессенджер, видео-шестигранники, истории, звонки и прямые эфиры.',
    descEn: 'Messenger, hex video notes, stories, calls, and live streams.',
  },
  ai: {
    ru: 'АИ НА ГРАНИ',
    en: 'NA GRANI AI',
    descRu: 'Мультимодельная AI-студия для текста, изображений, видео и звука.',
    descEn: 'Multi-model AI studio for text, images, video, and audio.',
  },
  full: {
    ru: 'PILGRIM',
    en: 'PILIGRIM',
    descRu: 'Единое приложение: защищённый туннель SLN-3, видеосвязь «НА ГРАНИ», карта, AI Studio и будущие сервисы.',
    descEn: 'Unified workspace: SLN-3 VPN tunnel, NA GRANI messenger & video meetings, card & AI ecosystem.',
  },
};
