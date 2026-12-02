import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCheck,
  Church,
  HeartHandshake,
  ImagePlus,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneOff,
  Plus,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Smile,
  Sparkles,
  User,
  UserCircle2,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  DEFAULT_TEMPLE_CAMPAIGNS,
  INITIAL_MEMBERS,
  INITIAL_MESSAGES,
  INITIAL_QUORUM_REQUESTS,
  INITIAL_ROOMS,
  MINISTRY_BY_ID,
} from '../../data/messengerData';
import {
  dispatchEncryptedMessage,
  parseIncomingBridgeText,
  pollRelayMessages,
  resolveMyCryptoId,
  submitRelayRoomVote,
  syncRelayProfile,
} from '../../services/piligrimMessengerBridge';
import type {
  BelieverProfile,
  ChatMessage,
  ChatRoom,
  MessengerMember,
  QuorumVoteRequest,
  ScriptureSyncPayload,
  StickerItem,
  TempleCampaign,
} from '../../types/messenger';
import { CabinetView } from './CabinetView';
import { ChurchCuratorFeed } from './ChurchCuratorFeed';
import { CreateGroupView } from './CreateGroupView';
import { CustomStickerPicker, PilgrimStickerArt } from './CustomStickerPicker';
import { ProfileSetupModal } from './ProfileSetupModal';
import { QuorumVoteCard } from './QuorumVoteCard';
import { ScriptureSyncModal } from './ScriptureSyncModal';

const PROFILE_STORAGE_KEY = 'piligrim_believer_profile_v4';
const STATE_STORAGE_KEY = 'piligrim_messenger_state_v4';

type MessengerSection = 'chats' | 'calls' | 'groups' | 'channel' | 'cabinet';

interface CallLogEntry {
  id: string;
  peerId: string;
  peerName: string;
  direction: 'outgoing' | 'incoming';
  isVideo: boolean;
  time: string;
  durationLabel: string;
}

interface ActiveCallState {
  peerId: string;
  peerName: string;
  peerSubtitle: string;
  isVideo: boolean;
  muted: boolean;
  speakerOn: boolean;
}

interface MessengerHubProps {
  onUnreadCountChange?: (count: number) => void;
  onCloseMessenger?: () => void;
}

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function compressMediaPreview(file: File): Promise<{
  mediaType: 'photo' | 'video';
  thumbnailDataUrl?: string;
  sizeLabel: string;
}> {
  const mediaType = file.type.startsWith('video/') ? 'video' : 'photo';
  const kb = Math.max(12, Math.round(file.size / 1024));
  const sizeLabel = kb >= 1024 ? `${(kb / 1024).toFixed(1)} МБ` : `${kb} КБ`;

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
        const maxSide = 320;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.max(64, Math.round(img.width * scale));
        canvas.height = Math.max(64, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/webp', 0.65));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
    return { mediaType, thumbnailDataUrl: compressed, sizeLabel };
  }

  return { mediaType, sizeLabel };
}

export function MessengerHub({ onUnreadCountChange, onCloseMessenger }: MessengerHubProps) {
  const myCryptoId = useMemo(() => resolveMyCryptoId(), []);

  const [profile, setProfile] = useState<BelieverProfile>(() => {
    try {
      const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) {
        return { ...(JSON.parse(raw) as BelieverProfile), userId: myCryptoId };
      }
    } catch {
      // ignore
    }
    return {
      userId: myCryptoId,
      firstName: 'Матфей',
      lastName: 'Воробьёв',
      churchId: 'ch-moscow-1',
      ministryId: 'worship',
      trustStatus: 'ACTIVE',
      quietModeEnabled: false,
      trustedCircleIds: ['PLN-91C4-33D8', 'PLN-73E0-18F5', 'PLN-49B2-77A1'],
      walletBalanceSlnc: 350,
    };
  });

  const [members, setMembers] = useState<MessengerMember[]>(INITIAL_MEMBERS);
  const [rooms, setRooms] = useState<ChatRoom[]>(INITIAL_ROOMS);
  const [messagesByRoom, setMessagesByRoom] = useState<Record<string, ChatMessage[]>>(INITIAL_MESSAGES);
  const [quorumRequests, setQuorumRequests] = useState<QuorumVoteRequest[]>(INITIAL_QUORUM_REQUESTS);
  const [campaigns, setCampaigns] = useState<Record<string, TempleCampaign>>(DEFAULT_TEMPLE_CAMPAIGNS);

  // Clean separate windows like Telegram / Max
  const [section, setSection] = useState<MessengerSection>('chats');
  const [openChatRoomId, setOpenChatRoomId] = useState<string | null>(null);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newChatPickerOpen, setNewChatPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupsSubFilter, setGroupsSubFilter] = useState<'all' | 'interests' | 'ministry' | 'councils'>('all');

  // Full-screen Calling UI & Call Logs
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);
  const [callHistory, setCallHistory] = useState<CallLogEntry[]>([
    {
      id: 'call-init-1',
      peerId: 'PLN-91C4-33D8',
      peerName: 'Пастор Илия Ковалёв',
      direction: 'incoming',
      isVideo: false,
      time: '10:15',
      durationLabel: '04:18',
    },
    {
      id: 'call-init-2',
      peerId: 'PLN-73E0-18F5',
      peerName: 'Мария Соколова',
      direction: 'outgoing',
      isVideo: true,
      time: 'Вчера',
      durationLabel: '12:04',
    },
  ]);

  const [draftText, setDraftText] = useState('');
  const [stickerOpen, setStickerOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [scriptureModalOpen, setScriptureModalOpen] = useState(false);
  const [quietCircleModalOpen, setQuietCircleModalOpen] = useState(false);
  const [inspectedMemberId, setInspectedMemberId] = useState<string | null>(null);
  const [templeDonationAmount, setTempleDonationAmount] = useState(500);
  const [templeDonationSuccess, setTempleDonationSuccess] = useState<string | null>(null);

  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [syncedPassageByRoom, setSyncedPassageByRoom] = useState<Record<string, ScriptureSyncPayload>>({});
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const myMinistry = MINISTRY_BY_ID[profile.ministryId] ?? MINISTRY_BY_ID.parishioner;

  useEffect(() => {
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    try {
      const savedRaw = window.localStorage.getItem(STATE_STORAGE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as {
          messagesByRoom?: Record<string, ChatMessage[]>;
          quorumRequests?: QuorumVoteRequest[];
          customRooms?: ChatRoom[];
        };
        if (parsed.messagesByRoom) {
          setMessagesByRoom((prev) => ({ ...prev, ...parsed.messagesByRoom }));
        }
        if (parsed.quorumRequests) {
          setQuorumRequests(parsed.quorumRequests);
        }
        if (Array.isArray(parsed.customRooms) && parsed.customRooms.length > 0) {
          setRooms((prev) => {
            const existingIds = new Set(prev.map((r) => r.id));
            const extra = parsed.customRooms!.filter((r) => !existingIds.has(r.id));
            return [...extra, ...prev];
          });
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      const initialIds = new Set(INITIAL_ROOMS.map((r) => r.id));
      const customRooms = rooms.filter((r) => !initialIds.has(r.id));
      window.localStorage.setItem(
        STATE_STORAGE_KEY,
        JSON.stringify({ messagesByRoom, quorumRequests, customRooms })
      );
    } catch {
      // ignore
    }
  }, [messagesByRoom, quorumRequests, rooms]);

  const myMinistryRoom: ChatRoom = useMemo(() => {
    const sameMinistryMemberIds = members
      .filter((m) => !m.isBlocked && m.ministryId === profile.ministryId)
      .map((m) => m.userId);
    return {
      id: `room-ministry-${profile.ministryId}`,
      title: myMinistry.title,
      subtitle: `Моё служение · ${sameMinistryMemberIds.length + 1} служителей`,
      description: 'Автоматический общий чат всех братьев и сестёр с этим бейджем служения.',
      category: 'my_ministry',
      ministryId: profile.ministryId,
      memberIds: [profile.userId, ...sameMinistryMemberIds],
      guestIds: [],
      unreadCount: 0,
      lastActivity: 'Сейчас',
    };
  }, [members, myMinistry.title, profile.ministryId, profile.userId]);

  useEffect(() => {
    setMessagesByRoom((prev) => {
      if (prev[myMinistryRoom.id]) return prev;
      return {
        ...prev,
        [myMinistryRoom.id]: [
          {
            id: `sys-${myMinistryRoom.id}`,
            roomId: myMinistryRoom.id,
            senderId: 'system',
            senderName: myMinistry.title,
            kind: 'system',
            text: `Добро пожаловать в комнату «${myMinistry.title}». Здесь собраны братья и сёстры с вашим служением.`,
            timestamp: 'Сегодня',
          },
        ],
      };
    });
  }, [myMinistry.title, myMinistryRoom.id]);

  const totalUnread = useMemo(() => {
    return rooms.reduce((acc, r) => {
      if (profile.quietModeEnabled) {
        const isTrustedPeer = r.peerUserId && profile.trustedCircleIds.includes(r.peerUserId);
        return isTrustedPeer ? acc + r.unreadCount : acc;
      }
      return acc + r.unreadCount;
    }, 0);
  }, [profile.quietModeEnabled, profile.trustedCircleIds, rooms]);

  useEffect(() => {
    onUnreadCountChange?.(totalUnread);
  }, [onUnreadCountChange, totalUnread]);

  useEffect(() => {
    const ingestIncoming = (fromId: string, rawText: string) => {
      const envelope = parseIncomingBridgeText(rawText);
      const sender = members.find((m) => m.userId === fromId);
      const targetRoomId = envelope.roomId ?? `dm-${fromId}`;

      const isTrusted = profile.trustedCircleIds.includes(fromId);
      if (profile.quietModeEnabled && !isTrusted) {
        setNoticeBanner(
          `Тихие часы: сообщение от ${sender ? `${sender.firstName} ${sender.lastName}` : fromId} доставлено без звука.`
        );
      }

      if (envelope.kind === 'scripture_sync' && envelope.scriptureRef) {
        const ref = envelope.scriptureRef;
        setSyncedPassageByRoom((prev) => ({ ...prev, [targetRoomId]: ref }));
      }

      const incomingMsg: ChatMessage = {
        id: `in-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomId: targetRoomId,
        senderId: fromId,
        senderName:
          envelope.senderName ?? (sender ? `${sender.firstName} ${sender.lastName}` : fromId),
        senderMinistryId: sender?.ministryId,
        kind:
          envelope.kind === 'sticker'
            ? 'sticker'
            : envelope.kind === 'scripture_sync'
              ? 'scripture_sync'
              : 'text',
        text: envelope.text ?? rawText,
        stickerId: envelope.stickerId,
        scriptureRef: envelope.scriptureRef,
        timestamp: nowTimeLabel(),
        e2eeVerified: true,
      };

      setMessagesByRoom((prev) => ({
        ...prev,
        [targetRoomId]: [...(prev[targetRoomId] ?? []), incomingMsg],
      }));

      setRooms((prev) => {
        const exists = prev.some((r) => r.id === targetRoomId);
        if (exists) {
          return prev.map((r) =>
            r.id === targetRoomId
              ? {
                  ...r,
                  unreadCount: openChatRoomId === targetRoomId ? 0 : r.unreadCount + 1,
                  lastActivity: incomingMsg.timestamp,
                }
              : r
          );
        }
        return [
          {
            id: targetRoomId,
            title: incomingMsg.senderName,
            subtitle: `Крипто-ID ${fromId}`,
            category: 'dm',
            peerUserId: fromId,
            memberIds: [fromId],
            guestIds: [],
            unreadCount: 1,
            lastActivity: incomingMsg.timestamp,
          },
          ...prev,
        ];
      });
    };

    window.onMessage = (fromId: string, text: string) => {
      ingestIncoming(fromId, text);
    };

    const pollTimer = window.setInterval(async () => {
      const batch = await pollRelayMessages(profile.userId);
      for (const msg of batch) {
        ingestIncoming(msg.fromId, msg.text);
      }
    }, 6500);

    return () => {
      delete window.onMessage;
      window.clearInterval(pollTimer);
    };
  }, [members, openChatRoomId, profile.quietModeEnabled, profile.trustedCircleIds, profile.userId]);

  useEffect(() => {
    if (!isRecordingVoice) return;
    const id = window.setInterval(() => setVoiceSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecordingVoice]);

  useEffect(() => {
    if (!activeCall) {
      setCallSeconds(0);
      return;
    }
    const id = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeCall]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [openChatRoomId, messagesByRoom]);

  const allRooms = useMemo(() => [myMinistryRoom, ...rooms], [myMinistryRoom, rooms]);
  const activeRoom = openChatRoomId
    ? allRooms.find((r) => r.id === openChatRoomId) ?? null
    : null;

  const isClosedCouncilLockedForMe = useMemo(() => {
    if (!activeRoom || !activeRoom.isClosedCouncil) return false;
    const isNativeMinistryMember = activeRoom.ministryId === profile.ministryId;
    const isGuest = activeRoom.guestIds.includes(profile.userId);
    const isExplicitMember = activeRoom.memberIds.includes(profile.userId);
    return !isNativeMinistryMember && !isGuest && !isExplicitMember;
  }, [activeRoom, profile.ministryId, profile.userId]);

  // Pure clean Telegram-style Chats list (only active DMs + user's groups, NO piled directory below!)
  const myChatList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRooms.filter((r) => {
      if (r.category === 'dm') {
        const peer = members.find((m) => m.userId === r.peerUserId);
        if (peer?.isBlocked) return false;
      } else {
        const joined =
          r.category === 'my_ministry' ||
          r.memberIds.includes(profile.userId) ||
          r.guestIds.includes(profile.userId) ||
          r.ministryId === profile.ministryId;
        if (!joined) return false;
      }
      if (!q) return true;
      return r.title.toLowerCase().includes(q) || r.subtitle.toLowerCase().includes(q);
    });
  }, [allRooms, members, profile.ministryId, profile.userId, searchQuery]);

  const catalogGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRooms.filter((r) => {
      if (r.category === 'dm') return false;
      if (groupsSubFilter === 'interests' && r.category !== 'interest_group') return false;
      if (groupsSubFilter === 'ministry' && r.category !== 'my_ministry') return false;
      if (groupsSubFilter === 'councils' && r.category !== 'closed_council') return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        (r.interestTopic?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allRooms, groupsSubFilter, searchQuery]);

  const activeContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (m.isBlocked) return false;
      if (!q) return true;
      return (
        `${m.firstName} ${m.lastName}`.toLowerCase().includes(q) ||
        m.city.toLowerCase().includes(q) ||
        (MINISTRY_BY_ID[m.ministryId]?.title.toLowerCase().includes(q) ?? false)
      );
    });
  }, [members, searchQuery]);

  const sameMinistryPeers = useMemo(() => {
    return members.filter((m) => !m.isBlocked && m.ministryId === profile.ministryId);
  }, [members, profile.ministryId]);

  const pendingInvitees = useMemo(() => {
    return members.filter(
      (m) => m.invitedByMe && m.trustStatus === 'PENDING_TRUST' && !m.isBlocked
    );
  }, [members]);

  const startCall = (peerId: string, peerName: string, peerSubtitle: string, isVideo: boolean) => {
    setCallSeconds(0);
    setActiveCall({
      peerId,
      peerName,
      peerSubtitle,
      isVideo,
      muted: false,
      speakerOn: false,
    });
  };

  const endActiveCall = () => {
    if (!activeCall) return;
    const mins = String(Math.floor(callSeconds / 60)).padStart(2, '0');
    const secs = String(callSeconds % 60).padStart(2, '0');
    setCallHistory((prev) => [
      {
        id: `call-${Date.now()}`,
        peerId: activeCall.peerId,
        peerName: activeCall.peerName,
        direction: 'outgoing',
        isVideo: activeCall.isVideo,
        time: nowTimeLabel(),
        durationLabel: `${mins}:${secs}`,
      },
      ...prev,
    ]);
    setActiveCall(null);
  };

  const openRoomWindow = (roomId: string) => {
    setCreateGroupOpen(false);
    setNewChatPickerOpen(false);
    setOpenChatRoomId(roomId);
    setStickerOpen(false);
    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r)));
  };

  const openDmWithMember = (member: MessengerMember, focusComposer = false) => {
    const roomId = `dm-${member.userId}`;
    const ministryTitle = MINISTRY_BY_ID[member.ministryId]?.title ?? 'Прихожанин';
    setRooms((prev) => {
      if (prev.some((r) => r.id === roomId)) return prev;
      return [
        {
          id: roomId,
          title: `${member.firstName} ${member.lastName}`,
          subtitle: `${ministryTitle} · ${member.city}`,
          category: 'dm',
          peerUserId: member.userId,
          memberIds: [member.userId],
          guestIds: [],
          unreadCount: 0,
          lastActivity: 'Сейчас',
        },
        ...prev,
      ];
    });
    setSection('chats');
    openRoomWindow(roomId);
    if (focusComposer) {
      window.setTimeout(() => composerInputRef.current?.focus(), 140);
    }
  };

  const handleJoinInterestGroup = (room: ChatRoom) => {
    setRooms((prev) =>
      prev.map((r) =>
        r.id === room.id && !r.memberIds.includes(profile.userId)
          ? { ...r, memberIds: [...r.memberIds, profile.userId] }
          : r
      )
    );
    openRoomWindow(room.id);
  };

  const handleCreateGroup = (input: {
    title: string;
    description: string;
    interestTopic: string;
    isClosedCouncil: boolean;
    selectedMemberIds: string[];
  }) => {
    const newId = `grp-${Date.now().toString(36)}`;
    const memberIds = Array.from(new Set([profile.userId, ...input.selectedMemberIds]));
    const newRoom: ChatRoom = {
      id: newId,
      title: input.title,
      subtitle: input.isClosedCouncil
        ? `Закрытый совет · ${memberIds.length} участников`
        : `${input.interestTopic} · ${memberIds.length} участников`,
      description: input.description,
      interestTopic: input.interestTopic,
      category: input.isClosedCouncil ? 'closed_council' : 'interest_group',
      isClosedCouncil: input.isClosedCouncil,
      memberIds,
      guestIds: [],
      unreadCount: 0,
      lastActivity: 'Сейчас',
    };

    const welcomeMsg: ChatMessage = {
      id: `sys-${newId}`,
      roomId: newId,
      senderId: 'system',
      senderName: 'Группа создана',
      kind: 'system',
      text: `${profile.firstName} ${profile.lastName} создал(а) группу «${input.title}» (${input.interestTopic}).`,
      timestamp: nowTimeLabel(),
    };

    setRooms((prev) => [newRoom, ...prev]);
    setMessagesByRoom((prev) => ({ ...prev, [newId]: [welcomeMsg] }));
    setCreateGroupOpen(false);
    setSection('groups');
    setOpenChatRoomId(newId);
  };

  const handleSaveProfile = (updated: BelieverProfile) => {
    setProfile(updated);
    void syncRelayProfile(updated);
  };

  const activatePendingInviteeOnFirstMessage = (peerUserId?: string) => {
    if (!peerUserId) return;
    const target = members.find(
      (m) => m.userId === peerUserId && m.invitedByMe && m.trustStatus === 'PENDING_TRUST'
    );
    if (!target) return;

    setMembers((prev) =>
      prev.map((m) =>
        m.userId === peerUserId ? { ...m, trustStatus: 'ACTIVE', invitedByMe: false } : m
      )
    );
    const roomId = `dm-${peerUserId}`;
    const sysMsg: ChatMessage = {
      id: `trust-ok-${Date.now()}`,
      roomId,
      senderId: 'system',
      senderName: 'Поручительство',
      kind: 'system',
      text: `Первое личное сообщение отправлено. Аккаунт ${target.firstName} ${target.lastName} активирован (ACTIVE).`,
      timestamp: nowTimeLabel(),
    };
    setMessagesByRoom((prev) => ({
      ...prev,
      [roomId]: [...(prev[roomId] ?? []), sysMsg],
    }));
  };

  const handleSendTextMessage = async () => {
    const clean = draftText.trim();
    if (!clean || !activeRoom) return;

    if (profile.trustStatus === 'PENDING_TRUST' && activeRoom.category !== 'dm') {
      setNoticeBanner(
        'Пока ваш статус PENDING_TRUST, общие группы закрыты до первого сообщения от поручителя.'
      );
      return;
    }

    const toId = activeRoom.peerUserId ?? activeRoom.id;
    const msg: ChatMessage = {
      id: `m-${Date.now()}`,
      roomId: activeRoom.id,
      senderId: profile.userId,
      senderName: `${profile.firstName} ${profile.lastName}`,
      senderMinistryId: profile.ministryId,
      isChatGuest: activeRoom.guestIds.includes(profile.userId),
      kind: 'text',
      text: clean,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
      e2eeVerified: true,
    };

    setMessagesByRoom((prev) => ({
      ...prev,
      [activeRoom.id]: [...(prev[activeRoom.id] ?? []), msg],
    }));
    setDraftText('');
    activatePendingInviteeOnFirstMessage(activeRoom.peerUserId);
    await dispatchEncryptedMessage(profile.userId, toId, clean);
  };

  const handleSendSticker = async (sticker: StickerItem) => {
    if (!activeRoom) return;
    const toId = activeRoom.peerUserId ?? activeRoom.id;
    const msg: ChatMessage = {
      id: `stk-${Date.now()}`,
      roomId: activeRoom.id,
      senderId: profile.userId,
      senderName: `${profile.firstName} ${profile.lastName}`,
      senderMinistryId: profile.ministryId,
      isChatGuest: activeRoom.guestIds.includes(profile.userId),
      kind: 'sticker',
      stickerId: sticker.id,
      text: `${sticker.title} — ${sticker.caption}`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
      e2eeVerified: true,
    };

    setMessagesByRoom((prev) => ({
      ...prev,
      [activeRoom.id]: [...(prev[activeRoom.id] ?? []), msg],
    }));
    setStickerOpen(false);
    activatePendingInviteeOnFirstMessage(activeRoom.peerUserId);

    const payload = JSON.stringify({
      kind: 'sticker',
      stickerId: sticker.id,
      text: msg.text,
      roomId: activeRoom.id,
      senderName: msg.senderName,
    });
    await dispatchEncryptedMessage(profile.userId, toId, payload);
  };

  const handleAttachMedia = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeRoom) return;
    e.target.value = '';

    const compressed = await compressMediaPreview(file);
    const fileId = `media-${Date.now().toString(36)}`;
    const toId = activeRoom.peerUserId ?? activeRoom.id;
    const msg: ChatMessage = {
      id: `med-${Date.now()}`,
      roomId: activeRoom.id,
      senderId: profile.userId,
      senderName: `${profile.firstName} ${profile.lastName}`,
      senderMinistryId: profile.ministryId,
      isChatGuest: activeRoom.guestIds.includes(profile.userId),
      kind: 'media',
      text:
        compressed.mediaType === 'video'
          ? `Видеофрагмент (${compressed.sizeLabel}) · E2EE`
          : `Изображение (${compressed.sizeLabel}) · E2EE`,
      media: {
        fileId,
        fileName: file.name,
        mediaType: compressed.mediaType,
        sizeLabel: compressed.sizeLabel,
        thumbnailDataUrl: compressed.thumbnailDataUrl,
        e2eeKeyHint: `FileKey-${fileId.slice(-6).toUpperCase()}`,
      },
      timestamp: nowTimeLabel(),
      deliveredAck: true,
      e2eeVerified: true,
    };

    setMessagesByRoom((prev) => ({
      ...prev,
      [activeRoom.id]: [...(prev[activeRoom.id] ?? []), msg],
    }));
    activatePendingInviteeOnFirstMessage(activeRoom.peerUserId);
    await dispatchEncryptedMessage(profile.userId, toId, `[MEDIA:${fileId}] ${msg.text}`);
  };

  const handleToggleVoiceRecord = async () => {
    if (!activeRoom) return;
    if (!isRecordingVoice) {
      setVoiceSeconds(1);
      setIsRecordingVoice(true);
      return;
    }

    const duration = Math.max(2, voiceSeconds);
    setIsRecordingVoice(false);
    setVoiceSeconds(0);
    const toId = activeRoom.peerUserId ?? activeRoom.id;
    const msg: ChatMessage = {
      id: `voc-${Date.now()}`,
      roomId: activeRoom.id,
      senderId: profile.userId,
      senderName: `${profile.firstName} ${profile.lastName}`,
      senderMinistryId: profile.ministryId,
      isChatGuest: activeRoom.guestIds.includes(profile.userId),
      kind: 'voice',
      voiceDurationSec: duration,
      text: `Голосовое сообщение · 0:${String(duration).padStart(2, '0')}`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
      e2eeVerified: true,
    };
    setMessagesByRoom((prev) => ({
      ...prev,
      [activeRoom.id]: [...(prev[activeRoom.id] ?? []), msg],
    }));
    activatePendingInviteeOnFirstMessage(activeRoom.peerUserId);
    await dispatchEncryptedMessage(profile.userId, toId, `[VOICE:${duration}s]`);
  };

  const handleSyncPassage = async (payload: ScriptureSyncPayload) => {
    const targetRoomId =
      activeRoom?.id ?? (activeCall ? `dm-${activeCall.peerId}` : null);
    if (!targetRoomId) return;

    setSyncedPassageByRoom((prev) => ({ ...prev, [targetRoomId]: payload }));
    const toId = activeRoom?.peerUserId ?? activeCall?.peerId ?? targetRoomId;

    const msg: ChatMessage = {
      id: `scr-${Date.now()}`,
      roomId: targetRoomId,
      senderId: profile.userId,
      senderName: `${profile.firstName} ${profile.lastName}`,
      kind: 'scripture_sync',
      scriptureRef: payload,
      text: `${payload.bookTitle} ${payload.chapter}:${payload.verse} — «${payload.verseText}»`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
      e2eeVerified: true,
    };

    setMessagesByRoom((prev) => ({
      ...prev,
      [targetRoomId]: [...(prev[targetRoomId] ?? []), msg],
    }));

    const wireEnvelope = JSON.stringify({
      kind: 'scripture_sync',
      roomId: targetRoomId,
      scriptureRef: payload,
      text: msg.text,
      senderName: msg.senderName,
    });
    await dispatchEncryptedMessage(profile.userId, toId, wireEnvelope);
  };

  const handleRequestClosedCouncilJoin = (room: ChatRoom) => {
    const existing = quorumRequests.find(
      (q) =>
        q.roomId === room.id &&
        q.applicantId === profile.userId &&
        q.resolvedStatus === 'pending'
    );
    if (existing) return;

    const newReq: QuorumVoteRequest = {
      id: `q-${Date.now()}`,
      roomId: room.id,
      roomTitle: room.title,
      applicantId: profile.userId,
      applicantName: `${profile.firstName} ${profile.lastName}`,
      applicantAvatar: profile.avatarDataUrl,
      applicantMinistryId: profile.ministryId,
      applicantMinistryTitle: myMinistry.title,
      approvals: 0,
      rejections: 0,
      requiredVotes: 10,
      resolvedStatus: 'pending',
      createdAt: nowTimeLabel(),
    };

    const voteMsg: ChatMessage = {
      id: `qm-${Date.now()}`,
      roomId: room.id,
      senderId: 'system',
      senderName: 'Соборное одобрение',
      kind: 'quorum',
      quorumRequestId: newReq.id,
      text: `${newReq.applicantName} из служения «${newReq.applicantMinistryTitle}» просит разрешение войти в чат`,
      timestamp: nowTimeLabel(),
    };

    setQuorumRequests((prev) => [newReq, ...prev]);
    setMessagesByRoom((prev) => ({
      ...prev,
      [room.id]: [...(prev[room.id] ?? []), voteMsg],
    }));
    void submitRelayRoomVote(newReq, profile.userId, 'approve');
  };

  const handleVoteQuorum = (requestId: string, decision: 'approve' | 'reject') => {
    const targetReq = quorumRequests.find((q) => q.id === requestId);
    if (!targetReq) return;

    const nextApprovals =
      decision === 'approve' ? targetReq.approvals + 1 : targetReq.approvals;
    const nextRejections =
      decision === 'reject' ? targetReq.rejections + 1 : targetReq.rejections;
    const reachedQuorum = nextApprovals >= targetReq.requiredVotes;

    setQuorumRequests((prev) =>
      prev.map((q) =>
        q.id === requestId
          ? {
              ...q,
              approvals: nextApprovals,
              rejections: nextRejections,
              myVote: decision,
              resolvedStatus: reachedQuorum
                ? 'approved'
                : nextRejections >= 5
                  ? 'rejected'
                  : 'pending',
            }
          : q
      )
    );

    if (reachedQuorum) {
      setRooms((prev) =>
        prev.map((r) =>
          r.id === targetReq.roomId
            ? {
                ...r,
                guestIds: r.guestIds.includes(targetReq.applicantId)
                  ? r.guestIds
                  : [...r.guestIds, targetReq.applicantId],
              }
            : r
        )
      );
    }

    void submitRelayRoomVote(targetReq, profile.userId, decision);
  };

  const handleBlockForever = (memberId: string) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.userId === memberId
          ? { ...m, isBlocked: true, trustStatus: 'BLOCKED', invitedByMe: false }
          : m
      )
    );
    setNoticeBanner('Аккаунт заблокирован навсегда.');
  };

  const handleToggleTrustedCircle = (memberId: string) => {
    setProfile((prev) => {
      const exists = prev.trustedCircleIds.includes(memberId);
      if (exists) {
        return {
          ...prev,
          trustedCircleIds: prev.trustedCircleIds.filter((id) => id !== memberId),
        };
      }
      if (prev.trustedCircleIds.length >= 5) {
        setNoticeBanner('В «Круге доверия» можно выбрать до 5 человек.');
        return prev;
      }
      return {
        ...prev,
        trustedCircleIds: [...prev.trustedCircleIds, memberId],
      };
    });
  };

  const handleDonateToTemple = (member: MessengerMember, campaign: TempleCampaign) => {
    const amount = Math.max(100, templeDonationAmount);
    setCampaigns((prev) => ({
      ...prev,
      [member.userId]: {
        ...campaign,
        collectedRub: campaign.collectedRub + amount,
        donorsCount: campaign.donorsCount + 1,
      },
    }));
    const roomId = `dm-${member.userId}`;
    const receipt: ChatMessage = {
      id: `pledge-${Date.now()}`,
      roomId,
      senderId: profile.userId,
      senderName: `${profile.firstName} ${profile.lastName}`,
      kind: 'temple_pledge',
      text: `Дар на строительство храма «${campaign.title}»: ${amount.toLocaleString('ru-RU')} ₽`,
      timestamp: nowTimeLabel(),
      deliveredAck: true,
    };
    setMessagesByRoom((prev) => ({
      ...prev,
      [roomId]: [...(prev[roomId] ?? []), receipt],
    }));
    setTempleDonationSuccess(
      `Благодарность принята: ${amount.toLocaleString('ru-RU')} ₽ зачислены в сбор «${campaign.title}».`
    );
    window.setTimeout(() => setTempleDonationSuccess(null), 3200);
  };

  const handleSpendWalletSlnc = (amount: number): boolean => {
    if (profile.walletBalanceSlnc < amount) return false;
    setProfile((prev) => ({ ...prev, walletBalanceSlnc: prev.walletBalanceSlnc - amount }));
    return true;
  };

  const inspectedMember = inspectedMemberId
    ? members.find((m) => m.userId === inspectedMemberId) ?? null
    : null;
  const inspectedCampaign = inspectedMember ? campaigns[inspectedMember.userId] : undefined;

  const activeMessages = activeRoom ? messagesByRoom[activeRoom.id] ?? [] : [];
  const activeSyncedScripture = activeRoom ? syncedPassageByRoom[activeRoom.id] ?? null : null;

  const messengerTabs: Array<{
    id: MessengerSection;
    label: string;
    icon: typeof MessageCircle;
    badge?: number;
  }> = [
    { id: 'chats', label: 'Чаты', icon: MessageCircle, badge: totalUnread > 0 ? totalUnread : undefined },
    { id: 'calls', label: 'Звонки', icon: Phone },
    { id: 'groups', label: 'Группы', icon: Users },
    { id: 'channel', label: 'Канал', icon: Sparkles },
    {
      id: 'cabinet',
      label: 'Кабинет',
      icon: UserCircle2,
      badge: pendingInvitees.length > 0 ? pendingInvitees.length : undefined,
    },
  ];

  const sectionTitle =
    section === 'chats'
      ? 'Чаты'
      : section === 'calls'
        ? 'Звонки'
        : section === 'groups'
          ? 'Группы и интересы'
          : section === 'channel'
            ? 'Анонсы и Слово'
            : 'Личный кабинет';

  return (
    <div className="fixed inset-0 z-[70] bg-[#07090F] text-[#F5F2EB] flex flex-col lg:flex-row">
      {/* Desktop Dedicated Left Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#0B0E17] border-r border-[#D4AF37]/20 p-5 justify-between">
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-luxury text-xl font-semibold tracking-wide text-[#F5F2EB]">
                Пилигрим
              </div>
              <div className="text-xs text-[#D4AF37]">Личное общение</div>
            </div>
            {onCloseMessenger && (
              <button
                type="button"
                onClick={onCloseMessenger}
                aria-label="Вернуться в главное окно"
                className="min-h-[38px] px-3 rounded-xl bg-[#12141C] hover:bg-[#191D2A] border border-white/[0.1] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
            )}
          </div>

          <nav className="space-y-1.5" aria-label="Разделы мессенджера">
            {messengerTabs.map((item) => {
              const Icon = item.icon;
              const isCurrent =
                !createGroupOpen && !newChatPickerOpen && !openChatRoomId && section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setCreateGroupOpen(false);
                    setNewChatPickerOpen(false);
                    setOpenChatRoomId(null);
                    setSection(item.id);
                  }}
                  className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-[#D4AF37]/16 text-[#F5F2EB] border border-[#D4AF37]/40'
                      : 'text-[#A8A095] hover:text-[#F5F2EB] hover:bg-white/[0.03]'
                  }`}
                >
                  <Icon className={`w-5 h-5 shrink-0 ${isCurrent ? 'text-[#E5C158]' : ''}`} />
                  <span className="flex-1 text-left">{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[#D4AF37] text-[#07090F] text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              setOpenChatRoomId(null);
              setNewChatPickerOpen(false);
              setCreateGroupOpen(true);
            }}
            className="w-full min-h-[48px] px-4 rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Создать группу</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateGroupOpen(false);
            setNewChatPickerOpen(false);
            setOpenChatRoomId(null);
            setSection('cabinet');
          }}
          className="p-3 rounded-2xl bg-[#12141C] border border-[#D4AF37]/25 flex items-center gap-3 text-left cursor-pointer hover:border-[#D4AF37]/50"
        >
          <div className="w-10 h-10 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] to-[#8C6D23] shrink-0">
            <div className="w-full h-full rounded-full bg-[#07090F] overflow-hidden flex items-center justify-center">
              {profile.avatarDataUrl ? (
                <img
                  src={profile.avatarDataUrl}
                  alt={profile.firstName}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className="w-5 h-5 text-[#D4AF37]" />
              )}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#F5F2EB] truncate">
              {profile.firstName} {profile.lastName}
            </div>
            <div className="text-[11px] text-[#D4AF37] truncate">{myMinistry.shortTitle}</div>
          </div>
        </button>
      </aside>

      {/* Main Standalone Workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* WINDOW 1: Create Group */}
        {createGroupOpen ? (
          <CreateGroupView
            members={members}
            onCancel={() => setCreateGroupOpen(false)}
            onCreateGroup={handleCreateGroup}
          />
        ) : newChatPickerOpen ? (
          /* WINDOW 2: New Chat Contacts Window (separate from Chats list!) */
          <div className="flex flex-col h-full bg-[#07090F]">
            <header className="h-14 sm:h-16 px-4 bg-[#0D1018] border-b border-[#D4AF37]/25 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setNewChatPickerOpen(false)}
                className="min-h-[44px] px-3 -ml-2 rounded-xl text-[#E5C158] hover:bg-white/[0.04] inline-flex items-center gap-2 text-sm font-medium cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
                <span>Назад</span>
              </button>
              <h1 className="font-luxury text-xl sm:text-2xl font-semibold text-[#F5F2EB]">
                Новое сообщение
              </h1>
              <button
                type="button"
                onClick={() => {
                  setNewChatPickerOpen(false);
                  setCreateGroupOpen(true);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[#D4AF37]/16 border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C158] cursor-pointer"
              >
                + Группа
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
              <div className="max-w-2xl mx-auto space-y-4">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#9B9488] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Найти брата или сестру по имени или городу..."
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-[#12141C] border border-[#D4AF37]/25 focus:border-[#D4AF37] text-[15px] text-[#F5F2EB] outline-none"
                  />
                </div>

                <div className="bg-[#12141C] border border-[#D4AF37]/20 rounded-3xl divide-y divide-white/[0.06] overflow-hidden">
                  {activeContacts.map((m) => (
                    <div
                      key={m.userId}
                      className="px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => openDmWithMember(m, true)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="w-11 h-11 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] to-[#7B6123] shrink-0">
                          <div className="w-full h-full rounded-full bg-[#07090F] flex items-center justify-center text-[#E5C158] font-luxury text-base font-semibold">
                            {m.firstName.slice(0, 1)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold text-[#F5F2EB] truncate">
                            {m.firstName} {m.lastName}
                          </div>
                          <div className="text-xs text-[#9B9488] truncate">
                            {MINISTRY_BY_ID[m.ministryId]?.title} · {m.city}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          startCall(
                            m.userId,
                            `${m.firstName} ${m.lastName}`,
                            MINISTRY_BY_ID[m.ministryId]?.shortTitle ?? 'Собеседник',
                            false
                          )
                        }
                        aria-label={`Позвонить ${m.firstName}`}
                        className="min-h-[42px] min-w-[42px] rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#E5C158] cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : activeRoom ? (
          /* WINDOW 3: Standalone Open Chat / Group Conversation Window */
          <div className="flex flex-col h-full bg-[#07090F]">
            <header className="min-h-[60px] px-3 sm:px-5 py-2.5 bg-[#0D1018] border-b border-[#D4AF37]/25 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setOpenChatRoomId(null);
                    setStickerOpen(false);
                  }}
                  aria-label="Назад к списку"
                  className="min-h-[44px] px-2.5 -ml-1 rounded-xl text-[#E5C158] hover:bg-white/[0.04] inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                <div className="w-10 h-10 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] to-[#7B6123] shrink-0">
                  <div className="w-full h-full rounded-full bg-[#12141C] flex items-center justify-center text-[#E5C158] font-luxury text-base font-semibold">
                    {activeRoom.title.slice(0, 1)}
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="font-luxury text-lg sm:text-xl font-semibold text-[#F5F2EB] truncate">
                      {activeRoom.title}
                    </h1>
                    {activeRoom.guestIds.includes(profile.userId) && (
                      <span className="px-2 py-0.5 rounded bg-[#D4AF37]/20 border border-[#D4AF37]/45 text-[10px] font-semibold text-[#E5C158] shrink-0">
                        Гость чата
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#9B9488] truncate">{activeRoom.subtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setScriptureModalOpen(true)}
                  title="Читать Писание вместе"
                  className="min-h-[42px] px-2.5 sm:px-3 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-xs font-semibold text-[#E5C158] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">Писание</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startCall(
                      activeRoom.peerUserId ?? activeRoom.id,
                      activeRoom.title,
                      activeRoom.subtitle,
                      false
                    )
                  }
                  aria-label="Аудиозвонок"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-[#12141C] border border-[#D4AF37]/25 hover:border-[#D4AF37] text-[#E5C158] cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startCall(
                      activeRoom.peerUserId ?? activeRoom.id,
                      activeRoom.title,
                      activeRoom.subtitle,
                      true
                    )
                  }
                  aria-label="Видеозвонок"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-[#12141C] border border-[#D4AF37]/25 hover:border-[#D4AF37] text-[#E5C158] cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                </button>

                {activeRoom.peerUserId && (
                  <button
                    type="button"
                    onClick={() => setInspectedMemberId(activeRoom.peerUserId ?? null)}
                    aria-label="Профиль и сбор на храм"
                    className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-[#12141C] border border-[#D4AF37]/25 text-[#E5C158] cursor-pointer"
                  >
                    <HeartHandshake className="w-4 h-4" />
                  </button>
                )}
              </div>
            </header>

            {activeSyncedScripture && (
              <button
                type="button"
                onClick={() => setScriptureModalOpen(true)}
                className="px-4 py-2.5 bg-[#12141C] border-b border-[#D4AF37]/25 flex items-center justify-between gap-2 text-left cursor-pointer shrink-0"
              >
                <div className="min-w-0 text-xs sm:text-sm truncate">
                  <span className="font-semibold text-[#E5C158]">
                    {activeSyncedScripture.bookTitle} {activeSyncedScripture.chapter}:{activeSyncedScripture.verse}
                  </span>
                  <span className="text-[#CFC7B7] ml-2">
                    «{activeSyncedScripture.verseText}»
                  </span>
                </div>
                <span className="text-xs text-[#D4AF37] shrink-0">Открыть</span>
              </button>
            )}

            <div ref={chatScrollRef} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3.5">
              <div className="max-w-3xl mx-auto space-y-3.5">
                {isClosedCouncilLockedForMe && (
                  <div className="bg-[#12141C] border border-[#D4AF37]/35 rounded-3xl p-5 space-y-3.5 text-center max-w-md mx-auto my-4">
                    <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E5C158] mx-auto">
                      <Lock className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-luxury text-xl font-semibold text-[#F5F2EB]">
                        Закрытый совет: {activeRoom.title}
                      </h2>
                      <p className="text-sm text-[#B8B0A0] leading-relaxed">
                        Ваше служение — «{myMinistry.title}». Подайте заявку: после 10 одобрений участников совета вы получите бейдж «Гость чата».
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRequestClosedCouncilJoin(activeRoom)}
                      className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-sm font-semibold cursor-pointer transition-colors"
                    >
                      Подать запрос на вступление
                    </button>
                  </div>
                )}

                {activeMessages.map((msg) => {
                  if (msg.kind === 'quorum' && msg.quorumRequestId) {
                    const req = quorumRequests.find((q) => q.id === msg.quorumRequestId);
                    if (!req) return null;
                    return <QuorumVoteCard key={msg.id} request={req} onVote={handleVoteQuorum} />;
                  }

                  if (msg.kind === 'system') {
                    return (
                      <div key={msg.id} className="text-center py-1">
                        <span className="inline-block px-4 py-2 rounded-2xl bg-[#12141C] border border-[#D4AF37]/20 text-xs text-[#CFC7B7] max-w-lg leading-relaxed">
                          {msg.text}
                        </span>
                      </div>
                    );
                  }

                  const isMine = msg.senderId === profile.userId;
                  const ministryTag = msg.senderMinistryId
                    ? MINISTRY_BY_ID[msg.senderMinistryId]?.shortTitle
                    : undefined;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[88%] sm:max-w-[75%] rounded-2xl px-4 py-3 space-y-1.5 border ${
                          isMine
                            ? 'bg-[#171B28] border-[#D4AF37]/40 text-[#F5F2EB]'
                            : 'bg-[#12141C] border-[#D4AF37]/20 text-[#F5F2EB]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-semibold text-[#E5C158]">
                            {isMine ? 'Вы' : msg.senderName}
                          </span>
                          {ministryTag && <span className="text-[#9B9488]">· {ministryTag}</span>}
                          {msg.isChatGuest && (
                            <span className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 border border-[#D4AF37]/45 text-[10px] font-semibold text-[#E5C158]">
                              Гость чата
                            </span>
                          )}
                        </div>

                        {msg.kind === 'sticker' && msg.stickerId ? (
                          <div className="flex flex-col items-center gap-2 py-1">
                            <PilgrimStickerArt stickerId={msg.stickerId} />
                            <p className="font-luxury text-base text-[#EDE5D6] text-center">
                              {msg.text}
                            </p>
                          </div>
                        ) : msg.kind === 'media' && msg.media ? (
                          <div className="space-y-2">
                            {msg.media.thumbnailDataUrl ? (
                              <img
                                src={msg.media.thumbnailDataUrl}
                                alt={msg.media.fileName}
                                className="rounded-xl max-h-56 object-cover border border-[#D4AF37]/25"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="rounded-xl bg-[#07090F] border border-[#D4AF37]/25 p-4 flex items-center gap-3">
                                <Video className="w-6 h-6 text-[#D4AF37] shrink-0" />
                                <span className="text-xs text-[#CFC7B7] truncate">
                                  {msg.media.fileName}
                                </span>
                              </div>
                            )}
                            <p className="text-xs text-[#CFC7B7]">{msg.text}</p>
                          </div>
                        ) : msg.kind === 'scripture_sync' && msg.scriptureRef ? (
                          <div className="rounded-xl bg-[#07090F] border border-[#D4AF37]/30 p-3.5 space-y-1">
                            <div className="text-xs font-semibold text-[#D4AF37]">
                              {msg.scriptureRef.bookTitle} {msg.scriptureRef.chapter}:{msg.scriptureRef.verse}
                            </div>
                            <p className="font-luxury text-lg text-[#F5F2EB] leading-snug">
                              «{msg.scriptureRef.verseText}»
                            </p>
                          </div>
                        ) : msg.kind === 'temple_pledge' ? (
                          <div className="rounded-xl bg-[#07090F] border border-[#D4AF37]/35 p-3 flex items-center gap-2.5">
                            <HeartHandshake className="w-5 h-5 text-[#E5C158] shrink-0" />
                            <span className="text-sm font-medium text-[#E5C158]">{msg.text}</span>
                          </div>
                        ) : (
                          <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                            {msg.text}
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-1.5 text-[11px] text-[#9B9488]">
                          <span className="tabular-nums">{msg.timestamp}</span>
                          {isMine && <CheckCheck className="w-3.5 h-3.5 text-[#D4AF37]" />}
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
                  onSelectSticker={handleSendSticker}
                  onClose={() => setStickerOpen(false)}
                />
              </div>
            )}

            {!isClosedCouncilLockedForMe && (
              <div className="p-3 sm:px-5 bg-[#0D1018] border-t border-[#D4AF37]/25 shrink-0">
                <div className="max-w-3xl mx-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStickerOpen((o) => !o)}
                    aria-label="Стикеры и открытки-притчи"
                    className={`min-h-[46px] min-w-[46px] flex items-center justify-center rounded-2xl border cursor-pointer ${
                      stickerOpen
                        ? 'bg-[#D4AF37] text-[#07090F] border-[#D4AF37]'
                        : 'bg-[#12141C] border-[#D4AF37]/25 text-[#E5C158]'
                    }`}
                  >
                    <Smile className="w-5 h-5" />
                  </button>

                  <label
                    aria-label="Прикрепить фото или видео"
                    className="min-h-[46px] min-w-[46px] flex items-center justify-center rounded-2xl bg-[#12141C] border border-[#D4AF37]/25 text-[#CFC7B7] cursor-pointer"
                  >
                    <ImagePlus className="w-5 h-5" />
                    <input
                      type="file"
                      accept="image/*,video/*"
                      onChange={handleAttachMedia}
                      className="sr-only"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleToggleVoiceRecord}
                    aria-label="Голосовое сообщение"
                    className={`min-h-[46px] px-3 flex items-center justify-center gap-1.5 rounded-2xl border cursor-pointer ${
                      isRecordingVoice
                        ? 'bg-rose-900/60 border-rose-500 text-rose-100'
                        : 'bg-[#12141C] border-[#D4AF37]/25 text-[#CFC7B7]'
                    }`}
                  >
                    {isRecordingVoice ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    {isRecordingVoice && (
                      <span className="font-mono text-xs tabular-nums">
                        0:{String(voiceSeconds).padStart(2, '0')}
                      </span>
                    )}
                  </button>

                  <input
                    ref={composerInputRef}
                    type="text"
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendTextMessage();
                      }
                    }}
                    placeholder="Сообщение..."
                    className="flex-1 min-w-0 min-h-[46px] px-4 rounded-2xl bg-[#12141C] border border-[#D4AF37]/25 focus:border-[#D4AF37] text-[15px] text-[#F5F2EB] outline-none"
                  />

                  <button
                    type="button"
                    onClick={() => void handleSendTextMessage()}
                    aria-label="Отправить"
                    className="min-h-[46px] min-w-[48px] px-4 rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] flex items-center justify-center cursor-pointer"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* WINDOW 4: Top-level Sections (Chats / Calls / Groups / Channel / Cabinet) */
          <>
            {/* Clean Telegram/Max Header — NO VPN badge/button anywhere inside Messenger */}
            <header className="h-14 sm:h-16 px-4 bg-[#0D1018] border-b border-[#D4AF37]/20 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {onCloseMessenger && (
                  <button
                    type="button"
                    onClick={onCloseMessenger}
                    aria-label="Закрыть мессенджер"
                    className="lg:hidden min-h-[42px] min-w-[42px] -ml-1.5 rounded-xl hover:bg-white/[0.04] text-[#E5C158] inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )}
                <h1 className="font-luxury text-2xl font-semibold text-[#F5F2EB] truncate">
                  {sectionTitle}
                </h1>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {section === 'chats' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setNewChatPickerOpen(true)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#12141C] hover:bg-[#191D2A] border border-[#D4AF37]/30 text-xs sm:text-sm font-medium text-[#E5C158] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Написать</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateGroupOpen(true)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Users className="w-4 h-4" />
                      <span className="hidden sm:inline">Создать группу</span>
                      <span className="sm:hidden">Группа</span>
                    </button>
                  </>
                )}

                {section === 'groups' && (
                  <button
                    type="button"
                    onClick={() => setCreateGroupOpen(true)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Создать группу</span>
                  </button>
                )}
              </div>
            </header>

            {noticeBanner && (
              <div className="mx-4 mt-3 bg-[#12141C] border border-[#D4AF37]/35 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm text-[#E5C158] shrink-0">
                <span>{noticeBanner}</span>
                <button
                  type="button"
                  onClick={() => setNoticeBanner(null)}
                  className="p-1 text-[#A8A095] hover:text-[#F5F2EB] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto">
              {/* TAB 1: CHATS (Strict Telegram/Max layout — just search + clean chats list) */}
              {section === 'chats' && (
                <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 pb-6 space-y-4">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#9B9488] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Поиск чатов..."
                      className="w-full min-h-[46px] pl-11 pr-4 rounded-2xl bg-[#12141C] border border-[#D4AF37]/20 focus:border-[#D4AF37] text-[15px] text-[#F5F2EB] outline-none"
                    />
                  </div>

                  <div className="bg-[#12141C] border border-[#D4AF37]/20 rounded-3xl divide-y divide-white/[0.06] overflow-hidden">
                    {myChatList.map((room) => (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => openRoomWindow(room.id)}
                        className="w-full min-h-[74px] px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] to-[#7B6123] shrink-0">
                          <div className="w-full h-full rounded-full bg-[#07090F] flex items-center justify-center text-[#E5C158] font-luxury text-lg font-semibold">
                            {room.category === 'my_ministry' || room.category === 'interest_group' ? (
                              <Users className="w-5 h-5" />
                            ) : room.isClosedCouncil ? (
                              <ShieldCheck className="w-5 h-5" />
                            ) : (
                              room.title.slice(0, 1)
                            )}
                          </div>
                        </div>

                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[16px] font-semibold text-[#F5F2EB] truncate">
                              {room.title}
                            </span>
                            <span className="text-xs text-[#9B9488] shrink-0">
                              {room.lastActivity}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm text-[#A8A095] truncate">
                              {room.subtitle}
                            </span>
                            {room.unreadCount > 0 && (
                              <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[#D4AF37] text-[#07090F] text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0">
                                {room.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 2: CALLS (Dedicated Audio & Video Calls Window) */}
              {section === 'calls' && (
                <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 pb-6 space-y-6">
                  {/* Call a Brother or Sister right away */}
                  <section className="space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#D4AF37] px-1">
                      Позвонить сейчас (Аудио и Видео)
                    </h2>

                    <div className="bg-[#12141C] border border-[#D4AF37]/25 rounded-3xl divide-y divide-white/[0.06] overflow-hidden">
                      {members
                        .filter((m) => !m.isBlocked)
                        .map((m) => (
                          <div
                            key={m.userId}
                            className="px-4 py-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-11 h-11 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] to-[#7B6123] shrink-0">
                                <div className="w-full h-full rounded-full bg-[#07090F] flex items-center justify-center text-[#E5C158] font-luxury text-base font-semibold">
                                  {m.firstName.slice(0, 1)}
                                </div>
                              </div>
                              <div className="min-w-0">
                                <div className="text-[15px] font-semibold text-[#F5F2EB] truncate">
                                  {m.firstName} {m.lastName}
                                </div>
                                <div className="text-xs text-[#9B9488] truncate">
                                  {MINISTRY_BY_ID[m.ministryId]?.shortTitle} · {m.city}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  startCall(
                                    m.userId,
                                    `${m.firstName} ${m.lastName}`,
                                    MINISTRY_BY_ID[m.ministryId]?.title ?? 'Община',
                                    false
                                  )
                                }
                                aria-label={`Аудиозвонок ${m.firstName}`}
                                className="min-h-[42px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Phone className="w-4 h-4" />
                                <span className="hidden sm:inline">Позвонить</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startCall(
                                    m.userId,
                                    `${m.firstName} ${m.lastName}`,
                                    MINISTRY_BY_ID[m.ministryId]?.title ?? 'Община',
                                    true
                                  )
                                }
                                aria-label={`Видеозвонок ${m.firstName}`}
                                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#07090F] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-[#E5C158] flex items-center justify-center cursor-pointer"
                              >
                                <Video className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </section>

                  {/* Recent Call History */}
                  <section className="space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9B9488] px-1">
                      Недавние звонки
                    </h2>

                    <div className="bg-[#12141C] border border-white/[0.08] rounded-3xl divide-y divide-white/[0.06] overflow-hidden">
                      {callHistory.map((item) => (
                        <div
                          key={item.id}
                          className="px-4 py-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#07090F] border border-[#D4AF37]/20 flex items-center justify-center text-[#D4AF37] shrink-0">
                              {item.direction === 'incoming' ? (
                                <PhoneIncoming className="w-4 h-4" />
                              ) : (
                                <PhoneOutgoing className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#F5F2EB] truncate">
                                {item.peerName}
                              </div>
                              <div className="text-xs text-[#9B9488]">
                                {item.isVideo ? 'Видеозвонок' : 'Аудиозвонок'} · {item.time} ·{' '}
                                <span className="font-mono tabular-nums">{item.durationLabel}</span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              startCall(item.peerId, item.peerName, 'Повторный вызов', item.isVideo)
                            }
                            aria-label={`Перезвонить ${item.peerName}`}
                            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#E5C158] cursor-pointer"
                          >
                            {item.isVideo ? <Video className="w-4 h-4" /> : <PhoneCall className="w-4 h-4" />}
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 3: GROUPS & INTERESTS */}
              {section === 'groups' && (
                <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 pb-6 space-y-5">
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#9B9488] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Поиск групп по интересам или служениям..."
                        className="w-full min-h-[46px] pl-11 pr-4 rounded-2xl bg-[#12141C] border border-[#D4AF37]/20 focus:border-[#D4AF37] text-[15px] text-[#F5F2EB] outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {[
                        { id: 'all' as const, label: 'Все группы' },
                        { id: 'interests' as const, label: 'По интересам' },
                        { id: 'ministry' as const, label: 'Моё служение' },
                        { id: 'councils' as const, label: 'Закрытые советы' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setGroupsSubFilter(f.id)}
                          className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
                            groupsSubFilter === f.id
                              ? 'bg-[#D4AF37] text-[#07090F] font-semibold'
                              : 'bg-[#12141C] border border-[#D4AF37]/20 text-[#CFC7B7]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {catalogGroups.map((group) => {
                      const isJoined =
                        group.category === 'my_ministry' ||
                        group.memberIds.includes(profile.userId) ||
                        group.guestIds.includes(profile.userId) ||
                        group.ministryId === profile.ministryId;

                      return (
                        <div
                          key={group.id}
                          className="p-4 sm:p-5 rounded-3xl bg-[#12141C] border border-[#D4AF37]/25 space-y-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="text-xs font-semibold text-[#D4AF37]">
                              {group.category === 'my_ministry'
                                ? 'Ваше служение'
                                : group.category === 'closed_council'
                                  ? 'Закрытый совет (кворум 10)'
                                  : group.interestTopic ?? 'Группа по интересам'}
                            </div>
                            <h2 className="font-luxury text-xl font-semibold text-[#F5F2EB]">
                              {group.title}
                            </h2>
                            <p className="text-sm text-[#B8B0A0] leading-relaxed">
                              {group.description ?? group.subtitle}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <span className="text-xs text-[#9B9488] tabular-nums">
                              {group.memberIds.length + group.guestIds.length} участников
                            </span>

                            {isJoined ? (
                              <button
                                type="button"
                                onClick={() => openRoomWindow(group.id)}
                                className="min-h-[42px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-xs sm:text-sm font-semibold cursor-pointer"
                              >
                                Открыть чат
                              </button>
                            ) : group.category === 'closed_council' ? (
                              <button
                                type="button"
                                onClick={() => openRoomWindow(group.id)}
                                className="min-h-[42px] px-5 rounded-xl bg-[#181C29] hover:bg-[#222738] border border-[#D4AF37]/40 text-xs sm:text-sm font-semibold text-[#E5C158] cursor-pointer"
                              >
                                Подать запрос (кворум 10)
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleJoinInterestGroup(group)}
                                className="min-h-[42px] px-5 rounded-xl bg-[#D4AF37]/16 hover:bg-[#D4AF37]/28 border border-[#D4AF37]/45 text-xs sm:text-sm font-semibold text-[#E5C158] cursor-pointer"
                              >
                                Вступить и открыть
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {(groupsSubFilter === 'all' || groupsSubFilter === 'ministry') &&
                    sameMinistryPeers.length > 0 && (
                      <div className="bg-[#12141C] border border-[#D4AF37]/20 rounded-3xl p-4 sm:p-5 space-y-3">
                        <h3 className="font-luxury text-lg font-semibold text-[#F5F2EB]">
                          Служители в «{myMinistry.title}»
                        </h3>
                        <div className="divide-y divide-white/[0.06]">
                          {sameMinistryPeers.map((peer) => (
                            <div
                              key={peer.userId}
                              className="py-3 flex items-center justify-between gap-3"
                            >
                              <button
                                type="button"
                                onClick={() => setInspectedMemberId(peer.userId)}
                                className="min-w-0 text-left cursor-pointer"
                              >
                                <div className="text-sm font-semibold text-[#F5F2EB] truncate">
                                  {peer.firstName} {peer.lastName}
                                </div>
                                <div className="text-xs text-[#9B9488] truncate">
                                  {peer.churchName} · {peer.city}
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => openDmWithMember(peer, true)}
                                className="min-h-[38px] px-3.5 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C158] cursor-pointer"
                              >
                                Написать
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              )}

              {/* TAB 4: AI-CURATOR CHANNEL */}
              {section === 'channel' && (
                <div className="max-w-4xl mx-auto p-3 sm:p-6 pb-6">
                  <ChurchCuratorFeed
                    walletBalanceSlnc={profile.walletBalanceSlnc}
                    onSpendWalletSlnc={handleSpendWalletSlnc}
                  />
                </div>
              )}

              {/* TAB 5: CABINET */}
              {section === 'cabinet' && (
                <CabinetView
                  profile={profile}
                  members={members}
                  campaigns={campaigns}
                  pendingInvitees={pendingInvitees}
                  inviteModalOpen={inviteModalOpen}
                  onCloseInviteModal={() => setInviteModalOpen(false)}
                  onOpenInviteModal={() => setInviteModalOpen(true)}
                  onOpenProfileSetup={() => setProfileModalOpen(true)}
                  onToggleQuietMode={() =>
                    setProfile((p) => ({ ...p, quietModeEnabled: !p.quietModeEnabled }))
                  }
                  onOpenTrustedCircle={() => setQuietCircleModalOpen(true)}
                  onOpenMemberTemple={(memberId) => setInspectedMemberId(memberId)}
                  onStartDirectActivation={(member) => openDmWithMember(member, true)}
                  onBlockForever={handleBlockForever}
                  onReturnToVpn={() => onCloseMessenger?.()}
                />
              )}
            </div>

            {/* Messenger's Own Clean Bottom Navigation Bar (5 clear Telegram/Max tabs, NEVER covered!) */}
            <nav
              aria-label="Навигация мессенджера"
              className="lg:hidden h-16 bg-[#0B0E17] border-t border-[#D4AF37]/20 grid grid-cols-5 items-center px-1 shrink-0"
            >
              {messengerTabs.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl cursor-pointer ${
                      active ? 'text-[#E5C158]' : 'text-[#8C8579]'
                    }`}
                  >
                    <div className="relative">
                      <Icon className="w-5 h-5" />
                      {item.badge !== undefined && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-[#07090F] text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-medium whitespace-nowrap">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </>
        )}
      </div>

      {/* Full-Screen Active Voice/Video Call Overlay Window */}
      {activeCall && (
        <div
          className="fixed inset-0 z-[90] bg-[#07090F] flex flex-col items-center justify-between px-6 py-10 text-center"
          role="dialog"
          aria-modal="true"
          aria-label="Активный звонок"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#D4AF37]">
              <Shield className="w-4 h-4" />
              <span>{activeCall.isVideo ? 'Защищённый видеозвонок' : 'Защищённый звонок'}</span>
            </div>
            <div className="font-mono text-sm text-[#CFC7B7] tabular-nums">
              {callSeconds < 2
                ? 'Вызов...'
                : `${String(Math.floor(callSeconds / 60)).padStart(2, '0')}:${String(
                    callSeconds % 60
                  ).padStart(2, '0')}`}
            </div>
          </div>

          <div className="space-y-5">
            <div className="w-32 h-32 rounded-full p-1 bg-gradient-to-br from-[#E5C158] via-[#D4AF37] to-[#7B6123] mx-auto shadow-[0_0_50px_rgba(212,175,55,0.22)]">
              <div className="w-full h-full rounded-full bg-[#12141C] flex items-center justify-center font-luxury text-4xl font-semibold text-[#F5F2EB]">
                {activeCall.peerName.slice(0, 1)}
              </div>
            </div>
            <div className="space-y-1">
              <h2 className="font-luxury text-3xl font-semibold text-[#F5F2EB]">
                {activeCall.peerName}
              </h2>
              <p className="text-sm text-[#A8A095]">{activeCall.peerSubtitle}</p>
            </div>
          </div>

          <div className="w-full max-w-sm space-y-4">
            <div className="grid grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setActiveCall((c) => (c ? { ...c, muted: !c.muted } : c))}
                className={`min-h-[64px] rounded-2xl border flex flex-col items-center justify-center gap-1 text-[11px] cursor-pointer ${
                  activeCall.muted
                    ? 'bg-[#D4AF37] text-[#07090F] border-[#D4AF37] font-semibold'
                    : 'bg-[#12141C] border-[#D4AF37]/25 text-[#F5F2EB]'
                }`}
              >
                {activeCall.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                <span>Микрофон</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveCall((c) => (c ? { ...c, speakerOn: !c.speakerOn } : c))}
                className={`min-h-[64px] rounded-2xl border flex flex-col items-center justify-center gap-1 text-[11px] cursor-pointer ${
                  activeCall.speakerOn
                    ? 'bg-[#D4AF37] text-[#07090F] border-[#D4AF37] font-semibold'
                    : 'bg-[#12141C] border-[#D4AF37]/25 text-[#F5F2EB]'
                }`}
              >
                <Volume2 className="w-5 h-5" />
                <span>Динамик</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveCall((c) => (c ? { ...c, isVideo: !c.isVideo } : c))}
                className={`min-h-[64px] rounded-2xl border flex flex-col items-center justify-center gap-1 text-[11px] cursor-pointer ${
                  activeCall.isVideo
                    ? 'bg-[#D4AF37] text-[#07090F] border-[#D4AF37] font-semibold'
                    : 'bg-[#12141C] border-[#D4AF37]/25 text-[#F5F2EB]'
                }`}
              >
                <Video className="w-5 h-5" />
                <span>Видео</span>
              </button>

              <button
                type="button"
                onClick={() => setScriptureModalOpen(true)}
                className="min-h-[64px] rounded-2xl bg-[#12141C] border border-[#D4AF37]/35 text-[#E5C158] flex flex-col items-center justify-center gap-1 text-[11px] cursor-pointer"
              >
                <BookOpen className="w-5 h-5" />
                <span>Писание</span>
              </button>
            </div>

            <button
              type="button"
              onClick={endActiveCall}
              className="w-full min-h-[56px] rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              <PhoneOff className="w-5 h-5" />
              <span>Завершить звонок</span>
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <ProfileSetupModal
        open={profileModalOpen}
        profile={profile}
        onSave={handleSaveProfile}
        onClose={() => setProfileModalOpen(false)}
        onOpenTempleFund={() => setInspectedMemberId('PLN-49B2-77A1')}
      />

      {(activeRoom || activeCall) && (
        <ScriptureSyncModal
          open={scriptureModalOpen}
          peerTitle={activeRoom?.title ?? activeCall?.peerName ?? 'Собеседник'}
          currentUserName={`${profile.firstName} ${profile.lastName}`}
          syncedPassage={
            activeRoom
              ? activeSyncedScripture
              : activeCall
                ? syncedPassageByRoom[`dm-${activeCall.peerId}`] ?? null
                : null
          }
          onSyncPassage={handleSyncPassage}
          onClose={() => setScriptureModalOpen(false)}
        />
      )}

      {quietCircleModalOpen && (
        <div
          className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Круг доверия для тихих часов"
          onClick={() => setQuietCircleModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-[#0A0B0E] border border-[#D4AF37]/35 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
              <div>
                <h2 className="font-luxury text-xl font-semibold text-[#F5F2EB]">
                  Круг доверия (Тихие часы)
                </h2>
                <p className="text-xs text-[#A8A095] mt-0.5">
                  Выберите 3–5 близких людей, чьи звонки и сообщения пройдут всегда.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuietCircleModalOpen(false)}
                aria-label="Закрыть Круг доверия"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F5F2EB] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {members
                .filter((m) => !m.isBlocked && m.trustStatus === 'ACTIVE')
                .map((m) => {
                  const chosen = profile.trustedCircleIds.includes(m.userId);
                  return (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => handleToggleTrustedCircle(m.userId)}
                      className={`w-full min-h-[52px] p-3.5 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer ${
                        chosen
                          ? 'bg-[#D4AF37]/16 border-[#D4AF37] text-[#F5F2EB]'
                          : 'bg-[#12141C] border-white/[0.07] text-[#CFC7B7]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">
                          {m.firstName} {m.lastName}
                        </div>
                        <div className="text-xs text-[#9B9488] truncate">
                          {MINISTRY_BY_ID[m.ministryId]?.title} · {m.city}
                        </div>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                          chosen
                            ? 'bg-[#D4AF37] text-[#07090F]'
                            : 'bg-[#07090F] border border-white/[0.1]'
                        }`}
                      >
                        {chosen && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {inspectedMember && (
        <div
          className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Профиль участника и сбор на храм"
          onClick={() => setInspectedMemberId(null)}
        >
          <div
            className="w-full sm:max-w-md bg-[#0A0B0E] border border-[#D4AF37]/35 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-full p-0.5 bg-gradient-to-br from-[#E5C158] to-[#8C6D23] shrink-0">
                  <div className="w-full h-full rounded-full bg-[#12141C] flex items-center justify-center text-[#E5C158] font-luxury text-lg font-semibold">
                    {inspectedMember.firstName.slice(0, 1)}
                  </div>
                </div>
                <div className="min-w-0">
                  <h2 className="font-luxury text-xl font-semibold text-[#F5F2EB] truncate">
                    {inspectedMember.firstName} {inspectedMember.lastName}
                  </h2>
                  <p className="font-mono text-xs text-[#D4AF37]">
                    {inspectedMember.userId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedMemberId(null)}
                aria-label="Закрыть карточку участника"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F5F2EB] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#12141C] border border-[#D4AF37]/20 rounded-2xl p-3.5 space-y-1.5 text-sm">
              <div className="text-[#E5C158] font-semibold">
                {MINISTRY_BY_ID[inspectedMember.ministryId]?.title}
              </div>
              <div className="text-xs text-[#CFC7B7] inline-flex items-center gap-1.5">
                <Church className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>
                  {inspectedMember.churchName} · {inspectedMember.city}
                </span>
              </div>
            </div>

            {inspectedCampaign && (
              <div className="bg-[#12141C] border border-[#D4AF37]/35 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#D4AF37] inline-flex items-center gap-1.5">
                    <HeartHandshake className="w-4 h-4" />
                    Сбор на храм
                  </span>
                  <span className="text-xs text-[#9B9488] tabular-nums">
                    {inspectedCampaign.donorsCount} дарителей
                  </span>
                </div>

                <div>
                  <h3 className="font-luxury text-lg font-semibold text-[#F5F2EB]">
                    {inspectedCampaign.title}
                  </h3>
                  <p className="text-xs text-[#A8A095] mt-1 leading-relaxed">
                    {inspectedCampaign.purpose}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs tabular-nums">
                    <span className="text-[#E5C158] font-semibold">
                      {inspectedCampaign.collectedRub.toLocaleString('ru-RU')} ₽
                    </span>
                    <span className="text-[#9B9488]">
                      цель {inspectedCampaign.goalRub.toLocaleString('ru-RU')} ₽
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#07090F] overflow-hidden border border-white/[0.06]">
                    <div
                      className="h-full bg-gradient-to-r from-[#D4AF37] to-[#E5C158]"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (inspectedCampaign.collectedRub / inspectedCampaign.goalRub) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[500, 1000, 5000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTempleDonationAmount(val)}
                      className={`min-h-[40px] rounded-xl text-xs font-semibold tabular-nums cursor-pointer ${
                        templeDonationAmount === val
                          ? 'bg-[#D4AF37] text-[#07090F]'
                          : 'bg-[#07090F] border border-[#D4AF37]/25 text-[#F5F2EB]'
                      }`}
                    >
                      {val.toLocaleString('ru-RU')} ₽
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleDonateToTemple(inspectedMember, inspectedCampaign)}
                  className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <HeartHandshake className="w-4 h-4" />
                  <span>
                    Поддержать храм ({templeDonationAmount.toLocaleString('ru-RU')} ₽)
                  </span>
                </button>

                {templeDonationSuccess && (
                  <p className="text-xs text-[#E5C158] bg-[#D4AF37]/10 border border-[#D4AF37]/25 rounded-xl px-3 py-2">
                    {templeDonationSuccess}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const m = inspectedMember;
                  setInspectedMemberId(null);
                  openDmWithMember(m, true);
                }}
                className="min-h-[46px] rounded-xl bg-[#12141C] border border-[#D4AF37]/30 text-sm font-semibold text-[#F5F2EB] cursor-pointer"
              >
                Написать
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = inspectedMember;
                  setInspectedMemberId(null);
                  startCall(
                    m.userId,
                    `${m.firstName} ${m.lastName}`,
                    MINISTRY_BY_ID[m.ministryId]?.title ?? 'Община',
                    false
                  );
                }}
                className="min-h-[46px] rounded-xl bg-[#D4AF37] text-[#07090F] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>Позвонить</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleToggleTrustedCircle(inspectedMember.userId)}
              className="w-full min-h-[42px] rounded-xl bg-[#12141C] border border-white/[0.1] text-xs font-medium text-[#E5C158] cursor-pointer"
            >
              {profile.trustedCircleIds.includes(inspectedMember.userId)
                ? 'Убрать из Круга доверия'
                : 'Добавить в Круг доверия'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
