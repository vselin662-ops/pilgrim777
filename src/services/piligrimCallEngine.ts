import {
  dispatchEncryptedMessage,
  MESSENGER_RELAY_BASE_URL,
  sendGeneralChatRelay,
} from './piligrimMessengerBridge';
import type { RtcSignalPayload } from '../types/messenger';

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

let cachedIceConfig: RTCConfiguration | null = null;

export async function loadDynamicRtcConfig(): Promise<RTCConfiguration> {
  if (cachedIceConfig) return cachedIceConfig;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return RTC_CONFIG;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2200);
  try {
    const resp = await fetch(`${MESSENGER_RELAY_BASE_URL}/ice`, { signal: controller.signal });
    if (resp.ok) {
      const data = (await resp.json()) as { iceServers?: unknown };
      if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
        cachedIceConfig = { iceServers: data.iceServers as RTCIceServer[] };
        return cachedIceConfig;
      }
    }
  } catch {
    // Fall back to default STUN servers
  } finally {
    window.clearTimeout(timer);
  }
  return RTC_CONFIG;
}

const RTC_BROADCAST_CHANNEL = 'piligrim_rtc_signal_v1';

export interface AcquiredMediaResult {
  stream: MediaStream | null;
  audioOk: boolean;
  videoOk: boolean;
  warning?: string;
}

export async function acquireLocalMedia(
  wantVideo: boolean,
  facingMode: 'user' | 'environment' = 'user'
): Promise<AcquiredMediaResult> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      stream: null,
      audioOk: false,
      videoOk: false,
      warning: 'Камера и микрофон недоступны в этом браузере.',
    };
  }

  if (wantVideo) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: {
          facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      return {
        stream,
        audioOk: stream.getAudioTracks().length > 0,
        videoOk: stream.getVideoTracks().length > 0,
      };
    } catch {
      // Fall back to audio-only if camera failed or denied
    }
  }

  try {
    const audioStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    return {
      stream: audioStream,
      audioOk: audioStream.getAudioTracks().length > 0,
      videoOk: false,
      warning: wantVideo ? 'Камера недоступна — включён голосовой режим.' : undefined,
    };
  } catch {
    return {
      stream: null,
      audioOk: false,
      videoOk: false,
      warning: wantVideo
        ? 'Нет доступа к камере и микрофону — разрешите доступ в настройках.'
        : 'Нет доступа к микрофону — разрешите доступ в настройках.',
    };
  }
}

export async function startScreenShareStream(): Promise<MediaStream | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    return null;
  }
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
  } catch {
    return null;
  }
}

export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // ignore
    }
  }
}

export function createVoiceActivityMonitor(
  stream: MediaStream | null,
  onSpeakingChange: (speaking: boolean) => void
): () => void {
  if (!stream || stream.getAudioTracks().length === 0) {
    onSpeakingChange(false);
    return () => {};
  }

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  let timer: number | null = null;
  let lastSpeaking = false;

  try {
    ctx = new AudioCtx();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    timer = window.setInterval(() => {
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack || !audioTrack.enabled) {
        if (lastSpeaking) {
          lastSpeaking = false;
          onSpeakingChange(false);
        }
        return;
      }
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const avg = sum / data.length;
      const speaking = avg > 14;
      if (speaking !== lastSpeaking) {
        lastSpeaking = speaking;
        onSpeakingChange(speaking);
      }
    }, 180);
  } catch {
    // Ignore audio context restriction
  }

  return () => {
    if (timer !== null) window.clearInterval(timer);
    if (ctx) {
      ctx.close().catch(() => {});
    }
  };
}

export function emitRtcSignal(signal: RtcSignalPayload): void {
  const envelope = JSON.stringify({
    kind: 'rtc_signal',
    roomId: signal.meetingId,
    senderName: signal.fromName,
    signal,
  });

  // 1. Instant local BroadcastChannel (connects two tabs/windows on same device immediately)
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(RTC_BROADCAST_CHANNEL);
      ch.postMessage(signal);
      ch.close();
    }
  } catch {
    // ignore
  }

  // 2. Direct relay route (/send) when target peerId is known
  if (signal.toId && signal.toId !== 'general') {
    void dispatchEncryptedMessage(signal.fromId, signal.toId, envelope);
    return;
  }

  // 3. Room-wide broadcast over general relay (/general) so anyone joining with room code sees it
  void sendGeneralChatRelay(signal.fromId, envelope);
}

export function subscribeLocalRtcSignals(
  onSignal: (signal: RtcSignalPayload) => void
): () => void {
  try {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const ch = new BroadcastChannel(RTC_BROADCAST_CHANNEL);
    ch.onmessage = (ev) => {
      const sig = ev.data as RtcSignalPayload | undefined;
      if (sig && typeof sig.type === 'string' && typeof sig.fromId === 'string') {
        onSignal(sig);
      }
    };
    return () => ch.close();
  } catch {
    return () => {};
  }
}

export function replacePeerVideoTrack(
  peers: Map<string, RTCPeerConnection>,
  nextTrack: MediaStreamTrack | null
): void {
  for (const pc of peers.values()) {
    const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) {
      sender.replaceTrack(nextTrack).catch(() => {});
    }
  }
}

type RtcListener = (signal: RtcSignalPayload) => void;
const externalSignalListeners = new Set<RtcListener>();

export function subscribeIncomingRtcSignals(listener: RtcListener): () => void {
  externalSignalListeners.add(listener);
  return () => {
    externalSignalListeners.delete(listener);
  };
}

export function dispatchIncomingRtcSignal(signal: RtcSignalPayload): void {
  for (const listener of externalSignalListeners) {
    try {
      listener(signal);
    } catch {
      // ignore listener errors
    }
  }
}

