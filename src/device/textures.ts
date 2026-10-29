import * as THREE from 'three';
import { STATS } from './state';

// --== VARIABLES ==--
const PX_PER_UNIT = 320;
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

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

// -= Label =-
export function label(text: string, w: number, h: number, opts: LabelOptions = {}): THREE.Mesh {
  const [canvas, ctx] = canvasFor(w, h);
  const size = canvas.height * (opts.scale ?? 0.7);
  ctx.font = `${opts.italic ? 'italic ' : ''}${opts.weight ?? 600} ${size}px ${FONT}`;
  ctx.fillStyle = opts.color ?? '#d8d8d8';
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = 'middle';
  const x = ctx.textAlign === 'left' ? 0 : ctx.textAlign === 'right' ? canvas.width : canvas.width / 2;
  ctx.fillText(text, x, canvas.height / 2);
  if (opts.underline) {
    const half = ctx.measureText(text).width / 2;
    ctx.fillRect(x - half, canvas.height / 2 + size * 0.48, half * 2, Math.max(2, size * 0.07));
  }
  const material = new THREE.MeshBasicMaterial({ map: toTexture(canvas), transparent: true, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
}

// -= Speaker Grille =-
export function grilleTexture(size: number): THREE.CanvasTexture {
  const [canvas, ctx] = canvasFor(size, size);
  ctx.fillStyle = '#26272b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#08080a';
  const step = canvas.width / 9;
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const dx = col - 4;
      const dy = row - 4;
      if (dx * dx + dy * dy > 18) continue;
      ctx.beginPath();
      ctx.arc((col + 0.5) * step, (row + 0.5) * step, step * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return toTexture(canvas);
}

// -= Info Sticker =-
export function infoTexture(w: number, h: number): THREE.CanvasTexture {
  const [canvas, ctx] = canvasFor(w, h);
  const u = canvas.width / 22;
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#2b2c30';
  ctx.lineWidth = u * 0.12;
  ctx.strokeRect(u * 0.5, u * 0.5, canvas.width - u, canvas.height - u);

  ctx.fillStyle = '#1d1e22';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${u * 1.7}px ${FONT}`;
  ctx.fillText('WHADDABOUT-U', u * 1.5, u * 2.6);
  ctx.font = `italic 500 ${u * 0.95}px ${FONT}`;
  ctx.fillStyle = '#55565c';
  ctx.fillText('a little box for two', u * 1.5, u * 4.3);

  ctx.fillRect(u * 1.5, u * 5.6, canvas.width - u * 3, u * 0.08);

  ctx.font = `600 ${u * 0.9}px ${FONT}`;
  ctx.fillStyle = '#1d1e22';
  STATS.forEach((stat, i) => ctx.fillText(`${i + 1}   ${stat}`, u * 1.5, u * (7.2 + i * 1.45)));

  ctx.fillRect(u * 1.5, u * 14.6, canvas.width - u * 3, u * 0.08);
  ctx.font = `500 ${u * 0.85}px ${FONT}`;
  ctx.fillStyle = '#55565c';
  ctx.fillText('Top bank: them', u * 1.5, u * 16);
  ctx.fillText('Bottom bank: you', u * 1.5, u * 17.3);
  ctx.fillText('Push the side button to update', u * 1.5, u * 18.6);
  ctx.font = `700 ${u * 0.85}px ${FONT}`;
  ctx.fillStyle = '#1d1e22';
  ctx.fillText('PAIR CODE   - - - - - -', u * 1.5, u * 20.2);
  return toTexture(canvas);
}
