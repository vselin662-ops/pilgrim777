import { useState } from 'react';
import {
  BellOff,
  Check,
  ChevronRight,
  Church,
  Copy,
  Edit3,
  HeartHandshake,
  LogOut,
  Moon,
  Plus,
  QrCode,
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
  onCreateTempleCampaign: (input: {
    title: string;
    city: string;
    goalRub: number;
    purpose: string;
  }) => void;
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
  onCreateTempleCampaign,
  onStartDirectActivation,
  onBlockForever,
  onReturnToVpn,
}: CabinetViewProps) {
  const [subTab, setSubTab] = useState<'settings' | 'invites' | 'temples'>('settings');
  const [copiedId, setCopiedId] = useState(false);

  // Real campaign creation form (no fake pre-filled totals)
  const [newCampOpen, setNewCampOpen] = useState(false);
  const [campTitle, setCampTitle] = useState('');
  const [campGoalRub, setCampGoalRub] = useState('1000000');
  const [campPurpose, setCampPurpose] = useState('');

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

  const handleSubmitCampaign = () => {
    const cleanTitle = campTitle.trim();
    const goal = Math.max(10000, Number(campGoalRub.replace(/\D/g, '')) || 0);
    if (!cleanTitle || goal <= 0) return;
    onCreateTempleCampaign({
      title: cleanTitle,
      city: church.city,
      goalRub: goal,
      purpose: campPurpose.trim() || 'Строительство и благоустройство дома молитвы.',
    });
    setCampTitle('');
    setCampPurpose('');
    setNewCampOpen(false);
  };

  const campaignEntries = Object.entries(campaigns);

  return (
    <div className="flex flex-col h-full bg-[#080A0F]">
      {/* Compact Executive Profile Identity Header */}
      <div className="px-4 sm:px-6 py-5 bg-[#0C0F18] border-b border-white/[0.07]">
        <div className="max-w-3xl mx-auto flex items-center gap-4">
          <div className="w-16 h-16 rounded-full p-[1.5px] bg-gradient-to-br from-[#E5C158] to-[#7A6126] shrink-0">
            <div className="w-full h-full rounded-full bg-[#080A0F] overflow-hidden flex items-center justify-center">
              {profile.avatarDataUrl ? (
                <img
                  src={profile.avatarDataUrl}
                  alt={`${profile.firstName} ${profile.lastName}`}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className="w-7 h-7 text-[#C9A84C]" />
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <h2 className="text-lg sm:text-xl font-semibold text-[#F5F2EB] truncate">
              {profile.firstName} {profile.lastName}
            </h2>
            <p className="text-[13px] font-medium text-[#C9A84C] truncate">{ministry.title}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8C8881]">
              <span className="inline-flex items-center gap-1 truncate">
                <Church className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {church.name} · {church.city}
                </span>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenProfileSetup}
            aria-label="Редактировать профиль"
            className="min-h-[42px] min-w-[42px] rounded-full hover:bg-white/[0.05] text-[#C9A84C] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Edit3 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Clean 3-tab Sub-Navigation inside Cabinet */}
      <div className="grid grid-cols-3 border-b border-white/[0.07] bg-[#0B0E15] shrink-0">
        {[
          { id: 'settings' as const, label: 'Профиль и покой' },
          {
            id: 'invites' as const,
            label:
              pendingInvitees.length > 0
                ? `Доверие (${pendingInvitees.length})`
                : 'Приглашения',
          },
          { id: 'temples' as const, label: 'Сборы (₽)' },
        ].map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[46px] px-2 text-[13px] sm:text-[14px] font-medium whitespace-nowrap relative cursor-pointer transition-colors ${
                active ? 'text-[#E5C158]' : 'text-[#8C8881] hover:text-[#DFD8CA]'
              }`}
            >
              <span>{tab.label}</span>
              {active && (
                <span className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#D4AF37] rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* Separated Cabinet Panels */}
      <div className="flex-1 overflow-y-auto">
        {subTab === 'settings' && (
          <div className="max-w-3xl mx-auto pb-8 divide-y divide-white/[0.06]">
            {/* Crypto ID Row */}
            <button
              type="button"
              onClick={copyCryptoId}
              className="w-full min-h-[60px] px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[15px] font-medium text-[#F5F2EB]">
                  Личный крипто-ID
                </div>
                <div className="font-mono text-xs text-[#C9A84C] truncate">
                  {profile.userId}
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs text-[#8C8881] shrink-0">
                <span>{copiedId ? 'Скопировано' : 'Копировать'}</span>
                {copiedId ? (
                  <Check className="w-4 h-4 text-[#E5C158]" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </div>
            </button>

            {/* Edit Profile & Ministry Row */}
            <button
              type="button"
              onClick={onOpenProfileSetup}
              className="w-full min-h-[60px] px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Edit3 className="w-5 h-5 text-[#C9A84C] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[#F5F2EB]">
                    Имя, церковь и служение
                  </div>
                  <div className="text-xs text-[#8C8881] truncate">
                    {ministry.title}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#6B6760] shrink-0" />
            </button>

            {/* Quiet Hours Toggle Row */}
            <div className="min-h-[64px] px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {profile.quietModeEnabled ? (
                  <Moon className="w-5 h-5 text-[#E5C158] shrink-0" />
                ) : (
                  <BellOff className="w-5 h-5 text-[#8C8881] shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[#F5F2EB]">
                    Тихие часы
                  </div>
                  <div className="text-xs text-[#8C8881]">
                    Только звонки и сообщения из Круга доверия
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.quietModeEnabled}
                aria-label="Переключить Тихие часы"
                onClick={onToggleQuietMode}
                className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                  profile.quietModeEnabled ? 'bg-[#D4AF37]' : 'bg-[#222736]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-[#080A0F] transition-transform ${
                    profile.quietModeEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Circle of Trust Row */}
            <button
              type="button"
              onClick={onOpenTrustedCircle}
              className="w-full min-h-[60px] px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <UserCheck className="w-5 h-5 text-[#C9A84C] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[#F5F2EB]">
                    Круг доверия ({profile.trustedCircleIds.length} из 5)
                  </div>
                  <div className="text-xs text-[#8C8881]">
                    Близкие братья и сёстры на время тихих часов
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#6B6760] shrink-0" />
            </button>

            {/* Clean Return to Main App Home */}
            <button
              type="button"
              onClick={onReturnToVpn}
              className="w-full min-h-[60px] px-4 sm:px-6 py-3.5 flex items-center gap-3.5 text-left hover:bg-white/[0.02] cursor-pointer"
            >
              <LogOut className="w-5 h-5 text-[#8C8881] shrink-0" />
              <div className="text-[15px] font-medium text-[#DFD8CA]">
                Выйти на главный экран «Пилигрим»
              </div>
            </button>
          </div>
        )}

        {subTab === 'invites' && (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 pb-8 space-y-4">
            <button
              type="button"
              onClick={onOpenInviteModal}
              className="w-full min-h-[60px] px-4 py-3.5 rounded-xl bg-[#0E121B] hover:bg-[#141926] border border-white/[0.08] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <QrCode className="w-5 h-5 text-[#C9A84C] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[#F5F2EB]">
                    Пригласить по QR-коду
                  </div>
                  <div className="text-xs text-[#8C8881]">
                    Активация новичка вашим первым личным сообщением
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#6B6760] shrink-0" />
            </button>

            <TrustInviteBanner
              myUserId={profile.userId}
              myTrustStatus={profile.trustStatus}
              pendingInvitees={pendingInvitees}
              inviteOpen={inviteModalOpen}
              onCloseInviteModal={onCloseInviteModal}
              onStartDirectActivation={onStartDirectActivation}
              onBlockForever={onBlockForever}
            />
          </div>
        )}

        {subTab === 'temples' && (
          <div className="max-w-3xl mx-auto pb-10">
            {/* Rubles Reward & Support Balance (zero SLNC) */}
            <div className="px-4 sm:px-6 py-4 border-b border-white/[0.06] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Wallet className="w-5 h-5 text-[#C9A84C]" />
                <div>
                  <div className="text-[15px] font-medium text-[#F5F2EB]">
                    Вознаграждения служения
                  </div>
                  <div className="text-xs text-[#8C8881]">
                    Начисления за одобренные релизы и поддержку (₽)
                  </div>
                </div>
              </div>
              <span className="font-mono text-sm font-semibold text-[#E5C158] tabular-nums">
                {profile.rewardBalanceRub.toLocaleString('ru-RU')} ₽
              </span>
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-3">
              <span className="text-xs font-medium uppercase tracking-[0.08em] text-[#8C8881]">
                Сборы на строительство храмов (₽)
              </span>
              <button
                type="button"
                onClick={() => setNewCampOpen((v) => !v)}
                className="min-h-[34px] px-3 rounded-lg border border-[#D4AF37]/45 text-xs font-medium text-[#E5C158] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{newCampOpen ? 'Отмена' : 'Открыть сбор'}</span>
              </button>
            </div>

            {newCampOpen && (
              <div className="px-4 sm:px-6 py-4 bg-[#0C1018] border-b border-white/[0.07] space-y-2.5">
                <input
                  type="text"
                  value={campTitle}
                  onChange={(e) => setCampTitle(e.target.value)}
                  placeholder="Название проекта (например, Ремонт зала молитвы)"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <input
                  type="number"
                  value={campGoalRub}
                  onChange={(e) => setCampGoalRub(e.target.value)}
                  placeholder="Целевая сумма в рублях (₽)"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <input
                  type="text"
                  value={campPurpose}
                  onChange={(e) => setCampPurpose(e.target.value)}
                  placeholder="Назначение пожертвований"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <button
                  type="button"
                  onClick={handleSubmitCampaign}
                  className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#080A0F] text-xs font-semibold cursor-pointer"
                >
                  Опубликовать сбор в рублях
                </button>
              </div>
            )}

            {campaignEntries.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <HeartHandshake className="w-8 h-8 text-[#5D5952] mx-auto" />
                <div className="text-sm font-medium text-[#DFD8CA]">
                  Активных сборов на храм пока нет
                </div>
                <p className="text-xs text-[#8C8881] max-w-sm mx-auto leading-relaxed">
                  Все сборы на строительство домов молитвы ведутся исключительно в рублях (₽) и открываются самими общинами.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
                {campaignEntries.map(([ownerId, camp]) => {
                  const owner = members.find((m) => m.userId === ownerId);
                  const pct = Math.min(100, Math.round((camp.collectedRub / camp.goalRub) * 100));
                  return (
                    <button
                      key={camp.id}
                      type="button"
                      onClick={() => onOpenMemberTemple(ownerId)}
                      className="w-full px-4 sm:px-6 py-4 text-left hover:bg-white/[0.02] space-y-2.5 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold text-[#F5F2EB]">
                            {camp.title}
                          </div>
                          <div className="text-xs text-[#8C8881] mt-0.5">
                            {camp.churchName} · {camp.city} ·{' '}
                            {owner ? `${owner.firstName} ${owner.lastName}` : camp.ownerName}
                          </div>
                        </div>
                        <HeartHandshake className="w-4 h-4 text-[#C9A84C] shrink-0 mt-1" />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs tabular-nums">
                          <span className="text-[#C9A84C] font-medium">
                            {camp.collectedRub.toLocaleString('ru-RU')} ₽ ({pct}%)
                          </span>
                          <span className="text-[#8C8881]">
                            из {camp.goalRub.toLocaleString('ru-RU')} ₽
                          </span>
                        </div>
                        <div className="h-[3px] rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full bg-[#D4AF37]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {subTab !== 'invites' && inviteModalOpen && (
        <TrustInviteBanner
          myUserId={profile.userId}
          myTrustStatus={profile.trustStatus}
          pendingInvitees={[]}
          inviteOpen={inviteModalOpen}
          onCloseInviteModal={onCloseInviteModal}
          onStartDirectActivation={onStartDirectActivation}
          onBlockForever={onBlockForever}
        />
      )}
    </div>
  );
}
