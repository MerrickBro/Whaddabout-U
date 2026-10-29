import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { POWER_ORDER, STATS, state, type Bank, type Power } from './state';
import { grilleTexture, infoTexture, label } from './textures';

// --== TYPES ==--
export type Part = 'slider' | 'update' | 'mute' | 'switch';

export interface DeviceModel {
  root: THREE.Group;
  knobPlaneZ: number;
  sliderValueAt(bank: Bank, localY: number): number;
  powerAt(localY: number): Power;
  press(part: 'update' | 'mute'): void;
  flash(): void;
  update(dt: number): void;
}

// --== VARIABLES ==--
export const SIZE = { w: 2.4, h: 3.6, d: 1.0 };

const FRONT = SIZE.d / 2;
const PLATE_Z = FRONT + 0.06;
const KNOB_Z = PLATE_Z + 0.06;
const SLIDER_X = [-0.85, -0.425, 0, 0.425, 0.85];
const TRAVEL = 1.0;
const BANK_Y: Record<Bank, number> = { them: 0.9, you: -0.9 };
const SWITCH_X = 0.9;
const SWITCH_Y: Record<Power, number> = { on: -0.76, low: -1.15, off: -1.54 };
const UPDATE_X = SIZE.w / 2 + 0.03;
const MUTE_Y = -SIZE.h / 2 - 0.02;

const LED_IDLE = new THREE.Color('#9dff5c');
const LED_SENT = new THREE.Color('#ffffff');
const LED_MUTE_ON = new THREE.Color('#9dff5c');
const LED_LEVEL: Record<Power, number> = { on: 1.6, low: 0.35, off: 0 };

const mat = {
  shell: new THREE.MeshStandardMaterial({ color: '#e7e1d6', roughness: 0.48, metalness: 0 }),
  plate: new THREE.MeshStandardMaterial({ color: '#2c2d32', roughness: 0.62 }),
  recess: new THREE.MeshStandardMaterial({ color: '#1b1c20', roughness: 0.8 }),
  track: new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.9 }),
  knobThem: new THREE.MeshStandardMaterial({ color: '#9fd3ff', roughness: 0.35 }),
  knobYou: new THREE.MeshStandardMaterial({ color: '#c6f59a', roughness: 0.35 }),
  button: new THREE.MeshStandardMaterial({ color: '#2c2d32', roughness: 0.45 }),
  led: new THREE.MeshStandardMaterial({ color: '#3a4036', roughness: 0.2, emissive: '#000000' }),
  muteLed: new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.3, emissive: '#000000' }),
};

// -= Helpers =-
function rounded(w: number, h: number, d: number, r: number, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), material);
}

function plane(w: number, h: number, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
}

function tag<T extends THREE.Object3D>(obj: T, part: Part, extra: Record<string, unknown> = {}): T {
  obj.userData = { part, ...extra };
  return obj;
}

function approach(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

// -= Slider Bank =-
function buildBank(bank: Bank, knobs: THREE.Mesh[]): THREE.Group {
  const group = new THREE.Group();
  const y = BANK_Y[bank];

  const plate = rounded(2.2, 1.6, 0.08, 0.03, mat.plate);
  plate.position.set(0, y, PLATE_Z - 0.04);
  group.add(plate);

  const recess = plane(2.0, 1.2, mat.recess);
  recess.position.set(0, y, PLATE_Z + 0.001);
  group.add(recess);

  const title = label(bank === 'them' ? 'Them' : 'You', 1.2, 0.2, { italic: true, underline: true, weight: 800 });
  title.position.set(0, y + 0.7, PLATE_Z + 0.002);
  group.add(title);

  SLIDER_X.forEach((x, i) => {
    const track = plane(0.08, 1.12, mat.track);
    track.position.set(x, y, PLATE_Z + 0.002);
    group.add(track);

    const knob = rounded(0.3, 0.2, 0.12, 0.035, bank === 'you' ? mat.knobYou : mat.knobThem);
    knob.position.set(x, y, KNOB_Z);
    if (bank === 'you') tag(knob, 'slider', { bank, index: i });
    knobs.push(knob);
    group.add(knob);

    if (bank === 'you') {
      const hit = tag(plane(0.36, 1.2, new THREE.MeshBasicMaterial({ visible: false })), 'slider', { bank, index: i });
      hit.position.set(x, y, PLATE_Z + 0.003);
      group.add(hit);
    }

    const stat = label(STATS[i], 0.42, 0.14, { color: '#a9abb3', weight: 600 });
    stat.position.set(x, y - 0.7, PLATE_Z + 0.002);
    group.add(stat);
  });
  return group;
}

// -= Back Face =-
function buildBack(): { group: THREE.Group; thumb: THREE.Mesh } {
  const group = new THREE.Group();
  const z = -FRONT - 0.002;
  const facing = (obj: THREE.Object3D, x: number, y: number) => {
    obj.rotation.y = Math.PI;
    obj.position.set(x, y, z);
    group.add(obj);
  };

  const sticker = plane(2.2, 2.2, new THREE.MeshStandardMaterial({ map: infoTexture(2.2, 2.2), roughness: 0.8 }));
  facing(sticker, 0, 0.6);

  facing(label('MerrickBro 2026', 1.8, 0.16, { color: '#6d6a63', weight: 500, align: 'right' }), -0.3, -1.7);

  facing(plane(0.42, 1.12, mat.track), SWITCH_X, -1.15);
  for (const power of POWER_ORDER) {
    const text = label(power.toUpperCase(), 0.5, 0.15, { color: '#3b3c41', weight: 700, align: 'left' });
    facing(text, SWITCH_X - 0.5, SWITCH_Y[power]);
  }
  facing(tag(plane(1.0, 1.16, new THREE.MeshBasicMaterial({ visible: false })), 'switch'), SWITCH_X - 0.29, -1.15);

  const thumb = tag(rounded(0.36, 0.3, 0.1, 0.03, mat.button), 'switch');
  thumb.position.set(SWITCH_X, SWITCH_Y[state.power], -FRONT - 0.04);
  group.add(thumb);
  return { group, thumb };
}

// -= Build =-
export function buildDevice(): DeviceModel {
  const root = new THREE.Group();
  const knobs: Record<Bank, THREE.Mesh[]> = { them: [], you: [] };

  root.add(rounded(SIZE.w, SIZE.h, SIZE.d, 0.1, mat.shell));
  root.add(buildBank('them', knobs.them));
  root.add(buildBank('you', knobs.you));

  const led = rounded(0.8, 0.14, 0.8, 0.05, mat.led);
  led.position.set(0.7, SIZE.h / 2 + 0.02, 0);
  root.add(led);
  const glow = new THREE.PointLight(LED_IDLE, 0, 2.5, 2);
  glow.position.set(0.7, SIZE.h / 2 + 0.35, 0);
  root.add(glow);

  const update = tag(rounded(0.14, 1.4, 0.3, 0.05, mat.button), 'update');
  update.position.set(UPDATE_X, 0, -0.25);
  root.add(update);

  const grille = plane(0.8, 0.8, new THREE.MeshStandardMaterial({ map: grilleTexture(0.8), roughness: 0.9 }));
  grille.rotation.x = Math.PI / 2;
  grille.position.set(-0.7, -SIZE.h / 2 - 0.002, 0);
  root.add(grille);

  const mute = tag(new THREE.Group(), 'mute');
  mute.add(tag(rounded(0.2, 0.1, 0.8, 0.03, mat.button), 'mute'));
  const muteLed = tag(plane(0.08, 0.68, mat.muteLed), 'mute');
  muteLed.rotation.x = Math.PI / 2;
  muteLed.position.y = -0.051;
  mute.add(muteLed);
  mute.position.set(-0.1, MUTE_Y, 0);
  root.add(mute);

  const back = buildBack();
  root.add(back.group);

  // --== ANIMATION STATE ==--
  const pressed = { update: 0, mute: 0 };
  let flashLeft = 0;
  const ledColor = new THREE.Color();

  return {
    root,
    knobPlaneZ: KNOB_Z,

    sliderValueAt(bank, localY) {
      const value = ((localY - BANK_Y[bank]) / TRAVEL + 0.5) * 100;
      return Math.round(THREE.MathUtils.clamp(value, 0, 100));
    },

    powerAt(localY) {
      return POWER_ORDER.reduce((best, p) =>
        Math.abs(SWITCH_Y[p] - localY) < Math.abs(SWITCH_Y[best] - localY) ? p : best,
      );
    },

    press(part) {
      pressed[part] = 0.14;
    },

    flash() {
      flashLeft = 0.75;
    },

    update(dt) {
      for (const bank of ['them', 'you'] as Bank[]) {
        knobs[bank].forEach((knob, i) => {
          const target = BANK_Y[bank] + (state[bank][i] / 100 - 0.5) * TRAVEL;
          knob.position.y = approach(knob.position.y, target, bank === 'you' ? 30 : 6, dt);
        });
      }

      pressed.update = Math.max(0, pressed.update - dt);
      pressed.mute = Math.max(0, pressed.mute - dt);
      update.position.x = approach(update.position.x, UPDATE_X - (pressed.update > 0 ? 0.05 : 0), 40, dt);
      mute.position.y = approach(mute.position.y, MUTE_Y + (pressed.mute > 0 ? 0.04 : 0), 40, dt);
      back.thumb.position.y = approach(back.thumb.position.y, SWITCH_Y[state.power], 28, dt);

      flashLeft = Math.max(0, flashLeft - dt);
      const blinking = flashLeft > 0 && state.power !== 'off' && flashLeft % 0.3 > 0.15;
      const level = blinking ? 2.2 : LED_LEVEL[state.power];
      ledColor.copy(blinking ? LED_SENT : LED_IDLE);
      mat.led.emissive.copy(ledColor).multiplyScalar(level);
      glow.color.copy(ledColor);
      glow.intensity = level * 1.5;

      const muteLit = !state.muted && state.power !== 'off';
      mat.muteLed.emissive.copy(LED_MUTE_ON).multiplyScalar(muteLit ? LED_LEVEL[state.power] : 0);
    },
  };
}
