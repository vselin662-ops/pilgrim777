import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Compass,
  CreditCard,
  Film,
  Hexagon,
  Menu,
  MessageCircle,
  Shield,
  ShieldCheck,
  Sliders,
  Speaker,
  Wallet,
  X,
} from 'lucide-react';
import { AmbassadorSupportSheet } from './components/AmbassadorSupportSheet';
import { DoveFlight } from './components/DoveFlight';
import { HexagonShaderButton } from './components/HexagonShaderButton';
import type { GuestCallEntry } from './components/messenger/MessengerHub';
import { PilgrimBackdrop } from './components/PilgrimBackdrop';
import { SettingsView } from './components/SettingsView';
import { SubscriptionView } from './components/SubscriptionView';
import { WelcomeOnboarding } from './components/WelcomeOnboarding';
import {
  INCLUDE_AI_STUDIO_BUNDLE,
  INCLUDE_LEGACY_ECOSYSTEM_BUNDLE,
  INCLUDE_MESSENGER_BUNDLE,
  PROFILE_TITLES,
  resolveAppProfile,
} from './config/appProfile';
import { pickNextVerseIndex, SYNODAL_VERSES } from './data/bibleVerses';
import { getVerseStudy } from './data/verseDeepDives';
import {
  isNativeAndroidBridgeAvailable,
  parseNativeVpnStatus,
  readNativeStatusRaw,
  requestNativeToggleVpn,
  syncNativeBypassPackages,
  syncNativeKillSwitch,
  syncNativeRouteMode,
  triggerNativeHaptic,
} from './services/piligrimNative';
import type {
  AppLanguage,
  AppTab,
  ConnectionState,
  LinkedDevice,
  PlanTier,
  ProtocolMode,
  SplitAppItem,
  UserSettings,
} from './types/piligrim';

const PLANS_BY_LANG: Record<AppLanguage, PlanTier[]> = {
  ru: [
    {
      id: 'plan-400',
      devicesLimit: 3,
      label: 'Единый тариф',
      priceRub: 400,
      perMonthNote: '1 владелец · до 3 своих устройств',
      speedPolicy: 'Без лимита скорости',
    },
  ],
  en: [
    {
      id: 'plan-400',
      devicesLimit: 3,
      label: 'Unified Plan',
      priceRub: 400,
      perMonthNote: '1 owner · up to 3 personal devices',
      speedPolicy: 'Unlimited speed',
    },
  ],
};

function detectCurrentDevices(): LinkedDevice[] {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const hasNative = typeof window !== 'undefined' && Boolean(window.PiligrimNative);
  let name = 'Это устройство';
  let platform = 'Web';
  if (hasNative || /Android/i.test(ua)) {
    name = 'Android-смартфон';
    platform = 'Android';
  } else if (/iPhone|iPad/i.test(ua)) {
    name = 'Apple iOS';
    platform = 'iOS';
  } else if (/Mac/i.test(ua)) {
    name = 'Mac';
    platform = 'macOS';
  } else if (/Windows/i.test(ua)) {
    name = 'ПК';
    platform = 'Windows';
  } else if (/Linux/i.test(ua)) {
    name = 'Linux';
    platform = 'Linux';
  }
  return [
    {
      id: 'dev-current',
      name,
      platform,
      addedAt: 'Сейчас',
      isCurrent: true,
      lastActive: 'Активно',
    },
  ];
}

const INITIAL_APPS: SplitAppItem[] = [
  { id: 'app-1', name: 'СберБанк Онлайн', packageName: 'ru.sberbankmobile', bypassVpn: true },
  { id: 'app-2', name: 'Госуслуги', packageName: 'ru.rostel.gosuslugi', bypassVpn: true },
  { id: 'app-3', name: 'YouTube', packageName: 'com.google.android.youtube', bypassVpn: false },
  { id: 'app-4', name: 'Instagram', packageName: 'com.instagram.android', bypassVpn: false },
];

const CONSENT_KEY = 'pilgrim_vpn_disclosure_ok';
const ONBOARDING_SEEN_KEY = 'pilgrim_onboarding_seen_v1';

function SpinningMiniHex() {
  return (
    <span className="relative inline-flex items-center justify-center w-6 h-6 shrink-0">
      <motion.svg
        viewBox="0 0 24 24"
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 7, ease: 'linear' }}
        className="w-6 h-6 drop-shadow-[0_0_8px_rgba(231,207,162,0.85)]"
        fill="none"
        aria-hidden="true"
      >
        <polygon
          points="12,2 20.6,7 20.6,17 12,22 3.4,17 3.4,7"
          stroke="#FFF3D6"
          strokeWidth="1.75"
        />
      </motion.svg>
      <motion.svg
        viewBox="0 0 24 24"
        animate={{ rotate: -360 }}
        transition={{ repeat: Infinity, duration: 5, ease: 'linear' }}
        className="absolute inset-0 w-6 h-6"
        fill="none"
        aria-hidden="true"
      >
        <polygon
          points="12,6 17.2,9 17.2,15 12,18 6.8,15 6.8,9"
          stroke="#D6B87C"
          strokeWidth="1.25"
        />
      </motion.svg>
    </span>
  );
}

function readInitialGuestCall(): GuestCallEntry | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const callCode = params.get('call')?.trim();
    if (!callCode) return null;
    const hostName = params.get('host')?.trim() || undefined;
    return {
      meetingId: callCode.toUpperCase(),
      hostName,
    };
  } catch {
    return null;
  }
}

const LazyMessengerHub = INCLUDE_MESSENGER_BUNDLE
  ? lazy(() =>
      import('./components/messenger/MessengerHub').then((m) => ({ default: m.MessengerHub }))
    )
  : null;

const LazyNaGraniAiStudio = INCLUDE_AI_STUDIO_BUNDLE
  ? lazy(() =>
      import('./components/studio/NaGraniAiStudio').then((m) => ({ default: m.NaGraniAiStudio }))
    )
  : null;

const LazyCardIssueView = INCLUDE_LEGACY_ECOSYSTEM_BUNDLE
  ? lazy(() =>
      import('./components/messenger/CardIssueView').then((m) => ({ default: m.CardIssueView }))
    )
  : null;

const LazyAiSpeakerView = INCLUDE_LEGACY_ECOSYSTEM_BUNDLE
  ? lazy(() =>
      import('./components/EcosystemViews').then((m) => ({ default: m.AiSpeakerView }))
    )
  : null;

const LazyCryptoRoadmapView = INCLUDE_LEGACY_ECOSYSTEM_BUNDLE
  ? lazy(() =>
      import('./components/EcosystemViews').then((m) => ({ default: m.CryptoRoadmapView }))
    )
  : null;

function ModuleLoadingFallback() {
  return (
    <div className="min-h-[60dvh] flex items-center justify-center text-sm text-[#C8B99B]">
      Загрузка…
    </div>
  );
}

export default function App() {
  const [appProfile] = useState(() => resolveAppProfile());
  const isVpnOnly = appProfile === 'vpn';
  const isNaGraniOnly = appProfile === 'nagrani';
  const isAiOnly = appProfile === 'ai';

  const [guestCall, setGuestCall] = useState<GuestCallEntry | null>(() =>
    appProfile === 'vpn' || appProfile === 'ai' ? null : readInitialGuestCall()
  );
  const [lang, setLang] = useState<AppLanguage>('ru');
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (appProfile === 'nagrani') return 'messenger';
    if (appProfile === 'ai') return 'ai-studio';
    if (appProfile === 'vpn') return 'tunnel';
    return guestCall ? 'messenger' : 'tunnel';
  });
  const [connState, setConnState] = useState<ConnectionState>('disconnected');
  const [connError, setConnError] = useState<string | null>(null);
  const [doveBurstId, setDoveBurstId] = useState(0);
  const [heroDocked, setHeroDocked] = useState(false);

  const [verseIdx, setVerseIdx] = useState<number>(() => pickNextVerseIndex());
  const [messengerUnread, setMessengerUnread] = useState(0);
  const [commentaryOpen, setCommentaryOpen] = useState(false);
  const [deepDiveView, setDeepDiveView] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<'ambassador' | 'support'>('ambassador');
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [needsKeyNotice, setNeedsKeyNotice] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState<boolean>(() => {
    if (appProfile !== 'vpn') return true;
    try {
      return window.localStorage.getItem(ONBOARDING_SEEN_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [selectedPlanId, setSelectedPlanId] = useState('plan-400');
  const [devices, setDevices] = useState<LinkedDevice[]>(() => detectCurrentDevices());
  const [apps, setApps] = useState<SplitAppItem[]>(INITIAL_APPS);
  const [protocolMode, setProtocolMode] = useState<ProtocolMode>('Авто');
  const [settings, setSettings] = useState<UserSettings>({
    killSwitch: true,
  });

  const isEn = lang === 'en';
  const plans = PLANS_BY_LANG[lang];
  const currentVerse = SYNODAL_VERSES[verseIdx] ?? SYNODAL_VERSES[0];
  const verseStudy = getVerseStudy(currentVerse);

  const leftAppRef = useRef(false);
  const prevConnStateRef = useRef<ConnectionState>('disconnected');
  const modalScrollRef = useRef<HTMLDivElement | null>(null);

  const rotateVerse = useCallback(() => {
    setVerseIdx((prev) => pickNextVerseIndex(prev));
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!commentaryOpen) {
      setDeepDiveView(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deepDiveView) {
          setDeepDiveView(false);
        } else {
          setCommentaryOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commentaryOpen, deepDiveView]);

  useEffect(() => {
    if (modalScrollRef.current) {
      modalScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [deepDiveView, commentaryOpen]);

  // Rotate Bible verse automatically when user leaves and returns to the app
  useEffect(() => {
    const markLeft = () => {
      leftAppRef.current = true;
    };
    const onReturn = () => {
      if (!document.hidden && leftAppRef.current) {
        leftAppRef.current = false;
        rotateVerse();
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        markLeft();
      } else {
        onReturn();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', markLeft);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', markLeft);
      window.removeEventListener('focus', onReturn);
    };
  }, [rotateVerse]);

  // Real-time Android VpnService status synchronization (MainActivity -> window.syncVpnStatus)
  useEffect(() => {
    const applyNativeStatus = (raw: string | null | undefined) => {
      if (!raw) return;
      const parsed = parseNativeVpnStatus(raw);
      const prevState = prevConnStateRef.current;
      prevConnStateRef.current = parsed.connState;
      setConnState(parsed.connState);
      setConnError(parsed.errorText ?? null);
      if (parsed.needsAccess) {
        setNeedsKeyNotice(true);
        setActiveTab('subscription');
        return;
      }
      if (parsed.connState === 'connected' && prevState !== 'connected') {
        setNeedsKeyNotice(false);
        setDoveBurstId((n) => n + 1);
      }
    };

    window.syncVpnStatus = (rawStatus: string) => {
      applyNativeStatus(rawStatus);
    };

    if (isNativeAndroidBridgeAvailable()) {
      applyNativeStatus(readNativeStatusRaw());
    }

    return () => {
      delete window.syncVpnStatus;
    };
  }, []);

  // Dock the central hexagon button into the Tunnel bottom bar shortly after connection activates
  useEffect(() => {
    if (connState !== 'connected') {
      setHeroDocked(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setHeroDocked(true);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [connState]);

  const startTunnelFlow = () => {
    setConnError(null);
    if (isNativeAndroidBridgeAvailable()) {
      try {
        if (window.PiligrimNative?.hasVpnKey && !window.PiligrimNative.hasVpnKey()) {
          setConnState('disconnected');
          prevConnStateRef.current = 'disconnected';
          setNeedsKeyNotice(true);
          setActiveTab('subscription');
          return;
        }
      } catch {
        // Fallback to native toggle check
      }
      setConnState('connecting');
      prevConnStateRef.current = 'connecting';
      requestNativeToggleVpn();
      return;
    }
    setConnState('connecting');
    prevConnStateRef.current = 'connecting';
    window.setTimeout(() => {
      setConnState('connected');
      prevConnStateRef.current = 'connected';
      setDoveBurstId((n) => n + 1);
    }, 450);
  };

  const handleToggleTunnel = () => {
    triggerNativeHaptic();
    if (connState === 'disconnected') {
      let consented = false;
      try {
        consented = window.localStorage.getItem(CONSENT_KEY) === '1';
      } catch {
        consented = false;
      }
      if (!consented) {
        setDisclosureOpen(true);
        return;
      }
      startTunnelFlow();
    } else if (isNativeAndroidBridgeAvailable()) {
      requestNativeToggleVpn();
    } else {
      setConnState('disconnected');
      prevConnStateRef.current = 'disconnected';
    }
  };

  const handleAcceptDisclosure = () => {
    try {
      window.localStorage.setItem(CONSENT_KEY, '1');
    } catch {
      // ignore storage failure
    }
    setDisclosureOpen(false);
    startTunnelFlow();
  };

  const handleOpenSheet = (tab: 'ambassador' | 'support') => {
    setSheetTab(tab);
    setSheetOpen(true);
  };

  const handleRemoveDevice = (id: string) => {
    setDevices((prev) => prev.filter((d) => d.id !== id));
  };

  const handleToggleSetting = (key: keyof UserSettings) => {
    triggerNativeHaptic();
    setSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (key === 'killSwitch') {
        syncNativeKillSwitch(next.killSwitch);
      }
      return next;
    });
  };

  const handleToggleAppBypass = (id: string) => {
    triggerNativeHaptic();
    setApps((prev) => {
      const next = prev.map((a) => (a.id === id ? { ...a, bypassVpn: !a.bypassVpn } : a));
      syncNativeBypassPackages(next.filter((a) => a.bypassVpn).map((a) => a.packageName));
      return next;
    });
  };

  const handleProtocolModeChange = (mode: ProtocolMode) => {
    triggerNativeHaptic();
    setProtocolMode(mode);
    syncNativeRouteMode(mode);
  };

  const topNavItems: Array<{ id: AppTab; label: string; icon: typeof Hexagon }> = isVpnOnly
    ? [
        { id: 'tunnel', label: 'VPN', icon: Hexagon },
        { id: 'subscription', label: isEn ? 'Plan' : 'Подписка', icon: ShieldCheck },
        { id: 'settings', label: isEn ? 'Settings' : 'Настройки', icon: Sliders },
      ]
    : [
        { id: 'tunnel', label: 'VPN', icon: Hexagon },
        { id: 'messenger', label: isEn ? 'NA GRANI' : 'НА ГРАНИ', icon: MessageCircle },
        { id: 'ai-studio', label: isEn ? 'NA GRANI AI' : 'АИ НА ГРАНИ', icon: Film },
        { id: 'card', label: isEn ? 'Card' : 'Карта', icon: CreditCard },
      ];

  const mobileDockItems: Array<{ id: AppTab; label: string; icon: typeof Hexagon }> = isVpnOnly
    ? [
        { id: 'tunnel', label: 'VPN', icon: Hexagon },
        { id: 'subscription', label: isEn ? 'Plan' : 'Подписка', icon: ShieldCheck },
        { id: 'settings', label: isEn ? 'Settings' : 'Настройки', icon: Sliders },
      ]
    : [
        { id: 'tunnel', label: 'VPN', icon: Hexagon },
        { id: 'messenger', label: isEn ? 'NA GRANI' : 'НА ГРАНИ', icon: MessageCircle },
        { id: 'ai-studio', label: isEn ? 'AI Film' : 'АИ Кино', icon: Film },
        { id: 'card', label: isEn ? 'Card' : 'Карта', icon: CreditCard },
        { id: 'settings', label: isEn ? 'More' : 'Ещё', icon: Sliders },
      ];

  const vpnProtocolChoices: ProtocolMode[] = [
    'Авто',
    'SLN-3 UDP',
    'SLN-3 Split-16K',
    'SLN-3 Bridge/TURN',
  ];

  const [desktopDeepDive, setDesktopDeepDive] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const desktopMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!desktopMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (desktopMenuRef.current && !desktopMenuRef.current.contains(e.target as Node)) {
        setDesktopMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [desktopMenuOpen]);

  if (isNaGraniOnly && LazyMessengerHub) {
    return (
      <div className="min-h-dvh bg-[#080A0F] text-[#F5F2EB]">
        <Suspense fallback={<ModuleLoadingFallback />}>
          <LazyMessengerHub
            embedded
            onUnreadCountChange={setMessengerUnread}
            initialGuestCall={guestCall}
            onConsumeGuestCall={() => {
              setGuestCall(null);
              if (typeof window !== 'undefined' && window.location.search.includes('call=')) {
                const url = new URL(window.location.href);
                url.searchParams.delete('call');
                url.searchParams.delete('host');
                window.history.replaceState({}, '', url.toString());
              }
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (isAiOnly && LazyNaGraniAiStudio) {
    return (
      <div className="min-h-dvh bg-[#05070B] text-[#F4EFE6]">
        <Suspense fallback={<ModuleLoadingFallback />}>
          <LazyNaGraniAiStudio lang={lang} />
        </Suspense>
      </div>
    );
  }

  if (isVpnOnly && !onboardingDone) {
    const completeOnboarding = (targetTab: AppTab) => {
      try {
        window.localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
      } catch {
        // ignore storage error
      }
      setOnboardingDone(true);
      setActiveTab(targetTab);
    };

    return (
      <WelcomeOnboarding
        lang={lang}
        verse={currentVerse}
        onContinueToAccess={() => completeOnboarding('subscription')}
        onAlreadyHaveAccess={() => completeOnboarding('tunnel')}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#05070B] text-[#F4EFE6] flex flex-col relative">
      {/* Full-screen Scripture illustration emerging across center & edges after dove disappears */}
      <PilgrimBackdrop connState={connState} backdropSrc={currentVerse.image} />

      {/* Soaring olive-twig dove + shattering chains stage overlay */}
      <DoveFlight burstId={doveBurstId} />

      {/* Subtle ambient light aura */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 pointer-events-none transition-opacity duration-700 ${
          connState === 'connected'
            ? 'bg-[radial-gradient(62%_46%_at_50%_42%,rgba(231,207,162,0.16)_0%,rgba(214,184,124,0.06)_52%,transparent_100%)]'
            : 'bg-[radial-gradient(60%_45%_at_50%_42%,rgba(214,184,124,0.06)_0%,rgba(255,248,230,0.02)_50%,transparent_100%)]'
        }`}
      />

      {/* Minimal Unified Desktop Top Bar */}
      <header className="hidden lg:flex items-center justify-between h-14 px-8 sticky top-0 z-30 bg-[#06080E]/88 backdrop-blur-xl border-b border-white/[0.07]">
        <button
          type="button"
          onClick={() => {
            triggerNativeHaptic();
            setActiveTab('tunnel');
          }}
          className="inline-flex items-baseline gap-3 whitespace-nowrap cursor-pointer"
        >
          <span className="font-luxury text-xl font-semibold tracking-[0.26em] pilgrim-wordmark">
            PILGRIM
          </span>
          <span className="hidden xl:inline font-luxury text-sm font-medium tracking-wide text-[#C8B99B]">
            Дорогу осилит идущий
          </span>
        </button>

        <nav
          aria-label={isEn ? 'Main navigation' : 'Основная навигация'}
          className="flex items-center gap-8 h-full"
        >
          {topNavItems.map((item) => {
            const active = activeTab === item.id;
            const isDockedTunnel = item.id === 'tunnel' && heroDocked && connState === 'connected';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (isDockedTunnel && active) {
                    handleToggleTunnel();
                  } else {
                    triggerNativeHaptic();
                    setActiveTab(item.id);
                  }
                }}
                className={`relative h-full inline-flex items-center gap-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'text-[#FFF8EB]' : 'text-[#9B9488] hover:text-[#F4EFE6]'
                }`}
              >
                {isDockedTunnel && <SpinningMiniHex />}
                <span>
                  {isDockedTunnel && active ? (isEn ? 'Disconnect' : 'Отключить') : item.label}
                </span>
                {item.id === 'messenger' && messengerUnread > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D6B87C] text-[#0A0B0E] text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                    {messengerUnread}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#D6B87C]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="relative" ref={desktopMenuRef}>
          <button
            type="button"
            onClick={() => setDesktopMenuOpen((v) => !v)}
            aria-expanded={desktopMenuOpen}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              desktopMenuOpen ||
              activeTab === 'subscription' ||
              activeTab === 'settings' ||
              activeTab === 'ai-speaker' ||
              activeTab === 'crypto'
                ? 'bg-[#171E30] text-[#FFF3D6] border border-[#D6B87C]/35'
                : 'text-[#C8C1B4] hover:text-[#F4EFE6] hover:bg-white/[0.05] border border-white/[0.08]'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span>{isEn ? 'More' : 'Ещё'}</span>
          </button>

          {desktopMenuOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-[#0B0F18]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl p-2 space-y-1 z-50">
              {!isVpnOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('subscription');
                      setDesktopMenuOpen(false);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl text-left text-sm text-[#F4EFE6] hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#E7CFA2]" />
                    <span>{isEn ? 'Subscription' : 'Подписка'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('settings');
                      setDesktopMenuOpen(false);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl text-left text-sm text-[#F4EFE6] hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Sliders className="w-4 h-4 text-[#E7CFA2]" />
                    <span>{isEn ? 'Settings' : 'Настройки'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  handleOpenSheet('support');
                  setDesktopMenuOpen(false);
                }}
                className="w-full min-h-[40px] px-3 rounded-xl text-left text-sm text-[#DFD8CA] hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 text-[#E7CFA2]" />
                <span>{isEn ? 'Support Chat' : 'Чат с поддержкой'}</span>
              </button>

              {!isVpnOnly && (
                <div className="pt-2 mt-1 border-t border-white/[0.07]">
                  <div className="px-3 pb-1 text-[11px] text-[#7E7A72]">
                    {isEn ? 'Coming soon' : 'Скоро'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('ai-speaker');
                      setDesktopMenuOpen(false);
                    }}
                    className="w-full min-h-[38px] px-3 rounded-xl text-left text-xs text-[#B8B1A5] hover:text-[#F4EFE6] hover:bg-white/[0.05] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Speaker className="w-3.5 h-3.5 text-[#C8B99B]" />
                    <span>{isEn ? 'AI Speaker' : 'AI Колонка'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('crypto');
                      setDesktopMenuOpen(false);
                    }}
                    className="w-full min-h-[38px] px-3 rounded-xl text-left text-xs text-[#B8B1A5] hover:text-[#F4EFE6] hover:bg-white/[0.05] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[#C8B99B]" />
                    <span>{isEn ? 'Crypto Wallet' : 'Криптовалюта'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main workspace */}
      <main className="flex-1 min-w-0 relative z-10">
        {!isVpnOnly && activeTab === 'messenger' && LazyMessengerHub ? (
          <Suspense fallback={<ModuleLoadingFallback />}>
            <LazyMessengerHub
              embedded
              onUnreadCountChange={setMessengerUnread}
              onCloseMessenger={() => setActiveTab('tunnel')}
              initialGuestCall={guestCall}
              onConsumeGuestCall={() => {
                setGuestCall(null);
                if (typeof window !== 'undefined' && window.location.search.includes('call=')) {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('call');
                  url.searchParams.delete('host');
                  window.history.replaceState({}, '', url.toString());
                }
              }}
            />
          </Suspense>
        ) : !isVpnOnly && activeTab === 'ai-studio' && LazyNaGraniAiStudio ? (
          <Suspense fallback={<ModuleLoadingFallback />}>
            <LazyNaGraniAiStudio lang={lang} />
          </Suspense>
        ) : !isVpnOnly && activeTab === 'card' && LazyCardIssueView ? (
          <Suspense fallback={<ModuleLoadingFallback />}>
            <div className="min-h-[calc(100dvh-3.5rem)] pb-20 lg:pb-0 flex flex-col">
              <LazyCardIssueView
                holderName={isEn ? 'Member' : 'Участник'}
                userId="PILIGRIM"
                onCloseMessenger={() => setActiveTab('tunnel')}
              />
            </div>
          </Suspense>
        ) : (
          <div className="max-w-7xl px-5 sm:px-8 lg:px-10 py-6 sm:py-8 mx-auto">
            {activeTab === 'tunnel' && (
              <>
                {/* Desktop Landscape 2-Column VPN & Scripture Workspace */}
                <div className="hidden lg:grid lg:grid-cols-12 lg:gap-8 items-stretch min-h-[calc(100dvh-7.5rem)] pb-8">
                  {/* Left: Hero Connection Stage */}
                  <section className="lg:col-span-7 flex flex-col justify-between gap-6 py-4">
                    <header className="space-y-2 [text-shadow:0_2px_14px_rgba(0,0,0,0.92)]">
                      <h1 className="font-luxury text-4xl xl:text-5xl font-semibold tracking-[0.26em] pilgrim-wordmark uppercase">
                        PILGRIM
                      </h1>
                      <p className="text-sm text-[#DDD2BD] max-w-xl">
                        {isEn ? PROFILE_TITLES[appProfile].descEn : PROFILE_TITLES[appProfile].descRu}
                      </p>
                      <div className="pt-2 flex flex-wrap items-center gap-3 text-sm font-medium text-[#E8DFCE]">
                        <span className="inline-flex items-center gap-2">
                          <Shield
                            className={`w-4 h-4 ${
                              connState === 'connected'
                                ? 'text-[#FFF3D6] drop-shadow-[0_0_8px_rgba(231,207,162,0.85)]'
                                : connState === 'connecting'
                                  ? 'text-[#E7CFA2]'
                                  : 'text-[#8C8579]'
                            }`}
                          />
                          <span className={connState === 'connected' ? 'text-[#FFF3D6]' : ''}>
                            {connState === 'connected'
                              ? isEn
                                ? 'Protection active'
                                : 'Защита активна'
                              : connState === 'connecting'
                                ? isEn
                                  ? 'Connecting...'
                                  : 'Установка канала...'
                                : isEn
                                  ? 'Protection off'
                                  : 'Защита отключена'}
                          </span>
                        </span>
                        <span aria-hidden="true" className="text-[#7E7A72]">·</span>
                        <span className="text-xs font-mono text-[#CFC7B7]">{protocolMode}</span>
                        {connError && connState === 'disconnected' && (
                          <>
                            <span aria-hidden="true" className="text-[#7E7A72]">·</span>
                            <span className="text-xs text-rose-300" role="status">
                              {connError}
                            </span>
                          </>
                        )}
                      </div>
                    </header>

                    {/* Focal Hexagon Button */}
                    <div className="flex-1 flex items-center justify-center min-h-[280px]">
                      <HexagonShaderButton state={connState} onToggle={handleToggleTunnel} lang={lang} />
                    </div>

                    {/* Horizontal Route Mode Selector + Quick Super-App Actions */}
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[#0A0E18]/90 border border-white/[0.08] w-fit">
                        {vpnProtocolChoices.map((mode) => {
                          const active = protocolMode === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => handleProtocolModeChange(mode)}
                              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'bg-[#D6B87C] text-[#090B10] font-semibold'
                                  : 'text-[#B8B1A5] hover:text-[#F4EFE6] hover:bg-white/[0.04]'
                              }`}
                            >
                              {mode}
                            </button>
                          );
                        })}
                      </div>

                      {!isVpnOnly && (
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => setActiveTab('messenger')}
                            className="min-h-[42px] px-4 rounded-xl bg-[#0C101B]/95 hover:bg-[#141B2D] border border-white/[0.1] text-[#F4EFE6] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                          >
                            <MessageCircle className="w-4 h-4 text-[#E7CFA2]" />
                            <span>{isEn ? 'Open NA GRANI & Calls' : 'Открыть «НА ГРАНИ» и видеовстречи'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('card')}
                            className="min-h-[42px] px-4 rounded-xl bg-[#0C101B]/95 hover:bg-[#141B2D] border border-white/[0.1] text-[#DFD8CA] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                          >
                            <CreditCard className="w-4 h-4 text-[#E7CFA2]" />
                            <span>{isEn ? 'Card & Transfers' : 'Карта и переводы'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('ai-studio')}
                            className="min-h-[42px] px-4 rounded-xl bg-[#0C101B]/95 hover:bg-[#141B2D] border border-white/[0.1] text-[#DFD8CA] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                          >
                            <Film className="w-4 h-4 text-[#E7CFA2]" />
                            <span>AI Studio</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Right: Always-visible Synodal Scripture & Inline Study Panel */}
                  <aside
                    aria-label={isEn ? 'Synodal Bible verse' : 'Синодальная Библия'}
                    className="lg:col-span-5 bg-[#0A0D16]/90 backdrop-blur-md border border-[#D6B87C]/25 rounded-2xl p-6 flex flex-col justify-between gap-5 max-h-[calc(100dvh-6rem)] overflow-y-auto"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
                        <div>
                          <div className="text-xs font-medium text-[#E7CFA2]">
                            {currentVerse.reference} · {isEn ? 'Synodal' : 'Синодальная'}
                          </div>
                          {currentVerse.era && (
                            <div className="text-xs text-[#9B9488] mt-0.5">{currentVerse.era}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDesktopDeepDive(false);
                            rotateVerse();
                          }}
                          className="min-h-[36px] px-3 rounded-lg bg-[#141A29] hover:bg-[#1C2438] text-xs font-medium text-[#E7CFA2] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {isEn ? 'Next verse' : 'Следующий стих'}
                        </button>
                      </div>

                      <p className="font-luxury text-2xl leading-[1.45] text-[#FFF8EB]">
                        «{currentVerse.text}»
                      </p>

                      {!desktopDeepDive ? (
                        <div className="space-y-4 pt-2">
                          {(verseStudy?.summary || currentVerse.commentary) && (
                            <p className="text-sm text-[#DFD8CA] leading-relaxed">
                              {verseStudy?.summary ?? currentVerse.commentary}
                            </p>
                          )}
                          {verseStudy && (
                            <button
                              type="button"
                              onClick={() => setDesktopDeepDive(true)}
                              className="w-full min-h-[46px] px-4 rounded-xl bg-[#D6B87C]/12 hover:bg-[#D6B87C]/20 border border-[#D6B87C]/35 text-sm font-medium text-[#E7CFA2] inline-flex items-center justify-between gap-2 cursor-pointer transition-colors"
                            >
                              <span className="inline-flex items-center gap-2">
                                <Compass className="w-4 h-4 shrink-0" />
                                <span>{isEn ? 'Open deep study' : 'Погружение в изучение'}</span>
                              </span>
                              <ChevronRight className="w-4 h-4 shrink-0" />
                            </button>
                          )}
                        </div>
                      ) : (
                        verseStudy && (
                          <div className="space-y-4 pt-2 text-sm text-[#E8DFCE] leading-relaxed">
                            <div className="space-y-1">
                              <div className="text-xs font-semibold text-[#E7CFA2]">
                                {isEn ? 'Historical context' : 'Историко-культурный контекст'}
                              </div>
                              <p>{verseStudy.historicalContext}</p>
                            </div>
                            <div className="space-y-1 pt-3 border-t border-white/[0.06]">
                              <div className="text-xs font-semibold text-[#E7CFA2]">
                                {isEn ? 'Exegesis & original text' : 'Экзегетика и смысл оригинала'}
                              </div>
                              <p>{verseStudy.exegesis}</p>
                            </div>
                            <div className="space-y-1 pt-3 border-t border-white/[0.06]">
                              <div className="text-xs font-semibold text-[#E7CFA2]">
                                {isEn ? 'Theology & life' : 'Богословский и практический итог'}
                              </div>
                              <p>{verseStudy.theologyAndLife}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setDesktopDeepDive(false)}
                              className="min-h-[40px] px-3.5 rounded-xl bg-[#141A29] hover:bg-[#1C2438] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-2 cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              <span>{isEn ? 'Back to summary' : 'К краткому смыслу'}</span>
                            </button>
                          </div>
                        )
                      )}
                    </div>

                    {verseStudy && (
                      <div className="pt-3 border-t border-white/[0.07] text-[11px] text-[#9B9488] leading-relaxed">
                        {verseStudy.sourceAuthor}
                      </div>
                    )}
                  </aside>
                </div>

                {/* Mobile Vertical VPN Screen (preserved intact for phones) */}
                <div className="lg:hidden min-h-[calc(100dvh-8.5rem)] flex flex-col justify-between items-center gap-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))]">
                  <header className="w-full text-center pt-1 sm:pt-3 space-y-2.5 [text-shadow:0_2px_14px_rgba(0,0,0,0.92)]">
                    <h1 className="font-luxury text-4xl sm:text-5xl font-semibold tracking-[0.34em] pl-[0.34em] pilgrim-wordmark uppercase">
                      PILGRIM
                    </h1>
                    <div className="w-32 h-px mx-auto bg-gradient-to-r from-transparent via-[#D6B87C]/60 to-transparent" />
                    <p className="font-luxury text-xl sm:text-2xl font-medium tracking-[0.04em] text-[#EFE6D5]">
                      Дорогу осилит идущий
                    </p>

                    <div className="pt-1 flex flex-col items-center justify-center gap-1">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#05070B]/55 backdrop-blur-sm border border-white/[0.08] text-xs sm:text-sm font-medium text-[#E8DFCE]">
                        <Shield
                          className={`w-4 h-4 transition-colors duration-300 ${
                            connState === 'connected'
                              ? 'text-[#FFF3D6] drop-shadow-[0_0_8px_rgba(231,207,162,0.85)]'
                              : connState === 'connecting'
                                ? 'text-[#E7CFA2]'
                                : 'text-[#8C8579]'
                          }`}
                        />
                        <span className={connState === 'connected' ? 'text-[#FFF3D6]' : ''}>
                          {connState === 'connected'
                            ? isEn
                              ? 'Protection active'
                              : 'Защита активна'
                            : connState === 'connecting'
                              ? isEn
                                ? 'Connecting...'
                                : 'Установка канала...'
                              : isEn
                                ? 'Protection off'
                                : 'Защита отключена'}
                        </span>
                      </div>
                      {connError && connState === 'disconnected' && (
                        <div
                          className="bg-[#05070B]/75 border border-rose-400/20 px-3 py-2 rounded-xl text-center max-w-[320px] space-y-1"
                          role="status"
                        >
                          <p className="text-xs font-medium text-rose-200">
                            {isEn ? 'Unable to reach channel.' : 'Не удалось установить канал.'}
                          </p>
                          <p className="font-mono text-[11px] leading-snug text-rose-300/90 break-words">
                            {connError}
                          </p>
                        </div>
                      )}
                    </div>
                  </header>

                  <div className="flex-1 flex flex-col items-center justify-center w-full min-h-[260px]">
                    <AnimatePresence mode="wait">
                      {!heroDocked && (
                        <motion.div
                          key="hero-hexagon-button"
                          initial={{ opacity: 0, scale: 0.72, y: 48 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.14, y: 240, x: -72 }}
                          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                          className="flex items-center justify-center will-change-transform"
                        >
                          <HexagonShaderButton state={connState} onToggle={handleToggleTunnel} lang={lang} />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <section
                    aria-label={isEn ? 'Synodal Bible verse' : 'Синодальная Библия'}
                    className="relative z-20 w-full max-w-xl mx-auto px-3 text-center space-y-1"
                  >
                    <p className="font-luxury text-[15px] sm:text-[19px] leading-[1.48] font-medium text-[#FFF9EE] [text-shadow:0_1px_2px_rgba(0,0,0,1),0_2px_8px_rgba(0,0,0,0.96),0_0_20px_rgba(0,0,0,0.92)]">
                      «{currentVerse.text}»
                    </p>
                    <div className="flex items-center justify-center gap-2 text-xs sm:text-sm tracking-wide [text-shadow:0_1px_4px_rgba(0,0,0,0.98),0_0_12px_rgba(0,0,0,0.9)]">
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentVerse.commentary && !verseStudy) return;
                          triggerNativeHaptic();
                          setDeepDiveView(false);
                          setCommentaryOpen(true);
                        }}
                        className="min-h-[40px] px-2.5 inline-flex items-center gap-1.5 whitespace-nowrap font-semibold text-[#F0D7A7] hover:text-[#FFF5DF] transition-colors cursor-pointer"
                      >
                        <span className="underline decoration-[#D6B87C]/65 underline-offset-4">
                          {currentVerse.reference}
                        </span>
                        {(currentVerse.commentary || verseStudy) && (
                          <>
                            <span aria-hidden="true" className="text-[#C8BFA8]">·</span>
                            <BookOpen className="w-3.5 h-3.5 text-[#E7CFA2] shrink-0" />
                            <span className="text-[#EAE1CE]">
                              {isEn ? 'Verse study' : 'Толкование'}
                            </span>
                          </>
                        )}
                      </button>
                      <span aria-hidden="true" className="text-[#8E877A]">·</span>
                      <span className="whitespace-nowrap text-[#CFC7B7]">Синодальная</span>
                    </div>
                  </section>
                </div>
              </>
            )}

            {!isVpnOnly && activeTab === 'ai-speaker' && LazyAiSpeakerView && (
              <Suspense fallback={<ModuleLoadingFallback />}>
                <LazyAiSpeakerView lang={lang} />
              </Suspense>
            )}
            {!isVpnOnly && activeTab === 'crypto' && LazyCryptoRoadmapView && (
              <Suspense fallback={<ModuleLoadingFallback />}>
                <LazyCryptoRoadmapView lang={lang} />
              </Suspense>
            )}

            {activeTab === 'subscription' && (
              <SubscriptionView
                lang={lang}
                appProfile={appProfile}
                plans={plans}
                selectedPlanId={selectedPlanId}
                onSelectPlan={setSelectedPlanId}
                devices={devices}
                onRemoveDevice={handleRemoveDevice}
                onOpenSupport={() => handleOpenSheet('support')}
                needsKeyNotice={needsKeyNotice}
              />
            )}

            {activeTab === 'settings' && (
              <div className="space-y-6">
                {!isVpnOnly && (
                  <div className="lg:hidden grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('subscription')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0C101B] border border-white/[0.08] text-xs font-medium text-[#E7CFA2] flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>{isEn ? 'Subscription' : 'Подписка'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai-speaker')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0C101B] border border-white/[0.08] text-xs font-medium text-[#DFD8CA] flex items-center gap-2 cursor-pointer"
                    >
                      <Speaker className="w-4 h-4 text-[#E7CFA2] shrink-0" />
                      <span>{isEn ? 'AI Speaker' : 'AI Колонка'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('crypto')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0C101B] border border-white/[0.08] text-xs font-medium text-[#DFD8CA] flex items-center gap-2 cursor-pointer col-span-2"
                    >
                      <Wallet className="w-4 h-4 text-[#E7CFA2] shrink-0" />
                      <span>{isEn ? 'Crypto (future)' : 'Криптовалюта · в будущем'}</span>
                    </button>
                  </div>
                )}

                <SettingsView
                  lang={lang}
                  onChangeLang={setLang}
                  settings={settings}
                  onToggleSetting={handleToggleSetting}
                  apps={apps}
                  onToggleAppBypass={handleToggleAppBypass}
                  protocolMode={protocolMode}
                  onChangeProtocolMode={handleProtocolModeChange}
                  onOpenAmbassador={() => handleOpenSheet('ambassador')}
                  onOpenSupport={() => handleOpenSheet('support')}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Mobile bottom thumb zone: Slim pull-up drawer bar + 4-tab dock (hidden when Messenger window is active) */}
      {activeTab !== 'messenger' && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40">
          {/* Pull-up trigger strip hidden in standalone VPN (moved quietly into Settings) */}
          {!isVpnOnly && (
            <div className="bg-[#090C14]/95 backdrop-blur-xl border-t border-[#D6B87C]/25 flex items-center justify-center px-2">
              <button
                type="button"
                onClick={() => handleOpenSheet('support')}
                className="min-h-[40px] px-4 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#DFD8CA] whitespace-nowrap cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#E7CFA2] shrink-0" />
                <span>{isEn ? 'Support Chat' : 'Чат поддержки'}</span>
              </button>
            </div>
          )}

          {/* 5-Tab Bottom Navigation Dock — spinning golden hexagon docks into VPN when active */}
          <nav
            aria-label={isEn ? 'Bottom navigation' : 'Нижняя навигация'}
            className={`min-h-14 pb-[env(safe-area-inset-bottom)] bg-[#06080E]/96 backdrop-blur-xl border-t border-white/[0.08] grid items-center px-1 ${
              isVpnOnly ? 'grid-cols-3' : 'grid-cols-5'
            }`}
          >
            {mobileDockItems.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id ||
                (!isVpnOnly &&
                  item.id === 'settings' &&
                  (activeTab === 'subscription' ||
                    activeTab === 'ai-speaker' ||
                    activeTab === 'crypto'));
              const isDockedTunnel = item.id === 'tunnel' && heroDocked && connState === 'connected';
              const handleDockClick = () => {
                if (isDockedTunnel && active) {
                  handleToggleTunnel();
                } else {
                  triggerNativeHaptic();
                  setActiveTab(item.id);
                }
              };
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={handleDockClick}
                  aria-label={
                    isDockedTunnel && active
                      ? isEn
                        ? 'Disconnect protection'
                        : 'Отключить защиту'
                      : item.label
                  }
                  className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
                    active ? 'text-[#F4EFE6]' : 'text-[#86817A] hover:text-[#DFD8CA]'
                  }`}
                >
                  {isDockedTunnel ? (
                    <SpinningMiniHex />
                  ) : (
                    <div className="relative">
                      <Icon
                        className={`w-5 h-5 ${
                          active && item.id === 'tunnel' && connState === 'connected'
                            ? 'text-[#FFF3D6] drop-shadow-[0_0_8px_rgba(231,207,162,0.8)]'
                            : active
                              ? 'text-[#E7CFA2]'
                              : ''
                        }`}
                      />
                      {item.id === 'messenger' && messengerUnread > 0 && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D6B87C] text-[#0A0B0E] text-[9px] font-bold inline-flex items-center justify-center tabular-nums">
                          {messengerUnread}
                        </span>
                      )}
                    </div>
                  )}
                  <span
                    className={`text-[10px] font-medium whitespace-nowrap ${
                      isDockedTunnel ? 'text-[#FFF3D6]' : ''
                    }`}
                  >
                    {isDockedTunnel && active ? (isEn ? 'Disconnect' : 'Отключить') : item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Bottom Sheet: Ambassadors & Support Chat */}
      <AmbassadorSupportSheet
        open={sheetOpen}
        initialTab={sheetTab}
        onClose={() => setSheetOpen(false)}
        lang={lang}
        appProfile={appProfile}
      />

      {/* Google Play VpnService Prominent Disclosure Dialog */}
      {disclosureOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Encrypted connection notice' : 'Уведомление о защищённом соединении'}
        >
          <div className="w-full sm:max-w-md bg-[#0A0D16] border border-[#D6B87C]/30 rounded-t-3xl sm:rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#D6B87C]/15 border border-[#D6B87C]/30 flex items-center justify-center text-[#E7CFA2] shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="font-luxury text-xl font-semibold text-[#F4EFE6]">
                  {isEn ? 'VPN Connection Access' : 'Разрешение на защиту канала'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDisclosureOpen(false)}
                aria-label="Закрыть"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F4EFE6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[#C8C1B4] leading-relaxed">
              {isEn
                ? 'Pilgrim uses Android VpnService to establish an encrypted tunnel for your traffic. We do not log websites, queries, or personal browsing history.'
                : 'Для создания зашифрованного канала Pilgrim запросит системное разрешение Android VPN. Приложение не сохраняет историю посещений и содержимое вашего трафика.'}
            </p>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDisclosureOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#161B29] text-[#C8C1B4] text-xs font-medium cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Отмена'}
              </button>
              <button
                type="button"
                onClick={handleAcceptDisclosure}
                className="flex-1 min-h-[44px] rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold cursor-pointer"
              >
                {isEn ? 'Continue & Connect' : 'Принять и подключить'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chronological & Unified Two-Level Hermeneutic Study Modal */}
      {commentaryOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Verse chronology and explanation' : 'Хронология и смысл стиха'}
          onClick={() => setCommentaryOpen(false)}
        >
          <div
            ref={modalScrollRef}
            className="w-full sm:max-w-lg bg-[#0A0D16] border border-[#D6B87C]/35 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Unified Header — consistent obsidian & gold chrome across both levels */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.06]">
              <div className="flex items-start gap-3 min-w-0">
                {deepDiveView ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerNativeHaptic();
                      setDeepDiveView(false);
                    }}
                    aria-label={isEn ? 'Back to overview' : 'Назад к краткому смыслу'}
                    className="w-10 h-10 rounded-xl bg-[#111624] hover:bg-[#171E30] border border-[#D6B87C]/35 flex items-center justify-center text-[#E7CFA2] shrink-0 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-[#D6B87C]/15 border border-[#D6B87C]/35 flex items-center justify-center text-[#E7CFA2] shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                )}

                <div className="min-w-0 space-y-0.5">
                  <h2 className="font-luxury text-xl font-semibold text-[#FFF8EB] leading-snug">
                    {deepDiveView
                      ? isEn
                        ? 'Deep Study'
                        : 'Погружение в изучение'
                      : isEn
                        ? 'Chronology & Meaning'
                        : 'Хронология и смысл'}
                  </h2>
                  {(currentVerse.era || deepDiveView) && (
                    <p className="text-xs text-[#E7CFA2]/95 leading-snug">
                      {deepDiveView
                        ? `${currentVerse.reference}${currentVerse.era ? ` · ${currentVerse.era}` : ''}`
                        : currentVerse.era}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCommentaryOpen(false)}
                aria-label={isEn ? 'Close' : 'Закрыть'}
                className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F4EFE6] hover:bg-white/[0.04] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {!deepDiveView ? (
                <motion.div
                  key="verse-summary-view"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="pt-4 space-y-4"
                >
                  <blockquote className="border-l-2 border-[#D6B87C]/80 pl-4 py-1 space-y-1.5">
                    <p className="font-luxury text-[18px] sm:text-xl leading-relaxed text-[#FFF8EB]">
                      «{currentVerse.text}»
                    </p>
                    <footer className="text-xs font-semibold text-[#D6B87C]">
                      {currentVerse.reference} · Синодальная Библия
                    </footer>
                  </blockquote>

                  {(verseStudy?.summary || currentVerse.commentary) && (
                    <div className="space-y-2 pt-1">
                      <h3 className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#E7CFA2]">
                        {isEn ? 'What This Verse Reveals' : 'Что рассказывает нам этот стих'}
                      </h3>
                      <p className="text-[14.5px] sm:text-[15px] text-[#EFE8DA] leading-[1.68]">
                        {verseStudy?.summary ?? currentVerse.commentary}
                      </p>
                    </div>
                  )}

                  {verseStudy && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          triggerNativeHaptic();
                          setDeepDiveView(true);
                        }}
                        className="w-full min-h-[54px] rounded-2xl bg-gradient-to-r from-[#D6B87C]/16 via-[#E7CFA2]/10 to-[#D6B87C]/16 hover:from-[#D6B87C]/24 hover:to-[#E7CFA2]/18 border border-[#D6B87C]/45 px-4 py-3 flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#D6B87C]/18 border border-[#D6B87C]/40 flex items-center justify-center text-[#FFF3D6] shrink-0">
                            <Compass className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-luxury text-[16px] font-semibold text-[#FFF8EB] leading-tight">
                              {isEn ? 'Deep Study' : 'Погружение в изучение'}
                            </div>
                            <div className="text-[11px] text-[#CFC5B1] truncate">
                              {isEn
                                ? 'Historical epoch · Original text · Evangelical exegesis'
                                : 'Исторический контекст · Оригинал · Евангельский разбор'}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#E7CFA2] shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  )}
                </motion.div>
              ) : (
                verseStudy && (
                  <motion.div
                    key="verse-deep-dive-view"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="pt-4 space-y-3.5"
                  >
                    <blockquote className="rounded-xl bg-[#0E121E] border-l-2 border-[#D6B87C]/75 pl-4 pr-3 py-2.5">
                      <p className="font-luxury text-[15px] leading-relaxed text-[#FFF8EB]/95">
                        «{currentVerse.text}»
                      </p>
                    </blockquote>

                    <section className="rounded-xl bg-[#111624] border border-[#D6B87C]/20 px-4 py-3.5 space-y-1.5">
                      <h3 className="text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#E7CFA2]">
                        {isEn ? 'Historical & Cultural Context' : 'Историко-культурный контекст'}
                      </h3>
                      <p className="text-[14px] text-[#EFE8DA] leading-[1.68]">
                        {verseStudy.historicalContext}
                      </p>
                    </section>

                    <section className="rounded-xl bg-[#111624] border border-[#D6B87C]/20 px-4 py-3.5 space-y-1.5">
                      <h3 className="text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#E7CFA2]">
                        {isEn ? 'Exegesis & Original Text' : 'Экзегетика и смысл оригинала'}
                      </h3>
                      <p className="text-[14px] text-[#EFE8DA] leading-[1.68]">
                        {verseStudy.exegesis}
                      </p>
                    </section>

                    <section className="rounded-xl bg-[#111624] border border-[#D6B87C]/20 px-4 py-3.5 space-y-1.5">
                      <h3 className="text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#E7CFA2]">
                        {isEn ? 'Biblical Theology & Life' : 'Богословский и практический итог'}
                      </h3>
                      <p className="text-[14px] text-[#EFE8DA] leading-[1.68]">
                        {verseStudy.theologyAndLife}
                      </p>
                    </section>

                    <div className="rounded-xl bg-[#0E121E] border border-[#D6B87C]/18 px-4 py-3 space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.14em] font-semibold text-[#B99A60]">
                        {isEn ? 'Methodological Basis & Authors' : 'Методическая опора и авторы'}
                      </span>
                      <p className="text-xs text-[#D8CFC0] leading-relaxed">
                        {verseStudy.sourceAuthor}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        triggerNativeHaptic();
                        setDeepDiveView(false);
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[#111624] hover:bg-[#171E30] border border-white/[0.08] text-xs font-medium text-[#E7CFA2] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Back to verse summary' : 'Вернуться к краткому смыслу'}</span>
                    </button>
                  </motion.div>
                )
              )}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}
