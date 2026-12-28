import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { AppLanguage, BibleVerse } from '../types/piligrim';

interface WelcomeOnboardingProps {
  lang: AppLanguage;
  verse: BibleVerse;
  onContinueToAccess: () => void;
  onAlreadyHaveAccess: () => void;
}

export function WelcomeOnboarding({
  lang,
  verse,
  onContinueToAccess,
  onAlreadyHaveAccess,
}: WelcomeOnboardingProps) {
  const isEn = lang === 'en';
  const [imageDimmed, setImageDimmed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setImageDimmed(true);
    }, 3200);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#05070B] text-[#F4EFE6] flex flex-col justify-between overflow-hidden"
      onClick={() => {
        if (!imageDimmed) setImageDimmed(true);
      }}
    >
      {/* Full-bleed biblical artwork that gently fades back to reveal the CTA */}
      {verse.image && (
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0.92, scale: 1.04 }}
          animate={{
            opacity: imageDimmed ? 0.24 : 0.92,
            scale: imageDimmed ? 1.0 : 1.04,
          }}
          transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${verse.image})` }}
        />
      )}

      {/* Atmospheric vignette for crisp readability */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 transition-opacity duration-1000 ${
          imageDimmed
            ? 'bg-gradient-to-b from-[#05070B]/88 via-[#05070B]/74 to-[#05070B]/96'
            : 'bg-gradient-to-b from-[#05070B]/55 via-[#05070B]/35 to-[#05070B]/88'
        }`}
      />

      {/* Top brand mark */}
      <header className="relative z-10 pt-[max(2rem,env(safe-area-inset-top))] px-6 text-center">
        <span className="font-luxury text-3xl sm:text-4xl font-semibold tracking-[0.34em] pl-[0.34em] pilgrim-wordmark uppercase">
          PILGRIM
        </span>
      </header>

      {/* Center encouraging verse */}
      <div className="relative z-10 px-6 max-w-lg mx-auto text-center space-y-5">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-4"
        >
          <p className="text-xs sm:text-sm font-medium tracking-[0.12em] uppercase text-[#E7CFA2]">
            {isEn ? 'Peace to your journey' : 'Мир вашему пути'}
          </p>
          <p className="font-luxury text-2xl sm:text-3xl leading-[1.45] text-[#FFF9EE] [text-shadow:0_2px_18px_rgba(0,0,0,0.9)]">
            «{verse.text}»
          </p>
          <p className="text-xs sm:text-sm font-semibold text-[#F0D7A7] tracking-wide">
            {verse.reference} · {isEn ? 'Synodal' : 'Синодальная'}
          </p>
        </motion.div>

        <AnimatePresence>
          {imageDimmed && (
            <motion.p
              key="encouragement"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.25 }}
              className="text-sm text-[#DFD8CA] leading-relaxed max-w-sm mx-auto"
            >
              {isEn
                ? 'Simple, quiet protection with no keys to copy or technical setup. Up to 3 of your personal devices.'
                : 'Спокойная защита без ручных ключей и сложных настроек. Один доступ — до 3 ваших личных устройств.'}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom CTA emerging once illustration softens */}
      <div className="relative z-10 px-6 pb-[max(2.25rem,env(safe-area-inset-bottom))] max-w-md w-full mx-auto space-y-3 min-h-[140px] flex flex-col justify-end">
        <AnimatePresence mode="wait">
          {imageDimmed ? (
            <motion.div
              key="welcome-cta"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onContinueToAccess();
                }}
                className="w-full min-h-[52px] px-5 rounded-2xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-[0_8px_32px_rgba(214,184,124,0.28)]"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Get Access' : 'Оформить доступ'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAlreadyHaveAccess();
                }}
                className="w-full min-h-[44px] px-4 rounded-xl text-xs font-medium text-[#C8B99B] hover:text-[#FFF3D6] transition-colors cursor-pointer"
              >
                {isEn ? 'I already have access' : 'У меня уже есть доступ'}
              </button>
            </motion.div>
          ) : (
            <motion.button
              key="welcome-skip"
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.7 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              onClick={() => setImageDimmed(true)}
              className="w-full min-h-[44px] text-xs font-medium text-[#CFC7B7] cursor-pointer"
            >
              {isEn ? 'Tap to continue' : 'Нажмите, чтобы продолжить'}
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
