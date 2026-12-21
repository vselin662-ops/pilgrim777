import { type ChangeEvent, useState } from 'react';
import { ArrowLeft, AtSign, Camera, Church, Lock, Phone, ShieldCheck, User, Video } from 'lucide-react';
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
      setErrorText('Введите ваше имя для отображения в чатах и на видеовстречах.');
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
    <div className="fixed inset-0 z-[70] bg-[#06080E] text-[#F4EFE6] flex flex-col overflow-hidden">
      {/* Subtle champagne ambient light */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(55%_45%_at_18%_28%,rgba(214,184,124,0.10)_0%,transparent_70%)]"
      />

      {/* Minimal Header */}
      <header className="relative z-10 h-14 px-5 sm:px-8 border-b border-white/[0.07] bg-[#070A12]/90 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        {onBackToApp ? (
          <button
            type="button"
            onClick={onBackToApp}
            className="min-h-[40px] px-2 -ml-2 rounded-lg text-[#C8B99B] hover:text-[#FFF3D6] hover:bg-white/[0.04] inline-flex items-center gap-1.5 text-sm font-medium transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Назад</span>
          </button>
        ) : (
          <div className="w-16" />
        )}

        <div className="flex items-baseline gap-2.5">
          <span className="font-luxury text-lg sm:text-xl font-semibold tracking-[0.22em] text-[#FFF3D6] uppercase">
            НА ГРАНИ
          </span>
          <span className="hidden sm:inline text-xs text-[#9B9488]">
            PILGRIM
          </span>
        </div>

        <div className="w-16" />
      </header>

      {/* Main Responsive Split Layout */}
      <div className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-8 py-6 lg:py-10 flex items-start lg:items-center justify-center">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center pb-8 lg:pb-0">
          {/* Left: Calm Editorial Brand Panel (desktop focal context) */}
          <section className="lg:col-span-5 space-y-6 lg:space-y-8">
            <div className="space-y-3">
              <div className="font-luxury text-base text-[#E7CFA2] tracking-wide">
                Дорогу осилит идущий
              </div>
              <h1 className="font-luxury text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#F4EFE6] leading-[1.12]">
                Личное пространство общения и встреч
              </h1>
              <p className="text-sm text-[#A8A095] leading-relaxed max-w-md">
                Чаты, прямые эфиры и видеозвонки без рекламы и передачи номера телефона в открытом виде.
              </p>
            </div>

            <div className="space-y-4 pt-4 border-t border-white/[0.08]">
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-[#E7CFA2] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-[#F4EFE6]">Без SMS и лишних данных</div>
                  <div className="text-xs text-[#9B9488] leading-relaxed">
                    Номер телефона не обязателен: при вводе на устройстве остаётся только SHA-256 отпечаток.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Video className="w-4 h-4 text-[#E7CFA2] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-[#F4EFE6]">Видеовстречи по ссылке</div>
                  <div className="text-xs text-[#9B9488] leading-relaxed">
                    Приглашайте близких одним кодом прямо из браузера или приложения.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#E7CFA2] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-[#F4EFE6]">Личный ID для связи</div>
                  <div className="text-xs font-mono text-[#E7CFA2] tracking-wide">
                    {myCryptoId}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Right: Clean Unified Form Card */}
          <section className="lg:col-span-7 bg-[#0B0F18]/92 border border-white/[0.09] rounded-3xl p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.5)] space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/[0.07]">
              <div className="space-y-1">
                <h2 className="font-luxury text-2xl sm:text-3xl font-semibold text-[#F4EFE6]">
                  Создать профиль
                </h2>
                <p className="text-xs text-[#9B9488]">
                  Заполните имя — остальное можно добавить позже.
                </p>
              </div>

              {/* Clean Avatar Picker — zero native file text */}
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full p-[1.5px] bg-gradient-to-br from-[#E7CFA2] to-[#8F7648] shrink-0">
                  <div className="w-full h-full rounded-full bg-[#111726] overflow-hidden flex items-center justify-center">
                    {avatarDataUrl ? (
                      <img
                        src={avatarDataUrl}
                        alt="Аватар"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <User className="w-6 h-6 text-[#E7CFA2]" />
                    )}
                  </div>
                </div>
                <label className="min-h-[40px] px-4 rounded-xl bg-[#131928] hover:bg-[#1B2336] border border-white/[0.1] hover:border-[#D6B87C]/40 text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap">
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{avatarDataUrl ? 'Сменить фото' : 'Добавить фото'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {/* Form Fields */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="reg-first-name" className="text-xs font-medium text-[#C8C1B4]">
                    Имя <span className="text-[#E7CFA2]">*</span>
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
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#070A12] border border-white/[0.09] focus:border-[#D6B87C]/60 text-sm text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-last-name" className="text-xs font-medium text-[#C8C1B4]">
                    Фамилия <span className="text-[#7E7A72] font-normal">(по желанию)</span>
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
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#070A12] border border-white/[0.09] focus:border-[#D6B87C]/60 text-sm text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-handle"
                    className="text-xs font-medium text-[#C8C1B4] inline-flex items-center gap-1.5"
                  >
                    <AtSign className="w-3.5 h-3.5 text-[#C8B99B]" />
                    <span>Никнейм для поиска</span>
                  </label>
                  <input
                    id="reg-handle"
                    type="text"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    placeholder="@vasya_msk"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#070A12] border border-white/[0.09] focus:border-[#D6B87C]/60 text-sm font-mono text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-phone"
                    className="text-xs font-medium text-[#C8C1B4] inline-flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#C8B99B]" />
                    <span>Телефон (без SMS)</span>
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+7 900 000 00 00"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#070A12] border border-white/[0.09] focus:border-[#D6B87C]/60 text-sm font-mono text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="reg-church"
                  className="text-xs font-medium text-[#C8C1B4] inline-flex items-center gap-1.5"
                >
                  <Church className="w-3.5 h-3.5 text-[#C8B99B]" />
                  <span>Церковь <span className="text-[#7E7A72] font-normal">(по желанию)</span></span>
                </label>
                <select
                  id="reg-church"
                  value={churchId}
                  onChange={(e) => setChurchId(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#070A12] border border-white/[0.09] focus:border-[#D6B87C]/60 text-sm text-[#F4EFE6] outline-none transition-colors"
                >
                  {RUSSIAN_EVANGELICAL_CHURCHES.map((ch) => (
                    <option key={ch.id} value={ch.id} className="bg-[#0B0F18] text-[#F4EFE6]">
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
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#070A12] border border-white/[0.09] focus:border-[#D6B87C]/60 text-sm text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none transition-colors"
                  />
                )}
              </div>
            </div>

            {errorText && (
              <p className="text-xs text-rose-300 leading-relaxed">{errorText}</p>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="w-full min-h-[48px] rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-60 text-[#080A0F] text-sm font-semibold cursor-pointer transition-colors"
            >
              {submitting ? 'Создаём защищённый профиль…' : 'Войти в НА ГРАНИ'}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
