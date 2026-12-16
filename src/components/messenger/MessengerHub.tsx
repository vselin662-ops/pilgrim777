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
  fetchRelayMembers,
  hashPhoneClientSide,
  maskPhoneDisplay,
  matchContactsRelay,
  normalizeHandle,
  normalizePhoneDigits,
  parseIncomingBridgeText,
  parseVCardEntries,
  pollGeneralChatRelay,
  pollRelayMessages,
  resolveMyCryptoId,
  sendGeneralChatRelay,
  subscribeLocalChatEnvelopes,
  syncRelayProfile,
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
  StreamQualityPreset,
  StreamSignalPayload,
} from '../../types/messenger';
import { CardIssueView } from './CardIssueView';
import { CustomStickerPicker, PilgrimStickerArt } from './CustomStickerPicker';
import { MeetingCallStage } from './MeetingCallStage';
import { NaGraniSplash } from './NaGraniSplash';
import { ProfileSetupModal } from './ProfileSetupModal';
import { RegistrationScreen } from './RegistrationScreen';
import { ScriptureSyncModal } from './ScriptureSyncModal';
import { StreamsFeedView } from './StreamsFeedView';
import { StreamStageModal } from './StreamStageModal';

const PROFILE_STORAGE_KEY = 'piligrim_believer_profile_v6';
const CHAT_STORAGE_KEY = 'piligrim_general_chat_state_v6';
const GENERAL_ROOM_ID = 'piligrim-general';
const GENERAL_MEETING_ID = 'NGR-MAIN';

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
}> {
  const sizeLabel = formatFileSize(file.size);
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
    if (!dataUrl) return { mediaType, sizeLabel };

    const compressed = await new Promise<string | undefined>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 400;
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
    return { mediaType, thumbnailDataUrl: compressed, sizeLabel };
  }

  const objectUrl = typeof URL !== 'undefined' ? URL.createObjectURL(file) : undefined;
  return { mediaType, objectUrl, sizeLabel };
}

export function MessengerHub({
  onUnreadCountChange,
  onCloseMessenger,
  initialGuestCall,
  onConsumeGuestCall,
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
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [recentPeers, setRecentPeers] = useState<MessengerMember[]>([]);
  const [callHistory, setCallHistory] = useState<CallLogEntry[]>([]);
  const [syncedPassage, setSyncedPassage] = useState<ScriptureSyncPayload | null>(null);

  const [draftText, setDraftText] = useState('');
  const [stickerOpen, setStickerOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [scriptureModalOpen, setScriptureModalOpen] = useState(false);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  // Voice recording (real MediaRecorder with graceful fallback)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [playingVoiceMsgId, setPlayingVoiceMsgId] = useState<string | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceStreamRef = useRef<MediaStream | null>(null);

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
          lastGeneralId?: number;
        };
        if (Array.isArray(parsed.messages)) setMessages(parsed.messages);
        if (Array.isArray(parsed.callHistory)) setCallHistory(parsed.callHistory);
        if (Array.isArray(parsed.recentPeers)) setRecentPeers(parsed.recentPeers);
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
      const sanitizedMessages = messages.slice(-200).map((m) =>
        m.media?.objectUrl
          ? { ...m, media: { ...m.media, objectUrl: undefined } }
          : m
      );
      window.localStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify({
          messages: sanitizedMessages,
          callHistory: callHistory.slice(0, 40),
          recentPeers: recentPeers.slice(0, 50),
          lastGeneralId: lastGeneralIdRef.current,
        })
      );
    } catch {
      // ignore
    }
  }, [callHistory, messages, recentPeers]);

  useEffect(() => {
    onUnreadCountChange?.(0);
  }, [onUnreadCountChange]);

  useEffect(() => {
    if (chatScrollRef.current && section === 'chat') {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, section]);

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
          churchName: 'Общий чат',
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

  // Sync directory members when relay supports /members
  useEffect(() => {
    if (!profile) return;
    let active = true;
    void fetchRelayMembers().then((remote) => {
      if (!active || !remote) return;
      const others = remote.filter((m) => m.userId !== profile.userId);
      if (others.length === 0) return;
      setRecentPeers((prev) => {
        const byId = new Map(prev.map((m) => [m.userId, m]));
        for (const m of others) byId.set(m.userId, { ...byId.get(m.userId), ...m });
        return Array.from(byId.values());
      });
    });
    return () => {
      active = false;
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
    (fromId: string, rawText: string, explicitId?: string) => {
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

      registerPeerFromEnvelope(fromId, envelope.senderName);

      // Silent paired reading sync: updates shared passage & analogy for both users WITHOUT dropping messages into live chat
      if (envelope.kind === 'scripture_state' && envelope.scriptureRef) {
        setSyncedPassage(envelope.scriptureRef);
        return;
      }

      if (envelope.kind === 'scripture_sync' && envelope.scriptureRef) {
        setSyncedPassage(envelope.scriptureRef);
      }

      const msgId = explicitId ?? `in-${fromId}-${rawText.slice(0, 24)}-${nowTimeLabel()}`;
      const incomingMsg: ChatMessage = {
        id: msgId,
        roomId: GENERAL_ROOM_ID,
        senderId: fromId,
        senderName: envelope.senderName ?? fromId,
        kind:
          envelope.kind === 'sticker'
            ? 'sticker'
            : envelope.kind === 'scripture_sync'
              ? 'scripture_sync'
              : envelope.kind === 'voice'
                ? 'voice'
                : envelope.kind === 'media'
                  ? 'media'
                  : 'text',
        text: envelope.text ?? rawText,
        stickerId: envelope.stickerId,
        scriptureRef: envelope.scriptureRef,
        voiceDurationSec: envelope.voiceDurationSec,
        voiceAudioDataUrl: envelope.voiceAudioDataUrl,
        media: envelope.media,
        timestamp: nowTimeLabel(),
        e2eeVerified: true,
      };

      setMessages((prev) => {
        if (prev.some((m) => m.id === incomingMsg.id)) return prev;
        return [...prev, incomingMsg];
      });
    },
    [handleRtcSignal, profile, registerPeerFromEnvelope]
  );

  // Unified listener: Native bridge + BroadcastChannel + Relay (/general + /poll?uid=)
  useEffect(() => {
    if (!profile) return;

    window.onMessage = (fromId: string, text: string) => {
      ingestIncomingPayload(fromId, text);
    };

    try {
      window.PiligrimMessenger?.startPolling?.();
    } catch {
      // ignore if native bridge unavailable
    }

    const unsubChatBus = subscribeLocalChatEnvelopes((fromId, blob) => {
      ingestIncomingPayload(fromId, blob);
    });

    const unsubRtcBus = subscribeLocalRtcSignals((sig) => {
      handleRtcSignal(sig);
    });

    const pollTick = async () => {
      const [directItems, generalItems] = await Promise.all([
        pollRelayMessages(profile.userId),
        pollGeneralChatRelay(lastGeneralIdRef.current),
      ]);

      for (const item of directItems) {
        ingestIncomingPayload(item.fromId, item.text);
      }

      for (const g of generalItems) {
        if (g.id > lastGeneralIdRef.current) {
          lastGeneralIdRef.current = g.id;
        }
        ingestIncomingPayload(g.from, g.blob, `rel-${g.id}`);
      }
    };

    void pollTick();
    const timer = window.setInterval(() => {
      void pollTick();
    }, 3000);

    return () => {
      delete window.onMessage;
      try {
        window.PiligrimMessenger?.stopPolling?.();
      } catch {
        // ignore
      }
      unsubChatBus();
      unsubRtcBus();
      window.clearInterval(timer);
    };
  }, [handleRtcSignal, ingestIncomingPayload, profile]);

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
              className="min-h-[44px] px-2 -ml-2 rounded-lg text-[#C9A84C] hover:bg-white/[0.04] inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>Назад</span>
            </button>
          ) : (
            <div className="w-12" />
          )}
          <h1 className="font-luxury text-lg font-semibold tracking-[0.18em] text-[#E5C158] uppercase">
            НА ГРАНИ
          </h1>
          <div className="w-12" />
        </header>

        <div className="flex-1 flex items-center justify-center px-4 py-8">
          <div className="w-full max-w-md rounded-3xl bg-[#0D1017] border border-[#D4AF37]/30 p-6 space-y-5 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E5C158]">
              <Video className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#C9A84C]">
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
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#121622] border border-white/[0.1] focus:border-[#D4AF37]/60 text-[15px] text-[#F5F2EB] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleGuestEnter}
              className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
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

  const broadcastChatMessage = async (msg: ChatMessage, envelopeObj: Record<string, unknown>) => {
    setMessages((prev) => [...prev, msg]);
    const payload = JSON.stringify({
      ...envelopeObj,
      roomId: GENERAL_ROOM_ID,
      senderName: myFullName,
    });
    await sendGeneralChatRelay(profile.userId, payload);
  };

  const handleSendText = async () => {
    const clean = draftText.trim();
    if (!clean) return;
    setDraftText('');

    const msg: ChatMessage = {
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomId: GENERAL_ROOM_ID,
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
      id: `stk-${Date.now()}`,
      roomId: GENERAL_ROOM_ID,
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

    const prepared = await prepareMediaAttachment(file);
    const fileId = `media-${Date.now().toString(36)}`;
    const mediaMeta = {
      fileId,
      fileName: file.name,
      mediaType: prepared.mediaType,
      sizeLabel: prepared.sizeLabel,
      thumbnailDataUrl: prepared.thumbnailDataUrl,
      objectUrl: prepared.objectUrl,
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
      id: `med-${Date.now()}`,
      roomId: GENERAL_ROOM_ID,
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
  };

  const finishVoiceRecording = async (audioDataUrl?: string) => {
    const duration = Math.max(1, voiceSeconds);
    setIsRecordingVoice(false);
    setVoiceSeconds(0);

    const msg: ChatMessage = {
      id: `voc-${Date.now()}`,
      roomId: GENERAL_ROOM_ID,
      senderId: profile.userId,
      senderName: myFullName,
      kind: 'voice',
      voiceDurationSec: duration,
      voiceAudioDataUrl: audioDataUrl,
      text: `Голосовое · 0:${String(duration).padStart(2, '0')}`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
    };
    await broadcastChatMessage(msg, {
      kind: 'voice',
      text: msg.text,
      voiceDurationSec: duration,
      voiceAudioDataUrl: audioDataUrl,
    });
  };

  const handleToggleVoiceRecord = async () => {
    if (!isRecordingVoice) {
      voiceChunksRef.current = [];
      setVoiceSeconds(1);
      setIsRecordingVoice(true);

      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          voiceStreamRef.current = stream;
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
            const reader = new FileReader();
            reader.onload = () => {
              const url = typeof reader.result === 'string' ? reader.result : undefined;
              void finishVoiceRecording(url);
            };
            reader.onerror = () => {
              void finishVoiceRecording(undefined);
            };
            reader.readAsDataURL(blob);
          };
          recorder.start(250);
        } catch {
          // Graceful timer-only fallback if mic permission blocked in preview
          mediaRecorderRef.current = null;
        }
      }
      return;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
      mediaRecorderRef.current = null;
    } else {
      await finishVoiceRecording(undefined);
    }
  };

  const handlePlayVoiceMessage = (msg: ChatMessage) => {
    if (playingVoiceMsgId === msg.id && voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      setPlayingVoiceMsgId(null);
      return;
    }
    voiceAudioRef.current?.pause();
    if (!msg.voiceAudioDataUrl) {
      setNoticeBanner('Аудиодорожка недоступна (микрофон был отключён при записи).');
      return;
    }
    const audio = new Audio(msg.voiceAudioDataUrl);
    voiceAudioRef.current = audio;
    setPlayingVoiceMsgId(msg.id);
    audio.onended = () => setPlayingVoiceMsgId(null);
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
      id: `scr-${Date.now()}`,
      roomId: GENERAL_ROOM_ID,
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

    // 2. @handle search across directory & peers
    if (raw.startsWith('@')) {
      const cleanHandle = normalizeHandle(raw);
      const peer = recentPeers.find((p) => p.handle?.toLowerCase() === cleanHandle);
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
    <div className="fixed inset-0 z-[70] bg-[#080A0F] text-[#F5F2EB] flex flex-col lg:flex-row">
      {/* Desktop Left Rail — НА ГРАНИ */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-[#0B0E15] border-r border-white/[0.07] p-4 justify-between">
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <div className="font-luxury text-lg font-semibold tracking-[0.14em] text-[#E5C158] uppercase whitespace-nowrap">
                НА ГРАНИ
              </div>
              <div className="text-xs text-[#8C8881]">Чат и видеосвязь</div>
            </div>
            {onCloseMessenger && (
              <button
                type="button"
                onClick={onCloseMessenger}
                aria-label="Вернуться на главный экран"
                className="min-h-[36px] px-2.5 rounded-lg hover:bg-white/[0.05] text-xs font-medium text-[#C9A84C] inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
            )}
          </div>

          <nav className="space-y-1" aria-label="Разделы">
            <button
              type="button"
              onClick={() => setSection('chat')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                section === 'chat'
                  ? 'bg-white/[0.07] text-[#F5F2EB]'
                  : 'text-[#8C8881] hover:text-[#DFD8CA] hover:bg-white/[0.03]'
              }`}
            >
              <MessageCircle className={`w-5 h-5 shrink-0 ${section === 'chat' ? 'text-[#E5C158]' : ''}`} />
              <span>Общий чат</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('calls')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                section === 'calls'
                  ? 'bg-white/[0.07] text-[#F5F2EB]'
                  : 'text-[#8C8881] hover:text-[#DFD8CA] hover:bg-white/[0.03]'
              }`}
            >
              <Video className={`w-5 h-5 shrink-0 ${section === 'calls' ? 'text-[#E5C158]' : ''}`} />
              <span>Видео и звонки</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('streams')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-3 text-sm font-medium transition-colors cursor-pointer ${
                section === 'streams'
                  ? 'bg-white/[0.07] text-[#F5F2EB]'
                  : 'text-[#8C8881] hover:text-[#DFD8CA] hover:bg-white/[0.03]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Radio className={`w-5 h-5 shrink-0 ${section === 'streams' ? 'text-[#E5C158]' : ''}`} />
                <span>Стримы</span>
              </span>
              {liveStreams.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-600/90 text-white text-[10px] font-bold tabular-nums">
                  {liveStreams.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSection('card')}
              className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                section === 'card'
                  ? 'bg-white/[0.07] text-[#F5F2EB]'
                  : 'text-[#8C8881] hover:text-[#DFD8CA] hover:bg-white/[0.03]'
              }`}
            >
              <CreditCard className={`w-5 h-5 shrink-0 ${section === 'card' ? 'text-[#E5C158]' : ''}`} />
              <span>Карта</span>
            </button>
          </nav>

          <button
            type="button"
            onClick={() =>
              startMeeting({
                title: 'Видеовстреча НА ГРАНИ',
                isVideo: true,
              })
            }
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span>Новая видеовстреча</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          className="p-2.5 rounded-xl hover:bg-white/[0.04] flex items-center gap-3 text-left cursor-pointer transition-colors"
        >
          <div className="w-10 h-10 rounded-full p-[1px] bg-gradient-to-br from-[#E5C158] to-[#7A6126] shrink-0">
            <div className="w-full h-full rounded-full bg-[#080A0F] overflow-hidden flex items-center justify-center">
              {profile.avatarDataUrl ? (
                <img
                  src={profile.avatarDataUrl}
                  alt={profile.firstName}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className="w-5 h-5 text-[#C9A84C]" />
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
                {onCloseMessenger && (
                  <button
                    type="button"
                    onClick={onCloseMessenger}
                    aria-label="Закрыть мессенджер"
                    className="lg:hidden min-h-[42px] min-w-[40px] -ml-1 rounded-full hover:bg-white/[0.05] text-[#C9A84C] inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )}

                <div className="min-w-0">
                  <h1 className="text-[17px] font-semibold text-[#F5F2EB] truncate">
                    Общий чат
                  </h1>
                  <p className="text-xs text-[#8C8881] truncate">
                    НА ГРАНИ · {recentPeers.length + 1} в сети · {profile.userId}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setScriptureModalOpen(true)}
                  title="Писание"
                  aria-label="Открыть Писание"
                  className="min-h-[42px] min-w-[40px] rounded-full hover:bg-white/[0.05] text-[#C9A84C] flex items-center justify-center cursor-pointer"
                >
                  <BookOpen className="w-[18px] h-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startMeeting({
                      meetingId: GENERAL_MEETING_ID,
                      title: 'Аудиозвонок',
                      isVideo: false,
                    })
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
                    startMeeting({
                      meetingId: GENERAL_MEETING_ID,
                      title: 'Видеовстреча НА ГРАНИ',
                      isVideo: true,
                    })
                  }
                  title="Видеовстреча"
                  aria-label="Начать видеовстречу"
                  className="min-h-[40px] px-3 rounded-full bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#E5C158] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Video className="w-4 h-4" />
                  <span className="hidden sm:inline">Видеовстреча</span>
                </button>

                <button
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  aria-label="Профиль"
                  className="lg:hidden min-h-[40px] min-w-[40px] rounded-full hover:bg-white/[0.05] text-[#C9A84C] flex items-center justify-center cursor-pointer"
                >
                  <User className="w-5 h-5" />
                </button>
              </div>
            </header>

            {noticeBanner && (
              <div className="px-4 py-2 bg-[#121622] border-b border-white/[0.07] flex items-center justify-between gap-2 text-xs text-[#C9A84C] shrink-0">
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
                <div className="min-w-0 border-l-2 border-[#D4AF37] pl-2.5 space-y-0.5">
                  <div className="text-xs truncate">
                    <span className="font-semibold text-[#C9A84C]">
                      {syncedPassage.bookTitle} {syncedPassage.chapter}:{syncedPassage.verse}
                    </span>
                    <span className="text-[#B8B1A5] ml-2">«{syncedPassage.verseText}»</span>
                  </div>
                  {syncedPassage.analogy && (
                    <div className="text-[11px] text-[#9E978B] truncate">
                      <span className="text-[#E5C158]">Аналогия:</span>{' '}
                      {syncedPassage.analogy.bookTitle} {syncedPassage.analogy.chapter}:
                      {syncedPassage.analogy.verse} — «{syncedPassage.analogy.verseText}»
                    </div>
                  )}
                </div>
                <span className="text-xs font-medium text-[#C9A84C] shrink-0">В связке</span>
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
                      <g stroke="#D4AF37" strokeWidth="1.1" fill="none" strokeLinecap="round" strokeLinejoin="round">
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
                          <text x="5" y="11" fontSize="9" fill="#D4AF37" stroke="none">₽</text>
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
                {messages.length === 0 && (
                  <div className="py-12 text-center space-y-2 max-w-md mx-auto">
                    <Shield className="w-7 h-7 text-[#C9A84C] mx-auto" />
                    <div className="text-sm font-medium text-[#DFD8CA]">
                      Общий чат НА ГРАНИ
                    </div>
                    <p className="text-xs text-[#8C8881] leading-relaxed">
                      Текстовые и голосовые сообщения, фото и видеовстречи без ограничений.
                    </p>
                  </div>
                )}

                {messages.map((msg) => {
                  const isMine = msg.senderId === profile.userId;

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
                          <div className="flex items-center justify-between gap-2 text-xs pb-0.5">
                            <span className="font-semibold text-[#C9A84C]">{msg.senderName}</span>
                            <button
                              type="button"
                              onClick={() =>
                                startMeeting({
                                  title: msg.senderName,
                                  isVideo: true,
                                  invitePeerId: msg.senderId,
                                })
                              }
                              className="text-[11px] text-[#8C8881] hover:text-[#E5C158] cursor-pointer"
                            >
                              Позвонить
                            </button>
                          </div>
                        )}

                        {msg.kind === 'sticker' && msg.stickerId ? (
                          <div className="flex flex-col items-center gap-1.5 py-1">
                            <PilgrimStickerArt stickerId={msg.stickerId} />
                            <p className="text-xs text-[#DFD8CA] text-center">{msg.text}</p>
                          </div>
                        ) : msg.kind === 'media' && msg.media ? (
                          <div className="space-y-1.5">
                            {msg.media.thumbnailDataUrl ? (
                              <img
                                src={msg.media.thumbnailDataUrl}
                                alt={msg.media.fileName}
                                className="rounded-xl max-h-60 object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : msg.media.mediaType === 'video' && msg.media.objectUrl ? (
                              <video
                                src={msg.media.objectUrl}
                                controls
                                playsInline
                                className="rounded-xl max-h-60 w-full bg-black"
                              />
                            ) : msg.media.mediaType === 'audio' ? (
                              <div className="rounded-xl bg-[#0B0E16] p-3 space-y-2">
                                <div className="flex items-center gap-2.5">
                                  <Music className="w-5 h-5 text-[#E5C158] shrink-0" />
                                  <span className="text-xs font-medium text-[#F5F2EB] truncate">
                                    {msg.media.fileName}
                                  </span>
                                </div>
                                {msg.media.objectUrl && (
                                  <audio
                                    src={msg.media.objectUrl}
                                    controls
                                    className="w-full h-8"
                                  />
                                )}
                              </div>
                            ) : (
                              <div className="rounded-xl bg-[#0B0E16] p-3 flex items-center justify-between gap-2.5">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {msg.media.mediaType === 'video' ? (
                                    <Video className="w-5 h-5 text-[#C9A84C] shrink-0" />
                                  ) : (
                                    <FileArchive className="w-5 h-5 text-[#C9A84C] shrink-0" />
                                  )}
                                  <span className="text-xs text-[#DFD8CA] truncate">
                                    {msg.media.fileName}
                                  </span>
                                </div>
                                {msg.media.objectUrl && (
                                  <a
                                    href={msg.media.objectUrl}
                                    download={msg.media.fileName}
                                    aria-label={`Скачать ${msg.media.fileName}`}
                                    className="p-1.5 rounded-lg bg-[#D4AF37]/15 text-[#E5C158] shrink-0"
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
                            <span className="w-8 h-8 rounded-full bg-[#D4AF37] text-[#080A0F] flex items-center justify-center shrink-0">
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
                          <div className="border-l-2 border-[#D4AF37] pl-3 py-0.5 space-y-1">
                            <div className="text-xs font-semibold text-[#C9A84C]">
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
                          {isMine && <CheckCheck className="w-3.5 h-3.5 text-[#C9A84C]" />}
                        </div>
                      </div>
                    </div>
                  );
                })}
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
                      ? 'text-[#E5C158] bg-white/[0.06]'
                      : 'text-[#8C8881] hover:text-[#DFD8CA]'
                  }`}
                >
                  <Smile className="w-5 h-5" />
                </button>

                <label
                  aria-label="Прикрепить фото, видео, музыку или файл"
                  className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-full text-[#8C8881] hover:text-[#DFD8CA] cursor-pointer"
                >
                  <Paperclip className="w-5 h-5" />
                  <input
                    type="file"
                    accept="image/*,video/*,audio/*,.pdf,.zip,.rar,.7z,.doc,.docx"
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
                  placeholder="Написать в общий чат..."
                  className="flex-1 min-w-0 min-h-[44px] px-4 rounded-full bg-[#151926] border border-white/[0.06] focus:border-[#D4AF37]/45 text-[15px] text-[#F5F2EB] placeholder:text-[#7E7A72] outline-none"
                />

                {draftText.trim().length > 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleSendText()}
                    aria-label="Отправить"
                    className="min-h-[44px] min-w-[44px] rounded-full bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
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
                    className="lg:hidden min-h-[42px] min-w-[40px] -ml-1.5 rounded-full hover:bg-white/[0.05] text-[#C9A84C] inline-flex items-center justify-center cursor-pointer shrink-0"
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
                className="min-h-[38px] px-3 rounded-lg bg-[#131722] border border-white/[0.08] text-xs font-mono text-[#C9A84C] inline-flex items-center gap-1.5 cursor-pointer"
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
                      className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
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
                      className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-[#11151E] hover:bg-[#161C28] border border-[#D4AF37]/35 text-[#F5F2EB] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#E5C158]">
                          Позвонить по ссылке
                        </div>
                        <div className="text-xs text-[#8C8881]">
                          Даже если друга нет в приложении
                        </div>
                      </div>
                      <Link2 className="w-5 h-5 text-[#E5C158] shrink-0" />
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
                    <PhoneCall className="w-4 h-4 text-[#C9A84C] shrink-0" />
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
                      className="flex-1 min-w-0 min-h-[46px] px-4 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm font-mono text-[#F5F2EB] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleJoinByCodeOrId()}
                      className="min-h-[46px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-xs font-semibold cursor-pointer shrink-0"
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
                      className="min-h-[46px] px-4 rounded-xl bg-[#11151E] hover:bg-[#171D2A] border border-white/[0.1] text-xs font-medium text-[#E5C158] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ContactRound className="w-4 h-4 shrink-0" />
                      <span>Выбрать из контактов</span>
                    </button>

                    <label className="min-h-[46px] px-4 rounded-xl bg-[#11151E] hover:bg-[#171D2A] border border-white/[0.1] text-xs font-medium text-[#DFD8CA] inline-flex items-center justify-center gap-2 cursor-pointer">
                      <Upload className="w-4 h-4 shrink-0 text-[#C9A84C]" />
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
                      className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm font-mono text-[#F5F2EB] outline-none"
                    />
                    <button
                      type="button"
                      disabled={contactSyncBusy}
                      onClick={() => void handleLookupManualPhone()}
                      className="min-h-[44px] px-4 rounded-xl border border-white/[0.12] hover:border-[#D4AF37]/50 text-xs font-medium text-[#E5C158] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Проверить</span>
                    </button>
                  </div>

                  {contactStatusHint && (
                    <p className="text-xs text-[#C9A84C] leading-relaxed">{contactStatusHint}</p>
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
                                  className="min-h-[42px] min-w-[42px] rounded-full bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 text-[#E5C158] flex items-center justify-center cursor-pointer"
                                >
                                  <Video className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void shareGuestInviteLink(displayName, true)}
                                className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C158] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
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
                              <div className="w-10 h-10 rounded-full bg-[#131722] border border-white/[0.08] flex items-center justify-center text-sm font-semibold text-[#E5C158] shrink-0">
                                {peer.firstName.slice(0, 1).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="text-[15px] font-medium text-[#F5F2EB] truncate">
                                  {name}
                                </div>
                                <div className="text-xs font-mono text-[#8C8881] truncate flex items-center gap-1.5">
                                  {peer.handle && (
                                    <span className="text-[#C9A84C] inline-flex items-center gap-0.5">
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
                                className="min-h-[44px] min-w-[44px] rounded-full bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 text-[#E5C158] flex items-center justify-center cursor-pointer"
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
                            <div className="w-9 h-9 rounded-full bg-[#121622] flex items-center justify-center text-[#C9A84C] shrink-0">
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
                            className="min-h-[42px] min-w-[42px] rounded-full hover:bg-white/[0.06] text-[#E5C158] flex items-center justify-center cursor-pointer"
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
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              section === 'chat' ? 'text-[#E5C158]' : 'text-[#7E7A72]'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Чат</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('calls')}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              section === 'calls' ? 'text-[#E5C158]' : 'text-[#7E7A72]'
            }`}
          >
            <Video className="w-5 h-5" />
            <span className="text-[10px] font-medium whitespace-nowrap">Звонки</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('streams')}
            className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
              section === 'streams' ? 'text-[#E5C158]' : 'text-[#7E7A72]'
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
              section === 'card' ? 'text-[#E5C158]' : 'text-[#7E7A72]'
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
          <div className="w-full max-w-sm bg-[#0D1017] border border-[#D4AF37]/35 rounded-3xl p-6 text-center space-y-6 shadow-2xl">
            <div className="w-20 h-20 rounded-full p-[1.5px] bg-gradient-to-br from-[#E5C158] to-[#7A6126] mx-auto">
              <div className="w-full h-full rounded-full bg-[#131722] flex items-center justify-center text-2xl font-semibold text-[#F5F2EB]">
                {incomingInvite.fromName.slice(0, 1).toUpperCase()}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-medium text-[#C9A84C]">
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
                className="min-h-[48px] rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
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
    </div>
  );
}
