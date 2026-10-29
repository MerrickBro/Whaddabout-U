import './style.css';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { doubleBeep, primeAudio } from './audio';
import { attachControls, type Controls, type DeviceActions } from './device/controls';
import { buildDevice } from './device/model';
import { createStage } from './device/scene';
import { SELF, cleanValues, commit, loadState, state, subscribe } from './device/state';
import { createDrawer, DEVICE_FILL } from './drawer';
import { createLocalLink } from './link/local';

// --== VARIABLES ==--
const app = document.getElementById('app')!;
const tab = document.getElementById('tab') as HTMLButtonElement;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const IS_PARTNER = SELF === 'b';

// -= Partner Window =-
async function openPartner(): Promise<void> {
  if (!isTauri()) {
    window.open('/?as=b', 'whaddabout-partner', 'width=420,height=600');
    return;
  }
  const existing = await WebviewWindow.getByLabel('partner');
  if (existing) return existing.setFocus();
  new WebviewWindow('partner', { url: 'index.html?as=b', title: 'Whaddabout-U (partner)', width: 420, height: 600 });
}

// -= Quit =-
function quit(): void {
  if (isTauri()) void invoke('quit');
}

// -= Main =-
async function main(): Promise<void> {
  loadState();
  const stage = createStage(canvas, DEVICE_FILL);
  const device = buildDevice();
  stage.scene.add(device.root);

  const link = createLocalLink(SELF);
  let controls: Controls | null = null;
  const drawer = await createDrawer(app, tab, (x, y) => controls?.hits(x, y) ?? false, !IS_PARTNER);

  const actions: DeviceActions = {
    update() {
      device.press('update');
      if (state.power === 'off') return;
      device.flash();
      state.unread = false;
      commit();
      void link.send([...state.you]);
    },
    acknowledge() {
      if (!state.unread) return;
      state.unread = false;
      commit();
    },
  };
  controls = attachControls(canvas, stage.camera, device, actions, () => drawer.open);

  link.onUpdate((msg) => {
    const values = cleanValues(msg.values);
    if (!values || state.power === 'off') return;
    state.them = values;
    state.unread = true;
    commit();
    if (state.power === 'on' && !state.muted) doubleBeep();
  });

  const syncTab = () => app.classList.toggle('unread', state.unread && state.power !== 'off');
  subscribe(syncTab);
  syncTab();

  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, primeAudio, { capture: true });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'q') quit();
  });
  tab.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    quit();
  });
  if (import.meta.env.DEV && !IS_PARTNER) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p') void openPartner();
    });
  }

  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (drawer.visible) {
      controls?.update(dt);
      device.update(dt);
      stage.render();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void main();
