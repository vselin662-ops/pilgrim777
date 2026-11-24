import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import doveOliveImg from '../assets/images/dove_gold_dust_olive_1795369446549.webp';

interface DoveFlightProps {
  burstId: number;
}

const PHOENIX_SPARKS = [
  { id: 1, sx: -16, sy: 12, ex: -48, ey: 48, delay: 0.06, cls: 'w-1.5 h-1.5' },
  { id: 2, sx: -6, sy: -10, ex: -28, ey: 24, delay: 0.14, cls: 'w-1 h-1' },
  { id: 3, sx: 16, sy: -42, ex: -10, ey: -4, delay: 0.24, cls: 'w-2 h-2' },
  { id: 4, sx: 34, sy: -82, ex: 10, ey: -36, delay: 0.36, cls: 'w-1 h-1' },
  { id: 5, sx: 54, sy: -124, ex: 26, ey: -74, delay: 0.48, cls: 'w-1.5 h-1.5' },
  { id: 6, sx: 72, sy: -168, ex: 42, ey: -112, delay: 0.62, cls: 'w-1 h-1' },
];

const CHAIN_SHARDS = [
  {
    id: 'l-top',
    side: 'left' as const,
    sx: -22,
    sy: -10,
    mx: -118,
    my: -52,
    ex: -194,
    ey: -16,
    rotStart: -12,
    rotEnd: -168,
    scale: 1,
    delay: 0,
    type: 'double' as const,
  },
  {
    id: 'l-bot',
    side: 'left' as const,
    sx: -18,
    sy: 12,
    mx: -108,
    my: 44,
    ex: -182,
    ey: 98,
    rotStart: 12,
    rotEnd: -135,
    scale: 0.94,
    delay: 0.02,
    type: 'double' as const,
  },
  {
    id: 'l-loose',
    side: 'left' as const,
    sx: -10,
    sy: 0,
    mx: -90,
    my: -16,
    ex: -164,
    ey: 28,
    rotStart: -20,
    rotEnd: -235,
    scale: 0.78,
    delay: 0,
    type: 'broken' as const,
  },
  {
    id: 'r-top',
    side: 'right' as const,
    sx: 22,
    sy: -10,
    mx: 118,
    my: -52,
    ex: 194,
    ey: -16,
    rotStart: 12,
    rotEnd: 168,
    scale: 1,
    delay: 0,
    type: 'double' as const,
  },
  {
    id: 'r-bot',
    side: 'right' as const,
    sx: 18,
    sy: 12,
    mx: 108,
    my: 44,
    ex: 182,
    ey: 98,
    rotStart: -12,
    rotEnd: 135,
    scale: 0.94,
    delay: 0.02,
    type: 'double' as const,
  },
  {
    id: 'r-loose',
    side: 'right' as const,
    sx: 10,
    sy: 0,
    mx: 90,
    my: -16,
    ex: 164,
    ey: 28,
    rotStart: 20,
    rotEnd: 235,
    scale: 0.78,
    delay: 0,
    type: 'broken' as const,
  },
];

const SNAP_SPARKS = [
  { id: 's1', x: -148, y: -34, delay: 0 },
  { id: 's2', x: -128, y: 38, delay: 0.03 },
  { id: 's3', x: -98, y: -6, delay: 0 },
  { id: 's4', x: 148, y: -34, delay: 0 },
  { id: 's5', x: 128, y: 38, delay: 0.03 },
  { id: 's6', x: 98, y: -6, delay: 0 },
];

function ChainFragmentSvg({
  uid,
  type,
  flip,
}: {
  uid: string;
  type: 'double' | 'broken';
  flip: boolean;
}) {
  return (
    <svg
      viewBox="0 0 110 56"
      className={`w-24 h-12 sm:w-28 sm:h-14 drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] drop-shadow-[0_0_10px_rgba(231,207,162,0.55)] ${
        flip ? '-scale-x-100' : ''
      }`}
      fill="none"
    >
      <defs>
        <linearGradient id={`steel-${uid}`} x1="8" y1="8" x2="96" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF5D6" />
          <stop offset="28%" stopColor="#C9A86A" />
          <stop offset="68%" stopColor="#464D5E" />
          <stop offset="100%" stopColor="#1B1F29" />
        </linearGradient>
        <linearGradient id={`rim-${uid}`} x1="12" y1="6" x2="88" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF8E2" />
          <stop offset="55%" stopColor="#E7CFA2" />
          <stop offset="100%" stopColor="#6D768C" />
        </linearGradient>
      </defs>

      {type === 'double' ? (
        <>
          <rect
            x="6"
            y="10"
            width="48"
            height="34"
            rx="17"
            stroke={`url(#steel-${uid})`}
            strokeWidth="9.5"
          />
          <rect
            x="6"
            y="10"
            width="48"
            height="34"
            rx="17"
            stroke={`url(#rim-${uid})`}
            strokeWidth="2"
            opacity="0.85"
          />
          <path
            d="M42 14 H69 C79 14, 86 20, 86 27 C86 34, 79 40, 69 40 H44"
            stroke={`url(#steel-${uid})`}
            strokeWidth="9.5"
            strokeLinecap="butt"
          />
          <path
            d="M44 13 H69 C78 13, 84 18, 85 24"
            stroke={`url(#rim-${uid})`}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="85" cy="24" r="3.2" fill="#FFF7DF" />
          <circle cx="44" cy="40" r="2.6" fill="#F2CF88" />
        </>
      ) : (
        <>
          <path
            d="M28 12 H60 C72 12, 80 19, 80 28 C80 37, 72 44, 60 44 H32"
            stroke={`url(#steel-${uid})`}
            strokeWidth="9"
            strokeLinecap="butt"
          />
          <path
            d="M30 11 H60 C70 11, 78 17, 79 26"
            stroke={`url(#rim-${uid})`}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="29" cy="12" r="3" fill="#FFF6DB" />
          <circle cx="32" cy="44" r="2.8" fill="#E7CFA2" />
        </>
      )}
    </svg>
  );
}

export function DoveFlight({ burstId }: DoveFlightProps) {
  const [imgReady, setImgReady] = useState(true);

  useEffect(() => {
    const pre = new Image();
    pre.src = doveOliveImg;
    pre.onerror = () => setImgReady(false);
  }, []);

  return (
    <AnimatePresence>
      {burstId > 0 && (
        <div
          key={burstId}
          className="fixed inset-0 flex items-center justify-center pointer-events-none z-30 overflow-hidden"
          aria-hidden="true"
        >
          {/* 1. Expanding golden-white phoenix light rays */}
          <motion.div
            initial={{ opacity: 0, scale: 0.35, rotate: -10 }}
            animate={{
              opacity: [0, 0.96, 0.68, 0],
              scale: [0.35, 1.25, 1.65, 1.95],
              rotate: [-10, 8, 22, 34],
            }}
            transition={{
              duration: 1.25,
              times: [0, 0.16, 0.52, 1],
              ease: [0.16, 1, 0.3, 1],
            }}
            className="absolute w-80 h-80 sm:w-96 sm:h-96 mix-blend-screen will-change-transform [mask-image:radial-gradient(circle,black_18%,rgba(0,0,0,0.65)_48%,transparent_72%)] [-webkit-mask-image:radial-gradient(circle,black_18%,rgba(0,0,0,0.65)_48%,transparent_72%)] [background:conic-gradient(from_10deg,transparent_0deg,rgba(255,250,235,0.88)_10deg,transparent_26deg,rgba(214,184,124,0.6)_44deg,transparent_64deg,rgba(255,244,214,0.85)_84deg,transparent_106deg,rgba(214,184,124,0.52)_134deg,transparent_156deg,rgba(255,250,235,0.82)_176deg,transparent_200deg,rgba(214,184,124,0.58)_226deg,transparent_248deg,rgba(255,244,214,0.85)_278deg,transparent_304deg,rgba(214,184,124,0.55)_332deg,transparent_360deg)]"
          />

          {/* 2. Core ignition flash */}
          <motion.div
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{
              opacity: [0, 1, 0.4, 0],
              scale: [0.4, 1.2, 1.55, 1.85],
            }}
            transition={{
              duration: 0.9,
              times: [0, 0.16, 0.48, 1],
              ease: 'easeOut',
            }}
            className="absolute w-64 h-64 sm:w-72 sm:h-72 rounded-full mix-blend-screen will-change-transform bg-[radial-gradient(circle,rgba(255,253,245,0.96)_0%,rgba(247,224,170,0.55)_26%,rgba(214,184,124,0.16)_52%,transparent_74%)]"
          />

          {/* 3. Sideways shattering chains */}
          {CHAIN_SHARDS.map((shard) => (
            <motion.div
              key={shard.id}
              initial={{
                opacity: 0,
                x: shard.sx,
                y: shard.sy,
                scale: shard.scale * 0.9,
                rotate: shard.rotStart,
              }}
              animate={{
                opacity: [0, 1, 0.88, 0],
                x: [shard.sx, shard.mx, shard.ex],
                y: [shard.sy, shard.my, shard.ey],
                scale: [shard.scale * 0.9, shard.scale * 1.05, shard.scale * 0.74],
                rotate: [shard.rotStart, (shard.rotStart + shard.rotEnd) * 0.5, shard.rotEnd],
              }}
              transition={{
                duration: 0.95,
                delay: shard.delay,
                times: [0, 0.16, 1],
                ease: [0.12, 0.9, 0.25, 1],
              }}
              className="absolute will-change-transform"
            >
              <ChainFragmentSvg
                uid={`${burstId}-${shard.id}`}
                type={shard.type}
                flip={shard.side === 'right'}
              />
            </motion.div>
          ))}

          {/* Lateral sparks from broken links */}
          {SNAP_SPARKS.map((sp) => (
            <motion.span
              key={sp.id}
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.5 }}
              animate={{
                opacity: [0, 1, 0],
                x: [0, sp.x * 0.65, sp.x],
                y: [0, sp.y * 0.55, sp.y],
                scale: [0.5, 1.3, 0.2],
              }}
              transition={{ duration: 0.75, delay: sp.delay, ease: 'easeOut' }}
              className="absolute w-1.5 h-1.5 rounded-full bg-[#FFF5D4] shadow-[0_0_12px_rgba(231,207,162,1)] will-change-transform"
            />
          ))}

          {/* 4. Photorealistic golden-dust dove with olive twig emerging straight out of the Hexagon */}
          {imgReady && (
            <motion.div
              initial={{ opacity: 0, x: -4, y: 34, scale: 0.56, rotate: -4 }}
              animate={{
                opacity: [0, 1, 1, 0.94, 0],
                x: [-4, 2, 10, 22, 34],
                y: [34, -10, -78, -156, -226],
                scale: [0.56, 1.14, 1.24, 1.08, 0.84],
                rotate: [-4, 0, -2, 2, 4],
              }}
              transition={{
                duration: 1.85,
                times: [0, 0.12, 0.45, 0.78, 1],
                ease: [0.18, 0.9, 0.32, 1],
              }}
              className="absolute w-72 h-72 sm:w-80 sm:h-80 mix-blend-screen will-change-transform"
            >
              <img
                src={doveOliveImg}
                alt=""
                referrerPolicy="no-referrer"
                decoding="async"
                onError={() => setImgReady(false)}
                className="w-full h-full object-contain brightness-110 contrast-110 drop-shadow-[0_0_24px_rgba(255,244,214,0.82)] [mask-image:radial-gradient(circle,black_58%,transparent_90%)] [-webkit-mask-image:radial-gradient(circle,black_58%,transparent_90%)]"
              />
            </motion.div>
          )}

          {/* 5. Trailing phoenix embers dispersing smoothly */}
          {PHOENIX_SPARKS.map((s) => (
            <motion.span
              key={s.id}
              initial={{ opacity: 0, x: s.sx, y: s.sy, scale: 0.4 }}
              animate={{
                opacity: [0, 1, 0.65, 0],
                x: [s.sx, s.ex],
                y: [s.sy, s.ey],
                scale: [0.4, 1.3, 0.2],
              }}
              transition={{
                duration: 1.05,
                delay: s.delay,
                ease: 'easeOut',
              }}
              className={`absolute rounded-full bg-[#FFF7DF] shadow-[0_0_12px_rgba(255,240,196,0.95)] will-change-transform ${s.cls}`}
            />
          ))}
        </div>
      )}
    </AnimatePresence>
  );
}
