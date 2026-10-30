// --== VARIABLES ==--
const PITCH = 2300;
const BEEP_LEN = 0.07;
const BEEP_GAP = 0.16;
const VOLUME = 0.12;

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
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'triangle';
  osc.frequency.value = pitch;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(VOLUME, at + 0.005);
  gain.gain.setValueAtTime(VOLUME, at + length - 0.015);
  gain.gain.linearRampToValueAtTime(0, at + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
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
