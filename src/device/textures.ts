import * as THREE from 'three';

// --== VARIABLES ==--
export const PALETTE = {
  body: '#121212',
  panel: '#292929',
  track: '#242424',
  line: '#f0f0f0',
  hatch: '#5c5c5c',
  lime: '#ccff99',
};

const PX_PER_UNIT = 320;
const FONT = 'Helvetica, "Helvetica Neue", Arial, sans-serif';

interface LabelOptions {
  color?: string;
  weight?: number;
  align?: CanvasTextAlign;
  scale?: number;
  italic?: boolean;
  underline?: boolean;
}

// -= Canvas =-
function canvasFor(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * PX_PER_UNIT);
  canvas.height = Math.round(h * PX_PER_UNIT);
  return [canvas, canvas.getContext('2d')!];
}

// -= Texture =-
function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// -= Hatch Lines =-
function hatch(ctx: CanvasRenderingContext2D, w: number, h: number, step: number, dir: 1 | -1): void {
  ctx.beginPath();
  for (let i = -h; i < w + h; i += step) {
    ctx.moveTo(i, dir === 1 ? h : 0);
    ctx.lineTo(i + h, dir === 1 ? 0 : h);
  }
  ctx.stroke();
}

// -= Label =-
export function label(text: string, w: number, h: number, opts: LabelOptions = {}): THREE.Mesh {
  const [canvas, ctx] = canvasFor(w, h);
  const size = canvas.height * (opts.scale ?? 0.72);
  ctx.font = `${opts.italic ? 'italic ' : ''}${opts.weight ?? 400} ${size}px ${FONT}`;
  ctx.fillStyle = opts.color ?? PALETTE.line;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = 'middle';
  const x = ctx.textAlign === 'left' ? 0 : ctx.textAlign === 'right' ? canvas.width : canvas.width / 2;
  ctx.fillText(text, x, canvas.height / 2);
  if (opts.underline) {
    const half = ctx.measureText(text).width / 2;
    ctx.fillRect(x - half, canvas.height / 2 + size * 0.42, half * 2, Math.max(2, size * 0.08));
  }
  const material = new THREE.MeshBasicMaterial({ map: toTexture(canvas), transparent: true, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
}

// -= Speaker Grille =-
export function grilleTexture(size: number): THREE.CanvasTexture {
  const [canvas, ctx] = canvasFor(size, size);
  ctx.fillStyle = PALETTE.body;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = canvas.width * 0.006;
  const step = canvas.width / 3;
  hatch(ctx, canvas.width, canvas.height, step, 1);
  hatch(ctx, canvas.width, canvas.height, step, -1);
  return toTexture(canvas);
}

// -= Info Panel =-
export function infoTexture(size: number): { texture: THREE.CanvasTexture; draw(lines: string[]): void } {
  const [canvas, ctx] = canvasFor(size, size);
  const texture = toTexture(canvas);
  const draw = (lines: string[]) => {
    ctx.fillStyle = PALETTE.body;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = PALETTE.hatch;
    ctx.lineWidth = canvas.width * 0.003;
    hatch(ctx, canvas.width, canvas.height, canvas.width / 22, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lineH = canvas.width * 0.09;
    const top = canvas.height / 2 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, i) => {
      const size = i === 0 ? 0.055 : 0.07;
      ctx.font = `${i === 0 ? 400 : 700} ${canvas.width * size}px ${FONT}`;
      const w = ctx.measureText(line).width + canvas.width * 0.04;
      ctx.fillStyle = PALETTE.body;
      ctx.fillRect(canvas.width / 2 - w / 2, top + i * lineH - lineH * 0.4, w, lineH * 0.8);
      ctx.fillStyle = PALETTE.line;
      ctx.fillText(line, canvas.width / 2, top + i * lineH);
    });
    texture.needsUpdate = true;
  };
  draw(['Info']);
  return { texture, draw };
}
