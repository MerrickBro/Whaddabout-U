import * as THREE from 'three';
import { POWER_ORDER, STATS, state, type Bank, type Power } from './state';
import { PALETTE, grilleTexture, infoTexture, label } from './textures';

// --== TYPES ==--
export type Part = 'slider' | 'update' | 'mute' | 'switch' | 'led' | 'info';
export type Flash = 'sent' | 'error';

export interface DeviceModel {
  root: THREE.Group;
  knobPlaneZ: number;
  sliderValueAt(bank: Bank, localY: number): number;
  powerAt(localY: number): Power;
  press(part: 'update' | 'mute'): void;
  flash(kind: Flash): void;
  setInfo(lines: string[]): void;
  setLinked(linked: boolean): void;
  update(dt: number): void;
}

// --== VARIABLES ==--
export const SIZE = { w: 2.4, h: 3.6, d: 1.0 };

const FRONT = SIZE.d / 2;
const TOP = SIZE.h / 2;
const PLATE_DEPTH = 0.1;
const PLATE_Z = FRONT + PLATE_DEPTH;
const KNOB_DEPTH = 0.08;
const KNOB_Z = PLATE_Z + 0.004 + KNOB_DEPTH / 2;
const SLIDER_X = [-0.85, -0.425, 0, 0.425, 0.85];
const TRAVEL = 1.0;
const BANK_Y: Record<Bank, number> = { them: 0.9, you: -0.9 };
const LED = { x: 0.7, size: 0.8, band: 0.05, cap: 0.05 };
const UPDATE = { x: SIZE.w / 2 + 0.05, z: -0.25 };
const MUTE_Y = -TOP - 0.01;
const SWITCH_X = 0.9;
const SWITCH_Y: Record<Power, number> = { on: -0.75, low: -1.15, off: -1.55 };

const LED_IDLE = new THREE.Color(PALETTE.lime);
const LED_UNREAD = new THREE.Color('#ff9a2e');
const LED_FLASH: Record<Flash, THREE.Color> = { sent: new THREE.Color('#ffffff'), error: new THREE.Color('#ff3b30') };
const LED_DARK = new THREE.Color('#1c1c1c');
const LED_LEVEL: Record<Power, number> = { on: 1, low: 0.3, off: 0 };

const surface = (color: string) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

const mat = {
  body: surface(PALETTE.body),
  panel: surface(PALETTE.panel),
  track: surface(PALETTE.track),
  band: new THREE.MeshBasicMaterial({ color: LED_DARK, toneMapped: false }),
  indicator: new THREE.MeshBasicMaterial({ color: LED_DARK, toneMapped: false }),
  hidden: new THREE.MeshBasicMaterial({ visible: false }),
  line: new THREE.LineBasicMaterial({ color: PALETTE.line }),
};

// -= Helpers =-
function outlined(mesh: THREE.Mesh): THREE.Mesh {
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), mat.line);
  edges.raycast = () => {};
  mesh.add(edges);
  return mesh;
}

function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  return outlined(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material));
}

function plane(w: number, h: number, material: THREE.Material, edged = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  return edged ? outlined(mesh) : mesh;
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

  const plate = box(2.2, 1.6, PLATE_DEPTH, mat.panel);
  plate.position.set(0, y, FRONT + PLATE_DEPTH / 2);
  group.add(plate);

  const area = plane(2.0, 1.2, mat.body);
  area.position.set(0, y, PLATE_Z + 0.001);
  group.add(area);

  const title = label(bank === 'them' ? 'Them' : 'You', 1.2, 0.16, { italic: true, underline: true, weight: 700 });
  title.position.set(0, y + 0.71, PLATE_Z + 0.002);
  group.add(title);

  const stats = label(STATS.join(' - '), 2.1, 0.12, { scale: 0.8 });
  stats.position.set(0, y - 0.7, PLATE_Z + 0.002);
  group.add(stats);

  SLIDER_X.forEach((x, i) => {
    const track = plane(0.1, 1.2, mat.track);
    track.position.set(x, y, PLATE_Z + 0.002);
    group.add(track);

    const knob = box(0.3, 0.2, KNOB_DEPTH, mat.body);
    knob.position.set(x, y, KNOB_Z);
    knobs.push(knob);
    group.add(knob);

    if (bank === 'you') {
      tag(knob, 'slider', { bank, index: i });
      const hit = tag(plane(0.36, 1.2, mat.hidden, false), 'slider', { bank, index: i });
      hit.position.set(x, y, PLATE_Z + 0.003);
      group.add(hit);
    }
  });
  return group;
}

// -= Back Face =-
function buildBack(): { group: THREE.Group; thumb: THREE.Mesh; info: (lines: string[]) => void } {
  const group = new THREE.Group();
  const facing = (obj: THREE.Object3D, x: number, y: number) => {
    obj.rotation.y = Math.PI;
    obj.position.set(x, y, -FRONT - 0.002);
    group.add(obj);
  };

  const info = infoTexture(2.2);
  facing(tag(plane(2.2, 2.2, new THREE.MeshStandardMaterial({ map: info.texture, roughness: 0.9 })), 'info'), 0, 0.6);
  facing(label('MerrickBro 2026', 1.6, 0.13, { align: 'right' }), -0.33, -1.69);
  facing(plane(0.4, 1.1, mat.body), SWITCH_X, -1.15);
  facing(tag(plane(0.5, 1.16, mat.hidden, false), 'switch'), SWITCH_X, -1.15);

  const thumb = tag(box(0.4, 0.3, 0.06, mat.panel), 'switch');
  thumb.position.set(SWITCH_X, SWITCH_Y[state.power], -FRONT - 0.03);
  group.add(thumb);
  return { group, thumb, info: info.draw };
}

// -= Build =-
export function buildDevice(): DeviceModel {
  const root = new THREE.Group();
  const knobs: Record<Bank, THREE.Mesh[]> = { them: [], you: [] };

  root.add(box(SIZE.w, SIZE.h, SIZE.d, mat.body));
  root.add(buildBank('them', knobs.them));
  root.add(buildBank('you', knobs.you));

  const band = tag(box(LED.size, LED.band, LED.size, mat.band), 'led');
  band.position.set(LED.x, TOP + LED.band / 2, 0);
  const cap = tag(box(LED.size, LED.cap, LED.size, mat.panel), 'led');
  cap.position.set(LED.x, TOP + LED.band + LED.cap / 2, 0);
  const glow = new THREE.PointLight(LED_IDLE, 0, 2, 2);
  glow.position.set(LED.x, TOP + 0.3, 0.6);
  root.add(band, cap, glow);

  const update = tag(box(0.1, 1.4, 0.3, mat.panel), 'update');
  update.position.set(UPDATE.x, 0, UPDATE.z);
  root.add(update);

  const grille = plane(0.8, 0.8, new THREE.MeshStandardMaterial({ map: grilleTexture(0.8), roughness: 0.9 }));
  grille.rotation.x = Math.PI / 2;
  grille.position.set(-0.7, -TOP - 0.002, 0);
  root.add(grille);

  const mute = tag(box(0.2, 0.02, 0.8, mat.body), 'mute');
  const indicator = plane(0.1, 0.7, mat.indicator);
  indicator.rotation.x = Math.PI / 2;
  indicator.position.y = -0.011;
  mute.add(indicator);
  mute.position.set(-0.1, MUTE_Y, 0);
  root.add(mute);

  const back = buildBack();
  root.add(back.group);

  // --== ANIMATION STATE ==--
  const pressed = { update: 0, mute: 0 };
  const color = new THREE.Color();
  let flashLeft = 0;
  let flashKind: Flash = 'sent';
  let linked = false;
  let clock = 0;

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

    flash(kind) {
      flashKind = kind;
      flashLeft = 0.75;
    },

    setInfo(lines) {
      back.info(lines);
    },

    setLinked(next) {
      linked = next;
    },

    update(dt) {
      for (const bank of ['them', 'you'] as Bank[]) {
        knobs[bank].forEach((knob, i) => {
          const target = BANK_Y[bank] + (state[bank][i] / 100 - 0.5) * TRAVEL;
          knob.position.y = approach(knob.position.y, target, bank === 'you' ? 30 : 5, dt);
        });
      }

      pressed.update = Math.max(0, pressed.update - dt);
      pressed.mute = Math.max(0, pressed.mute - dt);
      update.position.x = approach(update.position.x, UPDATE.x - (pressed.update > 0 ? 0.06 : 0), 40, dt);
      mute.position.y = approach(mute.position.y, MUTE_Y + (pressed.mute > 0 ? 0.01 : 0), 40, dt);
      back.thumb.position.y = approach(back.thumb.position.y, SWITCH_Y[state.power], 28, dt);

      flashLeft = Math.max(0, flashLeft - dt);
      const blinking = flashLeft > 0 && state.power !== 'off' && flashLeft % 0.3 > 0.15;
      clock += dt;
      const breathe = linked ? 1 : 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(clock * 2.2));
      const level = blinking ? 1 : LED_LEVEL[state.power] * breathe;
      color.copy(blinking ? LED_FLASH[flashKind] : state.unread ? LED_UNREAD : LED_IDLE);
      mat.band.color.copy(LED_DARK).lerp(color, level);
      glow.color.copy(color);
      glow.intensity = level * 1.2;

      const soundOn = !state.muted && state.power !== 'off';
      mat.indicator.color.copy(LED_DARK).lerp(LED_IDLE, soundOn ? LED_LEVEL[state.power] : 0);
    },
  };
}
