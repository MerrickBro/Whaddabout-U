// --== TYPES ==--
export type Bank = 'them' | 'you';
export type Power = 'on' | 'low' | 'off';

export interface DeviceState {
  you: number[];
  them: number[];
  power: Power;
  muted: boolean;
  unread: boolean;
  themAt: string | null;
}

// --== VARIABLES ==--
export const STATS = ['STAT1', 'STAT2', 'STAT3', 'STAT4', 'STAT5'];
export const POWER_ORDER: Power[] = ['on', 'low', 'off'];
export const SELF = new URLSearchParams(location.search).get('as') === 'b' ? 'b' : 'a';

const STORAGE_KEY = `whaddabout-u.device.${SELF}`;
const listeners = new Set<() => void>();

export const state: DeviceState = {
  you: STATS.map(() => 50),
  them: STATS.map(() => 50),
  power: 'on',
  muted: false,
  unread: false,
  themAt: null,
};

// -= Values =-
export function cleanValues(values: unknown): number[] | null {
  if (!Array.isArray(values) || values.length !== STATS.length) return null;
  const clean = values.map((v) => Math.round(Math.min(100, Math.max(0, Number(v)))));
  return clean.some(Number.isNaN) ? null : clean;
}

// -= Load =-
export function loadState(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!saved) return;
    state.you = cleanValues(saved.you) ?? state.you;
    state.them = cleanValues(saved.them) ?? state.them;
    if (POWER_ORDER.includes(saved.power)) state.power = saved.power;
    if (typeof saved.muted === 'boolean') state.muted = saved.muted;
    if (typeof saved.unread === 'boolean') state.unread = saved.unread;
    if (typeof saved.themAt === 'string') state.themAt = saved.themAt;
  } catch {
    /* storage unavailable, keep defaults */
  }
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
