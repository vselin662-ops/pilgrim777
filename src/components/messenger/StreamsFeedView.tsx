import { useState } from 'react';
import { ArrowLeft, Link2, Play, Radio, Users, Video, X } from 'lucide-react';
import { STREAM_BITRATE_PRESETS } from '../../services/piligrimStreamEngine';
import type {
  LiveStreamSession,
  StreamQualityPreset,
  StreamSourceMode,
} from '../../types/messenger';

interface StreamsFeedViewProps {
  myId: string;
  myName: string;
  myAvatarUrl?: string;
  churchName: string;
  streams: LiveStreamSession[];
  onStartBroadcast: (session: LiveStreamSession, preset: StreamQualityPreset) => void;
  onJoinStream: (session: LiveStreamSession) => void;
  onCloseMessenger?: () => void;
}

export function StreamsFeedView({
  myId,
  myName,
  myAvatarUrl,
  churchName,
  streams,
  onStartBroadcast,
  onJoinStream,
  onCloseMessenger,
}: StreamsFeedViewProps) {
  const [composerMode, setComposerMode] = useState<'none' | 'create' | 'watch_url'>('none');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [sourceMode, setSourceMode] = useState<StreamSourceMode>('webrtc');
  const [externalUrl, setExternalUrl] = useState('');
  const [preset, setPreset] = useState<StreamQualityPreset>('auto');
  const [watchUrlInput, setWatchUrlInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleLaunchStream = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorText('Введите название прямого эфира.');
      return;
    }
    if ((sourceMode === 'hls' || sourceMode === 'whep') && !externalUrl.trim()) {
      setErrorText('Укажите ссылку на поток (.m3u8 или WHEP URL).');
      return;
    }
    setErrorText(null);

    const now = Date.now();
    const session: LiveStreamSession = {
      id: `STR-${now.toString(36).slice(-5).toUpperCase()}`,
      hostId: myId,
      hostName: myName,
      hostAvatarUrl: myAvatarUrl,
      churchName,
      title: cleanTitle,
      topic: topic.trim(),
      mode: sourceMode,
      streamUrl: sourceMode === 'webrtc' ? undefined : externalUrl.trim(),
      startedAt: now,
      updatedAt: now,
      viewersCount: 1,
      status: 'live',
    };

    setTitle('');
    setTopic('');
    setExternalUrl('');
    setComposerMode('none');
    onStartBroadcast(session, preset);
  };

  const handleOpenByUrl = () => {
    const raw = watchUrlInput.trim();
    if (!raw) return;
    const isM3u8 = raw.toLowerCase().includes('.m3u8') || raw.toLowerCase().includes('.mp4');
    const mode: StreamSourceMode = raw.toLowerCase().includes('whep')
      ? 'whep'
      : isM3u8
        ? 'hls'
        : 'hls';
    const now = Date.now();
    const adHocSession: LiveStreamSession = {
      id: `EXT-${now.toString(36).slice(-5).toUpperCase()}`,
      hostId: 'external-source',
      hostName: 'Внешний поток',
      churchName,
      title: 'Прямая трансляция',
      topic: raw,
      mode,
      streamUrl: raw,
      startedAt: now,
      updatedAt: now,
      viewersCount: 1,
      status: 'live',
    };
    setWatchUrlInput('');
    setComposerMode('none');
    onJoinStream(adHocSession);
  };

  return (
    <div className="flex flex-col h-full bg-[#080A0F]">
      <header className="h-14 px-4 bg-[#0D1017] border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {onCloseMessenger && (
            <button
              type="button"
              onClick={onCloseMessenger}
              aria-label="Закрыть мессенджер"
              className="lg:hidden min-h-[42px] min-w-[40px] -ml-1.5 rounded-full hover:bg-white/[0.05] text-[#C9A84C] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-[18px] font-semibold text-[#F5F2EB] truncate">Стримы</h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              setComposerMode((m) => (m === 'watch_url' ? 'none' : 'watch_url'))
            }
            className="min-h-[38px] px-3 rounded-lg bg-[#131722] hover:bg-[#191F2E] border border-white/[0.08] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-[#C9A84C]" />
            <span className="hidden sm:inline">По ссылке</span>
          </button>

          <button
            type="button"
            onClick={() => setComposerMode((m) => (m === 'create' ? 'none' : 'create'))}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Начать эфир</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-5 pb-10">
          {/* Open External HLS / WHEP URL */}
          {composerMode === 'watch_url' && (
            <section className="rounded-2xl bg-[#0D1017] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F5F2EB]">
                  Открыть поток (.m3u8 / WHEP / MP4)
                </h2>
                <button
                  type="button"
                  onClick={() => setComposerMode('none')}
                  className="text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#8C8881]">
                Воспроизведение HLS, WHEP или MP4 в плеере НА ГРАНИ.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={watchUrlInput}
                  onChange={(e) => setWatchUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleOpenByUrl();
                  }}
                  placeholder="https://.../live/stream.m3u8"
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                />
                <button
                  type="button"
                  onClick={handleOpenByUrl}
                  className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] text-[#080A0F] text-xs font-semibold cursor-pointer shrink-0"
                >
                  Смотреть
                </button>
              </div>
            </section>
          )}

          {/* Start Broadcast Form */}
          {composerMode === 'create' && (
            <section className="rounded-2xl bg-[#0D1017] border border-[#D4AF37]/30 p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F5F2EB]">Запуск прямой трансляции</h2>
                <button
                  type="button"
                  onClick={() => setComposerMode('none')}
                  className="text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Название трансляции *"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
              />

              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Краткое описание или тема (по желанию)"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs text-[#8C8881] block">Источник видео</label>
                  <select
                    value={sourceMode}
                    onChange={(e) => setSourceMode(e.target.value as StreamSourceMode)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#131723] border border-white/[0.08] text-xs text-[#F5F2EB] outline-none"
                  >
                    <option value="webrtc" className="bg-[#0D1017]">
                      Камера / Экран (прямой WebRTC)
                    </option>
                    <option value="hls" className="bg-[#0D1017]">
                      Внешний HLS поток (.m3u8)
                    </option>
                    <option value="whep" className="bg-[#0D1017]">
                      OBS / MediaMTX (WHEP WebRTC)
                    </option>
                  </select>
                </div>

                {sourceMode === 'webrtc' ? (
                  <div className="space-y-1">
                    <label className="text-xs text-[#8C8881] block">Качество и битрейт</label>
                    <select
                      value={preset}
                      onChange={(e) => setPreset(e.target.value as StreamQualityPreset)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#131723] border border-white/[0.08] text-xs text-[#F5F2EB] outline-none"
                    >
                      {(Object.keys(STREAM_BITRATE_PRESETS) as StreamQualityPreset[]).map((k) => (
                        <option key={k} value={k} className="bg-[#0D1017]">
                          {STREAM_BITRATE_PRESETS[k].label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-xs text-[#8C8881] block">Ссылка на поток</label>
                    <input
                      type="url"
                      value={externalUrl}
                      onChange={(e) => setExternalUrl(e.target.value)}
                      placeholder={
                        sourceMode === 'hls'
                          ? 'https://.../stream.m3u8'
                          : 'https://.../whep'
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#131723] border border-white/[0.08] text-xs text-[#F5F2EB] outline-none"
                    />
                  </div>
                )}
              </div>

              {errorText && <p className="text-xs text-rose-300">{errorText}</p>}

              <button
                type="button"
                onClick={handleLaunchStream}
                className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Radio className="w-4 h-4" />
                <span>Выйти в прямой эфир</span>
              </button>
            </section>
          )}

          {/* Active Live Streams */}
          {streams.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-[#11151E] border border-white/[0.08] flex items-center justify-center mx-auto">
                <Radio className="w-7 h-7 text-[#C9A84C]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#F5F2EB]">
                  Сейчас нет активных стримов
                </h2>
                <p className="text-xs text-[#8C8881] max-w-sm mx-auto leading-relaxed">
                  Запустите прямую трансляцию с камеры, экрана или подключите открытый поток
                  HLS/OBS — участники сразу увидят эфир здесь.
                </p>
              </div>
              {composerMode !== 'create' && (
                <button
                  type="button"
                  onClick={() => setComposerMode('create')}
                  className="min-h-[44px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Video className="w-4 h-4" />
                  <span>Запустить прямой эфир</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-xs font-medium uppercase tracking-[0.08em] text-[#8C8881]">
                В прямом эфире ({streams.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {streams.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onJoinStream(st)}
                    className="group rounded-2xl bg-[#0D1017] hover:bg-[#131824] border border-white/[0.08] hover:border-[#D4AF37]/45 overflow-hidden text-left transition-all cursor-pointer flex flex-col"
                  >
                    <div className="aspect-video bg-gradient-to-br from-[#131824] to-[#080A0F] relative flex items-center justify-center p-4 border-b border-white/[0.06]">
                      <div className="w-12 h-12 rounded-full bg-[#D4AF37]/18 border border-[#D4AF37]/45 text-[#E5C158] flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Play className="w-5 h-5 ml-0.5" />
                      </div>
                      <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold tracking-wider">
                        В ЭФИРЕ
                      </span>
                      <span className="absolute top-3 right-3 px-2 py-0.5 rounded-md bg-black/75 text-[#DFD8CA] text-[11px] inline-flex items-center gap-1 tabular-nums">
                        <Users className="w-3 h-3 text-[#C9A84C]" />
                        {st.viewersCount}
                      </span>
                    </div>

                    <div className="p-4 space-y-1 flex-1">
                      <h3 className="text-[15px] font-semibold text-[#F5F2EB] group-hover:text-[#E5C158] line-clamp-1 transition-colors">
                        {st.title}
                      </h3>
                      <p className="text-xs text-[#C9A84C] truncate">
                        {st.hostName}
                        {st.churchName ? ` · ${st.churchName}` : ''}
                      </p>
                      {st.topic && (
                        <p className="text-xs text-[#8C8881] line-clamp-2">{st.topic}</p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
