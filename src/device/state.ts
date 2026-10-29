// --== TYPES ==--
export type Bank = 'them' | 'you';
export type Power = 'on' | 'low' | 'off';

export interface DeviceState {
  you: number[];
  them: number[];
  power: Power;
  muted: boolean;
}

// --== VARIABLES ==--
export const STATS = ['STAT1', 'STAT2', 'STAT3', 'STAT4', 'STAT5'];
export const POWER_ORDER: Power[] = ['on', 'low', 'off'];

const STORAGE_KEY = 'whaddabout-u.device';

export const state: DeviceState = {
  you: STATS.map(() => 50),
  them: STATS.map(() => 50),
  power: 'on',
  muted: false,
};

// -= Load =-
export function loadState(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!saved) return;
    if (Array.isArray(saved.you) && saved.you.length === STATS.length) state.you = saved.you.map(Number);
    if (POWER_ORDER.includes(saved.power)) state.power = saved.power;
    if (typeof saved.muted === 'boolean') state.muted = saved.muted;
  } catch {
    /* storage unavailable, keep defaults */
  }
}

// -= Save =-
export function saveState(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ you: state.you, power: state.power, muted: state.muted }));
  } catch {
    /* storage unavailable */
  }
}
