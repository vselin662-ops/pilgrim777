import { Check, ShieldCheck, User, X } from 'lucide-react';
import type { QuorumVoteRequest } from '../../types/messenger';

interface QuorumVoteCardProps {
  request: QuorumVoteRequest;
  onVote: (requestId: string, decision: 'approve' | 'reject') => void;
}

export function QuorumVoteCard({ request, onVote }: QuorumVoteCardProps) {
  const progressPct = Math.min(
    100,
    Math.round((request.approvals / Math.max(1, request.requiredVotes)) * 100)
  );
  const isApproved = request.resolvedStatus === 'approved' || request.approvals >= request.requiredVotes;
  const isRejected = request.resolvedStatus === 'rejected';

  return (
    <div className="rounded-2xl bg-[#12141C] border border-[#D4AF37]/30 p-4 space-y-3 max-w-md mx-auto">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] to-[#8C6D23] shrink-0">
          <div className="w-full h-full rounded-full bg-[#0A0B0E] flex items-center justify-center overflow-hidden">
            {request.applicantAvatar ? (
              <img
                src={request.applicantAvatar}
                alt={request.applicantName}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <User className="w-5 h-5 text-[#D4AF37]" />
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D4AF37]">
              Соборное одобрение
            </span>
            {isApproved && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[11px] font-semibold text-[#E5C158]">
                <ShieldCheck className="w-3 h-3" />
                Гость чата
              </span>
            )}
          </div>

          <p className="text-sm text-[#F5F2EB] leading-snug">
            <span className="font-semibold">{request.applicantName}</span> из служения{' '}
            <span className="text-[#E5C158] font-medium">«{request.applicantMinistryTitle}»</span>{' '}
            просит разрешение войти в чат
          </p>
        </div>
      </div>

      {/* Progress bar X / 10 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#A8A095]">Кворум совета</span>
          <span className="font-mono font-semibold text-[#E5C158] tabular-nums">
            {Math.min(request.approvals, request.requiredVotes)} / {request.requiredVotes}
          </span>
        </div>
        <div className="h-2 rounded-full bg-[#0A0B0E] border border-white/[0.06] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#D4AF37] to-[#E5C158] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {isApproved ? (
        <div className="text-xs text-[#E5C158] bg-[#D4AF37]/10 border border-[#D4AF37]/25 rounded-xl px-3 py-2">
          Кворум достигнут ({request.requiredVotes} / {request.requiredVotes}). Участник добавлен в совет с золотым бейджем «Гость чата».
        </div>
      ) : isRejected ? (
        <div className="text-xs text-rose-300 bg-rose-950/30 border border-rose-500/25 rounded-xl px-3 py-2">
          Заявка отклонена советом служения.
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            disabled={Boolean(request.myVote)}
            onClick={() => onVote(request.id, 'approve')}
            className={`flex-1 min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              request.myVote === 'approve'
                ? 'bg-[#D4AF37] text-[#0A0B0E]'
                : 'bg-[#D4AF37]/18 hover:bg-[#D4AF37]/30 border border-[#D4AF37]/40 text-[#E5C158] disabled:opacity-50'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{request.myVote === 'approve' ? 'Вы одобрили' : 'Одобрить'}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(request.myVote)}
            onClick={() => onVote(request.id, 'reject')}
            className={`flex-1 min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              request.myVote === 'reject'
                ? 'bg-rose-900/50 text-rose-200 border border-rose-500/40'
                : 'bg-[#191C26] hover:bg-[#232735] border border-white/[0.08] text-[#CFC7B7] disabled:opacity-50'
            }`}
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>Отклонить</span>
          </button>
        </div>
      )}
    </div>
  );
}
