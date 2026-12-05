import { useEffect } from 'react';
import { motion } from 'motion/react';

interface NaGraniSplashProps {
  onComplete: () => void;
}

export function NaGraniSplash({ onComplete }: NaGraniSplashProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 1550);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      onClick={onComplete}
      className="fixed inset-0 z-[80] bg-[#06080D] text-[#F5F2EB] flex flex-col items-center justify-center p-6 cursor-pointer select-none overflow-hidden"
      role="presentation"
    >
      {/* Subtle warm radial aura */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(50%_42%_at_50%_48%,rgba(212,175,55,0.16)_0%,rgba(212,175,55,0.04)_48%,transparent_100%)] pointer-events-none"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.86, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center text-center space-y-6"
      >
        {/* Geometric Threshold Crest — «НА ГРАНИ» */}
        <div className="relative w-28 h-28 flex items-center justify-center">
          <motion.svg
            viewBox="0 0 120 120"
            className="w-28 h-28 drop-shadow-[0_0_24px_rgba(229,193,88,0.35)]"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="ng-gold" x1="16" y1="12" x2="104" y2="108" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFF4D6" />
                <stop offset="50%" stopColor="#E5C158" />
                <stop offset="100%" stopColor="#9D7A2A" />
              </linearGradient>
            </defs>

            {/* Outer diamond threshold frame */}
            <motion.polygon
              points="60,8 112,60 60,112 8,60"
              stroke="url(#ng-gold)"
              strokeWidth="1.75"
              initial={{ pathLength: 0, opacity: 0.4 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            />

            {/* Inner crisp edge monolith */}
            <motion.polygon
              points="60,24 96,60 60,96 24,60"
              stroke="#E5C158"
              strokeOpacity="0.45"
              strokeWidth="1"
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.15 }}
            />

            {/* Sharp horizon blade */}
            <motion.line
              x1="22"
              y1="60"
              x2="98"
              y2="60"
              stroke="url(#ng-gold)"
              strokeWidth="1.6"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.65, delay: 0.25 }}
            />

            {/* Center zenith node */}
            <motion.circle
              cx="60"
              cy="60"
              r="5.5"
              fill="#FFF4D6"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.45, delay: 0.4 }}
            />
          </motion.svg>
        </div>

        <div className="space-y-2.5">
          <motion.h1
            initial={{ opacity: 0, letterSpacing: '0.42em' }}
            animate={{ opacity: 1, letterSpacing: '0.28em' }}
            transition={{ duration: 0.75, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="font-luxury text-4xl sm:text-5xl font-semibold pl-[0.28em] pilgrim-wordmark uppercase"
          >
            НА ГРАНИ
          </motion.h1>

          <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 1 }}
            transition={{ duration: 0.55, delay: 0.35 }}
            className="w-36 h-px mx-auto bg-gradient-to-r from-transparent via-[#D4AF37]/75 to-transparent"
          />

          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.45 }}
            className="text-xs tracking-[0.22em] uppercase text-[#9E978B]"
          >
            Общение · Видеовстречи · Карта
          </motion.p>
        </div>
      </motion.div>
    </motion.div>
  );
}
