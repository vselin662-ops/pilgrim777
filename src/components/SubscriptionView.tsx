import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  HeartHandshake,
  Laptop,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { AppProfile } from '../config/appProfile';
import type { AppLanguage, LinkedDevice, PlanTier } from '../types/piligrim';

interface SubscriptionViewProps {
  lang: AppLanguage;
  appProfile?: AppProfile;
  plans: PlanTier[];
  selectedPlanId: string;
  onSelectPlan: (id: string) => void;
  devices: LinkedDevice[];
  onRemoveDevice: (id: string) => void;
  onOpenSupport?: () => void;
  needsKeyNotice?: boolean;
}

const ACCESS_CODE_STORAGE_KEY = 'pilgrim_access_code_v1';

function getOrCreateAccessCode(): string {
  const fallback = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return `PG-${out}`;
  };
  if (typeof window === 'undefined') return 'PG-0000';
  try {
    const existing = window.localStorage.getItem(ACCESS_CODE_STORAGE_KEY);
    if (existing && /^PG-[A-Z0-9]{4,8}$/.test(existing)) {
      return existing;
    }
    const created = fallback();
    window.localStorage.setItem(ACCESS_CODE_STORAGE_KEY, created);
    return created;
  } catch {
    return fallback();
  }
}

export function SubscriptionView({
  lang,
  appProfile = 'full',
  plans,
  selectedPlanId,
  onSelectPlan,
  devices,
  onRemoveDevice,
  onOpenSupport,
  needsKeyNotice = false,
}: SubscriptionViewProps) {
  const isEn = lang === 'en';
  const isVpnOnly = appProfile === 'vpn';
  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];

  const accessCode = useMemo(() => getOrCreateAccessCode(), []);
  const [donationOpen, setDonationOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [checkStatusText, setCheckStatusText] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const includedFeatures = isVpnOnly
    ? isEn
      ? [
          { icon: Globe, label: 'Encrypted SLN-3 tunnel with no speed limits' },
          { icon: ShieldCheck, label: 'Automatic activation with zero keys to copy' },
          { icon: Smartphone, label: 'Up to 3 personal devices per subscription' },
        ]
      : [
          { icon: Globe, label: 'Защищённый туннель SLN-3 без лимита скорости' },
          { icon: ShieldCheck, label: 'Автоматический вход без ручной вставки ключей' },
          { icon: Smartphone, label: 'До 3 личных устройств на одну подписку' },
        ]
    : isEn
      ? [
          { icon: Globe, label: 'VPN access with no speed limits' },
          { icon: ShieldCheck, label: 'Automatic activation across your devices' },
          { icon: Smartphone, label: 'Up to 3 personal devices per subscription' },
        ]
      : [
          { icon: Globe, label: 'Защищённый доступ без лимита скорости' },
          { icon: ShieldCheck, label: 'Автоматическая активация без ручных ключей' },
          { icon: Smartphone, label: 'До 3 личных устройств на одну подписку' },
        ];

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(accessCode).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCheckPayment = () => {
    if (checking) return;
    setChecking(true);
    setCheckStatusText(null);
    window.setTimeout(() => {
      setChecking(false);
      setCheckStatusText(
        isEn
          ? 'Automatic payment confirmation is not connected on the server yet. Once the payment webhook is enabled, access opens automatically within seconds after payment.'
          : 'Автоматическое подтверждение оплаты ещё не подключено на сервере. После подключения платёжного шлюза доступ будет открываться сам через несколько секунд после оплаты — без пересылки ключей.'
      );
    }, 450);
  };

  const slotsArray = Array.from({ length: activePlan.devicesLimit }, (_, idx) => devices[idx] ?? null);

  return (
    <div className="space-y-6 pb-32 lg:pb-8 max-w-4xl mx-auto">
      <div className="border-b border-white/[0.08] pb-4 space-y-1.5">
        <h1 className="font-luxury text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4EFE6]">
          {isEn ? 'Access & Monthly Support' : 'Оформление доступа'}
        </h1>
        <p className="text-xs sm:text-sm text-[#A8A095] leading-relaxed">
          {isEn
            ? '30 days of private access with automatic renewal reminder and up to 3 personal devices.'
            : 'Месяц спокойной защиты: без ручных ключей и сложных настроек. До 3 своих устройств.'}
        </p>
      </div>

      {needsKeyNotice && (
        <div
          role="status"
          className="rounded-2xl bg-[#D6B87C]/12 border border-[#D6B87C]/35 px-4 py-3.5 text-xs sm:text-sm text-[#F4EFE6] leading-relaxed"
        >
          {isEn
            ? 'Activate access below to connect. No technical keys need to be copied manually.'
            : 'Чтобы включить защиту, оформите доступ ниже. Копировать и вставлять ключи вручную больше не нужно.'}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main clear subscription / donation card */}
        <section className="lg:col-span-7 bg-[#0C101B]/95 border border-[#D6B87C]/40 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
            <div className="space-y-1">
              <h2 className="font-luxury text-xl sm:text-2xl font-semibold text-[#F4EFE6]">
                {isEn ? 'Monthly Access' : 'Месячный доступ'}
              </h2>
              <p className="text-xs text-[#9B9488]">
                {isEn ? '30 days · 1 owner · up to 3 devices' : '30 дней · 1 владелец · до 3 устройств'}
              </p>
            </div>
            <div className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#E7CFA2]">
              {activePlan.priceRub} ₽{' '}
              <span className="text-xs font-sans font-normal text-[#9B9488]">
                {isEn ? '/ mo' : '/ мес'}
              </span>
            </div>
          </div>

          <ul className="space-y-3">
            {includedFeatures.map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.label}
                  className="flex items-start gap-3 text-sm text-[#F4EFE6] leading-snug"
                >
                  <Icon className="w-4 h-4 text-[#E7CFA2] shrink-0 mt-0.5" />
                  <span>{item.label}</span>
                </li>
              );
            })}
          </ul>

          <div className="pt-1 space-y-2.5">
            <button
              type="button"
              onClick={() => {
                onSelectPlan(activePlan.id);
                setCheckStatusText(null);
                setDonationOpen(true);
              }}
              className="w-full min-h-[50px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <HeartHandshake className="w-4 h-4 shrink-0" />
              <span>
                {isEn
                  ? `Proceed to support · ${activePlan.priceRub} ₽`
                  : `Оформить доступ · ${activePlan.priceRub} ₽ / мес`}
              </span>
            </button>

            <p className="text-[11px] text-[#8E877B] text-center leading-relaxed">
              {isEn
                ? 'After 30 days, access simply pauses until the next monthly contribution.'
                : 'Через 30 дней доступ ставится на паузу до следующего ежемесячного продления.'}
            </p>
          </div>
        </section>

        {/* Strict 3-device visual slots */}
        <section className="lg:col-span-5 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#F4EFE6]">
                {isEn ? 'Your devices' : 'Ваши устройства'}
              </h2>
              <p className="text-xs text-[#9B9488] mt-0.5">
                {isEn
                  ? 'Maximum 3 devices per subscription'
                  : 'Максимум 3 устройства на одну подписку'}
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-[#E7CFA2] shrink-0">
              {devices.length} / {activePlan.devicesLimit}
            </span>
          </div>

          <div className="space-y-2">
            {slotsArray.map((dev, index) =>
              dev ? (
                <div
                  key={dev.id}
                  className="px-3.5 py-3 rounded-xl bg-[#121725] border border-[#D6B87C]/25 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#1A2134] flex items-center justify-center shrink-0 text-[#E7CFA2]">
                      {dev.platform.includes('macOS') ||
                      dev.platform.includes('Linux') ||
                      dev.platform.includes('Windows') ? (
                        <Laptop className="w-4 h-4" />
                      ) : (
                        <Smartphone className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F1F3F8] truncate">{dev.name}</div>
                      <div className="text-[11px] text-[#9B9488]">
                        {dev.isCurrent ? (isEn ? 'This device' : 'Это устройство') : dev.lastActive}
                      </div>
                    </div>
                  </div>
                  {!dev.isCurrent && (
                    <button
                      type="button"
                      onClick={() => onRemoveDevice(dev.id)}
                      aria-label={isEn ? `Unlink ${dev.name}` : `Отвязать ${dev.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#868E9E] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ) : (
                <div
                  key={`empty-${index}`}
                  className="px-3.5 py-3 rounded-xl border border-dashed border-white/[0.1] flex items-center justify-between text-xs text-[#7E7A72]"
                >
                  <span>
                    {isEn ? `Slot ${index + 1} · available` : `Слот ${index + 1} · свободен`}
                  </span>
                  <span className="text-[11px]">
                    {isEn ? 'Auto-bind' : 'Автопривязка'}
                  </span>
                </div>
              )
            )}
          </div>

          <p className="text-[11px] text-[#8E877B] leading-relaxed">
            {isEn
              ? 'If you try to sign in on a 4th device, you can unlink one of the old slots here.'
              : 'Подключить 4-е устройство сразу не получится — сначала нужно отвязать одно из прежних.'}
          </p>
        </section>
      </div>

      {/* Donation / payment modal with personal short code & honest server check */}
      {donationOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Support & activate access' : 'Поддержка проекта и активация'}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDonationOpen(false);
          }}
        >
          <div className="w-full sm:max-w-md bg-[#0A0D16] border border-[#D6B87C]/35 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="font-luxury text-xl font-semibold text-[#FFF8EB]">
                  {isEn ? 'Support & Activation' : 'Поддержка проекта · 400 ₽'}
                </h3>
                <p className="text-xs text-[#9B9488]">
                  {isEn
                    ? 'Monthly contribution · 30 days · up to 3 devices'
                    : 'Ежемесячный вклад · 30 дней · до 3 устройств'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDonationOpen(false)}
                aria-label={isEn ? 'Close' : 'Закрыть'}
                className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F4EFE6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#111624] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#A8A095]">
                  {isEn ? 'Your access code' : 'Ваш код подписки'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D6B87C]/15 hover:bg-[#D6B87C]/25 text-xs font-medium text-[#E7CFA2] cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? (isEn ? 'Copied' : 'Скопировано') : isEn ? 'Copy' : 'Копия'}</span>
                </button>
              </div>
              <div className="font-mono text-2xl font-semibold tracking-[0.14em] text-[#FFF3D6]">
                {accessCode}
              </div>
              <p className="text-xs text-[#C8C1B4] leading-relaxed">
                {isEn
                  ? 'Include this short code in your payment comment so the server links the 30-day subscription directly to your device with zero VPN keys.'
                  : 'Этот короткий код привязывает оплату именно к вашему устройству — сервер сам откроет доступ на 30 дней без отправки ключей.'}
              </p>
            </div>

            {checkStatusText && (
              <div
                role="status"
                className="rounded-xl bg-[#131826] border border-[#D6B87C]/25 px-3.5 py-3 text-xs text-[#DFD8CA] leading-relaxed"
              >
                {checkStatusText}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={checking}
                onClick={handleCheckPayment}
                className="w-full min-h-[48px] rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-60 text-[#090B10] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                <span>
                  {checking
                    ? isEn
                      ? 'Checking...'
                      : 'Проверяем...'
                    : isEn
                      ? 'I paid — check status'
                      : 'Я оплатил — проверить статус'}
                </span>
              </button>

              {onOpenSupport && (
                <button
                  type="button"
                  onClick={() => {
                    setDonationOpen(false);
                    onOpenSupport();
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#E7CFA2] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{isEn ? 'Contact support' : 'Написать в поддержку'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
