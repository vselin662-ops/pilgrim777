import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  BookOpen,
  Check,
  CheckCheck,
  ContactRound,
  Copy,
  CreditCard,
  Download,
  FileArchive,
  Hexagon,
  Link2,
  MessageCircle,
  Mic,
  MicOff,
  Music,
  Paperclip,
  Pause,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneOff,
  Play,
  Plus,
  Radio,
  Search,
  Send,
  Share2,
  Shield,
  Smile,
  Upload,
  User,
  Video,
  X,
} from 'lucide-react';
import { RUSSIAN_EVANGELICAL_CHURCHES } from '../../data/messengerData';
import {
  dispatchIncomingRtcSignal,
  emitRtcSignal,
  subscribeLocalRtcSignals,
} from '../../services/piligrimCallEngine';
import {
  buildGuestCallInviteUrl,
  checkRelayHealth,
  dispatchEncryptedMessage,
  fetchRelayMembers,
  hashPhoneClientSide,
  maskPhoneDisplay,
  matchContactsRelay,
  normalizeHandle,
  normalizePhoneDigits,
  parseIncomingBridgeText,
  parseVCardEntries,
  pollGeneralChatRelayWithStatus,
  pollRelayMessagesWithStatus,
  resolveMyCryptoId,
  resolveRelayMediaUrl,
  sendGeneralChatRelay,
  subscribeLocalChatEnvelopes,
  syncRelayProfile,
  uploadRelayMedia,
} from '../../services/piligrimMessengerBridge';
import {
  dispatchExternalStreamSignal,
  fetchActiveStreamsRelay,
  loadCachedActiveStreams,
  saveCachedActiveStreams,
  subscribeStreamSignals,
} from '../../services/piligrimStreamEngine';
import type {
  BelieverProfile,
  ChatMessage,
  DiscoveredContact,
  LiveStreamSession,
  MessengerMember,
  RtcSignalPayload,
  ScriptureSyncPayload,
  StickerItem,
  StoryItem,
  StoryTheme,
  StreamQualityPreset,
  StreamSignalPayload,
} from '../../types/messenger';
import { CardIssueView } from './CardIssueView';
import { CustomStickerPicker, PilgrimStickerArt } from './CustomStickerPicker';
import { HexVideoNoteBubble, HexVideoRecorderModal } from './HexVideoNote';
import { MeetingCallStage } from './MeetingCallStage';
import { NaGraniSplash } from './NaGraniSplash';
import { ProfileSetupModal } from './ProfileSetupModal';
import { RegistrationScreen } from './RegistrationScreen';
import { ScriptureSyncModal } from './ScriptureSyncModal';
import { StoriesBar } from './StoriesBar';
import { StreamsFeedView } from './StreamsFeedView';
import { StreamStageModal } from './StreamStageModal';

const PROFILE_STORAGE_KEY = 'piligrim_believer_profile_v6';
const CHAT_STORAGE_KEY = 'piligrim_general_chat_state_v6';
const STORIES_STORAGE_KEY = 'piligrim_stories_v1';
const STORIES_SEEN_KEY = 'piligrim_stories_seen_v1';
const GENERAL_ROOM_ID = 'piligrim-general';
const GENERAL_MEETING_ID = 'NGR-MAIN';
const DM_ROOM_PREFIX = 'dm:';

function dmRoomIdFor(peerId: string): string {
  return `${DM_ROOM_PREFIX}${peerId}`;
}

function peerIdFromRoom(roomId: string): string | null {
  return roomId.startsWith(DM_ROOM_PREFIX) ? roomId.slice(DM_ROOM_PREFIX.length) : null;
}

type MessengerSection = 'chat' | 'calls' | 'streams' | 'card';

interface CallLogEntry {
  id: string;
  meetingId: string;
  peerName: string;
  direction: 'outgoing' | 'incoming';
  isVideo: boolean;
  time: string;
  durationLabel: string;
}

interface ActiveMeetingState {
  meetingId: string;
  title: string;
  isVideo: boolean;
  invitePeerId?: string;
}

interface IncomingInviteState {
  meetingId: string;
  fromId: string;
  fromName: string;
  isVideo: boolean;
}

export interface GuestCallEntry {
  meetingId: string;
  hostName?: string;
}

interface MessengerHubProps {
  onUnreadCountChange?: (count: number) => void;
  onCloseMessenger?: () => void;
  initialGuestCall?: GuestCallEntry | null;
  onConsumeGuestCall?: () => void;
  embedded?: boolean;
}

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function generateMeetingCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `NGR-${suffix}`;
}

function formatDurationLabel(seconds: number): string {
  if (seconds <= 1) return 'Без ответа';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m} мин ${s} с` : `${s} с`;
}

function formatFileSize(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(2)} ГБ`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} МБ`;
  return `${kb} КБ`;
}

async function prepareMediaAttachment(file: File): Promise<{
  mediaType: 'photo' | 'video' | 'audio' | 'file';
  thumbnailDataUrl?: string;
  objectUrl?: string;
  sizeLabel: string;
  mimeType: string;
}> {
  const sizeLabel = formatFileSize(file.size);
  const mimeType = file.type || 'application/octet-stream';
  const mediaType: 'photo' | 'video' | 'audio' | 'file' = file.type.startsWith('image/')
    ? 'photo'
    : file.type.startsWith('video/')
      ? 'video'
      : file.type.startsWith('audio/')
        ? 'audio'
        : 'file';

  if (mediaType === 'photo') {
    const dataUrl = await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(file);
    });
    if (!dataUrl) return { mediaType, sizeLabel, mimeType };

    const compressed = await new Promise<string | undefined>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.max(64, Math.round(img.width * scale));
        canvas.height = Math.max(64, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
    return { mediaType, thumbnailDataUrl: compressed, sizeLabel, mimeType };
  }

  const objectUrl = typeof URL !== 'undefined' ? URL.createObjectURL(file) : undefined;
  return { mediaType, objectUrl, sizeLabel, mimeType };
}

export function MessengerHub({
  onUnreadCountChange,
  onCloseMessenger,
  initialGuestCall,
  onConsumeGuestCall,
  embedded = false,
}: MessengerHubProps) {
  const myCryptoId = useMemo(() => resolveMyCryptoId(), []);

  const [profile, setProfile] = useState<BelieverProfile | null>(() => {
    try {
      const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BelieverProfile;
        if (parsed?.firstName) {
          return {
            ...parsed,
            userId: myCryptoId,
          };
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [splashDone, setSplashDone] = useState(false);
  const [section, setSection] = useState<MessengerSection>('chat');
  const [activeRoomId, setActiveRoomId] = useState<string>(GENERAL_ROOM_ID);
  const [dmRoomIds, setDmRoomIds] = useState<string[]>([]);
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});
  const [relayOnline, setRelayOnline] = useState<boolean | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [newDmModalOpen, setNewDmModalOpen] = useState(false);
  const [newDmQuery, setNewDmQuery] = useState('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [recentPeers, setRecentPeers] = useState<MessengerMember[]>([]);
  const [callHistory, setCallHistory] = useState<CallLogEntry[]>([]);
  const [syncedPassage, setSyncedPassage] = useState<ScriptureSyncPayload | null>(null);

  const [draftText, setDraftText] = useState('');
  const [stickerOpen, setStickerOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [scriptureModalOpen, setScriptureModalOpen] = useState(false);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  // Voice recording (real MediaRecorder with microphone permission error handling)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [playingVoiceMsgId, setPlayingVoiceMsgId] = useState<string | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceStreamRef = useRef<MediaStream | null>(null);

  // Signature Hexagon Video Notes & 24h Hex Stories
  const [hexVideoOpen, setHexVideoOpen] = useState(false);
  const [stories, setStories] = useState<StoryItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(STORIES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const now = Date.now();
      return parsed.filter((s: StoryItem) => s && s.expiresAt > now).slice(0, 40);
    } catch {
      return [];
    }
  });
  const [seenStoryIds, setSeenStoryIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(STORIES_SEEN_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(-120) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const now = Date.now();
      const active = stories.filter((s) => s.expiresAt > now).slice(0, 40);
      window.localStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(active));
    } catch {
      // storage quota fallback
    }
  }, [stories]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORIES_SEEN_KEY, JSON.stringify(seenStoryIds.slice(-120)));
    } catch {
      // ignore
    }
  }, [seenStoryIds]);

  // Video Conferences, Contacts & Guest Links
  const [activeMeeting, setActiveMeeting] = useState<ActiveMeetingState | null>(null);
  const [incomingInvite, setIncomingInvite] = useState<IncomingInviteState | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedMyId, setCopiedMyId] = useState(false);
  const [guestNameInput, setGuestNameInput] = useState('');
  const [discoveredContacts, setDiscoveredContacts] = useState<DiscoveredContact[]>([]);
  const [manualPhoneCheck, setManualPhoneCheck] = useState('');
  const [contactSyncBusy, setContactSyncBusy] = useState(false);
  const [contactStatusHint, setContactStatusHint] = useState<string | null>(null);
  const autoJoinedGuestRef = useRef(false);

  // Live Streams (WebRTC / HLS / WHEP)
  const [liveStreams, setLiveStreams] = useState<LiveStreamSession[]>(() =>
    loadCachedActiveStreams()
  );
  const [activeStream, setActiveStream] = useState<LiveStreamSession | null>(null);
  const [activeStreamPreset, setActiveStreamPreset] = useState<StreamQualityPreset>('auto');

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const lastGeneralIdRef = useRef<number>(0);

  // Restore saved chat messages & call history
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          messages?: ChatMessage[];
          callHistory?: CallLogEntry[];
          recentPeers?: MessengerMember[];
          dmRoomIds?: string[];
          lastGeneralId?: number;
        };
        if (Array.isArray(parsed.messages)) setMessages(parsed.messages);
        if (Array.isArray(parsed.callHistory)) setCallHistory(parsed.callHistory);
        if (Array.isArray(parsed.recentPeers)) setRecentPeers(parsed.recentPeers);
        if (Array.isArray(parsed.dmRoomIds)) setDmRoomIds(parsed.dmRoomIds);
        if (typeof parsed.lastGeneralId === 'number') {
          lastGeneralIdRef.current = parsed.lastGeneralId;
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!profile) return;
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    try {
      const sanitizedMessages = messages.slice(-300).map((m) =>
        m.media?.objectUrl
          ? { ...m, media: { ...m.media, objectUrl: undefined } }
          : m
      );
      window.localStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify({
          messages: sanitizedMessages,
          callHistory: callHistory.slice(0, 40),
          recentPeers: recentPeers.slice(0, 80),
          dmRoomIds: dmRoomIds.slice(0, 40),
          lastGeneralId: lastGeneralIdRef.current,
        })
      );
    } catch {
      // ignore
    }
  }, [callHistory, dmRoomIds, messages, recentPeers]);

  useEffect(() => {
    if (section === 'chat') {
      setUnreadByRoom((prev) => {
        if (!prev[activeRoomId]) return prev;
        const copy = { ...prev };
        delete copy[activeRoomId];
        return copy;
      });
    }
  }, [activeRoomId, section]);

  const totalUnreadCount = useMemo(
    () => Object.values(unreadByRoom).reduce((acc, n) => acc + n, 0),
    [unreadByRoom]
  );

  useEffect(() => {
    onUnreadCountChange?.(totalUnreadCount);
  }, [onUnreadCountChange, totalUnreadCount]);

  useEffect(() => {
    if (chatScrollRef.current && section === 'chat') {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [activeRoomId, messages, section]);

  useEffect(() => {
    if (!isRecordingVoice) return;
    const id = window.setInterval(() => setVoiceSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecordingVoice]);

  useEffect(() => {
    return () => {
      voiceAudioRef.current?.pause();
      if (voiceStreamRef.current) {
        for (const t of voiceStreamRef.current.getTracks()) t.stop();
      }
    };
  }, []);

  const registerPeerFromEnvelope = useCallback(
    (userId: string, fullName?: string) => {
      if (!userId || userId === myCryptoId || userId === 'system') return;
      const cleanName = (fullName ?? userId).trim();
      const parts = cleanName.split(/\s+/);
      setRecentPeers((prev) => {
        const idx = prev.findIndex((p) => p.userId === userId);
        const item: MessengerMember = {
          userId,
          firstName: parts[0] || userId,
          lastName: parts.slice(1).join(' '),
          ministryId: 'parishioner',
          churchName: 'НА ГРАНИ',
          city: 'Онлайн',
          online: true,
          trustStatus: 'ACTIVE',
        };
        if (idx === -1) return [item, ...prev];
        if (prev[idx].firstName === item.firstName && prev[idx].lastName === item.lastName) {
          return prev;
        }
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...item };
        return copy;
      });
    },
    [myCryptoId]
  );

  const openDirectChat = useCallback((peerId: string, peerName?: string) => {
    if (!peerId || peerId === myCryptoId) return;
    if (peerName) registerPeerFromEnvelope(peerId, peerName);
    const roomId = dmRoomIdFor(peerId);
    setDmRoomIds((prev) => (prev.includes(roomId) ? prev : [roomId, ...prev]));
    setActiveRoomId(roomId);
    setSection('chat');
    setNewDmModalOpen(false);
    setNewDmQuery('');
  }, [myCryptoId, registerPeerFromEnvelope]);

  // Sync own profile on startup & refresh directory members periodically
  useEffect(() => {
    if (!profile) return;
    let active = true;

    const refreshDirectory = async () => {
      const [health, remote] = await Promise.all([
        checkRelayHealth(),
        fetchRelayMembers(),
      ]);
      if (!active) return;
      if (health.ok) setRelayOnline(true);
      if (!remote) return;
      setRelayOnline(true);
      const others = remote.filter((m) => m.userId !== profile.userId);
      if (others.length === 0) return;
      setRecentPeers((prev) => {
        const byId = new Map(prev.map((m) => [m.userId, m]));
        for (const m of others) byId.set(m.userId, { ...byId.get(m.userId), ...m });
        return Array.from(byId.values());
      });
    };

    void syncRelayProfile(profile);
    void refreshDirectory();
    const timer = window.setInterval(() => {
      void refreshDirectory();
    }, 20_000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [profile]);

  const handleRtcSignal = useCallback(
    (sig: RtcSignalPayload) => {
      if (!profile || sig.fromId === profile.userId) return;
      registerPeerFromEnvelope(sig.fromId, sig.fromName);

      if (sig.type === 'invite' && (!sig.toId || sig.toId === profile.userId)) {
        if (!activeMeeting) {
          setIncomingInvite({
            meetingId: sig.meetingId,
            fromId: sig.fromId,
            fromName: sig.fromName || sig.fromId,
            isVideo: Boolean(sig.isVideo),
          });
        } else if (sig.meetingId !== activeMeeting.meetingId) {
          setNoticeBanner(
            `${sig.fromName || sig.fromId} зовёт вас на звонок (${sig.meetingId}).`
          );
        }
        return;
      }

      if (sig.type === 'reject' && activeMeeting && sig.meetingId === activeMeeting.meetingId) {
        setNoticeBanner(`${sig.fromName || sig.fromId} отклонил(а) вызов.`);
      }

      dispatchIncomingRtcSignal(sig);
    },
    [activeMeeting, profile, registerPeerFromEnvelope]
  );

  const handleStreamDirectorySignal = useCallback((sig: StreamSignalPayload) => {
    if (sig.type === 'stream_announce' && sig.streamMeta) {
      const meta = sig.streamMeta;
      setLiveStreams((prev) => {
        const next = [meta, ...prev.filter((s) => s.id !== meta.id)];
        saveCachedActiveStreams(next);
        return next;
      });
    } else if (sig.type === 'stream_end') {
      setLiveStreams((prev) => {
        const next = prev.filter((s) => s.id !== sig.streamId);
        saveCachedActiveStreams(next);
        return next;
      });
    }
  }, []);

  const ingestIncomingPayload = useCallback(
    (fromId: string, rawText: string, explicitId?: string, sourceKind: 'direct' | 'general' | 'local' = 'general') => {
      if (!profile) return;
      if (fromId === profile.userId) return;

      const envelope = parseIncomingBridgeText(rawText);
      if (envelope.kind === 'rtc_signal' && envelope.signal) {
        handleRtcSignal(envelope.signal);
        return;
      }
      if (envelope.kind === 'stream_signal' && envelope.streamSignal) {
        handleStreamDirectorySignal(envelope.streamSignal);
        dispatchExternalStreamSignal(envelope.streamSignal);
        return;
      }

      if (envelope.kind === 'story_publish' && envelope.story) {
        const incomingStory = envelope.story;
        if (incomingStory.expiresAt > Date.now()) {
          setStories((prev) =>
            prev.some((s) => s.id === incomingStory.id)
              ? prev
              : [...prev, incomingStory].slice(-40)
          );
        }
        return;
      }

      registerPeerFromEnvelope(fromId, envelope.senderName);

      // Silent paired reading sync: updates shared passage & analogy without dropping messages into chat
      if (envelope.kind === 'scripture_state' && envelope.scriptureRef) {
        setSyncedPassage(envelope.scriptureRef);
        return;
      }

      if (envelope.kind === 'scripture_sync' && envelope.scriptureRef) {
        setSyncedPassage(envelope.scriptureRef);
      }

      const isDirectMessage =
        sourceKind === 'direct' ||
        envelope.chatScope === 'dm' ||
        (typeof envelope.roomId === 'string' && envelope.roomId.startsWith(DM_ROOM_PREFIX));

      const targetRoomId = isDirectMessage ? dmRoomIdFor(fromId) : GENERAL_ROOM_ID;
      if (isDirectMessage) {
        setDmRoomIds((prev) => (prev.includes(targetRoomId) ? prev : [targetRoomId, ...prev]));
      }

      const msgId =
        (typeof envelope.msgId === 'string' && envelope.msgId.trim()) ||
        explicitId ||
        `in-${fromId}-${targetRoomId}-${rawText.slice(0, 32)}`;

      const incomingMsg: ChatMessage = {
        id: msgId,
        roomId: targetRoomId,
        senderId: fromId,
        senderName: envelope.senderName ?? fromId,
        kind:
          envelope.kind === 'sticker'
            ? 'sticker'
            : envelope.kind === 'scripture_sync'
              ? 'scripture_sync'
              : envelope.kind === 'voice'
                ? 'voice'
                : envelope.kind === 'hex_video'
                  ? 'hex_video'
                  : envelope.kind === 'media'
                    ? 'media'
                    : 'text',
        text: envelope.text ?? rawText,
        stickerId: envelope.stickerId,
        scriptureRef: envelope.scriptureRef,
        voiceDurationSec: envelope.voiceDurationSec,
        voiceAudioDataUrl: envelope.voiceAudioDataUrl,
        voiceMediaFileId: envelope.voiceMediaFileId,
        voiceMimeType: envelope.voiceMimeType,
        media: envelope.media,
        timestamp: nowTimeLabel(),
        e2eeVerified: true,
      };

      let addedNew = false;
      setMessages((prev) => {
        if (prev.some((m) => m.id === incomingMsg.id)) return prev;
        addedNew = true;
        return [...prev, incomingMsg];
      });

      if (addedNew && (section !== 'chat' || activeRoomId !== targetRoomId)) {
        setUnreadByRoom((prev) => ({
          ...prev,
          [targetRoomId]: (prev[targetRoomId] ?? 0) + 1,
        }));
      }
    },
    [activeRoomId, handleRtcSignal, handleStreamDirectorySignal, profile, registerPeerFromEnvelope, section]
  );

  // Unified listener: BroadcastChannel + Relay (/general + /poll?uid=) without native polling race
  useEffect(() => {
    if (!profile) return;

    window.onMessage = (fromId: string, text: string) => {
      ingestIncomingPayload(fromId, text, undefined, 'direct');
    };

    try {
      // Stop native thread polling while WebView JS polls /poll?uid= directly so queue rows are never raced
      window.PiligrimMessenger?.stopPolling?.();
    } catch {
      // ignore if native bridge unavailable
    }

    const unsubChatBus = subscribeLocalChatEnvelopes((fromId, blob) => {
      ingestIncomingPayload(fromId, blob, undefined, 'local');
    });

    const unsubRtcBus = subscribeLocalRtcSignals((sig) => {
      handleRtcSignal(sig);
    });

    let pollInFlight = false;
    const pollTick = async () => {
      if (pollInFlight) return;
      pollInFlight = true;
      try {
        const [directRes, generalRes] = await Promise.all([
          pollRelayMessagesWithStatus(profile.userId),
          pollGeneralChatRelayWithStatus(lastGeneralIdRef.current),
        ]);

        setRelayOnline(directRes.ok || generalRes.ok);

        for (const item of directRes.items) {
          ingestIncomingPayload(item.fromId, item.text, undefined, 'direct');
        }

        for (const g of generalRes.items) {
          if (g.id > lastGeneralIdRef.current) {
            lastGeneralIdRef.current = g.id;
          }
          ingestIncomingPayload(g.from, g.blob, `rel-${g.id}`, 'general');
        }
      } finally {
        pollInFlight = false;
      }
    };

    void pollTick();
    const fastCadence = Boolean(activeMeeting || incomingInvite || activeStream);
    const timer = window.setInterval(() => {
      void pollTick();
    }, fastCadence ? 1000 : 2400);

    return () => {
      delete window.onMessage;
      unsubChatBus();
      unsubRtcBus();
      window.clearInterval(timer);
    };
  }, [activeMeeting, activeStream, handleRtcSignal, incomingInvite, ingestIncomingPayload, profile]);

  // Sync live streams directory from local tabs + relay /streams
  useEffect(() => {
    if (!profile) return;
    const unsubStreams = subscribeStreamSignals(handleStreamDirectorySignal);

    const refreshStreams = async () => {
      const remote = await fetchActiveStreamsRelay();
      if (remote) {
        const liveOnly = remote.filter((s) => s.status === 'live');
        saveCachedActiveStreams(liveOnly);
        setLiveStreams(liveOnly);
      }
    };
    void refreshStreams();
    const id = window.setInterval(() => {
      void refreshStreams();
    }, 8000);

    return () => {
      unsubStreams();
      window.clearInterval(id);
    };
  }, [handleStreamDirectorySignal, profile]);

  // Auto-join guest call when an already-registered user opens a ?call=NGR-XXXX link
  useEffect(() => {
    if (!profile || !initialGuestCall || autoJoinedGuestRef.current) return;
    autoJoinedGuestRef.current = true;
    setSplashDone(true);
    setSection('calls');
    setActiveMeeting({
      meetingId: initialGuestCall.meetingId,
      title: initialGuestCall.hostName
        ? `Звонок от ${initialGuestCall.hostName}`
        : `Видеозвонок ${initialGuestCall.meetingId}`,
      isVideo: true,
    });
    onConsumeGuestCall?.();
  }, [initialGuestCall, onConsumeGuestCall, profile]);

  const handleFinishSplash = useCallback(() => {
    setSplashDone(true);
  }, []);

  const handleMarkStorySeen = useCallback((storyId: string) => {
    setSeenStoryIds((prev) => (prev.includes(storyId) ? prev : [...prev, storyId].slice(-120)));
  }, []);

  if (!splashDone && !initialGuestCall) {
    return <NaGraniSplash onComplete={handleFinishSplash} />;
  }

  if (!profile && initialGuestCall) {
    const handleGuestEnter = () => {
      const cleanName = guestNameInput.trim() || 'Гость';
      const guestProfile: BelieverProfile = {
        userId: myCryptoId,
        firstName: cleanName,
        lastName: '',
        churchId: 'ch-custom',
        customChurchName: 'Гостевой вход',
        ministryId: 'parishioner',
        trustStatus: 'ACTIVE',
        quietModeEnabled: false,
        trustedCircleIds: [],
        rewardBalanceRub: 0,
      };
      autoJoinedGuestRef.current = true;
      setSplashDone(true);
      setProfile(guestProfile);
      void syncRelayProfile(guestProfile);
      setSection('calls');
      setActiveMeeting({
        meetingId: initialGuestCall.meetingId,
        title: initialGuestCall.hostName
          ? `Звонок с ${initialGuestCall.hostName}`
          : `Видеозвонок ${initialGuestCall.meetingId}`,
        isVideo: true,
      });
      onConsumeGuestCall?.();
    };

    return (
      <div className="fixed inset-0 z-[70] bg-[#080A0F] text-[#F5F2EB] flex flex-col">
        <header className="h-14 px-4 bg-[#0D1017] border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
          {onCloseMessenger ? (
            <button
              type="button"
              onClick={() => {
                onConsumeGuestCall?.();
                onCloseMessenger();
              }}
              className="min-h-[44px] px-2 -ml-2 rounded-lg text-[#C8B99B] hover:bg-white/[0.04] inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>Назад</span>
            </button>
          ) : (
            <div className="w-12" />
          )}
          <h1 className="font-luxury text-lg font-semibold tracking-[0.18em] text-[#E7CFA2] uppercase">
            НА ГРАНИ
          </h1>
          <div className="w-12" />
        </header>

        <div className="flex-1 flex items-center justify-center px-4 py-8">
          <div className="w-full max-w-md rounded-3xl bg-[#0D1017] border border-[#D6B87C]/30 p-6 space-y-5 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-[#D6B87C]/15 border border-[#D6B87C]/35 flex items-center justify-center text-[#E7CFA2]">
              <Video className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#C8B99B]">
                Приглашение в видеозвонок · {initialGuestCall.meetingId}
              </div>
              <h2 className="font-luxury text-2xl font-semibold text-[#F5F2EB]">
                {initialGuestCall.hostName
                  ? `${initialGuestCall.hostName} зовёт вас на связь`
                  : 'Ответить на видеозвонок'}
              </h2>
              <p className="text-xs text-[#8C8881] leading-relaxed">
                Отвечайте прямо в браузере без установки, SMS и регистрации номера. Введите имя,
                чтобы собеседник узнал вас.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="guest-call-name" className="text-xs font-medium text-[#8C8881]">
                Ваше имя *
              </label>
              <input
                id="guest-call-name"
                type="text"
                value={guestNameInput}
                onChange={(e) => setGuestNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleGuestEnter();
                }}
                placeholder="Например, Василий"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#121622] border border-white/[0.1] focus:border-[#D6B87C]/60 text-[15px] text-[#F5F2EB] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleGuestEnter}
              className="w-full min-h-[48px] rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <PhoneCall className="w-4 h-4" />
              <span>Ответить на звонок</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <RegistrationScreen
        myCryptoId={myCryptoId}
        onBackToApp={onCloseMessenger}
        onComplete={(newProfile) => {
          setProfile(newProfile);
          void syncRelayProfile(newProfile);
        }}
      />
    );
  }

  const myFullName = `${profile.firstName} ${profile.lastName}`.trim();
  const myChurchName =
    profile.churchId === 'ch-custom' && profile.customChurchName
      ? profile.customChurchName
      : RUSSIAN_EVANGELICAL_CHURCHES.find((c) => c.id === profile.churchId)?.name ?? '';

  const activeDmPeerId = peerIdFromRoom(activeRoomId);
  const activeDmPeer = activeDmPeerId
    ? recentPeers.find((p) => p.userId === activeDmPeerId) ?? null
    : null;
  const activeDmTitle = activeDmPeer
    ? `${activeDmPeer.firstName} ${activeDmPeer.lastName}`.trim()
    : activeDmPeerId || 'Личный чат';

  const broadcastChatMessage = async (msg: ChatMessage, envelopeObj: Record<string, unknown>) => {
    setMessages((prev) => [...prev, msg]);
    const targetPeerId = peerIdFromRoom(msg.roomId);
    const payload = JSON.stringify({
      ...envelopeObj,
      msgId: msg.id,
      chatScope: targetPeerId ? 'dm' : 'general',
      roomId: msg.roomId,
      senderName: myFullName,
    });

    if (targetPeerId) {
      const status = await dispatchEncryptedMessage(profile.userId, targetPeerId, payload);
      if (status === 'local') {
        setRelayOnline(false);
        setNoticeBanner('Нет связи с сервером — личное сообщение пока не доставлено собеседнику.');
      } else {
        setRelayOnline(true);
      }
      return;
    }

    const status = await sendGeneralChatRelay(profile.userId, payload);
    if (status === 'local') {
      setRelayOnline(false);
      setNoticeBanner('Сервер чата временно недоступен — сообщение сохранено только на этом устройстве.');
    } else {
      setRelayOnline(true);
    }
  };

  const handleSendText = async () => {
    const clean = draftText.trim();
    if (!clean) return;
    setDraftText('');

    const msg: ChatMessage = {
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomId: activeRoomId,
      senderId: profile.userId,
      senderName: myFullName,
      kind: 'text',
      text: clean,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
      e2eeVerified: true,
    };

    await broadcastChatMessage(msg, { kind: 'text', text: clean });
  };

  const handleSendSticker = async (sticker: StickerItem) => {
    setStickerOpen(false);
    const msg: ChatMessage = {
      id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      roomId: activeRoomId,
      senderId: profile.userId,
      senderName: myFullName,
      kind: 'sticker',
      stickerId: sticker.id,
      text: `${sticker.title} — ${sticker.caption}`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
    };
    await broadcastChatMessage(msg, {
      kind: 'sticker',
      stickerId: sticker.id,
      text: msg.text,
    });
  };

  const handleAttachMedia = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.size > 25 * 1024 * 1024) {
      setNoticeBanner('Файл превышает лимит 25 МБ.');
      return;
    }

    setUploadingMedia(true);
    try {
      const [prepared, uploadedFileId] = await Promise.all([
        prepareMediaAttachment(file),
        uploadRelayMedia(file),
      ]);

      if (!uploadedFileId && prepared.mediaType !== 'photo') {
        setNoticeBanner('Не удалось загрузить файл на сервер. Проверьте подключение и попробуйте снова.');
        return;
      }

      const fileId = uploadedFileId || `media-${Date.now().toString(36)}`;
      const mediaMeta = {
        fileId,
        fileName: file.name,
        mediaType: prepared.mediaType,
        sizeLabel: prepared.sizeLabel,
        thumbnailDataUrl: prepared.thumbnailDataUrl,
        objectUrl: prepared.objectUrl,
        mediaFileId: uploadedFileId ?? undefined,
        mediaMimeType: prepared.mimeType,
        e2eeKeyHint: `FileKey-${fileId.slice(-6).toUpperCase()}`,
      };
      const labelByType =
        prepared.mediaType === 'video'
          ? `Видео (${prepared.sizeLabel})`
          : prepared.mediaType === 'audio'
            ? `Музыка (${prepared.sizeLabel})`
            : prepared.mediaType === 'file'
              ? `Файл (${prepared.sizeLabel})`
              : `Фото (${prepared.sizeLabel})`;
      const msg: ChatMessage = {
        id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        roomId: activeRoomId,
        senderId: profile.userId,
        senderName: myFullName,
        kind: 'media',
        text: labelByType,
        media: mediaMeta,
        timestamp: nowTimeLabel(),
        deliveredAck: true,
      };
      const relayMedia = { ...mediaMeta, objectUrl: undefined };
      await broadcastChatMessage(msg, {
        kind: 'media',
        text: msg.text,
        media: relayMedia,
      });
    } finally {
      setUploadingMedia(false);
    }
  };

  const finishVoiceRecording = async (blob?: Blob, mimeType?: string) => {
    const duration = Math.max(1, voiceSeconds);
    setIsRecordingVoice(false);
    setVoiceSeconds(0);

    if (!blob || blob.size === 0) {
      setNoticeBanner('Не удалось записать голос — проверьте разрешение микрофона.');
      return;
    }

    setUploadingMedia(true);
    try {
      const uploadedId = await uploadRelayMedia(blob);
      let inlineDataUrl: string | undefined;

      if (!uploadedId && blob.size <= 24_000) {
        inlineDataUrl = await new Promise<string | undefined>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(blob);
        });
      }

      if (!uploadedId && !inlineDataUrl) {
        setNoticeBanner('Не удалось отправить голосовое сообщение на сервер — проверьте связь.');
        return;
      }

      const localPreviewUrl =
        inlineDataUrl || (typeof URL !== 'undefined' ? URL.createObjectURL(blob) : undefined);

      const msg: ChatMessage = {
        id: `voc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        roomId: activeRoomId,
        senderId: profile.userId,
        senderName: myFullName,
        kind: 'voice',
        voiceDurationSec: duration,
        voiceAudioDataUrl: localPreviewUrl,
        voiceMediaFileId: uploadedId ?? undefined,
        voiceMimeType: mimeType || 'audio/mp4',
        text: `Голосовое · 0:${String(duration).padStart(2, '0')}`,
        timestamp: nowTimeLabel(),
        deliveredAck: true,
      };
      await broadcastChatMessage(msg, {
        kind: 'voice',
        text: msg.text,
        voiceDurationSec: duration,
        voiceMediaFileId: uploadedId ?? undefined,
        voiceMimeType: mimeType || 'audio/mp4',
        voiceAudioDataUrl: uploadedId ? undefined : inlineDataUrl,
      });
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (!isRecordingVoice) {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        setNoticeBanner('Запись голоса не поддерживается в этом браузере.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        voiceChunksRef.current = [];
        voiceStreamRef.current = stream;
        setVoiceSeconds(1);
        setIsRecordingVoice(true);

        const preferredMime =
          typeof MediaRecorder.isTypeSupported === 'function'
            ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) =>
                MediaRecorder.isTypeSupported(m)
              ) ?? ''
            : '';
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          for (const t of stream.getTracks()) t.stop();
          voiceStreamRef.current = null;
          const outMime = recorder.mimeType || preferredMime || 'audio/mp4';
          const blob = new Blob(voiceChunksRef.current, { type: outMime });
          void finishVoiceRecording(blob, outMime);
        };
        recorder.start(250);
      } catch {
        setIsRecordingVoice(false);
        setVoiceSeconds(0);
        setNoticeBanner('Нет доступа к микрофону — разрешите запись звука в настройках.');
      }
      return;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
      mediaRecorderRef.current = null;
    } else {
      setIsRecordingVoice(false);
      setVoiceSeconds(0);
    }
  };

  const handleSendHexVideo = async (blob: Blob, mimeType: string, durationSec: number) => {
    setUploadingMedia(true);
    try {
      const uploadedId = await uploadRelayMedia(blob);
      const localPreviewUrl =
        typeof URL !== 'undefined' ? URL.createObjectURL(blob) : undefined;
      if (!uploadedId) {
        setNoticeBanner(
          'Видео-шестигранник сохранён локально — сервер не принял файл, проверьте связь.'
        );
      }
      const msg: ChatMessage = {
        id: `hex-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        roomId: activeRoomId,
        senderId: profile.userId,
        senderName: myFullName,
        kind: 'hex_video',
        voiceDurationSec: durationSec,
        voiceAudioDataUrl: localPreviewUrl,
        voiceMediaFileId: uploadedId ?? undefined,
        voiceMimeType: mimeType || 'video/webm',
        text: `Видео-шестигранник · 0:${String(durationSec).padStart(2, '0')}`,
        timestamp: nowTimeLabel(),
        deliveredAck: Boolean(uploadedId),
      };
      await broadcastChatMessage(msg, {
        kind: 'hex_video',
        text: msg.text,
        voiceDurationSec: durationSec,
        voiceMediaFileId: uploadedId ?? undefined,
        voiceMimeType: mimeType || 'video/webm',
      });
      setHexVideoOpen(false);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePublishStory = async (payload: {
    mediaKind: 'photo' | 'video' | 'text';
    caption?: string;
    theme?: StoryTheme;
    photoDataUrl?: string;
    videoBlob?: File;
  }) => {
    let mediaFileId: string | undefined;
    let mediaUrl: string | undefined = payload.photoDataUrl;
    let mediaMimeType: string | undefined;

    if (payload.mediaKind === 'video' && payload.videoBlob) {
      mediaMimeType = payload.videoBlob.type || 'video/mp4';
      const uploaded = await uploadRelayMedia(payload.videoBlob);
      if (uploaded) {
        mediaFileId = uploaded;
      } else if (typeof URL !== 'undefined') {
        mediaUrl = URL.createObjectURL(payload.videoBlob);
      }
    }

    const now = Date.now();
    const story: StoryItem = {
      id: `st-${now}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: profile.userId,
      authorName: myFullName,
      authorAvatarUrl: profile.avatarDataUrl,
      mediaKind: payload.mediaKind,
      mediaUrl,
      mediaFileId,
      mediaMimeType,
      caption: payload.caption,
      theme: payload.theme,
      createdAt: now,
      expiresAt: now + 24 * 3600_000,
    };

    setStories((prev) => [...prev.filter((s) => s.expiresAt > now), story].slice(-40));

    // Broadcast compact story envelope to relay (skip oversized base64 images over relay)
    const relayStory: StoryItem =
      story.mediaKind === 'photo' && (story.mediaUrl?.length ?? 0) > 48_000
        ? { ...story, mediaUrl: undefined }
        : story;
    if (relayStory.mediaKind !== 'photo' || relayStory.mediaUrl) {
      const env = JSON.stringify({
        kind: 'story_publish',
        msgId: story.id,
        chatScope: 'general',
        senderName: myFullName,
        story: relayStory,
      });
      await sendGeneralChatRelay(profile.userId, env);
    }
  };

  const handleDeleteStory = (storyId: string) => {
    setStories((prev) => prev.filter((s) => s.id !== storyId));
  };

  const handleReplyToStory = async (story: StoryItem, text: string) => {
    const targetRoomId = dmRoomIdFor(story.authorId);
    setDmRoomIds((prev) => (prev.includes(targetRoomId) ? prev : [targetRoomId, ...prev]));
    const msg: ChatMessage = {
      id: `str-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      roomId: targetRoomId,
      senderId: profile.userId,
      senderName: myFullName,
      kind: 'text',
      text: `Ответ на историю: ${text}`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
    };
    await broadcastChatMessage(msg, { kind: 'text', text: msg.text });
  };

  const handlePlayVoiceMessage = (msg: ChatMessage) => {
    if (playingVoiceMsgId === msg.id && voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      setPlayingVoiceMsgId(null);
      return;
    }
    voiceAudioRef.current?.pause();
    const audioSrc =
      msg.voiceAudioDataUrl ||
      (msg.voiceMediaFileId
        ? resolveRelayMediaUrl(
            msg.voiceMediaFileId,
            `voice-${msg.id}.m4a`,
            msg.voiceMimeType || 'audio/mp4'
          )
        : undefined);
    if (!audioSrc) {
      setNoticeBanner('Аудиодорожка недоступна.');
      return;
    }
    const audio = new Audio(audioSrc);
    voiceAudioRef.current = audio;
    setPlayingVoiceMsgId(msg.id);
    audio.onended = () => setPlayingVoiceMsgId(null);
    audio.onerror = () => {
      setPlayingVoiceMsgId(null);
      setNoticeBanner('Не удалось воспроизвести голосовое сообщение.');
    };
    audio.play().catch(() => setPlayingVoiceMsgId(null));
  };

  // Silent paired Scripture synchronization (keeps live chat clean; both users see the passage & analogy in sync)
  const handleSyncPassage = async (payload: ScriptureSyncPayload) => {
    setSyncedPassage(payload);
    const envelope = JSON.stringify({
      kind: 'scripture_state',
      roomId: GENERAL_ROOM_ID,
      senderName: myFullName,
      scriptureRef: payload,
    });
    await sendGeneralChatRelay(profile.userId, envelope);
  };

  // Optional explicit quote post only when user chooses "В чат"
  const handlePostQuoteToChat = async (payload: ScriptureSyncPayload) => {
    setSyncedPassage(payload);
    const msg: ChatMessage = {
      id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      roomId: activeRoomId,
      senderId: profile.userId,
      senderName: myFullName,
      kind: 'scripture_sync',
      scriptureRef: payload,
      text: `${payload.bookTitle} ${payload.chapter}:${payload.verse} — «${payload.verseText}»`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
    };
    await broadcastChatMessage(msg, {
      kind: 'scripture_sync',
      scriptureRef: payload,
      text: msg.text,
    });
  };

  const startMeeting = (opts: {
    meetingId?: string;
    title: string;
    isVideo: boolean;
    invitePeerId?: string;
  }) => {
    const meetingId = opts.meetingId ?? generateMeetingCode();
    setIncomingInvite(null);
    setActiveMeeting({
      meetingId,
      title: opts.title,
      isVideo: opts.isVideo,
      invitePeerId: opts.invitePeerId,
    });
  };

  const shareGuestInviteLink = async (label?: string, isVideo = true) => {
    const meetingId = generateMeetingCode();
    const inviteUrl = buildGuestCallInviteUrl(meetingId, myFullName);
    let sharedOrCopied = false;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Видеозвонок НА ГРАНИ',
          text: label
            ? `${label}, присоединяйся ко мне на связь в НА ГРАНИ:`
            : 'Присоединяйся на звонок в НА ГРАНИ прямо в браузере:',
          url: inviteUrl,
        });
        sharedOrCopied = true;
      } catch {
        // User canceled share or unsupported on desktop — fall back to clipboard
      }
    }

    if (!sharedOrCopied && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        sharedOrCopied = true;
      } catch {
        // ignore clipboard failure
      }
    }

    setContactStatusHint(
      sharedOrCopied
        ? `Ссылка-звонок ${meetingId} скопирована — отправьте её другу и ждите в комнате.`
        : `Код комнаты: ${meetingId}. Отправьте ссылку: ${inviteUrl}`
    );

    startMeeting({
      meetingId,
      title: label ? `Звонок · ${label}` : `Звонок по ссылке ${meetingId}`,
      isVideo,
    });
  };

  const resolveAndMatchContacts = async (entries: Array<{ name: string; phone: string }>) => {
    if (entries.length === 0) return;
    setContactSyncBusy(true);
    setContactStatusHint(null);
    try {
      const hashedEntries: Array<{ localName: string; phoneMask: string; phoneHash: string }> = [];
      for (const entry of entries) {
        const hash = await hashPhoneClientSide(entry.phone);
        if (hash) {
          hashedEntries.push({
            localName: entry.name.trim() || 'Контакт',
            phoneMask: maskPhoneDisplay(entry.phone),
            phoneHash: hash,
          });
        }
      }

      if (hashedEntries.length === 0) {
        setContactStatusHint('Не найдено корректных номеров для создания SHA-256 отпечатка.');
        return;
      }

      const matches = await matchContactsRelay(
        hashedEntries.map((h) => h.phoneHash),
        recentPeers
      );
      const matchByHash = new Map<string, MessengerMember>();
      for (const m of matches) {
        if (m.phoneHash) matchByHash.set(m.phoneHash, m);
      }

      if (matches.length > 0) {
        setRecentPeers((prev) => {
          const map = new Map(prev.map((p) => [p.userId, p]));
          for (const m of matches) {
            if (m.userId !== profile.userId) map.set(m.userId, { ...map.get(m.userId), ...m });
          }
          return Array.from(map.values());
        });
      }

      const nextList: DiscoveredContact[] = hashedEntries.map((item) => ({
        localName: item.localName,
        phoneMask: item.phoneMask,
        phoneHash: item.phoneHash,
        matchedMember: matchByHash.get(item.phoneHash),
      }));

      setDiscoveredContacts((prev) => {
        const merged = new Map(prev.map((c) => [c.phoneHash, c]));
        for (const c of nextList) merged.set(c.phoneHash, c);
        return Array.from(merged.values());
      });

      const foundCount = nextList.filter((c) => Boolean(c.matchedMember)).length;
      setContactStatusHint(
        foundCount > 0
          ? `Проверено по SHA-256: ${nextList.length}. Уже в НА ГРАНИ: ${foundCount}.`
          : `Проверено по SHA-256: ${nextList.length}. Пока нет в сети — позвоните по ссылке ниже.`
      );
    } finally {
      setContactSyncBusy(false);
    }
  };

  const handlePickDeviceContacts = async () => {
    const navWithContacts = navigator as Navigator & {
      contacts?: {
        select: (
          props: string[],
          opts?: { multiple?: boolean }
        ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
      };
    };

    if (!navWithContacts.contacts || typeof navWithContacts.contacts.select !== 'function') {
      setContactStatusHint(
        'В этом браузере прямой выбор контактов недоступен. Используйте импорт .vcf файла или введите номер ниже.'
      );
      return;
    }

    try {
      const picked = await navWithContacts.contacts.select(['name', 'tel'], { multiple: true });
      const normalized = picked
        .map((item) => ({
          name: item.name?.[0] ?? 'Контакт',
          phone: item.tel?.[0] ?? '',
        }))
        .filter((x) => Boolean(normalizePhoneDigits(x.phone)));
      await resolveAndMatchContacts(normalized);
    } catch {
      setContactStatusHint('Выбор контактов отменён.');
    }
  };

  const handleVCardFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const text = await file.text();
    const parsed = parseVCardEntries(text);
    if (parsed.length === 0) {
      setContactStatusHint('В выбранном файле не найдено номеров телефонов (.vcf).');
      return;
    }
    await resolveAndMatchContacts(parsed);
  };

  const handleLookupManualPhone = async () => {
    const raw = manualPhoneCheck.trim();
    if (!raw) return;
    if (!normalizePhoneDigits(raw)) {
      setContactStatusHint('Введите корректный номер телефона.');
      return;
    }
    setManualPhoneCheck('');
    await resolveAndMatchContacts([{ name: raw, phone: raw }]);
  };

  const handleJoinByCodeOrId = async () => {
    const raw = joinCodeInput.trim();
    if (!raw) return;
    setJoinCodeInput('');

    // 1. Direct PLN-... Crypto-ID
    if (raw.toUpperCase().startsWith('PLN-')) {
      const targetId = raw;
      const peer = recentPeers.find((p) => p.userId === targetId);
      startMeeting({
        title: peer ? `${peer.firstName} ${peer.lastName}`.trim() : targetId,
        isVideo: true,
        invitePeerId: targetId,
      });
      return;
    }

    // 2. @handle search across directory & peers (refresh /members first so newly joined users match immediately)
    if (raw.startsWith('@')) {
      const cleanHandle = normalizeHandle(raw);
      let pool = recentPeers;
      if (!pool.some((p) => p.handle?.toLowerCase() === cleanHandle)) {
        const fresh = await fetchRelayMembers();
        if (fresh) {
          const others = fresh.filter((m) => m.userId !== profile.userId);
          pool = others;
          if (others.length > 0) {
            setRecentPeers((prev) => {
              const map = new Map(prev.map((m) => [m.userId, m]));
              for (const m of others) map.set(m.userId, { ...map.get(m.userId), ...m });
              return Array.from(map.values());
            });
          }
        }
      }
      const peer = pool.find((p) => p.handle?.toLowerCase() === cleanHandle);
      if (peer) {
        startMeeting({
          title: `${peer.firstName} ${peer.lastName}`.trim(),
          isVideo: true,
          invitePeerId: peer.userId,
        });
      } else {
        setNoticeBanner(`Пользователь ${cleanHandle} пока не найден в сети.`);
      }
      return;
    }

    // 3. Phone number blind hash lookup (if 7+ digits and doesn't start with NGR-)
    if (!raw.toUpperCase().startsWith('NGR-') && normalizePhoneDigits(raw)) {
      await resolveAndMatchContacts([{ name: raw, phone: raw }]);
      return;
    }

    // 4. Meeting Room code (NGR-XXXX)
    const normalizedCode = raw.toUpperCase();
    startMeeting({
      meetingId: normalizedCode,
      title: `Видеовстреча ${normalizedCode}`,
      isVideo: true,
    });
  };

  const handleCopyMyId = () => {
    navigator.clipboard?.writeText(profile.userId).catch(() => {});
    setCopiedMyId(true);
    window.setTimeout(() => setCopiedMyId(false), 1800);
  };

  return (
    <div
      className={
        embedded
          ? 'relative w-full h-dvh lg:h-[calc(100dvh-3.5rem)] bg-[#080A0F] text-[#F5F2EB] flex flex-col lg:flex-row overflow-hidden'
          : 'fixed inset-0 z-[70] bg-[#080A0F] text-[#F5F2EB] flex flex-col lg:flex-row'
      }
    >
      {/* Desktop Secondary Column — НА ГРАНИ Conversations & Sub-Navigation */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:shrink-0 bg-[#0A0D14] border-r border-white/[0.07] h-full">
        <div className="p-4 border-b border-white/[0.07] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-luxury text-lg font-semibold tracking-[0.14em] text-[#E7CFA2] uppercase whitespace-nowrap">
                НА ГРАНИ
              </div>
              <div className="text-xs text-[#8C8881]">
                {relayOnline === false ? 'Нет связи с сервером' : `На связи · ${recentPeers.length + 1}`}
              </div>
            </div>
            {!embedded && onCloseMessenger && (
              <button
                type="button"
                onClick={onCloseMessenger}
                aria-label="Вернуться на главный экран"
                className="min-h-[34px] px-2.5 rounded-lg hover:bg-white/[0.05] text-xs font-medium text-[#C8B99B] inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
            )}
          </div>

          {/* Sub-section segmented switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#06080E] border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setSection('chat')}
              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'chat'
                  ? 'bg-[#171E2E] text-[#E7CFA2]'
                  : 'text-[#8C8881] hover:text-[#DFD8CA]'
              }`}
            >
              <span>Чаты</span>
              {totalUnreadCount > 0 && (
                <span className="text-[10px] font-mono tabular-nums text-[#E7CFA2]">
                  {totalUnreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSection('calls')}
              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap ${
                section === 'calls'
                  ? 'bg-[#171E2E] text-[#E7CFA2]'
                  : 'text-[#8C8881] hover:text-[#DFD8CA]'
              }`}
            >
              Звонки
            </button>
            <button
              type="button"
              onClick={() => setSection('streams')}
              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'streams'
                  ? 'bg-[#171E2E] text-[#E7CFA2]'
                  : 'text-[#8C8881] hover:text-[#DFD8CA]'
              }`}
            >
              <span>Стримы</span>
              {liveStreams.length > 0 && (
                <span className="text-[10px] font-mono tabular-nums text-rose-400">
                  {liveStreams.length}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              startMeeting({
                title: 'Видеовстреча НА ГРАНИ',
                isVideo: true,
              })
            }
            className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span>Новая видеовстреча</span>
          </button>
        </div>

        {/* Persistent Conversation & Contacts List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <div className="space-y-1">
            <div className="px-2 pb-1 flex items-center justify-between text-[11px] text-[#7E7A72]">
              <span>Диалоги</span>
              <button
                type="button"
                onClick={() => setNewDmModalOpen(true)}
                className="text-[#C8B99B] hover:text-[#E7CFA2] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Написать</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSection('chat');
                setActiveRoomId(GENERAL_ROOM_ID);
              }}
              className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                section === 'chat' && activeRoomId === GENERAL_ROOM_ID
                  ? 'bg-[#151B2A] border border-[#D6B87C]/30 text-[#F5F2EB]'
                  : 'hover:bg-white/[0.04] border border-transparent text-[#CFC8BB]'
              }`}
            >
              <div className="w-9 h-9 rounded-full bg-[#D6B87C]/15 border border-[#D6B87C]/30 flex items-center justify-center text-[#E7CFA2] shrink-0">
                <MessageCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">Общий чат</div>
                <div className="text-[11px] text-[#8C8881] truncate">Все участники сообщества</div>
              </div>
              {(unreadByRoom[GENERAL_ROOM_ID] ?? 0) > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D6B87C] text-[#080A0F] text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                  {unreadByRoom[GENERAL_ROOM_ID]}
                </span>
              )}
            </button>

            {dmRoomIds.map((rid) => {
              const pid = peerIdFromRoom(rid);
              const peer = pid ? recentPeers.find((p) => p.userId === pid) : undefined;
              const label = peer ? `${peer.firstName} ${peer.lastName}`.trim() : pid || 'Чат';
              const unread = unreadByRoom[rid] ?? 0;
              const active = section === 'chat' && activeRoomId === rid;
              return (
                <button
                  key={rid}
                  type="button"
                  onClick={() => {
                    setSection('chat');
                    setActiveRoomId(rid);
                  }}
                  className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#151B2A] border border-[#D6B87C]/30 text-[#F5F2EB]'
                      : 'hover:bg-white/[0.04] border border-transparent text-[#CFC8BB]'
                  }`}
                >
                  <div className="w-9 h-9 rounded-full bg-[#131824] border border-white/[0.08] flex items-center justify-center text-xs font-semibold text-[#E7CFA2] shrink-0">
                    {label.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{label}</div>
                    <div className="text-[11px] font-mono text-[#7E7A72] truncate">
                      {peer?.handle || pid}
                    </div>
                  </div>
                  {unread > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D6B87C] text-[#080A0F] text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {recentPeers.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-white/[0.06]">
              <div className="px-2 pb-1 text-[11px] text-[#7E7A72]">
                Участники · {recentPeers.length}
              </div>
              {recentPeers.slice(0, 12).map((peer) => {
                const name = `${peer.firstName} ${peer.lastName}`.trim() || peer.userId;
                return (
                  <div
                    key={peer.userId}
                    className="px-2 py-1.5 rounded-lg hover:bg-white/[0.04] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => openDirectChat(peer.userId, name)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[#E8E2D7] truncate">{name}</div>
                      <div className="text-[10px] font-mono text-[#7E7A72] truncate">
                        {peer.handle || peer.userId}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        startMeeting({
                          title: name,
                          isVideo: true,
                          invitePeerId: peer.userId,
                        })
                      }
                      aria-label={`Видеозвонок ${name}`}
                      className="w-8 h-8 rounded-lg hover:bg-[#D6B87C]/15 text-[#C8B99B] inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Video className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          className="p-3 border-t border-white/[0.07] hover:bg-white/[0.04] flex items-center gap-3 text-left cursor-pointer transition-colors"
        >
          <div className="w-9 h-9 rounded-full p-[1px] bg-gradient-to-br from-[#E7CFA2] to-[#8F7648] shrink-0">
            <div className="w-full h-full rounded-full bg-[#080A0F] overflow-hidden flex items-center justify-center">
              {profile.avatarDataUrl ? (
                <img
                  src={profile.avatarDataUrl}
                  alt={profile.firstName}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className="w-4 h-4 text-[#C8B99B]" />
              )}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#F5F2EB] truncate">{myFullName}</div>
            <div className="text-[11px] font-mono text-[#8C8881] truncate">{profile.userId}</div>
          </div>
        </button>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {section === 'chat' ? (
          /* VIEW 1: GENERAL CHAT */
          <div className="flex flex-col h-full bg-[#080A0F]">
            <header className="h-14 px-3 sm:px-5 bg-[#0D1017] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {activeDmPeerId ? (
                  <button
                    type="button"
                    onClick={() => setActiveRoomId(GENERAL_ROOM_ID)}
                    aria-label="Вернуться в общий чат"
                    className="min-h-[42px] min-w-[40px] -ml-1 rounded-full hover:bg-white/[0.05] text-[#C8B99B] inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                ) : onCloseMessenger ? (
                  <button
                    type="button"
                    onClick={onCloseMessenger}
                    aria-label="Закрыть мессенджер"
                    className="lg:hidden min-h-[42px] min-w-[40px] -ml-1 rounded-full hover:bg-white/[0.05] text-[#C8B99B] inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                ) : null}

                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h1 className="text-[17px] font-semibold text-[#F5F2EB] truncate">
                      {activeDmPeerId ? activeDmTitle : 'Общий чат'}
                    </h1>
                    <span
                      title={
                        relayOnline === true
                          ? 'Сервер связи подключён'
                          : relayOnline === false
                            ? 'Нет связи с сервером'
                            : 'Подключение к серверу...'
                      }
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        relayOnline === true
                          ? 'bg-emerald-400'
                          : relayOnline === false
                            ? 'bg-rose-400'
                            : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                  </div>
                  <p className="text-xs text-[#8C8881] truncate">
                    {activeDmPeerId
                      ? `Личный чат · ${activeDmPeer?.handle || activeDmPeerId}`
                      : `${relayOnline === false ? 'Нет связи с сервером' : 'На связи'} · ${recentPeers.length + 1} в сети · ${profile.userId}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setNewDmModalOpen(true)}
                  title="Новый личный чат"
                  aria-label="Начать личный чат"
                  className="min-h-[42px] min-w-[40px] rounded-full hover:bg-white/[0.05] text-[#C8B99B] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-[18px] h-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() => setScriptureModalOpen(true)}
                  title="Писание"
                  aria-label="Открыть Писание"
                  className="min-h-[42px] min-w-[40px] rounded-full hover:bg-white/[0.05] text-[#C8B99B] flex items-center justify-center cursor-pointer"
                >
                  <BookOpen className="w-[18px] h-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startMeeting(
                      activeDmPeerId
                        ? {
                            title: activeDmTitle,
                            isVideo: false,
                            invitePeerId: activeDmPeerId,
                          }
                        : {
                            meetingId: GENERAL_MEETING_ID,
                            title: 'Аудиозвонок',
                            isVideo: false,
                          }
                    )
                  }
                  title="Аудиозвонок"
                  aria-label="Аудиозвонок"
                  className="min-h-[42px] min-w-[40px] rounded-full hover:bg-white/[0.05] text-[#DFD8CA] flex items-center justify-center cursor-pointer"
                >
                  <Phone className="w-[18px] h-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startMeeting(
                      activeDmPeerId
                        ? {
                            title: activeDmTitle,
                            isVideo: true,
                            invitePeerId: activeDmPeerId,
                          }
                        : {
                            meetingId: GENERAL_MEETING_ID,
                            title: 'Видеовстреча НА ГРАНИ',
                            isVideo: true,
                          }
                    )
                  }
                  title="Видеовстреча"
                  aria-label="Начать видеовстречу"
                  className="min-h-[40px] px-3 rounded-full bg-[#D6B87C]/15 hover:bg-[#D6B87C]/25 border border-[#D6B87C]/40 text-[#E7CFA2] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Video className="w-4 h-4" />
                  <span className="hidden sm:inline">Видеовстреча</span>
                </button>

                <button
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  aria-label="Профиль"
                  className="lg:hidden min-h-[40px] min-w-[40px] rounded-full hover:bg-white/[0.05] text-[#C8B99B] flex items-center justify-center cursor-pointer"
                >
                  <User className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* 24h Hex-Framed Stories Bar */}
            <StoriesBar
              myUserId={profile.userId}
              myName={myFullName}
              myAvatarUrl={profile.avatarDataUrl}
              stories={stories}
              seenIds={seenStoryIds}
              resolveVideoUrl={(st) =>
                st.mediaUrl ||
                (st.mediaFileId
                  ? resolveRelayMediaUrl(st.mediaFileId, `story-${st.id}.mp4`, st.mediaMimeType)
                  : undefined)
              }
              onPublishStory={handlePublishStory}
              onMarkSeen={handleMarkStorySeen}
              onDeleteStory={handleDeleteStory}
              onReplyToStory={handleReplyToStory}
            />

            {/* Mobile Chat Thread Switcher Bar (desktop uses persistent left column) */}
            <div className="lg:hidden px-3 sm:px-5 py-1.5 bg-[#0A0D14] border-b border-white/[0.06] flex items-center gap-2 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => setActiveRoomId(GENERAL_ROOM_ID)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  activeRoomId === GENERAL_ROOM_ID
                    ? 'bg-[#D6B87C]/20 text-[#E7CFA2] border border-[#D6B87C]/45'
                    : 'bg-[#121622] text-[#A8A298] hover:text-[#F5F2EB] border border-white/[0.06]'
                }`}
              >
                <span>Общий чат</span>
                {(unreadByRoom[GENERAL_ROOM_ID] ?? 0) > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-[#D6B87C] text-[#080A0F] text-[10px] font-bold tabular-nums">
                    {unreadByRoom[GENERAL_ROOM_ID]}
                  </span>
                )}
              </button>

              {dmRoomIds.map((rid) => {
                const pid = peerIdFromRoom(rid);
                const peer = pid ? recentPeers.find((p) => p.userId === pid) : undefined;
                const label = peer
                  ? `${peer.firstName} ${peer.lastName}`.trim()
                  : pid || 'Чат';
                const unread = unreadByRoom[rid] ?? 0;
                const active = activeRoomId === rid;
                return (
                  <div
                    key={rid}
                    className={`min-h-[34px] rounded-lg inline-flex items-center shrink-0 border transition-colors ${
                      active
                        ? 'bg-[#D6B87C]/20 text-[#E7CFA2] border-[#D6B87C]/45'
                        : 'bg-[#121622] text-[#A8A298] hover:text-[#F5F2EB] border-white/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveRoomId(rid)}
                      className="min-h-[32px] pl-3 pr-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="max-w-[130px] truncate">{label}</span>
                      {unread > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-[#D6B87C] text-[#080A0F] text-[10px] font-bold tabular-nums">
                          {unread}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDmRoomIds((prev) => prev.filter((id) => id !== rid));
                        if (activeRoomId === rid) {
                          setActiveRoomId(GENERAL_ROOM_ID);
                        }
                      }}
                      aria-label={`Скрыть вкладку ${label}`}
                      className="pr-2 py-1 text-[#7E7A72] hover:text-[#F5F2EB] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setNewDmModalOpen(true)}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#121622] hover:bg-[#192031] border border-white/[0.08] text-xs text-[#C8B99B] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Написать</span>
              </button>
            </div>

            {noticeBanner && (
              <div className="px-4 py-2 bg-[#121622] border-b border-white/[0.07] flex items-center justify-between gap-2 text-xs text-[#C8B99B] shrink-0">
                <span>{noticeBanner}</span>
                <button
                  type="button"
                  onClick={() => setNoticeBanner(null)}
                  className="p-1 text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {syncedPassage && (
              <button
                type="button"
                onClick={() => setScriptureModalOpen(true)}
                className="px-4 py-2 bg-[#0B0E16] border-b border-white/[0.06] flex items-center justify-between gap-3 text-left cursor-pointer shrink-0"
              >
                <div className="min-w-0 border-l-2 border-[#D6B87C] pl-2.5 space-y-0.5">
                  <div className="text-xs truncate">
                    <span className="font-semibold text-[#C8B99B]">
                      {syncedPassage.bookTitle} {syncedPassage.chapter}:{syncedPassage.verse}
                    </span>
                    <span className="text-[#B8B1A5] ml-2">«{syncedPassage.verseText}»</span>
                  </div>
                  {syncedPassage.analogy && (
                    <div className="text-[11px] text-[#9E978B] truncate">
                      <span className="text-[#E7CFA2]">Аналогия:</span>{' '}
                      {syncedPassage.analogy.bookTitle} {syncedPassage.analogy.chapter}:
                      {syncedPassage.analogy.verse} — «{syncedPassage.analogy.verseText}»
                    </div>
                  )}
                </div>
                <span className="text-xs font-medium text-[#C8B99B] shrink-0">В связке</span>
              </button>
            )}

            {/* Chat Messages */}
            <div
              ref={chatScrollRef}
              className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 space-y-2.5 relative bg-[#07090F]"
            >
              {/* WhatsApp/Telegram style dense chaotic scattered doodle wallpaper pattern */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-[0.14] select-none">
                <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <pattern id="naGraniDoodleWall" x="0" y="0" width="220" height="220" patternUnits="userSpaceOnUse">
                      <g stroke="#D6B87C" strokeWidth="1.1" fill="none" strokeLinecap="round" strokeLinejoin="round">
                        {/* Envelope */}
                        <g transform="translate(15, 18) rotate(-14) scale(0.85)">
                          <rect x="0" y="0" width="24" height="15" rx="2.5" />
                          <path d="M0 2 L12 10 L24 2" />
                        </g>
                        {/* Mic */}
                        <g transform="translate(130, 22) rotate(19) scale(0.8)">
                          <rect x="0" y="0" width="8" height="14" rx="4" />
                          <path d="M-4 7 A6 6 0 0 0 12 7 M4 14 L4 19 M1 19 L7 19" />
                        </g>
                        {/* Heart */}
                        <g transform="translate(75, 85) rotate(-28) scale(0.75)">
                          <path d="M10 20 C10 16 5 15 2 17 C-1 15 -6 16 -6 20 C-6 25 2 30 2 30 C2 30 10 25 10 20 Z" />
                        </g>
                        {/* Phone */}
                        <g transform="translate(170, 90) rotate(12) scale(0.8)">
                          <path d="M0 0 C0 -2 2 -4 4 -4 L8 -4 C10 -4 12 -2 12 0 L12 5 C12 7 10 9 8 9 L4 9 C2 9 0 7 0 5 Z" />
                        </g>
                        {/* Coin */}
                        <g transform="translate(25, 140) rotate(-22) scale(0.8)">
                          <circle cx="8" cy="8" r="7" />
                          <text x="5" y="11" fontSize="9" fill="#D6B87C" stroke="none">₽</text>
                        </g>
                        {/* Shield */}
                        <g transform="translate(110, 150) rotate(24) scale(0.78)">
                          <path d="M8 2 L14 5 L14 11 C14 15 8 18 8 18 C8 18 2 15 2 11 L2 5 Z" />
                        </g>
                        {/* Sparkle */}
                        <g transform="translate(180, 175) rotate(-18) scale(0.82)">
                          <path d="M8 0 L10 5 L15 8 L10 11 L8 16 L6 11 L1 8 L6 5 Z" />
                        </g>
                        {/* Key */}
                        <g transform="translate(85, 195) rotate(32) scale(0.78)">
                          <circle cx="10" cy="10" r="3.5" />
                          <path d="M12 8 L20 2 M18 4 L20 6" />
                        </g>
                        {/* Mini Plane */}
                        <g transform="translate(10, 85) rotate(40) scale(0.75)">
                          <path d="M8 2 L10 6 L14 7 L10 10 L11 14 L8 12 L5 14 L6 10 L2 7 L6 6 Z" />
                        </g>
                      </g>
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#naGraniDoodleWall)" />
                </svg>
              </div>
              <div className="max-w-3xl mx-auto space-y-2.5">
                {(() => {
                  const visibleMessages = messages.filter((m) => m.roomId === activeRoomId);
                  return (
                    <>
                      {visibleMessages.length === 0 && (
                        <div className="py-12 text-center space-y-2 max-w-md mx-auto">
                          <Shield className="w-7 h-7 text-[#C8B99B] mx-auto" />
                          <div className="text-sm font-medium text-[#DFD8CA]">
                            {activeDmPeerId ? `Личный чат: ${activeDmTitle}` : 'Общий чат НА ГРАНИ'}
                          </div>
                          <p className="text-xs text-[#8C8881] leading-relaxed">
                            {activeDmPeerId
                              ? 'Личные сообщения, голосовые, файлы и звонки 1-на-1 через сервер НА ГРАНИ.'
                              : 'Текстовые и голосовые сообщения, фото, видео, файлы и видеовстречи без ограничений.'}
                          </p>
                        </div>
                      )}

                      {visibleMessages.map((msg) => {
                        const isMine = msg.senderId === profile.userId;
                        const resolvedMediaUrl = msg.media
                          ? msg.media.objectUrl ||
                            (msg.media.mediaFileId
                              ? resolveRelayMediaUrl(
                                  msg.media.mediaFileId,
                                  msg.media.fileName,
                                  msg.media.mediaMimeType
                                )
                              : undefined)
                          : undefined;

                        if (msg.kind === 'hex_video') {
                          const hexSrc =
                            msg.voiceAudioDataUrl ||
                            (msg.voiceMediaFileId
                              ? resolveRelayMediaUrl(
                                  msg.voiceMediaFileId,
                                  `hex-${msg.id}.webm`,
                                  msg.voiceMimeType || 'video/webm'
                                )
                              : '');
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1`}
                            >
                              {!isMine && (
                                <span className="text-xs font-semibold text-[#C8B99B] px-1">
                                  {msg.senderName}
                                </span>
                              )}
                              {hexSrc ? (
                                <HexVideoNoteBubble
                                  src={hexSrc}
                                  durationSec={msg.voiceDurationSec}
                                  isMine={isMine}
                                  label={msg.timestamp}
                                />
                              ) : (
                                <span className="text-xs text-[#9B9488] px-2">
                                  {msg.text} (файл недоступен)
                                </span>
                              )}
                            </div>
                          );
                        }

                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 space-y-1 ${
                                isMine
                                  ? 'bg-[#192031] rounded-br-sm text-[#F5F2EB]'
                                  : 'bg-[#11151E] rounded-bl-sm text-[#F5F2EB]'
                              }`}
                            >
                              {!isMine && (
                                <div className="flex items-center justify-between gap-2.5 text-xs pb-0.5">
                                  <span className="font-semibold text-[#C8B99B]">{msg.senderName}</span>
                                  <div className="flex items-center gap-2">
                                    {!activeDmPeerId && (
                                      <button
                                        type="button"
                                        onClick={() => openDirectChat(msg.senderId, msg.senderName)}
                                        className="text-[11px] text-[#8C8881] hover:text-[#E7CFA2] cursor-pointer"
                                      >
                                        Написать
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        startMeeting({
                                          title: msg.senderName,
                                          isVideo: true,
                                          invitePeerId: msg.senderId,
                                        })
                                      }
                                      className="text-[11px] text-[#8C8881] hover:text-[#E7CFA2] cursor-pointer"
                                    >
                                      Позвонить
                                    </button>
                                  </div>
                                </div>
                              )}

                              {msg.kind === 'sticker' && msg.stickerId ? (
                                <div className="flex flex-col items-center gap-1.5 py-1">
                                  <PilgrimStickerArt stickerId={msg.stickerId} />
                                  <p className="text-xs text-[#DFD8CA] text-center">{msg.text}</p>
                                </div>
                              ) : msg.kind === 'media' && msg.media ? (
                                <div className="space-y-1.5">
                                  {msg.media.mediaType === 'photo' && (msg.media.thumbnailDataUrl || resolvedMediaUrl) ? (
                                    <div className="space-y-1">
                                      <img
                                        src={msg.media.thumbnailDataUrl || resolvedMediaUrl}
                                        alt={msg.media.fileName}
                                        className="rounded-xl max-h-60 object-cover"
                                        referrerPolicy="no-referrer"
                                      />
                                      {resolvedMediaUrl && (
                                        <a
                                          href={resolvedMediaUrl}
                                          download={msg.media.fileName}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[11px] text-[#C8B99B] hover:text-[#E7CFA2]"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Скачать оригинал</span>
                                        </a>
                                      )}
                                    </div>
                                  ) : msg.media.mediaType === 'video' && resolvedMediaUrl ? (
                                    <video
                                      src={resolvedMediaUrl}
                                      controls
                                      playsInline
                                      className="rounded-xl max-h-60 w-full bg-black"
                                    />
                                  ) : msg.media.mediaType === 'audio' ? (
                                    <div className="rounded-xl bg-[#0B0E16] p-3 space-y-2">
                                      <div className="flex items-center gap-2.5">
                                        <Music className="w-5 h-5 text-[#E7CFA2] shrink-0" />
                                        <span className="text-xs font-medium text-[#F5F2EB] truncate">
                                          {msg.media.fileName}
                                        </span>
                                      </div>
                                      {resolvedMediaUrl && (
                                        <audio
                                          src={resolvedMediaUrl}
                                          controls
                                          className="w-full h-8"
                                        />
                                      )}
                                    </div>
                                  ) : (
                                    <div className="rounded-xl bg-[#0B0E16] p-3 flex items-center justify-between gap-2.5">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        {msg.media.mediaType === 'video' ? (
                                          <Video className="w-5 h-5 text-[#C8B99B] shrink-0" />
                                        ) : (
                                          <FileArchive className="w-5 h-5 text-[#C8B99B] shrink-0" />
                                        )}
                                        <span className="text-xs text-[#DFD8CA] truncate">
                                          {msg.media.fileName}
                                        </span>
                                      </div>
                                      {resolvedMediaUrl && (
                                        <a
                                          href={resolvedMediaUrl}
                                          download={msg.media.fileName}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          aria-label={`Скачать ${msg.media.fileName}`}
                                          className="p-1.5 rounded-lg bg-[#D6B87C]/15 text-[#E7CFA2] shrink-0"
                                        >
                                          <Download className="w-4 h-4" />
                                        </a>
                                      )}
                                    </div>
                                  )}
                                  <p className="text-xs text-[#B5AFA3]">{msg.text}</p>
                                </div>
                              ) : msg.kind === 'voice' ? (
                                <button
                                  type="button"
                                  onClick={() => handlePlayVoiceMessage(msg)}
                                  className="flex items-center gap-2.5 py-0.5 cursor-pointer text-left"
                                >
                                  <span className="w-8 h-8 rounded-full bg-[#D6B87C] text-[#080A0F] flex items-center justify-center shrink-0">
                                    {playingVoiceMsgId === msg.id ? (
                                      <Pause className="w-4 h-4" />
                                    ) : (
                                      <Play className="w-4 h-4 ml-0.5" />
                                    )}
                                  </span>
                                  <span className="text-sm text-[#F5F2EB] font-medium tabular-nums">
                                    {msg.text}
                                  </span>
                                </button>
                              ) : msg.kind === 'scripture_sync' && msg.scriptureRef ? (
                                <div className="border-l-2 border-[#D6B87C] pl-3 py-0.5 space-y-1">
                                  <div className="text-xs font-semibold text-[#C8B99B]">
                                    {msg.scriptureRef.bookTitle} {msg.scriptureRef.chapter}:
                                    {msg.scriptureRef.verse}
                                  </div>
                                  <p className="font-luxury text-[17px] text-[#F5F2EB] leading-snug">
                                    «{msg.scriptureRef.verseText}»
                                  </p>
                                </div>
                              ) : (
                                <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                                  {msg.text}
                                </p>
                              )}

                              <div className="flex items-center justify-end gap-1 text-[11px] text-[#7E7A72]">
                                <span className="tabular-nums">{msg.timestamp}</span>
                                {isMine && <CheckCheck className="w-3.5 h-3.5 text-[#C8B99B]" />}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  );
                })()}
              </div>
            </div>

            {stickerOpen && (
              <div className="px-3 pb-2 max-w-3xl w-full mx-auto shrink-0">
                <CustomStickerPicker
                  onSelectSticker={(st) => void handleSendSticker(st)}
                  onClose={() => setStickerOpen(false)}
                />
              </div>
            )}

            {/* Composer */}
            <div className="px-2.5 sm:px-4 py-2 bg-[#0D1017] border-t border-white/[0.07] shrink-0">
              <div className="max-w-3xl mx-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStickerOpen((o) => !o)}
                  aria-label="Стикеры"
                  className={`min-h-[44px] min-w-[40px] flex items-center justify-center rounded-full cursor-pointer transition-colors ${
                    stickerOpen
                      ? 'text-[#E7CFA2] bg-white/[0.06]'
                      : 'text-[#8C8881] hover:text-[#DFD8CA]'
                  }`}
                >
                  <Smile className="w-5 h-5" />
                </button>

                <label
                  aria-label="Прикрепить фото, видео, музыку или файл"
                  className={`min-h-[44px] min-w-[40px] flex items-center justify-center rounded-full text-[#8C8881] hover:text-[#DFD8CA] cursor-pointer ${
                    uploadingMedia ? 'opacity-50 pointer-events-none animate-pulse' : ''
                  }`}
                >
                  <Paperclip className="w-5 h-5" />
                  <input
                    type="file"
                    accept="image/*,video/*,audio/*,.pdf,.zip,.rar,.7z,.doc,.docx"
                    disabled={uploadingMedia}
                    onChange={(e) => void handleAttachMedia(e)}
                    className="sr-only"
                  />
                </label>

                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendText();
                    }
                  }}
                  placeholder={
                    uploadingMedia
                      ? 'Загрузка файла на сервер...'
                      : activeDmPeerId
                        ? `Написать лично (${activeDmTitle})...`
                        : 'Написать в общий чат...'
                  }
                  className="flex-1 min-w-0 min-h-[44px] px-4 rounded-full bg-[#151926] border border-white/[0.06] focus:border-[#D6B87C]/45 text-[15px] text-[#F5F2EB] placeholder:text-[#7E7A72] outline-none"
                />

                {draftText.trim().length > 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleSendText()}
                    aria-label="Отправить"
                    className="min-h-[44px] min-w-[44px] rounded-full bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex items-center gap-0.5 shrink-0">
                    {!isRecordingVoice && (
                      <button
                        type="button"
                        onClick={() => setHexVideoOpen(true)}
                        aria-label="Видео-шестигранник"
                        title="Видео-шестигранник"
                        className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-full text-[#C8B99B] hover:text-[#FFF3D6] hover:bg-white/[0.05] cursor-pointer transition-colors"
                      >
                        <Hexagon className="w-5 h-5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleVoiceRecord()}
                      aria-label={isRecordingVoice ? 'Остановить запись' : 'Голосовое сообщение'}
                      className={`min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-full cursor-pointer transition-colors ${
                        isRecordingVoice
                          ? 'bg-rose-900/70 text-rose-100'
                          : 'text-[#8C8881] hover:text-[#DFD8CA]'
                      }`}
                    >
                      {isRecordingVoice ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                      {isRecordingVoice && (
                        <span className="font-mono text-xs tabular-nums">
                          0:{String(voiceSeconds).padStart(2, '0')}
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : section === 'calls' ? (
          /* VIEW 2: CALLS & VIDEO CONFERENCES */
          <div className="flex flex-col h-full bg-[#080A0F]">
            <header className="h-14 px-4 bg-[#0D1017] border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {onCloseMessenger && (
                  <button
                    type="button"
                    onClick={onCloseMessenger}
                    aria-label="Закрыть мессенджер"
                    className="lg:hidden min-h-[42px] min-w-[40px] -ml-1.5 rounded-full hover:bg-white/[0.05] text-[#C8B99B] inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )}
                <h1 className="text-[18px] font-semibold text-[#F5F2EB] truncate">
                  Видео и звонки
                </h1>
              </div>

              <button
                type="button"
                onClick={handleCopyMyId}
                className="min-h-[38px] px-3 rounded-lg bg-[#131722] border border-white/[0.08] text-xs font-mono text-[#C8B99B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{profile.userId}</span>
                {copiedMyId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
              <div className="max-w-3xl mx-auto space-y-6 pb-8">
                {/* Primary Video Conference Actions */}
                <section className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        startMeeting({
                          title: 'Видеовстреча НА ГРАНИ',
                          isVideo: true,
                        })
                      }
                      className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold">Новая видеовстреча</div>
                        <div className="text-xs opacity-80">Видео и демонстрация экрана</div>
                      </div>
                      <Video className="w-5 h-5 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void shareGuestInviteLink(undefined, true)}
                      className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-[#11151E] hover:bg-[#161C28] border border-[#D6B87C]/35 text-[#F5F2EB] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#E7CFA2]">
                          Позвонить по ссылке
                        </div>
                        <div className="text-xs text-[#8C8881]">
                          Даже если друга нет в приложении
                        </div>
                      </div>
                      <Link2 className="w-5 h-5 text-[#E7CFA2] shrink-0" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      startMeeting({
                        meetingId: GENERAL_MEETING_ID,
                        title: 'Общая видеокомната',
                        isVideo: true,
                      })
                    }
                    className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#0D1017] hover:bg-[#131824] border border-white/[0.08] text-[#F5F2EB] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="text-sm font-semibold">Общий видеозал</div>
                      <div className="text-xs text-[#8C8881]">Код: {GENERAL_MEETING_ID}</div>
                    </div>
                    <PhoneCall className="w-4 h-4 text-[#C8B99B] shrink-0" />
                  </button>
                </section>

                {/* Join by Meeting Code, @handle, Phone Hash or Peer Crypto-ID */}
                <section className="space-y-2 border-t border-white/[0.07] pt-5">
                  <h2 className="text-sm font-semibold text-[#F5F2EB]">
                    Найти по @нику, коду или позвонить по ID
                  </h2>
                  <p className="text-xs text-[#8C8881]">
                    Введите <span className="font-mono">@никнейм</span>, код комнаты (
                    <span className="font-mono">NGR-...</span>), ID (<span className="font-mono">PLN-...</span>)
                    или номер.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleJoinByCodeOrId();
                      }}
                      placeholder="@vasya, NGR-XXXX или PLN-..."
                      className="flex-1 min-w-0 min-h-[46px] px-4 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D6B87C]/60 text-sm font-mono text-[#F5F2EB] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleJoinByCodeOrId()}
                      className="min-h-[46px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Найти
                    </button>
                  </div>
                </section>

                {/* Privacy-Preserving Phonebook Discovery (Client-Side SHA-256) */}
                <section className="space-y-3 border-t border-white/[0.07] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-[#F5F2EB]">
                        Контакты из телефонной книги
                      </h2>
                      <p className="text-xs text-[#8C8881]">
                        Номера хешируются на устройстве (SHA-256) — база номеров не собирается.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={contactSyncBusy}
                      onClick={() => void handlePickDeviceContacts()}
                      className="min-h-[46px] px-4 rounded-xl bg-[#11151E] hover:bg-[#171D2A] border border-white/[0.1] text-xs font-medium text-[#E7CFA2] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ContactRound className="w-4 h-4 shrink-0" />
                      <span>Выбрать из контактов</span>
                    </button>

                    <label className="min-h-[46px] px-4 rounded-xl bg-[#11151E] hover:bg-[#171D2A] border border-white/[0.1] text-xs font-medium text-[#DFD8CA] inline-flex items-center justify-center gap-2 cursor-pointer">
                      <Upload className="w-4 h-4 shrink-0 text-[#C8B99B]" />
                      <span>Импорт файла .vcf</span>
                      <input
                        type="file"
                        accept=".vcf,.vcard,text/vcard"
                        onChange={(e) => void handleVCardFileUpload(e)}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="tel"
                      value={manualPhoneCheck}
                      onChange={(e) => setManualPhoneCheck(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleLookupManualPhone();
                      }}
                      placeholder="Проверить номер друга (+7 ...)"
                      className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D6B87C]/60 text-sm font-mono text-[#F5F2EB] outline-none"
                    />
                    <button
                      type="button"
                      disabled={contactSyncBusy}
                      onClick={() => void handleLookupManualPhone()}
                      className="min-h-[44px] px-4 rounded-xl border border-white/[0.12] hover:border-[#D6B87C]/50 text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Проверить</span>
                    </button>
                  </div>

                  {contactStatusHint && (
                    <p className="text-xs text-[#C8B99B] leading-relaxed">{contactStatusHint}</p>
                  )}

                  {discoveredContacts.length > 0 && (
                    <div className="divide-y divide-white/[0.06] pt-1">
                      {discoveredContacts.map((contact) => {
                        const member = contact.matchedMember;
                        const displayName = member
                          ? `${member.firstName} ${member.lastName}`.trim()
                          : contact.localName;
                        return (
                          <div
                            key={contact.phoneHash}
                            className="py-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#F5F2EB] truncate">
                                {displayName}
                              </div>
                              <div className="text-xs text-[#8C8881] truncate">
                                {member
                                  ? `Уже в НА ГРАНИ${member.handle ? ` · ${member.handle}` : ''}`
                                  : `${contact.phoneMask} · Ещё нет в сети`}
                              </div>
                            </div>

                            {member ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openDirectChat(member.userId, displayName)}
                                  aria-label={`Написать ${displayName}`}
                                  className="min-h-[42px] min-w-[42px] rounded-full hover:bg-white/[0.06] text-[#C8B99B] flex items-center justify-center cursor-pointer"
                                >
                                  <MessageCircle className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startMeeting({
                                      title: displayName,
                                      isVideo: false,
                                      invitePeerId: member.userId,
                                    })
                                  }
                                  aria-label={`Аудиозвонок ${displayName}`}
                                  className="min-h-[42px] min-w-[42px] rounded-full hover:bg-white/[0.06] text-[#DFD8CA] flex items-center justify-center cursor-pointer"
                                >
                                  <Phone className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startMeeting({
                                      title: displayName,
                                      isVideo: true,
                                      invitePeerId: member.userId,
                                    })
                                  }
                                  aria-label={`Видеозвонок ${displayName}`}
                                  className="min-h-[42px] min-w-[42px] rounded-full bg-[#D6B87C]/15 hover:bg-[#D6B87C]/25 text-[#E7CFA2] flex items-center justify-center cursor-pointer"
                                >
                                  <Video className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void shareGuestInviteLink(displayName, true)}
                                className="min-h-[40px] px-3.5 rounded-xl bg-[#D6B87C]/15 hover:bg-[#D6B87C]/25 border border-[#D6B87C]/35 text-xs font-semibold text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                <span>Позвонить по ссылке</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Recent Peers from General Chat */}
                <section className="space-y-2 border-t border-white/[0.07] pt-5">
                  <h2 className="text-sm font-semibold text-[#F5F2EB]">
                    Участники в сети
                  </h2>
                  {recentPeers.length === 0 ? (
                    <p className="text-xs text-[#8C8881] py-2">
                      Участники появятся здесь автоматически после общения в общем чате, или вызовите
                      человека по <span className="font-mono">@нику</span> или ID выше.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {recentPeers.map((peer) => {
                        const name = `${peer.firstName} ${peer.lastName}`.trim();
                        return (
                          <div
                            key={peer.userId}
                            className="py-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-full bg-[#131722] border border-white/[0.08] flex items-center justify-center text-sm font-semibold text-[#E7CFA2] shrink-0">
                                {peer.firstName.slice(0, 1).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="text-[15px] font-medium text-[#F5F2EB] truncate">
                                  {name}
                                </div>
                                <div className="text-xs font-mono text-[#8C8881] truncate flex items-center gap-1.5">
                                  {peer.handle && (
                                    <span className="text-[#C8B99B] inline-flex items-center gap-0.5">
                                      <AtSign className="w-3 h-3" />
                                      {peer.handle.replace(/^@/, '')}
                                    </span>
                                  )}
                                  {peer.handle && <span aria-hidden="true">·</span>}
                                  <span>{peer.userId}</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openDirectChat(peer.userId, name)}
                                aria-label={`Написать ${name}`}
                                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/[0.06] text-[#C8B99B] flex items-center justify-center cursor-pointer"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startMeeting({
                                    title: name,
                                    isVideo: false,
                                    invitePeerId: peer.userId,
                                  })
                                }
                                aria-label={`Аудиозвонок ${name}`}
                                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/[0.06] text-[#DFD8CA] flex items-center justify-center cursor-pointer"
                              >
                                <Phone className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startMeeting({
                                    title: name,
                                    isVideo: true,
                                    invitePeerId: peer.userId,
                                  })
                                }
                                aria-label={`Видеозвонок ${name}`}
                                className="min-h-[44px] min-w-[44px] rounded-full bg-[#D6B87C]/15 hover:bg-[#D6B87C]/25 text-[#E7CFA2] flex items-center justify-center cursor-pointer"
                              >
                                <Video className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Call History */}
                {callHistory.length > 0 && (
                  <section className="space-y-2 border-t border-white/[0.07] pt-5">
                    <h2 className="text-sm font-semibold text-[#F5F2EB]">История звонков</h2>
                    <div className="divide-y divide-white/[0.05]">
                      {callHistory.map((item) => (
                        <div
                          key={item.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-[#121622] flex items-center justify-center text-[#C8B99B] shrink-0">
                              {item.direction === 'incoming' ? (
                                <PhoneIncoming className="w-4 h-4" />
                              ) : (
                                <PhoneOutgoing className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#F5F2EB] truncate">
                                {item.peerName}
                              </div>
                              <div className="text-xs text-[#8C8881]">
                                {item.isVideo ? 'Видеовстреча' : 'Аудиозвонок'} ·{' '}
                                {item.durationLabel} · {item.time}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              startMeeting({
                                meetingId: item.meetingId,
                                title: item.peerName,
                                isVideo: item.isVideo,
                              })
                            }
                            aria-label={`Перезвонить ${item.peerName}`}
                            className="min-h-[42px] min-w-[42px] rounded-full hover:bg-white/[0.06] text-[#E7CFA2] flex items-center justify-center cursor-pointer"
                          >
                            {item.isVideo ? (
                              <Video className="w-4 h-4" />
                            ) : (
                              <Phone className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </div>
        ) : section === 'streams' ? (
          /* VIEW 3: LIVE STREAMS (WebRTC / HLS / WHEP) */
          <StreamsFeedView
            myId={profile.userId}
            myName={myFullName}
            myAvatarUrl={profile.avatarDataUrl}
            churchName={myChurchName}
            streams={liveStreams}
            onStartBroadcast={(session, preset) => {
              setActiveStreamPreset(preset);
              setLiveStreams((prev) => {
                const next = [session, ...prev.filter((s) => s.id !== session.id)];
                saveCachedActiveStreams(next);
                return next;
              });
              setActiveStream(session);
            }}
            onJoinStream={(session) => {
              setActiveStreamPreset('auto');
              setActiveStream(session);
            }}
            onCloseMessenger={onCloseMessenger}
          />
        ) : (
          /* VIEW 4: VIP CARD «НА ГРАНИ» & IMAGES COMING SOON */
          <CardIssueView
            holderName={myFullName}
            userId={profile.userId}
            onCloseMessenger={onCloseMessenger}
          />
        )}

        {/* Mobile Clean 4-Tab Navigation Bar */}
        <nav
          aria-label="Разделы НА ГРАНИ"
          className="lg:hidden min-h-14 pb-[env(safe-area-inset-bottom)] bg-[#0B0E15] border-t border-white/[0.07] grid grid-cols-4 items-center px-1 shrink-0"
        >
          <button
            type="button"
            onClick={() => setSection('chat')}
            className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              section === 'chat' ? 'text-[#E7CFA2]' : 'text-[#7E7A72]'
            }`}
          >
            <div className="relative">
              <MessageCircle className="w-5 h-5" />
              {totalUnreadCount > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[#D6B87C] text-[#080A0F] text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {totalUnreadCount}
                </span>
              )}
            </div>
            <span className="text-[10px] font-medium whitespace-nowrap">Чат</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('calls')}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              section === 'calls' ? 'text-[#E7CFA2]' : 'text-[#7E7A72]'
            }`}
          >
            <Video className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Звонки</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('streams')}
            className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              section === 'streams' ? 'text-[#E7CFA2]' : 'text-[#7E7A72]'
            }`}
          >
            <div className="relative">
              <Radio className="w-5 h-5" />
              {liveStreams.length > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {liveStreams.length}
                </span>
              )}
            </div>
            <span className="text-[10px] font-medium whitespace-nowrap">Стримы</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('card')}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              section === 'card' ? 'text-[#E7CFA2]' : 'text-[#7E7A72]'
            }`}
          >
            <CreditCard className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Карта</span>
          </button>
        </nav>
      </div>

      {/* Full-Screen Incoming Call Ringing Dialog */}
      {incomingInvite && !activeMeeting && (
        <div
          className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Входящий вызов"
        >
          <div className="w-full max-w-sm bg-[#0D1017] border border-[#D6B87C]/35 rounded-3xl p-6 text-center space-y-6 shadow-2xl">
            <div className="w-20 h-20 rounded-full p-[1.5px] bg-gradient-to-br from-[#E7CFA2] to-[#8F7648] mx-auto">
              <div className="w-full h-full rounded-full bg-[#131722] flex items-center justify-center text-2xl font-semibold text-[#F5F2EB]">
                {incomingInvite.fromName.slice(0, 1).toUpperCase()}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-medium text-[#C8B99B]">
                {incomingInvite.isVideo ? 'Входящая видеовстреча' : 'Входящий аудиозвонок'}
              </div>
              <h2 className="text-xl font-semibold text-[#F5F2EB]">
                {incomingInvite.fromName}
              </h2>
              <p className="text-xs font-mono text-[#8C8881]">
                {incomingInvite.fromId} · {incomingInvite.meetingId}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  emitRtcSignal({
                    type: 'reject',
                    meetingId: incomingInvite.meetingId,
                    fromId: profile.userId,
                    fromName: myFullName,
                    toId: incomingInvite.fromId,
                  });
                  setIncomingInvite(null);
                }}
                className="min-h-[48px] rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Отклонить</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  emitRtcSignal({
                    type: 'accept',
                    meetingId: incomingInvite.meetingId,
                    fromId: profile.userId,
                    fromName: myFullName,
                    toId: incomingInvite.fromId,
                    isVideo: incomingInvite.isVideo,
                  });
                  startMeeting({
                    meetingId: incomingInvite.meetingId,
                    title: incomingInvite.fromName,
                    isVideo: incomingInvite.isVideo,
                  });
                }}
                className="min-h-[48px] rounded-2xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {incomingInvite.isVideo ? (
                  <Video className="w-4 h-4" />
                ) : (
                  <Phone className="w-4 h-4" />
                )}
                <span>Принять</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Video Conference Stage */}
      {activeMeeting && (
        <MeetingCallStage
          meetingId={activeMeeting.meetingId}
          meetingTitle={activeMeeting.title}
          initialVideo={activeMeeting.isVideo}
          myId={profile.userId}
          myName={myFullName}
          myAvatarUrl={profile.avatarDataUrl}
          invitePeerId={activeMeeting.invitePeerId}
          onEndCall={(durationSec) => {
            const entry: CallLogEntry = {
              id: `call-${Date.now()}`,
              meetingId: activeMeeting.meetingId,
              peerName: activeMeeting.title,
              direction: 'outgoing',
              isVideo: activeMeeting.isVideo,
              time: nowTimeLabel(),
              durationLabel: formatDurationLabel(durationSec),
            };
            setCallHistory((prev) => [entry, ...prev].slice(0, 40));
            setActiveMeeting(null);
          }}
          onMirrorChatToGeneral={(text) => {
            const msg: ChatMessage = {
              id: `mc-gen-${Date.now()}`,
              roomId: GENERAL_ROOM_ID,
              senderId: profile.userId,
              senderName: myFullName,
              kind: 'text',
              text,
              timestamp: nowTimeLabel(),
              deliveredAck: true,
            };
            void broadcastChatMessage(msg, { kind: 'text', text });
          }}
        />
      )}

      {/* Full-Screen Live Stream Stage */}
      {activeStream && (
        <StreamStageModal
          stream={activeStream}
          myId={profile.userId}
          myName={myFullName}
          initialQualityPreset={activeStreamPreset}
          onUpdateStreamMeta={(updated) => {
            setLiveStreams((prev) => {
              const next =
                updated.status === 'live'
                  ? [updated, ...prev.filter((s) => s.id !== updated.id)]
                  : prev.filter((s) => s.id !== updated.id);
              saveCachedActiveStreams(next);
              return next;
            });
          }}
          onClose={() => setActiveStream(null)}
        />
      )}

      {/* Profile Modal */}
      <ProfileSetupModal
        open={profileModalOpen}
        profile={profile}
        onSave={(updated) => {
          setProfile(updated);
          void syncRelayProfile(updated);
        }}
        onClose={() => setProfileModalOpen(false)}
      />

      {/* Joint Scripture Modal */}
      <ScriptureSyncModal
        open={scriptureModalOpen}
        peerTitle={myChurchName ? `НА ГРАНИ · ${myChurchName}` : 'НА ГРАНИ'}
        currentUserName={myFullName}
        syncedPassage={syncedPassage}
        onSyncPassage={handleSyncPassage}
        onPostQuoteToChat={handlePostQuoteToChat}
        onClose={() => setScriptureModalOpen(false)}
      />

      {/* New Direct Chat Modal */}
      {newDmModalOpen && (
        <div
          className="fixed inset-0 z-[94] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Начать личный чат"
        >
          <div className="w-full max-w-md bg-[#0D1017] border border-[#D6B87C]/30 rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-[#F5F2EB]">Новый личный чат</h2>
                <p className="text-xs text-[#8C8881]">
                  Выберите участника или введите <span className="font-mono">@ник</span> / ID{' '}
                  <span className="font-mono">PLN-...</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewDmModalOpen(false)}
                aria-label="Закрыть"
                className="min-h-[38px] min-w-[38px] rounded-full hover:bg-white/[0.06] text-[#8C8881] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newDmQuery}
                onChange={(e) => setNewDmQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void (async () => {
                      const raw = newDmQuery.trim();
                      if (!raw) return;
                      if (raw.toUpperCase().startsWith('PLN-')) {
                        openDirectChat(raw);
                        return;
                      }
                      const cleanHandle = normalizeHandle(raw.startsWith('@') ? raw : `@${raw}`);
                      let pool = recentPeers;
                      if (!pool.some((p) => p.handle?.toLowerCase() === cleanHandle)) {
                        const fresh = await fetchRelayMembers();
                        if (fresh) {
                          const others = fresh.filter((m) => m.userId !== profile.userId);
                          pool = others;
                          if (others.length > 0) {
                            setRecentPeers((prev) => {
                              const map = new Map(prev.map((m) => [m.userId, m]));
                              for (const m of others) map.set(m.userId, { ...map.get(m.userId), ...m });
                              return Array.from(map.values());
                            });
                          }
                        }
                      }
                      const matched = pool.find(
                        (p) =>
                          p.handle?.toLowerCase() === cleanHandle ||
                          `${p.firstName} ${p.lastName}`.toLowerCase().includes(raw.toLowerCase())
                      );
                      if (matched) {
                        openDirectChat(matched.userId, `${matched.firstName} ${matched.lastName}`.trim());
                      } else {
                        setNoticeBanner(`Участник ${raw} пока не найден в сети.`);
                        setNewDmModalOpen(false);
                      }
                    })();
                  }
                }}
                placeholder="@никнейм, имя или PLN-..."
                autoFocus
                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.1] focus:border-[#D6B87C]/60 text-sm text-[#F5F2EB] placeholder:text-[#7E7A72] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const raw = newDmQuery.trim();
                    if (!raw) return;
                    if (raw.toUpperCase().startsWith('PLN-')) {
                      openDirectChat(raw);
                      return;
                    }
                    const cleanHandle = normalizeHandle(raw.startsWith('@') ? raw : `@${raw}`);
                    let pool = recentPeers;
                    if (!pool.some((p) => p.handle?.toLowerCase() === cleanHandle)) {
                      const fresh = await fetchRelayMembers();
                      if (fresh) {
                        const others = fresh.filter((m) => m.userId !== profile.userId);
                        pool = others;
                        if (others.length > 0) {
                          setRecentPeers((prev) => {
                            const map = new Map(prev.map((m) => [m.userId, m]));
                            for (const m of others) map.set(m.userId, { ...map.get(m.userId), ...m });
                            return Array.from(map.values());
                          });
                        }
                      }
                    }
                    const matched = pool.find(
                      (p) =>
                        p.handle?.toLowerCase() === cleanHandle ||
                        `${p.firstName} ${p.lastName}`.toLowerCase().includes(raw.toLowerCase())
                    );
                    if (matched) {
                      openDirectChat(matched.userId, `${matched.firstName} ${matched.lastName}`.trim());
                    } else {
                      setNoticeBanner(`Участник ${raw} пока не найден в сети.`);
                      setNewDmModalOpen(false);
                    }
                  })();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold cursor-pointer shrink-0"
              >
                Открыть
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
              {recentPeers
                .filter((p) => {
                  const q = newDmQuery.trim().toLowerCase();
                  if (!q) return true;
                  const full = `${p.firstName} ${p.lastName} ${p.handle ?? ''} ${p.userId}`.toLowerCase();
                  return full.includes(q);
                })
                .map((peer) => {
                  const fullName = `${peer.firstName} ${peer.lastName}`.trim();
                  return (
                    <button
                      key={peer.userId}
                      type="button"
                      onClick={() => openDirectChat(peer.userId, fullName)}
                      className="w-full py-2.5 px-2 rounded-xl hover:bg-white/[0.04] flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#131722] border border-white/[0.08] flex items-center justify-center text-xs font-semibold text-[#E7CFA2] shrink-0">
                          {peer.firstName.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#F5F2EB] truncate">
                            {fullName}
                          </div>
                          <div className="text-[11px] font-mono text-[#8C8881] truncate">
                            {peer.handle ? `${peer.handle} · ` : ''}
                            {peer.userId}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[#C8B99B] shrink-0">Написать</span>
                    </button>
                  );
                })}
              {recentPeers.length === 0 && (
                <div className="py-6 text-center text-xs text-[#8C8881]">
                  Пока нет других участников в сети — введите точный <span className="font-mono">@ник</span> или ID{' '}
                  <span className="font-mono">PLN-...</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <HexVideoRecorderModal
        open={hexVideoOpen}
        uploading={uploadingMedia}
        onClose={() => setHexVideoOpen(false)}
        onSend={handleSendHexVideo}
      />
    </div>
  );
}
