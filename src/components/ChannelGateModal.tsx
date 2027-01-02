import React from 'react';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, Send, ShieldCheck, X } from 'lucide-react';
import type { AppLanguage } from '../types/piligrim';
import type { ChannelGateState } from '../services/piligrimNative';
import { isSafeTelegramUrl, openSafeTelegramUrl } from '../services/piligrimNative';

interface ChannelGateModalProps {
  open: boolean;
  lang: AppLanguage;
  gate: ChannelGateState;
  loading: boolean;
  checking: boolean;
  feedbackText: string | null;
  onClose: () => void;
  onVerify: () => void;
  onRequestNewLink: () => void;
}

export function ChannelGateModal({
  open,
  lang,
  gate,
  loading,
  checking,
  feedbackText,
  onClose,
  onVerify,
  onRequestNewLink,
}: ChannelGateModalProps) {
  if (!open) return null;
  const isEn = lang === 'en';
  const channelValid = isSafeTelegramUrl(gate.channelUrl);
  const botValid = isSafeTelegramUrl(gate.botDeepLink);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'One-time Telegram channel check' : 'Разовая проверка подписки'}
    >
      <div className="w-full sm:max-w-md bg-[#0A0D16] border border-[#D6B87C]/35 rounded-t-3xl sm:rounded-3xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#D6B87C]/15 border border-[#D6B87C]/35 flex items-center justify-center text-[#E7CFA2] shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-luxury text-xl font-semibold text-[#F4EFE6]">
                {isEn ? 'One step before connecting' : 'Один шаг перед подключением'}
              </h2>
              <p className="text-[11px] text-[#9E978B]">
                {isEn ? 'One-time check · No spam' : 'Разовая проверка · Без спама'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F4EFE6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#CFC7B7] leading-relaxed">
          {isEn
            ? 'No monthly fees or ads. Subscribe to our Telegram channel once to unlock VPN permanently — this dialog will never appear again. Inside the channel there is an optional link to support the servers once.'
            : 'Без ежемесячной подписки и рекламы. Подпишитесь один раз на наш Telegram-канал — проверка разовая, больше это окно не появится. В канале также есть ссылка, если захотите один раз поддержать серверы.'}
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={!channelValid}
            onClick={() => openSafeTelegramUrl(gate.channelUrl)}
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#151B2A] hover:bg-[#1C2438] disabled:opacity-50 border border-white/[0.1] text-[#F4EFE6] text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#D6B87C]/20 text-[#E7CFA2] text-xs font-semibold inline-flex items-center justify-center">
                1
              </span>
              {isEn ? 'Subscribe to Telegram channel' : 'Подписаться на канал'}
            </span>
            <ExternalLink className="w-4 h-4 text-[#E7CFA2] shrink-0" />
          </button>

          <button
            type="button"
            disabled={loading || !botValid}
            onClick={() => {
              if (botValid) {
                openSafeTelegramUrl(gate.botDeepLink);
              } else {
                onRequestNewLink();
              }
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#151B2A] hover:bg-[#1C2438] disabled:opacity-50 border border-white/[0.1] text-[#F4EFE6] text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#D6B87C]/20 text-[#E7CFA2] text-xs font-semibold inline-flex items-center justify-center">
                2
              </span>
              {loading
                ? isEn
                  ? 'Preparing confirmation link...'
                  : 'Готовим ссылку подтверждения...'
                : isEn
                  ? 'Confirm via Telegram bot'
                  : 'Подтвердить в боте'}
            </span>
            {loading ? (
              <Loader2 className="w-4 h-4 text-[#E7CFA2] animate-spin shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#E7CFA2] shrink-0" />
            )}
          </button>
        </div>

        {feedbackText && (
          <div className="rounded-xl bg-[#161A26] border border-[#D6B87C]/25 px-3.5 py-2.5 text-xs text-[#E7CFA2] leading-relaxed">
            {feedbackText}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRequestNewLink}
            disabled={loading || checking}
            aria-label={isEn ? 'Refresh link' : 'Обновить ссылку'}
            className="min-h-[46px] w-[46px] rounded-xl bg-[#161B29] hover:bg-[#1D2436] disabled:opacity-50 text-[#C8C1B4] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onVerify}
            disabled={checking || loading}
            className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-60 text-[#090B10] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {checking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            <span>{isEn ? 'I subscribed — check & connect' : 'Я подписался — проверить'}</span>
          </button>
        </div>

        <p className="text-[11px] text-[#7E7A72] text-center leading-snug">
          {isEn
            ? `First ${gate.founderLimit} early users keep free permanent access without this step.`
            : `Первые ${gate.founderLimit} пользователей навсегда остаются на бесплатном доступе без этой проверки.`}
        </p>
      </div>
    </div>
  );
}
