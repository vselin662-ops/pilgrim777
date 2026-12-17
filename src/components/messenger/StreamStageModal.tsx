import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  Copy,
  Download,
  Maximize,
  Mic,
  MicOff,
  MonitorUp,
  PictureInPicture2,
  Radio,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  acquireLocalMedia,
  loadDynamicRtcConfig,
  RTC_CONFIG,
  startScreenShareStream,
  stopMediaStream,
} from '../../services/piligrimCallEngine';
import {
  applyPeerVideoBitrate,
  applySdpVideoBandwidth,
  attachStreamUrlToVideo,
  connectWhepViewer,
  emitStreamSignal,
  type HlsPlaybackHandle,
  pollStreamChatRelay,
  postStreamChatRelay,
  publishStreamSession,
  readPeerStreamBitrate,
  sendStreamViewerAction,
  STREAM_BITRATE_PRESETS,
  subscribeStreamSignals,
} from '../../services/piligrimStreamEngine';
import type {
  LiveStreamSession,
  StreamChatMessage,
  StreamQualityOption,
  StreamQualityPreset,
  StreamSignalPayload,
} from '../../types/messenger';

interface StreamStageModalProps {
  stream: LiveStreamSession;
  myId: string;
  myName: string;
  initialQualityPreset?: StreamQualityPreset;
  onUpdateStreamMeta: (updated: LiveStreamSession) => void;
  onClose: () => void;
}

interface FloatingReaction {
  id: string;
  emoji: string;
}

function formatClock(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function StreamStageModal({
  stream,
  myId,
  myName,
  initialQualityPreset = 'auto',
  onUpdateStreamMeta,
  onClose,
}: StreamStageModalProps) {
  const isHost = stream.hostId === myId;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [elapsedSec, setElapsedSec] = useState(
    Math.max(0, Math.floor((Date.now() - stream.startedAt) / 1000))
  );
  const [viewerCount, setViewerCount] = useState(Math.max(1, stream.viewersCount));
  const [streamStatus, setStreamStatus] = useState<'connecting' | 'live' | 'ended' | 'error'>(
    isHost ? 'live' : stream.mode === 'webrtc' ? 'connecting' : 'live'
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Broadcaster media controls
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(initialQualityPreset !== 'audio');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [screenSharing, setScreenSharing] = useState(false);
  const [qualityPreset, setQualityPreset] = useState<StreamQualityPreset>(initialQualityPreset);
  const [bitrateKbps, setBitrateKbps] = useState<number>(0);

  // DVR Recorder state
  const [isRecordingDvr, setIsRecordingDvr] = useState(false);
  const [dvrDownloadUrl, setDvrDownloadUrl] = useState<string | null>(null);
  const dvrRecorderRef = useRef<MediaRecorder | null>(null);
  const dvrChunksRef = useRef<Blob[]>([]);

  // Viewer playback controls
  const [mutedPlayback, setMutedPlayback] = useState(false);
  const [hlsLevels, setHlsLevels] = useState<StreamQualityOption[]>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState(-1);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Chat & reactions
  const [chatItems, setChatItems] = useState<StreamChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);

  const rtcConfigRef = useRef<RTCConfiguration>(RTC_CONFIG);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const viewerPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const hlsHandleRef = useRef<HlsPlaybackHandle | null>(null);
  const prevStatsRef = useRef<{ bytes: number; ts: number }>({ bytes: 0, ts: 0 });
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const lastChatTsRef = useRef<number>(0);

  // Keep latest callback ref clean
  const streamRef = useRef(stream);
  streamRef.current = stream;

  useEffect(() => {
    void loadDynamicRtcConfig().then((cfg) => {
      rtcConfigRef.current = cfg;
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatItems]);

  const spawnReaction = useCallback((emoji: string) => {
    const id = `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setFloatingReactions((prev) => [...prev.slice(-10), { id, emoji }]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
    }, 2400);
  }, []);

  const attachMediaToVideo = useCallback((media: MediaStream | null, muteEl: boolean) => {
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = media;
    v.muted = muteEl;
    if (media) {
      v.play().catch(() => {});
    }
  }, []);

  // Broadcaster: acquire camera/mic (only when mode === 'webrtc')
  const startHostMedia = useCallback(
    async (wantVideo: boolean, facing: 'user' | 'environment') => {
      stopMediaStream(localStreamRef.current);
      const res = await acquireLocalMedia(wantVideo, facing);
      localStreamRef.current = res.stream;
      setMicOn(res.audioOk);
      setCamOn(wantVideo && res.videoOk);
      if (res.warning) setStatusMessage(res.warning);
      attachMediaToVideo(res.stream, true);

      if (res.stream) {
        for (const pc of viewerPeersRef.current.values()) {
          const senders = pc.getSenders();
          for (const track of res.stream.getTracks()) {
            const existing = senders.find((s) => s.track?.kind === track.kind);
            if (existing) {
              existing.replaceTrack(track).catch(() => {});
            } else {
              pc.addTrack(track, res.stream);
            }
          }
        }
        await applyPeerVideoBitrate(
          viewerPeersRef.current,
          STREAM_BITRATE_PRESETS[qualityPreset].maxKbps
        );
      }
    },
    [attachMediaToVideo, qualityPreset]
  );

  // Broadcaster: initialize local studio & announce stream
  useEffect(() => {
    if (!isHost) return;

    if (stream.mode === 'webrtc') {
      void startHostMedia(initialQualityPreset !== 'audio', 'user');
    }

    const heartbeat = () => {
      const updated: LiveStreamSession = {
        ...streamRef.current,
        updatedAt: Date.now(),
        viewersCount: Math.max(1, viewerPeersRef.current.size + 1),
        status: 'live',
      };
      onUpdateStreamMeta(updated);
      void publishStreamSession(updated);
    };

    heartbeat();
    const hbTimer = window.setInterval(heartbeat, 10_000);

    // Real WebRTC stats monitor for outgoing stream bitrate
    const statsTimer = window.setInterval(async () => {
      const firstPc = viewerPeersRef.current.values().next().value as
        | RTCPeerConnection
        | undefined;
      if (!firstPc) {
        setBitrateKbps(0);
        return;
      }
      const metrics = await readPeerStreamBitrate(
        firstPc,
        prevStatsRef.current.bytes,
        prevStatsRef.current.ts
      );
      prevStatsRef.current = { bytes: metrics.bytesSent, ts: metrics.timestamp };
      if (metrics.kbps > 0) setBitrateKbps(metrics.kbps);
    }, 2500);

    return () => {
      window.clearInterval(hbTimer);
      window.clearInterval(statsTimer);
      if (dvrRecorderRef.current && dvrRecorderRef.current.state !== 'inactive') {
        try {
          dvrRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMediaStream(localStreamRef.current);
      stopMediaStream(screenStreamRef.current);
      for (const pc of viewerPeersRef.current.values()) {
        try {
          pc.close();
        } catch {
          // ignore
        }
      }
      viewerPeersRef.current.clear();
    };
  }, [initialQualityPreset, isHost, onUpdateStreamMeta, startHostMedia, stream.mode]);

  // Viewer: setup HLS / WHEP / WebRTC playback
  useEffect(() => {
    if (isHost) return;

    let cleanupPlayback: (() => void) | null = null;
    void sendStreamViewerAction(stream.id, myId, 'join').then((cnt) => {
      if (typeof cnt === 'number') setViewerCount(Math.max(1, cnt));
    });

    const viewerHb = window.setInterval(() => {
      void sendStreamViewerAction(stream.id, myId, 'heartbeat').then((cnt) => {
        if (typeof cnt === 'number') setViewerCount(Math.max(1, cnt));
      });
    }, 12_000);

    if (stream.mode === 'hls' && stream.streamUrl && videoRef.current) {
      const handle = attachStreamUrlToVideo(videoRef.current, stream.streamUrl, {
        onLevels: (levels) => setHlsLevels(levels),
        onReady: () => setStreamStatus('live'),
        onError: (msg) => {
          setStreamStatus('error');
          setStatusMessage(msg);
        },
      });
      hlsHandleRef.current = handle;
      cleanupPlayback = () => handle.destroy();
    } else if (stream.mode === 'whep' && stream.streamUrl) {
      void connectWhepViewer(
        stream.streamUrl,
        (remoteStream) => {
          setStreamStatus('live');
          attachMediaToVideo(remoteStream, mutedPlayback);
        },
        (msg) => {
          setStreamStatus('error');
          setStatusMessage(msg);
        }
      ).then((stopWhep) => {
        cleanupPlayback = stopWhep;
      });
    } else if (stream.mode === 'webrtc') {
      // Request stream offer from broadcaster via WebRTC 1-to-many signal
      emitStreamSignal({
        type: 'stream_viewer_join',
        streamId: stream.id,
        fromId: myId,
        fromName: myName,
        toId: stream.hostId,
      });
    }

    return () => {
      window.clearInterval(viewerHb);
      void sendStreamViewerAction(stream.id, myId, 'leave');
      cleanupPlayback?.();
      hlsHandleRef.current = null;
      if (viewerPcRef.current) {
        try {
          viewerPcRef.current.close();
        } catch {
          // ignore
        }
        viewerPcRef.current = null;
      }
      if (stream.mode === 'webrtc') {
        emitStreamSignal({
          type: 'stream_viewer_leave',
          streamId: stream.id,
          fromId: myId,
          fromName: myName,
          toId: stream.hostId,
        });
      }
    };
  }, [attachMediaToVideo, isHost, myId, myName, mutedPlayback, stream.hostId, stream.id, stream.mode, stream.streamUrl]);

  // Unified WebRTC + Chat + Reactions Stream Signal Handler
  const handleStreamSignal = useCallback(
    async (sig: StreamSignalPayload) => {
      if (sig.streamId !== stream.id) return;

      if (sig.type === 'stream_reaction' && sig.reaction) {
        spawnReaction(sig.reaction);
        return;
      }

      if (sig.type === 'stream_chat' && sig.chatMsg) {
        const entry = sig.chatMsg;
        setChatItems((prev) => (prev.some((c) => c.id === entry.id) ? prev : [...prev, entry]));
        return;
      }

      if (sig.type === 'stream_end' && !isHost) {
        setStreamStatus('ended');
        setStatusMessage('Ведущий завершил прямую трансляцию.');
        return;
      }

      // Broadcaster handles viewer WebRTC join / answer / ICE / leave
      if (isHost && stream.mode === 'webrtc') {
        if (sig.fromId === myId) return;

        if (sig.type === 'stream_viewer_leave') {
          const pc = viewerPeersRef.current.get(sig.fromId);
          if (pc) {
            pc.close();
            viewerPeersRef.current.delete(sig.fromId);
            setViewerCount(Math.max(1, viewerPeersRef.current.size + 1));
          }
          return;
        }

        if (sig.type === 'stream_viewer_join') {
          const existing = viewerPeersRef.current.get(sig.fromId);
          if (existing) {
            existing.close();
            viewerPeersRef.current.delete(sig.fromId);
          }

          const pc = new RTCPeerConnection(rtcConfigRef.current);
          viewerPeersRef.current.set(sig.fromId, pc);
          setViewerCount(Math.max(1, viewerPeersRef.current.size + 1));

          const activeVideoStream =
            screenSharing && screenStreamRef.current
              ? screenStreamRef.current
              : localStreamRef.current;

          if (localStreamRef.current) {
            for (const track of localStreamRef.current.getAudioTracks()) {
              pc.addTrack(track, localStreamRef.current);
            }
          }
          if (activeVideoStream) {
            for (const track of activeVideoStream.getVideoTracks()) {
              pc.addTrack(track, activeVideoStream);
            }
          }

          pc.onicecandidate = (ev) => {
            if (ev.candidate) {
              emitStreamSignal({
                type: 'stream_ice',
                streamId: stream.id,
                fromId: myId,
                fromName: myName,
                toId: sig.fromId,
                candidate: ev.candidate.toJSON(),
              });
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
              viewerPeersRef.current.delete(sig.fromId);
              setViewerCount(Math.max(1, viewerPeersRef.current.size + 1));
            }
          };

          try {
            const rawOffer = await pc.createOffer();
            const shapedSdp = applySdpVideoBandwidth(
              rawOffer.sdp ?? '',
              STREAM_BITRATE_PRESETS[qualityPreset].maxKbps
            );
            const offerDesc: RTCSessionDescriptionInit = {
              type: 'offer',
              sdp: shapedSdp,
            };
            await pc.setLocalDescription(offerDesc);
            emitStreamSignal({
              type: 'stream_offer',
              streamId: stream.id,
              fromId: myId,
              fromName: myName,
              toId: sig.fromId,
              sdp: offerDesc,
            });
          } catch {
            // ignore offer error
          }
          return;
        }

        if (sig.type === 'stream_answer' && sig.sdp) {
          const pc = viewerPeersRef.current.get(sig.fromId);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
            const queued = pendingIceRef.current.get(sig.fromId) ?? [];
            pendingIceRef.current.delete(sig.fromId);
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
          } catch {
            // ignore
          }
          return;
        }

        if (sig.type === 'stream_ice' && sig.candidate && (!sig.toId || sig.toId === myId)) {
          const pc = viewerPeersRef.current.get(sig.fromId);
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(sig.fromId) ?? [];
            list.push(sig.candidate);
            pendingIceRef.current.set(sig.fromId, list);
          }
        }
        return;
      }

      // Viewer handles WebRTC offer & ICE from broadcaster
      if (!isHost && stream.mode === 'webrtc') {
        if (sig.toId && sig.toId !== myId) return;

        if (sig.type === 'stream_offer' && sig.sdp) {
          if (viewerPcRef.current) {
            viewerPcRef.current.close();
          }
          const pc = new RTCPeerConnection(rtcConfigRef.current);
          viewerPcRef.current = pc;

          pc.ontrack = (ev) => {
            const remote = ev.streams[0] ?? new MediaStream([ev.track]);
            setStreamStatus('live');
            setStatusMessage(null);
            attachMediaToVideo(remote, mutedPlayback);
          };

          pc.onicecandidate = (ev) => {
            if (ev.candidate) {
              emitStreamSignal({
                type: 'stream_ice',
                streamId: stream.id,
                fromId: myId,
                fromName: myName,
                toId: stream.hostId,
                candidate: ev.candidate.toJSON(),
              });
            }
          };

          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
            const queued = pendingIceRef.current.get(stream.hostId) ?? [];
            pendingIceRef.current.delete(stream.hostId);
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            emitStreamSignal({
              type: 'stream_answer',
              streamId: stream.id,
              fromId: myId,
              fromName: myName,
              toId: stream.hostId,
              sdp: answer,
            });
          } catch {
            setStreamStatus('error');
            setStatusMessage('Ошибка согласования видеопотока с ведущим.');
          }
          return;
        }

        if (sig.type === 'stream_ice' && sig.candidate) {
          const pc = viewerPcRef.current;
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(stream.hostId) ?? [];
            list.push(sig.candidate);
            pendingIceRef.current.set(stream.hostId, list);
          }
        }
      }
    },
    [
      attachMediaToVideo,
      isHost,
      mutedPlayback,
      myId,
      myName,
      qualityPreset,
      screenSharing,
      spawnReaction,
      stream.hostId,
      stream.id,
      stream.mode,
    ]
  );

  useEffect(() => {
    const unsub = subscribeStreamSignals((sig) => {
      void handleStreamSignal(sig);
    });
    return unsub;
  }, [handleStreamSignal]);

  // Poll stream chat from relay server
  useEffect(() => {
    const tick = async () => {
      const items = await pollStreamChatRelay(stream.id, lastChatTsRef.current);
      if (items.length === 0) return;
      lastChatTsRef.current = Date.now();
      setChatItems((prev) => {
        const next = [...prev];
        for (const it of items) {
          if (!next.some((x) => x.id === it.id)) next.push(it);
        }
        return next;
      });
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 2600);
    return () => window.clearInterval(timer);
  }, [stream.id]);

  // Host actions
  const handleToggleMic = () => {
    const next = !micOn;
    const s = localStreamRef.current;
    if (s) {
      for (const t of s.getAudioTracks()) t.enabled = next;
    }
    setMicOn(next);
  };

  const handleToggleCam = async () => {
    const next = !camOn;
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    if (tracks.length > 0) {
      for (const t of tracks) t.enabled = next;
      setCamOn(next);
      return;
    }
    if (next) {
      await startHostMedia(true, facingMode);
    }
  };

  const handleFlipCamera = async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (camOn) {
      await startHostMedia(true, next);
    }
  };

  const handleToggleScreenShare = async () => {
    if (screenSharing) {
      stopMediaStream(screenStreamRef.current);
      screenStreamRef.current = null;
      setScreenSharing(false);
      attachMediaToVideo(localStreamRef.current, true);
      const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      for (const pc of viewerPeersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && camTrack) sender.replaceTrack(camTrack).catch(() => {});
      }
      return;
    }

    const scr = await startScreenShareStream();
    if (!scr) {
      setStatusMessage('Демонстрация экрана отменена или недоступна.');
      return;
    }
    screenStreamRef.current = scr;
    setScreenSharing(true);
    attachMediaToVideo(scr, true);
    const scrTrack = scr.getVideoTracks()[0];
    if (scrTrack) {
      scrTrack.onended = () => {
        screenStreamRef.current = null;
        setScreenSharing(false);
        attachMediaToVideo(localStreamRef.current, true);
      };
      for (const pc of viewerPeersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(scrTrack).catch(() => {});
      }
    }
  };

  const handleSelectQualityPreset = async (preset: StreamQualityPreset) => {
    setQualityPreset(preset);
    setQualityMenuOpen(false);
    await applyPeerVideoBitrate(viewerPeersRef.current, STREAM_BITRATE_PRESETS[preset].maxKbps);
    if (preset === 'audio' && camOn) {
      await handleToggleCam();
    } else if (preset !== 'audio' && !camOn) {
      await handleToggleCam();
    }
  };

  const handleToggleDvrRecord = () => {
    if (isRecordingDvr && dvrRecorderRef.current) {
      dvrRecorderRef.current.stop();
      setIsRecordingDvr(false);
      return;
    }

    const active = screenSharing && screenStreamRef.current ? screenStreamRef.current : localStreamRef.current;
    if (!active || typeof MediaRecorder === 'undefined') {
      setStatusMessage('Запись потока недоступна в этом режиме.');
      return;
    }

    dvrChunksRef.current = [];
    if (dvrDownloadUrl) {
      URL.revokeObjectURL(dvrDownloadUrl);
      setDvrDownloadUrl(null);
    }

    try {
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) =>
              MediaRecorder.isTypeSupported(m)
            ) ?? ''
          : '';
      const rec = preferredMime
        ? new MediaRecorder(active, { mimeType: preferredMime })
        : new MediaRecorder(active);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) dvrChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(dvrChunksRef.current, {
          type: rec.mimeType || preferredMime || 'video/mp4',
        });
        const url = URL.createObjectURL(blob);
        setDvrDownloadUrl(url);
      };
      rec.start(1000);
      dvrRecorderRef.current = rec;
      setIsRecordingDvr(true);
    } catch {
      setStatusMessage('Не удалось запустить локальную запись.');
    }
  };

  const handleEndBroadcast = async () => {
    if (isHost) {
      const ended: LiveStreamSession = {
        ...stream,
        status: 'ended',
        updatedAt: Date.now(),
      };
      onUpdateStreamMeta(ended);
      await publishStreamSession(ended);
    }
    onClose();
  };

  const handleSendChat = async () => {
    const clean = chatDraft.trim();
    if (!clean) return;
    setChatDraft('');
    const msg: StreamChatMessage = {
      id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      streamId: stream.id,
      senderId: myId,
      senderName: myName,
      kind: 'text',
      text: clean,
      time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    };
    setChatItems((prev) => [...prev, msg]);
    await postStreamChatRelay(msg);
  };

  const handleSendReaction = (emoji: string) => {
    spawnReaction(emoji);
    emitStreamSignal({
      type: 'stream_reaction',
      streamId: stream.id,
      fromId: myId,
      fromName: myName,
      reaction: emoji,
    });
  };

  const handleToggleFullscreen = () => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  const handleTogglePip = async () => {
    const v = videoRef.current;
    if (!v || !('requestPictureInPicture' in v)) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore PiP restriction
    }
  };

  const handleCopyStreamId = () => {
    navigator.clipboard?.writeText(stream.id).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const modeBadge = useMemo(() => {
    if (stream.mode === 'hls') return 'HLS Поток';
    if (stream.mode === 'whep') return 'WHEP Эфир';
    return 'Прямой эфир';
  }, [stream.mode]);

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#07090E] text-[#F5F2EB] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={stream.title}
    >
      {/* Piligrim Top Bar */}
      <header className="h-14 px-3 sm:px-5 bg-[#0C1018] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => void handleEndBroadcast()}
            aria-label={isHost ? 'Завершить эфир' : 'Выйти со стрима'}
            className="min-h-[40px] min-w-[40px] -ml-1 rounded-full hover:bg-white/[0.05] text-[#C9A84C] flex items-center justify-center cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-md bg-rose-600/90 text-white text-[10px] font-bold tracking-wider shrink-0">
                {streamStatus === 'ended' ? 'ЗАВЕРШЁН' : 'В ЭФИРЕ'}
              </span>
              <h2 className="text-sm sm:text-[15px] font-semibold text-[#F5F2EB] truncate">
                {stream.title}
              </h2>
            </div>
            <p className="text-[11px] text-[#8C8881] truncate">
              {stream.hostName}
              {stream.churchName ? ` · ${stream.churchName}` : ''} · {modeBadge}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="px-2.5 py-1 rounded-lg bg-[#131723] border border-white/[0.07] text-xs text-[#DFD8CA] inline-flex items-center gap-1.5 tabular-nums">
            <Users className="w-3.5 h-3.5 text-[#C9A84C]" />
            <span>{viewerCount}</span>
          </div>

          <span className="hidden sm:inline font-mono text-xs text-[#9E988E] tabular-nums">
            {formatClock(elapsedSec)}
          </span>

          <button
            type="button"
            onClick={handleCopyStreamId}
            className="min-h-[36px] px-2.5 rounded-lg bg-[#131723] hover:bg-[#1B2132] border border-white/[0.08] text-xs font-mono text-[#C9A84C] inline-flex items-center gap-1 cursor-pointer"
          >
            {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{stream.id}</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Split: Left Video Stage + Right Live Chat */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Video Stage */}
        <div
          ref={stageContainerRef}
          className="relative bg-black flex flex-col justify-between lg:flex-1 shrink-0 aspect-video lg:aspect-auto max-h-[44vh] lg:max-h-none"
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={isHost || mutedPlayback}
            className={`w-full h-full object-contain ${
              isHost && !screenSharing && facingMode === 'user' ? '-scale-x-100' : ''
            }`}
          />

          {/* Connecting / Audio-only / Ended Overlay */}
          {(streamStatus !== 'live' || (isHost && !camOn && !screenSharing)) && (
            <div className="absolute inset-0 bg-[#080A0F]/85 flex flex-col items-center justify-center p-4 text-center space-y-2 pointer-events-none">
              <Radio className="w-9 h-9 text-[#D4AF37]" />
              <div className="text-sm font-medium text-[#F5F2EB]">
                {streamStatus === 'ended'
                  ? 'Трансляция завершена'
                  : streamStatus === 'error'
                    ? 'Поток недоступен'
                    : isHost && !camOn
                      ? 'Идёт аудио-эфир (камера выключена)'
                      : 'Подключение к прямому эфиру...'}
              </div>
              {statusMessage && (
                <p className="text-xs text-[#A9A399] max-w-sm">{statusMessage}</p>
              )}
            </div>
          )}

          {/* Floating Reactions */}
          <div className="absolute bottom-16 right-4 flex flex-col items-center gap-1 pointer-events-none">
            {floatingReactions.map((r) => (
              <span key={r.id} className="text-2xl animate-bounce drop-shadow-lg">
                {r.emoji}
              </span>
            ))}
          </div>

          {/* Stage Controls Bar */}
          <div className="absolute inset-x-0 bottom-0 px-3 py-2 bg-gradient-to-t from-black/90 via-black/55 to-transparent flex items-center justify-between gap-2">
            {isHost ? (
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    micOn
                      ? 'bg-[#151A28]/90 text-[#F5F2EB]'
                      : 'bg-rose-900/80 text-rose-100'
                  }`}
                >
                  {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  <span className="hidden sm:inline">Микрофон</span>
                </button>

                {stream.mode === 'webrtc' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleToggleCam()}
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                        camOn
                          ? 'bg-[#151A28]/90 text-[#F5F2EB]'
                          : 'bg-rose-900/80 text-rose-100'
                      }`}
                    >
                      {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                      <span className="hidden sm:inline">Камера</span>
                    </button>

                    {camOn && (
                      <button
                        type="button"
                        onClick={() => void handleFlipCamera()}
                        aria-label="Сменить камеру"
                        className="min-h-[38px] min-w-[38px] rounded-lg bg-[#151A28]/90 text-[#F5F2EB] flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleToggleScreenShare()}
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                        screenSharing
                          ? 'bg-[#D4AF37] text-[#080A0F] font-semibold'
                          : 'bg-[#151A28]/90 text-[#F5F2EB]'
                      }`}
                    >
                      <MonitorUp className="w-4 h-4" />
                      <span className="hidden sm:inline">Экран</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleDvrRecord}
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                        isRecordingDvr
                          ? 'bg-rose-600 text-white'
                          : 'bg-[#151A28]/90 text-[#F5F2EB]'
                      }`}
                    >
                      <span>{isRecordingDvr ? 'Стоп запись' : 'Запись'}</span>
                    </button>

                    {dvrDownloadUrl && (
                      <a
                        href={dvrDownloadUrl}
                        download={`nagrani-stream-${stream.id}.webm`}
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#D4AF37] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Скачать</span>
                      </a>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !mutedPlayback;
                    setMutedPlayback(next);
                    if (videoRef.current) videoRef.current.muted = next;
                  }}
                  aria-label={mutedPlayback ? 'Включить звук' : 'Выключить звук'}
                  className="min-h-[38px] min-w-[38px] rounded-lg bg-[#151A28]/90 text-[#F5F2EB] flex items-center justify-center cursor-pointer"
                >
                  {mutedPlayback ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {bitrateKbps > 0 && (
                <span className="hidden sm:inline px-2 py-1 rounded bg-black/70 text-[11px] font-mono text-[#C9A84C] tabular-nums">
                  {bitrateKbps} kbps
                </span>
              )}

              {(isHost || hlsLevels.length > 0) && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setQualityMenuOpen((v) => !v)}
                    aria-label="Качество потока"
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#151A28]/90 text-xs text-[#DFD8CA] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#C9A84C]" />
                    <span className="hidden sm:inline">
                      {isHost
                        ? STREAM_BITRATE_PRESETS[qualityPreset].label
                        : hlsLevels.find((l) => l.index === selectedHlsLevel)?.label ?? 'Авто'}
                    </span>
                  </button>

                  {qualityMenuOpen && (
                    <div className="absolute bottom-11 right-0 w-44 rounded-xl bg-[#0D1017] border border-white/[0.12] p-1 shadow-2xl z-20">
                      {isHost
                        ? (Object.keys(STREAM_BITRATE_PRESETS) as StreamQualityPreset[]).map(
                            (preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => void handleSelectQualityPreset(preset)}
                                className={`w-full px-3 py-2 rounded-lg text-left text-xs cursor-pointer ${
                                  qualityPreset === preset
                                    ? 'bg-[#D4AF37]/20 text-[#E5C158] font-semibold'
                                    : 'text-[#DFD8CA] hover:bg-white/[0.05]'
                                }`}
                              >
                                {STREAM_BITRATE_PRESETS[preset].label}
                              </button>
                            )
                          )
                        : hlsLevels.map((lvl) => (
                            <button
                              key={lvl.index}
                              type="button"
                              onClick={() => {
                                setSelectedHlsLevel(lvl.index);
                                hlsHandleRef.current?.setQualityLevel(lvl.index);
                                setQualityMenuOpen(false);
                              }}
                              className={`w-full px-3 py-2 rounded-lg text-left text-xs cursor-pointer flex items-center justify-between ${
                                selectedHlsLevel === lvl.index
                                  ? 'bg-[#D4AF37]/20 text-[#E5C158] font-semibold'
                                  : 'text-[#DFD8CA] hover:bg-white/[0.05]'
                              }`}
                            >
                              <span>{lvl.label}</span>
                              {lvl.bitrateKbps && (
                                <span className="font-mono text-[10px] text-[#8C8881]">
                                  {lvl.bitrateKbps}k
                                </span>
                              )}
                            </button>
                          ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleTogglePip()}
                aria-label="Картинка в картинке"
                className="min-h-[38px] min-w-[38px] rounded-lg bg-[#151A28]/90 text-[#F5F2EB] flex items-center justify-center cursor-pointer"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label="На весь экран"
                className="min-h-[38px] min-w-[38px] rounded-lg bg-[#151A28]/90 text-[#F5F2EB] flex items-center justify-center cursor-pointer"
              >
                <Maximize className="w-4 h-4" />
              </button>

              {isHost && (
                <button
                  type="button"
                  onClick={() => void handleEndBroadcast()}
                  className="min-h-[38px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Завершить
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right / Bottom: Live Stream Chat + Reactions */}
        <aside className="flex-1 lg:flex-none lg:w-96 bg-[#0B0E15] border-t lg:border-t-0 lg:border-l border-white/[0.07] flex flex-col min-h-0">
          <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F5F2EB]">Чат эфира</div>
              {stream.topic && (
                <div className="text-[11px] text-[#8C8881] truncate">{stream.topic}</div>
              )}
            </div>
          </div>

          {/* Chat Feed */}
          <div ref={chatScrollRef} className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2">
            {chatItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#7E7A72]">
                Сообщений пока нет
              </div>
            ) : (
              chatItems.map((item) => (
                <div key={item.id} className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#C9A84C]">{item.senderName}</span>
                    <span className="text-[10px] text-[#7E7A72] tabular-nums">{item.time}</span>
                  </div>
                  <p className="text-[13px] text-[#F5F2EB] leading-snug">{item.text}</p>
                </div>
              ))
            )}
          </div>

          {/* Quick Reactions + Chat Input */}
          <div className="px-3 py-2 border-t border-white/[0.07] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-1.5">
              {['🙏', '❤️', '👏', '🔥'].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => handleSendReaction(em)}
                  className="flex-1 min-h-[34px] rounded-lg bg-[#131723] hover:bg-[#1B2132] text-sm cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSendChat();
                }}
                placeholder="Сообщение в чат эфира..."
                className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-full bg-[#151926] border border-white/[0.07] focus:border-[#D4AF37]/50 text-sm text-[#F5F2EB] placeholder:text-[#7E7A72] outline-none"
              />
              <button
                type="button"
                onClick={() => void handleSendChat()}
                aria-label="Отправить в чат эфира"
                className="min-h-[42px] min-w-[42px] rounded-full bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] flex items-center justify-center cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
