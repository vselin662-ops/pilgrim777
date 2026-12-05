import { useState } from 'react';
import {
  Download,
  HeartHandshake,
  Lock,
  MessageCircle,
  Pause,
  Play,
  User,
  X,
} from 'lucide-react';
import type { WorshipRelease } from '../../types/messenger';

interface ReleaseAuthorModalProps {
  release: WorshipRelease | null;
  currentUserId: string;
  isPlaying: boolean;
  hasAuthorReplied: boolean;
  onTogglePlay: (release: WorshipRelease) => void;
  onSupportProjectRub: (releaseId: string, amountRub: number) => void;
  onMessageAuthor: (release: WorshipRelease) => void;
  onClose: () => void;
}

export function ReleaseAuthorModal({
  release,
  currentUserId,
  isPlaying,
  hasAuthorReplied,
  onTogglePlay,
  onSupportProjectRub,
  onMessageAuthor,
  onClose,
}: ReleaseAuthorModalProps) {
  const [supportAmount, setSupportAmount] = useState(300);
  const [supportSentText, setSupportSentText] = useState<string | null>(null);

  if (!release) return null;

  const isMyOwnRelease = release.authorId === currentUserId;
  const canDownload = isMyOwnRelease || hasAuthorReplied;

  const handleDonate = () => {
    const clean = Math.max(50, supportAmount);
    onSupportProjectRub(release.id, clean);
    setSupportSentText(`Пожертвование ${clean.toLocaleString('ru-RU')} ₽ отправлено автору проекта.`);
    window.setTimeout(() => setSupportSentText(null), 3000);
  };

  const handleDownloadMp3 = () => {
    if (!canDownload || !release.audioDataUrl) return;
    const a = document.createElement('a');
    a.href = release.audioDataUrl;
    a.download = release.fileName || `${release.title}.mp3`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Релиз служения прославления"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#0D1017] border border-white/[0.1] rounded-t-3xl sm:rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Author Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full p-[1.5px] bg-gradient-to-br from-[#E5C158] to-[#7A6126] shrink-0">
              <div className="w-full h-full rounded-full bg-[#111520] overflow-hidden flex items-center justify-center">
                {release.authorAvatarUrl ? (
                  <img
                    src={release.authorAvatarUrl}
                    alt={release.authorName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <User className="w-6 h-6 text-[#C9A84C]" />
                )}
              </div>
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-[#F5F2EB] truncate">
                {release.authorName}
              </h2>
              <p className="text-xs text-[#C9A84C] truncate">
                Служение прославления · {release.churchName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно релиза"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Track Card & Playback */}
        <div className="bg-[#121622] border border-white/[0.07] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => onTogglePlay(release)}
              aria-label={isPlaying ? 'Пауза' : 'Слушать'}
              className="w-11 h-11 rounded-full bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold text-[#F5F2EB] truncate">
                {release.title}
              </div>
              <div className="text-xs text-[#8C8881]">
                {release.keyLabel ? `${release.keyLabel} · ` : ''}
                {release.durationLabel}
              </div>
            </div>
          </div>

          {release.description && (
            <p className="text-xs text-[#B5AFA3] leading-relaxed">
              {release.description}
            </p>
          )}
        </div>

        {/* Support Author Project in Rubles */}
        <div className="bg-[#121622] border border-white/[0.07] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#C9A84C] inline-flex items-center gap-1.5">
              <HeartHandshake className="w-4 h-4" />
              Поддержать проект и служение
            </span>
            <span className="text-[#8C8881] tabular-nums">
              Собрано: {release.donationsRubTotal.toLocaleString('ru-RU')} ₽
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {[100, 300, 500, 1000].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setSupportAmount(val)}
                className={`min-h-[38px] rounded-lg text-xs font-medium tabular-nums cursor-pointer border ${
                  supportAmount === val
                    ? 'bg-[#D4AF37]/16 border-[#D4AF37]/60 text-[#E5C158]'
                    : 'bg-[#0B0E16] border-white/[0.08] text-[#DFD8CA]'
                }`}
              >
                {val} ₽
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDonate}
            className="w-full min-h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold cursor-pointer transition-colors"
          >
            Пожертвовать {supportAmount.toLocaleString('ru-RU')} ₽
          </button>

          {supportSentText && <p className="text-xs text-[#E5C158]">{supportSentText}</p>}
        </div>

        {/* DM Author + Gated MP3 Download */}
        <div className="space-y-2.5">
          {!isMyOwnRelease && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onMessageAuthor(release);
              }}
              className="w-full min-h-[44px] rounded-xl border border-[#D4AF37]/45 hover:bg-[#D4AF37]/10 text-[#E5C158] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Написать автору лично</span>
            </button>
          )}

          <button
            type="button"
            disabled={!canDownload}
            onClick={handleDownloadMp3}
            className={`w-full min-h-[44px] rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
              canDownload
                ? 'border border-white/[0.14] hover:border-[#D4AF37]/50 text-[#F5F2EB] cursor-pointer'
                : 'bg-[#121622] border border-white/[0.06] text-[#7E7A72] cursor-not-allowed'
            }`}
          >
            {canDownload ? (
              <Download className="w-4 h-4 text-[#C9A84C]" />
            ) : (
              <Lock className="w-4 h-4 text-[#7E7A72]" />
            )}
            <span>
              {canDownload
                ? 'Скачать MP3 себе'
                : 'Скачать MP3 (откроется после ответа автора)'}
            </span>
          </button>

          {!canDownload && (
            <p className="text-[11px] text-[#8C8881] text-center leading-relaxed">
              Напишите {release.authorName} в личных сообщениях — как только автор ответит, откроется скачивание аудиофайла.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
