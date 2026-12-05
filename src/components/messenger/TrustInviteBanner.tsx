import { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Lock,
  MessageSquarePlus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { MessengerMember, TrustStatus } from '../../types/messenger';

interface TrustInviteBannerProps {
  myUserId: string;
  myTrustStatus: TrustStatus;
  pendingInvitees: MessengerMember[];
  inviteOpen: boolean;
  onCloseInviteModal: () => void;
  onStartDirectActivation: (member: MessengerMember) => void;
  onBlockForever: (memberId: string) => void;
}

export function TrustInviteBanner({
  myUserId,
  myTrustStatus,
  pendingInvitees,
  inviteOpen,
  onCloseInviteModal,
  onStartDirectActivation,
  onBlockForever,
}: TrustInviteBannerProps) {
  const [copied, setCopied] = useState(false);

  const inviteUrl = `pilgrim://invite/${myUserId}`;

  const qrMatrix = useMemo(() => {
    const size = 13;
    const cells: boolean[] = [];
    let seed = 0;
    for (let i = 0; i < inviteUrl.length; i++) {
      seed = (seed * 37 + inviteUrl.charCodeAt(i)) % 104729;
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const corner =
          (r < 4 && c < 4) || (r < 4 && c >= size - 4) || (r >= size - 4 && c < 4);
        if (corner) {
          const border =
            r === 0 ||
            c === 0 ||
            r === 3 ||
            c === 3 ||
            r === size - 1 ||
            c === size - 1 ||
            r === size - 4 ||
            c === size - 4;
          const center =
            (r >= 1 && r <= 2 && c >= 1 && c <= 2) ||
            (r >= 1 && r <= 2 && c >= size - 3 && c <= size - 2) ||
            (r >= size - 3 && r <= size - 2 && c >= 1 && c <= 2);
          cells.push(border || center);
        } else {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          cells.push((seed >> 16) % 2 === 0);
        }
      }
    }
    return { size, cells };
  }, [inviteUrl]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
      {myTrustStatus === 'PENDING_TRUST' && (
        <div className="bg-[#0E121B] border border-white/[0.08] rounded-xl p-3.5 flex items-start gap-3">
          <Lock className="w-4 h-4 text-[#C9A84C] shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-semibold text-[#F5F2EB]">
              Ожидание поручительства (PENDING_TRUST)
            </div>
            <p className="text-xs text-[#8C8881] leading-relaxed">
              Доступ к общим чатам откроется после первого личного сообщения от пригласившего вас участника.
            </p>
          </div>
        </div>
      )}

      {pendingInvitees.map((guest) => (
        <div
          key={guest.userId}
          className="bg-[#0E121B] border border-white/[0.08] rounded-xl p-4 space-y-3"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-[#C9A84C] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#C9A84C]">
                  Поручительство за новичка
                </span>
                <span className="font-mono text-[11px] text-[#8C8881]">{guest.userId}</span>
              </div>
              <p className="text-xs text-[#DFD8CA] leading-relaxed">
                По вашему приглашению пришёл{' '}
                <span className="font-semibold text-[#F5F2EB]">
                  {guest.firstName} {guest.lastName}
                </span>
                . Напишите личное сообщение для активации аккаунта.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onStartDirectActivation(guest)}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
              <span>Написать и активировать</span>
            </button>
            <button
              type="button"
              onClick={() => onBlockForever(guest.userId)}
              className="min-h-[40px] px-3 rounded-xl border border-rose-500/30 hover:bg-rose-950/40 text-xs font-medium text-rose-300 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Ban className="w-3.5 h-3.5 shrink-0" />
              <span>Заблокировать</span>
            </button>
          </div>
        </div>
      ))}

      {inviteOpen && (
        <div
          className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Пригласить в общину Пилигрим"
          onClick={onCloseInviteModal}
        >
          <div
            className="w-full sm:max-w-md bg-[#0D1017] border border-white/[0.1] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
              <div className="flex items-center gap-3">
                <QrCode className="w-5 h-5 text-[#C9A84C] shrink-0" />
                <div>
                  <h2 className="text-lg font-semibold text-[#F5F2EB]">
                    Приглашение по QR
                  </h2>
                  <p className="text-xs text-[#8C8881]">
                    Активация вашим первым личным сообщением
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseInviteModal}
                aria-label="Закрыть окно приглашения"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-4 py-2">
              <div className="p-3.5 rounded-2xl bg-[#F5F2EB]">
                <div
                  className="grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${qrMatrix.size}, minmax(0, 1fr))` }}
                >
                  {qrMatrix.cells.map((filled, idx) => (
                    <span
                      key={idx}
                      className={`w-2.5 h-2.5 rounded-[2px] ${filled ? 'bg-[#080A0F]' : 'bg-transparent'}`}
                    />
                  ))}
                </div>
              </div>

              <div className="w-full space-y-2.5 text-center">
                <div className="text-xs text-[#DFD8CA] font-mono break-all bg-[#131723] rounded-xl px-3 py-2.5">
                  {inviteUrl}
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Ссылка скопирована' : 'Скопировать приглашение'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-xs text-[#8C8881] leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#C9A84C] shrink-0 mt-0.5" />
              <span>
                Новый участник получит статус <span className="text-[#DFD8CA]">PENDING_TRUST</span> и сможет писать в общие группы после вашего первого сообщения ему.
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
