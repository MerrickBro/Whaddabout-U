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
function tone(audio: AudioContext, at: number): void {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'triangle';
  osc.frequency.value = PITCH;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(VOLUME, at + 0.005);
  gain.gain.setValueAtTime(VOLUME, at + BEEP_LEN - 0.015);
  gain.gain.linearRampToValueAtTime(0, at + BEEP_LEN);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + BEEP_LEN + 0.02);
}

// -= Double Beep =-
export function doubleBeep(): void {
  primeAudio();
  if (!ctx) return;
  const start = ctx.currentTime + 0.02;
  tone(ctx, start);
  tone(ctx, start + BEEP_GAP);
}
