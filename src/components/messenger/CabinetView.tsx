import { useState } from 'react';
import {
  BellOff,
  Check,
  ChevronRight,
  Church,
  Copy,
  Edit3,
  HeartHandshake,
  Moon,
  QrCode,
  Shield,
  User,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { MINISTRY_BY_ID, RUSSIAN_EVANGELICAL_CHURCHES } from '../../data/messengerData';
import type { BelieverProfile, MessengerMember, TempleCampaign } from '../../types/messenger';
import { TrustInviteBanner } from './TrustInviteBanner';

interface CabinetViewProps {
  profile: BelieverProfile;
  members: MessengerMember[];
  campaigns: Record<string, TempleCampaign>;
  pendingInvitees: MessengerMember[];
  inviteModalOpen: boolean;
  onCloseInviteModal: () => void;
  onOpenInviteModal: () => void;
  onOpenProfileSetup: () => void;
  onToggleQuietMode: () => void;
  onOpenTrustedCircle: () => void;
  onOpenMemberTemple: (memberId: string) => void;
  onStartDirectActivation: (member: MessengerMember) => void;
  onBlockForever: (memberId: string) => void;
  onReturnToVpn: () => void;
}

export function CabinetView({
  profile,
  members,
  campaigns,
  pendingInvitees,
  inviteModalOpen,
  onCloseInviteModal,
  onOpenInviteModal,
  onOpenProfileSetup,
  onToggleQuietMode,
  onOpenTrustedCircle,
  onOpenMemberTemple,
  onStartDirectActivation,
  onBlockForever,
  onReturnToVpn,
}: CabinetViewProps) {
  const [copiedId, setCopiedId] = useState(false);

  const ministry = MINISTRY_BY_ID[profile.ministryId] ?? MINISTRY_BY_ID.parishioner;
  const church =
    profile.churchId === 'ch-custom' && profile.customChurchName
      ? { name: profile.customChurchName, city: 'Россия' }
      : RUSSIAN_EVANGELICAL_CHURCHES.find((c) => c.id === profile.churchId) ??
        RUSSIAN_EVANGELICAL_CHURCHES[0];

  const copyCryptoId = () => {
    navigator.clipboard?.writeText(profile.userId).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const campaignEntries = Object.entries(campaigns);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-24 space-y-6">
      {/* Main Believer Card */}
      <section className="bg-[#12141C] border border-[#D4AF37]/30 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-20 h-20 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] via-[#D4AF37] to-[#7B6123] shrink-0 mx-auto sm:mx-0">
            <div className="w-full h-full rounded-full bg-[#07090F] overflow-hidden flex items-center justify-center">
              {profile.avatarDataUrl ? (
                <img
                  src={profile.avatarDataUrl}
                  alt={`${profile.firstName} ${profile.lastName}`}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className="w-9 h-9 text-[#D4AF37]" />
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5">
            <h2 className="font-luxury text-2xl sm:text-3xl font-semibold text-[#F5F2EB]">
              {profile.firstName} {profile.lastName}
            </h2>
            <p className="text-sm font-medium text-[#E5C158]">{ministry.title}</p>
            <p className="text-xs sm:text-sm text-[#CFC7B7] inline-flex items-center justify-center sm:justify-start gap-1.5">
              <Church className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>
                {church.name} · {church.city}
              </span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={copyCryptoId}
            className="min-h-[48px] px-4 rounded-2xl bg-[#07090F] border border-[#D4AF37]/25 hover:border-[#D4AF37]/55 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-[11px] text-[#9B9488]">Ваш личный крипто-ID</div>
              <div className="font-mono text-sm font-semibold text-[#E5C158] truncate">
                {profile.userId}
              </div>
            </div>
            {copiedId ? (
              <Check className="w-4 h-4 text-[#E5C158] shrink-0" />
            ) : (
              <Copy className="w-4 h-4 text-[#9B9488] shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenProfileSetup}
            className="min-h-[48px] px-4 rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Edit3 className="w-4 h-4 shrink-0" />
            <span>Редактировать профиль и служение</span>
          </button>
        </div>
      </section>

      {/* Invitations & Two-Step Trust */}
      <section className="space-y-3">
        <h3 className="font-luxury text-xl font-semibold text-[#F5F2EB]">
          Приглашения и поручительство
        </h3>

        <TrustInviteBanner
          myUserId={profile.userId}
          myTrustStatus={profile.trustStatus}
          pendingInvitees={pendingInvitees}
          inviteOpen={inviteModalOpen}
          onCloseInviteModal={onCloseInviteModal}
          onStartDirectActivation={onStartDirectActivation}
          onBlockForever={onBlockForever}
        />

        <button
          type="button"
          onClick={onOpenInviteModal}
          className="w-full min-h-[60px] px-4 py-3 rounded-2xl bg-[#12141C] hover:bg-[#171A26] border border-[#D4AF37]/25 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#E5C158] shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-medium text-[#F5F2EB]">
                Пригласить нового человека по QR-коду
              </div>
              <div className="text-xs text-[#9B9488]">
                Без телефона и SMS · Новичок активируется вашим первым личным сообщением
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#9B9488] shrink-0" />
        </button>
      </section>

      {/* Quiet Hours & Circle of Trust */}
      <section className="space-y-3">
        <h3 className="font-luxury text-xl font-semibold text-[#F5F2EB]">
          Духовный режим и Круг доверия
        </h3>

        <div className="bg-[#12141C] border border-[#D4AF37]/25 rounded-2xl divide-y divide-white/[0.06]">
          <div className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#07090F] border border-[#D4AF37]/25 flex items-center justify-center text-[#E5C158] shrink-0">
                {profile.quietModeEnabled ? (
                  <Moon className="w-5 h-5" />
                ) : (
                  <BellOff className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-medium text-[#F5F2EB]">
                  Тихие часы (молитва и отдых)
                </div>
                <div className="text-xs text-[#9B9488]">
                  Отключает шум общих групп, оставляя связь только для Круга доверия
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={profile.quietModeEnabled}
              aria-label="Переключить Тихие часы"
              onClick={onToggleQuietMode}
              className={`w-13 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                profile.quietModeEnabled ? 'bg-[#D4AF37]' : 'bg-[#222634]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-[#07090F] transition-transform ${
                  profile.quietModeEnabled ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenTrustedCircle}
            className="w-full min-h-[60px] p-4 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#07090F] border border-[#D4AF37]/25 flex items-center justify-center text-[#E5C158] shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-medium text-[#F5F2EB]">
                  Настроить Круг доверия ({profile.trustedCircleIds.length} из 5)
                </div>
                <div className="text-xs text-[#9B9488]">
                  Близкие братья и сёстры, чьи звонки проходят всегда
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#9B9488] shrink-0" />
          </button>
        </div>
      </section>

      {/* Wallet & Temple Construction Campaigns */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-luxury text-xl font-semibold text-[#F5F2EB]">
            Кошелёк и Сборы на строительство храмов
          </h3>
          <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#E5C158] tabular-nums">
            <Wallet className="w-4 h-4 text-[#D4AF37]" />
            {profile.walletBalanceSlnc} SLNC
          </span>
        </div>

        <div className="space-y-2.5">
          {campaignEntries.map(([ownerId, camp]) => {
            const owner = members.find((m) => m.userId === ownerId);
            const pct = Math.min(100, Math.round((camp.collectedRub / camp.goalRub) * 100));
            return (
              <button
                key={camp.id}
                type="button"
                onClick={() => onOpenMemberTemple(ownerId)}
                className="w-full p-4 rounded-2xl bg-[#12141C] hover:bg-[#171A26] border border-[#D4AF37]/25 text-left space-y-2.5 cursor-pointer transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold text-[#F5F2EB]">
                      {camp.title}
                    </div>
                    <div className="text-xs text-[#A8A095] mt-0.5">
                      {camp.churchName} · {camp.city}
                      {owner ? ` · Ответственный: ${owner.firstName} ${owner.lastName}` : ''}
                    </div>
                  </div>
                  <span className="px-3 py-1.5 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C158] inline-flex items-center gap-1.5 shrink-0">
                    <HeartHandshake className="w-3.5 h-3.5" />
                    Сбор на храм
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <span className="text-[#E5C158] font-medium">
                      Собрано {camp.collectedRub.toLocaleString('ru-RU')} ₽ ({pct}%)
                    </span>
                    <span className="text-[#9B9488]">
                      Цель {camp.goalRub.toLocaleString('ru-RU')} ₽
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#07090F] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#D4AF37] to-[#E5C158]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Return to main app home */}
      <button
        type="button"
        onClick={onReturnToVpn}
        className="w-full min-h-[52px] rounded-2xl bg-[#12141C] hover:bg-[#191D2A] border border-white/[0.1] text-sm font-medium text-[#F5F2EB] inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <Shield className="w-4 h-4 text-[#D4AF37]" />
        <span>Вернуться на главный экран «Пилигрим»</span>
      </button>
    </div>
  );
}
