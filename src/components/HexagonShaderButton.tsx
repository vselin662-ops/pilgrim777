import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppLanguage, ConnectionState } from '../types/piligrim';

interface HexagonShaderButtonProps {
  state: ConnectionState;
  onToggle: () => void;
  lang: AppLanguage;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;

uniform float u_time;
uniform float u_angle;     // accumulated smooth outer rotation
uniform float u_state;     // 0.0 = off, 0.5 = connecting, 1.0 = connected
uniform vec2 u_tilt;       // pointer/gyroscope parallax [-1..1]
uniform vec2 u_res;

mat2 rot2d(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float sdHexagon(vec2 p, float r) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}

void main() {
  vec2 uv = (v_uv - 0.5) * 2.0;
  uv.x *= u_res.x / u_res.y;

  // Smooth circular fade near canvas boundary so no square box ever appears
  float radial = length(uv);
  float canvasFade = 1.0 - smoothstep(0.76, 0.98, radial);

  // Outer rotating hexagonal bezel
  vec2 pOuter = rot2d(u_angle) * vec2(uv.y, uv.x);
  // Inner counter-rotating hexagonal core
  vec2 pInner = rot2d(-u_angle * 0.65) * vec2(uv.y, uv.x);

  float dOuter = sdHexagon(pOuter, 0.60) - 0.042;
  float dBevelMid = sdHexagon(pOuter, 0.545) - 0.038;
  float dInner = sdHexagon(pInner, 0.48) - 0.034;

  // Specular lighting from tilt + slow sheen
  vec2 lightDir = normalize(vec2(0.42 + u_tilt.x * 0.75, 0.68 - u_tilt.y * 0.75));
  vec2 nUv = normalize(uv + vec2(0.0001));
  float spec = pow(max(dot(nUv, lightDir), 0.0), 5.0);
  float ridgeSpec = pow(1.0 - abs(dot(nUv, lightDir)), 3.0) * 0.25;

  // Unified luxury gold & pearl-ivory palette (no clashing green)
  float connectMix = smoothstep(0.0, 1.0, u_state);
  vec3 antiqueBronze = vec3(0.55, 0.44, 0.26);
  vec3 champagneGold = vec3(0.88, 0.74, 0.47);
  vec3 sunlitGold    = vec3(0.98, 0.86, 0.58);
  vec3 pearlIvory    = vec3(1.00, 0.96, 0.87);
  vec3 accent = mix(champagneGold, sunlitGold, smoothstep(0.35, 0.9, u_state));

  // Masks
  float outerMask = 1.0 - smoothstep(-0.006, 0.006, dOuter);
  float innerMask = 1.0 - smoothstep(-0.006, 0.006, dInner);
  float rimMask   = clamp(outerMask - innerMask, 0.0, 1.0);

  // Outer halo glow (quiet obsidian bronze when idle, warm sunlit gold when active)
  float auraStrength = exp(-max(dOuter, 0.0) * 8.2) * mix(0.16, 0.78, connectMix);
  vec3 auraCol = mix(antiqueBronze * 0.65, mix(sunlitGold, pearlIvory, 0.28), connectMix);

  // Brushed dark obsidian metal rim warming into champagne gold when connected
  float bevelGrad = clamp(0.5 + 0.5 * dot(nUv, lightDir), 0.0, 1.0);
  vec3 metalShadow = mix(vec3(0.06, 0.065, 0.085), vec3(0.14, 0.11, 0.065), connectMix);
  vec3 metalBright = mix(vec3(0.24, 0.23, 0.24), vec3(0.56, 0.45, 0.27), connectMix);
  vec3 rimColor = mix(metalShadow, metalBright, bevelGrad * 0.9) + mix(antiqueBronze, pearlIvory, connectMix) * spec * 0.48;

  // Inner chamfer step line
  float stepLine = exp(-abs(dBevelMid) * 95.0);
  rimColor += mix(antiqueBronze * 0.8, pearlIvory, connectMix) * stepLine * mix(0.35, 0.68, connectMix);

  // Traveling highlight sweep along outer hex perimeter
  float pAngle = atan(pOuter.y, pOuter.x);
  float sweep = pow(0.5 + 0.5 * sin(pAngle * 2.0 - u_time * 3.8), 6.0);
  float outerEdge = exp(-abs(dOuter) * 65.0);
  if (u_state > 0.15 && u_state < 0.85) {
    rimColor += mix(champagneGold, pearlIvory, sweep) * (0.45 + 1.25 * sweep) * (0.35 + 0.65 * outerEdge);
  } else if (u_state >= 0.85) {
    rimColor += mix(sunlitGold, pearlIvory, 0.42 * sweep) * (0.55 + 0.42 * sweep) * (0.32 + 0.68 * outerEdge);
  } else {
    rimColor += mix(vec3(0.45, 0.42, 0.36), antiqueBronze, 0.55) * (spec * 0.45 + ridgeSpec) * outerEdge;
  }

  // Deep obsidian core gently illuminated from within by warm golden amber when active
  vec3 coreColor = mix(vec3(0.036, 0.040, 0.056), vec3(0.095, 0.075, 0.042), connectMix);
  coreColor += mix(vec3(0.14, 0.13, 0.12), champagneGold * 0.42, connectMix) * spec * 0.58;

  // Animated faceted internal waves
  float hexRings = sin(dInner * 42.0 + u_time * (1.1 + 1.8 * connectMix));
  float ringGlow = smoothstep(0.65, 0.99, hexRings) * mix(0.06, 0.30, connectMix);
  coreColor += mix(antiqueBronze, pearlIvory, 0.45 * connectMix) * ringGlow * (1.0 - smoothstep(0.0, 0.5, radial));

  // Crisp inner glowing ring border
  float innerRimGlow = exp(-abs(dInner) * 85.0);
  coreColor += mix(antiqueBronze * 0.72, mix(sunlitGold, pearlIvory, 0.45), connectMix) * innerRimGlow * mix(0.55, 0.92, connectMix);

  // Composite with premultiplied alpha so outside the hex glow is 100% transparent
  float shapeAlpha = clamp(outerMask + innerMask, 0.0, 1.0);
  float totalAlpha = clamp(shapeAlpha + auraStrength * 0.85, 0.0, 1.0) * canvasFade;

  vec3 finalRgb = auraCol * auraStrength * (1.0 - shapeAlpha);
  finalRgb = mix(finalRgb, rimColor, rimMask);
  finalRgb = mix(finalRgb, coreColor, innerMask);

  gl_FragColor = vec4(finalRgb * totalAlpha, totalAlpha);
}
`;

export function HexagonShaderButton({ state, onToggle, lang }: HexagonShaderButtonProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<number>(state === 'connected' ? 1 : state === 'connecting' ? 0.5 : 0);
  const targetStateRef = useRef<number>(state === 'connected' ? 1 : state === 'connecting' ? 0.5 : 0);
  const angleRef = useRef<number>(0);
  const tiltRef = useRef<{ x: number; y: number }>({ x: 0.2, y: -0.2 });
  const targetTiltRef = useRef<{ x: number; y: number }>({ x: 0.2, y: -0.2 });

  const [webglActive, setWebglActive] = useState(true);
  const [pulseId, setPulseId] = useState<number>(0);

  useEffect(() => {
    targetStateRef.current = state === 'connected' ? 1 : state === 'connecting' ? 0.5 : 0;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
    });
    if (!gl) {
      setWebglActive(false);
      return;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      setWebglActive(false);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      setWebglActive(false);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setWebglActive(false);
      return;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uAngle = gl.getUniformLocation(prog, 'u_angle');
    const uState = gl.getUniformLocation(prog, 'u_state');
    const uTilt = gl.getUniformLocation(prog, 'u_tilt');
    const uRes = gl.getUniformLocation(prog, 'u_res');

    let rafId = 0;
    const start = performance.now();
    let prevTime = start;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const render = (now: number) => {
      resize();
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      stateRef.current += (targetStateRef.current - stateRef.current) * 0.08;
      tiltRef.current.x += (targetTiltRef.current.x - tiltRef.current.x) * 0.1;
      tiltRef.current.y += (targetTiltRef.current.y - tiltRef.current.y) * 0.1;

      let rotSpeed = 0;
      if (targetStateRef.current > 0.2 && targetStateRef.current < 0.8) {
        rotSpeed = 2.3;
      } else if (targetStateRef.current >= 0.8) {
        rotSpeed = 0.48;
      } else {
        const step = Math.PI / 3;
        const nearest = Math.round(angleRef.current / step) * step;
        angleRef.current += (nearest - angleRef.current) * 0.08;
      }
      angleRef.current += rotSpeed * dt;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(prog);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform1f(uAngle, angleRef.current);
      gl.uniform1f(uState, stateRef.current);
      gl.uniform2f(uTilt, tiltRef.current.x, tiltRef.current.y);
      gl.uniform2f(uRes, canvas.width, canvas.height);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    targetTiltRef.current = { x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) };
  };

  const handlePointerLeave = () => {
    targetTiltRef.current = { x: 0.2, y: -0.2 };
  };

  const handlePress = () => {
    setPulseId((n) => n + 1);
    onToggle();
  };

  const statusText =
    lang === 'en'
      ? state === 'connected'
        ? 'Disconnect'
        : state === 'connecting'
          ? 'Starting...'
          : 'Connect'
      : state === 'connected'
        ? 'Отключить'
        : state === 'connecting'
          ? 'Запуск...'
          : 'Подключить';

  return (
    <div className="relative inline-flex items-center justify-center overflow-visible">
      <motion.button
        type="button"
        onClick={handlePress}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        whileTap={{ scale: 0.94 }}
        whileHover={{ scale: 1.02 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
        aria-pressed={state === 'connected'}
        aria-label={
          lang === 'en'
            ? state === 'connected'
              ? 'Disconnect Pilgrim tunnel'
              : 'Connect Pilgrim tunnel'
            : state === 'connected'
              ? 'Отключить защиту Pilgrim'
              : 'Подключить защиту Pilgrim'
        }
        style={{ WebkitTapHighlightColor: 'transparent' }}
        className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center bg-transparent border-0 outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B87C]/60 rounded-full cursor-pointer select-none"
      >
        {webglActive ? (
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          />
        ) : (
          <motion.svg
            viewBox="0 0 200 200"
            animate={{
              rotate: state === 'connecting' ? 360 : state === 'connected' ? 180 : 0,
            }}
            transition={
              state === 'connecting'
                ? { repeat: Infinity, duration: 1.5, ease: 'linear' }
                : state === 'connected'
                  ? { repeat: Infinity, duration: 12, ease: 'linear' }
                  : { duration: 0.5 }
            }
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <polygon
              points="100,14 174,57 174,143 100,186 26,143 26,57"
              fill="#0A0B10"
              stroke={state === 'connected' ? '#F5DEAE' : state === 'connecting' ? '#D6B87C' : '#5E5648'}
              strokeWidth="3"
            />
          </motion.svg>
        )}

        {/* Delicate golden ripple on press */}
        <AnimatePresence>
          {pulseId > 0 && (
            <motion.span
              key={pulseId}
              initial={{ scale: 0.58, opacity: 0.65 }}
              animate={{ scale: 1.15, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.75, ease: 'easeOut' }}
              className="absolute inset-8 rounded-full border border-[#E7CFA2]/70 pointer-events-none"
              aria-hidden="true"
            />
          )}
        </AnimatePresence>

        <div className="relative z-10 flex flex-col items-center justify-center pointer-events-none">
          <svg
            viewBox="0 0 48 48"
            className={`w-10 h-10 transition-all duration-300 ${
              state === 'connected'
                ? 'text-[#FFF5DE] drop-shadow-[0_0_16px_rgba(231,207,162,0.85)]'
                : state === 'connecting'
                  ? 'text-[#E7CFA2] drop-shadow-[0_0_12px_rgba(214,184,124,0.55)]'
                  : 'text-[#CFC7B8]'
            }`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M24 6v14" />
            <path d="M14.5 11.8a15 15 0 1 0 19 0" />
          </svg>
          <span
            className={`mt-3 text-xs font-semibold tracking-wider transition-colors duration-200 ${
              state === 'connected'
                ? 'text-[#FFF3D6]'
                : state === 'connecting'
                  ? 'text-[#E7CFA2]'
                  : 'text-[#B5AEA2]'
            }`}
          >
            {statusText}
          </span>
        </div>
      </motion.button>
    </div>
  );
}
