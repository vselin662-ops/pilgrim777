import { type ChangeEvent, useState } from 'react';
import { AtSign, Camera, Check, Church, Copy, User, X } from 'lucide-react';
import { RUSSIAN_EVANGELICAL_CHURCHES } from '../../data/messengerData';
import { normalizeHandle } from '../../services/piligrimMessengerBridge';
import type { BelieverProfile } from '../../types/messenger';

interface ProfileSetupModalProps {
  open: boolean;
  profile: BelieverProfile;
  onSave: (updated: BelieverProfile) => void;
  onClose: () => void;
}

export function ProfileSetupModal({
  open,
  profile,
  onSave,
  onClose,
}: ProfileSetupModalProps) {
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [handleInput, setHandleInput] = useState(profile.handle ?? '');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(profile.avatarDataUrl);
  const [churchId, setChurchId] = useState(profile.churchId);
  const [customChurchName, setCustomChurchName] = useState(profile.customChurchName ?? '');
  const [copied, setCopied] = useState(false);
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

  const handleCopyId = () => {
    navigator.clipboard?.writeText(profile.userId).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleSubmit = () => {
    const fn = firstName.trim();
    const ln = lastName.trim();
    if (!fn) {
      setErrorText('Введите имя.');
      return;
    }
    const normalizedHandle = handleInput.trim() ? normalizeHandle(handleInput) : '';
    if (handleInput.trim() && normalizedHandle.length < 4) {
      setErrorText('Никнейм должен содержать минимум 3 латинские буквы или цифры.');
      return;
    }
    if (churchId === 'ch-custom' && !customChurchName.trim()) {
      setErrorText('Укажите название церкви.');
      return;
    }
    setErrorText(null);
    onSave({
      ...profile,
      firstName: fn,
      lastName: ln,
      handle: normalizedHandle || undefined,
      avatarDataUrl,
      churchId,
      customChurchName: churchId === 'ch-custom' ? customChurchName.trim() : undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Профиль участника"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#0D1017] border border-white/[0.1] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#F5F2EB]">Ваш профиль</h2>
            <button
              type="button"
              onClick={handleCopyId}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#C9A84C] hover:text-[#E5C158] cursor-pointer"
            >
              <span>ID: {profile.userId}</span>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть профиль"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full p-[1.5px] bg-gradient-to-br from-[#E5C158] to-[#7A6126] shrink-0">
            <div className="w-full h-full rounded-full bg-[#080A0F] overflow-hidden flex items-center justify-center">
              {avatarDataUrl ? (
                <img
                  src={avatarDataUrl}
                  alt={`${firstName} ${lastName}`}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className="w-7 h-7 text-[#C9A84C]" />
              )}
            </div>
          </div>

          <label className="min-h-[44px] px-4 rounded-xl border border-white/[0.14] hover:border-[#D4AF37]/50 text-xs font-medium text-[#E5C158] inline-flex items-center gap-2 cursor-pointer">
            <Camera className="w-4 h-4 shrink-0" />
            <span>Сменить фото</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="sr-only"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="pilgrim-first-name" className="text-xs font-medium text-[#8C8881]">
              Имя *
            </label>
            <input
              id="pilgrim-first-name"
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Имя"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pilgrim-last-name" className="text-xs font-medium text-[#8C8881]">
              Фамилия
            </label>
            <input
              id="pilgrim-last-name"
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Фамилия"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="pilgrim-handle-edit"
            className="text-xs font-medium text-[#8C8881] flex items-center gap-1.5"
          >
            <AtSign className="w-3.5 h-3.5 text-[#C9A84C]" />
            <span>@никнейм</span>
          </label>
          <input
            id="pilgrim-handle-edit"
            type="text"
            value={handleInput}
            onChange={(e) => setHandleInput(e.target.value)}
            placeholder="@vasya_msk"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm font-mono text-[#F5F2EB] outline-none"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="pilgrim-church-select"
            className="text-xs font-medium text-[#8C8881] flex items-center gap-1.5"
          >
            <Church className="w-3.5 h-3.5 text-[#C9A84C]" />
            <span>Церковь</span>
          </label>
          <select
            id="pilgrim-church-select"
            value={churchId}
            onChange={(e) => setChurchId(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
          >
            {RUSSIAN_EVANGELICAL_CHURCHES.map((ch) => (
              <option key={ch.id} value={ch.id} className="bg-[#0D1017] text-[#F5F2EB]">
                {ch.name} — {ch.city}
              </option>
            ))}
          </select>

          {churchId === 'ch-custom' && (
            <input
              type="text"
              value={customChurchName}
              onChange={(e) => setCustomChurchName(e.target.value)}
              placeholder="Название и город вашей церкви"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
            />
          )}
        </div>

        {errorText && <p className="text-xs text-rose-300">{errorText}</p>}

        <div className="flex gap-2.5 pt-2 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-white/[0.1] text-xs font-medium text-[#DFD8CA] cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-1 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold cursor-pointer transition-colors"
          >
            Сохранить
          </button>
        </div>
      </div>
    </div>
  );
}
