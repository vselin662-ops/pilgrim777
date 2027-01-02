import type { ConnectionState, ProtocolMode } from '../types/piligrim';

export type NativeRouteCode = 'auto' | 'sln3_udp' | 'sln3_split' | 'sln3_turn' | 'backup';

export interface PiligrimNativeBridge {
  toggleVpn: () => void;
  haptic: () => void;
  getStatus: () => string;
  setRouteMode?: (mode: NativeRouteCode) => void;
  setSln3Config?: (cred: string, bridgeEndpoint: string) => void;
  isSln3Ready?: () => boolean;
  setBypassPackages?: (packagesJson: string) => void;
  setKillSwitch?: (enabled: boolean) => void;
  hasVpnKey?: () => boolean;
  getChannelGateInfo?: () => string;
  refreshChannelGate?: () => void;
  openExternalUrl?: (url: string) => boolean;
}

export interface ChannelGateState {
  gateEnabled: boolean;
  gateRequired: boolean;
  isFounder: boolean;
  founderRank: number;
  founderLimit: number;
  verified: boolean;
  channelUrl: string;
  botUsername: string;
  botDeepLink?: string;
}

export interface ParsedNativeVpnStatus {
  connState: ConnectionState;
  routeLabel?: 'SLN-1' | 'SLN-2' | 'SLN-3';
  virtualIp?: string;
  errorText?: string;
  needsAccess?: boolean;
  gateRequired?: boolean;
  raw: string;
}

const RELAY_BASE_URL = 'https://selin777ru.duckdns.org';

declare global {
  interface Window {
    PiligrimNative?: PiligrimNativeBridge;
    syncVpnStatus?: (rawStatus: string) => void;
    onChannelGateUpdate?: (rawJson: string) => void;
  }
}

export function isNativeAndroidBridgeAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PiligrimNative !== 'undefined' &&
    typeof window.PiligrimNative.toggleVpn === 'function'
  );
}

export function triggerNativeHaptic(): void {
  try {
    window.PiligrimNative?.haptic?.();
  } catch {
    // Ignore when running outside Android WebView
  }
}

export function requestNativeToggleVpn(): boolean {
  if (!isNativeAndroidBridgeAvailable()) return false;
  try {
    window.PiligrimNative?.haptic?.();
    window.PiligrimNative?.toggleVpn();
    return true;
  } catch {
    return false;
  }
}

export function readNativeStatusRaw(): string | null {
  try {
    const raw = window.PiligrimNative?.getStatus?.();
    return typeof raw === 'string' ? raw : null;
  } catch {
    return null;
  }
}

export function parseChannelGatePayload(rawInput: unknown): ChannelGateState | null {
  try {
    const obj =
      typeof rawInput === 'string' ? (JSON.parse(rawInput) as Record<string, unknown>) : (rawInput as Record<string, unknown>);
    if (!obj || typeof obj !== 'object') return null;
    const isFounder = Boolean(obj.isFounder);
    const verified = Boolean(obj.verified ?? obj.channelVerified);
    const gateEnabled = Boolean(obj.gateEnabled);
    const gateRequired = Boolean(obj.gateRequired) && gateEnabled && !isFounder && !verified;
    return {
      gateEnabled,
      gateRequired,
      isFounder,
      founderRank: typeof obj.founderRank === 'number' ? obj.founderRank : Number(obj.founderRank || 0),
      founderLimit: typeof obj.founderLimit === 'number' && obj.founderLimit > 0 ? obj.founderLimit : 50,
      verified,
      channelUrl: typeof obj.channelUrl === 'string' ? obj.channelUrl : '',
      botUsername: typeof obj.botUsername === 'string' ? obj.botUsername : '',
      botDeepLink: typeof obj.botDeepLink === 'string' ? obj.botDeepLink : '',
    };
  } catch {
    return null;
  }
}

export function readNativeChannelGateInfo(): ChannelGateState | null {
  try {
    const raw = window.PiligrimNative?.getChannelGateInfo?.();
    return raw ? parseChannelGatePayload(raw) : null;
  } catch {
    return null;
  }
}

export function triggerNativeChannelGateRefresh(): void {
  try {
    window.PiligrimNative?.refreshChannelGate?.();
  } catch {
    // Optional bridge hook
  }
}

export function isSafeTelegramUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && (parsed.hostname === 't.me' || parsed.hostname === 'telegram.me');
  } catch {
    return false;
  }
}

export function openSafeTelegramUrl(rawUrl: string | undefined): boolean {
  if (!isSafeTelegramUrl(rawUrl) || !rawUrl) return false;
  const cleaned = rawUrl.trim();
  try {
    if (window.PiligrimNative?.openExternalUrl?.(cleaned)) {
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const a = document.createElement('a');
    a.href = cleaned;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch {
    return false;
  }
}

function readNativeDeviceAuth(): { uid: string; token: string } | null {
  try {
    const uid = window.PiligrimMessenger?.getMyId?.()?.trim() ?? '';
    const token = window.PiligrimMessenger?.getDeviceToken?.()?.trim() ?? '';
    if (!uid || !token) return null;
    return { uid, token };
  } catch {
    return null;
  }
}

export async function fetchChannelGateChallenge(): Promise<ChannelGateState | null> {
  const auth = readNativeDeviceAuth();
  if (!auth) return null;
  try {
    const resp = await fetch(`${RELAY_BASE_URL}/vpn/channel-challenge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.token}`,
      },
      body: JSON.stringify({ uid: auth.uid }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data?.ok) return null;
    return parseChannelGatePayload(data);
  } catch {
    return null;
  }
}

export async function fetchChannelGateStatus(): Promise<ChannelGateState | null> {
  const auth = readNativeDeviceAuth();
  if (!auth) return null;
  try {
    const resp = await fetch(
      `${RELAY_BASE_URL}/vpn/channel-status?uid=${encodeURIComponent(auth.uid)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${auth.token}`,
        },
      }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data?.ok) return null;
    return parseChannelGatePayload(data);
  } catch {
    return null;
  }
}

export function syncNativeRouteMode(mode: ProtocolMode): void {
  const mapped: NativeRouteCode =
    mode === 'SLN-3 UDP'
      ? 'sln3_udp'
      : mode === 'SLN-3 Split-16K'
        ? 'sln3_split'
        : mode === 'SLN-3 Bridge/TURN'
          ? 'sln3_turn'
          : mode === 'Резерв'
            ? 'backup'
            : 'auto';
  try {
    window.PiligrimNative?.setRouteMode?.(mapped);
  } catch {
    // Optional bridge hook
  }
}

export function syncNativeSln3Config(cred: string, bridgeEndpoint: string): void {
  try {
    window.PiligrimNative?.setSln3Config?.(cred, bridgeEndpoint);
  } catch {
    // Optional bridge hook
  }
}

export function readNativeSln3Ready(): boolean {
  try {
    return Boolean(window.PiligrimNative?.isSln3Ready?.());
  } catch {
    return false;
  }
}

export function syncNativeBypassPackages(packages: string[]): void {
  try {
    window.PiligrimNative?.setBypassPackages?.(JSON.stringify(packages));
  } catch {
    // Optional bridge hook for Stage 2 Kotlin upgrade
  }
}

export function syncNativeKillSwitch(enabled: boolean): void {
  try {
    window.PiligrimNative?.setKillSwitch?.(enabled);
  } catch {
    // Optional bridge hook for Stage 2 Kotlin upgrade
  }
}

export function parseNativeVpnStatus(rawInput: string | null | undefined): ParsedNativeVpnStatus {
  const raw = (rawInput ?? '').trim();
  const upper = raw.toUpperCase();

  if (upper === 'GATE_REQUIRED') {
    return {
      connState: 'disconnected',
      gateRequired: true,
      raw,
    };
  }

  if (upper.startsWith('CONNECTED')) {
    const ipMatch = raw.match(/\(([^)]+)\)/);
    const routeLabel = upper.includes('SLN-3')
      ? 'SLN-3'
      : upper.includes('SLN-2')
        ? 'SLN-2'
        : upper.includes('SLN-1')
          ? 'SLN-1'
          : undefined;
    return {
      connState: 'connected',
      routeLabel,
      virtualIp: ipMatch?.[1],
      raw,
    };
  }

  if (upper.startsWith('CONNECTING')) {
    return {
      connState: 'connecting',
      raw,
    };
  }

  if (upper === 'NO_KEY' || upper.includes('ERR_CRED_FORMAT')) {
    return {
      connState: 'disconnected',
      errorText: raw,
      raw,
    };
  }

  if (upper.startsWith('FAIL') || upper.startsWith('ERR')) {
    return {
      connState: 'disconnected',
      errorText: raw,
      raw,
    };
  }

  return {
    connState: 'disconnected',
    raw,
  };
}
