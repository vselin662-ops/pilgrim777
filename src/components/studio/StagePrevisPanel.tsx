import { type PointerEvent, useRef, useState } from 'react';
import { Camera, RotateCcw, Sun } from 'lucide-react';
import {
  CAMERA_HEIGHT_LABELS,
  CAMERA_LENS_OPTIONS,
} from '../../data/filmStudioConfig';
import type {
  CameraHeight,
  CameraLensMm,
  FilmShot,
  ShotBlocking,
} from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import type { MulticamPreset } from '../../utils/timelineCommands';

interface StagePrevisPanelProps {
  lang: AppLanguage;
  shot: FilmShot;
  heroName?: string;
  onUpdateShot: (patch: Partial<FilmShot>) => void;
  onCloneMulticam?: (preset: MulticamPreset) => void;
}

const DEFAULT_BLOCKING: ShotBlocking = {
  heroX: 50,
  heroZ: 46,
  camAngleDeg: 0,
  lightAngleDeg: -40,
};

export function StagePrevisPanel({
  lang,
  shot,
  heroName,
  onUpdateShot,
  onCloneMulticam,
}: StagePrevisPanelProps) {
  const isEn = lang === 'en';
  const stageRef = useRef<SVGSVGElement | null>(null);
  const [dragTarget, setDragTarget] = useState<'hero' | 'light' | null>(null);

  const blocking = shot.blocking ?? DEFAULT_BLOCKING;
  const lensMm: CameraLensMm = shot.lensMm ?? 35;
  const height: CameraHeight = shot.cameraHeight ?? 'eye';
  const rollDeg = shot.cameraRollDeg ?? 0;
  const dynamicCam = shot.dynamicCamera ?? 0;

  // FOV half-angle shrinks as focal length grows (24mm wide -> 135mm tight)
  const fovHalfDeg = Math.round(52 - (Math.log2(lensMm / 24) * 16));
  const camX = 50 + Math.sin((blocking.camAngleDeg * Math.PI) / 180) * 32;
  const camY = 88 - Math.abs(blocking.camAngleDeg) * 0.25;
  const aimAngle = Math.atan2(blocking.heroZ - camY, blocking.heroX - camX);
  const fovLen = 68;
  const leftRayX = camX + Math.cos(aimAngle - (fovHalfDeg * Math.PI) / 180) * fovLen;
  const leftRayY = camY + Math.sin(aimAngle - (fovHalfDeg * Math.PI) / 180) * fovLen;
  const rightRayX = camX + Math.cos(aimAngle + (fovHalfDeg * Math.PI) / 180) * fovLen;
  const rightRayY = camY + Math.sin(aimAngle + (fovHalfDeg * Math.PI) / 180) * fovLen;

  const lightRad = (blocking.lightAngleDeg * Math.PI) / 180;
  const lightX = Math.max(8, Math.min(92, 50 + Math.sin(lightRad) * 38));
  const lightY = Math.max(8, Math.min(82, 46 - Math.cos(lightRad) * 34));

  const updatePointer = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragTarget || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const xPct = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(12, Math.min(82, ((e.clientY - rect.top) / rect.height) * 100));

    if (dragTarget === 'hero') {
      onUpdateShot({
        blocking: {
          ...blocking,
          heroX: Math.round(xPct),
          heroZ: Math.round(yPct),
        },
      });
    } else {
      const deg = Math.round((Math.atan2(xPct - 50, 46 - yPct) * 180) / Math.PI);
      onUpdateShot({
        blocking: {
          ...blocking,
          lightAngleDeg: Math.max(-180, Math.min(180, deg)),
        },
      });
    }
  };

  const horizonOffsetY =
    height === 'low' ? 18 : height === 'high' ? -14 : height === 'birds-eye' ? -24 : 0;

  return (
    <div className="rounded-2xl bg-[#090D16] border border-white/[0.09] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[#E7CFA2] flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span>{isEn ? '3D Previs & Blocking Stage' : '3D-превиз сцены и камера'}</span>
        </div>
        <button
          type="button"
          onClick={() =>
            onUpdateShot({
              blocking: DEFAULT_BLOCKING,
              cameraRollDeg: 0,
              dynamicCamera: 0,
              cameraHeight: 'eye',
              lensMm: 35,
            })
          }
          className="text-[11px] text-[#9B9488] hover:text-[#FFF3D6] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span>{isEn ? 'Reset stage' : 'Сбросить'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Interactive Top-Down Blocking Stage */}
        <div className="md:col-span-7 space-y-1.5">
          <svg
            ref={stageRef}
            viewBox="0 0 100 100"
            onPointerMove={updatePointer}
            onPointerUp={() => setDragTarget(null)}
            onPointerLeave={() => setDragTarget(null)}
            className="w-full h-52 rounded-xl bg-[#060910] border border-white/[0.08] touch-none select-none cursor-crosshair"
            aria-label={isEn ? 'Drag hero or key light on stage' : 'Перетащите героя или свет по сцене'}
          >
            {/* Stage grid */}
            {[20, 40, 60, 80].map((v) => (
              <g key={v} opacity="0.14">
                <line x1={v} y1={8} x2={v} y2={92} stroke="#DFD8CA" strokeWidth="0.3" />
                <line x1={8} y1={v} x2={92} y2={v} stroke="#DFD8CA" strokeWidth="0.3" />
              </g>
            ))}

            {/* Key light cone */}
            <line
              x1={lightX}
              y1={lightY}
              x2={blocking.heroX}
              y2={blocking.heroZ}
              stroke="#E7CFA2"
              strokeWidth="0.6"
              strokeDasharray="2 1.5"
              opacity="0.65"
            />
            <circle
              cx={lightX}
              cy={lightY}
              r="4.2"
              fill="#E7CFA2"
              fillOpacity="0.22"
              stroke="#E7CFA2"
              strokeWidth="0.9"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as Element).setPointerCapture?.(e.pointerId);
                setDragTarget('light');
              }}
              className="cursor-grab"
            />
            <text
              x={lightX}
              y={lightY - 5.8}
              textAnchor="middle"
              fill="#E7CFA2"
              fontSize="3.2"
            >
              {isEn ? 'LIGHT' : 'СВЕТ'}
            </text>

            {/* Camera FOV cone */}
            <polygon
              points={`${camX},${camY} ${leftRayX},${leftRayY} ${rightRayX},${rightRayY}`}
              fill="#D6B87C"
              fillOpacity="0.12"
              stroke="#D6B87C"
              strokeOpacity="0.45"
              strokeWidth="0.4"
            />

            {/* Hero blocking dot */}
            <circle
              cx={blocking.heroX}
              cy={blocking.heroZ}
              r="5"
              fill="#F4EFE6"
              fillOpacity="0.9"
              stroke="#D6B87C"
              strokeWidth="1.2"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as Element).setPointerCapture?.(e.pointerId);
                setDragTarget('hero');
              }}
              className="cursor-grab"
            />
            <text
              x={blocking.heroX}
              y={blocking.heroZ + 9.2}
              textAnchor="middle"
              fill="#F4EFE6"
              fontSize="3.4"
            >
              {heroName?.slice(0, 12) || (isEn ? 'Hero' : 'Герой')}
            </text>

            {/* Camera icon marker */}
            <rect
              x={camX - 3.6}
              y={camY - 2.4}
              width="7.2"
              height="4.8"
              rx="1"
              fill="#D6B87C"
            />
            <text x={camX} y={camY + 6.4} textAnchor="middle" fill="#D6B87C" fontSize="3.2">
              {lensMm}mm
            </text>
          </svg>
          <p className="text-[11px] text-[#8F897F] flex items-center gap-1.5">
            <Sun className="w-3 h-3 text-[#E7CFA2] shrink-0" />
            <span>
              {isEn
                ? 'Drag the hero marker or light directly on the floor plan.'
                : 'Перетаскивайте точку героя и свет прямо по плану площадки.'}
            </span>
          </p>
        </div>

        {/* Horizon / Dutch Angle Mini-Previs + Camera Sliders */}
        <div className="md:col-span-5 flex flex-col justify-between gap-3">
          {/* Horizon Tilt & Frame Preview */}
          <div className="relative h-24 rounded-xl bg-gradient-to-b from-[#111827] to-[#06080E] border border-white/[0.08] overflow-hidden flex items-center justify-center">
            <div
              style={{
                transform: `rotate(${rollDeg}deg) translateY(${horizonOffsetY}px)`,
              }}
              className="w-[140%] h-full relative transition-transform duration-150"
            >
              <div className="absolute left-0 right-0 top-1/2 h-px bg-[#D6B87C]/55" />
              <div
                style={{
                  left: `${25 + blocking.heroX * 0.5}%`,
                }}
                className="absolute bottom-[18%] -translate-x-1/2 flex flex-col items-center gap-1"
              >
                <div className="w-3.5 h-3.5 rounded-full bg-[#F4EFE6]/90" />
                <div className="w-5 h-7 rounded-t-md bg-[#F4EFE6]/70" />
              </div>
            </div>
            <div className="absolute bottom-1.5 left-2.5 right-2.5 flex justify-between text-[10px] font-mono text-[#C8B99B] tabular-nums pointer-events-none">
              <span>{isEn ? CAMERA_HEIGHT_LABELS[height].en : CAMERA_HEIGHT_LABELS[height].ru}</span>
              <span>Roll {rollDeg}° · Dyn {dynamicCam}%</span>
            </div>
          </div>

          {/* Optical Controls */}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={height}
              onChange={(e) => onUpdateShot({ cameraHeight: e.target.value as CameraHeight })}
              aria-label={isEn ? 'Camera height' : 'Высота камеры'}
              className="min-h-[34px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2 text-[11px] text-[#DFD8CA] outline-none"
            >
              {(Object.keys(CAMERA_HEIGHT_LABELS) as CameraHeight[]).map((k) => (
                <option key={k} value={k}>
                  {isEn ? CAMERA_HEIGHT_LABELS[k].en : CAMERA_HEIGHT_LABELS[k].ru}
                </option>
              ))}
            </select>

            <select
              value={lensMm}
              onChange={(e) => onUpdateShot({ lensMm: Number(e.target.value) as CameraLensMm })}
              aria-label={isEn ? 'Lens focal length' : 'Объектив'}
              className="min-h-[34px] rounded-lg bg-[#070A12] border border-white/[0.08] px-2 text-[11px] text-[#E7CFA2] outline-none"
            >
              {CAMERA_LENS_OPTIONS.map((opt) => (
                <option key={opt.mm} value={opt.mm}>
                  {isEn ? opt.en : opt.ru}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 text-[11px] text-[#C8B99B]">
            <label className="flex items-center justify-between gap-2">
              <span>{isEn ? 'Horizon Roll (Dutch)' : 'Наклон (Roll)'}</span>
              <input
                type="range"
                min={-25}
                max={25}
                step={1}
                value={rollDeg}
                onChange={(e) => onUpdateShot({ cameraRollDeg: Number(e.target.value) })}
                className="w-28 accent-[#D6B87C]"
              />
              <span className="font-mono tabular-nums w-8 text-right">{rollDeg}°</span>
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{isEn ? 'Dynamic Camera' : 'Живая тряска'}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={dynamicCam}
                onChange={(e) => onUpdateShot({ dynamicCamera: Number(e.target.value) })}
                className="w-28 accent-[#D6B87C]"
              />
              <span className="font-mono tabular-nums w-8 text-right">{dynamicCam}%</span>
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{isEn ? 'Camera Angle' : 'Ракурс (орбита)'}</span>
              <input
                type="range"
                min={-60}
                max={60}
                step={5}
                value={blocking.camAngleDeg}
                onChange={(e) =>
                  onUpdateShot({
                    blocking: { ...blocking, camAngleDeg: Number(e.target.value) },
                  })
                }
                className="w-28 accent-[#D6B87C]"
              />
              <span className="font-mono tabular-nums w-8 text-right">{blocking.camAngleDeg}°</span>
            </label>
          </div>
        </div>
      </div>

      {/* Multicam Switcher: keeps acting/light/lines, switches camera angle */}
      {onCloneMulticam && (
        <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#8F897F] mr-1">
            {isEn ? 'Multicam angle:' : 'Мультикамера (новый ракурс):'}
          </span>
          {(
            [
              { id: 'wide', ru: 'Общий A', en: 'Wide A' },
              { id: 'ots', ru: 'Из-за плеча B', en: 'OTS B' },
              { id: 'close', ru: 'Крупный C', en: 'Close C' },
              { id: 'low', ru: 'Снизу D', en: 'Low D' },
              { id: 'birds-eye', ru: 'Сверху E', en: 'Bird E' },
            ] as Array<{ id: MulticamPreset; ru: string; en: string }>
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onCloneMulticam(preset.id)}
              className="min-h-[30px] px-2.5 rounded-lg bg-[#141A29] hover:bg-[#1E2A45] border border-white/[0.08] text-[11px] text-[#E7CFA2] cursor-pointer whitespace-nowrap"
            >
              {isEn ? preset.en : preset.ru}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
