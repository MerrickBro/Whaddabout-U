import * as THREE from 'three';

// --== TYPES ==--
export type FinishName = 'glass' | 'metal' | 'carbon' | 'terminal' | 'walnut';
type Part = 'shell' | 'panel' | 'well' | 'knob' | 'track';

interface Look {
  color: string;
  weave?: 'brushed' | 'carbon' | 'scan' | 'wood' | 'grain';
  roughness?: number;
  metalness?: number;
  bump?: number;
  coat?: number;
  shine?: number;
  gloss?: number;
}

interface Finish {
  line: string;
  parts: Record<Part, Look>;
}

// --== VARIABLES ==--
const TILE = 512;
const UNITS_PER_TILE = 1.2;

export const FINISHES: Record<FinishName, Finish> = {
  glass: {
    line: '#f0f0f0',
    parts: {
      shell: { color: '#08090a', roughness: 0.06, metalness: 0.2, coat: 1, shine: 5 },
      panel: { color: '#101214', roughness: 0.12, metalness: 0.3, coat: 1, shine: 5 },
      well: { color: '#08090a', roughness: 0.2, coat: 0.6, shine: 2 },
      knob: { color: '#33373c', roughness: 0.12, metalness: 0.8, coat: 1, shine: 3.6 },
      track: { color: '#030303' },
    },
  },
  metal: {
    line: '#f0f0f0',
    parts: {
      shell: { color: '#5a5e63', weave: 'brushed', roughness: 0.3, metalness: 0.9, bump: 0.6, shine: 3.4 },
      panel: { color: '#7d8288', weave: 'brushed', roughness: 0.26, metalness: 0.9, bump: 0.6, shine: 3.4 },
      well: { color: '#111214', weave: 'grain', roughness: 0.9 },
      knob: { color: '#a4a9af', weave: 'brushed', roughness: 0.3, metalness: 0.85, shine: 3 },
      track: { color: '#050505' },
    },
  },
  carbon: {
    line: '#e6e6e6',
    parts: {
      shell: { color: '#8a8d92', weave: 'carbon', roughness: 0.5, metalness: 0.25, coat: 1, shine: 3 },
      panel: { color: '#1b1c1e', weave: 'grain', roughness: 0.6, coat: 0.8, shine: 2.6 },
      well: { color: '#77797e', weave: 'carbon', roughness: 0.6, metalness: 0.2 },
      knob: { color: '#2c2e31', weave: 'grain', roughness: 0.55, bump: 1 },
      track: { color: '#050505' },
    },
  },
  terminal: {
    line: '#b0e0ff',
    parts: {
      shell: { color: '#ffffff', weave: 'scan', roughness: 0.8 },
      panel: { color: '#0f1b29', weave: 'grain', roughness: 0.8 },
      well: { color: '#ffffff', weave: 'scan', roughness: 0.8 },
      knob: { color: '#1b3046', roughness: 0.7 },
      track: { color: '#04080d' },
    },
  },
  walnut: {
    line: '#f3e6d2',
    parts: {
      shell: { color: '#ffffff', weave: 'wood', roughness: 0.5, bump: 0.8, coat: 1, shine: 2.4 },
      panel: { color: '#191817', weave: 'grain', roughness: 0.6, coat: 0.8, shine: 2.4 },
      well: { color: '#100f0e', weave: 'grain', roughness: 0.9 },
      knob: { color: '#ffffff', weave: 'wood', roughness: 0.45, coat: 0.4 },
      track: { color: '#050505' },
    },
  },
};

// -= Random =-
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// -= Smooth Noise =-
function noise(seed: number): (x: number, y: number, px: number, py: number) => number {
  const next = random(seed);
  const table = Float32Array.from({ length: 4096 }, next);
  const at = (x: number, y: number, px: number, py: number) => table[((((x % px) + px) % px) * 67 + (((y % py) + py) % py) * 131) & 4095];
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y, px, py) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const u = ease(x - ix);
    const v = ease(y - iy);
    const a = at(ix, iy, px, py) * (1 - u) + at(ix + 1, iy, px, py) * u;
    const b = at(ix, iy + 1, px, py) * (1 - u) + at(ix + 1, iy + 1, px, py) * u;
    return a * (1 - v) + b * v;
  };
}

// -= Paint =-
type Shade = (x: number, y: number) => [number, number, number];
const grey = (v: number): [number, number, number] => [v, v, v];

function painter(kind: NonNullable<Look['weave']>): Shade {
  const n = noise(kind.length * 977 + 13);
  const T = TILE;
  if (kind === 'brushed')
    return (x, y) => grey(150 + 60 * n((x / T) * 5, y / 1.6, 5, T / 1.6) + 38 * n((x / T) * 16, y, 16, T));
  if (kind === 'grain') return (x, y) => grey(196 + 59 * n(x / 2.2, y / 2.2, 232, 232));
  if (kind === 'carbon') {
    const cell = 16;
    return (x, y) => {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const warp = (((cx + cy) % 4) + 4) % 4 < 2;
      const across = warp ? (x % cell) / cell : (y % cell) / cell;
      const along = warp ? y : x;
      const round = Math.sin(Math.PI * across);
      const thread = 0.86 + 0.14 * Math.sin(across * Math.PI * 8);
      return grey(((warp ? 34 : 70) + (warp ? 40 : 86) * round + 10 * n(along / 6, across * 6, 85, 85)) * thread);
    };
  }
  if (kind === 'scan')
    return (x, y) => {
      const line = y % 8 < 2 ? 1 : 0;
      const dot = x % 32 < 3 && y % 32 < 3 ? 1 : 0;
      return [8 + line * 9 + dot * 46, 14 + line * 15 + dot * 70, 22 + line * 21 + dot * 86];
    };
  return (x, y) => {
    const bend = 26 * n((x / T) * 3, (y / T) * 2, 3, 2) + 5 * n((x / T) * 9, (y / T) * 5, 9, 5);
    const ring = 0.5 + 0.5 * Math.sin((x / T) * Math.PI * 2 * 7 + bend * 0.62);
    const fibre = n(x / 1.5, y / 46, T / 1.5, Math.ceil(T / 46));
    const pore = n(x / 1.2, y / 18, T / 1.2, Math.ceil(T / 18)) > 0.86 ? 0.72 : 1;
    const v = (0.42 + 0.38 * ring + 0.26 * fibre) * pore;
    return [128 * v, 76 * v, 44 * v];
  };
}

// -= Texture =-
const cache = new Map<string, THREE.CanvasTexture>();

function weave(kind: NonNullable<Look['weave']>, srgb: boolean): THREE.CanvasTexture {
  const id = `${kind} ${srgb}`;
  const found = cache.get(id);
  if (found) return found;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(TILE, TILE);
  const shade = painter(kind);
  for (let y = 0, i = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++, i += 4) {
      const [r, g, b] = shade(x, y);
      image.data.set([r, g, b, 255], i);
    }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  cache.set(id, texture);
  return texture;
}

// -= Material =-
export function material(name: FinishName, part: Part): THREE.Material {
  const look = FINISHES[name].parts[part];
  return new THREE.MeshPhysicalMaterial({
    color: look.color,
    map: look.weave ? weave(look.weave, true) : null,
    bumpMap: look.weave && look.bump ? weave(look.weave, false) : null,
    bumpScale: look.bump ?? 0,
    roughness: look.roughness ?? 0.85,
    metalness: look.metalness ?? 0,
    clearcoat: look.coat ?? 0,
    clearcoatRoughness: look.gloss ?? 0.12,
    envMapIntensity: look.shine ?? 1,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

// -= Even Scale =-
export function evenScale<T extends THREE.BufferGeometry>(geometry: T): T {
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    if (Math.abs(normal.getX(i)) > 0.5) uv.setXY(i, z / UNITS_PER_TILE, y / UNITS_PER_TILE);
    else if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, x / UNITS_PER_TILE, z / UNITS_PER_TILE);
    else uv.setXY(i, x / UNITS_PER_TILE, y / UNITS_PER_TILE);
  }
  return geometry;
}
