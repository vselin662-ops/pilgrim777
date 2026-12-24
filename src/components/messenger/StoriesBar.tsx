import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { StoryItem, StoryTheme } from '../../types/messenger';
import { readAndCompressImage } from '../../utils/imageResize';
import { HEX_CLIP_PATH } from './HexVideoNote';

const HEX_RING_POINTS = '50,3 93,26.5 93,73.5 50,97 7,73.5 7,26.5';
const STORY_DURATION_MS = 6000;

const STORY_THEMES: Record<StoryTheme, { label: string; bgClass: string; swatch: string }> = {
  gold: {
    label: 'Золото',
    bgClass: 'bg-[radial-gradient(ellipse_at_top,#3A2E16_0%,#14110B_55%,#07080C_100%)]',
    swatch: '#D6B87C',
  },
  obsidian: {
    label: 'Обсидиан',
    bgClass: 'bg-[radial-gradient(ellipse_at_top,#1B2436_0%,#0B0F17_60%,#05070B_100%)]',
    swatch: '#64748B',
  },
  emerald: {
    label: 'Изумруд',
    bgClass: 'bg-[radial-gradient(ellipse_at_top,#12352C_0%,#091614_60%,#050809_100%)]',
    swatch: '#34D399',
  },
  crimson: {
    label: 'Гранат',
    bgClass: 'bg-[radial-gradient(ellipse_at_top,#3A1720_0%,#150B0E_60%,#070709_100%)]',
    swatch: '#FB7185',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Н';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatTimeAgo(ts: number): string {
  const mins = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (mins < 60) return `${mins} мин назад`;
  const hrs = Math.floor(mins / 60);
  return `${hrs} ч назад`;
}

export interface StoryAuthorGroup {
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  items: StoryItem[];
  hasUnseen: boolean;
}

interface StoriesBarProps {
  myUserId: string;
  myName: string;
  myAvatarUrl?: string;
  stories: StoryItem[];
  seenIds: string[];
  resolveVideoUrl: (story: StoryItem) => string | undefined;
  onPublishStory: (payload: {
    mediaKind: 'photo' | 'video' | 'text';
    caption?: string;
    theme?: StoryTheme;
    photoDataUrl?: string;
    videoBlob?: File;
  }) => Promise<void>;
  onMarkSeen: (storyId: string) => void;
  onDeleteStory: (storyId: string) => void;
  onReplyToStory: (story: StoryItem, text: string) => Promise<void> | void;
}

export function StoriesBar({
  myUserId,
  myName,
  myAvatarUrl,
  stories,
  seenIds,
  resolveVideoUrl,
  onPublishStory,
  onMarkSeen,
  onDeleteStory,
  onReplyToStory,
}: StoriesBarProps) {
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [viewerGroupId, setViewerGroupId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);

  const groups = useMemo<StoryAuthorGroup[]>(() => {
    const now = Date.now();
    const active = stories
      .filter((s) => s.expiresAt > now)
      .sort((a, b) => a.createdAt - b.createdAt);

    const map = new Map<string, StoryAuthorGroup>();
    for (const item of active) {
      const existing = map.get(item.authorId);
      const unseen = item.authorId !== myUserId && !seenIds.includes(item.id);
      if (existing) {
        existing.items.push(item);
        if (unseen) existing.hasUnseen = true;
      } else {
        map.set(item.authorId, {
          authorId: item.authorId,
          authorName: item.authorName,
          authorAvatarUrl: item.authorAvatarUrl,
          items: [item],
          hasUnseen: unseen,
        });
      }
    }

    const list = Array.from(map.values());
    // Put own story first, then unseen, then seen
    list.sort((a, b) => {
      if (a.authorId === myUserId) return -1;
      if (b.authorId === myUserId) return 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      const aLast = a.items[a.items.length - 1]?.createdAt ?? 0;
      const bLast = b.items[b.items.length - 1]?.createdAt ?? 0;
      return bLast - aLast;
    });
    return list;
  }, [myUserId, seenIds, stories]);

  const myGroup = groups.find((g) => g.authorId === myUserId);
  const activeGroupIdx = groups.findIndex((g) => g.authorId === viewerGroupId);
  const activeGroup = activeGroupIdx >= 0 ? groups[activeGroupIdx] : null;

  const openGroup = (authorId: string) => {
    const g = groups.find((x) => x.authorId === authorId);
    if (!g) return;
    const firstUnseen = g.items.findIndex((item) => !seenIds.includes(item.id));
    setViewerGroupId(authorId);
    setViewerIndex(firstUnseen >= 0 ? firstUnseen : 0);
  };

  return (
    <>
      <div className="px-3 sm:px-5 py-2 bg-[#090C12] border-b border-white/[0.06] shrink-0">
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
          {/* Add / My Story Hexagon */}
          <button
            type="button"
            onClick={() => (myGroup ? openGroup(myUserId) : setCreatorOpen(true))}
            className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
          >
            <div className="relative w-14 h-14">
              <div
                className="w-full h-full bg-[#141A26] overflow-hidden flex items-center justify-center"
                style={{ clipPath: HEX_CLIP_PATH }}
              >
                {myAvatarUrl ? (
                  <img src={myAvatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs font-semibold text-[#E7CFA2]">
                    {getInitials(myName)}
                  </span>
                )}
              </div>
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none">
                <polygon
                  points={HEX_RING_POINTS}
                  fill="none"
                  stroke={myGroup ? '#D6B87C' : 'rgba(255,255,255,0.2)'}
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                role="button"
                tabIndex={0}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setCreatorOpen(true);
                }}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.stopPropagation();
                    setCreatorOpen(true);
                  }
                }}
                aria-label="Добавить историю"
                className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#D6B87C] text-[#080A0F] border-2 border-[#090C12] flex items-center justify-center"
              >
                <Plus className="w-3 h-3 stroke-[2.8]" />
              </span>
            </div>
            <span className="text-[11px] text-[#CFC8BA] group-hover:text-[#FFF8EB] max-w-[60px] truncate">
              {myGroup ? 'Моя' : 'История'}
            </span>
          </button>

          {/* Other Members' Hex Stories */}
          {groups
            .filter((g) => g.authorId !== myUserId)
            .map((g) => {
              const latest = g.items[g.items.length - 1];
              const thumb = latest?.mediaKind === 'photo' ? latest.mediaUrl : g.authorAvatarUrl;
              return (
                <button
                  key={g.authorId}
                  type="button"
                  onClick={() => openGroup(g.authorId)}
                  className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
                >
                  <div className="relative w-14 h-14">
                    <div
                      className="w-full h-full bg-[#141A26] overflow-hidden flex items-center justify-center"
                      style={{ clipPath: HEX_CLIP_PATH }}
                    >
                      {thumb ? (
                        <img src={thumb} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-xs font-semibold text-[#FFF8EB]">
                          {getInitials(g.authorName)}
                        </span>
                      )}
                    </div>
                    <svg
                      viewBox="0 0 100 100"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <polygon
                        points={HEX_RING_POINTS}
                        fill="none"
                        stroke={g.hasUnseen ? '#E7CFA2' : 'rgba(255,255,255,0.18)'}
                        strokeWidth={g.hasUnseen ? '3.8' : '2.2'}
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  <span
                    className={`text-[11px] max-w-[60px] truncate ${
                      g.hasUnseen ? 'text-[#FFF8EB] font-medium' : 'text-[#8F897F]'
                    }`}
                  >
                    {g.authorName.split(' ')[0]}
                  </span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Story Creator Modal */}
      {creatorOpen && (
        <StoryCreatorModal
          onClose={() => setCreatorOpen(false)}
          onPublish={async (payload) => {
            await onPublishStory(payload);
            setCreatorOpen(false);
          }}
        />
      )}

      {/* Fullscreen Story Viewer */}
      {activeGroup && (
        <StoryViewerModal
          group={activeGroup}
          index={Math.min(viewerIndex, activeGroup.items.length - 1)}
          isMine={activeGroup.authorId === myUserId}
          resolveVideoUrl={resolveVideoUrl}
          onMarkSeen={onMarkSeen}
          onClose={() => setViewerGroupId(null)}
          onAddNew={() => {
            setViewerGroupId(null);
            setCreatorOpen(true);
          }}
          onDelete={(id) => {
            onDeleteStory(id);
            if (activeGroup.items.length <= 1) {
              setViewerGroupId(null);
            } else {
              setViewerIndex((prev) => Math.max(0, prev - 1));
            }
          }}
          onReply={onReplyToStory}
          onNext={() => {
            if (viewerIndex + 1 < activeGroup.items.length) {
              setViewerIndex(viewerIndex + 1);
            } else if (activeGroupIdx + 1 < groups.length) {
              const nextG = groups[activeGroupIdx + 1];
              setViewerGroupId(nextG.authorId);
              setViewerIndex(0);
            } else {
              setViewerGroupId(null);
            }
          }}
          onPrev={() => {
            if (viewerIndex > 0) {
              setViewerIndex(viewerIndex - 1);
            } else if (activeGroupIdx > 0) {
              const prevG = groups[activeGroupIdx - 1];
              setViewerGroupId(prevG.authorId);
              setViewerIndex(Math.max(0, prevG.items.length - 1));
            }
          }}
        />
      )}
    </>
  );
}

function StoryCreatorModal({
  onClose,
  onPublish,
}: {
  onClose: () => void;
  onPublish: (payload: {
    mediaKind: 'photo' | 'video' | 'text';
    caption?: string;
    theme?: StoryTheme;
    photoDataUrl?: string;
    videoBlob?: File;
  }) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'text' | 'media'>('text');
  const [theme, setTheme] = useState<StoryTheme>('gold');
  const [caption, setCaption] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>();
  const [videoFile, setVideoFile] = useState<File | undefined>();
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setMode('media');
    if (file.type.startsWith('image/')) {
      try {
        const dataUrl = await readAndCompressImage(file, 960, 0.84);
        setPhotoDataUrl(dataUrl);
        setVideoFile(undefined);
        setVideoPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return undefined;
        });
      } catch {
        setErrorMsg('Не удалось прочитать фото.');
      }
      return;
    }
    if (file.type.startsWith('video/')) {
      setPhotoDataUrl(undefined);
      setVideoFile(file);
      setVideoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      return;
    }
    setErrorMsg('Выберите фото или короткое видео.');
  };

  const canSubmit =
    mode === 'text' ? caption.trim().length > 0 : Boolean(photoDataUrl || videoFile);

  const handleSubmit = async () => {
    if (!canSubmit || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onPublish({
        mediaKind: mode === 'text' ? 'text' : videoFile ? 'video' : 'photo',
        caption: caption.trim() || undefined,
        theme,
        photoDataUrl,
        videoBlob: videoFile,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось опубликовать историю.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#0B0F17] border border-white/[0.11] overflow-hidden flex flex-col max-h-[90dvh] shadow-2xl">
        <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold text-[#FFF8EB]">Новая история · 24ч</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="min-h-[36px] min-w-[36px] rounded-full hover:bg-white/[0.07] text-[#9B9488] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="px-4 pt-3 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMode('text')}
            className={`flex-1 min-h-[38px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'text'
                ? 'bg-[#D6B87C] text-[#080A0F]'
                : 'bg-white/[0.05] text-[#CFC8BA] hover:text-[#FFF8EB]'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Мысль</span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={`flex-1 min-h-[38px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'media'
                ? 'bg-[#D6B87C] text-[#080A0F]'
                : 'bg-white/[0.05] text-[#CFC8BA] hover:text-[#FFF8EB]'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Фото / видео</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*"
            onChange={(e) => void handleFile(e)}
            className="sr-only"
          />
        </div>

        {/* Story Canvas Preview */}
        <div className="p-4 flex-1 overflow-y-auto space-y-3">
          <div
            className={`relative w-full aspect-[9/14] max-h-[360px] rounded-2xl overflow-hidden border border-white/[0.09] flex items-center justify-center ${STORY_THEMES[theme].bgClass}`}
          >
            {mode === 'media' && photoDataUrl && (
              <img src={photoDataUrl} alt="" className="w-full h-full object-cover" />
            )}
            {mode === 'media' && videoPreviewUrl && (
              <video
                src={videoPreviewUrl}
                controls
                playsInline
                className="w-full h-full object-cover"
              />
            )}
            {mode === 'media' && !photoDataUrl && !videoPreviewUrl && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-4 py-3 rounded-xl bg-white/[0.08] text-xs text-[#E7CFA2] cursor-pointer"
              >
                Выбрать файл
              </button>
            )}
            {mode === 'text' && (
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={240}
                rows={4}
                placeholder="Напишите короткую мысль, объявление или стих…"
                className="w-full h-full bg-transparent px-6 py-10 text-center font-luxury text-2xl leading-snug text-[#FFF8EB] placeholder:text-[#9B9488]/60 outline-none resize-none"
              />
            )}
          </div>

          {mode === 'media' && (
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={140}
              placeholder="Подпись к истории…"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.08] focus:border-[#D6B87C]/50 outline-none text-sm text-[#F5F2EB] placeholder:text-[#7E7A72]"
            />
          )}

          {mode === 'text' && (
            <div className="flex items-center justify-center gap-3">
              {(Object.keys(STORY_THEMES) as StoryTheme[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTheme(t)}
                  aria-label={STORY_THEMES[t].label}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                    theme === t ? 'border-white scale-110' : 'border-transparent opacity-70'
                  }`}
                  style={{ backgroundColor: STORY_THEMES[t].swatch }}
                />
              ))}
            </div>
          )}

          {errorMsg && <p className="text-xs text-rose-300 text-center">{errorMsg}</p>}
        </div>

        <div className="px-4 py-3 border-t border-white/[0.07] shrink-0">
          <button
            type="button"
            disabled={!canSubmit || busy}
            onClick={() => void handleSubmit()}
            className="w-full min-h-[46px] rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-40 text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Опубликовать</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function StoryViewerModal({
  group,
  index,
  isMine,
  resolveVideoUrl,
  onMarkSeen,
  onClose,
  onAddNew,
  onDelete,
  onReply,
  onNext,
  onPrev,
}: {
  group: StoryAuthorGroup;
  index: number;
  isMine: boolean;
  resolveVideoUrl: (story: StoryItem) => string | undefined;
  onMarkSeen: (storyId: string) => void;
  onClose: () => void;
  onAddNew: () => void;
  onDelete: (id: string) => void;
  onReply: (story: StoryItem, text: string) => Promise<void> | void;
  onNext: () => void;
  onPrev: () => void;
}) {
  const item = group.items[index];
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [sentReply, setSentReply] = useState(false);

  useEffect(() => {
    if (!item) return;
    onMarkSeen(item.id);
    setProgress(0);
    setSentReply(false);
  }, [item, onMarkSeen]);

  useEffect(() => {
    if (!item || paused || item.mediaKind === 'video') return;
    let raf = 0;
    const start = performance.now() - (progress / 100) * STORY_DURATION_MS;
    const tick = (now: number) => {
      const pct = Math.min(100, ((now - start) / STORY_DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        onNext();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, paused]);

  if (!item) return null;
  const videoSrc = item.mediaKind === 'video' ? resolveVideoUrl(item) : undefined;
  const theme = item.theme ?? 'gold';

  const handleSendReply = async () => {
    const clean = replyText.trim();
    if (!clean) return;
    setReplyText('');
    await onReply(item, clean);
    setSentReply(true);
    window.setTimeout(() => setSentReply(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-[#04060A] flex items-center justify-center">
      <div
        className={`relative w-full h-full sm:max-w-md sm:h-[88dvh] sm:rounded-2xl overflow-hidden flex flex-col ${
          item.mediaKind === 'text' ? STORY_THEMES[theme].bgClass : 'bg-black'
        }`}
      >
        {/* Top segmented progress */}
        <div className="absolute top-0 inset-x-0 z-20 p-3 space-y-2.5 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
          <div className="flex gap-1">
            {group.items.map((s, idx) => (
              <div key={s.id} className="flex-1 h-0.5 bg-white/25 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E7CFA2] transition-[width] duration-75"
                  style={{
                    width:
                      idx < index ? '100%' : idx === index ? `${Math.min(100, progress)}%` : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 bg-[#141A26] overflow-hidden flex items-center justify-center shrink-0"
                style={{ clipPath: HEX_CLIP_PATH }}
              >
                {group.authorAvatarUrl ? (
                  <img src={group.authorAvatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[11px] font-semibold text-[#E7CFA2]">
                    {getInitials(group.authorName)}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#FFF8EB] truncate">
                  {group.authorName}
                </div>
                <div className="text-[10px] text-[#CFC8BA]">{formatTimeAgo(item.createdAt)}</div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isMine && (
                <>
                  <button
                    type="button"
                    onClick={onAddNew}
                    aria-label="Добавить ещё"
                    className="min-h-[36px] min-w-[36px] rounded-full bg-black/40 text-[#E7CFA2] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label="Удалить историю"
                    className="min-h-[36px] min-w-[36px] rounded-full bg-black/40 text-rose-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Продолжить' : 'Пауза'}
                className="min-h-[36px] min-w-[36px] rounded-full bg-black/40 text-[#FFF8EB] flex items-center justify-center cursor-pointer"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="min-h-[36px] min-w-[36px] rounded-full bg-black/40 text-[#FFF8EB] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Media content */}
        <div className="flex-1 flex items-center justify-center relative">
          {item.mediaKind === 'photo' && item.mediaUrl && (
            <img src={item.mediaUrl} alt={item.caption ?? ''} className="w-full h-full object-contain" />
          )}
          {item.mediaKind === 'video' && videoSrc && (
            <video
              src={videoSrc}
              playsInline
              autoPlay
              onTimeUpdate={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  setProgress((e.currentTarget.currentTime / dur) * 100);
                }
              }}
              onEnded={onNext}
              className="w-full h-full object-contain"
            />
          )}
          {item.mediaKind === 'text' && (
            <p className="px-8 text-center font-luxury text-3xl leading-snug text-[#FFF8EB] whitespace-pre-wrap">
              {item.caption}
            </p>
          )}

          {/* Left / Right tap zones */}
          <button
            type="button"
            onClick={onPrev}
            aria-label="Предыдущая история"
            className="absolute inset-y-20 left-0 w-1/3 cursor-pointer flex items-center justify-start pl-2 opacity-0 hover:opacity-100 transition-opacity"
          >
            <span className="w-8 h-8 rounded-full bg-black/45 text-white flex items-center justify-center">
              <ChevronLeft className="w-4 h-4" />
            </span>
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Следующая история"
            className="absolute inset-y-20 right-0 w-1/3 cursor-pointer flex items-center justify-end pr-2 opacity-0 hover:opacity-100 transition-opacity"
          >
            <span className="w-8 h-8 rounded-full bg-black/45 text-white flex items-center justify-center">
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>

        {/* Caption & Reply Footer */}
        <div className="p-3.5 bg-gradient-to-t from-black/85 via-black/50 to-transparent space-y-2.5 z-20">
          {item.mediaKind !== 'text' && item.caption && (
            <p className="text-sm text-[#FFF8EB] text-center drop-shadow">{item.caption}</p>
          )}

          {!isMine && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSendReply();
                  }
                }}
                placeholder={sentReply ? 'Ответ отправлен' : 'Ответить на историю…'}
                className="flex-1 min-h-[42px] px-4 rounded-full bg-white/[0.12] border border-white/[0.2] text-sm text-white placeholder:text-white/60 outline-none backdrop-blur-sm"
              />
              <button
                type="button"
                onClick={() => void handleSendReply()}
                aria-label="Отправить ответ"
                className="min-h-[42px] min-w-[42px] rounded-full bg-[#D6B87C] text-[#080A0F] flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
