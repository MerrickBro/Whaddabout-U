import * as THREE from 'three';

// --== VARIABLES ==--
export const PALETTE = {
  line: '#f0f0f0',
  hatch: '#5c5c5c',
  lime: '#ccff99',
};

export const INK = new THREE.Color(1, 1, 1);
const BASE = new THREE.Color(PALETTE.line);
let guideInk = PALETTE.line;

// -= Set Ink =-
export function setInk(ink: string): void {
  guideInk = ink;
  INK.set(ink);
  INK.setRGB(INK.r / BASE.r, INK.g / BASE.g, INK.b / BASE.b);
}

// -= Inked =-
export function inked<T extends THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | THREE.LineBasicMaterial>(material: T): T {
  material.color = INK;
  return material;
}

const PX_PER_UNIT = 320;
export const FONT_FAMILY = 'Exo';
const FONT = `"${FONT_FAMILY}", Helvetica, Arial, sans-serif`;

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
  const material = new THREE.MeshBasicMaterial({ map: toTexture(canvas), transparent: true, depthWrite: false, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), inked(material));
}

// -= Speaker Grille =-
export function grilleTexture(size: number): THREE.CanvasTexture {
  const [canvas, ctx] = canvasFor(size, size);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = canvas.width * 0.006;
  const step = canvas.width / 3;
  hatch(ctx, canvas.width, canvas.height, step, 1);
  hatch(ctx, canvas.width, canvas.height, step, -1);
  return toTexture(canvas);
}

// -= Dynamic Label =-
export function dynamicLabel(
  w: number,
  h: number,
  scale = 0.62,
): { mesh: THREE.Mesh; set(text: string): void } {
  const [canvas, ctx] = canvasFor(w, h);
  const texture = toTexture(canvas);
  const set = (text: string) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = PALETTE.line;
    ctx.font = `400 ${canvas.height * scale}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width);
    texture.needsUpdate = true;
  };
  set('');
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
  return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(w, h), inked(material)), set };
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
    ctx.clearRect(0, 0, canvas.width, canvas.height);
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
      ctx.fillStyle = keys[i] ? PALETTE.line : '#c8c8c8';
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
  text2?: string;
  swatch2?: string;
}

export function guideTexture(size: number): { texture: THREE.CanvasTexture; draw(lines: GuideLine[]): void } {
  const [canvas, ctx] = canvasFor(size, size);
  const texture = toTexture(canvas);
  const u = canvas.width / 22;
  const draw = (lines: GuideLine[]) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = canvas.width * 0.003;
    hatch(ctx, canvas.width, canvas.height, canvas.width / 22, 1);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    let y = u * 1.3;
    for (const line of lines) {
      const fs = u * (line.size ?? 0.78) * 1.32;
      ctx.font = `${line.bold ? 700 : 400} ${fs}px ${FONT}`;
      const columns: [string | undefined, string | undefined, number][] = [
        [line.text, line.swatch, u * 1.1],
        [line.text2, line.swatch2, u * 11.4],
      ];
      for (const [text, swatch, start] of columns) {
        if (!text) continue;
        let x = start;
        if (swatch) {
          ctx.fillStyle = swatch;
          ctx.fillRect(x, y - fs * 0.35, fs * 0.7, fs * 0.7);
          x += fs * 1.1;
        }
        ctx.fillStyle = guideInk;
        ctx.fillText(text, x, y);
      }
      y += fs * 1.38;
    }
    texture.needsUpdate = true;
  };
  return { texture, draw };
}

// -= Icon =-
export type IconKind = 'receive' | 'send' | 'speaker' | 'power-on' | 'power-low' | 'power-off';

export function iconMesh(kind: IconKind, size: number): THREE.Mesh {
  const [canvas, ctx] = canvasFor(size, size);
  const s = canvas.width;
  ctx.strokeStyle = PALETTE.line;
  ctx.fillStyle = PALETTE.line;
  ctx.lineWidth = s * 0.07;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const c = s / 2;
  const r = s * 0.3;
  ctx.beginPath();
  if (kind === 'receive') {
    const end = Math.PI * 1.65;
    ctx.arc(c, c, r, Math.PI * 0.15, end);
    ctx.stroke();
    const ex = c + r * Math.cos(end);
    const ey = c + r * Math.sin(end);
    ctx.beginPath();
    ctx.moveTo(ex - s * 0.15, ey - s * 0.02);
    ctx.lineTo(ex + s * 0.02, ey + s * 0.01);
    ctx.lineTo(ex + s * 0.01, ey - s * 0.17);
    ctx.stroke();
  }
  if (kind === 'send') {
    ctx.moveTo(s * 0.12, s * 0.48);
    ctx.lineTo(s * 0.88, s * 0.16);
    ctx.lineTo(s * 0.62, s * 0.86);
    ctx.lineTo(s * 0.46, s * 0.58);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.46, s * 0.58);
    ctx.lineTo(s * 0.88, s * 0.16);
    ctx.stroke();
  }
  if (kind === 'speaker') {
    ctx.moveTo(s * 0.14, s * 0.4);
    ctx.lineTo(s * 0.3, s * 0.4);
    ctx.lineTo(s * 0.5, s * 0.22);
    ctx.lineTo(s * 0.5, s * 0.78);
    ctx.lineTo(s * 0.3, s * 0.6);
    ctx.lineTo(s * 0.14, s * 0.6);
    ctx.closePath();
    ctx.stroke();
    for (const wave of [0.14, 0.26]) {
      ctx.beginPath();
      ctx.arc(s * 0.5, c, s * wave, -Math.PI / 4, Math.PI / 4);
      ctx.stroke();
    }
  }
  if (kind === 'power-on') {
    ctx.arc(c, c, r, -Math.PI * 0.32, Math.PI * 1.32);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c, c - r * 1.2);
    ctx.lineTo(c, c - r * 0.1);
    ctx.stroke();
  }
  if (kind === 'power-low') {
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c, c, r, Math.PI / 2, Math.PI * 1.5);
    ctx.fill();
  }
  if (kind === 'power-off') {
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const material = new THREE.MeshBasicMaterial({ map: toTexture(canvas), transparent: true, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), inked(material));
}
