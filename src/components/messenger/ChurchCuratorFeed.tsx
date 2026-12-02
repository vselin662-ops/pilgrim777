import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Flame,
  Gift,
  Heart,
  MapPin,
  Music,
  Pause,
  Play,
  Radio,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import {
  CURATOR_CONFERENCES,
  CURATOR_STREAMS,
  CURATOR_WORSHIP_TRACKS,
  STREAM_GIFTS,
} from '../../data/messengerData';
import type {
  CuratorConference,
  CuratorStream,
  CuratorWorshipTrack,
  StreamGift,
} from '../../types/messenger';

interface ChurchCuratorFeedProps {
  walletBalanceSlnc: number;
  onSpendWalletSlnc: (amount: number) => boolean;
  onBackMobile?: () => void;
}

function StreamGiftSvg({ giftId }: { giftId: StreamGift['id'] }) {
  switch (giftId) {
    case 'lamp':
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <path d="M16 5C17.5 8 18 10 16 12C14 10 14.5 8 16 5Z" fill="#FFF3D6" />
          <path d="M9 18H23L26 15C26 20 23 23 18 23H12C9 23 7 20 9 18Z" stroke="#E5C158" strokeWidth="1.6" />
          <path d="M12 26H20" stroke="#D4AF37" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'myrrh':
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <path d="M13 6H19V10L23 15V25H9V15L13 10V6Z" stroke="#E5C158" strokeWidth="1.6" fill="#1A1D29" />
          <path d="M12 19H20" stroke="#D4AF37" strokeWidth="1.4" />
        </svg>
      );
    case 'bread':
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <path d="M6 21C6 15.5 10.5 12 16 12C21.5 12 26 15.5 26 21C26 24 23 25 16 25C9 25 6 24 6 21Z" stroke="#E5C158" strokeWidth="1.6" fill="#231D15" />
          <path d="M12 15L14 19M17 15L19 19" stroke="#D4AF37" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'cornerstone':
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <polygon points="16,4 27,10 27,22 16,28 5,22 5,10" stroke="#E5C158" strokeWidth="1.6" fill="#161B29" />
          <path d="M16 11V21M11 16H21" stroke="#FFF3D6" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
  }
}

export function ChurchCuratorFeed({
  walletBalanceSlnc,
  onSpendWalletSlnc,
  onBackMobile,
}: ChurchCuratorFeedProps) {
  const [section, setSection] = useState<'all' | 'conferences' | 'worship' | 'streams'>('all');
  const [conferences, setConferences] = useState<CuratorConference[]>(CURATOR_CONFERENCES);

  // Real interactive Web Audio worship player
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [trackElapsedSec, setTrackElapsedSec] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chordTimerRef = useRef<number | null>(null);

  // Active stream + gifts (Module 7)
  const [activeStream, setActiveStream] = useState<CuratorStream | null>(CURATOR_STREAMS[0]);
  const [giftLog, setGiftLog] = useState<Array<{ id: string; sender: string; giftTitle: string; cost: number }>>([
    { id: 'g-init-1', sender: 'Алексей Воронов', giftTitle: 'Камень храма', cost: 100 },
    { id: 'g-init-2', sender: 'Елена Березина', giftTitle: 'Светильник', cost: 10 },
  ]);
  const [giftFeedback, setGiftFeedback] = useState<string | null>(null);

  const stopAudioEngine = () => {
    if (chordTimerRef.current !== null) {
      window.clearInterval(chordTimerRef.current);
      chordTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopAudioEngine();
    };
  }, []);

  useEffect(() => {
    if (!playingTrackId) return;
    const timer = window.setInterval(() => {
      setTrackElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playingTrackId]);

  const startWorshipSynth = (track: CuratorWorshipTrack) => {
    stopAudioEngine();
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;

      const playPadChord = (step: number) => {
        if (ctx.state === 'closed') return;
        const ratios = step % 2 === 0 ? [1, 1.25, 1.5] : [1.122, 1.335, 1.682];
        const now = ctx.currentTime;
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.001, now);
        master.gain.exponentialRampToValueAtTime(0.06, now + 0.5);
        master.gain.exponentialRampToValueAtTime(0.001, now + 2.8);
        master.connect(ctx.destination);

        ratios.forEach((r) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(track.rootFreq * r, now);
          osc.connect(master);
          osc.start(now);
          osc.stop(now + 2.9);
        });
      };

      let step = 0;
      playPadChord(step);
      chordTimerRef.current = window.setInterval(() => {
        step += 1;
        playPadChord(step);
      }, 2800);
    } catch {
      // Audio playback blocked or unavailable in headless browser
    }
  };

  const handleToggleTrack = (track: CuratorWorshipTrack) => {
    if (playingTrackId === track.id) {
      setPlayingTrackId(null);
      stopAudioEngine();
    } else {
      setPlayingTrackId(track.id);
      setTrackElapsedSec(0);
      startWorshipSynth(track);
    }
  };

  const handleToggleConference = (confId: string) => {
    setConferences((prev) =>
      prev.map((c) => {
        if (c.id !== confId) return c;
        const nextGoing = !c.userGoing;
        return {
          ...c,
          userGoing: nextGoing,
          goingCount: Math.max(0, c.goingCount + (nextGoing ? 1 : -1)),
        };
      })
    );
  };

  const handleSendStreamGift = (gift: StreamGift) => {
    const ok = onSpendWalletSlnc(gift.costSlnc);
    if (!ok) {
      setGiftFeedback('Недостаточно средств SLNC во внутреннем кошельке для этого подарка.');
      return;
    }
    setGiftFeedback(`Подарок «${gift.title}» (${gift.costSlnc} SLNC) отправлен в прямой эфир.`);
    setGiftLog((prev) => [
      {
        id: `g-${Date.now()}`,
        sender: 'Вы',
        giftTitle: gift.title,
        cost: gift.costSlnc,
      },
      ...prev.slice(0, 7),
    ]);
    window.setTimeout(() => setGiftFeedback(null), 2600);
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col h-full bg-[#0A0B0E] rounded-2xl border border-[#D4AF37]/25 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#12141C] border-b border-[#D4AF37]/20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Назад к списку чатов"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#0A0B0E] border border-white/[0.08] text-[#F5F2EB] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#E5C158] shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-luxury text-lg sm:text-xl font-semibold text-[#F5F2EB] truncate">
              Анонсы и Слово · ИИ-куратор
            </h2>
            <p className="text-xs text-[#A8A095] truncate">
              Закреплённый канал общины · Конференции, хвала и прямые эфиры
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 text-xs">
          <Wallet className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span className="text-[#A8A095]">Кошелёк:</span>
          <span className="font-mono font-semibold text-[#E5C158] tabular-nums">
            {walletBalanceSlnc} SLNC
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto bg-[#0C0E14]">
        {[
          { id: 'all' as const, label: 'Вся лента' },
          { id: 'conferences' as const, label: 'Конференции' },
          { id: 'worship' as const, label: 'Песни прославления' },
          { id: 'streams' as const, label: 'Стримы и проповеди' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              section === tab.id
                ? 'bg-[#D4AF37] text-[#0A0B0E] font-semibold'
                : 'bg-[#12141C] border border-white/[0.06] text-[#CFC7B7] hover:border-[#D4AF37]/40'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Feed Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Live Stream & Real-time Gifts (Module 4 + Module 7) */}
        {(section === 'all' || section === 'streams') && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-luxury text-lg font-semibold text-[#F5F2EB] flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#E5C158]" />
                <span>Проповеди и прямые трансляции</span>
              </h3>
            </div>

            {activeStream && (
              <div className="bg-[#12141C] border border-[#D4AF37]/30 rounded-2xl overflow-hidden">
                {/* Stream viewport */}
                <div className="p-4 sm:p-5 bg-gradient-to-br from-[#161B29] via-[#10131C] to-[#0A0B0E] border-b border-white/[0.06] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5C158]">
                      <Flame className="w-3.5 h-3.5" />
                      {activeStream.scheduleLabel}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#CFC7B7] tabular-nums">
                      <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                      {activeStream.viewersCount} зрителей онлайн
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h4 className="font-luxury text-xl font-semibold text-[#F5F2EB]">
                      {activeStream.title}
                    </h4>
                    <p className="text-xs text-[#D4AF37]">
                      {activeStream.preacher} · {activeStream.church}
                    </p>
                    <p className="text-xs text-[#B8B0A0] leading-relaxed pt-1">
                      {activeStream.topic}
                    </p>
                  </div>

                  {/* Live gift ticker */}
                  {giftLog.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {giftLog.slice(0, 3).map((g) => (
                        <span
                          key={g.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0A0B0E]/80 border border-[#D4AF37]/25 text-[11px] text-[#EDE5D6]"
                        >
                          <Heart className="w-3 h-3 text-[#E5C158]" />
                          <span>{g.sender}:</span>
                          <span className="text-[#E5C158] font-medium">{g.giftTitle}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Real-time virtual gifts panel */}
                <div className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F5F2EB] inline-flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Отправить дар в прямом эфире (P2P-кошелёк SLNC)</span>
                    </span>
                    <span className="text-[11px] text-[#9B9488]">
                      Мгновенное поощрение служения
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {STREAM_GIFTS.map((gift) => (
                      <button
                        key={gift.id}
                        type="button"
                        onClick={() => handleSendStreamGift(gift)}
                        className="min-h-[68px] p-2.5 rounded-xl bg-[#0A0B0E] hover:bg-[#171A26] border border-[#D4AF37]/25 hover:border-[#E5C158] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
                      >
                        <StreamGiftSvg giftId={gift.id} />
                        <span className="text-[11px] font-medium text-[#F5F2EB]">
                          {gift.title}
                        </span>
                        <span className="text-[10px] font-mono text-[#E5C158] tabular-nums">
                          {gift.costSlnc} SLNC
                        </span>
                      </button>
                    ))}
                  </div>

                  {giftFeedback && (
                    <p className="text-xs text-[#E5C158] bg-[#D4AF37]/10 border border-[#D4AF37]/25 rounded-xl px-3 py-2">
                      {giftFeedback}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CURATOR_STREAMS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveStream(st)}
                  className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    activeStream?.id === st.id
                      ? 'bg-[#D4AF37]/12 border-[#D4AF37]'
                      : 'bg-[#12141C] border-[#D4AF37]/20 hover:border-[#D4AF37]/45'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-[#E5C158]">
                    {st.scheduleLabel}
                  </div>
                  <div className="text-xs font-semibold text-[#F5F2EB] mt-1 line-clamp-2">
                    {st.title}
                  </div>
                  <div className="text-[11px] text-[#9B9488] mt-1">{st.preacher}</div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Worship Songs with built-in audio player */}
        {(section === 'all' || section === 'worship') && (
          <section className="space-y-3">
            <h3 className="font-luxury text-lg font-semibold text-[#F5F2EB] flex items-center gap-2">
              <Music className="w-4 h-4 text-[#E5C158]" />
              <span>Новые песни прославления</span>
            </h3>

            <div className="space-y-2">
              {CURATOR_WORSHIP_TRACKS.map((track) => {
                const playing = playingTrackId === track.id;
                const progress = playing
                  ? Math.min(100, Math.round((trackElapsedSec / track.durationSec) * 100))
                  : 0;
                return (
                  <div
                    key={track.id}
                    className={`rounded-2xl border p-3.5 transition-colors ${
                      playing
                        ? 'bg-[#161924] border-[#D4AF37]/45'
                        : 'bg-[#12141C] border-[#D4AF37]/20'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleTrack(track)}
                        aria-label={playing ? `Пауза ${track.title}` : `Слушать ${track.title}`}
                        className="w-11 h-11 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0B0E] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      >
                        {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-[#F5F2EB] truncate">
                          {track.title}
                        </div>
                        <div className="text-xs text-[#A8A095] truncate">
                          {track.churchArtist} · {track.keyLabel}
                        </div>
                      </div>

                      <div className="text-xs font-mono text-[#E5C158] tabular-nums shrink-0">
                        {playing ? formatDuration(trackElapsedSec) : track.durationLabel}
                      </div>
                    </div>

                    {playing && (
                      <div className="mt-3 space-y-1">
                        <div className="h-1.5 rounded-full bg-[#0A0B0E] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#D4AF37] to-[#E5C158] transition-all"
                            style={{ width: `${Math.max(4, progress)}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-[#9B9488]">
                          Воспроизводится встроенный гармонический поток хвалы ({track.bpm} BPM)
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Conferences with Going CTA */}
        {(section === 'all' || section === 'conferences') && (
          <section className="space-y-3">
            <h3 className="font-luxury text-lg font-semibold text-[#F5F2EB] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#E5C158]" />
              <span>Христианские конференции России</span>
            </h3>

            <div className="space-y-2.5">
              {conferences.map((conf) => (
                <div
                  key={conf.id}
                  className="bg-[#12141C] border border-[#D4AF37]/20 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#E5C158] font-medium">
                      <span>{conf.dateLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {conf.city}
                      </span>
                    </div>
                    <h4 className="font-luxury text-lg font-semibold text-[#F5F2EB]">
                      {conf.title}
                    </h4>
                    <p className="text-xs text-[#A8A095]">{conf.venue}</p>
                    <p className="text-xs text-[#CFC7B7] leading-relaxed">{conf.theme}</p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleConference(conf.id)}
                      className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                        conf.userGoing
                          ? 'bg-[#D4AF37] text-[#0A0B0E]'
                          : 'bg-[#D4AF37]/16 hover:bg-[#D4AF37]/28 border border-[#D4AF37]/40 text-[#E5C158]'
                      }`}
                    >
                      {conf.userGoing && <Check className="w-3.5 h-3.5" />}
                      <span>{conf.userGoing ? 'Вы идёте' : 'Пойду'}</span>
                    </button>
                    <span className="text-[11px] text-[#9B9488] tabular-nums">
                      {conf.goingCount} участников
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
