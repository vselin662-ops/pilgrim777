import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  CreditCard,
  FileArchive,
  Fingerprint,
  Globe,
  Laptop,
  Music,
  Phone,
  Plus,
  QrCode,
  Radio,
  Smartphone,
  Speaker,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { AppLanguage, LinkedDevice, PlanTier } from '../types/piligrim';

interface SubscriptionViewProps {
  lang: AppLanguage;
  plans: PlanTier[];
  selectedPlanId: string;
  onSelectPlan: (id: string) => void;
  devices: LinkedDevice[];
  onAddDevice: (name: string, platform: string) => void;
  onRemoveDevice: (id: string) => void;
  biometricRequired: boolean;
  onOpenAmbassador: () => void;
}

export function SubscriptionView({
  lang,
  plans,
  selectedPlanId,
  onSelectPlan,
  devices,
  onAddDevice,
  onRemoveDevice,
  biometricRequired,
  onOpenAmbassador,
}: SubscriptionViewProps) {
  const isEn = lang === 'en';
  const [planActivated, setPlanActivated] = useState(false);
  const [activationNote, setActivationNote] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSeconds, setInviteSeconds] = useState(120);
  const [inviteToken, setInviteToken] = useState('PLN-84K9-M2V');
  const [copiedLink, setCopiedLink] = useState(false);
  const [pendingDevicePrompt, setPendingDevicePrompt] = useState<{
    name: string;
    platform: string;
  } | null>(null);
  const [limitConflict, setLimitConflict] = useState(false);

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
    let seed = 0;
    for (let i = 0; i < inviteToken.length; i++) {
      seed = (seed * 31 + inviteToken.charCodeAt(i)) % 9973;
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

  const includedFeatures = isEn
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

  const pausedFeatures = isEn
    ? [
        { icon: CreditCard, label: 'Virtual card «NA GRANI»' },
        { icon: Speaker, label: 'AI speaker' },
      ]
    : [
        { icon: CreditCard, label: 'Виртуальная карта «НА ГРАНИ»' },
        { icon: Speaker, label: 'AI-колонка' },
      ];

  const handleActivatePlan = () => {
    onSelectPlan(activePlan.id);
    setPlanActivated(true);
    setActivationNote(true);
    window.setTimeout(() => setActivationNote(false), 3200);
  };

  const handleOpenInvite = () => {
    setInviteToken(
      `PLN-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`
    );
    setCopiedLink(false);
    setLimitConflict(false);
    setInviteOpen(true);
  };

  const handleCopyDeepLink = () => {
    const url = `pilgrim://join/${inviteToken}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleSimulateScan = () => {
    const sampleDevices = [
      { name: 'Galaxy S25', platform: 'Android 16' },
      { name: 'iPad Pro M4', platform: 'iPadOS' },
      { name: 'ThinkPad X1', platform: 'Linux' },
    ];
    const candidate = sampleDevices[devices.length % sampleDevices.length];
    if (devices.length >= activePlan.devicesLimit) {
      setLimitConflict(true);
      return;
    }
    setInviteOpen(false);
    if (biometricRequired) {
      setPendingDevicePrompt(candidate);
    } else {
      onAddDevice(candidate.name, candidate.platform);
    }
  };

  const confirmBiometricAdd = () => {
    if (!pendingDevicePrompt) return;
    onAddDevice(pendingDevicePrompt.name, pendingDevicePrompt.platform);
    setPendingDevicePrompt(null);
  };

  return (
    <div className="space-y-6 pb-32 lg:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-luxury text-2xl font-semibold tracking-tight text-[#F4EFE6]">
            {isEn ? 'Monthly Plan & Devices' : 'Ежемесячный тариф и устройства'}
          </h1>
          <p className="text-xs sm:text-sm text-[#A8A095] mt-1">
            {isEn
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

          {/* Active Included Features */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#C9A84C]">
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

          {/* Paused / Upcoming Features */}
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

          <div className="pt-1 space-y-2">
            <button
              type="button"
              onClick={handleActivatePlan}
              className="w-full min-h-[48px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-sm font-semibold transition-colors cursor-pointer"
            >
              {planActivated
                ? isEn
                  ? 'Plan active · 400 ₽ / mo'
                  : 'Тариф подключён · 400 ₽ / мес'
                : isEn
                  ? 'Subscribe · 400 ₽ / mo'
                  : 'Оплатить подписку · 400 ₽ / мес'}
            </button>

            {activationNote && (
              <p className="text-center text-xs text-[#E7CFA2]" role="status">
                {isEn
                  ? 'Monthly plan 400 ₽/mo selected for your personal devices.'
                  : 'Ежемесячный тариф 400 ₽/мес оформлен на ваши устройства.'}
              </p>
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
              onClick={handleOpenInvite}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                    {dev.platform.includes('macOS') || dev.platform.includes('Linux') ? (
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
                  {isEn ? 'Link device' : 'Подключить устройство'}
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
              {isEn ? 'One-time token expires in ' : 'Одноразовый токен действует '}
              <span className="font-mono tabular-nums text-[#F1F3F8]">
                {inviteSeconds}
                {isEn ? 's' : 'с'}
              </span>
              {isEn ? ' and burns after 1 activation.' : ' и сгорает после 1 активации. Конфиг в буфер не попадает.'}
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

            {limitConflict && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {isEn
                  ? `No free slots (${devices.length}/${activePlan.devicesLimit}). Unlink an old device.`
                  : `Свободных слотов нет (${devices.length}/${activePlan.devicesLimit}). Отвяжите старое устройство.`}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleCopyDeepLink}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1A1E2B] hover:bg-[#222738] text-[#F1F3F8] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedLink ? <Check className="w-4 h-4 text-[#E7CFA2]" /> : <Copy className="w-4 h-4" />}
                {copiedLink
                  ? isEn
                    ? 'Link copied'
                    : 'Ссылка скопирована'
                  : isEn
                    ? 'Share link'
                    : 'Отправить ссылку'}
              </button>
              <button
                type="button"
                onClick={handleSimulateScan}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                {isEn ? 'Test: 2nd phone scan' : 'Тест: скан со 2-го телефона'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDevicePrompt && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Biometric approval' : 'Подтверждение отпечатком пальца'}
        >
          <div className="w-full sm:max-w-sm bg-[#0C111E] border border-white/[0.12] rounded-t-3xl sm:rounded-3xl p-6 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#D6B87C]/12 border border-[#D6B87C]/35 flex items-center justify-center text-[#E7CFA2]">
              <Fingerprint className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-[#F2F5FA]">
                {isEn ? 'Allow access?' : 'Разрешить вход?'}
              </h3>
              <p className="text-xs text-[#8D99B2]">
                {isEn ? 'Device ' : 'Устройство '}
                <span className="text-[#F2F5FA] font-medium">{pendingDevicePrompt.name}</span> (
                {pendingDevicePrompt.platform}){' '}
                {isEn ? 'requests a subscription slot.' : 'запрашивает слот подписки.'}
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDevicePrompt(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#1A1E2B] text-[#C8CEDB] text-xs font-medium cursor-pointer"
              >
                {isEn ? 'Decline' : 'Отклонить'}
              </button>
              <button
                type="button"
                onClick={confirmBiometricAdd}
                className="flex-1 min-h-[44px] rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold cursor-pointer"
              >
                {isEn ? 'Approve with fingerprint' : 'Подтвердить отпечатком'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
