import * as THREE from 'three';
import { dress, evenScale, material } from './finish';
import type { Reflection } from './reflect';
import { POWER_ORDER, STATS, SYNC_STEPS, effectivePower, state, type Bank, type Led, type LookSettings, type Power } from './state';
import {
  PALETTE,
  dynamicLabel,
  grilleTexture,
  guideTexture,
  keyTableTexture,
  label,
  iconMesh,
  inked,
  setInk,
  syncFaceTexture,
  type GuideLine,
} from './textures';

// --== TYPES ==--
export type Part = 'slider' | 'reading' | 'pattern' | 'send' | 'receive' | 'connect' | 'key' | 'mute' | 'switch' | 'led';
export type Pressable = 'send' | 'receive' | 'mute' | 'connect';
export type Flash = 'sent' | 'error' | 'crossed' | 'poke';

export interface DeviceModel {
  root: THREE.Group;
  knobPlaneZ: number;
  sliderValueAt(bank: Bank, localY: number): number;
  keyRowAt(localY: number): number;
  powerAt(localY: number): Power;
  press(part: Pressable, hold?: boolean): void;
  release(part: Pressable): void;
  flash(kind: Flash): void;
  setConnectLabel(text: string): void;
  setKeys(yours: string[], theirs: string[], linked: boolean): void;
  setGuide(lines: GuideLine[]): void;
  setLed(led: Led, linked: boolean): void;
  setLastSent(text: string): void;
  setLook(look: LookSettings): void;
  update(dt: number): void;
}

// --== VARIABLES ==--
export const SIZE = { w: 2.4, h: 3.6, d: 1.0 };
export const LED_COLORS: Record<Led, string> = {
  idle: PALETTE.lime,
  incoming: '#ff9a2e',
  outgoing: '#3d8bff',
  crossed: '#ff3b30',
  both: '#b26bff',
};

const FRONT = SIZE.d / 2;
const TOP = SIZE.h / 2;
const LEFT = -SIZE.w / 2;
const PLATE_DEPTH = 0.1;
const PLATE_Z = FRONT + PLATE_DEPTH;
const PLATE = { w: 2.2, h: 1.6, wellW: 2.0, wellH: 1.2 };
const FLOOR_Z = FRONT + 0.012;
const KNOB_DEPTH = 0.06;
const KNOB_Z = FLOOR_Z + 0.004 + KNOB_DEPTH / 2;
const SLIDER_X = [-0.85, -0.425, 0, 0.425, 0.85];
const TRAVEL = 1.0;
const NOTCH = { inner: 0.16, outer: 0.2 };
const BANK_Y: Record<Bank, number> = { them: 0.9, you: -0.9 };
const LED = { x: 0.7, size: 0.8, band: 0.05, cap: 0.05 };
const SIDE_BUTTON = { x: SIZE.w / 2 + 0.05, z: -0.25, h: 1.18 };
const BUTTON_Y = { receive: 0.62, send: -0.62 };
const MUTE_Y = -TOP - 0.01;
const SWITCH_X = 0.9;
const SWITCH_Y: Record<Power, number> = { on: -0.75, low: -1.15, off: -1.55 };
const CONNECT = { x: LEFT - 0.05, y: 1.6 };
const SYNC = { z: [-0.4, -0.2, 0, 0.2, 0.4], y: 1.05, h: 0.69, pad: 0.69 * 0.06 };
const KEY_TABLE = { w: 0.88, h: 1.11, yours: 0.044, theirs: -1.15 };

const LED_DARK = new THREE.Color('#1c1c1c');
const LED_FLASH: Record<Flash, THREE.Color> = {
  sent: new THREE.Color('#ffffff'),
  error: new THREE.Color(LED_COLORS.crossed),
  crossed: new THREE.Color(LED_COLORS.crossed),
  poke: new THREE.Color('#ff7ad9'),
};
const LED_LEVEL: Record<Power, number> = { on: 1, low: 0.3, off: 0 };

const mat = {
  body: material(),
  panel: material(),
  well: material(),
  knob: material(),
  track: material(),
  band: new THREE.MeshBasicMaterial({ color: LED_DARK, toneMapped: false }),
  indicator: new THREE.MeshBasicMaterial({ color: LED_DARK, toneMapped: false }),
  hidden: new THREE.MeshBasicMaterial({ visible: false }),
  line: new THREE.LineBasicMaterial({ color: PALETTE.line }),
  shade: new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.68, depthWrite: false, visible: false }),
  notch: new THREE.LineBasicMaterial({ color: '#9a9a9a' }),
};

// -= Helpers =-
function outlined(mesh: THREE.Mesh): THREE.Mesh {
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), mat.line);
  edges.raycast = () => {};
  mesh.add(edges);
  return mesh;
}

function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  return outlined(new THREE.Mesh(evenScale(new THREE.BoxGeometry(w, h, d)), material));
}

function plane(w: number, h: number, material: THREE.Material, edged = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  if (material instanceof THREE.MeshPhysicalMaterial) evenScale(mesh.geometry);
  return edged ? outlined(mesh) : mesh;
}

// -= Text Shade =-
function shade(w: number, h: number): THREE.Mesh {
  const mesh = plane(w, h, mat.shade, false);
  mesh.raycast = () => {};
  mesh.renderOrder = -1;
  return mesh;
}

function tag<T extends THREE.Object3D>(obj: T, part: Part, extra: Record<string, unknown> = {}): T {
  obj.userData = { part, ...extra };
  return obj;
}

function shortKey(key: string, index: number): string {
  const letters = key.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase();
  return letters || STATS[index];
}

function approach(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

const syncY = (step: number) => SYNC.y - SYNC.h / 2 + SYNC.pad + (step / (SYNC_STEPS - 1)) * (SYNC.h - SYNC.pad * 2);

// -= Plate Frame =-
function plateFrame(y: number): THREE.Group {
  const group = new THREE.Group();
  const rim = (PLATE.w - PLATE.wellW) / 2;
  const band = (PLATE.h - PLATE.wellH) / 2;
  const z = FRONT + PLATE_DEPTH / 2;
  const pieces: [number, number, number, number][] = [
    [PLATE.w, band, 0, y + PLATE.wellH / 2 + band / 2],
    [PLATE.w, band, 0, y - PLATE.wellH / 2 - band / 2],
    [rim, PLATE.wellH, -PLATE.wellW / 2 - rim / 2, y],
    [rim, PLATE.wellH, PLATE.wellW / 2 + rim / 2, y],
  ];
  for (const [w, h, x, py] of pieces) {
    const piece = new THREE.Mesh(evenScale(new THREE.BoxGeometry(w, h, PLATE_DEPTH)), mat.panel);
    piece.position.set(x, py, z);
    group.add(piece);
  }

  const outer = new THREE.EdgesGeometry(new THREE.BoxGeometry(PLATE.w, PLATE.h, PLATE_DEPTH));
  outer.translate(0, y, z);
  const wx = PLATE.wellW / 2;
  const wy = PLATE.wellH / 2;
  const corners = [
    [-wx, -wy],
    [wx, -wy],
    [wx, wy],
    [-wx, wy],
  ];
  const well: number[] = [];
  corners.forEach(([cx, cy], i) => {
    const [nx, ny] = corners[(i + 1) % 4];
    for (const lz of [PLATE_Z, FLOOR_Z]) well.push(cx, y + cy, lz, nx, y + ny, lz);
    well.push(cx, y + cy, PLATE_Z, cx, y + cy, FLOOR_Z);
  });
  const wellGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(well, 3));
  for (const geometry of [outer, wellGeometry]) {
    const lines = new THREE.LineSegments(geometry, mat.line);
    lines.raycast = () => {};
    group.add(lines);
  }
  return group;
}

// -= Slider Bank =-
function buildBank(
  bank: Bank,
  knobs: THREE.Mesh[],
  statLabels: ((text: string) => void)[],
  lastSent: ((text: string) => void)[],
): THREE.Group {
  const group = new THREE.Group();
  const y = BANK_Y[bank];

  group.add(plateFrame(y));

  const floor = plane(PLATE.wellW, PLATE.wellH, mat.well, false);
  floor.position.set(0, y, FLOOR_Z);
  group.add(floor);

  const title = label(bank === 'them' ? 'Them' : 'You', 0.7, 0.16, { italic: true, underline: true, weight: 700 });
  title.position.set(0, y + 0.71, PLATE_Z + 0.002);
  group.add(title);

  if (bank === 'them') {
    const ago = dynamicLabel(0.66, 0.11, 0.75);
    ago.mesh.position.set(0.74, y + 0.71, PLATE_Z + 0.002);
    lastSent.push(ago.set);
    group.add(ago.mesh);
  }

  SLIDER_X.forEach((x, i) => {
    const stat = dynamicLabel(0.4, 0.12, 0.8);
    stat.mesh.position.set(x, y - 0.7, PLATE_Z + 0.002);
    stat.set(STATS[i]);
    statLabels.push(stat.set);
    group.add(stat.mesh);
    if (i === 0) return;
    const dash = label('-', 0.05, 0.12, { scale: 0.8 });
    dash.position.set((x + SLIDER_X[i - 1]) / 2, y - 0.7, PLATE_Z + 0.002);
    group.add(dash);
  });

  const notches: number[] = [];
  for (const x of SLIDER_X) {
    for (let s = 0; s < SYNC_STEPS; s++) {
      const ny = y + (s / (SYNC_STEPS - 1) - 0.5) * TRAVEL;
      notches.push(x - NOTCH.outer, ny, 0, x - NOTCH.inner, ny, 0, x + NOTCH.inner, ny, 0, x + NOTCH.outer, ny, 0);
    }
  }
  const notchGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(notches, 3));
  const notchLines = new THREE.LineSegments(notchGeometry, mat.notch);
  notchLines.position.z = FLOOR_Z + 0.002;
  notchLines.raycast = () => {};
  group.add(notchLines);

  SLIDER_X.forEach((x, i) => {
    const track = plane(0.1, PLATE.wellH, mat.track);
    track.position.set(x, y, FLOOR_Z + 0.001);
    group.add(track);

    const knob = box(0.3, 0.2, KNOB_DEPTH, mat.knob);
    knob.position.set(x, y, KNOB_Z);
    knobs.push(knob);
    group.add(knob);

    const part = bank === 'you' ? 'slider' : 'reading';
    tag(knob, part, { bank, index: i });
    const hit = tag(plane(0.36, 1.2, mat.hidden, false), part, { bank, index: i });
    hit.position.set(x, y, PLATE_Z + 0.003);
    group.add(hit);
  });
  return group;
}

// -= Left Face =-
function buildLeft() {
  const group = new THREE.Group();
  const x = LEFT - 0.002;
  const facing = (obj: THREE.Object3D, z: number, y: number, offset = 0) => {
    obj.rotation.y = -Math.PI / 2;
    obj.position.set(x - offset, y, z);
    group.add(obj);
    return obj;
  };

  const connect = tag(box(0.1, 0.2, 0.8, mat.panel), 'connect');
  connect.position.set(CONNECT.x, CONNECT.y, 0);
  const connectLabel = dynamicLabel(0.8, 0.2);
  connectLabel.mesh.rotation.y = -Math.PI / 2;
  connectLabel.mesh.position.set(-0.052, 0, 0);
  connect.add(connectLabel.mesh);
  group.add(connect);

  const face = inked(new THREE.MeshBasicMaterial({ map: syncFaceTexture(1, SYNC.h, 5, SYNC_STEPS), transparent: true, toneMapped: false }));
  facing(plane(1, SYNC.h, face, false), 0, SYNC.y);

  facing(tag(plane(1, SYNC.h, mat.hidden, false), 'pattern'), 0, SYNC.y, 0.001);
  SYNC.z.forEach((z, i) => {
    const diamond = tag(box(0.04, 0.09, 0.09, mat.body), 'pattern');
    diamond.rotation.x = Math.PI / 4;
    diamond.position.set(LEFT - 0.02, syncY(Number(state.preset[i] ?? 0)), z);
    group.add(diamond);
  });

  const yours = keyTableTexture(KEY_TABLE.w, KEY_TABLE.h, 'Your Key');
  const theirs = keyTableTexture(KEY_TABLE.w, KEY_TABLE.h, 'Their Key');
  const tableMat = (t: THREE.Texture) => inked(new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  facing(tag(plane(KEY_TABLE.w, KEY_TABLE.h, tableMat(yours.texture), false), 'key'), 0, KEY_TABLE.yours);
  facing(plane(KEY_TABLE.w, KEY_TABLE.h, tableMat(theirs.texture), false), 0, KEY_TABLE.theirs);

  for (const y of [KEY_TABLE.yours, KEY_TABLE.theirs]) facing(shade(KEY_TABLE.w, KEY_TABLE.h), 0, y, -0.001);

  return { group, connect, connectLabel, yours, theirs };
}

// -= Back Face =-
function buildBack() {
  const group = new THREE.Group();
  const facing = (obj: THREE.Object3D, x: number, y: number) => {
    obj.rotation.y = Math.PI;
    obj.position.set(x, y, -FRONT - 0.002);
    group.add(obj);
  };

  const guide = guideTexture(2.2);
  facing(plane(2.2, 2.2, new THREE.MeshStandardMaterial({ map: guide.texture, transparent: true, depthWrite: false, roughness: 0.9 })), 0, 0.6);
  const guideShade = shade(2.2, 2.2);
  facing(guideShade, 0, 0.6);
  guideShade.position.z = -FRONT - 0.001;
  facing(label('MerrickBro 2026', 1.6, 0.13, { align: 'right' }), -0.33, -1.69);
  facing(plane(0.4, 1.1, mat.body), SWITCH_X, -1.15);
  facing(tag(plane(0.5, 1.16, mat.hidden, false), 'switch'), SWITCH_X, -1.15);
  facing(iconMesh('power-on', 0.2), SWITCH_X - 0.32, SWITCH_Y.on);
  facing(iconMesh('power-low', 0.2), SWITCH_X - 0.32, SWITCH_Y.low);
  facing(iconMesh('power-off', 0.2), SWITCH_X - 0.32, SWITCH_Y.off);

  const thumb = tag(box(0.4, 0.3, 0.06, mat.panel), 'switch');
  thumb.position.set(SWITCH_X, SWITCH_Y[state.power], -FRONT - 0.03);
  group.add(thumb);
  return { group, thumb, guide };
}

// -= Build =-
export function buildDevice(reflection: Reflection): DeviceModel {
  const root = new THREE.Group();
  reflection.applyTo(root, mat.body, mat.panel, mat.well, mat.knob);
  const knobs: Record<Bank, THREE.Mesh[]> = { them: [], you: [] };

  root.add(box(SIZE.w, SIZE.h, SIZE.d, mat.body));
  const statLabels: Record<Bank, ((text: string) => void)[]> = { them: [], you: [] };
  const lastSent: ((text: string) => void)[] = [];
  root.add(buildBank('them', knobs.them, statLabels.them, lastSent));
  root.add(buildBank('you', knobs.you, statLabels.you, lastSent));

  const band = tag(box(LED.size, LED.band, LED.size, mat.band), 'led');
  band.position.set(LED.x, TOP + LED.band / 2, 0);
  const cap = tag(box(LED.size, LED.cap, LED.size, mat.panel), 'led');
  cap.position.set(LED.x, TOP + LED.band + LED.cap / 2, 0);
  const glow = new THREE.PointLight(LED_COLORS.idle, 0, 2, 2);
  glow.position.set(LED.x, TOP + 0.3, 0.6);
  root.add(band, cap, glow);

  const buttons = {
    receive: tag(box(0.1, SIDE_BUTTON.h, 0.3, mat.panel), 'receive'),
    send: tag(box(0.1, SIDE_BUTTON.h, 0.3, mat.panel), 'send'),
  };
  buttons.receive.position.set(SIDE_BUTTON.x, BUTTON_Y.receive, SIDE_BUTTON.z);
  buttons.send.position.set(SIDE_BUTTON.x, BUTTON_Y.send, SIDE_BUTTON.z);
  root.add(buttons.receive, buttons.send);
  for (const part of ['receive', 'send'] as const) {
    const icon = iconMesh(part, 0.28);
    icon.rotation.y = Math.PI / 2;
    icon.position.set(SIZE.w / 2 + 0.002, BUTTON_Y[part], 0.15);
    root.add(icon);
  }

  const grille = plane(0.8, 0.8, inked(new THREE.MeshStandardMaterial({ map: grilleTexture(0.8), transparent: true, depthWrite: false, roughness: 0.9 })));
  grille.rotation.x = Math.PI / 2;
  grille.position.set(-0.7, -TOP - 0.002, 0);
  root.add(grille);

  const mute = tag(box(0.2, 0.02, 0.8, mat.body), 'mute');
  const indicator = plane(0.1, 0.7, mat.indicator);
  indicator.rotation.x = Math.PI / 2;
  indicator.position.y = -0.011;
  mute.add(indicator);
  mute.position.set(-0.1, MUTE_Y, 0);
  const speaker = iconMesh('speaker', 0.26);
  speaker.rotation.x = Math.PI / 2;
  speaker.position.set(0.24, -TOP - 0.002, 0);
  root.add(speaker);
  root.add(mute);

  const left = buildLeft();
  const back = buildBack();
  root.add(left.group, back.group);

  // --== ANIMATION STATE ==--
  const pressed: Record<Pressable, number> = { send: 0, receive: 0, mute: 0, connect: 0 };
  const color = new THREE.Color();
  let ledColor = new THREE.Color(LED_COLORS.idle);
  let flashLeft = 0;
  let flashKind: Flash = 'sent';
  let linked = false;
  let clock = 0;
  let light = 1;
  let worn = '';

  return {
    root,
    knobPlaneZ: KNOB_Z,

    sliderValueAt(bank, localY) {
      const value = ((localY - BANK_Y[bank]) / TRAVEL + 0.5) * 100;
      return Math.round(THREE.MathUtils.clamp(value, 0, 100));
    },

    keyRowAt(localY) {
      const top = KEY_TABLE.yours + KEY_TABLE.h / 2 - KEY_TABLE.h * 0.18;
      const row = Math.floor((top - localY) / ((KEY_TABLE.h * 0.82) / 5));
      return row >= 0 && row < 5 ? row : -1;
    },

    powerAt(localY) {
      return POWER_ORDER.reduce((best, p) =>
        Math.abs(SWITCH_Y[p] - localY) < Math.abs(SWITCH_Y[best] - localY) ? p : best,
      );
    },

    press(part, hold = false) {
      pressed[part] = hold ? Infinity : 0.14;
    },

    release(part) {
      pressed[part] = 0;
    },

    flash(kind) {
      flashKind = kind;
      flashLeft = kind === 'crossed' ? 3 : kind === 'poke' ? 1.2 : 0.75;
    },

    setConnectLabel(text) {
      left.connectLabel.set(text);
    },

    setKeys(yours, theirs, isLinked) {
      left.yours.draw(yours, true);
      left.theirs.draw(theirs, false);
      statLabels.you.forEach((set, i) => set(shortKey(yours[i], i)));
      statLabels.them.forEach((set, i) => set(shortKey(theirs[i], i)));
      linked = isLinked;
    },

    setGuide(lines) {
      back.guide.draw(lines);
    },

    setLastSent(text) {
      lastSent.forEach((set) => set(text));
    },

    setLook(look) {
      light = look.light;
      if (worn !== look.finish) {
        worn = look.finish;
        dress(mat.body, look.finish, 'shell');
        dress(mat.panel, look.finish, 'panel');
        dress(mat.well, look.finish, 'well');
        dress(mat.knob, look.finish, 'knob');
        dress(mat.track, look.finish, 'track');
      }
      setInk(look.ink);
      mat.line.color.set(look.ink);
    },

    setLed(led, isLinked) {
      ledColor = new THREE.Color(LED_COLORS[led]);
      linked = isLinked;
    },

    update(dt) {
      for (const bank of ['them', 'you'] as Bank[]) {
        knobs[bank].forEach((knob, i) => {
          const target = BANK_Y[bank] + (state[bank][i] / 100 - 0.5) * TRAVEL;
          knob.position.y = approach(knob.position.y, target, bank === 'you' ? 30 : 5, dt);
        });
      }

      for (const part of Object.keys(pressed) as Pressable[]) pressed[part] = Math.max(0, pressed[part] - dt);
      for (const part of ['send', 'receive'] as const) {
        const b = buttons[part];
        b.position.x = approach(b.position.x, SIDE_BUTTON.x - (pressed[part] > 0 ? 0.06 : 0), 40, dt);
      }
      left.connect.position.x = approach(left.connect.position.x, CONNECT.x + (pressed.connect > 0 ? 0.06 : 0), 40, dt);
      mute.position.y = approach(mute.position.y, MUTE_Y + (pressed.mute > 0 ? 0.01 : 0), 40, dt);
      back.thumb.position.y = approach(back.thumb.position.y, SWITCH_Y[state.power], 28, dt);

      mat.shade.visible = reflection.on && state.mirror.dimText;
      clock += dt;
      flashLeft = Math.max(0, flashLeft - dt);
      const steady = flashKind === 'crossed';
      const power = effectivePower();
      const blinking = flashLeft > 0 && power !== 'off' && (steady || flashLeft % 0.3 > 0.15);
      const breathe = linked ? 1 : 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(clock * 2.2));
      const level = (blinking ? 1 : LED_LEVEL[power] * breathe) * light;
      color.copy(blinking ? LED_FLASH[flashKind] : ledColor);
      mat.band.color.copy(LED_DARK).lerp(color, level);
      glow.color.copy(color);
      glow.intensity = level * 1.2;

      const soundOn = !state.muted && power !== 'off';
      mat.indicator.color.copy(LED_DARK).lerp(new THREE.Color(PALETTE.lime), soundOn ? LED_LEVEL[power] * light : 0);
    },
  };
}
