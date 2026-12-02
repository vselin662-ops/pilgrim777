import { type ChangeEvent, useState } from 'react';
import { Camera, Check, Church, HeartHandshake, ShieldCheck, User, X } from 'lucide-react';
import { MINISTRIES_LIST, RUSSIAN_EVANGELICAL_CHURCHES } from '../../data/messengerData';
import type { BelieverProfile, MinistryId } from '../../types/messenger';

interface ProfileSetupModalProps {
  open: boolean;
  profile: BelieverProfile;
  onSave: (updated: BelieverProfile) => void;
  onClose: () => void;
  onOpenTempleFund?: () => void;
}

export function ProfileSetupModal({
  open,
  profile,
  onSave,
  onClose,
  onOpenTempleFund,
}: ProfileSetupModalProps) {
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(profile.avatarDataUrl);
  const [churchId, setChurchId] = useState(profile.churchId);
  const [customChurchName, setCustomChurchName] = useState(profile.customChurchName ?? '');
  const [ministryId, setMinistryId] = useState<MinistryId>(profile.ministryId);
  const [errorText, setErrorText] = useState<string | null>(null);

  if (!open) return null;

  const handleAvatarUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = () => {
    const fn = firstName.trim();
    const ln = lastName.trim();
    if (!fn || !ln) {
      setErrorText('Укажите имя и фамилию для идентификации в общине.');
      return;
    }
    if (churchId === 'ch-custom' && !customChurchName.trim()) {
      setErrorText('Укажите название вашей поместной церкви.');
      return;
    }
    setErrorText(null);
    onSave({
      ...profile,
      firstName: fn,
      lastName: ln,
      avatarDataUrl,
      churchId,
      customChurchName: churchId === 'ch-custom' ? customChurchName.trim() : undefined,
      ministryId,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Профиль верующего и служение"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl bg-[#0A0B0E] border border-[#D4AF37]/30 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="space-y-1">
            <h2 className="font-luxury text-2xl font-semibold text-[#F5F2EB]">
              Профиль верующего
            </h2>
            <p className="text-xs text-[#A8A095]">
              Крипто-ID: <span className="font-mono text-[#E5C158]">{profile.userId}</span> · Без телефона и SMS
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки профиля"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Avatar with golden frame */}
        <div className="flex flex-col sm:flex-row items-center gap-4 bg-[#12141C] border border-[#D4AF37]/20 rounded-2xl p-4">
          <div className="relative shrink-0">
            <div className="w-20 h-20 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] via-[#D4AF37] to-[#7B6123]">
              <div className="w-full h-full rounded-full bg-[#0A0B0E] overflow-hidden flex items-center justify-center">
                {avatarDataUrl ? (
                  <img
                    src={avatarDataUrl}
                    alt={`${firstName} ${lastName}`}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <User className="w-8 h-8 text-[#D4AF37]" />
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 text-center sm:text-left space-y-2">
            <div className="text-sm font-medium text-[#F5F2EB]">
              Фото профиля в золотом обрамлении
            </div>
            <p className="text-xs text-[#9B9488]">
              Передаётся по E2EE-каналу внутри общины. Можно сменить в любой момент.
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <label className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C158] inline-flex items-center gap-2 cursor-pointer transition-colors">
                <Camera className="w-4 h-4 shrink-0" />
                <span>Загрузить фото</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="sr-only"
                />
              </label>
              {onOpenTempleFund && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTempleFund();
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#181B26] hover:bg-[#202433] border border-[#D4AF37]/25 text-xs font-medium text-[#F5F2EB] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <HeartHandshake className="w-4 h-4 text-[#D4AF37]" />
                  <span>Сбор на храм</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Name & Surname */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="pilgrim-first-name" className="text-xs font-medium text-[#CFC7B7]">
              Имя
            </label>
            <input
              id="pilgrim-first-name"
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Например, Матфей"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#12141C] border border-[#D4AF37]/20 focus:border-[#D4AF37] text-sm text-[#F5F2EB] outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pilgrim-last-name" className="text-xs font-medium text-[#CFC7B7]">
              Фамилия
            </label>
            <input
              id="pilgrim-last-name"
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Например, Андреев"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#12141C] border border-[#D4AF37]/20 focus:border-[#D4AF37] text-sm text-[#F5F2EB] outline-none"
            />
          </div>
        </div>

        {/* Local Evangelical Church selector */}
        <div className="space-y-2">
          <label
            htmlFor="pilgrim-church-select"
            className="text-xs font-medium text-[#CFC7B7] flex items-center gap-1.5"
          >
            <Church className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Поместная евангельская церковь России</span>
          </label>
          <select
            id="pilgrim-church-select"
            value={churchId}
            onChange={(e) => setChurchId(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#12141C] border border-[#D4AF37]/20 focus:border-[#D4AF37] text-sm text-[#F5F2EB] outline-none"
          >
            {RUSSIAN_EVANGELICAL_CHURCHES.map((ch) => (
              <option key={ch.id} value={ch.id} className="bg-[#0A0B0E] text-[#F5F2EB]">
                {ch.name} — {ch.city} ({ch.union})
              </option>
            ))}
          </select>

          {churchId === 'ch-custom' && (
            <input
              type="text"
              value={customChurchName}
              onChange={(e) => setCustomChurchName(e.target.value)}
              placeholder="Введите название и город вашей церкви"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#12141C] border border-[#D4AF37]/25 focus:border-[#D4AF37] text-sm text-[#F5F2EB] outline-none"
            />
          )}
        </div>

        {/* Mandatory selection from the exact 16 ministries + basic status */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#CFC7B7] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Служение в церкви (обязательный выбор)</span>
            </span>
            <span className="text-[11px] text-[#9B9488] tabular-nums">16 служений + прихожанин</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
            {MINISTRIES_LIST.map((m) => {
              const selected = ministryId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMinistryId(m.id)}
                  className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                    selected
                      ? 'bg-[#D4AF37]/16 border-[#D4AF37] text-[#F5F2EB]'
                      : 'bg-[#12141C] border-[#D4AF37]/20 hover:border-[#D4AF37]/45 text-[#CFC7B7]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-snug">
                      {m.order <= 16 ? `${m.order}. ${m.title}` : m.title}
                    </div>
                    <div className="text-[11px] text-[#9B9488] mt-0.5 line-clamp-1">
                      {m.description}
                    </div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-[#E5C158] shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>
        </div>

        {errorText && (
          <p className="text-xs text-rose-300 bg-rose-950/35 border border-rose-500/30 rounded-xl px-3.5 py-2.5">
            {errorText}
          </p>
        )}

        <div className="flex gap-2.5 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl bg-[#12141C] border border-white/[0.08] text-xs font-medium text-[#CFC7B7] cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-1 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0B0E] text-xs font-semibold cursor-pointer transition-colors"
          >
            Сохранить профиль и служение
          </button>
        </div>
      </div>
    </div>
  );
}
