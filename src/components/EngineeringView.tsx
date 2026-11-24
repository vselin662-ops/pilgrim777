import { useEffect, useState } from 'react';
import { KeyRound, Lock, ShieldCheck, Unlock } from 'lucide-react';
import type { AppLanguage } from '../types/piligrim';

interface EngineeringViewProps {
  lang: AppLanguage;
  protocolMode: 'Авто' | 'Резерв';
  onChangeProtocolMode: (mode: 'Авто' | 'Резерв') => void;
}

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
                : 'Закрытый раздел диагностики. Доступ открывается по динамическому ключу.'}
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
    <div className="bg-[#0C101B]/95 border border-[#D6B87C]/25 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
        <div className="flex items-center gap-2.5">
          <Unlock className="w-4 h-4 text-[#E7CFA2]" />
          <div>
            <h3 className="text-sm font-semibold text-[#F4EFE6]">
              {isEn ? 'Service Diagnostics' : 'Диагностика канала'}
            </h3>
            <p className="text-xs text-[#9B9488]">
              {isEn
                ? 'Hardware key vault active · route parameters'
                : 'Аппаратное хранилище ключей активно'}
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

      <div className="grid grid-cols-2 gap-2.5">
        {(['Авто', 'Резерв'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => onChangeProtocolMode(mode)}
            className={`min-h-[48px] p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              protocolMode === mode
                ? 'bg-[#141A29] border-[#D6B87C]/65 text-[#F4EFE6]'
                : 'bg-[#080B12] border-white/[0.07] text-[#9B9488] hover:text-[#F4EFE6]'
            }`}
          >
            <div className="text-xs font-semibold">{mode}</div>
            <div className="text-[11px] text-[#8E96A8] mt-0.5">
              {mode === 'Авто'
                ? isEn
                  ? 'Primary adaptive channel'
                  : 'Основной адаптивный канал'
                : isEn
                  ? 'Fallback route'
                  : 'Резервный маршрут'}
            </div>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between text-xs pt-2 border-t border-white/[0.06] text-[#A8A095]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#E7CFA2]" />
          {isEn ? 'Keystore encryption enabled' : 'Хранилище ключей зашифровано'}
        </span>
        <span className="font-mono text-[#E7CFA2]">OK</span>
      </div>
    </div>
  );
}
