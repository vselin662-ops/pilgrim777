import { ShieldCheck } from 'lucide-react';
import { readNativeSln3Ready } from '../services/piligrimNative';
import type { AppLanguage, ProtocolMode } from '../types/piligrim';

interface EngineeringViewProps {
  lang: AppLanguage;
  protocolMode: ProtocolMode;
  onChangeProtocolMode: (mode: ProtocolMode) => void;
}

const MODE_OPTIONS: Array<{ mode: ProtocolMode; ruDesc: string; enDesc: string }> = [
  {
    mode: 'Авто',
    ruDesc: 'Рекомендуется: сам выбирает рабочий канал (UDP → Split-16K → Резерв)',
    enDesc: 'Recommended: auto-picks best working route (UDP → Split-16K → Fallback)',
  },
  {
    mode: 'SLN-3 UDP',
    ruDesc: 'Максимальная скорость, порт 8443, роуминг Wi-Fi / LTE',
    enDesc: 'Fastest mode, port 8443, seamless Wi-Fi / LTE roaming',
  },
  {
    mode: 'SLN-3 Split-16K',
    ruDesc: 'Если оператор режет UDP — поток через TCP (порт 8444)',
    enDesc: 'If UDP is throttled — TCP stream mode (port 8444)',
  },
  {
    mode: 'Резерв',
    ruDesc: 'Запасной маршрут через SLN-2 / SLN-1',
    enDesc: 'Backup route via SLN-2 / SLN-1',
  },
];

export function EngineeringView({
  lang,
  protocolMode,
  onChangeProtocolMode,
}: EngineeringViewProps) {
  const isEn = lang === 'en';
  const sln3NativeReady = readNativeSln3Ready();

  return (
    <div className="bg-[#0C101B]/95 border border-[#D6B87C]/25 rounded-2xl p-5 space-y-4">
      <div className="border-b border-white/[0.07] pb-3">
        <h3 className="text-sm font-semibold text-[#F4EFE6]">
          {isEn ? 'Connection mode' : 'Режим подключения'}
        </h3>
        <p className="text-xs text-[#9B9488] mt-0.5">
          {isEn
            ? 'Leave on Auto — switch manually only if your network restricts UDP.'
            : 'Оставьте «Авто» — переключайте вручную, только если сеть режет UDP.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {MODE_OPTIONS.map((item) => (
          <button
            key={item.mode}
            type="button"
            onClick={() => onChangeProtocolMode(item.mode)}
            className={`min-h-[54px] p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
              protocolMode === item.mode
                ? 'bg-[#141A29] border-[#D6B87C]/65 text-[#F4EFE6]'
                : 'bg-[#080B12] border-white/[0.07] text-[#9B9488] hover:text-[#F4EFE6]'
            }`}
          >
            <div className="text-xs font-semibold">{item.mode}</div>
            <div className="text-[11px] text-[#8E96A8] mt-0.5 leading-snug">
              {isEn ? item.enDesc : item.ruDesc}
            </div>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between text-xs pt-2 border-t border-white/[0.06] text-[#A8A095]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#E7CFA2]" />
          {isEn ? 'Native SLN-3 engine' : 'Нативное ядро SLN-3'}
        </span>
        <span className="font-mono text-[#E7CFA2]">
          {sln3NativeReady ? 'READY' : 'AUTO-FALLBACK'}
        </span>
      </div>
    </div>
  );
}
