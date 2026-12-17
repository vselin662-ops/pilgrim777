import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  ChevronUp,
  Compass,
  CreditCard,
  Hexagon,
  MessageCircle,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { AmbassadorSupportSheet } from './components/AmbassadorSupportSheet';
import { DoveFlight } from './components/DoveFlight';
import { HexagonShaderButton } from './components/HexagonShaderButton';
import { MessengerHub, type GuestCallEntry } from './components/messenger/MessengerHub';
import { PilgrimBackdrop } from './components/PilgrimBackdrop';
import { SettingsView } from './components/SettingsView';
import { SubscriptionView } from './components/SubscriptionView';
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

export default function App() {
  const [guestCall, setGuestCall] = useState<GuestCallEntry | null>(() => readInitialGuestCall());
  const [lang, setLang] = useState<AppLanguage>('ru');
  const [activeTab, setActiveTab] = useState<AppTab>(() => (guestCall ? 'messenger' : 'tunnel'));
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
      if (parsed.connState === 'connected' && prevState !== 'connected') {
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

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Hexagon }> = [
    { id: 'tunnel', label: isEn ? 'Tunnel' : 'Туннель', icon: Hexagon },
    { id: 'messenger', label: isEn ? 'Chat' : 'Чат', icon: MessageCircle },
    { id: 'subscription', label: isEn ? 'Subscription' : 'Подписка', icon: CreditCard },
    { id: 'settings', label: isEn ? 'Settings' : 'Настройки', icon: Sliders },
  ];

  return (
    <div className="min-h-dvh bg-[#05070B] text-[#F4EFE6] flex flex-col lg:flex-row relative">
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

      {/* Desktop navigation rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 relative z-10 bg-[#080B12]/95 border-r border-white/[0.07] p-5 justify-between">
        <div className="space-y-8">
          <div className="px-2 pt-2 space-y-1.5">
            <div className="font-luxury text-2xl font-semibold tracking-[0.26em] pilgrim-wordmark whitespace-nowrap">
              PILGRIM
            </div>
            <div className="font-luxury text-sm font-medium tracking-wide text-[#DDD2BD]">
              Дорогу осилит идущий
            </div>
          </div>

          <nav className="space-y-1.5" aria-label={isEn ? 'Main navigation' : 'Основная навигация'}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const isDockedTunnel = item.id === 'tunnel' && heroDocked && connState === 'connected';
              const handleNavClick = () => {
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
                  onClick={handleNavClick}
                  className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#131826] text-[#F4EFE6] border border-[#D6B87C]/25'
                      : 'text-[#9B9488] hover:text-[#F4EFE6] hover:bg-white/[0.03]'
                  }`}
                >
                  {isDockedTunnel ? (
                    <SpinningMiniHex />
                  ) : (
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active && item.id === 'tunnel' && connState === 'connected'
                          ? 'text-[#FFF3D6] drop-shadow-[0_0_8px_rgba(231,207,162,0.8)]'
                          : active
                            ? 'text-[#E7CFA2]'
                            : ''
                      }`}
                    />
                  )}
                  <span className="flex-1 text-left">
                    {isDockedTunnel && active ? (isEn ? 'Disconnect' : 'Отключить') : item.label}
                  </span>
                  {item.id === 'messenger' && messengerUnread > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D4AF37] text-[#0A0B0E] text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                      {messengerUnread}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-white/[0.07] space-y-2">
          <button
            type="button"
            onClick={() => handleOpenSheet('ambassador')}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#D6B87C]/12 hover:bg-[#D6B87C]/20 border border-[#D6B87C]/30 text-xs font-semibold text-[#E7CFA2] flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <Sparkles className="w-4 h-4 shrink-0" />
              {isEn ? 'Ambassadors' : 'Амбассадоры'}
            </span>
            <ChevronUp className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => handleOpenSheet('support')}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#101420] hover:bg-[#171D2E] border border-white/[0.08] text-xs font-medium text-[#DFD8CA] flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <MessageCircle className="w-4 h-4 text-[#E7CFA2] shrink-0" />
              {isEn ? 'Support Chat' : 'Чат с поддержкой'}
            </span>
            <ChevronUp className="w-4 h-4 text-[#9B9488] shrink-0" />
          </button>
        </div>
      </aside>

      {/* Main workspace */}
      <main className="flex-1 min-w-0 relative z-10">
        <div
          className={`${
            activeTab === 'messenger' ? 'max-w-6xl px-3 sm:px-6 py-3 sm:py-6' : 'max-w-4xl px-5 sm:px-8 py-6 sm:py-8'
          } mx-auto`}
        >
          {activeTab === 'tunnel' && (
            <div className="min-h-[calc(100dvh-8.5rem)] lg:min-h-[calc(100dvh-4rem)] flex flex-col justify-between items-center gap-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-20">
              {/* Luxury Editorial Masthead — Pilgrim & Дорогу осилит идущий */}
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
                    <p className="text-xs text-rose-300/95 bg-[#05070B]/70 px-3 py-1 rounded-lg text-center max-w-xs" role="status">
                      {isEn
                        ? `Unable to reach channel (${connError}). Try again.`
                        : `Не удалось установить канал (${connError}).`}
                    </p>
                  )}
                </div>
              </header>

              {/* Center stage: Hexagon button before docking; completely open for walking Pilgrim once docked */}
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

              {/* Single non-repeating Synodal verse at the very bottom — no heavy box blocking art, sharp halo shadow for bright paintings */}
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
          )}

          {activeTab === 'subscription' && (
            <SubscriptionView
              lang={lang}
              plans={plans}
              selectedPlanId={selectedPlanId}
              onSelectPlan={setSelectedPlanId}
              devices={devices}
              onRemoveDevice={handleRemoveDevice}
              onOpenAmbassador={() => handleOpenSheet('ambassador')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              lang={lang}
              onChangeLang={setLang}
              settings={settings}
              onToggleSetting={handleToggleSetting}
              apps={apps}
              onToggleAppBypass={handleToggleAppBypass}
              protocolMode={protocolMode}
              onChangeProtocolMode={handleProtocolModeChange}
            />
          )}
        </div>
      </main>

      {/* Desktop centered bottom pull-up handle */}
      {activeTab !== 'messenger' && (
        <div className="hidden lg:flex fixed bottom-3 left-64 right-0 z-30 justify-center pointer-events-none">
          <div className="pointer-events-auto inline-flex items-center bg-[#0B0F18]/92 backdrop-blur-xl border border-[#D6B87C]/30 rounded-2xl p-1 shadow-xl">
            <button
              type="button"
              onClick={() => handleOpenSheet('ambassador')}
              className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold text-[#E7CFA2] hover:bg-white/[0.05] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isEn ? 'Ambassadors' : 'Амбассадорам'}
            </button>
            <span className="w-px h-5 bg-white/[0.1]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => handleOpenSheet('support')}
              className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-medium text-[#DFD8CA] hover:bg-white/[0.05] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#E7CFA2]" />
              {isEn ? 'Support Chat' : 'Чат с поддержкой'}
            </button>
          </div>
        </div>
      )}

      {/* Mobile bottom thumb zone: Slim pull-up drawer bar + 4-tab dock (hidden when Messenger window is active) */}
      {activeTab !== 'messenger' && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40">
          {/* Pull-up trigger strip for Ambassadors & Support Chat */}
          <div className="bg-[#090C14]/95 backdrop-blur-xl border-t border-[#D6B87C]/25 grid grid-cols-2 items-center px-2">
            <button
              type="button"
              onClick={() => handleOpenSheet('ambassador')}
              className="min-h-[40px] px-2 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#E7CFA2] whitespace-nowrap cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? 'Ambassadors' : 'Амбассадоры'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenSheet('support')}
              className="min-h-[40px] px-2 border-l border-white/[0.07] flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#DFD8CA] whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#E7CFA2] shrink-0" />
              <span>{isEn ? 'Support Chat' : 'Чат поддержки'}</span>
            </button>
          </div>

          {/* 4-Tab Bottom Navigation Dock — spinning golden hexagon docks into "Туннель" when active */}
          <nav
            aria-label={isEn ? 'Bottom navigation' : 'Нижняя навигация'}
            className="min-h-14 pb-[env(safe-area-inset-bottom)] bg-[#06080E]/96 backdrop-blur-xl border-t border-white/[0.08] grid grid-cols-4 items-center px-1.5"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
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
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-[#0A0B0E] text-[9px] font-bold inline-flex items-center justify-center tabular-nums">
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

      {/* Standalone Full-Screen Messenger Window (rendered outside main stacking context) */}
      {activeTab === 'messenger' && (
        <MessengerHub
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
      )}

      {/* Bottom Sheet: Ambassadors & Support Chat */}
      <AmbassadorSupportSheet
        open={sheetOpen}
        initialTab={sheetTab}
        onClose={() => setSheetOpen(false)}
        lang={lang}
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
                    <p className="text-xs text-[#C8A86B]/95 leading-snug">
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
                      <h3 className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#C8A86B]">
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
                      <h3 className="text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#C8A86B]">
                        {isEn ? 'Historical & Cultural Context' : 'Историко-культурный контекст'}
                      </h3>
                      <p className="text-[14px] text-[#EFE8DA] leading-[1.68]">
                        {verseStudy.historicalContext}
                      </p>
                    </section>

                    <section className="rounded-xl bg-[#111624] border border-[#D6B87C]/20 px-4 py-3.5 space-y-1.5">
                      <h3 className="text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#C8A86B]">
                        {isEn ? 'Exegesis & Original Text' : 'Экзегетика и смысл оригинала'}
                      </h3>
                      <p className="text-[14px] text-[#EFE8DA] leading-[1.68]">
                        {verseStudy.exegesis}
                      </p>
                    </section>

                    <section className="rounded-xl bg-[#111624] border border-[#D6B87C]/20 px-4 py-3.5 space-y-1.5">
                      <h3 className="text-[10.5px] uppercase tracking-[0.14em] font-semibold text-[#C8A86B]">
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
