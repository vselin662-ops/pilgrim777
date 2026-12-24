import Hls from 'hls.js';
import { RTC_CONFIG } from './piligrimCallEngine';
import {
  dispatchEncryptedMessage,
  getAuthHeaders,
  MESSENGER_RELAY_BASE_URL,
  sendGeneralChatRelay,
} from './piligrimMessengerBridge';
import type {
  LiveStreamSession,
  StreamChatMessage,
  StreamQualityOption,
  StreamQualityPreset,
  StreamSignalPayload,
} from '../types/messenger';

const STREAM_BROADCAST_CHANNEL = 'piligrim_streams_v1';
const LOCAL_STREAMS_STORAGE_KEY = 'piligrim_active_streams_v1';

export const STREAM_BITRATE_PRESETS: Record<
  StreamQualityPreset,
  { label: string; maxKbps: number; width: number; height: number }
> = {
  auto: { label: 'Авто (HD)', maxKbps: 1800, width: 1280, height: 720 },
  '720p': { label: '720p HD', maxKbps: 1500, width: 1280, height: 720 },
  '480p': { label: '480p SD', maxKbps: 700, width: 854, height: 480 },
  audio: { label: 'Только аудио', maxKbps: 96, width: 0, height: 0 },
};

async function streamFetch(path: string, init?: RequestInit): Promise<Response | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  const targetUrl = `${MESSENGER_RELAY_BASE_URL}${path}`;
  const isMixedContentBlocked =
    window.location.protocol === 'https:' &&
    window.location.hostname !== 'appassets.androidplatform.net' &&
    !window.location.hostname.includes('localhost') &&
    targetUrl.startsWith('http://');
  if (isMixedContentBlocked) return null;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    return await fetch(targetUrl, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Standard open-source WebRTC SDP bandwidth ceiling (b=AS) used in LiveKit/SRS/Janus bridges.
 */
export function applySdpVideoBandwidth(sdp: string, maxKbps: number): string {
  if (!sdp || maxKbps <= 0) return sdp;
  const lines = sdp.split('\r\n');
  const out: string[] = [];
  let inVideo = false;
  let injected = false;

  for (const line of lines) {
    if (line.startsWith('m=')) {
      inVideo = line.startsWith('m=video');
      injected = false;
    }
    if (inVideo && line.startsWith('b=AS:')) {
      continue;
    }
    out.push(line);
    if (inVideo && !injected && line.startsWith('c=')) {
      out.push(`b=AS:${maxKbps}`);
      injected = true;
    }
  }
  return out.join('\r\n');
}

/**
 * Dynamically updates outgoing video encoding bitrate on live WebRTC viewer connections.
 */
export async function applyPeerVideoBitrate(
  peers: Map<string, RTCPeerConnection>,
  maxKbps: number
): Promise<void> {
  const maxBitrate = Math.max(64_000, maxKbps * 1000);
  for (const pc of peers.values()) {
    const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (!sender) continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = maxBitrate;
      await sender.setParameters(params);
    } catch {
      // Some WebViews restrict setParameters; SDP cap handles fallback
    }
  }
}

/**
 * Open-source HLS (hls.js Apache-2.0) + native Apple HLS + MP4/WebM player adapter
 * with automatic error recovery and adaptive quality level selection.
 */
export interface HlsPlaybackHandle {
  setQualityLevel: (levelIndex: number) => void;
  destroy: () => void;
}

export function attachStreamUrlToVideo(
  videoEl: HTMLVideoElement,
  streamUrl: string,
  callbacks: {
    onLevels?: (levels: StreamQualityOption[]) => void;
    onReady?: () => void;
    onError?: (msg: string) => void;
  }
): HlsPlaybackHandle {
  const cleanUrl = streamUrl.trim();
  let hls: Hls | null = null;
  let destroyed = false;

  const isM3u8 = cleanUrl.toLowerCase().includes('.m3u8');

  if (isM3u8 && Hls.isSupported()) {
    hls = new Hls({
      enableWorker: true,
      lowLatencyMode: true,
      backBufferLength: 30,
      maxBufferLength: 20,
      liveSyncDurationCount: 3,
    });

    hls.loadSource(cleanUrl);
    hls.attachMedia(videoEl);

    hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
      if (destroyed) return;
      const levels: StreamQualityOption[] = [
        { index: -1, label: 'Авто' },
        ...data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `Уровень ${idx + 1}`,
          bitrateKbps: Math.round(lvl.bitrate / 1000),
        })),
      ];
      callbacks.onLevels?.(levels);
      callbacks.onReady?.();
      videoEl.play().catch(() => {});
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal || !hls || destroyed) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        hls.startLoad();
        return;
      }
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        hls.recoverMediaError();
        return;
      }
      callbacks.onError?.('Поток HLS недоступен или завершён.');
      hls.destroy();
    });

    return {
      setQualityLevel: (levelIndex: number) => {
        if (hls) hls.currentLevel = levelIndex;
      },
      destroy: () => {
        destroyed = true;
        hls?.destroy();
        hls = null;
      },
    };
  }

  if (isM3u8 && videoEl.canPlayType('application/vnd.apple.mpegurl')) {
    videoEl.src = cleanUrl;
    videoEl.onloadedmetadata = () => {
      callbacks.onReady?.();
      videoEl.play().catch(() => {});
    };
    videoEl.onerror = () => {
      callbacks.onError?.('Не удалось открыть HLS-поток.');
    };
    return {
      setQualityLevel: () => {},
      destroy: () => {
        destroyed = true;
        videoEl.removeAttribute('src');
        videoEl.load();
      },
    };
  }

  // Direct MP4 / WebM / progressive stream
  videoEl.src = cleanUrl;
  videoEl.onloadeddata = () => {
    callbacks.onReady?.();
    videoEl.play().catch(() => {});
  };
  videoEl.onerror = () => {
    callbacks.onError?.('Не удалось воспроизвести ссылку на трансляцию.');
  };

  return {
    setQualityLevel: () => {},
    destroy: () => {
      destroyed = true;
      videoEl.removeAttribute('src');
      videoEl.load();
    },
  };
}

/**
 * Standard IETF WHEP (WebRTC-HTTP Egress Protocol) viewer negotiation client
 * for ultra-low-latency (<500ms) playback from OBS / MediaMTX / OvenMediaEngine / SRS.
 */
export async function connectWhepViewer(
  whepUrl: string,
  onTrackStream: (stream: MediaStream) => void,
  onError: (msg: string) => void
): Promise<() => void> {
  const pc = new RTCPeerConnection(RTC_CONFIG);
  let resourceLocation: string | null = null;
  let closed = false;

  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.addTransceiver('audio', { direction: 'recvonly' });

  pc.ontrack = (ev) => {
    if (!closed && ev.streams[0]) {
      onTrackStream(ev.streams[0]);
    }
  };

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    const resp = await fetch(whepUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp' },
      body: pc.localDescription?.sdp ?? offer.sdp ?? '',
    });

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    resourceLocation = resp.headers.get('location');
    const answerSdp = await resp.text();
    if (!closed) {
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    }
  } catch {
    if (!closed) {
      onError('Не удалось подключиться по WHEP-протоколу.');
    }
  }

  return () => {
    closed = true;
    pc.close();
    if (resourceLocation) {
      const teardownUrl = resourceLocation.startsWith('http')
        ? resourceLocation
        : new URL(resourceLocation, whepUrl).toString();
      fetch(teardownUrl, { method: 'DELETE' }).catch(() => {});
    }
  };
}

/**
 * Reads real outgoing bitrate (kbps) and RTT latency (ms) from RTCPeerConnection stats.
 */
export async function readPeerStreamBitrate(
  pc: RTCPeerConnection,
  prevBytesSent: number,
  prevTimestamp: number
): Promise<{ kbps: number; bytesSent: number; timestamp: number; rttMs?: number }> {
  try {
    const stats = await pc.getStats();
    let totalBytes = 0;
    let ts = Date.now();
    let rttMs: number | undefined;

    stats.forEach((report) => {
      if (report.type === 'outbound-rtp' && report.kind === 'video') {
        totalBytes += Number(report.bytesSent ?? 0);
        ts = Number(report.timestamp ?? ts);
      }
      if (
        report.type === 'candidate-pair' &&
        report.state === 'succeeded' &&
        typeof report.currentRoundTripTime === 'number'
      ) {
        rttMs = Math.round(report.currentRoundTripTime * 1000);
      }
    });

    const dtSec = Math.max(0.25, (ts - prevTimestamp) / 1000);
    const deltaBytes = Math.max(0, totalBytes - prevBytesSent);
    const kbps = prevTimestamp > 0 ? Math.round((deltaBytes * 8) / 1000 / dtSec) : 0;
    return { kbps, bytesSent: totalBytes, timestamp: ts, rttMs };
  } catch {
    return { kbps: 0, bytesSent: prevBytesSent, timestamp: Date.now() };
  }
}

// ---------- Stream Registry & Signaling Bus (BroadcastChannel + Relay Server) ----------

export function loadCachedActiveStreams(): LiveStreamSession[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STREAMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LiveStreamSession[];
    const cutoff = Date.now() - 120_000;
    return Array.isArray(parsed)
      ? parsed.filter((s) => s.status === 'live' && s.updatedAt > cutoff)
      : [];
  } catch {
    return [];
  }
}

export function saveCachedActiveStreams(streams: LiveStreamSession[]): void {
  try {
    window.localStorage.setItem(
      LOCAL_STREAMS_STORAGE_KEY,
      JSON.stringify(streams.filter((s) => s.status === 'live').slice(0, 30))
    );
  } catch {
    // ignore storage quota errors
  }
}

export async function publishStreamSession(stream: LiveStreamSession): Promise<void> {
  const existing = loadCachedActiveStreams().filter((s) => s.id !== stream.id);
  const next = stream.status === 'live' ? [stream, ...existing] : existing;
  saveCachedActiveStreams(next);

  emitStreamSignal({
    type: stream.status === 'live' ? 'stream_announce' : 'stream_end',
    streamId: stream.id,
    fromId: stream.hostId,
    fromName: stream.hostName,
    streamMeta: stream,
  });

  await streamFetch('/streams', {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(stream),
  });
}

export async function fetchActiveStreamsRelay(): Promise<LiveStreamSession[] | null> {
  const resp = await streamFetch('/streams');
  if (!resp || !resp.ok) return null;
  try {
    const data = await resp.json();
    if (Array.isArray(data?.streams)) {
      return data.streams as LiveStreamSession[];
    }
  } catch {
    return null;
  }
  return null;
}

export async function sendStreamViewerAction(
  streamId: string,
  viewerId: string,
  action: 'join' | 'heartbeat' | 'leave'
): Promise<number | null> {
  const resp = await streamFetch(`/streams/${encodeURIComponent(streamId)}/viewer`, {
    method: 'POST',
    body: JSON.stringify({ viewerId, action }),
  });
  if (!resp || !resp.ok) return null;
  try {
    const data = await resp.json();
    return typeof data?.viewersCount === 'number' ? data.viewersCount : null;
  } catch {
    return null;
  }
}

const localStreamListeners = new Set<(sig: StreamSignalPayload) => void>();

export function dispatchExternalStreamSignal(sig: StreamSignalPayload): void {
  for (const fn of localStreamListeners) {
    try {
      fn(sig);
    } catch {
      // ignore
    }
  }
}

export function subscribeStreamSignals(
  listener: (sig: StreamSignalPayload) => void
): () => void {
  localStreamListeners.add(listener);

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(STREAM_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        const sig = ev.data as StreamSignalPayload | undefined;
        if (sig && typeof sig.type === 'string' && typeof sig.streamId === 'string') {
          listener(sig);
        }
      };
    }
  } catch {
    bc = null;
  }

  return () => {
    localStreamListeners.delete(listener);
    try {
      bc?.close();
    } catch {
      // ignore
    }
  };
}

export function emitStreamSignal(signal: StreamSignalPayload): void {
  const withTs: StreamSignalPayload = {
    ...signal,
    ts: signal.ts ?? Date.now(),
  };

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(STREAM_BROADCAST_CHANNEL);
      ch.postMessage(withTs);
      ch.close();
    }
  } catch {
    // ignore
  }

  const envelope = JSON.stringify({
    kind: 'stream_signal',
    roomId: withTs.streamId,
    senderName: withTs.fromName,
    streamSignal: withTs,
  });

  if (withTs.toId && withTs.toId !== 'general') {
    void dispatchEncryptedMessage(withTs.fromId, withTs.toId, envelope);
    return;
  }

  void sendGeneralChatRelay(withTs.fromId, envelope);
}

export async function postStreamChatRelay(msg: StreamChatMessage): Promise<void> {
  emitStreamSignal({
    type: 'stream_chat',
    streamId: msg.streamId,
    fromId: msg.senderId,
    fromName: msg.senderName,
    chatMsg: msg,
  });
  await streamFetch(`/streams/${encodeURIComponent(msg.streamId)}/chat`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(msg),
  });
}

export async function pollStreamChatRelay(
  streamId: string,
  sinceTs = 0
): Promise<StreamChatMessage[]> {
  const resp = await streamFetch(
    `/streams/${encodeURIComponent(streamId)}/chat?since=${encodeURIComponent(String(sinceTs))}`
  );
  if (!resp || !resp.ok) return [];
  try {
    const data = await resp.json();
    return Array.isArray(data?.items) ? (data.items as StreamChatMessage[]) : [];
  } catch {
    return [];
  }
}
