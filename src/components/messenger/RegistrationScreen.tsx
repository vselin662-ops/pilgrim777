import { type ChangeEvent, useState } from 'react';
import { ArrowLeft, AtSign, Camera, Church, Phone, Shield, User } from 'lucide-react';
import { RUSSIAN_EVANGELICAL_CHURCHES } from '../../data/messengerData';
import {
  hashPhoneClientSide,
  normalizeHandle,
  normalizePhoneDigits,
} from '../../services/piligrimMessengerBridge';
import type { BelieverProfile } from '../../types/messenger';

interface RegistrationScreenProps {
  myCryptoId: string;
  onComplete: (profile: BelieverProfile) => void;
  onBackToApp?: () => void;
}

export function RegistrationScreen({
  myCryptoId,
  onComplete,
  onBackToApp,
}: RegistrationScreenProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [handleInput, setHandleInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(undefined);
  const [churchId, setChurchId] = useState(RUSSIAN_EVANGELICAL_CHURCHES[0].id);
  const [customChurchName, setCustomChurchName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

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

  const handleSubmit = async () => {
    const fn = firstName.trim();
    const ln = lastName.trim();
    if (!fn) {
      setErrorText('Введите ваше имя для отображения в общем чате и на видеовстречах.');
      return;
    }
    if (churchId === 'ch-custom' && !customChurchName.trim()) {
      setErrorText('Укажите название вашей поместной церкви.');
      return;
    }

    const normalizedHandle = handleInput.trim() ? normalizeHandle(handleInput) : '';
    if (handleInput.trim() && normalizedHandle.length < 4) {
      setErrorText('Никнейм должен содержать минимум 3 латинские буквы или цифры.');
      return;
    }

    const rawPhone = phoneInput.trim();
    if (rawPhone && !normalizePhoneDigits(rawPhone)) {
      setErrorText('Введите корректный номер телефона или оставьте поле пустым.');
      return;
    }

    setErrorText(null);
    setSubmitting(true);
    try {
      const phoneHash = rawPhone ? (await hashPhoneClientSide(rawPhone)) ?? undefined : undefined;

      onComplete({
        userId: myCryptoId,
        handle: normalizedHandle || undefined,
        phoneHash,
        firstName: fn,
        lastName: ln,
        avatarDataUrl,
        churchId,
        customChurchName: churchId === 'ch-custom' ? customChurchName.trim() : undefined,
        ministryId: 'parishioner',
        trustStatus: 'ACTIVE',
        quietModeEnabled: false,
        trustedCircleIds: [],
        rewardBalanceRub: 0,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-[#080A0F] text-[#F5F2EB] flex flex-col">
      <header className="h-14 px-4 bg-[#0D1017] border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
        {onBackToApp ? (
          <button
            type="button"
            onClick={onBackToApp}
            className="min-h-[44px] px-2 -ml-2 rounded-lg text-[#C9A84C] hover:bg-white/[0.04] inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Назад</span>
          </button>
        ) : (
          <div className="w-12" />
        )}
        <h1 className="font-luxury text-lg font-semibold tracking-[0.18em] text-[#E5C158] uppercase">
          НА ГРАНИ
        </h1>
        <div className="w-12" />
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 flex items-start sm:items-center justify-center">
        <div className="w-full max-w-md space-y-5 pb-8">
          <div className="space-y-1.5">
            <h2 className="font-luxury text-2xl font-semibold text-[#F5F2EB]">
              Регистрация
            </h2>
            <p className="text-xs text-[#8C8881] leading-relaxed">
              Личный ID для звонков:{' '}
              <span className="font-mono text-[#C9A84C]">{myCryptoId}</span>
            </p>
          </div>

          {/* Avatar */}
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full p-[1.5px] bg-gradient-to-br from-[#E5C158] to-[#7A6126] shrink-0">
              <div className="w-full h-full rounded-full bg-[#111520] overflow-hidden flex items-center justify-center">
                {avatarDataUrl ? (
                  <img
                    src={avatarDataUrl}
                    alt="Аватар"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <User className="w-7 h-7 text-[#C9A84C]" />
                )}
              </div>
            </div>
            <label className="min-h-[44px] px-4 rounded-xl border border-white/[0.14] hover:border-[#D4AF37]/50 text-xs font-medium text-[#E5C158] inline-flex items-center gap-2 cursor-pointer">
              <Camera className="w-4 h-4" />
              <span>Выбрать фото</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="sr-only"
              />
            </label>
          </div>

          {/* Name & Surname */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="reg-first-name" className="text-xs font-medium text-[#8C8881]">
                Имя *
              </label>
              <input
                id="reg-first-name"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSubmit();
                }}
                placeholder="Ваше имя"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-[15px] text-[#F5F2EB] outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-last-name" className="text-xs font-medium text-[#8C8881]">
                Фамилия (по желанию)
              </label>
              <input
                id="reg-last-name"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSubmit();
                }}
                placeholder="Фамилия"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-[15px] text-[#F5F2EB] outline-none"
              />
            </div>
          </div>

          {/* @Handle */}
          <div className="space-y-1.5">
            <label
              htmlFor="reg-handle"
              className="text-xs font-medium text-[#8C8881] flex items-center gap-1.5"
            >
              <AtSign className="w-3.5 h-3.5 text-[#C9A84C]" />
              <span>@никнейм (для быстрого поиска без номера)</span>
            </label>
            <input
              id="reg-handle"
              type="text"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
              placeholder="@vasya_msk"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm font-mono text-[#F5F2EB] outline-none"
            />
          </div>

          {/* Optional Phone Fingerprint (never sent in plaintext) */}
          <div className="space-y-1.5">
            <label
              htmlFor="reg-phone"
              className="text-xs font-medium text-[#8C8881] flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5 text-[#C9A84C]" />
              <span>Телефон для поиска знакомых (без SMS, по желанию)</span>
            </label>
            <input
              id="reg-phone"
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="+7 900 000 00 00"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm font-mono text-[#F5F2EB] outline-none"
            />
            <p className="text-[11px] text-[#7E7A72] leading-relaxed flex items-start gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#C9A84C] shrink-0 mt-0.5" />
              <span>
                Открытый номер не сохраняется и не уходит в сеть: на устройстве создаётся только
                SHA-256 отпечаток, чтобы друзья из контактов могли вас узнать.
              </span>
            </p>
          </div>

          {/* Church */}
          <div className="space-y-2">
            <label
              htmlFor="reg-church"
              className="text-xs font-medium text-[#8C8881] flex items-center gap-1.5"
            >
              <Church className="w-3.5 h-3.5 text-[#C9A84C]" />
              <span>Церковь (по желанию)</span>
            </label>
            <select
              id="reg-church"
              value={churchId}
              onChange={(e) => setChurchId(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
            >
              {RUSSIAN_EVANGELICAL_CHURCHES.map((ch) => (
                <option key={ch.id} value={ch.id} className="bg-[#0D1017]">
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
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
              />
            )}
          </div>

          {errorText && <p className="text-xs text-rose-300">{errorText}</p>}

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-60 text-[#080A0F] text-sm font-semibold cursor-pointer transition-colors"
          >
            {submitting ? 'Создаём отпечаток...' : 'Войти в НА ГРАНИ'}
          </button>
        </div>
      </div>
    </div>
  );
}
