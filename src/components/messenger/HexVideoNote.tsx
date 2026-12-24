import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

// Regular pointy-top hexagon matching Piligrim / NA GRANI visual mark
export const HEX_CLIP_PATH = 'polygon(50% 2%, 94% 26%, 94% 74%, 50% 98%, 6% 74%, 6% 26%)';
const HEX_POINTS = '50,3 93,26.5 93,73.5 50,97 7,73.5 7,26.5';
const HEX_PERIMETER = 294;
const MAX_HEX_VIDEO_SEC = 60;

function formatSec(total: number): string {
  const safe = Math.max(0, Math.round(total));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface HexVideoNoteBubbleProps {
  src: string;
  durationSec?: number;
  isMine?: boolean;
  label?: string;
}

export function HexVideoNoteBubble({
  src,
  durationSec = 0,
  isMine = false,
  label,
}: HexVideoNoteBubbleProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec);

  const handleTogglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    el.muted = muted;
    el.play()
      .then(() => setPlaying(true))
      .catch(() => {
        el.muted = true;
        setMuted(true);
        el.play()
          .then(() => setPlaying(true))
          .catch(() => setPlaying(false));
      });
  };

  const handleToggleMute = (ev: React.MouseEvent) => {
    ev.stopPropagation();
    const next = !muted;
    setMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
  };

  const strokeOffset = HEX_PERIMETER * (1 - Math.min(1, Math.max(0, progress)));

  return (
    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1`}>
      <div
        role="button"
        tabIndex={0}
        onClick={handleTogglePlay}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleTogglePlay();
          }
        }}
        aria-label={playing ? 'Пауза видео-шестигранника' : 'Воспроизвести видео-шестигранник'}
        className="relative w-[196px] h-[196px] sm:w-[220px] sm:h-[220px] cursor-pointer select-none group"
      >
        {/* Clipped Hexagon Video Surface */}
        <div
          className="w-full h-full overflow-hidden bg-[#0E131E] relative"
          style={{ clipPath: HEX_CLIP_PATH }}
        >
          <video
            ref={videoRef}
            src={src}
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) setTotalSec(dur);
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : totalSec || 1;
              setCurrentSec(el.currentTime);
              setProgress(el.currentTime / dur);
            }}
            onEnded={() => {
              setPlaying(false);
              setProgress(0);
              setCurrentSec(0);
            }}
            className="w-full h-full object-cover"
          />

          {/* Subtle center play scrim when paused */}
          {!playing && (
            <div className="absolute inset-0 bg-black/28 flex items-center justify-center transition-opacity">
              <span className="w-12 h-12 rounded-full bg-[#080A0F]/75 border border-[#D6B87C]/60 text-[#FFF3D6] flex items-center justify-center backdrop-blur-sm">
                <Play className="w-5 h-5 ml-0.5" />
              </span>
            </div>
          )}

          {/* Hover pause badge while playing */}
          {playing && (
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/20 transition-opacity">
              <span className="w-11 h-11 rounded-full bg-[#080A0F]/75 border border-white/25 text-[#FFF3D6] flex items-center justify-center">
                <Pause className="w-5 h-5" />
              </span>
            </div>
          )}
        </div>

        {/* Crisp SVG Hexagon Frame + Live Playback Progress Ring */}
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none drop-shadow-[0_4px_16px_rgba(0,0,0,0.45)]"
          aria-hidden="true"
        >
          <polygon
            points={HEX_POINTS}
            fill="none"
            stroke="rgba(214,184,124,0.32)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <polygon
            points={HEX_POINTS}
            fill="none"
            stroke="#E7CFA2"
            strokeWidth="2.8"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={HEX_PERIMETER}
            strokeDashoffset={strokeOffset}
            className="transition-[stroke-dashoffset] duration-150"
          />
        </svg>

        {/* Bottom Duration & Sound Controls */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
          <span className="px-2 py-0.5 rounded-full bg-[#080A0F]/80 border border-white/[0.12] text-[10px] font-mono text-[#F5F2EB] tabular-nums backdrop-blur-sm">
            {playing ? formatSec(currentSec) : formatSec(totalSec)}
          </span>
          {playing && (
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              className="w-6 h-6 rounded-full bg-[#080A0F]/80 border border-white/[0.14] text-[#E7CFA2] flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          )}
        </div>
      </div>
      {label && <span className="text-[11px] text-[#9B9488] px-1">{label}</span>}
    </div>
  );
}

interface HexVideoRecorderModalProps {
  open: boolean;
  uploading: boolean;
  onClose: () => void;
  onSend: (blob: Blob, mimeType: string, durationSec: number) => Promise<void> | void;
}

export function HexVideoRecorderModal({
  open,
  uploading,
  onClose,
  onSend,
}: HexVideoRecorderModalProps) {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMime, setRecordedMime] = useState('video/webm');
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const stopStream = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop();
      streamRef.current = null;
    }
    setReady(false);
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      setRecording(false);
      setSeconds(0);
      setRecordedBlob(null);
      setErrorMsg(null);
      setRecordedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    if (recordedUrl) return;

    let cancelled = false;
    const startCamera = async () => {
      setErrorMsg(null);
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        setErrorMsg('Запись видео не поддерживается на этом устройстве.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: facing,
            width: { ideal: 480 },
            height: { ideal: 480 },
          },
          audio: true,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
          void previewVideoRef.current.play().catch(() => {});
        }
        setReady(true);
      } catch {
        if (!cancelled) {
          setErrorMsg('Нет доступа к камере или микрофону. Разрешите доступ в настройках.');
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facing, open, recordedUrl]);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_HEX_VIDEO_SEC) {
          const rec = recorderRef.current;
          if (rec && rec.state !== 'inactive') rec.stop();
          return MAX_HEX_VIDEO_SEC;
        }
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  if (!open) return null;

  const handleStartRecord = () => {
    const stream = streamRef.current;
    if (!stream || recording) return;
    chunksRef.current = [];
    setErrorMsg(null);

    const preferredMime =
      typeof MediaRecorder.isTypeSupported === 'function'
        ? [
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp9,opus',
            'video/webm',
            'video/mp4',
          ].find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
        : '';

    try {
      const rec = preferredMime
        ? new MediaRecorder(stream, {
            mimeType: preferredMime,
            videoBitsPerSecond: 650_000,
          })
        : new MediaRecorder(stream);

      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        setRecording(false);
        const mime = rec.mimeType || preferredMime || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        for (const t of stream.getTracks()) t.stop();
        streamRef.current = null;
        if (blob.size === 0) {
          setErrorMsg('Не удалось записать видео.');
          return;
        }
        setRecordedBlob(blob);
        setRecordedMime(mime);
        setRecordedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      };

      setSeconds(0);
      setRecording(true);
      rec.start(250);
    } catch {
      setErrorMsg('Ошибка старта записи видео.');
    }
  };

  const handleStopRecord = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const handleRetake = () => {
    setRecordedBlob(null);
    setSeconds(0);
    setErrorMsg(null);
    setRecordedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const handleSend = async () => {
    if (!recordedBlob || uploading) return;
    await onSend(recordedBlob, recordedMime, Math.max(1, seconds));
  };

  const ringProgress = recording ? seconds / MAX_HEX_VIDEO_SEC : 0;
  const ringOffset = HEX_PERIMETER * (1 - Math.min(1, Math.max(0, ringProgress)));

  return (
    <div className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-5">
      <div className="w-full max-w-sm flex flex-col items-center gap-6">
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#FFF8EB]">
            <Camera className="w-4 h-4 text-[#D6B87C]" />
            <span className="text-sm font-semibold">Видео-шестигранник</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="min-h-[40px] min-w-[40px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#DFD8CA] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live or Recorded Hexagon Viewport */}
        <div className="relative w-[264px] h-[264px] sm:w-[292px] sm:h-[292px]">
          <div
            className="w-full h-full bg-[#0D111A] overflow-hidden flex items-center justify-center"
            style={{ clipPath: HEX_CLIP_PATH }}
          >
            {recordedUrl ? (
              <video
                src={recordedUrl}
                controls
                playsInline
                autoPlay
                loop
                className="w-full h-full object-cover"
              />
            ) : (
              <video
                ref={previewVideoRef}
                muted
                playsInline
                autoPlay
                className={`w-full h-full object-cover ${facing === 'user' ? 'scale-x-[-1]' : ''}`}
              />
            )}

            {!ready && !recordedUrl && !errorMsg && (
              <Loader2 className="w-7 h-7 animate-spin text-[#D6B87C] absolute" />
            )}
          </div>

          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <polygon
              points={HEX_POINTS}
              fill="none"
              stroke="rgba(214,184,124,0.28)"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <polygon
              points={HEX_POINTS}
              fill="none"
              stroke={recording ? '#F43F5E' : '#E7CFA2'}
              strokeWidth="2.8"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={HEX_PERIMETER}
              strokeDashoffset={recordedUrl ? 0 : ringOffset}
              className="transition-[stroke-dashoffset] duration-300"
            />
          </svg>

          {(recording || recordedUrl) && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#080A0F]/85 border border-white/[0.14] text-xs font-mono text-[#FFF8EB] tabular-nums">
              {formatSec(seconds)} / 1:00
            </div>
          )}
        </div>

        {errorMsg && (
          <p className="text-xs text-rose-300 text-center max-w-xs leading-relaxed">{errorMsg}</p>
        )}

        {/* Controls */}
        {recordedUrl ? (
          <div className="w-full flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={uploading}
              onClick={handleRetake}
              className="min-h-[48px] px-5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-sm font-medium text-[#F5F2EB] inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Заново</span>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => void handleSend()}
              className="min-h-[48px] px-6 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-sm font-semibold text-[#080A0F] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Отправить</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              disabled={recording}
              onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
              aria-label="Сменить камеру"
              className="min-h-[48px] min-w-[48px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-[#E7CFA2] inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
            >
              <RefreshCw className="w-5 h-5" />
            </button>

            <button
              type="button"
              disabled={!ready}
              onClick={recording ? handleStopRecord : handleStartRecord}
              aria-label={recording ? 'Остановить запись' : 'Начать запись'}
              className={`min-h-[68px] min-w-[68px] rounded-full border-2 flex items-center justify-center cursor-pointer transition-transform active:scale-95 disabled:opacity-40 ${
                recording
                  ? 'border-rose-400 bg-rose-600 text-white'
                  : 'border-[#E7CFA2] bg-[#D6B87C] text-[#080A0F]'
              }`}
            >
              {recording ? (
                <Square className="w-6 h-6 fill-current" />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[#080A0F]/85" />
              )}
            </button>

            <div className="w-[48px]" />
          </div>
        )}
      </div>
    </div>
  );
}
