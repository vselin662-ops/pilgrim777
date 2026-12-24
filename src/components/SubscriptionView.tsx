import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  CreditCard,
  FileArchive,
  Globe,
  Laptop,
  Music,
  Phone,
  Plus,
  QrCode,
  Radio,
  ShieldCheck,
  Smartphone,
  Speaker,
  Trash2,
  Video,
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
  onOpenAmbassador: () => void;
}

export function SubscriptionView({
  lang,
  appProfile = 'full',
  plans,
  selectedPlanId,
  onSelectPlan,
  devices,
  onRemoveDevice,
  onOpenAmbassador,
}: SubscriptionViewProps) {
  const isEn = lang === 'en';
  const isVpnOnly = appProfile === 'vpn';
  const [billingNoticeOpen, setBillingNoticeOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSeconds, setInviteSeconds] = useState(120);
  const [inviteToken, setInviteToken] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];

  useEffect(() => {
    if (!inviteOpen) return;
    setInviteSeconds(120);
    const id = window.setInterval(() => {
      setInviteSeconds((prev) => (prev > 1 ? prev - 1 : 120));
    }, 1000);
    return () => window.clearInterval(id);
  }, [inviteOpen, inviteToken]);

  const qrMatrix = useMemo(() => {
    const size = 11;
    const cells: boolean[] = [];
    const src = inviteToken || 'PLN-READY';
    let seed = 0;
    for (let i = 0; i < src.length; i++) {
      seed = (seed * 31 + src.charCodeAt(i)) % 9973;
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const isCorner =
          (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
        if (isCorner) {
          const border =
            r === 0 ||
            c === 0 ||
            r === 2 ||
            c === 2 ||
            r === size - 1 ||
            c === size - 1 ||
            r === size - 3 ||
            c === size - 3;
          cells.push(
            border ||
              (r === 1 && c === 1) ||
              (r === 1 && c === size - 2) ||
              (r === size - 2 && c === 1)
          );
        } else {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          cells.push((seed >> 16) % 2 === 0);
        }
      }
    }
    return { size, cells };
  }, [inviteToken]);

  const includedFeatures = isVpnOnly
    ? isEn
      ? [
          { icon: Globe, label: 'Encrypted SLN-3 tunnel without speed caps' },
          { icon: ShieldCheck, label: 'Leak protection (Kill Switch) & app exceptions' },
          { icon: Smartphone, label: 'Up to 3 personal devices per key' },
          { icon: Music, label: 'Synodal Bible verse & deep study included' },
        ]
      : [
          { icon: Globe, label: 'Защищённый туннель SLN-3 без лимита скорости' },
          { icon: ShieldCheck, label: 'Защита от утечек (Kill Switch) и исключения' },
          { icon: Smartphone, label: 'До 3 личных устройств на один ключ' },
          { icon: Music, label: 'Синодальная Библия и глубокий разбор стихов' },
        ]
    : isEn
      ? [
          { icon: Globe, label: 'VPN access anywhere without limits' },
          { icon: Phone, label: 'Voice calls & messaging' },
          { icon: Video, label: 'Video calls & group conferences' },
          { icon: Radio, label: 'Live streaming' },
          { icon: FileArchive, label: 'Large files, video & music' },
        ]
      : [
          { icon: Globe, label: 'VPN-доступ — вход куда угодно без ограничений' },
          { icon: Phone, label: 'Связь, звонки и переписка' },
          { icon: Video, label: 'Видеосвязь и видеовстречи' },
          { icon: Radio, label: 'Стриминг и прямые эфиры' },
          { icon: Music, label: 'Передача больших файлов, видео и музыки' },
        ];

  const pausedFeatures = isVpnOnly
    ? []
    : isEn
      ? [
          { icon: CreditCard, label: 'Virtual card «NA GRANI»' },
          { icon: Speaker, label: 'AI speaker' },
        ]
      : [
          { icon: CreditCard, label: 'Виртуальная карта «НА ГРАНИ»' },
          { icon: Speaker, label: 'AI-колонка' },
        ];

  const handleOpenBillingNotice = () => {
    onSelectPlan(activePlan.id);
    setBillingNoticeOpen((v) => !v);
  };

  const handleOpenInvite = () => {
    const raw = crypto?.randomUUID?.().replace(/-/g, '').slice(0, 8).toUpperCase() ?? Date.now().toString(36).toUpperCase();
    setInviteToken(`PLN-${raw}`);
    setCopiedLink(false);
    setInviteOpen(true);
  };

  const handleCopyDeepLink = () => {
    const url = `pilgrim://join/${inviteToken}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const slotsFull = devices.length >= activePlan.devicesLimit;

  return (
    <div className="space-y-6 pb-32 lg:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-luxury text-2xl font-semibold tracking-tight text-[#F4EFE6]">
            {isEn ? 'Monthly Plan & Devices' : 'Ежемесячный тариф и устройства'}
          </h1>
          <p className="text-xs sm:text-sm text-[#A8A095] mt-1">
            {isVpnOnly
              ? isEn
                ? 'One key for encrypted SLN-3 tunnel, leak protection, and up to 3 personal devices.'
                : 'Один ключ на защищённый туннель SLN-3, исключения приложений и до 3 личных устройств.'
              : isEn
                ? 'One subscription for voice, video, streaming, large media, and VPN access.'
                : 'Одна подписка на связь, звонки, видеосвязь, стриминг, медиафайлы и VPN-доступ.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAmbassador}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D6B87C]/12 hover:bg-[#D6B87C]/20 border border-[#D6B87C]/35 text-xs font-semibold text-[#E7CFA2] transition-colors whitespace-nowrap shrink-0 self-start cursor-pointer"
        >
          {isEn ? 'Ambassador Program →' : 'Программа амбассадоров →'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Single 400 RUB Monthly Plan Card */}
        <section className="lg:col-span-7 bg-[#0C101B]/95 border border-[#D6B87C]/45 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-white/[0.07] pb-4">
            <div>
              <h2 className="font-luxury text-xl font-semibold text-[#F4EFE6]">
                {activePlan.label}
              </h2>
              <p className="text-xs text-[#9B9488] mt-0.5">
                {activePlan.speedPolicy} · {activePlan.perMonthNote}
              </p>
            </div>
            <div className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#E7CFA2]">
              {activePlan.priceRub} ₽{' '}
              <span className="text-xs font-sans font-normal text-[#9B9488]">
                {isEn ? '/ mo' : '/ мес'}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#C8B99B]">
              {isEn ? 'Included now' : 'Что входит в тариф'}
            </h3>
            <ul className="divide-y divide-white/[0.05]">
              {includedFeatures.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.label}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm text-[#F4EFE6]"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 text-[#E7CFA2] shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <Check className="w-4 h-4 text-[#E7CFA2] shrink-0" aria-hidden="true" />
                  </li>
                );
              })}
            </ul>
          </div>

          {pausedFeatures.length > 0 && (
            <div className="space-y-2 border-t border-white/[0.07] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#8C8881]">
                {isEn ? 'On pause' : 'На паузе'}
              </h3>
              <ul className="divide-y divide-white/[0.04]">
                {pausedFeatures.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li
                      key={item.label}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm text-[#8C8881]"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4 h-4 text-[#7E7A72] shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#9B9488] whitespace-nowrap shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Paused' : 'На паузе'}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="pt-1 space-y-2.5">
            <button
              type="button"
              onClick={handleOpenBillingNotice}
              className="w-full min-h-[48px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-sm font-semibold transition-colors cursor-pointer"
            >
              {isEn ? 'Connect plan · 400 ₽ / mo' : 'Подключить подписку · 400 ₽ / мес'}
            </button>

            {billingNoticeOpen && (
              <div
                className="rounded-xl bg-[#131826] border border-[#D6B87C]/30 p-3.5 text-xs text-[#DFD8CA] leading-relaxed"
                role="status"
              >
                {isEn
                  ? 'Automatic payment gateway & personal SLN-2 key provisioning (up to 3 owner devices) connects once gateway billing is enabled on the server.'
                  : 'Приём оплаты (400 ₽/мес) с автоматической выдачей персонального ключа доступа до 3 устройств подключается через платёжный шлюз. Пока доступ выдаётся вручную в Инженерном отсеке.'}
              </div>
            )}
          </div>
        </section>

        {/* Owner Devices Slots */}
        <section className="lg:col-span-5 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#F4EFE6]">
                {isEn ? 'Your devices' : 'Устройства владельца'}
              </h2>
              <p className="text-xs font-mono tabular-nums text-[#9B9488] mt-0.5">
                {isEn
                  ? `${devices.length} of ${activePlan.devicesLimit} personal slots`
                  : `Подключено ${devices.length} из ${activePlan.devicesLimit} личных`}
              </p>
            </div>
            <button
              type="button"
              disabled={slotsFull}
              onClick={handleOpenInvite}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-40 text-[#090B10] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {isEn ? 'Add' : 'Добавить'}
            </button>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {devices.map((dev) => (
              <div key={dev.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#181B26] border border-white/[0.06] flex items-center justify-center shrink-0 text-[#B8C0D0]">
                    {dev.platform.includes('macOS') || dev.platform.includes('Linux') || dev.platform.includes('Windows') ? (
                      <Laptop className="w-4 h-4" />
                    ) : (
                      <Smartphone className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F1F3F8] truncate">{dev.name}</div>
                    <div className="text-xs text-[#868E9E] flex items-center gap-1.5">
                      <span>{dev.platform}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {dev.isCurrent ? (isEn ? 'This device' : 'Текущее устройство') : dev.lastActive}
                      </span>
                    </div>
                  </div>
                </div>

                {!dev.isCurrent && (
                  <button
                    type="button"
                    onClick={() => onRemoveDevice(dev.id)}
                    aria-label={isEn ? `Unlink ${dev.name}` : `Отвязать ${dev.name}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#868E9E] hover:text-rose-400 hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {inviteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Link new device' : 'Привязка нового устройства'}
        >
          <div className="w-full sm:max-w-md bg-[#11131B] border border-white/[0.1] rounded-t-3xl sm:rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <QrCode className="w-5 h-5 text-[#E7CFA2]" />
                <h3 className="text-base font-semibold text-[#F1F3F8]">
                  {isEn ? 'Link another device' : 'Привязать ещё одно устройство'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                aria-label={isEn ? 'Close dialog' : 'Закрыть окно'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#868E9E] hover:text-[#F1F3F8] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#868E9E] leading-relaxed">
              {isEn ? 'One-time link token expires in ' : 'Одноразовый токен действует '}
              <span className="font-mono tabular-nums text-[#F1F3F8]">
                {inviteSeconds}
                {isEn ? 's' : 'с'}
              </span>
              {isEn ? ' (up to 3 owner devices per plan).' : ' (до 3 устройств на один аккаунт).'}
            </p>

            <div className="flex justify-center py-2">
              <div className="p-4 bg-[#F1F3F8] rounded-2xl">
                <svg
                  viewBox={`0 0 ${qrMatrix.size} ${qrMatrix.size}`}
                  className="w-40 h-40"
                  aria-label={isEn ? 'One-time QR code' : 'Одноразовый QR-код'}
                >
                  {qrMatrix.cells.map((filled, idx) =>
                    filled ? (
                      <rect
                        key={idx}
                        x={idx % qrMatrix.size}
                        y={Math.floor(idx / qrMatrix.size)}
                        width="1"
                        height="1"
                        fill="#090A0F"
                      />
                    ) : null
                  )}
                </svg>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyDeepLink}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedLink
                ? isEn
                  ? 'Link copied'
                  : 'Ссылка скопирована'
                : isEn
                  ? 'Copy device link'
                  : 'Скопировать ссылку для устройства'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
