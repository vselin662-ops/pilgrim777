import { useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Compass,
  Loader2,
  Mic,
  MicOff,
  Wand2,
  X,
} from 'lucide-react';
import {
  getModelById,
  type InstantMentorTip,
} from '../../data/aggregatorModels';
import type { MentorAdvice } from '../../services/aggregatorMentorService';
import type { FilmAspectRatio } from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { useVoiceDictation } from '../../utils/studioVoice';

export interface MentorMessage {
  id: string;
  role: 'user' | 'mentor';
  text: string;
  advice?: MentorAdvice;
  error?: boolean;
}

interface AiMentorRailProps {
  lang: AppLanguage;
  activeStage: number;
  tip: InstantMentorTip;
  messages: MentorMessage[];
  busy: boolean;
  onClose: () => void;
  onAskMentor: (question: string) => void;
  onApplyPrompt: (prompt: string) => void;
  onSwitchModel: (modelId: string) => void;
  onSetRatio: (ratio: FilmAspectRatio) => void;
  onTriggerUpload: () => void;
  onTriggerGenerate: () => void;
  onClearHistory: () => void;
}

const STAGE_LABELS = {
  ru: ['Идея', 'Модель', 'Кадр', 'Итог'],
  en: ['Idea', 'Model', 'Frame', 'Result'],
};

export function AiMentorRail({
  lang,
  activeStage,
  tip,
  messages,
  busy,
  onClose,
  onAskMentor,
  onApplyPrompt,
  onSwitchModel,
  onSetRatio,
  onTriggerUpload,
  onTriggerGenerate,
  onClearHistory,
}: AiMentorRailProps) {
  const isEn = lang === 'en';
  const [draft, setDraft] = useState('');

  const voice = useVoiceDictation(lang, (chunk) => {
    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
  });

  const latestAdvice = [...messages].reverse().find((m) => m.role === 'mentor' && m.advice)?.advice;
  const activeTipStage = latestAdvice?.stageNumber ?? tip.stageNumber ?? activeStage;
  const stageNames = isEn ? STAGE_LABELS.en : STAGE_LABELS.ru;

  const submitQuestion = (raw?: string) => {
    const q = (raw ?? draft).trim();
    if (busy) return;
    voice.stop();
    setDraft('');
    onAskMentor(q);
  };

  const handleTipAction = () => {
    switch (tip.nextActionKind) {
      case 'upload_frame':
        onTriggerUpload();
        onClose();
        break;
      case 'generate':
        onTriggerGenerate();
        onClose();
        break;
      case 'apply_prompt':
      default:
        submitQuestion(
          isEn
            ? 'Improve my current prompt concisely: clear light, lens, and one smooth camera move.'
            : 'Усиль текущий промпт коротко: свет, оптика и одно плавное движение камеры.'
        );
        break;
    }
  };

  return (
    <aside
      aria-label={isEn ? 'AI Mentor' : 'Наставник'}
      className="flex flex-col bg-[#0B0E14] border-t lg:border-t-0 lg:border-l border-white/[0.08] rounded-t-3xl lg:rounded-none overflow-hidden max-h-[82dvh] lg:max-h-none lg:h-full w-full"
    >
      {/* Mobile handle */}
      <div className="pt-2.5 pb-0.5 flex justify-center lg:hidden shrink-0">
        <span className="w-9 h-1 rounded-full bg-white/[0.16]" />
      </div>

      {/* Calm flat header */}
      <div className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-white/[0.06] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-[#D6B87C] shrink-0" />
          <h2 className="text-sm font-medium text-[#F4EFE6] truncate">
            {isEn ? 'Mentor' : 'Наставник'}
          </h2>
          <span className="text-xs text-[#7E7A72] font-mono tabular-nums">
            {stageNames[Math.max(0, Math.min(3, activeTipStage - 1))]}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="min-h-[34px] px-2.5 text-xs text-[#8F897F] hover:text-[#F4EFE6] whitespace-nowrap cursor-pointer transition-colors"
            >
              {isEn ? 'Clear' : 'Сброс'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/[0.06] text-[#9B9488] hover:text-[#F4EFE6] inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 min-h-[180px]">
        {messages.length === 0 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#D6B87C]">
                {tip.stageTitle}
              </div>
              <p className="text-sm text-[#DFD8CA] leading-relaxed">
                {tip.guidance}
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleTipAction}
              className="min-h-[40px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] disabled:opacity-50 text-xs font-medium text-[#F4EFE6] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5 text-[#D6B87C] shrink-0" />
              <span>{tip.nextActionLabel}</span>
            </button>

            {!busy && tip.quickReplies.length > 0 && (
              <div className="pt-3 border-t border-white/[0.06] space-y-0.5">
                {tip.quickReplies.map((reply) => (
                  <button
                    key={reply}
                    type="button"
                    onClick={() => submitQuestion(reply)}
                    className="w-full min-h-[42px] px-2 -mx-2 rounded-lg hover:bg-white/[0.04] text-left text-[13px] text-[#C8C1B4] hover:text-[#FFF8EB] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <span className="truncate">{reply}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#6E6A63] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.length > 0 && (
          <div className="space-y-5">
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl bg-white/[0.07] px-3.5 py-2.5 text-[13px] text-[#F4EFE6] leading-relaxed">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              const suggestedModel = msg.advice?.recommendedModelId
                ? getModelById(msg.advice.recommendedModelId)
                : undefined;

              return (
                <div
                  key={msg.id}
                  className={`space-y-3 text-[13px] leading-relaxed ${
                    msg.error ? 'text-rose-300' : 'text-[#DFD8CA]'
                  }`}
                >
                  <p>{msg.advice ? msg.advice.guidance : msg.text}</p>

                  {msg.advice?.improvedPrompt && (
                    <div className="rounded-xl bg-white/[0.04] p-3.5 space-y-2.5">
                      <p className="text-[13px] text-[#FFF8EB] leading-relaxed">
                        {msg.advice.improvedPrompt}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyPrompt(msg.advice!.improvedPrompt);
                          onClose();
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Use prompt' : 'Подставить'}</span>
                      </button>
                    </div>
                  )}

                  {(suggestedModel ||
                    (msg.advice?.nextActionKind === 'set_ratio' && msg.advice.suggestedRatio)) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {suggestedModel && (
                        <button
                          type="button"
                          onClick={() => {
                            onSwitchModel(suggestedModel.id);
                            onClose();
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <span>{suggestedModel.name}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      {msg.advice?.nextActionKind === 'set_ratio' && msg.advice.suggestedRatio && (
                        <button
                          type="button"
                          onClick={() => {
                            onSetRatio(msg.advice!.suggestedRatio!);
                            onClose();
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs text-[#E7CFA2] cursor-pointer whitespace-nowrap transition-colors"
                        >
                          {msg.advice.suggestedRatio}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {busy && (
          <div className="flex items-center gap-2 text-xs text-[#9B9488]">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{isEn ? 'Thinking…' : 'Думаю…'}</span>
          </div>
        )}
      </div>

      {/* Quiet bottom input */}
      <div className="px-4 py-3 border-t border-white/[0.06] pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
        {voice.isListening && voice.interimText && (
          <div className="text-[11px] text-[#D6B87C] italic px-1 pb-1.5 truncate">
            {voice.interimText}…
          </div>
        )}
        {voice.error && (
          <div className="text-[11px] text-rose-300 px-1 pb-1.5">{voice.error}</div>
        )}
        <div className="flex items-center gap-1.5 rounded-2xl bg-[#131720] px-2 py-1.5">
          <button
            type="button"
            onClick={voice.toggle}
            aria-label={isEn ? 'Dictate' : 'Голосом'}
            aria-pressed={voice.isListening}
            className={`min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              voice.isListening
                ? 'bg-[#C94A4A] text-white'
                : 'text-[#9B9488] hover:text-[#F4EFE6] hover:bg-white/[0.06]'
            }`}
          >
            {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submitQuestion();
              }
            }}
            placeholder={isEn ? 'Ask Mentor…' : 'Спросить наставника…'}
            className="flex-1 min-h-[38px] bg-transparent text-[13px] text-[#F4EFE6] placeholder:text-[#6E6A63] outline-none min-w-0 px-1"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => submitQuestion()}
            aria-label={isEn ? 'Send' : 'Отправить'}
            className="min-h-[36px] min-w-[36px] rounded-full bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-40 text-[#080A0F] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
