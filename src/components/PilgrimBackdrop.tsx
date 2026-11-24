import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import pilgrimBackdropImg from '../assets/images/pilgrim_biblical_epic_1795369337369.webp';
import type { ConnectionState } from '../types/piligrim';

interface PilgrimBackdropProps {
  connState: ConnectionState;
  backdropSrc?: string;
}

const EDGE_EMBERS = [
  { id: 1, pos: 'left-[10%] bottom-[24%]', dx: 18, dy: -70, delay: 0.2, dur: 4.8 },
  { id: 2, pos: 'left-[22%] bottom-[34%]', dx: 24, dy: -88, delay: 1.0, dur: 5.6 },
  { id: 3, pos: 'left-[15%] bottom-[50%]', dx: 12, dy: -56, delay: 2.0, dur: 5.1 },
  { id: 4, pos: 'right-[12%] bottom-[28%]', dx: -20, dy: -74, delay: 0.5, dur: 5.2 },
  { id: 5, pos: 'right-[24%] bottom-[40%]', dx: -14, dy: -64, delay: 1.5, dur: 5.9 },
  { id: 6, pos: 'right-[16%] bottom-[54%]', dx: -18, dy: -50, delay: 2.5, dur: 4.9 },
];

export function PilgrimBackdrop({ connState, backdropSrc }: PilgrimBackdropProps) {
  const activeSrc = backdropSrc ?? pilgrimBackdropImg;
  const [showPilgrim, setShowPilgrim] = useState(false);
  const [imgAvailable, setImgAvailable] = useState(true);

  useEffect(() => {
    setImgAvailable(true);
    const pre = new Image();
    pre.src = activeSrc;
    pre.onerror = () => setImgAvailable(false);
  }, [activeSrc]);

  // Reveal biblical illustration as the dove lifts away & clears center (~1.15s after connect)
  useEffect(() => {
    if (connState !== 'connected') {
      setShowPilgrim(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowPilgrim(true);
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [connState]);

  return (
    <AnimatePresence>
      {showPilgrim && imgAvailable && (
        <motion.div
          key={`pilgrim-active-backdrop-${activeSrc}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
          aria-hidden="true"
        >
          {/* Full-screen custom biblical illustration matched to active Scripture */}
          <motion.div
            initial={{ scale: 1.07, x: 6, y: 10 }}
            animate={{
              scale: [1.07, 1.0, 1.05],
              x: [6, -6, 6],
              y: [10, -6, 10],
            }}
            transition={{
              duration: 24,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className="w-full h-full will-change-transform"
          >
            <img
              src={activeSrc}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              onError={() => setImgAvailable(false)}
              className="w-full h-full object-cover object-center opacity-[0.95]"
            />
          </motion.div>

          {/* Measured top & bottom gradient scrims for WCAG readability without hiding center illustration */}
          <div className="absolute inset-x-0 top-0 h-52 bg-gradient-to-b from-[#05070B]/92 via-[#05070B]/55 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#05070B] via-[#05070B]/88 to-transparent" />

          {/* Subtle rising golden light motes */}
          {EDGE_EMBERS.map((e) => (
            <motion.span
              key={e.id}
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.6 }}
              animate={{
                opacity: [0, 0.9, 0],
                x: [0, e.dx],
                y: [0, e.dy],
                scale: [0.6, 1.25, 0.4],
              }}
              transition={{
                duration: e.dur,
                delay: e.delay,
                repeat: Infinity,
                ease: 'easeOut',
              }}
              className={`absolute w-1 h-1 rounded-full bg-[#FFECC2] shadow-[0_0_8px_rgba(231,207,162,0.95)] ${e.pos}`}
            />
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
