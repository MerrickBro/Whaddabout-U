// --== TYPES ==--
export type Bank = 'them' | 'you';
export type Power = 'on' | 'low' | 'off';
export type Led = 'idle' | 'incoming' | 'outgoing' | 'crossed' | 'both';

export interface DeviceState {
  you: number[];
  them: number[];
  power: Power;
  muted: boolean;
  sync: number[];
  preset: string;
  yourKey: string[];
  theirKey: string[];
  incoming: number[] | null;
  incomingAt: string | null;
  themAt: string | null;
  sentAt: string | null;
  seenAt: string | null;
  heardAt: string | null;
}

// --== VARIABLES ==--
export const STATS = ['STAT1', 'STAT2', 'STAT3', 'STAT4', 'STAT5'];
export const POWER_ORDER: Power[] = ['on', 'low', 'off'];
export const SYNC_STEPS = 8;
export const KEY_MAX = 12;
export const SELF = new URLSearchParams(location.search).get('as') === 'b' ? 'b' : 'a';

const STORAGE_KEY = `whaddabout-u.device.${SELF}`;
const listeners = new Set<() => void>();

export const state: DeviceState = {
  you: STATS.map(() => 50),
  them: STATS.map(() => 50),
  power: 'on',
  muted: false,
  sync: STATS.map(() => 0),
  preset: '',
  yourKey: STATS.map(() => ''),
  theirKey: STATS.map(() => ''),
  incoming: null,
  incomingAt: null,
  themAt: null,
  sentAt: null,
  seenAt: null,
  heardAt: null,
};

// -= Values =-
export function cleanValues(values: unknown): number[] | null {
  if (!Array.isArray(values) || values.length !== STATS.length) return null;
  const clean = values.map((v) => Math.round(Math.min(100, Math.max(0, Number(v)))));
  return clean.some(Number.isNaN) ? null : clean;
}

// -= Keys =-
export function cleanKey(key: unknown): string[] | null {
  if (!Array.isArray(key) || key.length !== STATS.length) return null;
  return key.map((k) => String(k ?? '').slice(0, KEY_MAX));
}

// -= Stamps =-
const stamp = (at: string | null) => (at ? Date.parse(at) : 0);
export const isNewer = (a: string | null, b: string | null) => stamp(a) > stamp(b);
export const latest = (a: string | null, b: string | null) => (isNewer(a, b) ? a : b);

// -= Preset =-
function newPreset(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(STATS.length)), (b) => b % SYNC_STEPS).join('');
}

// -= LED =-
export function ledState(): Led {
  const incoming = !!state.incoming && isNewer(state.incomingAt, state.themAt);
  const outgoing = isNewer(state.sentAt, state.seenAt);
  if (incoming && outgoing) return isNewer(state.incomingAt, state.sentAt) ? 'crossed' : 'both';
  if (incoming) return 'incoming';
  if (outgoing) return 'outgoing';
  return 'idle';
}

// -= Load =-
export function loadState(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (saved) {
      state.you = cleanValues(saved.you) ?? state.you;
      state.them = cleanValues(saved.them) ?? state.them;
      state.incoming = cleanValues(saved.incoming);
      if (POWER_ORDER.includes(saved.power)) state.power = saved.power;
      if (typeof saved.muted === 'boolean') state.muted = saved.muted;
      if (Array.isArray(saved.sync) && saved.sync.length === STATS.length) {
        state.sync = saved.sync.map((v: unknown) => Math.min(SYNC_STEPS - 1, Math.max(0, Math.round(Number(v)) || 0)));
      }
      if (typeof saved.preset === 'string' && /^[0-7]{5}$/.test(saved.preset)) state.preset = saved.preset;
      state.yourKey = cleanKey(saved.yourKey) ?? state.yourKey;
      state.theirKey = cleanKey(saved.theirKey) ?? state.theirKey;
      for (const k of ['incomingAt', 'themAt', 'sentAt', 'seenAt', 'heardAt'] as const) {
        if (typeof saved[k] === 'string') state[k] = saved[k];
      }
    }
  } catch {
    /* storage unavailable, keep defaults */
  }
  if (!state.preset) state.preset = newPreset();
}

// -= Subscribe =-
export function subscribe(fn: () => void): void {
  listeners.add(fn);
}

// -= Commit =-
export function commit(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((fn) => fn());
}
