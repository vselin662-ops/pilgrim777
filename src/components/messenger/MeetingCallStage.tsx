import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Hand,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  RefreshCw,
  Send,
  Shield,
  User,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  acquireLocalMedia,
  createVoiceActivityMonitor,
  emitRtcSignal,
  loadDynamicRtcConfig,
  replacePeerVideoTrack,
  RTC_CONFIG,
  startScreenShareStream,
  stopMediaStream,
  subscribeIncomingRtcSignals,
  subscribeLocalRtcSignals,
} from '../../services/piligrimCallEngine';
import { buildGuestCallInviteUrl } from '../../services/piligrimMessengerBridge';
import type {
  CallParticipantTile,
  MeetingChatEntry,
  RtcSignalPayload,
} from '../../types/messenger';

interface RemotePeerMeta {
  peerId: string;
  name: string;
  stream: MediaStream | null;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
  screenSharing: boolean;
  reaction?: string;
}

interface MeetingCallStageProps {
  meetingId: string;
  meetingTitle: string;
  initialVideo: boolean;
  myId: string;
  myName: string;
  myAvatarUrl?: string;
  invitePeerId?: string;
  onEndCall: (durationSec: number) => void;
  onMirrorChatToGeneral?: (text: string) => void;
}

function formatTimer(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function StreamMediaView({
  stream,
  muted,
  mirror,
  speakerMuted,
}: {
  stream: MediaStream | null;
  muted: boolean;
  mirror: boolean;
  speakerMuted?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hasLiveVideo = Boolean(
    stream && stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)
  );

  useEffect(() => {
    const v = videoRef.current;
    if (v && stream) {
      if (v.srcObject !== stream) v.srcObject = stream;
      v.play().catch(() => {});
    }
    const a = audioRef.current;
    if (a && !muted && stream) {
      if (a.srcObject !== stream) a.srcObject = stream;
      a.play().catch(() => {});
    }
  }, [stream, muted, hasLiveVideo]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = Boolean(muted || speakerMuted);
    }
  }, [muted, speakerMuted]);

  return (
    <>
      {!muted && (
        <audio
          ref={audioRef}
          autoPlay
          playsInline
          className="w-px h-px opacity-0 pointer-events-none absolute"
        />
      )}
      {hasLiveVideo && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted || speakerMuted}
          className={`w-full h-full object-cover ${mirror ? '-scale-x-100' : ''}`}
        />
      )}
    </>
  );
}

export function MeetingCallStage({
  meetingId,
  meetingTitle,
  initialVideo,
  myId,
  myName,
  myAvatarUrl,
  invitePeerId,
  onEndCall,
  onMirrorChatToGeneral,
}: MeetingCallStageProps) {
  const [seconds, setSeconds] = useState(0);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(initialVideo);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [myReaction, setMyReaction] = useState<string | undefined>(undefined);
  const [isSpeakingLocal, setIsSpeakingLocal] = useState(false);

  const [layoutMode, setLayoutMode] = useState<'gallery' | 'speaker'>('gallery');
  const [pinnedPeerId, setPinnedPeerId] = useState<string | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'chat' | 'participants'>('none');
  const [reactionBarOpen, setReactionBarOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<Record<string, RemotePeerMeta>>({});

  const [chatEntries, setChatEntries] = useState<MeetingChatEntry[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [unreadChat, setUnreadChat] = useState(0);
  const [inviteIdInput, setInviteIdInput] = useState('');
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);
  const [peerConnStatus, setPeerConnStatus] = useState<'waiting' | 'connecting' | 'connected' | 'failed'>('waiting');

  const rtcConfigRef = useRef<RTCConfiguration>(RTC_CONFIG);
  const pcMapRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const remoteCountRef = useRef(0);
  remoteCountRef.current = Object.keys(remotePeers).length;
  const secondsRef = useRef(0);
  const stateRef = useRef({ micOn, camOn, handRaised, screenSharing });
  stateRef.current = { micOn, camOn, handRaised, screenSharing };

  useEffect(() => {
    void loadDynamicRtcConfig().then((cfg) => {
      rtcConfigRef.current = cfg;
    });
  }, []);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  useEffect(() => {
    screenStreamRef.current = screenStream;
  }, [screenStream]);

  useEffect(() => {
    secondsRef.current = seconds;
  }, [seconds]);

  useEffect(() => {
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const syncTracksToPeers = useCallback(
    (stream: MediaStream | null) => {
      if (!stream) return;
      for (const [peerId, pc] of pcMapRef.current.entries()) {
        const senders = pc.getSenders();
        let addedTrack = false;
        for (const track of stream.getTracks()) {
          const existing = senders.find((s) => s.track?.kind === track.kind);
          if (existing) {
            existing.replaceTrack(track).catch(() => {});
          } else {
            pc.addTrack(track, stream);
            addedTrack = true;
          }
        }
        if (addedTrack && pc.signalingState === 'stable') {
          pc.createOffer()
            .then((offer) => pc.setLocalDescription(offer).then(() => offer))
            .then((offer) => {
              emitRtcSignal({
                type: 'offer',
                meetingId,
                fromId: myId,
                fromName: myName,
                toId: peerId,
                sdp: offer,
                micOn: stateRef.current.micOn,
                camOn: stateRef.current.camOn,
              });
            })
            .catch(() => {});
        }
      }
    },
    [meetingId, myId, myName]
  );

  const initMedia = useCallback(
    async (wantVideo: boolean, facing: 'user' | 'environment') => {
      stopMediaStream(localStreamRef.current);
      const res = await acquireLocalMedia(wantVideo, facing);
      setLocalStream(res.stream);
      localStreamRef.current = res.stream;
      setMediaWarning(res.warning ?? null);
      if (wantVideo && !res.videoOk) {
        setCamOn(false);
      } else {
        setCamOn(wantVideo && res.videoOk);
      }
      if (!res.audioOk) {
        setMicOn(false);
      }
      syncTracksToPeers(res.stream);
    },
    [syncTracksToPeers]
  );

  useEffect(() => {
    void initMedia(initialVideo, 'user');
    return () => {
      stopMediaStream(localStreamRef.current);
      stopMediaStream(screenStreamRef.current);
      for (const pc of pcMapRef.current.values()) {
        try {
          pc.close();
        } catch {
          // ignore
        }
      }
      pcMapRef.current.clear();
    };
  }, [initMedia, initialVideo]);

  useEffect(() => {
    const stopVad = createVoiceActivityMonitor(localStream, setIsSpeakingLocal);
    return stopVad;
  }, [localStream]);

  const broadcastState = useCallback(
    (overrides?: Partial<{ micOn: boolean; camOn: boolean; handRaised: boolean; screenSharing: boolean }>) => {
      const st = { ...stateRef.current, ...overrides };
      emitRtcSignal({
        type: 'state',
        meetingId,
        fromId: myId,
        fromName: myName,
        micOn: st.micOn,
        camOn: st.camOn,
        handRaised: st.handRaised,
        screenSharing: st.screenSharing,
      });
    },
    [meetingId, myId, myName]
  );

  const ensurePeerConnection = useCallback(
    (peerId: string, peerName: string): RTCPeerConnection => {
      const existing = pcMapRef.current.get(peerId);
      if (existing && existing.signalingState !== 'closed') {
        return existing;
      }

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      pcMapRef.current.set(peerId, pc);
      setPeerConnStatus((curr) => (curr === 'connected' ? curr : 'connecting'));

      const streamToSend = localStreamRef.current;
      if (streamToSend) {
        for (const track of streamToSend.getTracks()) {
          pc.addTrack(track, streamToSend);
        }
      }

      if (screenStreamRef.current) {
        const scrTrack = screenStreamRef.current.getVideoTracks()[0];
        if (scrTrack) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) {
            sender.replaceTrack(scrTrack).catch(() => {});
          } else {
            pc.addTrack(scrTrack, screenStreamRef.current);
          }
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          emitRtcSignal({
            type: 'ice',
            meetingId,
            fromId: myId,
            fromName: myName,
            toId: peerId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0] ?? new MediaStream([ev.track]);
        setRemotePeers((prev) => ({
          ...prev,
          [peerId]: {
            peerId,
            name: prev[peerId]?.name ?? peerName,
            micOn: prev[peerId]?.micOn ?? true,
            camOn: prev[peerId]?.camOn ?? true,
            handRaised: prev[peerId]?.handRaised ?? false,
            screenSharing: prev[peerId]?.screenSharing ?? false,
            reaction: prev[peerId]?.reaction,
            stream: remoteStream,
          },
        }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setPeerConnStatus('connected');
        } else if (pc.connectionState === 'connecting') {
          setPeerConnStatus((curr) => (curr === 'connected' ? curr : 'connecting'));
        } else if (pc.connectionState === 'failed') {
          pcMapRef.current.delete(peerId);
          setPeerConnStatus(pcMapRef.current.size > 0 ? 'connected' : 'failed');
        } else if (pc.connectionState === 'closed') {
          pcMapRef.current.delete(peerId);
          if (pcMapRef.current.size === 0) {
            setPeerConnStatus('waiting');
          }
        }
      };

      return pc;
    },
    [meetingId, myId, myName]
  );

  const handleIncomingSignal = useCallback(
    async (sig: RtcSignalPayload) => {
      if (sig.fromId === myId) return;
      if (sig.meetingId !== meetingId) return;
      if (sig.toId && sig.toId !== myId) return;

      const peerId = sig.fromId;
      const peerName = sig.fromName || peerId;

      if (sig.type === 'leave') {
        const pc = pcMapRef.current.get(peerId);
        if (pc) {
          pc.close();
          pcMapRef.current.delete(peerId);
        }
        setRemotePeers((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        return;
      }

      if (sig.type === 'reaction' && sig.reaction) {
        const r = sig.reaction;
        setRemotePeers((prev) => ({
          ...prev,
          [peerId]: {
            peerId,
            name: prev[peerId]?.name ?? peerName,
            stream: prev[peerId]?.stream ?? null,
            micOn: prev[peerId]?.micOn ?? true,
            camOn: prev[peerId]?.camOn ?? false,
            handRaised: prev[peerId]?.handRaised ?? false,
            screenSharing: prev[peerId]?.screenSharing ?? false,
            reaction: r,
          },
        }));
        window.setTimeout(() => {
          setRemotePeers((prev) => {
            if (!prev[peerId] || prev[peerId].reaction !== r) return prev;
            return {
              ...prev,
              [peerId]: { ...prev[peerId], reaction: undefined },
            };
          });
        }, 3600);
        return;
      }

      if (sig.type === 'meeting_chat' && sig.chatText) {
        const entry: MeetingChatEntry = {
          id: `mc-${sig.ts ?? Date.now()}-${peerId}`,
          senderId: peerId,
          senderName: peerName,
          text: sig.chatText,
          time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        };
        setChatEntries((prev) => (prev.some((e) => e.id === entry.id) ? prev : [...prev, entry]));
        if (activeDrawer !== 'chat') {
          setUnreadChat((u) => u + 1);
        }
        return;
      }

      if (sig.type === 'state') {
        setRemotePeers((prev) => ({
          ...prev,
          [peerId]: {
            peerId,
            name: peerName,
            stream: prev[peerId]?.stream ?? null,
            micOn: sig.micOn ?? prev[peerId]?.micOn ?? true,
            camOn: sig.camOn ?? prev[peerId]?.camOn ?? false,
            handRaised: sig.handRaised ?? prev[peerId]?.handRaised ?? false,
            screenSharing: sig.screenSharing ?? prev[peerId]?.screenSharing ?? false,
            reaction: prev[peerId]?.reaction,
          },
        }));
        return;
      }

      if (sig.type === 'join' || sig.type === 'accept') {
        setRemotePeers((prev) => ({
          ...prev,
          [peerId]: {
            peerId,
            name: peerName,
            stream: prev[peerId]?.stream ?? null,
            micOn: sig.micOn ?? true,
            camOn: sig.camOn ?? false,
            handRaised: prev[peerId]?.handRaised ?? false,
            screenSharing: prev[peerId]?.screenSharing ?? false,
          },
        }));

        const shouldOffer = myId.localeCompare(peerId) < 0 || sig.type === 'accept';
        if (shouldOffer) {
          const pc = ensurePeerConnection(peerId, peerName);
          if (pc.signalingState === 'stable') {
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              emitRtcSignal({
                type: 'offer',
                meetingId,
                fromId: myId,
                fromName: myName,
                toId: peerId,
                sdp: offer,
                micOn: stateRef.current.micOn,
                camOn: stateRef.current.camOn,
              });
            } catch {
              // ignore offer collision
            }
          }
        } else {
          emitRtcSignal({
            type: 'join',
            meetingId,
            fromId: myId,
            fromName: myName,
            toId: peerId,
            micOn: stateRef.current.micOn,
            camOn: stateRef.current.camOn,
          });
        }
        return;
      }

      if (sig.type === 'offer' && sig.sdp) {
        setRemotePeers((prev) => ({
          ...prev,
          [peerId]: {
            peerId,
            name: peerName,
            stream: prev[peerId]?.stream ?? null,
            micOn: sig.micOn ?? true,
            camOn: sig.camOn ?? false,
            handRaised: prev[peerId]?.handRaised ?? false,
            screenSharing: prev[peerId]?.screenSharing ?? false,
          },
        }));
        const pc = ensurePeerConnection(peerId, peerName);
        try {
          if (pc.signalingState !== 'stable') {
            const isPolite = myId.localeCompare(peerId) > 0;
            if (!isPolite) return;
            await pc.setLocalDescription({ type: 'rollback' });
          }
          await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          const queued = pendingIceRef.current.get(peerId) ?? [];
          pendingIceRef.current.delete(peerId);
          for (const c of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          emitRtcSignal({
            type: 'answer',
            meetingId,
            fromId: myId,
            fromName: myName,
            toId: peerId,
            sdp: answer,
            micOn: stateRef.current.micOn,
            camOn: stateRef.current.camOn,
          });
        } catch {
          // ignore invalid offer
        }
        return;
      }

      if (sig.type === 'answer' && sig.sdp) {
        const pc = pcMapRef.current.get(peerId);
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          const queued = pendingIceRef.current.get(peerId) ?? [];
          pendingIceRef.current.delete(peerId);
          for (const c of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
        } catch {
          // ignore
        }
        return;
      }

      if (sig.type === 'ice' && sig.candidate) {
        const pc = pcMapRef.current.get(peerId);
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => {});
        } else {
          const list = pendingIceRef.current.get(peerId) ?? [];
          list.push(sig.candidate);
          pendingIceRef.current.set(peerId, list);
        }
      }
    },
    [activeDrawer, ensurePeerConnection, meetingId, myId, myName]
  );

  useEffect(() => {
    const unsubLocal = subscribeLocalRtcSignals((sig) => {
      void handleIncomingSignal(sig);
    });
    const unsubExternal = subscribeIncomingRtcSignals((sig) => {
      void handleIncomingSignal(sig);
    });

    emitRtcSignal({
      type: 'join',
      meetingId,
      fromId: myId,
      fromName: myName,
      camOn: initialVideo,
      micOn: true,
    });

    let retryCount = 0;
    let inviteRetryTimer: number | null = null;
    if (invitePeerId && invitePeerId !== myId) {
      const sendInvite = () => {
        emitRtcSignal({
          type: 'invite',
          meetingId,
          fromId: myId,
          fromName: myName,
          toId: invitePeerId,
          isVideo: initialVideo,
        });
      };
      sendInvite();
      inviteRetryTimer = window.setInterval(() => {
        retryCount += 1;
        if (retryCount >= 6 || remoteCountRef.current > 0) {
          if (inviteRetryTimer !== null) {
            window.clearInterval(inviteRetryTimer);
            inviteRetryTimer = null;
          }
          return;
        }
        sendInvite();
      }, 4000);
    }

    return () => {
      if (inviteRetryTimer !== null) window.clearInterval(inviteRetryTimer);
      unsubLocal();
      unsubExternal();
      emitRtcSignal({
        type: 'leave',
        meetingId,
        fromId: myId,
        fromName: myName,
      });
    };
  }, [handleIncomingSignal, initialVideo, invitePeerId, meetingId, myId, myName]);

  const handleToggleMic = async () => {
    const nextMic = !micOn;
    const stream = localStreamRef.current;
    if (stream && stream.getAudioTracks().length > 0) {
      for (const track of stream.getAudioTracks()) {
        track.enabled = nextMic;
      }
      setMicOn(nextMic);
      broadcastState({ micOn: nextMic });
    } else if (nextMic) {
      await initMedia(camOn, facingMode);
    } else {
      setMicOn(false);
    }
  };

  const handleToggleCam = async () => {
    const nextCam = !camOn;
    const stream = localStreamRef.current;
    const videoTracks = stream?.getVideoTracks() ?? [];
    if (videoTracks.length > 0) {
      for (const track of videoTracks) {
        track.enabled = nextCam;
      }
      setCamOn(nextCam);
      broadcastState({ camOn: nextCam });
      return;
    }

    if (nextCam) {
      await initMedia(true, facingMode);
      broadcastState({ camOn: true });
    }
  };

  const handleFlipCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (camOn) {
      await initMedia(true, nextFacing);
    }
  };

  const handleToggleScreenShare = async () => {
    if (screenSharing) {
      stopMediaStream(screenStreamRef.current);
      setScreenStream(null);
      setScreenSharing(false);
      const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      replacePeerVideoTrack(pcMapRef.current, camTrack);
      broadcastState({ screenSharing: false });
      return;
    }

    const scr = await startScreenShareStream();
    if (!scr) {
      setMediaWarning('Демонстрация экрана недоступна на этом устройстве.');
      window.setTimeout(() => setMediaWarning(null), 3500);
      return;
    }

    const scrTrack = scr.getVideoTracks()[0];
    if (scrTrack) {
      scrTrack.onended = () => {
        setScreenStream(null);
        setScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
        replacePeerVideoTrack(pcMapRef.current, camTrack);
        broadcastState({ screenSharing: false });
      };
      replacePeerVideoTrack(pcMapRef.current, scrTrack);
    }
    setScreenStream(scr);
    setScreenSharing(true);
    broadcastState({ screenSharing: true });
  };

  const handleToggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    broadcastState({ handRaised: next });
  };

  const handleSendReaction = (emoji: string) => {
    setMyReaction(emoji);
    setReactionBarOpen(false);
    emitRtcSignal({
      type: 'reaction',
      meetingId,
      fromId: myId,
      fromName: myName,
      reaction: emoji,
    });
    window.setTimeout(() => {
      setMyReaction((curr) => (curr === emoji ? undefined : curr));
    }, 3500);
  };

  const handleCopyInvite = () => {
    const url = buildGuestCallInviteUrl(meetingId, myName);
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleInviteById = () => {
    const target = inviteIdInput.trim();
    if (!target || target === myId) return;
    emitRtcSignal({
      type: 'invite',
      meetingId,
      fromId: myId,
      fromName: myName,
      toId: target,
      isVideo: true,
    });
    setInviteIdInput('');
    setInviteFeedback(`Приглашение отправлено: ${target}`);
    window.setTimeout(() => setInviteFeedback(null), 3000);
  };

  const handleSendMeetingChat = () => {
    const clean = chatDraft.trim();
    if (!clean) return;
    const entry: MeetingChatEntry = {
      id: `mc-me-${Date.now()}`,
      senderId: myId,
      senderName: myName,
      text: clean,
      time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    };
    setChatEntries((prev) => [...prev, entry]);
    setChatDraft('');
    emitRtcSignal({
      type: 'meeting_chat',
      meetingId,
      fromId: myId,
      fromName: myName,
      chatText: clean,
      ts: Date.now(),
    });
    onMirrorChatToGeneral?.(`[Видеовстреча ${meetingId}] ${clean}`);
  };

  const handleFinish = () => {
    stopMediaStream(localStreamRef.current);
    stopMediaStream(screenStreamRef.current);
    onEndCall(secondsRef.current);
  };

  const participants: CallParticipantTile[] = useMemo(() => {
    const localTile: CallParticipantTile = {
      peerId: myId,
      name: `${myName} (Вы)`,
      isLocal: true,
      stream: screenSharing && screenStream ? screenStream : localStream,
      micOn,
      camOn: camOn || screenSharing,
      handRaised,
      screenSharing,
      isSpeaking: isSpeakingLocal,
      reaction: myReaction,
    };

    const remotes: CallParticipantTile[] = Object.values(remotePeers).map((r) => ({
      peerId: r.peerId,
      name: r.name,
      isLocal: false,
      stream: r.stream,
      micOn: r.micOn,
      camOn: r.camOn,
      handRaised: r.handRaised,
      screenSharing: r.screenSharing,
      isSpeaking: false,
      reaction: r.reaction,
    }));

    return [localTile, ...remotes];
  }, [
    camOn,
    handRaised,
    isSpeakingLocal,
    localStream,
    micOn,
    myId,
    myName,
    myReaction,
    remotePeers,
    screenSharing,
    screenStream,
  ]);

  const spotlightTile = useMemo(() => {
    if (pinnedPeerId) {
      const found = participants.find((p) => p.peerId === pinnedPeerId);
      if (found) return found;
    }
    const remoteScreen = participants.find((p) => !p.isLocal && p.screenSharing);
    if (remoteScreen) return remoteScreen;
    const firstRemote = participants.find((p) => !p.isLocal);
    return firstRemote ?? participants[0];
  }, [participants, pinnedPeerId]);

  const secondaryTiles = participants.filter((p) => p.peerId !== spotlightTile.peerId);

  const renderTile = (tile: CallParticipantTile, compact = false) => {
    const hasVideo = Boolean(
      tile.stream &&
        tile.stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
        tile.camOn
    );

    return (
      <div
        key={tile.peerId}
        onClick={() => {
          if (participants.length > 1) {
            setPinnedPeerId(tile.peerId);
            setLayoutMode('speaker');
          }
        }}
        className={`relative rounded-2xl overflow-hidden bg-[#10141E] border transition-all flex items-center justify-center cursor-pointer ${
          tile.isSpeaking
            ? 'border-[#E5C158] ring-2 ring-[#E5C158]/70'
            : 'border-white/[0.08] hover:border-white/[0.16]'
        } ${compact ? 'w-32 sm:w-44 aspect-video shrink-0' : 'w-full h-full min-h-[190px]'}`}
      >
        <StreamMediaView
          stream={tile.stream}
          muted={tile.isLocal}
          mirror={tile.isLocal && !tile.screenSharing}
          speakerMuted={speakerMuted}
        />

        {!hasVideo && (
          <div className="flex flex-col items-center justify-center gap-2 p-4">
            <div
              className={`${
                compact ? 'w-11 h-11 text-base' : 'w-20 h-20 text-2xl'
              } rounded-full p-[1.5px] bg-gradient-to-br from-[#E5C158] to-[#7A6126]`}
            >
              <div className="w-full h-full rounded-full bg-[#151A28] overflow-hidden flex items-center justify-center text-[#F5F2EB] font-semibold">
                {tile.isLocal && myAvatarUrl ? (
                  <img
                    src={myAvatarUrl}
                    alt={tile.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  tile.name.slice(0, 1).toUpperCase()
                )}
              </div>
            </div>
            {!compact && tile.isLocal && participants.length === 1 && (
              <span className="text-xs text-[#8C8881]">
                Код встречи: {meetingId}
              </span>
            )}
          </div>
        )}

        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
          {tile.handRaised && (
            <span className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1 shadow-md">
              <Hand className="w-3.5 h-3.5" />
              {!compact && <span>Рука</span>}
            </span>
          )}
          {tile.screenSharing && (
            <span className="px-2 py-0.5 rounded-lg bg-black/75 border border-[#D4AF37]/40 text-[#E5C158] text-[11px] font-medium">
              Экран
            </span>
          )}
        </div>

        {tile.reaction && (
          <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-black/75 backdrop-blur-md text-xl shadow-lg animate-bounce">
            {tile.reaction}
          </div>
        )}

        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
          <div className="max-w-full px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-sm flex items-center gap-1.5 text-xs text-[#F5F2EB]">
            {tile.micOn ? (
              <Mic className={`w-3.5 h-3.5 shrink-0 ${tile.isSpeaking ? 'text-[#E5C158]' : 'text-[#A8A095]'}`} />
            ) : (
              <MicOff className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            )}
            <span className="truncate font-medium">{tile.name}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#07090E] text-[#F5F2EB] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Видеовстреча НА ГРАНИ"
    >
      {/* Top Conference Header */}
      <header className="h-14 px-3 sm:px-5 bg-[#0C1018]/95 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Shield className="w-4 h-4 text-[#C9A84C] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm sm:text-[15px] font-semibold text-[#F5F2EB] truncate">
                {meetingTitle}
              </h2>
              <span className="font-mono text-xs text-[#CFC7B7] tabular-nums shrink-0">
                {formatTimer(seconds)}
              </span>
            </div>
            <div className="text-[11px] text-[#8C8881] truncate flex items-center gap-1.5">
              <span>НА ГРАНИ ·</span>
              <span className="font-mono text-[#C9A84C]">{meetingId}</span>
              <span>·</span>
              <span
                className={
                  peerConnStatus === 'connected'
                    ? 'text-emerald-400'
                    : peerConnStatus === 'failed'
                      ? 'text-rose-400'
                      : 'text-[#B5AEA2]'
                }
              >
                {peerConnStatus === 'connected'
                  ? 'На связи'
                  : peerConnStatus === 'connecting'
                    ? 'Соединение...'
                    : peerConnStatus === 'failed'
                      ? 'Проверьте сеть / TURN'
                      : 'Ожидание собеседника...'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="min-h-[38px] px-3 rounded-lg bg-[#141926] hover:bg-[#1B2233] border border-white/[0.08] text-xs font-medium text-[#E5C158] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copiedCode ? 'Скопировано' : 'Пригласить'}</span>
          </button>

          {camOn && (
            <button
              type="button"
              onClick={() => void handleFlipCamera()}
              aria-label="Переключить камеру"
              title="Переключить камеру"
              className="min-h-[38px] min-w-[38px] rounded-lg bg-[#141926] hover:bg-[#1B2233] border border-white/[0.08] text-[#DFD8CA] flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setSpeakerMuted((s) => !s)}
            aria-label={speakerMuted ? 'Включить звук участников' : 'Выключить звук участников'}
            className="min-h-[38px] min-w-[38px] rounded-lg bg-[#141926] hover:bg-[#1B2233] border border-white/[0.08] text-[#DFD8CA] flex items-center justify-center cursor-pointer"
          >
            {speakerMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setLayoutMode((m) => (m === 'gallery' ? 'speaker' : 'gallery'))}
            className="min-h-[38px] px-2.5 rounded-lg bg-[#141926] hover:bg-[#1B2233] border border-white/[0.08] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {layoutMode === 'gallery' ? (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-[#C9A84C]" />
                <span className="hidden sm:inline">Докладчик</span>
              </>
            ) : (
              <>
                <LayoutGrid className="w-3.5 h-3.5 text-[#C9A84C]" />
                <span className="hidden sm:inline">Сетка</span>
              </>
            )}
          </button>
        </div>
      </header>

      {mediaWarning && (
        <div className="px-4 py-2 bg-[#161923] border-b border-[#D4AF37]/25 flex items-center justify-between gap-2 text-xs text-[#E5C158] shrink-0">
          <span>{mediaWarning}</span>
          <button
            type="button"
            onClick={() => void initMedia(true, facingMode)}
            className="px-2.5 py-1 rounded-md bg-[#D4AF37] text-[#080A0F] font-semibold cursor-pointer shrink-0"
          >
            Повторить
          </button>
        </div>
      )}

      {/* Main Conference Stage + Side Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <div className="flex-1 min-w-0 p-3 sm:p-4 flex flex-col gap-3 overflow-y-auto">
          {layoutMode === 'gallery' ? (
            <div
              className={`flex-1 grid gap-3 ${
                participants.length <= 1
                  ? 'grid-cols-1 max-w-4xl w-full mx-auto'
                  : participants.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : participants.length <= 4
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {participants.map((p) => renderTile(p, false))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-3 min-h-0">
              <div className="flex-1 min-h-0">{renderTile(spotlightTile, false)}</div>
              {secondaryTiles.length > 0 && (
                <div className="flex items-center gap-2.5 overflow-x-auto pb-1 shrink-0">
                  {secondaryTiles.map((t) => renderTile(t, true))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Side Drawer for Chat or Participants */}
        {activeDrawer !== 'none' && (
          <aside className="fixed inset-x-0 bottom-20 top-14 sm:static sm:w-80 lg:w-96 bg-[#0C1018] border-l border-white/[0.08] flex flex-col z-20 shrink-0">
            <div className="h-12 px-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
              <h3 className="text-sm font-semibold text-[#F5F2EB]">
                {activeDrawer === 'chat'
                  ? 'Чат встречи'
                  : `Участники (${participants.length})`}
              </h3>
              <button
                type="button"
                onClick={() => setActiveDrawer('none')}
                aria-label="Закрыть панель"
                className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-white/[0.05] text-[#8C8881] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeDrawer === 'participants' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-[#8C8881] block">
                    Пригласить по ID
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={inviteIdInput}
                      onChange={(e) => setInviteIdInput(e.target.value)}
                      placeholder="PLN-..."
                      className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[#131723] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleInviteById}
                      className="min-h-[40px] px-3 rounded-xl bg-[#D4AF37] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Позвать</span>
                    </button>
                  </div>
                  {inviteFeedback && (
                    <p className="text-xs text-[#E5C158]">{inviteFeedback}</p>
                  )}
                </div>

                <div className="divide-y divide-white/[0.05] border-t border-white/[0.07] pt-2">
                  {participants.map((p) => (
                    <div key={p.peerId} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-[#151A28] flex items-center justify-center text-xs font-semibold text-[#E5C158] shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#F5F2EB] truncate">
                            {p.name}
                          </div>
                          <div className="text-[11px] font-mono text-[#8C8881] truncate">
                            {p.peerId}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[#8C8881]">
                        {p.handRaised && <Hand className="w-4 h-4 text-[#E5C158]" />}
                        {p.micOn ? (
                          <Mic className="w-4 h-4 text-[#C9A84C]" />
                        ) : (
                          <MicOff className="w-4 h-4 text-rose-400" />
                        )}
                        {p.camOn ? (
                          <Camera className="w-4 h-4 text-[#C9A84C]" />
                        ) : (
                          <CameraOff className="w-4 h-4" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                  {chatEntries.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#7E7A72]">
                      Чат встречи пуст
                    </div>
                  ) : (
                    chatEntries.map((entry) => (
                      <div key={entry.id} className="space-y-0.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#C9A84C]">{entry.senderName}</span>
                          <span className="text-[11px] text-[#7E7A72] tabular-nums">{entry.time}</span>
                        </div>
                        <p className="text-sm text-[#F5F2EB] bg-[#141926] rounded-xl px-3 py-2 leading-snug">
                          {entry.text}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 border-t border-white/[0.07] flex items-center gap-2 shrink-0">
                  <input
                    type="text"
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSendMeetingChat();
                    }}
                    placeholder="Сообщение..."
                    className="flex-1 min-w-0 min-h-[40px] px-3.5 rounded-full bg-[#151A28] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSendMeetingChat}
                    aria-label="Отправить"
                    className="min-h-[40px] min-w-[40px] rounded-full bg-[#D4AF37] text-[#080A0F] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Reactions Bar */}
      {reactionBarOpen && (
        <div className="px-4 py-2 bg-[#0C1018] border-t border-white/[0.07] flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              handleToggleHand();
              setReactionBarOpen(false);
            }}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              handRaised
                ? 'bg-[#D4AF37] text-[#080A0F]'
                : 'bg-[#151A28] text-[#F5F2EB] hover:bg-[#1D2436]'
            }`}
          >
            <Hand className="w-4 h-4" />
            <span>{handRaised ? 'Опустить руку' : 'Поднять руку'}</span>
          </button>
          {['👍', '👏', '❤️', '🙏'].map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => handleSendReaction(em)}
              className="min-h-[40px] min-w-[44px] rounded-xl bg-[#151A28] hover:bg-[#1D2436] text-lg cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Bottom Control Dock */}
      <footer className="bg-[#0B0E16] border-t border-white/[0.08] px-1.5 sm:px-6 py-2 shrink-0">
        <div className="max-w-4xl mx-auto flex items-center justify-between sm:justify-center gap-1 sm:gap-2.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => void handleToggleMic()}
            className={`min-h-[48px] min-w-[46px] px-2 sm:px-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-[10px] sm:text-xs font-medium cursor-pointer transition-colors shrink-0 ${
              micOn
                ? 'bg-[#151A28] text-[#F5F2EB] hover:bg-[#1C2234]'
                : 'bg-rose-950/70 text-rose-300 border border-rose-500/35'
            }`}
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span className="sm:hidden">Микр.</span>
            <span className="hidden sm:inline">Микрофон</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleCam()}
            className={`min-h-[48px] min-w-[46px] px-2 sm:px-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-[10px] sm:text-xs font-medium cursor-pointer transition-colors shrink-0 ${
              camOn
                ? 'bg-[#151A28] text-[#F5F2EB] hover:bg-[#1C2234]'
                : 'bg-rose-950/70 text-rose-300 border border-rose-500/35'
            }`}
          >
            {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
            <span>Камера</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleScreenShare()}
            className={`min-h-[48px] min-w-[46px] px-2 sm:px-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-[10px] sm:text-xs font-medium cursor-pointer transition-colors shrink-0 ${
              screenSharing
                ? 'bg-[#D4AF37] text-[#080A0F] font-semibold'
                : 'bg-[#151A28] text-[#F5F2EB] hover:bg-[#1C2234]'
            }`}
          >
            <MonitorUp className="w-4 h-4" />
            <span>Экран</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveDrawer((d) => (d === 'participants' ? 'none' : 'participants'))
            }
            className={`min-h-[48px] min-w-[46px] px-2 sm:px-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-[10px] sm:text-xs font-medium cursor-pointer transition-colors shrink-0 ${
              activeDrawer === 'participants'
                ? 'bg-[#D4AF37]/20 text-[#E5C158] border border-[#D4AF37]/40'
                : 'bg-[#151A28] text-[#F5F2EB] hover:bg-[#1C2234]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span className="sm:hidden">{participants.length}</span>
            <span className="hidden sm:inline">Участники ({participants.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setUnreadChat(0);
              setActiveDrawer((d) => (d === 'chat' ? 'none' : 'chat'));
            }}
            className={`relative min-h-[48px] min-w-[46px] px-2 sm:px-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-[10px] sm:text-xs font-medium cursor-pointer transition-colors shrink-0 ${
              activeDrawer === 'chat'
                ? 'bg-[#D4AF37]/20 text-[#E5C158] border border-[#D4AF37]/40'
                : 'bg-[#151A28] text-[#F5F2EB] hover:bg-[#1C2234]'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Чат</span>
            {unreadChat > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-[#080A0F] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadChat}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setReactionBarOpen((o) => !o)}
            className={`min-h-[48px] min-w-[46px] px-2 sm:px-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-[10px] sm:text-xs font-medium cursor-pointer transition-colors shrink-0 ${
              handRaised || reactionBarOpen
                ? 'bg-[#D4AF37]/20 text-[#E5C158] border border-[#D4AF37]/40'
                : 'bg-[#151A28] text-[#F5F2EB] hover:bg-[#1C2234]'
            }`}
          >
            <Hand className="w-4 h-4" />
            <span className="sm:hidden">Рука</span>
            <span className="hidden sm:inline">Реакции</span>
          </button>

          <button
            type="button"
            onClick={handleFinish}
            aria-label="Завершить звонок"
            className="min-h-[48px] px-3 sm:px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <PhoneOff className="w-4 h-4" />
            <span className="hidden sm:inline">Выйти</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
