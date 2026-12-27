// --== TYPES ==--
export type Bank = 'them' | 'you';
export type Power = 'on' | 'low' | 'off';
export type Led = 'idle' | 'incoming' | 'outgoing' | 'crossed' | 'both';
export type Side = 'left' | 'right';
export type Finish = (typeof FINISHES)[number];
export type Tone = (typeof TONES)[number];
export type Slide = (typeof SLIDES)[number];

export interface AmbientSettings {
  enabled: boolean;
  intensity: number;
}

export interface LookSettings {
  finish: Finish;
  ink: string;
  size: number;
  light: number;
}

export interface MirrorSettings {
  strength: number;
  fps: number;
  dimText: boolean;
}

export interface SoundSettings {
  volume: number;
  tone: Tone;
  updates: boolean;
  pokes: boolean;
  connecting: boolean;
}

export interface Angle {
  yaw: number;
  pitch: number;
}

export interface MotionSettings {
  rest: Angle | null;
  returnAfter: number;
  slide: Slide;
  openOnUpdate: boolean;
  closeAfter: number;
}

export interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
}

export interface DeviceState {
  you: number[];
  them: number[];
  power: Power;
  muted: boolean;
  preset: string;
  yourKey: string[];
  theirKey: string[];
  incoming: number[] | null;
  incomingAt: string | null;
  themAt: string | null;
  sentAt: string | null;
  seenAt: string | null;
  heardAt: string | null;
  pokeSeenAt: string | null;
  quiet: QuietHours;
  tabSide: Side;
  tabLift: number | null;
  ambient: AmbientSettings;
  reflect: boolean;
  mirror: MirrorSettings;
  look: LookSettings;
  sound: SoundSettings;
  motion: MotionSettings;
}

// --== VARIABLES ==--
export const STATS = ['STAT1', 'STAT2', 'STAT3', 'STAT4', 'STAT5'];
export const POWER_ORDER: Power[] = ['on', 'low', 'off'];
export const SYNC_STEPS = 8;
export const FINISHES = ['gloss', 'metal', 'carbon', 'walnut'] as const;
export const TONES = ['classic', 'soft', 'chime'] as const;
export const SLIDES = ['slow', 'normal', 'fast'] as const;
export const INKS = ['#f0f0f0', '#b0e0ff', '#b0ffe0', '#ffd08a', '#ffb0c0', '#d0bcff'];
export const FRAME_RATES = [5, 10, 15, 30];
export const RETURN_SECONDS = [0, 10, 30, 60];
export const CLOSE_MINUTES = [0, 1, 5, 15];
export const SIZE_RANGE = [0.6, 1.3] as const;
export const DEFAULT_LOOK: LookSettings = { finish: 'gloss', ink: INKS[0], size: 1, light: 1 };
export const KEY_MAX = 12;
export const SELF = new URLSearchParams(location.search).get('as') === 'b' ? 'b' : 'a';

const STORAGE_KEY = `whaddabout-u.device.${SELF}`;
const listeners = new Set<() => void>();

export const state: DeviceState = {
  you: STATS.map(() => 50),
  them: STATS.map(() => 50),
  power: 'on',
  muted: false,
  preset: '',
  yourKey: STATS.map(() => ''),
  theirKey: STATS.map(() => ''),
  incoming: null,
  incomingAt: null,
  themAt: null,
  sentAt: null,
  seenAt: null,
  heardAt: null,
  pokeSeenAt: null,
  quiet: { enabled: false, start: '22:00', end: '07:00' },
  tabSide: 'right',
  tabLift: null,
  ambient: { enabled: false, intensity: 0.8 },
  reflect: false,
  mirror: { strength: 1, fps: 10, dimText: false },
  look: { ...DEFAULT_LOOK },
  sound: { volume: 0.5, tone: 'classic', updates: true, pokes: true, connecting: true },
  motion: { rest: null, returnAfter: 0, slide: 'normal', openOnUpdate: false, closeAfter: 0 },
};

// -= Clean Settings =-
const oneOf = <T>(value: unknown, options: readonly T[], fallback: T) => (options.includes(value as T) ? (value as T) : fallback);
const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
const within = (value: unknown, lo: number, hi: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : fallback;

function cleanSettings(saved: Partial<Record<'mirror' | 'look' | 'sound' | 'motion', Record<string, unknown>>>): void {
  const { mirror, look, sound, motion } = state;
  const m = saved.mirror ?? {};
  state.mirror = { strength: within(m.strength, 0.1, 1, mirror.strength), fps: oneOf(m.fps, FRAME_RATES, mirror.fps), dimText: flag(m.dimText, mirror.dimText) };
  const l = saved.look ?? {};
  state.look = {
    finish: oneOf(l.finish, FINISHES, look.finish),
    ink: oneOf(l.ink, INKS, look.ink),
    size: within(l.size, ...SIZE_RANGE, look.size),
    light: within(l.light, 0.1, 1, look.light),
  };
  const s = saved.sound ?? {};
  state.sound = {
    volume: within(s.volume, 0.05, 1, sound.volume),
    tone: oneOf(s.tone, TONES, sound.tone),
    updates: flag(s.updates, sound.updates),
    pokes: flag(s.pokes, sound.pokes),
    connecting: flag(s.connecting, sound.connecting),
  };
  const v = saved.motion ?? {};
  const rest = v.rest as Partial<Angle> | null | undefined;
  state.motion = {
    rest: rest && Number.isFinite(rest.yaw) && Number.isFinite(rest.pitch) ? { yaw: rest.yaw!, pitch: within(rest.pitch, -Math.PI / 2, Math.PI / 2, 0) } : null,
    returnAfter: oneOf(v.returnAfter, RETURN_SECONDS, motion.returnAfter),
    slide: oneOf(v.slide, SLIDES, motion.slide),
    openOnUpdate: flag(v.openOnUpdate, motion.openOnUpdate),
    closeAfter: oneOf(v.closeAfter, CLOSE_MINUTES, motion.closeAfter),
  };
}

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

// -= Slider Pattern =-
export function sliderPattern(): string {
  return state.you.map((v) => Math.round((v / 100) * (SYNC_STEPS - 1))).join('');
}

// -= Quiet Hours =-
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function isQuietNow(now = new Date()): boolean {
  if (!state.quiet.enabled) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  const start = minutes(state.quiet.start);
  const end = minutes(state.quiet.end);
  return start <= end ? m >= start && m < end : m >= start || m < end;
}

// -= Effective Power =-
export function effectivePower(): Power {
  return state.power === 'on' && isQuietNow() ? 'low' : state.power;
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
      if (typeof saved.preset === 'string' && /^[0-7]{5}$/.test(saved.preset)) state.preset = saved.preset;
      state.yourKey = cleanKey(saved.yourKey) ?? state.yourKey;
      state.theirKey = cleanKey(saved.theirKey) ?? state.theirKey;
      const q = saved.quiet;
      if (q && typeof q.enabled === 'boolean' && TIME.test(q.start) && TIME.test(q.end)) state.quiet = q;
      if (saved.tabSide === 'left' || saved.tabSide === 'right') state.tabSide = saved.tabSide;
      if (typeof saved.tabLift === 'number' && Number.isFinite(saved.tabLift)) state.tabLift = saved.tabLift;
      if (typeof saved.reflect === 'boolean') state.reflect = saved.reflect;
      const amb = saved.ambient;
      if (amb && typeof amb.enabled === 'boolean' && Number.isFinite(amb.intensity)) {
        state.ambient = { enabled: amb.enabled, intensity: Math.min(1, Math.max(0.1, amb.intensity)) };
      }
      cleanSettings(saved);
      for (const k of ['incomingAt', 'themAt', 'sentAt', 'seenAt', 'heardAt', 'pokeSeenAt'] as const) {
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
