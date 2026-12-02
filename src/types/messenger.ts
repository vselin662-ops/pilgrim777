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
  walletBalanceSlnc: number;
}

export interface MessengerMember {
  userId: string;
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
  | 'quorum'
  | 'system'
  | 'scripture_sync'
  | 'temple_pledge';

export interface MediaAttachmentMeta {
  fileId: string;
  fileName: string;
  mediaType: 'photo' | 'video';
  sizeLabel: string;
  durationSec?: number;
  thumbnailDataUrl?: string;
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
  quorumRequestId?: string;
  scriptureRef?: ScriptureSyncPayload;
  deliveredAck?: boolean;
  e2eeVerified?: boolean;
}

export interface ScriptureSyncPayload {
  bookId: string;
  bookTitle: string;
  chapter: number;
  verse: number;
  verseText: string;
  syncedBy: string;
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

export interface CuratorWorshipTrack {
  id: string;
  title: string;
  churchArtist: string;
  durationLabel: string;
  durationSec: number;
  bpm: number;
  rootFreq: number;
  keyLabel: string;
}

export interface StreamGift {
  id: 'lamp' | 'myrrh' | 'cornerstone' | 'bread';
  title: string;
  costSlnc: number;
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
  title: string;
  city: string;
  churchName: string;
  goalRub: number;
  collectedRub: number;
  donorsCount: number;
  purpose: string;
}

export interface BridgeIncomingEnvelope {
  kind?: string;
  roomId?: string;
  text?: string;
  stickerId?: StickerId;
  scriptureRef?: ScriptureSyncPayload;
  senderName?: string;
  targetRoomId?: string;
}
