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
  const isApproved =
    request.resolvedStatus === 'approved' || request.approvals >= request.requiredVotes;
  const isRejected = request.resolvedStatus === 'rejected';

  return (
    <div className="rounded-2xl bg-[#10141E] border border-white/[0.08] p-4 space-y-3 max-w-md mx-auto">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-full p-[1px] bg-gradient-to-br from-[#E5C158] to-[#7A6126] shrink-0">
          <div className="w-full h-full rounded-full bg-[#080A0F] flex items-center justify-center overflow-hidden">
            {request.applicantAvatar ? (
              <img
                src={request.applicantAvatar}
                alt={request.applicantName}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <User className="w-4 h-4 text-[#C9A84C]" />
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#C9A84C]">
              Соборное одобрение
            </span>
            {isApproved && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5C158]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Гость чата
              </span>
            )}
          </div>

          <p className="text-sm text-[#F5F2EB] leading-snug">
            <span className="font-semibold">{request.applicantName}</span> из служения{' '}
            <span className="text-[#C9A84C]">«{request.applicantMinistryTitle}»</span> просит разрешение войти в чат
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#8C8881]">Кворум совета</span>
          <span className="font-mono font-semibold text-[#C9A84C] tabular-nums">
            {Math.min(request.approvals, request.requiredVotes)} / {request.requiredVotes}
          </span>
        </div>
        <div className="h-[3px] rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full bg-[#D4AF37] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {isApproved ? (
        <div className="text-xs text-[#C9A84C] border-l-2 border-[#D4AF37] pl-3 py-0.5">
          Кворум достигнут ({request.requiredVotes} / {request.requiredVotes}). Участник добавлен с бейджем «Гость чата».
        </div>
      ) : isRejected ? (
        <div className="text-xs text-rose-300 border-l-2 border-rose-500 pl-3 py-0.5">
          Заявка отклонена советом служения.
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            disabled={Boolean(request.myVote)}
            onClick={() => onVote(request.id, 'approve')}
            className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap border ${
              request.myVote === 'approve'
                ? 'bg-[#D4AF37] text-[#080A0F] border-[#D4AF37]'
                : 'bg-transparent hover:bg-[#D4AF37]/12 border-[#D4AF37]/45 text-[#E5C158] disabled:opacity-50'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{request.myVote === 'approve' ? 'Одобрено' : 'Одобрить'}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(request.myVote)}
            onClick={() => onVote(request.id, 'reject')}
            className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap border ${
              request.myVote === 'reject'
                ? 'bg-rose-900/40 text-rose-200 border-rose-500/40'
                : 'bg-transparent hover:bg-white/[0.04] border-white/[0.1] text-[#B5AFA3] disabled:opacity-50'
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
