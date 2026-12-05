import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronRight,
  Clock,
  MapPin,
  Music,
  Pause,
  Play,
  Plus,
  Radio,
  Users,
  X,
} from 'lucide-react';
import { STREAM_GIFTS } from '../../data/messengerData';
import type {
  BelieverProfile,
  CuratorConference,
  CuratorStream,
  StreamGift,
  WorshipRelease,
} from '../../types/messenger';

interface ChurchCuratorFeedProps {
  profile: BelieverProfile;
  churchName: string;
  releases: WorshipRelease[];
  streams: CuratorStream[];
  conferences: CuratorConference[];
  playingReleaseId: string | null;
  playProgressSec: number;
  playDurationSec: number;
  onTogglePlayRelease: (release: WorshipRelease) => void;
  onOpenUploadModal: () => void;
  onOpenReleaseAuthor: (release: WorshipRelease) => void;
  onModerateRelease: (releaseId: string, decision: 'approved' | 'rejected') => void;
  onCreateConference: (conf: CuratorConference) => void;
  onToggleConferenceGoing: (confId: string) => void;
  onCreateStream: (stream: CuratorStream) => void;
}

function StreamGiftSvg({ giftId }: { giftId: StreamGift['id'] }) {
  switch (giftId) {
    case 'lamp':
      return (
        <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" aria-hidden="true">
          <path d="M16 5C17.5 8 18 10 16 12C14 10 14.5 8 16 5Z" fill="#FFF3D6" />
          <path d="M9 18H23L26 15C26 20 23 23 18 23H12C9 23 7 20 9 18Z" stroke="#C9A84C" strokeWidth="1.5" />
          <path d="M12 26H20" stroke="#C9A84C" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'myrrh':
      return (
        <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" aria-hidden="true">
          <path d="M13 6H19V10L23 15V25H9V15L13 10V6Z" stroke="#C9A84C" strokeWidth="1.5" fill="#131722" />
          <path d="M12 19H20" stroke="#C9A84C" strokeWidth="1.3" />
        </svg>
      );
    case 'bread':
      return (
        <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" aria-hidden="true">
          <path d="M6 21C6 15.5 10.5 12 16 12C21.5 12 26 15.5 26 21C26 24 23 25 16 25C9 25 6 24 6 21Z" stroke="#C9A84C" strokeWidth="1.5" fill="#1A1712" />
          <path d="M12 15L14 19M17 15L19 19" stroke="#C9A84C" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'cornerstone':
      return (
        <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" aria-hidden="true">
          <polygon points="16,4 27,10 27,22 16,28 5,22 5,10" stroke="#C9A84C" strokeWidth="1.5" fill="#131722" />
          <path d="M16 11V21M11 16H21" stroke="#FFF3D6" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ChurchCuratorFeed({
  profile,
  churchName,
  releases,
  streams,
  conferences,
  playingReleaseId,
  playProgressSec,
  playDurationSec,
  onTogglePlayRelease,
  onOpenUploadModal,
  onOpenReleaseAuthor,
  onModerateRelease,
  onCreateConference,
  onToggleConferenceGoing,
  onCreateStream,
}: ChurchCuratorFeedProps) {
  const [section, setSection] = useState<'worship' | 'streams' | 'conferences'>('worship');
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [giftLog, setGiftLog] = useState<
    Array<{ id: string; sender: string; giftTitle: string; amountRub: number }>
  >([]);
  const [giftFeedback, setGiftFeedback] = useState<string | null>(null);

  // Admin / Media creation forms
  const [showNewConfForm, setShowNewConfForm] = useState(false);
  const [confTitle, setConfTitle] = useState('');
  const [confDate, setConfDate] = useState('');
  const [confCity, setConfCity] = useState('');
  const [confVenue, setConfVenue] = useState('');

  const [showNewStreamForm, setShowNewStreamForm] = useState(false);
  const [streamTitle, setStreamTitle] = useState('');
  const [streamTopic, setStreamTopic] = useState('');

  const isWorshipMinister = profile.ministryId === 'worship';
  const canModerate = profile.ministryId === 'pastoral' || profile.ministryId === 'administrative';
  const canAnnounce =
    profile.ministryId === 'pastoral' ||
    profile.ministryId === 'administrative' ||
    profile.ministryId === 'media_tech';

  const approvedReleases = releases.filter((r) => r.status === 'approved');
  const pendingModeration = releases.filter((r) => r.status === 'pending_moderation');
  const myPendingReleases = releases.filter(
    (r) => r.authorId === profile.userId && r.status !== 'approved'
  );

  const activeStream =
    streams.find((s) => s.id === activeStreamId) ?? streams[0] ?? null;

  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleSendStreamGift = (gift: StreamGift) => {
    setGiftFeedback(
      `Пожертвование «${gift.title}» (${gift.amountRub.toLocaleString('ru-RU')} ₽) отправлено в поддержку служения.`
    );
    setGiftLog((prev) => [
      {
        id: `g-${Date.now()}`,
        sender: `${profile.firstName} ${profile.lastName}`,
        giftTitle: gift.title,
        amountRub: gift.amountRub,
      },
      ...prev.slice(0, 5),
    ]);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setGiftFeedback(null), 2800);
  };

  const handleAddConf = () => {
    if (!confTitle.trim() || !confCity.trim()) return;
    onCreateConference({
      id: `conf-${Date.now().toString(36)}`,
      title: confTitle.trim(),
      dateLabel: confDate.trim() || 'Дата уточняется',
      city: confCity.trim(),
      venue: confVenue.trim() || churchName,
      theme: `Опубликовано: ${profile.firstName} ${profile.lastName}`,
      goingCount: 1,
      userGoing: true,
    });
    setConfTitle('');
    setConfDate('');
    setConfCity('');
    setConfVenue('');
    setShowNewConfForm(false);
  };

  const handleAddStream = () => {
    if (!streamTitle.trim()) return;
    onCreateStream({
      id: `str-${Date.now().toString(36)}`,
      title: streamTitle.trim(),
      preacher: `${profile.firstName} ${profile.lastName}`,
      church: churchName,
      isLive: true,
      scheduleLabel: 'Сейчас в прямом эфире',
      viewersCount: 1,
      topic: streamTopic.trim() || 'Прямая трансляция поместной общины',
    });
    setStreamTitle('');
    setStreamTopic('');
    setShowNewStreamForm(false);
  };

  return (
    <div className="flex flex-col h-full bg-[#080A0F]">
      {/* Clean Underline Sub-Navigation */}
      <div className="grid grid-cols-3 border-b border-white/[0.07] bg-[#0B0E15] shrink-0">
        {[
          { id: 'worship' as const, label: 'MP3-плеер' },
          { id: 'streams' as const, label: 'Эфиры' },
          { id: 'conferences' as const, label: 'События' },
        ].map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`min-h-[46px] px-2 text-[14px] font-medium whitespace-nowrap relative cursor-pointer transition-colors ${
                active ? 'text-[#E5C158]' : 'text-[#8C8881] hover:text-[#DFD8CA]'
              }`}
            >
              <span>{tab.label}</span>
              {active && (
                <span className="absolute bottom-0 left-4 right-4 h-[2px] bg-[#D4AF37] rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* TAB 1: BUILT-IN MP3 PLAYER & WORSHIP RELEASES */}
        {section === 'worship' && (
          <div className="max-w-3xl mx-auto pb-10">
            {/* Role-gated action bar strictly for Worship Ministry */}
            {isWorshipMinister ? (
              <div className="px-4 sm:px-6 py-4 bg-[#0C1018] border-b border-white/[0.07] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F5F2EB]">
                    Размещение творчества
                  </div>
                  <div className="text-xs text-[#8C8881]">
                    Доступно вашему служению прославления · После модерации начисляется вознаграждение
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenUploadModal}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Загрузить MP3</span>
                </button>
              </div>
            ) : (
              <div className="px-4 sm:px-6 py-3 border-b border-white/[0.05] text-xs text-[#8C8881]">
                Загружать авторские песни в MP3-плеер могут только служители команды прославления.
              </div>
            )}

            {/* Moderation Queue (visible ONLY to Pastors & Administrators) */}
            {canModerate && pendingModeration.length > 0 && (
              <div className="border-b border-white/[0.07] bg-[#0E121C]">
                <div className="px-4 sm:px-6 pt-3.5 pb-2 text-xs font-medium uppercase tracking-[0.08em] text-[#C9A84C]">
                  Модерация релизов ({pendingModeration.length})
                </div>
                <div className="divide-y divide-white/[0.06]">
                  {pendingModeration.map((rel) => {
                    const playing = playingReleaseId === rel.id;
                    return (
                      <div
                        key={rel.id}
                        className="px-4 sm:px-6 py-3.5 space-y-2.5"
                      >
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onTogglePlayRelease(rel)}
                            className="w-10 h-10 rounded-full border border-[#D4AF37]/45 text-[#E5C158] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-[#F5F2EB] truncate">
                              {rel.title}
                            </div>
                            <div className="text-xs text-[#8C8881] truncate">
                              {rel.authorName} · {rel.churchName} · {rel.durationLabel}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pl-13">
                          <button
                            type="button"
                            onClick={() => onModerateRelease(rel.id, 'approved')}
                            className="min-h-[36px] px-3.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Одобрить (+500 ₽ автору)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onModerateRelease(rel.id, 'rejected')}
                            className="min-h-[36px] px-3 rounded-lg border border-white/[0.12] text-xs text-[#B5AFA3] hover:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Отклонить</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Author's own tracks waiting for moderation */}
            {myPendingReleases.length > 0 && (
              <div className="border-b border-white/[0.06]">
                <div className="px-4 sm:px-6 pt-3.5 pb-2 text-xs font-medium uppercase tracking-[0.08em] text-[#8C8881]">
                  Ваши заявки на модерации
                </div>
                <div className="divide-y divide-white/[0.05]">
                  {myPendingReleases.map((rel) => (
                    <div
                      key={rel.id}
                      className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#F5F2EB] truncate">
                          {rel.title}
                        </div>
                        <div className="text-xs text-[#8C8881]">
                          {rel.durationLabel} · Отправлено в {rel.createdAt}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#C9A84C] shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        {rel.status === 'rejected' ? 'Отклонено' : 'На проверке'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Approved Releases in Built-in MP3 Player */}
            {approvedReleases.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <Music className="w-8 h-8 text-[#5D5952] mx-auto" />
                <div className="text-sm font-medium text-[#DFD8CA]">
                  В MP3-плеере пока нет одобренных релизов
                </div>
                <p className="text-xs text-[#8C8881] max-w-sm mx-auto leading-relaxed">
                  Когда служители команды прославления загрузят песню и модерация подтвердит её, она появится здесь, а участники получат уведомление.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {approvedReleases.map((rel) => {
                  const playing = playingReleaseId === rel.id;
                  const dur = playDurationSec > 0 ? playDurationSec : rel.durationSec;
                  const pct =
                    playing && dur > 0
                      ? Math.min(100, Math.round((playProgressSec / dur) * 100))
                      : 0;

                  return (
                    <div
                      key={rel.id}
                      className={`px-4 sm:px-6 py-3.5 transition-colors ${
                        playing ? 'bg-white/[0.03]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <button
                          type="button"
                          onClick={() => onTogglePlayRelease(rel)}
                          aria-label={playing ? `Пауза ${rel.title}` : `Слушать ${rel.title}`}
                          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                            playing
                              ? 'bg-[#D4AF37] text-[#080A0F]'
                              : 'bg-[#121622] border border-[#D4AF37]/35 text-[#E5C158] hover:border-[#D4AF37]'
                          }`}
                        >
                          {playing ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 ml-0.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenReleaseAuthor(rel)}
                          className="flex-1 min-w-0 text-left cursor-pointer group"
                        >
                          <div className="text-[15px] font-semibold text-[#F5F2EB] group-hover:text-[#E5C158] truncate transition-colors">
                            {rel.title}
                          </div>
                          <div className="text-xs text-[#8C8881] truncate">
                            {rel.authorName} · {rel.churchName}
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono text-[#C9A84C] tabular-nums">
                            {playing
                              ? `${formatClock(playProgressSec)} / ${formatClock(dur)}`
                              : rel.durationLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenReleaseAuthor(rel)}
                            aria-label={`Открыть страницу автора ${rel.authorName}`}
                            className="min-h-[36px] min-w-[32px] flex items-center justify-center text-[#8C8881] hover:text-[#E5C158] cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {playing && (
                        <div className="mt-2.5 pl-14">
                          <div className="h-[2px] rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full bg-[#D4AF37] transition-all"
                              style={{ width: `${Math.max(3, pct)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: STREAMS (Strictly Rubles, Zero SLNC, Clean Empty State) */}
        {section === 'streams' && (
          <div className="max-w-3xl mx-auto pb-10">
            {canAnnounce && (
              <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-3">
                <span className="text-xs text-[#8C8881]">
                  Трансляция поместной церкви
                </span>
                <button
                  type="button"
                  onClick={() => setShowNewStreamForm((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg border border-[#D4AF37]/45 text-xs font-medium text-[#E5C158] cursor-pointer"
                >
                  {showNewStreamForm ? 'Отмена' : '+ Начать эфир'}
                </button>
              </div>
            )}

            {showNewStreamForm && (
              <div className="px-4 sm:px-6 py-4 bg-[#0C1018] border-b border-white/[0.07] space-y-3">
                <input
                  type="text"
                  value={streamTitle}
                  onChange={(e) => setStreamTitle(e.target.value)}
                  placeholder="Тема проповеди или богослужения"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <input
                  type="text"
                  value={streamTopic}
                  onChange={(e) => setStreamTopic(e.target.value)}
                  placeholder="Краткое описание эфира"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddStream}
                  className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#080A0F] text-xs font-semibold cursor-pointer"
                >
                  Опубликовать эфир
                </button>
              </div>
            )}

            {!activeStream ? (
              <div className="px-6 py-12 text-center space-y-2">
                <Radio className="w-8 h-8 text-[#5D5952] mx-auto" />
                <div className="text-sm font-medium text-[#DFD8CA]">
                  Прямых трансляций сейчас нет
                </div>
                <p className="text-xs text-[#8C8881] max-w-sm mx-auto leading-relaxed">
                  Когда пастор или медиа-служение запустит прямой эфир богослужения, трансляция появится здесь.
                </p>
              </div>
            ) : (
              <>
                <div className="px-4 sm:px-6 py-5 bg-gradient-to-b from-[#111521] to-[#080A0F] border-b border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#E5C158]">
                      <span className="w-2 h-2 rounded-full bg-[#E5C158] animate-pulse" />
                      <span>{activeStream.scheduleLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#9A958C] tabular-nums">
                      <Users className="w-3.5 h-3.5" />
                      <span>{activeStream.viewersCount}</span>
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="font-luxury text-2xl sm:text-3xl font-semibold text-[#F5F2EB] leading-snug">
                      {activeStream.title}
                    </h2>
                    <p className="text-[13px] font-medium text-[#C9A84C]">
                      {activeStream.preacher} · {activeStream.church}
                    </p>
                    <p className="text-sm text-[#A9A399] leading-relaxed">
                      {activeStream.topic}
                    </p>
                  </div>

                  {giftLog.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.06] space-y-1">
                      {giftLog.slice(0, 3).map((g) => (
                        <div key={g.id} className="text-xs text-[#9A958C]">
                          <span className="text-[#DFD8CA]">{g.sender}</span> пожертвовал(а): «
                          <span className="text-[#C9A84C]">{g.giftTitle}</span>» ({g.amountRub} ₽)
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Rubles-only Stream Support */}
                <div className="px-4 sm:px-6 py-4 border-b border-white/[0.07] space-y-3">
                  <div className="text-xs font-medium uppercase tracking-[0.08em] text-[#8C8881]">
                    Пожертвование на эфир (₽)
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {STREAM_GIFTS.map((gift) => (
                      <button
                        key={gift.id}
                        type="button"
                        onClick={() => handleSendStreamGift(gift)}
                        className="min-h-[68px] p-2 rounded-xl bg-[#0F131D] hover:bg-[#161B29] border border-white/[0.07] hover:border-[#D4AF37]/40 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
                      >
                        <StreamGiftSvg giftId={gift.id} />
                        <span className="text-[11px] font-medium text-[#EDE6D9] leading-tight text-center">
                          {gift.title}
                        </span>
                        <span className="text-[10px] font-mono text-[#C9A84C] tabular-nums">
                          {gift.amountRub} ₽
                        </span>
                      </button>
                    ))}
                  </div>

                  {giftFeedback && <p className="text-xs text-[#E5C158]">{giftFeedback}</p>}
                </div>

                {streams.length > 1 && (
                  <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
                    {streams.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setActiveStreamId(st.id)}
                        className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-[#C9A84C]">{st.scheduleLabel}</div>
                          <div className="text-sm font-semibold text-[#F5F2EB] truncate">
                            {st.title}
                          </div>
                        </div>
                        <Radio className="w-4 h-4 text-[#C9A84C] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 3: CONFERENCES */}
        {section === 'conferences' && (
          <div className="max-w-3xl mx-auto pb-10">
            {canAnnounce && (
              <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-3">
                <span className="text-xs text-[#8C8881]">Анонсы конференций</span>
                <button
                  type="button"
                  onClick={() => setShowNewConfForm((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg border border-[#D4AF37]/45 text-xs font-medium text-[#E5C158] cursor-pointer"
                >
                  {showNewConfForm ? 'Отмена' : '+ Добавить событие'}
                </button>
              </div>
            )}

            {showNewConfForm && (
              <div className="px-4 sm:px-6 py-4 bg-[#0C1018] border-b border-white/[0.07] space-y-2.5">
                <input
                  type="text"
                  value={confTitle}
                  onChange={(e) => setConfTitle(e.target.value)}
                  placeholder="Название конференции или молитвенного вечера"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={confDate}
                    onChange={(e) => setConfDate(e.target.value)}
                    placeholder="Дата и время"
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                  />
                  <input
                    type="text"
                    value={confCity}
                    onChange={(e) => setConfCity(e.target.value)}
                    placeholder="Город"
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={confVenue}
                  onChange={(e) => setConfVenue(e.target.value)}
                  placeholder="Адрес / церковь"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddConf}
                  className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#080A0F] text-xs font-semibold cursor-pointer"
                >
                  Опубликовать событие
                </button>
              </div>
            )}

            {conferences.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <Calendar className="w-8 h-8 text-[#5D5952] mx-auto" />
                <div className="text-sm font-medium text-[#DFD8CA]">
                  Предстоящих событий пока нет
                </div>
                <p className="text-xs text-[#8C8881] max-w-sm mx-auto leading-relaxed">
                  Анонсы конференций и общецерковных встреч появятся здесь после публикации организаторами.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {conferences.map((conf) => (
                  <div
                    key={conf.id}
                    className="px-4 sm:px-6 py-4 flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#C9A84C] font-medium">
                        <span>{conf.dateLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {conf.city}
                        </span>
                      </div>
                      <h3 className="text-[16px] font-semibold text-[#F5F2EB] leading-snug">
                        {conf.title}
                      </h3>
                      <p className="text-xs text-[#8C8881]">{conf.venue}</p>
                      <p className="text-xs text-[#B5AFA3]">{conf.theme}</p>
                      <div className="text-[11px] text-[#8C8881] tabular-nums pt-0.5">
                        Идут {conf.goingCount} чел.
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleConferenceGoing(conf.id)}
                      className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                        conf.userGoing
                          ? 'bg-[#D4AF37]/16 border border-[#D4AF37]/50 text-[#E5C158]'
                          : 'bg-transparent border border-white/[0.14] hover:border-[#D4AF37]/45 text-[#DFD8CA]'
                      }`}
                    >
                      {conf.userGoing && <Check className="w-3.5 h-3.5" />}
                      <span>{conf.userGoing ? 'Иду' : 'Пойду'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
