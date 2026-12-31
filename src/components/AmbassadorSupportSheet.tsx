import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarPlus,
  Check,
  Copy,
  Gift,
  Mail,
  RotateCcw,
  Send,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { SUPPORT_CONTACTS } from '../data/appSupportKnowledge';
import { askSupportAi } from '../services/supportAiService';
import { FormattedSupportText } from './support/FormattedSupportText';
import type { AppProfile } from '../config/appProfile';
import type { AppLanguage, SupportMessage } from '../types/piligrim';

interface AmbassadorSupportSheetProps {
  open: boolean;
  initialTab: 'ambassador' | 'support';
  onClose: () => void;
  lang: AppLanguage;
  appProfile?: AppProfile;
}

const UNIFIED_TARIFF_RUB = 400;

function getInitialSupportMessages(lang: AppLanguage, appProfile: AppProfile = 'full'): SupportMessage[] {
  const isVpnOnly = appProfile === 'vpn';
  return [
    {
      id: 'm-1',
      sender: 'support',
      text: isVpnOnly
        ? lang === 'en'
          ? 'Hello! This is Pilgrim VPN support. The app currently runs free with automatic access — ask about connection, protocol modes, app exceptions, or Kill Switch.'
          : 'Здравствуйте! Это поддержка Pilgrim VPN. Сейчас приложение работает бесплатно и без ручной выдачи ключей — спросите про подключение, выбор режима, исключения приложений или Kill Switch.'
        : lang === 'en'
          ? 'Hello! I am the PILIGRIM & NA GRANI technical support assistant. Ask how to configure VPN, live streams, video calls, plans, or any app feature — or contact @Selin777ru / Email below.'
          : 'Здравствуйте! Я технический ассистент PILIGRIM и мессенджера «НА ГРАНИ». Спросите, как настроить любой раздел (например, прямые эфиры, видеовстречи, VPN или исключения) — дам пошаговую инструкцию.',
      time: lang === 'en' ? 'Now' : 'Сейчас',
    },
  ];
}

export function AmbassadorSupportSheet({
  open,
  initialTab,
  onClose,
  lang,
  appProfile = 'full',
}: AmbassadorSupportSheetProps) {
  const isEn = lang === 'en';
  const isVpnOnly = appProfile === 'vpn';
  const [sheetTab, setSheetTab] = useState<'ambassador' | 'support'>(
    isVpnOnly ? 'support' : initialTab
  );

  const [lastInitial, setLastInitial] = useState(initialTab);
  if (open && initialTab !== lastInitial) {
    setLastInitial(initialTab);
    setSheetTab(isVpnOnly ? 'support' : initialTab);
  }
  const activeSheetTab: 'ambassador' | 'support' = isVpnOnly ? 'support' : sheetTab;

  // Unit-economics-safe ambassador state:
  // 10% base (unlocked at 5+ active friends), 15% for major partners (50+ active friends)
  // Plus +7 free subscription days per paying friend for ordinary users.
  const [friendsCount, setFriendsCount] = useState(25);
  const avgTariff = UNIFIED_TARIFF_RUB;
  const [balanceRub, setBalanceRub] = useState(1680);
  const [activeFriends, setActiveFriends] = useState(7);
  const [bonusDays, setBonusDays] = useState(21);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutTarget, setPayoutTarget] = useState('+7 ... · СБП');
  const [payoutDone, setPayoutDone] = useState(false);

  const [messages, setMessages] = useState<SupportMessage[]>(() =>
    getInitialSupportMessages(lang, appProfile)
  );
  const [draft, setDraft] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showMobileContacts, setShowMobileContacts] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const sessionIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `sup-${crypto.randomUUID()}`
      : `sup-${Date.now().toString(36)}`
  );

  useEffect(() => {
    if (open && sheetTab === 'support' && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [open, sheetTab, messages, isReplying]);

  const partnerPct = friendsCount >= 50 ? 15 : 10;
  const projectedMonthlyRub = useMemo(
    () => Math.round(friendsCount * avgTariff * (partnerPct / 100)),
    [friendsCount, avgTariff, partnerPct]
  );
  const projectedFreeDays = friendsCount * 7;

  const referralUrl = 'https://pilgrim.app/p/ivan';
  const promoCode = 'PILGRIM10';

  if (!open) return null;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleTestReferral = () => {
    const pct = activeFriends + 1 >= 50 ? 0.15 : 0.1;
    const bonus = Math.round(avgTariff * pct);
    setBalanceRub((prev) => prev + bonus);
    setActiveFriends((prev) => prev + 1);
    setBonusDays((prev) => prev + 7);
  };

  const handlePayoutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (balanceRub < 1500 || activeFriends < 5 || !payoutTarget.trim()) return;
    setBalanceRub(0);
    setPayoutOpen(false);
    setPayoutDone(true);
    window.setTimeout(() => setPayoutDone(false), 3200);
  };

  const handleSendMessage = async (e?: React.FormEvent, preset?: string) => {
    e?.preventDefault();
    const text = (preset ?? draft).trim();
    if (!text || isReplying) return;
    const now = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const userMsg: SupportMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text,
      time: now,
    };
    const historySnapshot = [...messages];
    setMessages((prev) => [...prev, userMsg]);
    setSupportError(null);
    if (!preset) setDraft('');
    setIsReplying(true);

    try {
      const replyText = await askSupportAi({
        message: text,
        history: historySnapshot,
        sessionId: sessionIdRef.current,
        lang,
      });
      const replyTime = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `s-${Date.now() + 1}`,
          sender: 'support',
          text: replyText,
          time: replyTime,
        },
      ]);
    } catch (err: unknown) {
      const errText =
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to reach support assistant.'
            : 'Не удалось получить ответ поддержки.';
      setSupportError(errText);
    } finally {
      setIsReplying(false);
    }
  };

  const latestUserText =
    [...messages].reverse().find((m) => m.sender === 'user')?.text ??
    'Здравствуйте! Обращение в поддержку Pilgrim.';
  const encodedMsg = encodeURIComponent(latestUserText);

  const contacts = [
    {
      id: 'tg',
      name: 'Telegram',
      value: SUPPORT_CONTACTS.telegramHandle,
      rawCopy: SUPPORT_CONTACTS.telegramHandle,
      href: `${SUPPORT_CONTACTS.telegramUrl}?text=${encodedMsg}`,
      actionLabel: isEn ? 'Message' : 'Написать',
      icon: Send,
    },
    {
      id: 'mail',
      name: isEn ? 'Email' : 'Почта',
      value: SUPPORT_CONTACTS.email,
      rawCopy: SUPPORT_CONTACTS.email,
      href: `mailto:${SUPPORT_CONTACTS.email}?subject=${encodeURIComponent('Pilgrim — обращение')}&body=${encodedMsg}`,
      actionLabel: isEn ? 'Email' : 'Написать',
      icon: Mail,
    },
  ];

  const canWithdraw = balanceRub >= 1500 && activeFriends >= 5;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isVpnOnly ? (isEn ? 'Support' : 'Поддержка') : isEn ? 'Ambassadors and Support' : 'Амбассадоры и поддержка'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl lg:max-w-4xl h-[92dvh] sm:h-[82vh] max-h-[840px] flex flex-col bg-[#080B13] border border-[#D6B87C]/22 rounded-t-[28px] sm:rounded-[28px] overflow-hidden shadow-[0_32px_100px_rgba(0,0,0,0.72)]">
        <div className="py-3 px-4 sm:px-6 border-b border-white/[0.07] shrink-0 bg-[#060910]">
          <div className="w-9 h-1 rounded-full bg-white/15 mx-auto mb-2.5 sm:hidden" />
          <div className="flex items-center justify-between gap-4">
            {isVpnOnly ? (
              <div className="text-sm font-semibold text-[#F4EFE6]">
                {isEn ? 'Pilgrim Support' : 'Поддержка Pilgrim'}
              </div>
            ) : (
              <div
                className="inline-flex items-center p-1 bg-[#05070D] border border-white/[0.08] rounded-xl"
                role="tablist"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSheetTab === 'ambassador'}
                  onClick={() => setSheetTab('ambassador')}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeSheetTab === 'ambassador'
                      ? 'bg-[#D6B87C] text-[#080A0F]'
                      : 'text-[#A8A095] hover:text-[#F4EFE6]'
                  }`}
                >
                  {isEn ? 'Ambassadors' : 'Амбассадоры'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSheetTab === 'support'}
                  onClick={() => setSheetTab('support')}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeSheetTab === 'support'
                      ? 'bg-[#D6B87C] text-[#080A0F]'
                      : 'text-[#A8A095] hover:text-[#F4EFE6]'
                  }`}
                >
                  {isEn ? 'Support Chat' : 'Чат и поддержка'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close drawer' : 'Закрыть окно'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A8A095] hover:text-[#F4EFE6] hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          className={
            activeSheetTab === 'ambassador'
              ? 'flex-1 min-h-0 overflow-y-auto p-5 sm:p-7'
              : 'flex-1 min-h-0 overflow-hidden flex flex-col'
          }
        >
          {activeSheetTab === 'ambassador' ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h2 className="font-luxury text-2xl sm:text-3xl font-semibold text-[#F4EFE6] leading-snug">
                  {isEn
                    ? 'Free Pilgrim for yourself + partner income'
                    : 'Бесплатный Pilgrim себе и пассивный доход с приглашений'}
                </h2>
                <p className="text-xs sm:text-sm text-[#A8A095] leading-relaxed">
                  {isEn
                    ? 'Every paying friend grants +7 free days. From 5 active friends, earn 10% (or 15% at 50+) with every payment.'
                    : 'За каждого друга — сразу +7 дней подписки себе. От 5 активных друзей открывается вывод деньгами: 10% с каждой оплаты (от 50 друзей — 15%).'}
                </p>
              </div>

              {/* 3 sustainable, crystal-clear tiers */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#101420] border border-[#D6B87C]/35 space-y-1">
                  <div className="text-lg font-mono tabular-nums font-semibold text-[#FFF3D6]">
                    +7 {isEn ? 'days' : 'дней'}
                  </div>
                  <div className="text-xs font-semibold text-[#F4EFE6]">
                    {isEn ? 'For every friend' : 'За каждого друга'}
                  </div>
                  <div className="text-[11px] text-[#9B9488] leading-snug">
                    {isEn
                      ? '4 friends = a full free month'
                      : '4–5 друзей полностью окупают вашу подписку'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#101420] border border-[#D6B87C]/20 space-y-1">
                  <div className="text-lg font-mono tabular-nums font-semibold text-[#E7CFA2]">
                    10%
                  </div>
                  <div className="text-xs font-semibold text-[#F4EFE6]">
                    {isEn ? 'Partner · 5+ active' : 'Партнёр · от 5 друзей'}
                  </div>
                  <div className="text-[11px] text-[#9B9488] leading-snug">
                    {isEn
                      ? 'From every payment while friends stay'
                      : 'С каждой оплаты и продления · без самовыкупа'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#101420] border border-[#D6B87C]/20 space-y-1">
                  <div className="text-lg font-mono tabular-nums font-semibold text-[#E7CFA2]">
                    15%
                  </div>
                  <div className="text-xs font-semibold text-[#F4EFE6]">
                    {isEn ? 'Ambassador · 50+ active' : 'Амбассадор · 50+'}
                  </div>
                  <div className="text-[11px] text-[#9B9488] leading-snug">
                    {isEn
                      ? 'Max rate for channels & creators'
                      : 'Повышенная ставка для авторов и сообществ'}
                  </div>
                </div>
              </div>

              {/* Simple income & free-days calculator */}
              <div className="p-4 rounded-2xl bg-[#0F131E] border border-white/[0.08] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F4EFE6]">
                    {isEn ? 'Monthly partner estimate' : 'Калькулятор партнёра'}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#1D2436] text-xs font-mono tabular-nums text-[#E7CFA2]">
                    {UNIFIED_TARIFF_RUB} ₽ / {isEn ? 'mo' : 'мес'}
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="amb-slider" className="text-[#A8A095]">
                      {isEn ? 'Active subscribers invited:' : 'Активных подписчиков по ссылке:'}
                    </label>
                    <span className="font-mono tabular-nums text-sm font-semibold text-[#F4EFE6]">
                      {friendsCount} {isEn ? 'users' : 'чел.'}
                    </span>
                  </div>
                  <input
                    id="amb-slider"
                    type="range"
                    min={5}
                    max={250}
                    step={5}
                    value={friendsCount}
                    onChange={(e) => setFriendsCount(Number(e.target.value))}
                    className="w-full accent-[#D6B87C] cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.07]">
                  <div>
                    <div className="text-[11px] text-[#9B9488]">
                      {isEn
                        ? `Your monthly income (${partnerPct}%)`
                        : `Ваш доход каждый месяц (${partnerPct}%)`}
                    </div>
                    <div className="text-lg font-mono tabular-nums font-semibold text-[#E7CFA2] mt-0.5">
                      +{projectedMonthlyRub.toLocaleString('ru-RU')} ₽/мес
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#9B9488]">
                      {isEn ? 'Or free subscription bonus' : 'Или бонус днями к себе'}
                    </div>
                    <div className="text-lg font-mono tabular-nums font-semibold text-[#FFF3D6] mt-0.5">
                      +{projectedFreeDays} {isEn ? 'days' : 'дн.'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Referral link & promo */}
              <div className="p-4 rounded-2xl bg-[#101420] border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F4EFE6]">
                    {isEn ? 'Personal link & -10% friend code' : 'Ваша ссылка и промокод другу (-10%)'}
                  </span>
                  <span className="font-mono text-[#E7CFA2]">{promoCode}</span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={referralUrl}
                    aria-label={isEn ? 'Referral link' : 'Реферальная ссылка'}
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#06080E] border border-white/[0.08] text-xs font-mono text-[#DFD8CA]"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('reflink', referralUrl)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'reflink' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    {copiedKey === 'reflink'
                      ? isEn
                        ? 'Copied'
                        : 'Скопировано'
                      : isEn
                        ? 'Copy'
                        : 'Копия'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                  <button
                    type="button"
                    onClick={() => copyText('promocode', promoCode)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Gift className="w-3.5 h-3.5 text-[#E7CFA2]" />
                    {copiedKey === 'promocode' ? 'Промокод скопирован' : `Скопировать ${promoCode}`}
                  </button>

                  <button
                    type="button"
                    onClick={handleTestReferral}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#D6B87C]/15 hover:bg-[#D6B87C]/25 text-[#E7CFA2] font-medium cursor-pointer"
                  >
                    + Тест: друг продлил (+{Math.round(avgTariff * (activeFriends + 1 >= 50 ? 0.15 : 0.1))} ₽)
                  </button>
                </div>
              </div>

              {/* Balance & payout */}
              <div className="p-4 rounded-2xl bg-[#101420] border border-white/[0.08] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs text-[#9B9488] flex flex-wrap items-center gap-2">
                      <span>
                        {activeFriends} {isEn ? 'active friends' : 'активных друзей'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#FFF3D6]">
                        <CalendarPlus className="w-3.5 h-3.5 text-[#E7CFA2]" />+{bonusDays}{' '}
                        {isEn ? 'free days' : 'дн. себе'}
                      </span>
                    </div>
                    <div className="text-xl font-mono tabular-nums font-semibold text-[#F4EFE6]">
                      {balanceRub.toLocaleString('ru-RU')} ₽
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!canWithdraw}
                    onClick={() => setPayoutOpen((v) => !v)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      canWithdraw
                        ? 'bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] cursor-pointer'
                        : 'bg-[#181C28] text-[#666E80] cursor-not-allowed'
                    }`}
                  >
                    <Wallet className="w-4 h-4" />
                    {isEn ? 'Withdraw (1,500 ₽+)' : 'Вывод от 1 500 ₽'}
                  </button>
                </div>

                {payoutDone && (
                  <div className="text-xs text-[#FFF3D6] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#E7CFA2]" />
                    Заявка оформлена. Перевод на СБП отправляется самозанятым/ИП без комиссии.
                  </div>
                )}

                {payoutOpen && (
                  <form onSubmit={handlePayoutSubmit} className="pt-3 border-t border-white/[0.07] space-y-2.5">
                    <label htmlFor="payout-dest" className="block text-xs text-[#A8A095]">
                      СБП или карта (минимум 5 активных друзей, вывод от 1 500 ₽)
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="payout-dest"
                        type="text"
                        value={payoutTarget}
                        onChange={(e) => setPayoutTarget(e.target.value)}
                        className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#06080E] border border-white/[0.1] text-xs font-mono text-[#F4EFE6]"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Отправить
                      </button>
                    </div>
                  </form>
                )}

                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div className="text-xs text-[#9B9488] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#E7CFA2]" />
                    <span>Есть свой канал или 50+ клиентов?</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft('Здравствуйте! Хочу подключиться как амбассадор 15%, моя площадка: ');
                      setSheetTab('support');
                    }}
                    className="text-xs font-semibold text-[#E7CFA2] hover:text-[#FFF3D6] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    Написать напрямую <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
              {/* Left: Full-height pinned Support Chat */}
              <div className="lg:col-span-8 flex flex-col min-h-0 h-full">
                {/* Quiet luxury chat header */}
                <div className="px-4 sm:px-6 py-3 border-b border-white/[0.06] bg-[#0A0E18]/80 flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#171E2E] to-[#0D121D] border border-[#D6B87C]/35 flex items-center justify-center shrink-0"
                    >
                      <span className="font-luxury text-base font-semibold text-[#E7CFA2] leading-none">
                        P
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-luxury text-[19px] sm:text-xl font-semibold text-[#F4EFE6] leading-tight truncate">
                        {isEn ? 'Piligrim Support' : 'Поддержка Piligrim'}
                      </h2>
                      <p className="text-[11px] text-[#9A9386] truncate">
                        {isVpnOnly
                          ? isEn
                            ? 'SLN-3 tunnel, modes, Kill Switch & exceptions'
                            : 'Туннель SLN-3, режимы, исключения и защита'
                          : isEn
                            ? 'VPN, video calls, live streams & account help'
                            : 'VPN, видеовстречи, эфиры и настройки'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowMobileContacts((v) => !v)}
                      className="lg:hidden min-h-[36px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-[11px] font-medium text-[#DFD8CA] cursor-pointer transition-colors"
                    >
                      {showMobileContacts
                        ? isEn
                          ? 'Chat'
                          : 'К чату'
                        : isEn
                          ? 'Contacts'
                          : 'Контакты'}
                    </button>
                    {messages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMessages(getInitialSupportMessages(lang, appProfile));
                          setSupportError(null);
                          setDraft('');
                          sessionIdRef.current =
                            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                              ? `sup-${crypto.randomUUID()}`
                              : `sup-${Date.now().toString(36)}`;
                        }}
                        aria-label={isEn ? 'Clear chat' : 'Начать новый диалог'}
                        title={isEn ? 'New conversation' : 'Новый диалог'}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#9A9386] hover:text-[#E7CFA2] hover:bg-white/[0.05] cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Mobile collapsible direct contacts drawer */}
                {showMobileContacts && (
                  <div className="lg:hidden px-4 py-3 border-b border-white/[0.06] bg-[#0B101B] space-y-2.5 shrink-0">
                    {contacts.map((c) => {
                      const Icon = c.icon;
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0F1523] border border-white/[0.07]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-[#161E30] border border-[#D6B87C]/25 flex items-center justify-center text-[#E7CFA2] shrink-0">
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F4EFE6]">{c.name}</div>
                              <div className="text-[11px] font-mono text-[#9A9386] truncate">
                                {c.value}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyText(c.id, c.rawCopy)}
                              aria-label={isEn ? 'Copy' : 'Копировать'}
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-white/[0.05] text-[#DFD8CA] cursor-pointer"
                            >
                              {copiedKey === c.id ? (
                                <Check className="w-3.5 h-3.5 text-[#E7CFA2]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <a
                              href={c.href}
                              target={c.href.startsWith('http') ? '_blank' : undefined}
                              rel={c.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                              className="min-h-[34px] px-3 inline-flex items-center rounded-lg bg-[#D6B87C]/15 text-[#E7CFA2] text-[11px] font-semibold whitespace-nowrap"
                            >
                              {c.actionLabel}
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Scrolling message list */}
                <div
                  ref={chatScrollRef}
                  className="flex-1 min-h-0 px-4 sm:px-6 py-4 space-y-4 overflow-y-auto overscroll-contain"
                >
                  {messages.map((msg) => {
                    const isUser = msg.sender === 'user';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        {!isUser && (
                          <div className="flex items-center gap-1.5 text-[11px] text-[#8E877B] mb-1 px-0.5">
                            <span className="font-medium text-[#C8B99B]">Piligrim</span>
                            <span aria-hidden="true">·</span>
                            <span>{msg.time}</span>
                          </div>
                        )}
                        <div
                          className={
                            isUser
                              ? 'max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-[#D6B87C] text-[#090B10] text-sm font-medium leading-relaxed whitespace-pre-line'
                              : 'max-w-[92%] sm:max-w-[86%] px-4 py-3.5 rounded-2xl rounded-tl-md bg-[#101624] border border-white/[0.07]'
                          }
                        >
                          {isUser ? msg.text : <FormattedSupportText text={msg.text} />}
                        </div>

                        {isUser ? (
                          <span className="text-[11px] text-[#7A7469] mt-1 px-1">{msg.time}</span>
                        ) : (
                          msg.id !== 'm-1' && (
                            <div className="flex items-center gap-3 mt-1.5 px-1">
                              <button
                                type="button"
                                onClick={() => copyText(`msg-${msg.id}`, msg.text)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#8E877B] hover:text-[#E7CFA2] cursor-pointer transition-colors"
                              >
                                {copiedKey === `msg-${msg.id}` ? (
                                  <Check className="w-3 h-3 text-[#E7CFA2]" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>
                                  {copiedKey === `msg-${msg.id}`
                                    ? isEn
                                      ? 'Copied'
                                      : 'Скопировано'
                                    : isEn
                                      ? 'Copy reply'
                                      : 'Копировать'}
                                </span>
                              </button>
                              <a
                                href={`${SUPPORT_CONTACTS.telegramUrl}?text=${encodedMsg}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-[#8E877B] hover:text-[#E7CFA2] transition-colors"
                              >
                                <Send className="w-3 h-3" />
                                <span>{isEn ? 'Ask a human' : 'Написать человеку'}</span>
                              </a>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}

                  {isReplying && (
                    <div className="flex flex-col items-start">
                      <div className="px-4 py-3 rounded-2xl rounded-tl-md bg-[#101624] border border-[#D6B87C]/15 inline-flex items-center gap-2 text-xs text-[#C8B99B]">
                        <span className="flex items-center gap-1" aria-hidden="true">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#D6B87C] animate-pulse" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#D6B87C]/70 animate-pulse [animation-delay:150ms]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#D6B87C]/45 animate-pulse [animation-delay:300ms]" />
                        </span>
                        <span>{isEn ? 'Preparing answer...' : 'Подбираю ответ...'}</span>
                      </div>
                    </div>
                  )}
                </div>

                {supportError && (
                  <div
                    role="alert"
                    className="mx-4 sm:mx-6 mb-2 px-3.5 py-2 rounded-xl bg-rose-950/50 border border-rose-500/35 text-xs text-rose-200 leading-relaxed shrink-0"
                  >
                    {supportError}
                  </div>
                )}

                {/* Compact single-row horizontal quick topics */}
                <div className="px-4 sm:px-6 pt-2 pb-2 border-t border-white/[0.06] bg-[#070A12] shrink-0">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {(isVpnOnly
                      ? isEn
                        ? [
                            'Connection issue',
                            'Protocol modes',
                            'App exceptions',
                            'Kill Switch',
                          ]
                        : [
                            'Не подключается',
                            'Режимы протокола',
                            'Исключения приложений',
                            'Kill Switch',
                          ]
                      : isEn
                        ? [
                            'VPN key & setup',
                            'Live stream',
                            'Video call link',
                            '400 ₽ & rewards',
                            'Profile & avatar',
                          ]
                        : [
                            'Настройка VPN и ключ',
                            'Прямой эфир',
                            'Видеовстреча',
                            'Тариф 400 ₽ и бонусы',
                            'Профиль и фото',
                          ]
                    ).map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={isReplying}
                        onClick={() => handleSendMessage(undefined, q)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0F1523] hover:bg-[#161E31] hover:border-[#D6B87C]/30 disabled:opacity-50 border border-white/[0.07] text-[12px] text-[#DFD8CA] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pinned composer bar — never clipped on mobile */}
                <form
                  onSubmit={handleSendMessage}
                  className="px-4 sm:px-6 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[#070A12] flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={draft}
                    disabled={isReplying}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      isEn ? 'Ask any question...' : 'Опишите вопрос по приложению…'
                    }
                    aria-label={isEn ? 'Support message' : 'Сообщение в поддержку'}
                    className="flex-1 min-w-0 min-h-[46px] px-4 rounded-xl bg-[#0D121E] border border-white/[0.1] text-sm text-[#F4EFE6] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D6B87C]/55 disabled:opacity-60 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={isReplying || !draft.trim()}
                    aria-label={isEn ? 'Send message' : 'Отправить сообщение'}
                    className="min-h-[46px] min-w-[46px] sm:px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-45 text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">{isEn ? 'Send' : 'Отправить'}</span>
                  </button>
                </form>
              </div>

              {/* Right: Serene desktop direct-support rail */}
              <div className="hidden lg:flex lg:col-span-4 border-l border-white/[0.07] bg-[#060910]/60 p-6 flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-[#C8B99B]">
                      {isEn ? 'Direct support' : 'Живая поддержка'}
                    </div>
                    <p className="text-xs text-[#8E877B] leading-relaxed">
                      {isEn
                        ? 'Billing, VPN key reissue, or personal partnership requests.'
                        : 'По оплате, выдаче ключа VPN или личному партнёрству.'}
                    </p>
                  </div>

                  <div className="space-y-3">
                    {contacts.map((c) => {
                      const Icon = c.icon;
                      return (
                        <div
                          key={c.id}
                          className="p-4 rounded-2xl bg-[#0C111D] border border-white/[0.07] space-y-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#141C2E] border border-[#D6B87C]/25 flex items-center justify-center text-[#E7CFA2] shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#F4EFE6]">{c.name}</div>
                              <div className="text-xs font-mono text-[#A8A095] truncate">
                                {c.value}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => copyText(c.id, c.rawCopy)}
                              className="flex-1 min-h-[38px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#DFD8CA] cursor-pointer transition-colors"
                            >
                              {copiedKey === c.id ? (
                                <Check className="w-3.5 h-3.5 text-[#E7CFA2]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedKey === c.id
                                  ? isEn
                                    ? 'Copied'
                                    : 'Скопировано'
                                  : isEn
                                    ? 'Copy'
                                    : 'Копировать'}
                              </span>
                            </button>
                            <a
                              href={c.href}
                              target={c.href.startsWith('http') ? '_blank' : undefined}
                              rel={c.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                              className="flex-1 min-h-[38px] px-3 inline-flex items-center justify-center rounded-xl bg-[#D6B87C]/15 hover:bg-[#D6B87C]/25 text-[#E7CFA2] text-xs font-semibold whitespace-nowrap transition-colors"
                            >
                              {c.actionLabel}
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-white/[0.07] text-xs text-[#8E877B] leading-relaxed">
                  {isEn
                    ? 'Your latest chat question is attached automatically when opening Telegram or Email.'
                    : 'При переходе в Telegram или Почту ваш последний вопрос из чата подставится автоматически.'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
