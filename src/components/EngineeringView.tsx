import { useEffect, useState } from 'react';
import { Check, KeyRound, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { readNativeSln3Ready, syncNativeSln3Config } from '../services/piligrimNative';
import type { AppLanguage, ProtocolMode } from '../types/piligrim';

interface EngineeringViewProps {
  lang: AppLanguage;
  protocolMode: ProtocolMode;
  onChangeProtocolMode: (mode: ProtocolMode) => void;
}

const SLN3_CRED_STORAGE_KEY = 'piligrim_sln3_cred_hint';
const SLN3_BRIDGE_STORAGE_KEY = 'piligrim_sln3_bridge';

const MODE_OPTIONS: Array<{ mode: ProtocolMode; ruDesc: string; enDesc: string }> = [
  {
    mode: 'Авто',
    ruDesc: 'SLN-3 (UDP → Split → TURN) → SLN-2 → SLN-1',
    enDesc: 'SLN-3 (UDP → Split → TURN) → SLN-2 → SLN-1',
  },
  {
    mode: 'SLN-3 UDP',
    ruDesc: 'Zero-sig QUIC-маскировка + роуминг Wi-Fi/LTE',
    enDesc: 'Zero-sig QUIC mimicry + Wi-Fi/LTE roaming',
  },
  {
    mode: 'SLN-3 Split-16K',
    ruDesc: 'Обход 16 КБ фризов и блокировок UDP (порт 8444)',
    enDesc: 'Anti-16KB freeze TCP stream framing (port 8444)',
  },
  {
    mode: 'SLN-3 Bridge/TURN',
    ruDesc: 'Белые списки: РФ-мост / TURN-инкапсуляция',
    enDesc: 'Mobile whitelists: domestic bridge / TURN framing',
  },
  {
    mode: 'Резерв',
    ruDesc: 'Прямой резервный маршрут SLN-1 → SLN-2',
    enDesc: 'Fallback route SLN-1 → SLN-2',
  },
];

export function EngineeringView({
  lang,
  protocolMode,
  onChangeProtocolMode,
}: EngineeringViewProps) {
  const isEn = lang === 'en';
  const [unlocked, setUnlocked] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [ttlSeconds, setTtlSeconds] = useState(0);
  const [errorText, setErrorText] = useState('');

  const [sln3Cred, setSln3Cred] = useState(() => {
    try {
      return window.localStorage.getItem(SLN3_CRED_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [bridgeEndpoint, setBridgeEndpoint] = useState(() => {
    try {
      return window.localStorage.getItem(SLN3_BRIDGE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [savedNotice, setSavedNotice] = useState(false);
  const sln3NativeReady = readNativeSln3Ready();

  useEffect(() => {
    if (ttlSeconds <= 0) {
      setGeneratedToken(null);
      return;
    }
    const id = window.setInterval(() => {
      setTtlSeconds((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [ttlSeconds]);

  const handleGenerateOwnerToken = () => {
    const token = `KEY-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 8999
    )}`;
    setGeneratedToken(token);
    setTokenInput(token);
    setTtlSeconds(30);
    setErrorText('');
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!generatedToken || ttlSeconds <= 0) {
      setErrorText(
        isEn
          ? 'Access key expired or not issued.'
          : 'Срок действия ключа истёк или ключ не сформирован.'
      );
      return;
    }
    if (tokenInput.trim() === generatedToken) {
      setUnlocked(true);
      setErrorText('');
    } else {
      setErrorText(isEn ? 'Invalid access key.' : 'Ключ доступа не прошёл проверку.');
    }
  };

  const handleSaveSln3Config = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      window.localStorage.setItem(SLN3_BRIDGE_STORAGE_KEY, bridgeEndpoint.trim());
      if (sln3Cred.trim()) {
        window.localStorage.setItem(SLN3_CRED_STORAGE_KEY, sln3Cred.trim());
      }
    } catch {
      // Ignore storage failures
    }
    syncNativeSln3Config(sln3Cred.trim(), bridgeEndpoint.trim());
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  if (!unlocked) {
    return (
      <div className="bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#161B29] border border-[#D6B87C]/20 flex items-center justify-center text-[#E7CFA2] shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#F4EFE6]">
              {isEn ? 'Service Bay' : 'Служебный отсек'}
            </h3>
            <p className="text-xs text-[#9B9488]">
              {isEn
                ? 'Protected module. Opens only with a valid dynamic key.'
                : 'Закрытый раздел диагностики и настройки SLN-3 v3. Доступ открывается по динамическому ключу.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3">
          <input
            type="text"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder={isEn ? 'Paste dynamic key' : 'Вставьте ключ доступа'}
            aria-label={isEn ? 'Access key' : 'Ключ доступа'}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#06080E] border border-white/[0.1] text-xs font-mono text-[#F4EFE6] placeholder:text-[#5C6374] focus:outline-none focus:border-[#D6B87C]"
          />

          {errorText && <p className="text-xs text-rose-400">{errorText}</p>}

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {isEn ? 'Verify & Enter' : 'Проверить и войти'}
            </button>
            <button
              type="button"
              onClick={handleGenerateOwnerToken}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171C2A] hover:bg-[#1F2638] text-[#DFD8CA] text-xs font-medium transition-colors cursor-pointer"
            >
              {isEn ? 'Issue test key (30s)' : 'Тестовый ключ (30с)'}
            </button>
          </div>
        </form>

        {generatedToken && ttlSeconds > 0 && (
          <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs">
            <span className="text-[#9B9488]">
              {isEn ? 'Temporary key active' : 'Временный ключ активен'}
            </span>
            <span className="font-mono tabular-nums text-[#E7CFA2]">
              {ttlSeconds} {isEn ? 's' : 'с'}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-[#0C101B]/95 border border-[#D6B87C]/25 rounded-2xl p-5 space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
        <div className="flex items-center gap-2.5">
          <Unlock className="w-4 h-4 text-[#E7CFA2]" />
          <div>
            <h3 className="text-sm font-semibold text-[#F4EFE6]">
              {isEn ? 'SLN-3 Chameleon & Diagnostics' : 'SLN-3 Chameleon и маршрут'}
            </h3>
            <p className="text-xs text-[#9B9488]">
              {isEn
                ? 'Zero-signature transport selector & bridge parameters'
                : 'Выбор транспорта анти-ТСПУ и узла-моста под белые списки'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setUnlocked(false);
            setTokenInput('');
          }}
          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#171C2A] hover:bg-[#1F2638] text-[#F4EFE6] text-xs font-medium cursor-pointer"
        >
          {isEn ? 'Lock' : 'Закрыть'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {MODE_OPTIONS.map((item) => (
          <button
            key={item.mode}
            type="button"
            onClick={() => onChangeProtocolMode(item.mode)}
            className={`min-h-[52px] p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              protocolMode === item.mode
                ? 'bg-[#141A29] border-[#D6B87C]/65 text-[#F4EFE6]'
                : 'bg-[#080B12] border-white/[0.07] text-[#9B9488] hover:text-[#F4EFE6]'
            }`}
          >
            <div className="text-xs font-semibold">{item.mode}</div>
            <div className="text-[11px] text-[#8E96A8] mt-0.5">
              {isEn ? item.enDesc : item.ruDesc}
            </div>
          </button>
        ))}
      </div>

      <form onSubmit={handleSaveSln3Config} className="space-y-3 pt-2 border-t border-white/[0.07]">
        <div>
          <label className="block text-xs font-medium text-[#DFD8CA] mb-1">
            {isEn ? 'SLN-3 Peer Credential (id:64hex or host:port|id:hex)' : 'Ключ SLN-3 v3 (id:64hex или host:port|id:64hex)'}
          </label>
          <input
            type="password"
            value={sln3Cred}
            onChange={(e) => setSln3Cred(e.target.value)}
            placeholder="1:a4f2... (из /etc/sln3/peers.conf)"
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#06080E] border border-white/[0.1] text-xs font-mono text-[#F4EFE6] placeholder:text-[#5C6374] focus:outline-none focus:border-[#D6B87C]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#DFD8CA] mb-1">
            {isEn ? 'Optional RF Bridge / TURN Relay Endpoint (ip:port)' : 'РФ-мост / Bridge узел (ip:port, опционально для белых списков)'}
          </label>
          <input
            type="text"
            value={bridgeEndpoint}
            onChange={(e) => setBridgeEndpoint(e.target.value)}
            placeholder="Например: 89.208.x.x:9443"
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#06080E] border border-white/[0.1] text-xs font-mono text-[#F4EFE6] placeholder:text-[#5C6374] focus:outline-none focus:border-[#D6B87C]"
          />
        </div>

        <button
          type="submit"
          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#182034] hover:bg-[#222C46] border border-[#D6B87C]/35 text-[#E7CFA2] text-xs font-semibold transition-colors cursor-pointer"
        >
          {savedNotice ? <Check className="w-4 h-4" /> : null}
          {savedNotice
            ? isEn
              ? 'SLN-3 Parameters Saved'
              : 'Параметры SLN-3 сохранены'
            : isEn
              ? 'Save SLN-3 Channel Parameters'
              : 'Применить параметры SLN-3'}
        </button>
      </form>

      <div className="flex items-center justify-between text-xs pt-2 border-t border-white/[0.06] text-[#A8A095]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#E7CFA2]" />
          {isEn ? 'Native SLN-3 JNI core' : 'Нативное ядро SLN-3 (Chameleon)'}
        </span>
        <span className="font-mono text-[#E7CFA2]">
          {sln3NativeReady ? 'READY' : 'AUTO-FALLBACK'}
        </span>
      </div>
    </div>
  );
}
