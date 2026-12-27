import * as THREE from 'three';

// --== TYPES ==--
export interface AmbientSample {
  r: number;
  g: number;
  b: number;
  luminance: number;
  vivid: boolean;
  image?: number[] | null;
}

export interface AmbientRig {
  setSample(sample: AmbientSample): void;
  update(dt: number, level: number): void;
}

// --== VARIABLES ==--
const DARK_BELOW = 0.18;
const LIGHT_ABOVE = 0.26;
const FADE_RATE = 2.2;
const DARK_LAMP = 2.2;
const SCREEN_LIGHT = { base: 1.2, perLuminance: 2.4 };
const FILL_SHARE = 0.6;
const WHITE = new THREE.Color('#ffffff');

// -= Approach =-
const approach = (current: number, target: number, dt: number) => current + (target - current) * (1 - Math.exp(-FADE_RATE * dt));

// -= Create =-
export function createAmbient(scene: THREE.Scene): AmbientRig {
  const key = new THREE.DirectionalLight('#ffffff', 0);
  key.position.set(0, 0.6, 6);
  const fills = [-1, 1].map((side) => {
    const light = new THREE.PointLight('#ffffff', 0, 7, 1.2);
    light.position.set(side * 1.9, 0.4, 2.6);
    return light;
  });
  scene.add(key, ...fills);

  const target = new THREE.Color('#ffffff');
  const color = new THREE.Color('#ffffff');
  let dark = true;
  let luminance = 0;
  let seen = false;
  let strength = 0;

  return {
    setSample(sample) {
      seen = true;
      luminance = sample.luminance;
      if (dark && luminance > LIGHT_ABOVE) dark = false;
      if (!dark && luminance < DARK_BELOW) dark = true;
      if (dark || !sample.vivid) target.copy(WHITE);
      else target.setRGB(sample.r, sample.g, sample.b, THREE.SRGBColorSpace);
    },

    update(dt, level) {
      const goal = !seen || level <= 0 ? 0 : level * (dark ? DARK_LAMP : SCREEN_LIGHT.base + SCREEN_LIGHT.perLuminance * luminance);
      strength = approach(strength, goal, dt);
      color.lerp(target, 1 - Math.exp(-FADE_RATE * dt));

      key.color.copy(color);
      key.intensity = strength;
      for (const fill of fills) {
        fill.color.copy(color);
        fill.intensity = strength * FILL_SHARE * (dark ? 0.5 : 1);
      }
    },
  };
}
