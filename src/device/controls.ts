import * as THREE from 'three';
import type { DeviceModel, Part } from './model';
import { POWER_ORDER, commit, state, type Bank } from './state';

// --== VARIABLES ==--
const HOME = { yaw: -0.38, pitch: 0.16 };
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
  syncChanged(): void;
  connectDown(): void;
  connectUp(): void;
  describeConnect(): string;
}

export interface Controls {
  update(dt: number): void;
  home(): void;
  hits(clientX: number, clientY: number): boolean;
}

// -= Attach =-
export function attachControls(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  model: DeviceModel,
  actions: DeviceActions,
  isActive: () => boolean,
): Controls {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const inverse = new THREE.Matrix4();
  const view = { yaw: HOME.yaw, pitch: HOME.pitch, vYaw: 0, vPitch: 0, homing: false };
  let drag: { mode: 'rotate' | 'slider' | 'sync' | 'connect'; bank?: Bank; index?: number; x: number; y: number; t: number } | null = null;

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
  }

  // -= Sync Drag =-
  function dragSync(e: PointerEvent): void {
    if (drag?.index === undefined) return;
    const ray = localRay(e);
    if (Math.abs(ray.direction.x) < 0.08) return;
    const t = (model.syncPlaneX - ray.origin.x) / ray.direction.x;
    const step = model.syncValueAt(ray.origin.y + ray.direction.y * t);
    if (step === state.sync[drag.index]) return;
    state.sync[drag.index] = step;
    actions.syncChanged();
  }

  // -= Actions =-
  function act(hit: Hit): void {
    if (hit.part === 'send') actions.send();
    if (hit.part === 'receive') actions.receive();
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

  // -= Tooltip =-
  function describe(hit: Hit | null): string {
    if (hit?.part === 'switch') return `Power: ${state.power === 'low' ? 'Low power' : state.power === 'on' ? 'On' : 'Off'}`;
    if (hit?.part === 'mute') return state.muted ? 'Sound off' : 'Sound on';
    if (hit?.part === 'send') return 'Send your moods';
    if (hit?.part === 'receive') return "Receive your partner's moods";
    if (hit?.part === 'connect') return actions.describeConnect();
    if (hit?.part === 'sync') return 'Sync knob: set to your partner\'s pattern';
    if (hit?.part === 'key') return 'Click a row to name that slider';
    return '';
  }

  // --== EVENTS ==--
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    const hit = pick(e);
    view.homing = false;
    if (hit?.part === 'slider') {
      drag = { mode: 'slider', bank: hit.data.bank as Bank, index: hit.data.index as number, x: e.clientX, y: e.clientY, t: e.timeStamp };
      dragSlider(e);
    } else if (hit?.part === 'sync') {
      drag = { mode: 'sync', index: hit.data.index as number, x: e.clientX, y: e.clientY, t: e.timeStamp };
      dragSync(e);
    } else if (hit?.part === 'connect') {
      drag = { mode: 'connect', x: e.clientX, y: e.clientY, t: e.timeStamp };
      actions.connectDown();
    } else if (hit?.part) {
      act(hit);
    } else {
      drag = { mode: 'rotate', x: e.clientX, y: e.clientY, t: e.timeStamp };
      view.vYaw = view.vPitch = 0;
    }
    canvas.style.cursor = drag ? 'grabbing' : 'pointer';
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag) {
      const hit = pick(e);
      canvas.style.cursor = hit?.part ? 'pointer' : 'grab';
      canvas.title = describe(hit);
      return;
    }
    if (drag.mode === 'slider') return dragSlider(e);
    if (drag.mode === 'sync') return dragSync(e);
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
    if (drag.mode === 'slider' || drag.mode === 'sync') commit();
    if (drag.mode === 'connect') actions.connectUp();
    if (drag.mode === 'rotate' && e.timeStamp - drag.t > 80) view.vYaw = view.vPitch = 0;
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
    if (e.key === 'Enter' || e.key === 's' || e.key === 'S') actions.send();
    if (e.key === 'r' || e.key === 'R') actions.receive();
    if (e.key === 'Home' || e.key === '0') home();
  });

  // -= Home =-
  function home(): void {
    view.yaw = Math.atan2(Math.sin(view.yaw), Math.cos(view.yaw));
    view.vYaw = view.vPitch = 0;
    view.homing = true;
  }

  // -= Update =-
  function update(dt: number): void {
    if (view.homing) {
      const k = 1 - Math.exp(-8 * dt);
      view.yaw += (HOME.yaw - view.yaw) * k;
      view.pitch += (HOME.pitch - view.pitch) * k;
      if (Math.abs(HOME.yaw - view.yaw) + Math.abs(HOME.pitch - view.pitch) < 1e-3) view.homing = false;
    } else if (!drag) {
      view.yaw += view.vYaw * dt;
      view.pitch = THREE.MathUtils.clamp(view.pitch + view.vPitch * dt, -PITCH_LIMIT, PITCH_LIMIT);
      const decay = Math.exp(-INERTIA_DECAY * dt);
      view.vYaw *= decay;
      view.vPitch *= decay;
    }
    model.root.rotation.set(view.pitch, view.yaw, 0);
  }

  return { update, home, hits };
}
