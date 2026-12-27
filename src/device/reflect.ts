import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// --== TYPES ==--
export interface Reflection {
  show(rgb: number[]): void;
  clear(): void;
  update(dt: number): void;
}

// --== VARIABLES ==--
const PIXELS = { w: 64, h: 36 };
const SCREEN = { w: 2.5, h: 2.5, x: -2.75, y: 2.7, z: 2.1, glow: 6 };
const SHEET = { w: 30, h: 16 };
const STEP_S = 0.12;
const STEP_SHARE = 0.4;
const SETTLED = 1.5;
const DIMMEST = 24;
const BRIGHTEST = 225;

// -= Studio =-
function studio(x: number, y: number): number {
  const u = x / (PIXELS.w - 1);
  const v = y / (PIXELS.h - 1);
  const across = u + v * 0.35 - 0.86;
  const band = (at: number, width: number) => Math.exp(-(((across - at) / width) ** 2));
  return 40 + 190 * band(0, 0.07) + 110 * band(0.17, 0.025) + 40 * (1 - v);
}

// -= Create =-
export function createReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Reflection {
  const size = PIXELS.w * PIXELS.h;
  const now = new Float32Array(size * 4);
  const goal = new Float32Array(size * 4);
  const pixels = new Uint8Array(size * 4).fill(255);
  const texture = new THREE.DataTexture(pixels, PIXELS.w, PIXELS.h);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.repeat.set(SHEET.w / SCREEN.w, SHEET.h / SCREEN.h);
  texture.offset.set(0.5 - (SHEET.w / 2 + SCREEN.x) / SCREEN.w, 0.5 - (SHEET.h / 2 + SCREEN.y) / SCREEN.h);

  const room = new RoomEnvironment();
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(SHEET.w, SHEET.h),
    new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color().setScalar(SCREEN.glow), side: THREE.DoubleSide, toneMapped: false }),
  );
  screen.position.z = SCREEN.z;
  room.add(screen);

  const pmrem = new THREE.PMREMGenerator(renderer);
  let target: THREE.WebGLRenderTarget | null = null;
  let live = false;
  let moving = false;
  let wait = 0;

  // -= Bake =-
  function bake(): void {
    const next = pmrem.fromScene(room, 0);
    scene.environment = next.texture;
    target?.dispose();
    target = next;
  }

  // -= Aim =-
  function aim(level: (x: number, y: number, channel: number) => number): void {
    for (let y = 0; y < PIXELS.h; y++)
      for (let x = 0; x < PIXELS.w; x++)
        for (let c = 0; c < 3; c++) goal[((PIXELS.h - 1 - y) * PIXELS.w + x) * 4 + c] = DIMMEST + (level(x, y, c) / 255) * (BRIGHTEST - DIMMEST);
    moving = true;
  }

  aim(studio);
  now.set(goal);
  pixels.forEach((_, i) => i % 4 < 3 && (pixels[i] = now[i]));
  texture.needsUpdate = true;
  bake();

  return {
    show(rgb) {
      if (rgb.length !== size * 3) return;
      live = true;
      aim((x, y, c) => rgb[(y * PIXELS.w + x) * 3 + c]);
    },

    clear() {
      if (!live) return;
      live = false;
      aim(studio);
    },

    update(dt) {
      wait -= dt;
      if (!moving || wait > 0) return;
      wait = STEP_S;
      let gap = 0;
      for (let i = 0; i < now.length; i++) {
        if (i % 4 === 3) continue;
        now[i] += (goal[i] - now[i]) * STEP_SHARE;
        gap = Math.max(gap, Math.abs(goal[i] - now[i]));
        pixels[i] = now[i];
      }
      moving = gap > SETTLED;
      texture.needsUpdate = true;
      bake();
    },
  };
}
