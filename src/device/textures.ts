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

// -= Dynamic Label =-
export function dynamicLabel(w: number, h: number, background: string): { mesh: THREE.Mesh; set(text: string): void } {
  const [canvas, ctx] = canvasFor(w, h);
  const texture = toTexture(canvas);
  const set = (text: string) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = PALETTE.line;
    ctx.font = `400 ${canvas.height * 0.62}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    texture.needsUpdate = true;
  };
  set('');
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  return { mesh, set };
}

// -= Key Table =-
export function keyTableTexture(w: number, h: number, title: string): { texture: THREE.CanvasTexture; draw(keys: string[], hint: boolean): void } {
  const [canvas, ctx] = canvasFor(w, h);
  const texture = toTexture(canvas);
  const header = canvas.height * 0.18;
  const rowH = (canvas.height - header) / 5;
  const numW = canvas.width * 0.3;
  const line = Math.max(2, canvas.width * 0.008);
  const draw = (keys: string[], hint: boolean) => {
    ctx.fillStyle = PALETTE.body;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = line;
    ctx.strokeRect(line / 2, line / 2, canvas.width - line, canvas.height - line);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.line;
    ctx.font = `400 ${header * 0.6}px ${FONT}`;
    ctx.fillText(title, canvas.width / 2, header / 2);
    for (let i = 0; i < 5; i++) {
      const y = header + i * rowH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.line;
      ctx.font = `400 ${rowH * 0.42}px ${FONT}`;
      ctx.fillText(String(i + 1), numW / 2, y + rowH / 2);
      const text = keys[i] || (hint ? 'click to name' : '');
      ctx.fillStyle = keys[i] ? PALETTE.line : '#8a8a8a';
      ctx.textAlign = 'left';
      ctx.font = `${keys[i] ? 400 : 'italic 400'} ${rowH * (keys[i] ? 0.46 : 0.36)}px ${FONT}`;
      ctx.fillText(text, numW + canvas.width * 0.05, y + rowH / 2, canvas.width - numW - canvas.width * 0.08);
    }
    ctx.beginPath();
    ctx.moveTo(numW, header);
    ctx.lineTo(numW, canvas.height);
    ctx.stroke();
    texture.needsUpdate = true;
  };
  return { texture, draw };
}

// -= Sync Face =-
export function syncFaceTexture(w: number, h: number, columns: number, steps: number): THREE.CanvasTexture {
  const [canvas, ctx] = canvasFor(w, h);
  const colW = canvas.width / columns;
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = Math.max(2, canvas.width * 0.006);
  for (let c = 1; c < columns; c++) {
    ctx.beginPath();
    ctx.moveTo(c * colW, 0);
    ctx.lineTo(c * colW, canvas.height);
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.hatch;
  const pad = canvas.height * 0.06;
  for (let c = 0; c < columns; c++) {
    for (let s = 0; s < steps; s++) {
      const y = canvas.height - pad - (s / (steps - 1)) * (canvas.height - pad * 2);
      ctx.fillRect(c * colW + colW * 0.15, y - 1, colW * 0.12, 2);
      ctx.fillRect(c * colW + colW * 0.73, y - 1, colW * 0.12, 2);
    }
  }
  return toTexture(canvas);
}

// -= Guide Panel =-
export interface GuideLine {
  text: string;
  size?: number;
  bold?: boolean;
  swatch?: string;
}

export function guideTexture(size: number): { texture: THREE.CanvasTexture; draw(lines: GuideLine[]): void } {
  const [canvas, ctx] = canvasFor(size, size);
  const texture = toTexture(canvas);
  const u = canvas.width / 22;
  const draw = (lines: GuideLine[]) => {
    ctx.fillStyle = PALETTE.body;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#2a2a2a';
    ctx.lineWidth = canvas.width * 0.003;
    hatch(ctx, canvas.width, canvas.height, canvas.width / 22, 1);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    let y = u * 1.3;
    for (const line of lines) {
      const fs = u * (line.size ?? 0.78) * 1.32;
      if (line.text) {
        ctx.font = `${line.bold ? 700 : 400} ${fs}px ${FONT}`;
        let x = u * 1.1;
        if (line.swatch) {
          ctx.fillStyle = line.swatch;
          ctx.fillRect(x, y - fs * 0.35, fs * 0.7, fs * 0.7);
          x += fs * 1.1;
        }
        ctx.fillStyle = PALETTE.line;
        ctx.fillText(line.text, x, y);
      }
      y += fs * 1.38;
    }
    texture.needsUpdate = true;
  };
  return { texture, draw };
}
