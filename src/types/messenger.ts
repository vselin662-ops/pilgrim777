export type MinistryId =
  | 'pastoral'
  | 'deacon'
  | 'administrative'
  | 'altar'
  | 'prayer'
  | 'worship'
  | 'media_tech'
  | 'youth'
  | 'teen'
  | 'children'
  | 'home_groups'
  | 'evangelism_missions'
  | 'social_mercy'
  | 'family'
  | 'hospitality'
  | 'patrons_trustees'
  | 'parishioner';

export interface MinistryItem {
  id: MinistryId;
  order: number;
  title: string;
  shortTitle: string;
  description: string;
  isClosedCouncil?: boolean;
}

export interface ChurchInfo {
  id: string;
  name: string;
  city: string;
  union: string;
}

export type TrustStatus = 'ACTIVE' | 'PENDING_TRUST' | 'BLOCKED';

export interface BelieverProfile {
  userId: string;
  handle?: string;
  phoneHash?: string;
  firstName: string;
  lastName: string;
  avatarDataUrl?: string;
  churchId: string;
  customChurchName?: string;
  ministryId: MinistryId;
  trustStatus: TrustStatus;
  invitedById?: string;
  quietModeEnabled: boolean;
  trustedCircleIds: string[];
  rewardBalanceRub: number;
}

export interface MessengerMember {
  userId: string;
  handle?: string;
  phoneHash?: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  ministryId: MinistryId;
  churchName: string;
  city: string;
  online: boolean;
  trustStatus: TrustStatus;
  invitedByMe?: boolean;
  isChatGuestInRooms?: string[];
  isBlocked?: boolean;
  templeCampaign?: TempleCampaign;
}

export interface DiscoveredContact {
  localName: string;
  phoneMask: string;
  phoneHash: string;
  matchedMember?: MessengerMember;
}

export interface QuorumVoteRequest {
  id: string;
  roomId: string;
  roomTitle: string;
  applicantId: string;
  applicantName: string;
  applicantAvatar?: string;
  applicantMinistryId: MinistryId;
  applicantMinistryTitle: string;
  approvals: number;
  rejections: number;
  requiredVotes: number;
  myVote?: 'approve' | 'reject';
  resolvedStatus: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export type RoomCategory = 'dm' | 'my_ministry' | 'interest_group' | 'closed_council';

export interface ChatRoom {
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  interestTopic?: string;
  category: RoomCategory;
  ministryId?: MinistryId;
  peerUserId?: string;
  isClosedCouncil?: boolean;
  memberIds: string[];
  guestIds: string[];
  unreadCount: number;
  lastActivity: string;
}

export type StickerId =
  | 'white_dove'
  | 'scripture_scroll'
  | 'lamp_light'
  | 'peace_home'
  | 'praying_hands'
  | 'blessing_crown'
  | 'bread_cup'
  | 'parable_pilgrim_dawn'
  | 'parable_vine_branches';

export interface StickerItem {
  id: StickerId;
  title: string;
  caption: string;
  isParableCard?: boolean;
}

export type MessageKind =
  | 'text'
  | 'sticker'
  | 'media'
  | 'voice'
  | 'hex_video'
  | 'quorum'
  | 'system'
  | 'scripture_sync'
  | 'temple_pledge';

export interface MediaAttachmentMeta {
  fileId: string;
  fileName: string;
  mediaType: 'photo' | 'video' | 'audio' | 'file';
  sizeLabel: string;
  durationSec?: number;
  thumbnailDataUrl?: string;
  objectUrl?: string;
  mediaFileId?: string;
  mediaMimeType?: string;
  e2eeKeyHint: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderMinistryId?: MinistryId;
  isChatGuest?: boolean;
  kind: MessageKind;
  text: string;
  timestamp: string;
  stickerId?: StickerId;
  media?: MediaAttachmentMeta;
  voiceDurationSec?: number;
  voiceAudioDataUrl?: string;
  voiceMediaFileId?: string;
  voiceMimeType?: string;
  quorumRequestId?: string;
  scriptureRef?: ScriptureSyncPayload;
  deliveredAck?: boolean;
  e2eeVerified?: boolean;
}

export interface ScriptureAnalogyRef {
  bookId: string;
  bookTitle: string;
  chapter: number;
  verse: number;
  verseText: string;
  themeLabel: string;
}

export interface ScriptureSyncPayload {
  bookId: string;
  bookTitle: string;
  chapter: number;
  verse: number;
  verseText: string;
  syncedBy: string;
  analogy?: ScriptureAnalogyRef;
}

export interface ScriptureBookChapters {
  id: string;
  title: string;
  chapters: Record<number, Array<{ verse: number; text: string }>>;
}

export interface CuratorConference {
  id: string;
  title: string;
  dateLabel: string;
  city: string;
  venue: string;
  theme: string;
  goingCount: number;
  userGoing: boolean;
}

export type ReleaseModerationStatus = 'pending_moderation' | 'approved' | 'rejected';

export interface WorshipRelease {
  id: string;
  title: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  churchName: string;
  keyLabel?: string;
  description?: string;
  fileName: string;
  audioDataUrl: string;
  durationLabel: string;
  durationSec: number;
  status: ReleaseModerationStatus;
  rewardRub: number;
  donationsRubTotal: number;
  createdAt: string;
  approvedAt?: string;
}

export interface StreamGift {
  id: 'lamp' | 'myrrh' | 'cornerstone' | 'bread';
  title: string;
  amountRub: number;
}

export interface CuratorStream {
  id: string;
  title: string;
  preacher: string;
  church: string;
  isLive: boolean;
  scheduleLabel: string;
  viewersCount: number;
  topic: string;
}

export interface TempleCampaign {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  city: string;
  churchName: string;
  goalRub: number;
  collectedRub: number;
  donorsCount: number;
  purpose: string;
}

export type StoryTheme = 'gold' | 'obsidian' | 'emerald' | 'crimson';

export interface StoryItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  mediaKind: 'photo' | 'video' | 'text';
  mediaUrl?: string;
  mediaFileId?: string;
  mediaMimeType?: string;
  caption?: string;
  theme?: StoryTheme;
  createdAt: number;
  expiresAt: number;
}

export interface BridgeIncomingEnvelope {
  msgId?: string;
  chatScope?: 'general' | 'dm';
  kind?: string;
  roomId?: string;
  text?: string;
  stickerId?: StickerId;
  scriptureRef?: ScriptureSyncPayload;
  senderName?: string;
  targetRoomId?: string;
  voiceDurationSec?: number;
  voiceAudioDataUrl?: string;
  voiceMediaFileId?: string;
  voiceMimeType?: string;
  media?: MediaAttachmentMeta;
  story?: StoryItem;
  signal?: RtcSignalPayload;
  streamSignal?: StreamSignalPayload;
}

export type RtcSignalType =
  | 'invite'
  | 'accept'
  | 'reject'
  | 'join'
  | 'offer'
  | 'answer'
  | 'ice'
  | 'state'
  | 'reaction'
  | 'meeting_chat'
  | 'leave';

export interface RtcSignalPayload {
  type: RtcSignalType;
  meetingId: string;
  fromId: string;
  fromName: string;
  toId?: string;
  isVideo?: boolean;
  camOn?: boolean;
  micOn?: boolean;
  handRaised?: boolean;
  screenSharing?: boolean;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  reaction?: string;
  chatText?: string;
  ts?: number;
}

export interface CallParticipantTile {
  peerId: string;
  name: string;
  isLocal: boolean;
  stream: MediaStream | null;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
  screenSharing: boolean;
  isSpeaking: boolean;
  reaction?: string;
}

export interface MeetingChatEntry {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  time: string;
}

export type StreamSourceMode = 'webrtc' | 'hls' | 'whep';

export type StreamQualityPreset = 'auto' | '720p' | '480p' | 'audio';

export interface LiveStreamSession {
  id: string;
  hostId: string;
  hostName: string;
  hostAvatarUrl?: string;
  churchName: string;
  title: string;
  topic: string;
  mode: StreamSourceMode;
  streamUrl?: string;
  startedAt: number;
  updatedAt: number;
  viewersCount: number;
  status: 'live' | 'ended';
}

export interface StreamChatMessage {
  id: string;
  streamId: string;
  senderId: string;
  senderName: string;
  kind: 'text' | 'gift' | 'system';
  text: string;
  giftTitle?: string;
  giftAmountRub?: number;
  time: string;
}

export interface StreamQualityOption {
  index: number;
  label: string;
  bitrateKbps?: number;
}

export type StreamSignalType =
  | 'stream_announce'
  | 'stream_end'
  | 'stream_viewer_join'
  | 'stream_viewer_leave'
  | 'stream_offer'
  | 'stream_answer'
  | 'stream_ice'
  | 'stream_chat'
  | 'stream_reaction'
  | 'stream_gift';

export interface StreamSignalPayload {
  type: StreamSignalType;
  streamId: string;
  fromId: string;
  fromName: string;
  toId?: string;
  streamMeta?: LiveStreamSession;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  chatMsg?: StreamChatMessage;
  reaction?: string;
  ts?: number;
}


