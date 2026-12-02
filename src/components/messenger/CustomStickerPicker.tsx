import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { PILGRIM_STICKERS } from '../../data/messengerData';
import type { StickerId, StickerItem } from '../../types/messenger';

export function PilgrimStickerArt({
  stickerId,
  compact = false,
}: {
  stickerId: StickerId;
  compact?: boolean;
}) {
  const sizeClass = compact ? 'w-14 h-14' : 'w-20 h-20';

  switch (stickerId) {
    case 'white_dove':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#12141C" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <motion.g
            animate={{ y: [0, -2.5, 0] }}
            transition={{ repeat: Infinity, duration: 3.2, ease: 'easeInOut' }}
          >
            <path
              d="M19 42C24 31 35 28 45 31C50 24 58 21 63 23C59 31 54 37 49 41C55 44 59 50 58 55C49 52 40 49 32 51C25 53 20 49 19 42Z"
              fill="#F5F2EB"
              stroke="#E5C158"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <path d="M56 26L66 20M62 22L65 26" stroke="#8FB87B" strokeWidth="1.6" strokeLinecap="round" />
          </motion.g>
        </svg>
      );

    case 'scripture_scroll':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#12141C" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <rect x="24" y="21" width="32" height="38" rx="4" fill="#1A1D28" stroke="#E5C158" strokeWidth="1.6" />
          <circle cx="24" cy="24" r="4" fill="#D4AF37" />
          <circle cx="24" cy="56" r="4" fill="#D4AF37" />
          <path d="M32 30H48M32 37H48M32 44H43" stroke="#F5F2EB" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M40 24V28M38 26H42" stroke="#E5C158" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'lamp_light':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#12141C" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <motion.circle
            cx="40"
            cy="27"
            r="11"
            fill="#E5C158"
            fillOpacity="0.16"
            animate={{ opacity: [0.35, 0.8, 0.35] }}
            transition={{ repeat: Infinity, duration: 2.6, ease: 'easeInOut' }}
          />
          <path d="M40 19C42 23 43 26 40 29C37 26 38 23 40 19Z" fill="#FFF3D6" stroke="#E5C158" strokeWidth="1.2" />
          <path
            d="M27 42H51L57 38C58 44 54 51 45 52H33C27 52 24 46 27 42Z"
            fill="#1A1D28"
            stroke="#D4AF37"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M34 56H46" stroke="#E5C158" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'peace_home':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#12141C" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <path d="M18 39L40 21L62 39" stroke="#E5C158" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M25 35V57H55V35" fill="#181C28" stroke="#D4AF37" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M40 31V45M34 37H46" stroke="#FFF3D6" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="35" y="48" width="10" height="9" rx="1.5" stroke="#D4AF37" strokeWidth="1.3" />
        </svg>
      );

    case 'praying_hands':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#12141C" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <path
            d="M39 18L31 39L24 49L32 54L39 42V18Z"
            fill="#F5F2EB"
            fillOpacity="0.92"
            stroke="#D4AF37"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M41 18L49 39L56 49L48 54L41 42V18Z"
            fill="#EAE1CE"
            stroke="#D4AF37"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M40 12V15M27 17L30 20M53 17L50 20" stroke="#E5C158" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'blessing_crown':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#12141C" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <path
            d="M21 50L25 30L34 39L40 24L46 39L55 30L59 50H21Z"
            fill="#D4AF37"
            fillOpacity="0.22"
            stroke="#E5C158"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="40" cy="22" r="2.2" fill="#FFF3D6" />
          <circle cx="25" cy="28" r="1.8" fill="#E5C158" />
          <circle cx="55" cy="28" r="1.8" fill="#E5C158" />
          <path d="M23 55H57" stroke="#D4AF37" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'bread_cup':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#12141C" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <path
            d="M36 23H54L51 35C50 39 47 41 45 41C43 41 40 39 39 35L36 23Z"
            fill="#1D2231"
            stroke="#E5C158"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M45 41V53M39 53H51" stroke="#E5C158" strokeWidth="1.7" strokeLinecap="round" />
          <path
            d="M19 49C19 43 24 39 30 39C35 39 39 43 39 49C39 52 36 54 29 54C22 54 19 52 19 49Z"
            fill="#E7CFA2"
            stroke="#D4AF37"
            strokeWidth="1.4"
          />
          <path d="M25 43L28 47M31 43L33 47" stroke="#7A5A2B" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );

    case 'parable_pilgrim_dawn':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <rect x="6" y="10" width="68" height="60" rx="12" fill="#0F1320" stroke="#E5C158" strokeWidth="1.5" />
          <motion.circle
            cx="40"
            cy="34"
            r="14"
            fill="#E5C158"
            fillOpacity="0.22"
            animate={{ scale: [1, 1.08, 1] }}
            transition={{ repeat: Infinity, duration: 3.4, ease: 'easeInOut' }}
          />
          <path d="M12 52C26 44 54 44 68 52" stroke="#D4AF37" strokeOpacity="0.7" strokeWidth="1.4" />
          <path d="M37 46C35 55 31 61 24 66M43 46C45 55 49 61 56 66" stroke="#E5C158" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="40" cy="31" r="3" fill="#FFF3D6" />
          <path d="M40 35V46M36 39L44 37M38 28L38 49" stroke="#F5F2EB" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'parable_vine_branches':
      return (
        <svg viewBox="0 0 80 80" className={sizeClass} fill="none" aria-hidden="true">
          <rect x="6" y="10" width="68" height="60" rx="12" fill="#0F1320" stroke="#E5C158" strokeWidth="1.5" />
          <path d="M40 60V24" stroke="#D4AF37" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M40 44C32 42 26 36 22 28M40 38C48 36 54 31 58 24" stroke="#E5C158" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="24" cy="40" r="3" fill="#D4AF37" />
          <circle cx="29" cy="43" r="3" fill="#E5C158" />
          <circle cx="26" cy="47" r="3" fill="#B58E3D" />
          <circle cx="54" cy="37" r="3" fill="#D4AF37" />
          <circle cx="50" cy="41" r="3" fill="#E5C158" />
          <circle cx="53" cy="45" r="3" fill="#B58E3D" />
        </svg>
      );
  }
}

interface CustomStickerPickerProps {
  onSelectSticker: (sticker: StickerItem) => void;
  onClose: () => void;
}

export function CustomStickerPicker({ onSelectSticker, onClose }: CustomStickerPickerProps) {
  return (
    <div className="bg-[#12141C] border border-[#D4AF37]/30 rounded-2xl p-3.5 space-y-3 shadow-2xl">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
        <div>
          <h3 className="font-luxury text-base font-semibold text-[#F5F2EB]">
            Стикеры и открытки-притчи «Пилигрим»
          </h3>
          <p className="text-[11px] text-[#B8B0A0]">
            Авторская векторная графика · Бесплатно для всех верующих
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть панель стикеров"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F5F2EB] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-56 overflow-y-auto pr-1">
        {PILGRIM_STICKERS.map((sticker) => (
          <button
            key={sticker.id}
            type="button"
            onClick={() => onSelectSticker(sticker)}
            className={`min-h-[84px] p-2 rounded-xl border transition-colors flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${
              sticker.isParableCard
                ? 'bg-[#171A26] border-[#D4AF37]/40 hover:border-[#E5C158]'
                : 'bg-[#0E1119] border-white/[0.07] hover:border-[#D4AF37]/45'
            }`}
          >
            <PilgrimStickerArt stickerId={sticker.id} compact />
            <span className="text-[10px] leading-tight text-[#EDE5D6] font-medium line-clamp-2">
              {sticker.title}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
