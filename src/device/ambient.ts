import * as THREE from 'three';
import { SIZE } from './model';

// --== TYPES ==--
export interface AmbientSample {
  r: number;
  g: number;
  b: number;
  luminance: number;
  vivid: boolean;
}

export interface AmbientRig {
  setSample(sample: AmbientSample): void;
  update(dt: number, level: number): void;
}

// --== VARIABLES ==--
const DARK_BELOW = 0.18;
const LIGHT_ABOVE = 0.26;
const FADE_RATE = 2.2;
const HALO = { w: SIZE.w * 1.46, h: SIZE.h * 1.36, z: -1.2, vivid: 1, neutral: 0.5, lift: 0.3 };
const RIM = { x: SIZE.w / 2 + 0.45, z: -0.6, intensity: 16 };
const FRONT_LIGHT = 2.4;

const WHITE = new THREE.Color('#ffffff');

// -= Glow Texture =-
function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.82, 'rgba(255,255,255,0.4)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// -= Approach =-
const approach = (current: number, target: number, dt: number) => current + (target - current) * (1 - Math.exp(-FADE_RATE * dt));

// -= Create =-
export function createAmbient(scene: THREE.Scene): AmbientRig {
  const haloMaterial = new THREE.MeshBasicMaterial({
    map: glowTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(HALO.w, HALO.h), haloMaterial);
  halo.position.z = HALO.z;
  halo.raycast = () => {};
  halo.renderOrder = -1;

  const rims = [-1, 1].map((side) => {
    const light = new THREE.PointLight('#ffffff', 0, 5, 1.2);
    light.position.set(side * RIM.x, 0, RIM.z);
    return light;
  });
  const front = new THREE.DirectionalLight('#ffffff', 0);
  front.position.set(0, 0.8, 6);
  scene.add(halo, ...rims, front);

  const target = new THREE.Color('#ffffff');
  const color = new THREE.Color('#ffffff');
  let dark = true;
  let vivid = false;
  let seen = false;
  let haloLevel = 0;
  let frontLevel = 0;

  return {
    setSample(sample) {
      seen = true;
      if (dark && sample.luminance > LIGHT_ABOVE) dark = false;
      if (!dark && sample.luminance < DARK_BELOW) dark = true;
      if (!dark && sample.vivid) vivid = true;
      if (!sample.vivid) vivid = false;
      target.setRGB(sample.r, sample.g, sample.b, THREE.SRGBColorSpace);
    },

    update(dt, level) {
      const on = seen && level > 0;
      const haloTarget = on && !dark ? level * (vivid ? HALO.vivid : HALO.neutral) : 0;
      const frontTarget = on && dark ? level * FRONT_LIGHT : 0;
      haloLevel = approach(haloLevel, haloTarget, dt);
      frontLevel = approach(frontLevel, frontTarget, dt);
      color.lerp(target, 1 - Math.exp(-FADE_RATE * dt));

      haloMaterial.color.copy(color).lerp(WHITE, HALO.lift);
      haloMaterial.opacity = haloLevel;
      halo.visible = haloLevel > 0.005;
      for (const rim of rims) {
        rim.color.copy(color);
        rim.intensity = haloLevel * RIM.intensity;
      }
      front.intensity = frontLevel;
    },
  };
}
