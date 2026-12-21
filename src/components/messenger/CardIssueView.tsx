import { useState } from 'react';
import { ArrowLeft, CreditCard, Image as ImageIcon, Layers, Smartphone } from 'lucide-react';

interface CardIssueViewProps {
  holderName: string;
  userId: string;
  onCloseMessenger?: () => void;
}

export function CardIssueView({
  holderName,
  userId,
  onCloseMessenger,
}: CardIssueViewProps) {
  const [cardFormat, setCardFormat] = useState<'virtual' | 'plastic'>('virtual');
  const [imagesNotice, setImagesNotice] = useState(false);

  const handleImagesSoon = () => {
    setImagesNotice(true);
    window.setTimeout(() => setImagesNotice(false), 2600);
  };

  return (
    <div className="flex flex-col h-full bg-[#080A0F]">
      <header className="h-14 px-4 bg-[#0D1017] border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {onCloseMessenger && (
            <button
              type="button"
              onClick={onCloseMessenger}
              aria-label="Закрыть мессенджер"
              className="lg:hidden min-h-[42px] min-w-[40px] -ml-1.5 rounded-full hover:bg-white/[0.05] text-[#C8B99B] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h1 className="text-[18px] font-semibold text-[#F5F2EB] truncate">
            Карта НА ГРАНИ
          </h1>
        </div>

        <span className="text-xs text-[#C8B99B] whitespace-nowrap shrink-0">
          Выпуск карты · Скоро
        </span>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center pb-12 lg:pb-8">
          <div className="lg:col-span-6 space-y-6">
            {/* Format Toggle: Virtual vs Plastic */}
            <div className="flex items-center justify-center lg:justify-start">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0F131D] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setCardFormat('virtual')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    cardFormat === 'virtual'
                      ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                      : 'text-[#9B9488] hover:text-[#F5F2EB]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span>Виртуальная карта</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCardFormat('plastic')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    cardFormat === 'plastic'
                      ? 'bg-[#D6B87C] text-[#080A0F] font-semibold'
                      : 'text-[#9B9488] hover:text-[#F5F2EB]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span>Пластиковая карта</span>
                </button>
              </div>
            </div>

            {/* VIP Card Artwork Showcase */}
            <div className="relative mx-auto lg:mx-0 w-full max-w-[440px]">
              {/* Ambient gold rim aura */}
              <div
                aria-hidden="true"
                className="absolute -inset-3 rounded-[28px] bg-[radial-gradient(60%_50%_at_50%_50%,rgba(212,175,55,0.22)_0%,transparent_75%)] pointer-events-none blur-xl"
              />

              <div
                className={`relative aspect-[1.586/1] rounded-[22px] p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.75)] transition-all duration-300 border ${
                  cardFormat === 'virtual'
                    ? 'bg-gradient-to-br from-[#121622] via-[#090B11] to-[#05070B] border-[#E7CFA2]/45'
                    : 'bg-gradient-to-br from-[#161513] via-[#0B0B0D] to-[#040507] border-[#D6B87C]/55'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none opacity-35 bg-[linear-gradient(125deg,transparent_28%,rgba(229,193,88,0.16)_46%,rgba(255,244,214,0.28)_50%,rgba(229,193,88,0.1)_54%,transparent_72%)]"
                />
                <div
                  aria-hidden="true"
                  className="absolute right-[-18%] top-[-22%] w-64 h-64 rounded-full border border-[#D6B87C]/15 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute right-[-8%] top-[-10%] w-44 h-44 rounded-full border border-[#D6B87C]/10 pointer-events-none"
                />

                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <svg viewBox="0 0 32 32" className="w-7 h-7 shrink-0" fill="none" aria-hidden="true">
                      <polygon points="16,2 30,16 16,30 2,16" stroke="#E7CFA2" strokeWidth="1.5" />
                      <line x1="7" y1="16" x2="25" y2="16" stroke="#FFF4D6" strokeWidth="1.2" />
                      <circle cx="16" cy="16" r="2.2" fill="#E7CFA2" />
                    </svg>
                    <div>
                      <div className="text-[10px] tracking-[0.22em] text-[#D6B87C]/90 uppercase">
                        VIP
                      </div>
                      <div className="text-[11px] text-[#9E978B]">
                        {cardFormat === 'virtual' ? 'Виртуальная' : 'Пластиковая'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#E7CFA2]/80" fill="none" aria-hidden="true">
                      <path d="M6.5 16.5a7 7 0 0 0 0-9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      <path d="M10.5 19a11 11 0 0 0 0-14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      <path d="M14.5 21a15 15 0 0 0 0-18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-luxury text-2xl sm:text-3xl font-semibold tracking-[0.22em] pilgrim-wordmark uppercase">
                      НА ГРАНИ
                    </div>
                  </div>

                  {cardFormat === 'plastic' && (
                    <div
                      aria-hidden="true"
                      className="w-11 h-8 rounded-md bg-gradient-to-br from-[#FFF1C9] via-[#D6B87C] to-[#8C6D23] p-[1px] shrink-0 shadow-inner"
                    >
                      <div className="w-full h-full rounded-[5px] border border-[#3E2E0B]/40 grid grid-cols-3 grid-rows-2 gap-px p-1 opacity-75">
                        <span className="border-r border-b border-[#3E2E0B]/50" />
                        <span className="border-r border-b border-[#3E2E0B]/50" />
                        <span className="border-b border-[#3E2E0B]/50" />
                        <span className="border-r border-[#3E2E0B]/50" />
                        <span className="border-r border-[#3E2E0B]/50" />
                        <span />
                      </div>
                    </div>
                  )}
                </div>

                <div className="relative z-10 flex items-end justify-between gap-3 pt-2">
                  <div className="min-w-0 space-y-1">
                    <div className="font-mono text-xs sm:text-sm tracking-[0.22em] text-[#C9C1B2]">
                      ••••  ••••  ••••  ••••
                    </div>
                    <div className="text-xs font-medium tracking-wider uppercase text-[#E7CFA2] truncate">
                      {holderName || 'Участник'}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-[#8C8881] shrink-0">
                    {userId}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <section className="rounded-2xl bg-[#0D1017] border border-[#D6B87C]/25 px-6 py-7 space-y-4">
              <p className="font-luxury italic text-2xl sm:text-[26px] leading-[1.45] text-[#FFF4DC] text-balance">
                Ведутся технические работы над проектом. Как только выпустим карту, вы получите все
                привилегии карты и переводов.
              </p>
              <div className="w-24 h-px bg-gradient-to-r from-[#D6B87C]/70 to-transparent" />
              <div className="text-xs text-[#9B9488] leading-relaxed">
                Выпуск виртуальной и пластиковой карты «НА ГРАНИ», переводы между участниками и
                единая история операций откроются здесь без создания отдельных приложений.
              </div>
            </section>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleImagesSoon}
                className="w-full min-h-[52px] px-5 rounded-2xl bg-[#121622] hover:bg-[#181E2E] border border-[#D6B87C]/35 text-sm font-semibold text-[#E7CFA2] flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2.5">
                  <ImageIcon className="w-5 h-5 shrink-0" />
                  <span>Покупка картинок и медиа</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C8B99B]">
                  <Layers className="w-4 h-4" />
                  <span>Скоро</span>
                </span>
              </button>

              {imagesNotice && (
                <p className="text-center lg:text-left text-xs text-[#C8B99B]" role="status">
                  Раздел покупки картинок готовится к запуску.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
