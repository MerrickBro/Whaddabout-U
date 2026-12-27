import { state, type Tone } from './device/state';

// --== VARIABLES ==--
const PITCH = 2300;
const BEEP_LEN = 0.07;
const BEEP_GAP = 0.16;
const LOUDEST = 0.24;
const VOICES: Record<Tone, { type: OscillatorType; pitch: number; ring: number }> = {
  classic: { type: 'triangle', pitch: 1, ring: 0 },
  soft: { type: 'sine', pitch: 0.35, ring: 0.08 },
  chime: { type: 'sine', pitch: 0.5, ring: 0.55 },
};

let ctx: AudioContext | null = null;

// -= Prime =-
export function primeAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

// -= Tone =-
function tone(audio: AudioContext, at: number, pitch = PITCH, length = BEEP_LEN): void {
  const voice = VOICES[state.sound.tone];
  const volume = LOUDEST * state.sound.volume;
  const end = at + length + voice.ring;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = voice.type;
  osc.frequency.value = pitch * voice.pitch;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.005);
  if (voice.ring) gain.gain.exponentialRampToValueAtTime(0.0001, end);
  else {
    gain.gain.setValueAtTime(volume, end - 0.015);
    gain.gain.linearRampToValueAtTime(0, end);
  }
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(end + 0.02);
}

// -= Double Beep =-
export function doubleBeep(): void {
  primeAudio();
  if (!ctx) return;
  const start = ctx.currentTime + 0.02;
  tone(ctx, start);
  tone(ctx, start + BEEP_GAP);
}

// -= Fail =-
export function failSound(): void {
  primeAudio();
  if (!ctx) return;
  const start = ctx.currentTime + 0.02;
  tone(ctx, start, 520, 0.16);
  tone(ctx, start + 0.2, 330, 0.32);
}

// -= Tick =-
export function tick(high = false): void {
  primeAudio();
  if (!ctx) return;
  tone(ctx, ctx.currentTime + 0.01, high ? 2800 : 1600, high ? 0.18 : 0.05);
}
