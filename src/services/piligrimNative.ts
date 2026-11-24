import type { ConnectionState } from '../types/piligrim';

export interface PiligrimNativeBridge {
  toggleVpn: () => void;
  haptic: () => void;
  getStatus: () => string;
  setRouteMode?: (mode: 'auto' | 'backup') => void;
  setBypassPackages?: (packagesJson: string) => void;
  setKillSwitch?: (enabled: boolean) => void;
}

export interface ParsedNativeVpnStatus {
  connState: ConnectionState;
  routeLabel?: 'SLN-1' | 'SLN-2';
  virtualIp?: string;
  errorText?: string;
  raw: string;
}

declare global {
  interface Window {
    PiligrimNative?: PiligrimNativeBridge;
    syncVpnStatus?: (rawStatus: string) => void;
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

export function syncNativeRouteMode(mode: 'Авто' | 'Резерв'): void {
  try {
    window.PiligrimNative?.setRouteMode?.(mode === 'Авто' ? 'auto' : 'backup');
  } catch {
    // Optional bridge hook for Stage 2 Kotlin upgrade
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

  if (upper.startsWith('CONNECTED')) {
    const ipMatch = raw.match(/\(([^)]+)\)/);
    const routeLabel = upper.includes('SLN-2')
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
