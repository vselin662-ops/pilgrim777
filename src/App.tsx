import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  ChevronUp,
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
import { PilgrimBackdrop } from './components/PilgrimBackdrop';
import { SettingsView } from './components/SettingsView';
import { SubscriptionView } from './components/SubscriptionView';
import { pickNextVerseIndex, SYNODAL_VERSES } from './data/bibleVerses';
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
  SplitAppItem,
  UserSettings,
} from './types/piligrim';

const PLANS_BY_LANG: Record<AppLanguage, PlanTier[]> = {
  ru: [
    {
      id: 'plan-2',
      devicesLimit: 2,
      label: '2 пользователя',
      priceRub: 199,
      perMonthNote: 'для себя',
      speedPolicy: 'Без лимита скорости',
    },
    {
      id: 'plan-5',
      devicesLimit: 5,
      label: '5 пользователей',
      priceRub: 240,
      perMonthNote: 'телефон и дом',
      speedPolicy: 'Без лимита скорости',
    },
    {
      id: 'plan-10',
      devicesLimit: 10,
      label: '10 пользователей',
      priceRub: 500,
      perMonthNote: 'семья или команда',
      speedPolicy: 'Приоритет канала',
    },
  ],
  en: [
    {
      id: 'plan-2',
      devicesLimit: 2,
      label: '2 devices',
      priceRub: 199,
      perMonthNote: 'personal',
      speedPolicy: 'Unlimited speed',
    },
    {
      id: 'plan-5',
      devicesLimit: 5,
      label: '5 devices',
      priceRub: 240,
      perMonthNote: 'phone & home',
      speedPolicy: 'Unlimited speed',
    },
    {
      id: 'plan-10',
      devicesLimit: 10,
      label: '10 devices',
      priceRub: 500,
      perMonthNote: 'family or team',
      speedPolicy: 'Priority channel',
    },
  ],
};

const INITIAL_DEVICES: LinkedDevice[] = [
  {
    id: 'dev-1',
    name: 'Основной телефон',
    platform: 'Android 15',
    addedAt: 'Сегодня',
    isCurrent: true,
    lastActive: 'Активно',
  },
  {
    id: 'dev-2',
    name: 'MacBook Air',
    platform: 'macOS',
    addedAt: '14 нояб',
    isCurrent: false,
    lastActive: '2 ч назад',
  },
];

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

export default function App() {
  const [lang, setLang] = useState<AppLanguage>('ru');
  const [activeTab, setActiveTab] = useState<AppTab>('tunnel');
  const [connState, setConnState] = useState<ConnectionState>('disconnected');
  const [connError, setConnError] = useState<string | null>(null);
  const [doveBurstId, setDoveBurstId] = useState(0);
  const [heroDocked, setHeroDocked] = useState(false);

  const [verseIdx, setVerseIdx] = useState<number>(() => pickNextVerseIndex());
  const [commentaryOpen, setCommentaryOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<'ambassador' | 'support'>('ambassador');
  const [disclosureOpen, setDisclosureOpen] = useState(false);

  const [selectedPlanId, setSelectedPlanId] = useState('plan-5');
  const [devices, setDevices] = useState<LinkedDevice[]>(INITIAL_DEVICES);
  const [apps, setApps] = useState<SplitAppItem[]>(INITIAL_APPS);
  const [protocolMode, setProtocolMode] = useState<'Авто' | 'Резерв'>('Авто');
  const [settings, setSettings] = useState<UserSettings>({
    autoConnect: true,
    killSwitch: true,
    seamlessRoaming: true,
    biometricDeviceApproval: true,
  });

  const isEn = lang === 'en';
  const plans = PLANS_BY_LANG[lang];
  const currentVerse = SYNODAL_VERSES[verseIdx] ?? SYNODAL_VERSES[0];

  const leftAppRef = useRef(false);
  const prevConnStateRef = useRef<ConnectionState>('disconnected');

  const rotateVerse = useCallback(() => {
    setVerseIdx((prev) => pickNextVerseIndex(prev));
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!commentaryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCommentaryOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commentaryOpen]);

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

  const handleAddDevice = (name: string, platform: string) => {
    setDevices((prev) => [
      ...prev,
      {
        id: `dev-${Date.now()}`,
        name,
        platform,
        addedAt: isEn ? 'Just now' : 'Только что',
        isCurrent: false,
        lastActive: isEn ? 'Active' : 'Активно',
      },
    ]);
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

  const handleProtocolModeChange = (mode: 'Авто' | 'Резерв') => {
    triggerNativeHaptic();
    setProtocolMode(mode);
    syncNativeRouteMode(mode);
  };

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Hexagon }> = [
    { id: 'tunnel', label: isEn ? 'Tunnel' : 'Туннель', icon: Hexagon },
    { id: 'subscription', label: isEn ? 'Subscription' : 'Подписка', icon: CreditCard },
    { id: 'settings', label: isEn ? 'Settings' : 'Настройки', icon: Sliders },
  ];

  return (
    <div className="min-h-screen bg-[#05070B] text-[#F4EFE6] flex flex-col lg:flex-row relative">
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
                  <span>
                    {isDockedTunnel && active ? (isEn ? 'Disconnect' : 'Отключить') : item.label}
                  </span>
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
        <div className="max-w-4xl mx-auto px-5 sm:px-8 py-6 sm:py-8">
          {activeTab === 'tunnel' && (
            <div className="min-h-[calc(100vh-8.5rem)] lg:min-h-[calc(100vh-4rem)] flex flex-col justify-between items-center gap-6 pb-36 lg:pb-24">
              {/* Luxury Editorial Masthead — Pilgrim & Дорогу осилит идущий */}
              <header className="w-full text-center pt-1 sm:pt-3 space-y-2.5">
                <h1 className="font-luxury text-4xl sm:text-5xl font-semibold tracking-[0.34em] pl-[0.34em] pilgrim-wordmark uppercase">
                  PILGRIM
                </h1>
                <div className="w-32 h-px mx-auto bg-gradient-to-r from-transparent via-[#D6B87C]/60 to-transparent" />
                <p className="font-luxury text-xl sm:text-2xl font-medium tracking-[0.04em] text-[#E4DAC6]">
                  Дорогу осилит идущий
                </p>

                <div className="pt-1 flex flex-col items-center justify-center gap-1">
                  <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#D6CEC0]">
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
                    <p className="text-xs text-rose-300/90 text-center max-w-xs" role="status">
                      {isEn
                        ? 'Unable to reach channel. Try again in a moment.'
                        : 'Не удалось установить канал. Повторите попытку.'}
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

              {/* Single non-repeating Synodal verse per visit — opens chronology & chapter context */}
              <section
                aria-label={isEn ? 'Synodal Bible verse' : 'Синодальная Библия'}
                className="relative z-20 w-full max-w-xl mx-auto px-2 text-center space-y-2.5"
              >
                <p className="font-luxury text-lg sm:text-[22px] leading-relaxed font-medium text-[#F4EFE6]">
                  «{currentVerse.text}»
                </p>
                <div className="flex items-center justify-center gap-2 text-xs sm:text-sm tracking-wide text-[#C8A86B]">
                  <button
                    type="button"
                    onClick={() => currentVerse.commentary && setCommentaryOpen(true)}
                    className="min-h-[44px] px-1.5 inline-flex items-center whitespace-nowrap hover:text-[#FFF3D6] underline decoration-[#D6B87C]/40 underline-offset-4 transition-colors cursor-pointer"
                  >
                    {currentVerse.reference}
                  </button>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">Синодальная Библия</span>
                </div>

                {currentVerse.commentary && (
                  <div className="pt-0.5 flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        triggerNativeHaptic();
                        setCommentaryOpen(true);
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B0E17]/80 hover:bg-[#141928]/90 border border-[#D6B87C]/30 hover:border-[#D6B87C]/55 backdrop-blur-md inline-flex items-center justify-center gap-2 text-xs font-medium text-[#E7CFA2] hover:text-[#FFF3D6] transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isEn ? 'Chronology & Context' : 'Хронология и смысл стиха'}
                      </span>
                    </button>
                  </div>
                )}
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
              onAddDevice={handleAddDevice}
              onRemoveDevice={handleRemoveDevice}
              biometricRequired={settings.biometricDeviceApproval}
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

      {/* Mobile bottom thumb zone: Slim pull-up drawer bar + 3-tab dock */}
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

        {/* 3-Tab Bottom Navigation Dock — spinning golden hexagon docks into "Туннель" when active */}
        <nav
          aria-label={isEn ? 'Bottom navigation' : 'Нижняя навигация'}
          className="h-14 bg-[#06080E]/96 backdrop-blur-xl border-t border-white/[0.08] grid grid-cols-3 items-center px-2"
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
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
                  active ? 'text-[#F4EFE6]' : 'text-[#86817A] hover:text-[#DFD8CA]'
                }`}
              >
                {isDockedTunnel ? (
                  <SpinningMiniHex />
                ) : (
                  <Icon
                    className={`w-5 h-5 ${
                      active && item.id === 'tunnel' && connState === 'connected'
                        ? 'text-[#FFF3D6] drop-shadow-[0_0_8px_rgba(231,207,162,0.8)]'
                        : active
                          ? 'text-[#E7CFA2]'
                          : ''
                    }`}
                  />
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

      {/* Chronological & Theological Commentary Modal */}
      {commentaryOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Verse chronology and commentary' : 'Хронология и богословский комментарий стиха'}
          onClick={() => setCommentaryOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-[#0A0D16] border border-[#D6B87C]/30 rounded-t-3xl sm:rounded-3xl p-6 max-h-[85vh] overflow-y-auto space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#D6B87C]/15 border border-[#D6B87C]/30 flex items-center justify-center text-[#E7CFA2] shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-luxury text-xl font-semibold text-[#F4EFE6]">
                    {isEn ? 'Chronology & Meaning' : 'Хронология и смысл'}
                  </h2>
                  {currentVerse.era && (
                    <p className="text-xs text-[#C8A86B] mt-0.5 leading-snug">{currentVerse.era}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCommentaryOpen(false)}
                aria-label={isEn ? 'Close' : 'Закрыть'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F4EFE6] hover:bg-white/[0.04] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <blockquote className="border-l-2 border-[#D6B87C]/60 pl-4 space-y-1.5">
              <p className="font-luxury text-lg sm:text-xl leading-relaxed text-[#F4EFE6]">
                «{currentVerse.text}»
              </p>
              <footer className="text-xs font-medium text-[#C8A86B]">
                {currentVerse.reference} · Синодальная Библия
              </footer>
            </blockquote>

            {currentVerse.commentary && (
              <div className="space-y-2">
                <h3 className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#9B9488]">
                  {isEn ? 'What this verse tells us' : 'Что рассказывает нам этот стих'}
                </h3>
                <p className="text-sm text-[#DFD8CA] leading-relaxed">
                  {currentVerse.commentary}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
