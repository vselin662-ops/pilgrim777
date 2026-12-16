import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

interface NaGraniSplashProps {
  onComplete: () => void;
}

type DoodleKind =
  | 'envelope'
  | 'mic'
  | 'heart'
  | 'phone'
  | 'coin'
  | 'ruble'
  | 'dollar'
  | 'euro'
  | 'card'
  | 'bubble'
  | 'diamond'
  | 'key'
  | 'sparkle'
  | 'note'
  | 'lock'
  | 'shield'
  | 'compass'
  | 'miniPlane';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface PlaneFacet {
  a: number;
  b: number;
  c: number;
  baseHex: string;
  shadeBias: number;
  explodeDir: Vec3;
  spinAxis: Vec3;
  delay: number;
}

interface ProjectedFacet {
  p0: { x: number; y: number; z: number };
  p1: { x: number; y: number; z: number };
  p2: { x: number; y: number; z: number };
  avgZ: number;
  color: string;
  alpha: number;
  edgeAlpha: number;
}

interface MorphIconParticle {
  kind: DoodleKind;
  spawnU: number;
  spawnSpan: number;
  spawnZ: number;
  dirAngle: number;
  distanceFactor: number;
  depthLayer: 0 | 1 | 2;
  spin: number;
  initRot: number;
  size: number;
  baseAlpha: number;
  delay: number;
  life: number;
  tone: string;
}

interface MicroSpark {
  spawnU: number;
  spawnSpan: number;
  angle: number;
  distanceFactor: number;
  radius: number;
  delay: number;
  life: number;
  tone: string;
}

interface TrailSample {
  x: number;
  y: number;
  scale: number;
}

const DOODLE_KINDS: DoodleKind[] = [
  'envelope',
  'mic',
  'heart',
  'phone',
  'coin',
  'ruble',
  'dollar',
  'euro',
  'card',
  'bubble',
  'diamond',
  'key',
  'sparkle',
  'note',
  'lock',
  'shield',
  'compass',
  'miniPlane',
];

const GOLD_TONES = ['#FFFDF8', '#F6E5C1', '#EAD6AF', '#D6B87C', '#BC995B'];

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function mixGold(hex: string, lightFactor: number, flashBoost: number): string {
  const clean = hex.replace('#', '');
  const r0 = parseInt(clean.slice(0, 2), 16);
  const g0 = parseInt(clean.slice(2, 4), 16);
  const b0 = parseInt(clean.slice(4, 6), 16);

  const l = Math.max(0.38, Math.min(1.42, lightFactor));
  const r = Math.min(255, Math.round(r0 * l + (255 - r0 * l) * flashBoost));
  const g = Math.min(255, Math.round(g0 * l + (253 - g0 * l) * flashBoost));
  const b = Math.min(255, Math.round(b0 * l + (248 - b0 * l) * flashBoost));
  return `rgb(${r}, ${g}, ${b})`;
}

function rotateVec3(v: Vec3, yaw: number, pitch: number, roll: number): Vec3 {
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const y1 = v.y * cr - v.z * sr;
  const z1 = v.y * sr + v.z * cr;
  const x1 = v.x;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const x2 = x1 * cp + z1 * sp;
  const z2 = -x1 * sp + z1 * cp;
  const y2 = y1;

  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x3 = x2 * cy - y2 * sy;
  const y3 = x2 * sy + y2 * cy;
  const z3 = z2;

  return { x: x3, y: y3, z: z3 };
}

function buildSmoothCamberedOrigami(wingFlex: number, tailBreath: number): {
  verts: Vec3[];
  facets: PlaneFacet[];
  leftTipIdx: number;
  rightTipIdx: number;
  tailIdx: number;
} {
  const f1 = wingFlex * 3.8;
  const f2 = wingFlex * 8.6;
  const f3 = wingFlex * 13.4;
  const keelDrop = -13.5 - tailBreath * 2.4;

  const verts: Vec3[] = [
    { x: 35, y: 0, z: 1.6 },
    { x: 14, y: 0, z: 1.0 },
    { x: -4, y: 0, z: 0.4 },
    { x: -19, y: 0, z: 0 },
    { x: 8, y: -8.5, z: 2.8 + f1 },
    { x: -15, y: -9.5, z: 2.2 + f1 * 0.8 },
    { x: -4, y: -19.5, z: 5.5 + f2 },
    { x: -19, y: -20, z: 4.4 + f2 * 0.9 },
    { x: -24, y: -31, z: 8.8 + f3 },
    { x: 8, y: 8.5, z: 2.8 + f1 },
    { x: -15, y: 9.5, z: 2.2 + f1 * 0.8 },
    { x: -4, y: 19.5, z: 5.5 + f2 },
    { x: -19, y: 20, z: 4.4 + f2 * 0.9 },
    { x: -24, y: 31, z: 8.8 + f3 },
    { x: 10, y: 0, z: keelDrop * 0.36 },
    { x: -5, y: 0, z: keelDrop * 0.86 },
    { x: -16, y: 0, z: keelDrop },
  ];

  const facets: PlaneFacet[] = [
    { a: 0, b: 4, c: 1, baseHex: '#FFF5DF', shadeBias: 1.08, explodeDir: { x: 0.35, y: -0.38, z: 0.35 }, spinAxis: { x: 1.1, y: -0.7, z: 0.8 }, delay: 0.01 },
    { a: 1, b: 4, c: 2, baseHex: '#F3DFB9', shadeBias: 0.98, explodeDir: { x: 0.1, y: -0.48, z: 0.28 }, spinAxis: { x: -0.9, y: 0.6, z: -1.1 }, delay: 0.05 },
    { a: 2, b: 4, c: 5, baseHex: '#E0C48E', shadeBias: 0.92, explodeDir: { x: -0.25, y: -0.52, z: 0.25 }, spinAxis: { x: 0.7, y: 1.0, z: 0.9 }, delay: 0.08 },
    { a: 2, b: 5, c: 3, baseHex: '#C9A86A', shadeBias: 0.86, explodeDir: { x: -0.5, y: -0.45, z: 0.22 }, spinAxis: { x: -1.2, y: -0.5, z: 1.0 }, delay: 0.11 },
    { a: 0, b: 6, c: 4, baseHex: '#FFF1D6', shadeBias: 1.06, explodeDir: { x: 0.28, y: -0.75, z: 0.45 }, spinAxis: { x: 1.0, y: -1.2, z: 0.7 }, delay: 0.0 },
    { a: 4, b: 6, c: 5, baseHex: '#EAD6AF', shadeBias: 0.99, explodeDir: { x: -0.1, y: -0.82, z: 0.42 }, spinAxis: { x: -0.8, y: 1.3, z: -0.9 }, delay: 0.04 },
    { a: 5, b: 6, c: 7, baseHex: '#DFC18B', shadeBias: 0.95, explodeDir: { x: -0.35, y: -0.95, z: 0.5 }, spinAxis: { x: 1.2, y: 0.8, z: -1.2 }, delay: 0.06 },
    { a: 6, b: 8, c: 7, baseHex: '#F0DCB6', shadeBias: 1.03, explodeDir: { x: -0.45, y: -1.18, z: 0.7 }, spinAxis: { x: -1.0, y: 1.5, z: 0.9 }, delay: 0.02 },
    { a: 0, b: 1, c: 9, baseHex: '#F9E9C8', shadeBias: 1.04, explodeDir: { x: 0.35, y: 0.38, z: 0.34 }, spinAxis: { x: -1.0, y: 0.8, z: -0.7 }, delay: 0.02 },
    { a: 1, b: 2, c: 9, baseHex: '#EAD5AC', shadeBias: 0.95, explodeDir: { x: 0.1, y: 0.48, z: 0.26 }, spinAxis: { x: 0.9, y: -0.6, z: 1.1 }, delay: 0.06 },
    { a: 2, b: 10, c: 9, baseHex: '#D9BC83', shadeBias: 0.9, explodeDir: { x: -0.22, y: 0.54, z: 0.24 }, spinAxis: { x: -0.7, y: -1.0, z: -0.9 }, delay: 0.09 },
    { a: 2, b: 3, c: 10, baseHex: '#BC995B', shadeBias: 0.83, explodeDir: { x: -0.48, y: 0.46, z: 0.2 }, spinAxis: { x: 1.1, y: 0.5, z: -1.0 }, delay: 0.12 },
    { a: 0, b: 9, c: 11, baseHex: '#F7E5C0', shadeBias: 1.05, explodeDir: { x: 0.28, y: 0.76, z: 0.46 }, spinAxis: { x: -0.9, y: 1.2, z: -0.7 }, delay: 0.01 },
    { a: 9, b: 10, c: 11, baseHex: '#E5CA98', shadeBias: 0.97, explodeDir: { x: -0.1, y: 0.84, z: 0.44 }, spinAxis: { x: 0.8, y: -1.3, z: 0.9 }, delay: 0.04 },
    { a: 10, b: 12, c: 11, baseHex: '#D5B578', shadeBias: 0.92, explodeDir: { x: -0.35, y: 0.96, z: 0.52 }, spinAxis: { x: -1.2, y: -0.8, z: 1.2 }, delay: 0.07 },
    { a: 11, b: 12, c: 13, baseHex: '#EAD6AF', shadeBias: 1.0, explodeDir: { x: -0.46, y: 1.18, z: 0.68 }, spinAxis: { x: 1.0, y: -1.5, z: -0.9 }, delay: 0.03 },
    { a: 0, b: 14, c: 1, baseHex: '#9E7B38', shadeBias: 0.78, explodeDir: { x: 0.42, y: 0.06, z: -0.68 }, spinAxis: { x: 1.3, y: 0.6, z: -0.5 }, delay: 0.03 },
    { a: 1, b: 14, c: 15, baseHex: '#846429', shadeBias: 0.74, explodeDir: { x: 0.05, y: -0.1, z: -0.85 }, spinAxis: { x: -1.0, y: 1.0, z: 0.8 }, delay: 0.06 },
    { a: 1, b: 15, c: 2, baseHex: '#765720', shadeBias: 0.71, explodeDir: { x: -0.25, y: 0.1, z: -0.82 }, spinAxis: { x: 0.8, y: -1.1, z: 0.9 }, delay: 0.09 },
    { a: 2, b: 15, c: 16, baseHex: '#634818', shadeBias: 0.68, explodeDir: { x: -0.52, y: -0.05, z: -0.78 }, spinAxis: { x: -0.7, y: 1.2, z: -1.0 }, delay: 0.12 },
  ];

  return { verts, facets, leftTipIdx: 8, rightTipIdx: 13, tailIdx: 3 };
}

function buildDenseMorphCloud(): { icons: MorphIconParticle[]; sparks: MicroSpark[] } {
  const rand = createSeededRng(20261207);
  const icons: MorphIconParticle[] = [];
  const totalIcons = 420;

  for (let i = 0; i < totalIcons; i++) {
    const kind = DOODLE_KINDS[i % DOODLE_KINDS.length];
    const spawnU = -0.9 + rand() * 1.88;
    const maxSpanAtU = Math.max(0.14, (1.06 - spawnU) * 0.54);
    const side = i % 2 === 0 ? 1 : -1;
    const spawnSpan = side * Math.pow(rand(), 0.7) * maxSpanAtU;
    const spawnZ = (rand() - 0.5) * 0.36;

    const wingAngle = Math.atan2(spawnSpan * 1.25, spawnU * 0.9 + 0.14);
    const ringBias = (i / totalIcons) * Math.PI * 2;
    const dirAngle = i % 3 === 0 ? ringBias + (rand() - 0.5) * 0.5 : wingAngle + (rand() - 0.5) * 0.95;

    const layerRoll = rand();
    const depthLayer: 0 | 1 | 2 = layerRoll < 0.34 ? 0 : layerRoll < 0.78 ? 1 : 2;
    const radialBand = 0.14 + Math.sqrt((i + 0.5) / totalIcons) * 1.04;

    icons.push({
      kind,
      spawnU,
      spawnSpan,
      spawnZ,
      dirAngle,
      distanceFactor: radialBand * (depthLayer === 2 ? 1.12 : depthLayer === 1 ? 0.92 : 0.74),
      depthLayer,
      spin: (rand() - 0.5) * 2.4,
      initRot: (rand() - 0.5) * 1.1,
      size: depthLayer === 2 ? 18 + rand() * 10 : depthLayer === 1 ? 14 + rand() * 7 : 10 + rand() * 6,
      baseAlpha: depthLayer === 2 ? 0.75 + rand() * 0.25 : depthLayer === 1 ? 0.55 + rand() * 0.3 : 0.35 + rand() * 0.25,
      delay: Math.max(0, (0.36 - spawnU * 0.14 + (1 - Math.abs(spawnSpan)) * 0.08) * 0.3 + rand() * 0.09),
      life: 0.78 + rand() * 0.25,
      tone: GOLD_TONES[Math.floor(rand() * GOLD_TONES.length)],
    });
  }

  const sparks: MicroSpark[] = [];
  for (let i = 0; i < 96; i++) {
    const spawnU = -0.82 + rand() * 1.8;
    const spawnSpan = (rand() - 0.5) * 1.16 * Math.max(0.2, 1.06 - spawnU);
    sparks.push({
      spawnU,
      spawnSpan,
      angle: rand() * Math.PI * 2,
      distanceFactor: 0.14 + rand() * 0.98,
      radius: 0.8 + rand() * 1.9,
      delay: rand() * 0.15,
      life: 0.6 + rand() * 0.34,
      tone: i % 2 === 0 ? '#FFFDF8' : '#EAD6AF',
    });
  }

  return { icons, sparks };
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawDoodleIcon(
  ctx: CanvasRenderingContext2D,
  kind: DoodleKind,
  size: number,
  color: string,
  alpha: number
) {
  if (alpha <= 0.01) return;
  const r = size * 0.5;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(0.85, size * 0.062);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (kind) {
    case 'envelope': {
      const w = size * 0.96;
      const h = size * 0.68;
      ctx.beginPath();
      traceRoundedRect(ctx, -w / 2, -h / 2, w, h, size * 0.12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-w * 0.45, -h * 0.36);
      ctx.lineTo(0, h * 0.14);
      ctx.lineTo(w * 0.45, -h * 0.36);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, h * 0.14, size * 0.052, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'mic': {
      const mw = size * 0.34;
      const mh = size * 0.5;
      ctx.beginPath();
      traceRoundedRect(ctx, -mw / 2, -r * 0.88, mw, mh, mw / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, size * 0.3, 0, Math.PI, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, r * 0.48);
      ctx.lineTo(0, r * 0.86);
      ctx.moveTo(-size * 0.22, r * 0.86);
      ctx.lineTo(size * 0.22, r * 0.86);
      ctx.stroke();
      break;
    }
    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(0, r * 0.72);
      ctx.bezierCurveTo(-r * 0.95, r * 0.18, -r * 0.95, -r * 0.68, -r * 0.38, -r * 0.68);
      ctx.bezierCurveTo(-r * 0.1, -r * 0.68, 0, -r * 0.42, 0, -r * 0.34);
      ctx.bezierCurveTo(0, -r * 0.42, r * 0.1, -r * 0.68, r * 0.38, -r * 0.68);
      ctx.bezierCurveTo(r * 0.95, -r * 0.68, r * 0.95, r * 0.18, 0, r * 0.72);
      ctx.stroke();
      break;
    }
    case 'phone': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.66, -r * 0.62);
      ctx.quadraticCurveTo(-r * 0.88, -r * 0.25, -r * 0.25, r * 0.38);
      ctx.quadraticCurveTo(r * 0.38, r * 0.92, r * 0.72, r * 0.66);
      ctx.lineTo(r * 0.82, r * 0.36);
      ctx.lineTo(r * 0.46, r * 0.16);
      ctx.lineTo(r * 0.28, r * 0.32);
      ctx.quadraticCurveTo(0, r * 0.15, -r * 0.22, -r * 0.22);
      ctx.lineTo(-r * 0.06, -r * 0.4);
      ctx.lineTo(-r * 0.26, -r * 0.76);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'coin': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'ruble': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.24, r * 0.76);
      ctx.lineTo(-r * 0.24, -r * 0.72);
      ctx.lineTo(r * 0.18, -r * 0.72);
      ctx.arc(r * 0.18, -r * 0.34, r * 0.38, -Math.PI / 2, Math.PI / 2, false);
      ctx.lineTo(-r * 0.44, r * 0.04);
      ctx.stroke();
      break;
    }
    case 'dollar': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.82);
      ctx.lineTo(0, r * 0.82);
      ctx.stroke();
      break;
    }
    case 'euro': {
      ctx.beginPath();
      ctx.arc(r * 0.14, 0, r * 0.64, -Math.PI * 0.76, Math.PI * 0.76, true);
      ctx.stroke();
      break;
    }
    case 'card': {
      const cw = size * 0.98;
      const ch = size * 0.64;
      ctx.beginPath();
      traceRoundedRect(ctx, -cw / 2, -ch / 2, cw, ch, size * 0.13);
      ctx.stroke();
      break;
    }
    case 'bubble': {
      const bw = size * 0.92;
      const bh = size * 0.66;
      ctx.beginPath();
      traceRoundedRect(ctx, -bw / 2, -bh / 2 - r * 0.08, bw, bh, size * 0.18);
      ctx.stroke();
      break;
    }
    case 'diamond': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r * 0.85);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'key': {
      ctx.beginPath();
      ctx.arc(-r * 0.38, 0, r * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'sparkle': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.quadraticCurveTo(0, 0, r * 0.85, 0);
      ctx.quadraticCurveTo(0, 0, 0, r * 0.85);
      ctx.quadraticCurveTo(0, 0, -r * 0.85, 0);
      ctx.quadraticCurveTo(0, 0, 0, -r * 0.85);
      ctx.stroke();
      break;
    }
    case 'note': {
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, r * 0.44, r * 0.22, r * 0.16, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'lock': {
      const lw = size * 0.74;
      const lh = size * 0.52;
      ctx.beginPath();
      traceRoundedRect(ctx, -lw / 2, -r * 0.06, lw, lh, size * 0.1);
      ctx.stroke();
      break;
    }
    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.82);
      ctx.lineTo(r * 0.68, -r * 0.48);
      ctx.quadraticCurveTo(r * 0.66, r * 0.28, 0, r * 0.84);
      ctx.quadraticCurveTo(-r * 0.66, r * 0.28, -r * 0.68, -r * 0.48);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'compass': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'miniPlane': {
      ctx.beginPath();
      ctx.moveTo(r * 0.82, 0);
      ctx.lineTo(-r * 0.68, -r * 0.62);
      ctx.lineTo(-r * 0.32, 0);
      ctx.lineTo(-r * 0.68, r * 0.62);
      ctx.closePath();
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

export function NaGraniSplash({ onComplete }: NaGraniSplashProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sloganVisible, setSloganVisible] = useState(false);

  useEffect(() => {
    const sloganTimer = window.setTimeout(() => setSloganVisible(true), 3200);
    const doneTimer = window.setTimeout(onComplete, 5800);
    return () => {
      window.clearTimeout(sloganTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { icons, sparks } = buildDenseMorphCloud();
    const leftTrail: TrailSample[] = [];
    const rightTrail: TrailSample[] = [];
    const centerTrail: TrailSample[] = [];
    let animId = 0;
    let width = root.clientWidth || window.innerWidth;
    let height = root.clientHeight || window.innerHeight;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      width = root.clientWidth || window.innerWidth;
      height = root.clientHeight || window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(root);

    const startTime = performance.now();
    // Timing schedule:
    const T_LAUNCH = 0.5;
    const T_SHATTER = 2.6;
    const T_PLANE_GONE = 3.2;
    const T_DISSOLVED = 5.0;

    const lightDir = { x: -0.45, y: -0.58, z: 0.68 };

    const evalOrbitalPosition = (u: number, centerX: number, centerY: number) => {
      const rx = Math.min(160, width * 0.38);
      const ry = Math.min(140, height * 0.22);
      const theta = -Math.PI * 0.5 + u * Math.PI * 2.1;
      const radiusEnv = Math.sin(u * Math.PI) * (0.65 + 0.35 * Math.sin(u * Math.PI * 0.8));

      const x = centerX + Math.cos(theta) * rx * radiusEnv;
      const y = centerY + Math.sin(theta) * ry * radiusEnv * 0.85;
      const zDepth = -60 * (1 - u) + Math.sin(u * Math.PI * 1.6) * 40 + Math.pow(u, 1.8) * 85;
      return { x, y, zDepth };
    };

    const evalFlightState = (t: number, centerX: number, centerY: number) => {
      const raw = (t - T_LAUNCH) / (T_SHATTER - T_LAUNCH);
      const flight = clamp01(raw);
      const u = easeInOutQuad(flight);

      const cur = evalOrbitalPosition(u, centerX, centerY);
      const dt = 0.008;
      const prev = evalOrbitalPosition(Math.max(0, u - dt), centerX, centerY);
      const next = evalOrbitalPosition(Math.min(1, u + dt), centerX, centerY);

      const vx = next.x - prev.x;
      const vy = next.y - prev.y;
      const vz = next.zDepth - prev.zDepth;
      const yaw = Math.atan2(vy, vx);

      const vxPrev = cur.x - prev.x;
      const vyPrev = cur.y - prev.y;
      const vxNext = next.x - cur.x;
      const vyNext = next.y - cur.y;
      const crossTurn = vxPrev * vyNext - vyPrev * vxNext;
      const turnBank = Math.max(-0.9, Math.min(0.9, crossTurn * 0.09));
      const roll = turnBank * 0.75 + Math.sin(u * Math.PI * 2.0) * 0.3;
      const pitch = Math.max(-0.5, Math.min(0.5, vz * 0.012 - Math.sin(u * Math.PI) * 0.16));

      const baseScale = 0.15 + Math.pow(u, 1.3) * 1.85;
      const depthBoost = 1 + (cur.zDepth / 260) * 0.35;
      const scale = Math.max(0.15, baseScale * depthBoost);
      const flutter = Math.sin(raw * Math.PI * 4.0) * (1 - raw * 0.3) * 0.6 + 0.2;

      return { px: cur.x, py: cur.y, yaw, roll, pitch, scale, flutter, raw, flight };
    };

    const projectLocal = (
      local: Vec3,
      px: number,
      py: number,
      yaw: number,
      pitch: number,
      roll: number,
      scale: number
    ) => {
      const r = rotateVec3(local, yaw, pitch, roll);
      const focal = 270;
      const zScaled = r.z * scale;
      const persp = focal / Math.max(85, focal - zScaled * 0.85);
      return {
        x: px + r.x * scale * persp,
        y: py + r.y * scale * persp,
        z: zScaled,
      };
    };

    const drawSilkRibbon = (pts: TrailSample[], maxW: number, bright: boolean, fade: number) => {
      if (pts.length < 4 || fade <= 0.01) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < pts.length - 1; i++) {
        const frac = i / pts.length;
        const midX = (pts[i].x + pts[i + 1].x) * 0.5;
        const midY = (pts[i].y + pts[i + 1].y) * 0.5;
        const prevMidX = (pts[i - 1].x + pts[i].x) * 0.5;
        const prevMidY = (pts[i - 1].y + pts[i].y) * 0.5;

        ctx.strokeStyle = bright && frac > 0.72 ? '#FFFDF8' : '#EAD6AF';
        ctx.globalAlpha = Math.pow(frac, 1.8) * (bright ? 0.48 : 0.26) * fade;
        ctx.lineWidth = Math.max(0.6, frac * maxW * (0.5 + pts[i].scale * 0.3));
        ctx.beginPath();
        ctx.moveTo(prevMidX, prevMidY);
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        ctx.stroke();
      }
      ctx.restore();
    };

    const renderFrame = (now: number) => {
      const t = (now - startTime) / 1000;
      ctx.clearRect(0, 0, width, height);

      const centerX = width * 0.5;
      const centerY = height * 0.43;

      // Diamond Crest fading out cleanly when airplane shatters
      const crestAlpha = t <= T_SHATTER ? 1 : Math.max(0, 1 - (t - T_SHATTER) / 0.35);

      if (crestAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = crestAlpha;
        const dSize = 112;
        const dx = centerX - dSize / 2;
        const dy = centerY - dSize / 2;

        ctx.save();
        ctx.translate(centerX, centerY);
        const grad = ctx.createLinearGradient(-50, -50, 50, 50);
        grad.addColorStop(0, '#FFFDF8');
        grad.addColorStop(0.52, '#EAD6AF');
        grad.addColorStop(1, '#BC995B');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(0, -52);
        ctx.lineTo(52, 0);
        ctx.lineTo(0, 52);
        ctx.lineTo(-52, 0);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = '#EAD6AF';
        ctx.globalAlpha = crestAlpha * 0.45;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -36);
        ctx.lineTo(36, 0);
        ctx.lineTo(0, 36);
        ctx.lineTo(-36, 0);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = grad;
        ctx.globalAlpha = crestAlpha;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-38, 0);
        ctx.lineTo(38, 0);
        ctx.stroke();

        ctx.fillStyle = '#FFFDF8';
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.restore();
      }

      const fs = evalFlightState(Math.min(t, T_SHATTER), centerX, centerY);

      if (t >= T_LAUNCH && t <= T_PLANE_GONE) {
        const shatterProgress =
          t <= T_SHATTER ? 0 : clamp01((t - T_SHATTER) / (T_PLANE_GONE - T_SHATTER));

        const { verts, facets, leftTipIdx, rightTipIdx, tailIdx } = buildSmoothCamberedOrigami(
          fs.flutter + shatterProgress * 0.6,
          Math.cos(fs.raw * Math.PI * 2.5)
        );

        const haloAlpha = (1 - shatterProgress) * (0.25 + Math.min(0.4, fs.flight * 0.4));
        const glowR = (38 + shatterProgress * 65) * fs.scale * 0.65;
        const glow = ctx.createRadialGradient(fs.px, fs.py, 2, fs.px, fs.py, glowR);
        glow.addColorStop(0, `rgba(255, 253, 248, ${haloAlpha * 0.5})`);
        glow.addColorStop(0.5, `rgba(234, 214, 175, ${haloAlpha * 0.2})`);
        glow.addColorStop(1, 'rgba(234, 214, 175, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(fs.px, fs.py, glowR, 0, Math.PI * 2);
        ctx.fill();

        if (shatterProgress < 0.4) {
          const leftTip = projectLocal(verts[leftTipIdx], fs.px, fs.py, fs.yaw, fs.pitch, fs.roll, fs.scale);
          const rightTip = projectLocal(verts[rightTipIdx], fs.px, fs.py, fs.yaw, fs.pitch, fs.roll, fs.scale);
          const tailMid = projectLocal(verts[tailIdx], fs.px, fs.py, fs.yaw, fs.pitch, fs.roll, fs.scale);

          if (shatterProgress === 0) {
            leftTrail.push({ x: leftTip.x, y: leftTip.y, scale: fs.scale });
            rightTrail.push({ x: rightTip.x, y: rightTip.y, scale: fs.scale });
            centerTrail.push({ x: tailMid.x, y: tailMid.y, scale: fs.scale });
            if (leftTrail.length > 46) leftTrail.shift();
            if (rightTrail.length > 46) rightTrail.shift();
            if (centerTrail.length > 38) centerTrail.shift();
          }

          const trailFade = 1 - shatterProgress / 0.4;
          drawSilkRibbon(centerTrail, 2.5, true, trailFade);
          drawSilkRibbon(leftTrail, 1.4, false, trailFade);
          drawSilkRibbon(rightTrail, 1.4, false, trailFade);
        }

        const projectedFacets: ProjectedFacet[] = [];
        const preFlash =
          t >= T_SHATTER - 0.22 && t <= T_SHATTER
            ? (t - (T_SHATTER - 0.22)) / 0.22
            : Math.max(0, 1 - shatterProgress * 2.2);

        for (const f of facets) {
          const vA = verts[f.a];
          const vB = verts[f.b];
          const vC = verts[f.c];

          const localFrac = clamp01((shatterProgress - f.delay) / Math.max(0.24, 1 - f.delay));
          const easeFrac = easeOutCubic(localFrac);
          if (easeFrac >= 0.99) continue;

          const cx = (vA.x + vB.x + vC.x) / 3;
          const cy = (vA.y + vB.y + vC.y) / 3;
          const cz = (vA.z + vB.z + vC.z) / 3;

          const shardScale = 1 - easeFrac * 0.72;
          const shardShift: Vec3 = {
            x: f.explodeDir.x * easeFrac * 52,
            y: f.explodeDir.y * easeFrac * 52,
            z: f.explodeDir.z * easeFrac * 52,
          };

          const transformVert = (v: Vec3): Vec3 => {
            const rel: Vec3 = {
              x: (v.x - cx) * shardScale,
              y: (v.y - cy) * shardScale,
              z: (v.z - cz) * shardScale,
            };
            const tumbled =
              easeFrac > 0
                ? rotateVec3(
                    rel,
                    f.spinAxis.z * easeFrac * 2.5,
                    f.spinAxis.y * easeFrac * 2.5,
                    f.spinAxis.x * easeFrac * 2.5
                  )
                : rel;
            return {
              x: cx + tumbled.x + shardShift.x,
              y: cy + tumbled.y + shardShift.y,
              z: cz + tumbled.z + shardShift.z,
            };
          };

          const tv0 = transformVert(vA);
          const tv1 = transformVert(vB);
          const tv2 = transformVert(vC);

          const w0 = rotateVec3(tv0, fs.yaw, fs.pitch, fs.roll);
          const w1 = rotateVec3(tv1, fs.yaw, fs.pitch, fs.roll);
          const w2 = rotateVec3(tv2, fs.yaw, fs.pitch, fs.roll);

          const e1x = w1.x - w0.x;
          const e1y = w1.y - w0.y;
          const e1z = w1.z - w0.z;
          const e2x = w2.x - w0.x;
          const e2y = w2.y - w0.y;
          const e2z = w2.z - w0.z;

          let nx = e1y * e2z - e1z * e2y;
          let ny = e1z * e2x - e1x * e2z;
          let nz = e1x * e2y - e1y * e2x;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          nx /= nLen;
          ny /= nLen;
          nz /= nLen;

          const ndotl = Math.abs(nx * lightDir.x + ny * lightDir.y + nz * lightDir.z);
          const lightFactor = f.shadeBias * (0.65 + ndotl * 0.6);

          const p0 = projectLocal(tv0, fs.px, fs.py, fs.yaw, fs.pitch, fs.roll, fs.scale);
          const p1 = projectLocal(tv1, fs.px, fs.py, fs.yaw, fs.pitch, fs.roll, fs.scale);
          const p2 = projectLocal(tv2, fs.px, fs.py, fs.yaw, fs.pitch, fs.roll, fs.scale);

          const fadeIn = clamp01(fs.flight * 5.2);
          const fadeOut = Math.pow(1 - easeFrac, 1.35);

          projectedFacets.push({
            p0,
            p1,
            p2,
            avgZ: (p0.z + p1.z + p2.z) / 3,
            color: mixGold(f.baseHex, lightFactor, preFlash * 0.45),
            alpha: fadeIn * fadeOut * (shatterProgress > 0 ? 0.9 : 0.98),
            edgeAlpha: fadeIn * fadeOut * (shatterProgress > 0 ? 0.6 + preFlash * 0.4 : 0.22),
          });
        }

        projectedFacets.sort((a, b) => a.avgZ - b.avgZ);

        for (const pf of projectedFacets) {
          ctx.save();
          ctx.globalAlpha = pf.alpha;
          ctx.fillStyle = pf.color;
          ctx.beginPath();
          ctx.moveTo(pf.p0.x, pf.p0.y);
          ctx.lineTo(pf.p1.x, pf.p1.y);
          ctx.lineTo(pf.p2.x, pf.p2.y);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = pf.color;
          ctx.lineWidth = 0.5;
          ctx.stroke();

          ctx.globalAlpha = pf.edgeAlpha;
          ctx.strokeStyle = shatterProgress > 0 ? '#FFFDF8' : '#FFF4DC';
          ctx.lineWidth = shatterProgress > 0 ? Math.max(0.75, fs.scale * 0.4) : 0.5;
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        }
      }

      if (t >= T_SHATTER - 0.05 && t <= T_DISSOLVED + 0.04) {
        const burstElapsed = Math.max(0, t - (T_SHATTER - 0.05));
        const maxWindow = T_DISSOLVED - (T_SHATTER - 0.05);
        const spreadMax = Math.max(width, height) * 0.62;

        if (burstElapsed < 0.5) {
          const bp = burstElapsed / 0.5;
          const flashR = 14 + easeOutCubic(bp) * 180;
          const flashGrad = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, flashR);
          flashGrad.addColorStop(0, `rgba(255, 253, 248, ${(1 - bp) * 0.68})`);
          flashGrad.addColorStop(0.45, `rgba(234, 214, 175, ${(1 - bp) * 0.24})`);
          flashGrad.addColorStop(1, 'rgba(234, 214, 175, 0)');
          ctx.fillStyle = flashGrad;
          ctx.beginPath();
          ctx.arc(centerX, centerY, flashR, 0, Math.PI * 2);
          ctx.fill();
        }

        for (const sp of sparks) {
          const local = (burstElapsed - sp.delay) / (maxWindow * sp.life);
          if (local <= 0 || local >= 1) continue;
          const hatch = projectLocal(
            { x: sp.spawnU * 28, y: sp.spawnSpan * 28, z: 0 },
            fs.px,
            fs.py,
            fs.yaw,
            fs.pitch,
            fs.roll,
            fs.scale
          );
          const p = easeOutCubic(local);
          const dist = p * spreadMax * sp.distanceFactor;
          const sx = hatch.x + Math.cos(sp.angle) * dist;
          const sy = hatch.y + Math.sin(sp.angle) * dist;
          const alpha = local < 0.14 ? local / 0.14 : Math.pow(1 - (local - 0.14) / 0.86, 1.55);

          ctx.save();
          ctx.fillStyle = sp.tone;
          ctx.globalAlpha = alpha * 0.85;
          ctx.beginPath();
          ctx.arc(sx, sy, sp.radius * (1 - p * 0.4), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        for (const ic of icons) {
          const local = (burstElapsed - ic.delay) / (maxWindow * ic.life);
          if (local <= 0 || local >= 1) continue;

          const originPt = projectLocal(
            { x: ic.spawnU * 30, y: ic.spawnSpan * 28, z: ic.spawnZ * 10 },
            fs.px,
            fs.py,
            fs.yaw,
            fs.pitch,
            fs.roll,
            fs.scale
          );

          const p = easeOutCubic(local);
          const dist = p * spreadMax * ic.distanceFactor;
          const worldAngle = ic.dirAngle + fs.yaw;
          const ix = originPt.x + Math.cos(worldAngle) * dist;
          const iy = originPt.y + Math.sin(worldAngle) * dist - p * (ic.depthLayer === 2 ? 20 : 9);

          const morphBloom = local < 0.18 ? 0.25 + easeOutBack(local / 0.18) * 0.75 : 1;
          const popAlpha = local < 0.12 ? local / 0.12 : 1;
          const fadeOut = local > 0.42 ? Math.pow(1 - (local - 0.42) / 0.58, 1.4) : 1;
          const alpha = ic.baseAlpha * popAlpha * fadeOut;

          ctx.save();
          ctx.translate(ix, iy);
          ctx.rotate(ic.initRot + ic.spin * p);
          drawDoodleIcon(ctx, ic.kind, ic.size * morphBloom * (0.9 + p * 0.16), ic.tone, alpha);
          ctx.restore();
        }
      }

      if (t < 7.5) {
        animId = window.requestAnimationFrame(renderFrame);
      }
    };

    animId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  return (
    <motion.div
      ref={rootRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      onClick={onComplete}
      className="fixed inset-0 z-[80] bg-[#05070B] text-[#F4EFE6] flex flex-col items-center justify-center px-5 py-6 cursor-pointer select-none overflow-hidden"
      role="presentation"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(50%_42%_at_50%_48%,rgba(214,184,124,0.16)_0%,rgba(214,184,124,0.04)_48%,transparent_100%)] pointer-events-none"
      />

      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 z-20 pointer-events-none"
      />

      {/* FINAL STATIC STATE: Centered wordmark «НА ГРАНИ» with top & bottom slogans framed cleanly */}
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.65, delay: 2.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md flex flex-col items-center text-center"
      >
        {/* TOP SLOGAN SLOT: «Общайся открыто» */}
        <div className="min-h-[54px] flex flex-col items-center justify-end gap-2.5 mb-6">
          <motion.p
            initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
            animate={
              sloganVisible
                ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                : { opacity: 0, y: 8, filter: 'blur(4px)' }
            }
            transition={{ duration: 0.85, delay: sloganVisible ? 0.08 : 0, ease: [0.16, 1, 0.3, 1] }}
            className="font-luxury text-[clamp(21px,5.6vw,27px)] font-medium tracking-[0.06em] pilgrim-wordmark-shimmer drop-shadow-[0_2px_16px_rgba(234,214,175,0.22)]"
          >
            Общайся открыто
          </motion.p>

          <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={sloganVisible ? { scaleX: 1, opacity: 1 } : { scaleX: 0, opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="w-32 h-px mx-auto bg-gradient-to-r from-transparent via-[#D6B87C]/65 to-transparent"
          />
        </div>

        {/* CENTER WORDMARK: «НА ГРАНИ» (Diamond logo is completely gone from screen after plane takes off!) */}
        <motion.h1
          initial={{ opacity: 0, letterSpacing: '0.45em' }}
          animate={{ opacity: 1, letterSpacing: '0.3em' }}
          transition={{ duration: 0.75, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="font-luxury text-[clamp(34px,9.2vw,50px)] font-semibold pl-[0.3em] pilgrim-wordmark-shimmer uppercase drop-shadow-[0_2px_20px_rgba(234,214,175,0.25)] my-2"
        >
          НА ГРАНИ
        </motion.h1>

        {/* BOTTOM SLOGAN SLOT: «Распоряжайся красиво» */}
        <div className="min-h-[54px] flex flex-col items-center justify-start gap-2.5 mt-5">
          <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={sloganVisible ? { scaleX: 1, opacity: 1 } : { scaleX: 0, opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="w-36 h-px mx-auto bg-gradient-to-r from-transparent via-[#D6B87C]/65 to-transparent"
          />

          <motion.p
            initial={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
            animate={
              sloganVisible
                ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                : { opacity: 0, y: -8, filter: 'blur(4px)' }
            }
            transition={{ duration: 0.85, delay: sloganVisible ? 0.16 : 0, ease: [0.16, 1, 0.3, 1] }}
            className="font-luxury text-[clamp(21px,5.6vw,27px)] font-medium tracking-[0.06em] pilgrim-wordmark-shimmer drop-shadow-[0_2px_16px_rgba(234,214,175,0.22)]"
          >
            Распоряжайся красиво
          </motion.p>
        </div>
      </motion.div>
    </motion.div>
  );
}
