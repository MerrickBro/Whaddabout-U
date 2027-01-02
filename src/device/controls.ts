import * as THREE from 'three';
import type { DeviceModel, Part } from './model';
import { POWER_ORDER, STATS, commit, state, type Angle, type Bank } from './state';

// --== VARIABLES ==--
const DESKTOP_HOME = { yaw: -0.38, pitch: 0.16 };
const QUARTER = Math.PI / 2;
const SWIPE_MIN = 0.3;
const ROTATE_SPEED = 0.009;
const PITCH_LIMIT = Math.PI / 2;
const INERTIA_DECAY = 5;

interface Hit {
  part: Part | null;
  data: Record<string, unknown>;
  local: THREE.Vector3;
}

export interface DeviceActions {
  send(): void;
  receive(): void;
  editKey(row: number): void;
  poke(): void;
  connectDown(): void;
  connectUp(): void;
  describeConnect(): string;
}

export interface ControlOptions {
  home?: Angle;
  busy?(): boolean;
  snapFaces?: boolean;
  hint?(text: string): void;
}

export interface Controls {
  readonly face: number;
  readonly angle: Angle;
  update(dt: number): void;
  home(): void;
  showFace(face: number): void;
  hits(clientX: number, clientY: number): boolean;
}

// -= Attach =-
export function attachControls(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  model: DeviceModel,
  actions: DeviceActions,
  isActive: () => boolean,
  options: ControlOptions = {},
): Controls {
  const rest = () => options.home ?? state.motion.rest ?? DESKTOP_HOME;
  const HOME = rest();
  let still = 0;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const inverse = new THREE.Matrix4();
  const view = { yaw: HOME.yaw, pitch: HOME.pitch, vYaw: 0, vPitch: 0, target: null as { yaw: number; pitch: number } | null };
  let drag: { mode: 'rotate' | 'slider' | 'connect'; bank?: Bank; index?: number; x: number; y: number; t: number; startYaw?: number } | null = null;

  // -= Ray =-
  function aim(e: { clientX: number; clientY: number }): void {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  }

  // -= Hits =-
  function hits(clientX: number, clientY: number): boolean {
    if (drag) return true;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    aim({ clientX, clientY });
    return raycaster.intersectObject(model.root, true).length > 0;
  }

  // -= Pick =-
  function pick(e: PointerEvent | MouseEvent): Hit | null {
    aim(e);
    const first = raycaster.intersectObject(model.root, true)[0];
    if (!first) return null;
    let obj: THREE.Object3D | null = first.object;
    while (obj && !obj.userData.part) obj = obj.parent;
    return {
      part: (obj?.userData.part as Part) ?? null,
      data: obj?.userData ?? {},
      local: model.root.worldToLocal(first.point.clone()),
    };
  }

  // -= Local Ray =-
  function localRay(e: PointerEvent): THREE.Ray {
    aim(e);
    return raycaster.ray.clone().applyMatrix4(inverse.copy(model.root.matrixWorld).invert());
  }

  // -= Slider Drag =-
  function dragSlider(e: PointerEvent): void {
    if (!drag?.bank || drag.index === undefined) return;
    const ray = localRay(e);
    if (Math.abs(ray.direction.z) < 0.08) return;
    const t = (model.knobPlaneZ - ray.origin.z) / ray.direction.z;
    state[drag.bank][drag.index] = model.sliderValueAt(drag.bank, ray.origin.y + ray.direction.y * t);
    options.hint?.(readout(drag.bank, drag.index));
  }


  // -= Actions =-
  function act(hit: Hit): void {
    if (hit.part === 'send') actions.send();
    if (hit.part === 'receive') actions.receive();
    if (hit.part === 'led') actions.poke();
    if (hit.part === 'key') {
      const row = model.keyRowAt(hit.local.y);
      if (row >= 0) actions.editKey(row);
    }
    if (hit.part === 'mute') {
      model.press('mute');
      state.muted = !state.muted;
      commit();
    }
    if (hit.part === 'switch') {
      const chosen = model.powerAt(hit.local.y);
      state.power = chosen === state.power ? POWER_ORDER[(POWER_ORDER.indexOf(chosen) + 1) % POWER_ORDER.length] : chosen;
      commit();
    }
  }

  // -= Readout =-
  function readout(bank: Bank, i: number): string {
    const name = (bank === 'you' ? state.yourKey : state.theirKey)[i] || STATS[i];
    return `${bank === 'you' ? 'You' : 'Them'} - ${name}: ${state[bank][i]}`;
  }

  // -= Tooltip =-
  function describe(hit: Hit | null): string {
    if (hit?.part === 'switch') return `Power: ${state.power === 'low' ? 'Low power' : state.power === 'on' ? 'On' : 'Off'}`;
    if (hit?.part === 'mute') return state.muted ? 'Sound off' : 'Sound on';
    if (hit?.part === 'slider' || hit?.part === 'reading') return readout(hit.data.bank as Bank, hit.data.index as number);
    if (hit?.part === 'led') return 'Tap to poke your partner';
    if (hit?.part === 'send') return 'Send your moods';
    if (hit?.part === 'receive') return "Receive your partner's moods";
    if (hit?.part === 'connect') return actions.describeConnect();
    if (hit?.part === 'pattern') return "This device's pattern: your partner sets their You sliders to match it";
    if (hit?.part === 'key') return 'Click a row to name that slider';
    return '';
  }

  // --== EVENTS ==--
  for (const type of ['pointerdown', 'pointermove', 'keydown']) window.addEventListener(type, () => (still = 0));
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    const hit = pick(e);
    if (hit?.part === 'reading' || hit?.part === 'slider') options.hint?.(describe(hit));
    view.target = null;
    if (hit?.part === 'slider') {
      drag = { mode: 'slider', bank: hit.data.bank as Bank, index: hit.data.index as number, x: e.clientX, y: e.clientY, t: e.timeStamp };
      dragSlider(e);
    } else if (hit?.part === 'connect') {
      drag = { mode: 'connect', x: e.clientX, y: e.clientY, t: e.timeStamp };
      actions.connectDown();
    } else if (hit?.part && hit.part !== 'pattern' && hit.part !== 'reading') {
      act(hit);
    } else {
      drag = { mode: 'rotate', x: e.clientX, y: e.clientY, t: e.timeStamp, startYaw: view.yaw };
      view.vYaw = view.vPitch = 0;
    }
    canvas.style.cursor = drag ? 'grabbing' : 'pointer';
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag) {
      const hit = pick(e);
      canvas.style.cursor = hit?.part && hit.part !== 'reading' && hit.part !== 'pattern' ? 'pointer' : 'grab';
      canvas.title = describe(hit);
      return;
    }
    if (drag.mode === 'slider') return dragSlider(e);
    if (drag.mode === 'connect') return;
    const dYaw = (e.clientX - drag.x) * ROTATE_SPEED;
    const dPitch = (e.clientY - drag.y) * ROTATE_SPEED;
    const dt = Math.max((e.timeStamp - drag.t) / 1000, 1 / 240);
    view.yaw += dYaw;
    view.pitch = THREE.MathUtils.clamp(view.pitch + dPitch, -PITCH_LIMIT, PITCH_LIMIT);
    view.vYaw = dYaw / dt;
    view.vPitch = dPitch / dt;
    Object.assign(drag, { x: e.clientX, y: e.clientY, t: e.timeStamp });
  });

  const release = (e: PointerEvent) => {
    if (!drag) return;
    if (drag.mode === 'slider') commit();
    if (drag.mode === 'connect') actions.connectUp();
    if (drag.mode === 'rotate' && e.timeStamp - drag.t > 80) view.vYaw = view.vPitch = 0;
    if (drag.mode === 'rotate' && options.snapFaces) {
      const start = Math.round((drag.startYaw ?? view.yaw) / QUARTER);
      const delta = view.yaw - (drag.startYaw ?? view.yaw);
      const step = Math.abs(delta) < SWIPE_MIN ? 0 : Math.sign(delta);
      view.vYaw = view.vPitch = 0;
      view.target = { yaw: (start + step) * QUARTER, pitch: rest().pitch };
    }
    drag = null;
    canvas.style.cursor = 'grab';
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  canvas.addEventListener('dblclick', (e) => {
    if (!pick(e)?.part) home();
  });

  window.addEventListener('keydown', (e) => {
    if (!isActive() || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key === 'Enter' || e.key === 's' || e.key === 'S') actions.send();
    if (e.key === 'r' || e.key === 'R') actions.receive();
    if (e.key === 'Home' || e.key === '0') home();
  });

  // -= Nearest Turn =-
  const nearest = (yaw: number) => yaw + 2 * Math.PI * Math.round((view.yaw - yaw) / (2 * Math.PI));

  // -= Home =-
  function home(): void {
    view.vYaw = view.vPitch = 0;
    const { yaw, pitch } = rest();
    view.target = { yaw: nearest(yaw), pitch };
  }

  // -= Show Face =-
  function showFace(face: number): void {
    view.vYaw = view.vPitch = 0;
    view.target = { yaw: nearest(-face * QUARTER), pitch: rest().pitch };
  }

  // -= Update =-
  function update(dt: number): void {
    const wait = options.home ? 0 : state.motion.returnAfter;
    still = drag || options.busy?.() ? 0 : still + dt;
    if (wait && still > wait) {
      still = 0;
      home();
    }
    if (view.target) {
      const k = 1 - Math.exp(-8 * dt);
      view.yaw += (view.target.yaw - view.yaw) * k;
      view.pitch += (view.target.pitch - view.pitch) * k;
      if (Math.abs(view.target.yaw - view.yaw) + Math.abs(view.target.pitch - view.pitch) < 1e-3) view.target = null;
    } else if (!drag) {
      view.yaw += view.vYaw * dt;
      view.pitch = THREE.MathUtils.clamp(view.pitch + view.vPitch * dt, -PITCH_LIMIT, PITCH_LIMIT);
      const decay = Math.exp(-INERTIA_DECAY * dt);
      view.vYaw *= decay;
      view.vPitch *= decay;
    }
    model.root.rotation.set(view.pitch, view.yaw, 0);
  }

  return {
    get face() {
      return (((Math.round(-view.yaw / QUARTER)) % 4) + 4) % 4;
    },
    get angle() {
      return { yaw: view.yaw - 2 * Math.PI * Math.round(view.yaw / (2 * Math.PI)), pitch: view.pitch };
    },
    update,
    home,
    showFace,
    hits,
  };
}
