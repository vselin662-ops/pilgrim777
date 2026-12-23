import { useEffect, useState } from 'react';
import { Check, Copy, Cpu, Download, RefreshCw, X } from 'lucide-react';
import type { AppLanguage } from '../../types/piligrim';
import {
  type GpuWorkerStatus,
  requestGpuStatus,
  resolveGpuEndpoint,
} from '../../services/filmCrewService';

interface VirtualGpuModalProps {
  lang: AppLanguage;
  open: boolean;
  onClose: () => void;
  onStatusUpdated?: (status: GpuWorkerStatus) => void;
}

const QUICK_LAUNCH_CMD = `pip install -r requirements.txt
export GPU_WORKER_TOKEN="replace_with_long_random_token"
export IMAGE_MODEL_ID="black-forest-labs/FLUX.1-dev"
export VIDEO_MODEL_ID="Wan-AI/Wan2.1-I2V-14B-480P-Diffusers"
uvicorn worker_server:app --host 0.0.0.0 --port 8000`;

export function VirtualGpuModal({
  lang,
  open,
  onClose,
  onStatusUpdated,
}: VirtualGpuModalProps) {
  const isEn = lang === 'en';
  const [status, setStatus] = useState<GpuWorkerStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const checkStatus = async () => {
    setChecking(true);
    try {
      const next = await requestGpuStatus();
      setStatus(next);
      onStatusUpdated?.(next);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (open) {
      void checkStatus();
    }
  }, [open]);

  if (!open) return null;

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(QUICK_LAUNCH_CMD);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // Ignore clipboard fallback
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Virtual GPU Worker' : 'Виртуальная видеокарта'}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#0A0E17] border border-white/[0.12] overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-[#E7CFA2]" />
            <div>
              <h3 className="font-luxury text-lg font-semibold text-[#F4EFE6]">
                {isEn
                  ? 'Virtual GPU Bridge (Cut Render Cost ~80–90%)'
                  : 'Виртуальная видеокарта (экономия до 80–90%)'}
              </h3>
              <p className="text-xs text-[#9B9488]">
                {isEn
                  ? 'Connect your own RunPod / Vast.ai / Selectel GPU running Flux & Wan 2.1/2.2.'
                  : 'Подключите свой под RunPod / Vast.ai / Selectel с Flux и Wan вместо розничных кредитов.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="p-2 rounded-lg text-[#9B9488] hover:text-[#F4EFE6] hover:bg-white/[0.05] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Connection State Box */}
          <div className="rounded-xl bg-[#060910] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              {status?.connected ? (
                <>
                  <div className="text-sm font-semibold text-[#E7CFA2]">
                    {status.gpuName} · {status.vramTotalGb} GB VRAM
                  </div>
                  <div className="text-xs text-[#A8A095]">
                    {status.imageModel} + {status.videoModel}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-sm font-medium text-[#F4EFE6]">
                    {status?.configured
                      ? isEn
                        ? 'Worker unreachable right now'
                        : 'Воркер пока не отвечает'
                      : isEn
                        ? 'Direct GPU worker is not connected yet'
                        : 'Своя видеокарта ещё не подключена'}
                  </div>
                  <div className="text-xs text-[#8F897F]">
                    {status?.error ||
                      (isEn
                        ? 'Add GPU_WORKER_URL and GPU_WORKER_TOKEN in Settings → Secrets.'
                        : 'Добавьте GPU_WORKER_URL и GPU_WORKER_TOKEN в Settings → Secrets проекта.')}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={checking}
              onClick={() => void checkStatus()}
              className="min-h-[36px] px-3.5 rounded-lg bg-[#141B2B] hover:bg-[#1E273D] border border-[#D6B87C]/30 text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{isEn ? 'Check Connection' : 'Проверить связь'}</span>
            </button>
          </div>

          {/* Honest Cost Math */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-[#0D1320] border border-white/[0.06] p-3.5 space-y-1">
              <div className="text-[#9B9488]">
                {isEn ? 'Retail AI Aggregators' : 'Обычные агрегаторы'}
              </div>
              <div className="text-sm font-semibold text-[#F4EFE6]">
                {isEn ? '~$0.25–$0.50 per 5s shot' : '~$0.25–$0.50 за 5-сек шот'}
              </div>
              <div className="text-[#8F897F]">
                {isEn ? 'Marked-up credits + queue limits' : 'Наценка платформы + лимиты на пакеты'}
              </div>
            </div>
            <div className="rounded-xl bg-[#11192A] border border-[#D6B87C]/25 p-3.5 space-y-1">
              <div className="text-[#E7CFA2]">
                {isEn ? 'Your Virtual RTX 4090 / L40S' : 'Своя RTX 4090 / L40S'}
              </div>
              <div className="text-sm font-semibold text-[#FFF3D6]">
                {isEn ? '~$0.015–$0.03 per 5s shot' : '~$0.015–$0.03 за 5-сек шот'}
              </div>
              <div className="text-[#C8B99B]">
                {isEn ? 'Raw GPU rent (~$0.39/hr), 80–90% cheaper' : 'Чистая аренда ~$0.39/час, на 80–90% дешевле'}
              </div>
            </div>
          </div>

          {/* 3-Step Setup + Script Download */}
          <div className="space-y-3">
            <div className="text-xs font-medium text-[#DFD8CA]">
              {isEn
                ? '1. Download ready Python worker files for your rented GPU:'
                : '1. Скачайте готовый скрипт воркера для вашей виртуальной карты:'}
            </div>

            <div className="flex flex-wrap gap-2">
              {(['worker_server.py', 'requirements.txt', 'Dockerfile', 'start.sh', 'README.md'] as const).map(
                (file) => (
                  <a
                    key={file}
                    href={resolveGpuEndpoint(`worker-file/${file}`)}
                    download={file}
                    className="min-h-[34px] px-3 rounded-lg bg-[#141A29] hover:bg-[#1E273D] border border-white/[0.08] text-xs font-mono text-[#E7CFA2] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{file}</span>
                  </a>
                )
              )}
            </div>

            <div className="text-xs font-medium text-[#DFD8CA] pt-1">
              {isEn
                ? '2. Launch on RunPod / Vast.ai (PyTorch 2.4 + CUDA 12.4, ≥24 GB VRAM):'
                : '2. Запустите на RunPod / Vast.ai (PyTorch 2.4 + CUDA 12.4, от 24 GB VRAM):'}
            </div>

            <div className="relative rounded-xl bg-[#05070B] border border-white/[0.08] p-3.5">
              <pre className="text-[11px] font-mono text-[#DFD8CA] overflow-x-auto leading-relaxed pr-8">
                {QUICK_LAUNCH_CMD}
              </pre>
              <button
                type="button"
                onClick={() => void copyCommand()}
                aria-label={isEn ? 'Copy command' : 'Скопировать команды'}
                className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#E7CFA2] cursor-pointer"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>

            <p className="text-xs text-[#9B9488] leading-relaxed">
              {isEn
                ? '3. Open AI Studio Settings → Secrets and set GPU_WORKER_URL (for example https://yourpod-8000.proxy.runpod.net) and GPU_WORKER_TOKEN. Keys stay strictly on the server.'
                : '3. Откройте Settings → Secrets в проекте и добавьте GPU_WORKER_URL (например, HTTPS-прокси RunPod) и GPU_WORKER_TOKEN. Токен хранится только на сервере.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
