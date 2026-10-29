import './style.css';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { doubleBeep, primeAudio } from './audio';
import { attachControls, type Controls, type DeviceActions } from './device/controls';
import { buildDevice } from './device/model';
import { createStage } from './device/scene';
import { SELF, cleanValues, commit, loadState, state, subscribe } from './device/state';
import { createDrawer, DEVICE_FILL } from './drawer';
import { createLink, type Link } from './link/link';
import { createPairingPanel } from './pairing';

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

// -= Info Lines =-
function infoLines(link: Link): string[] {
  if (link.status === 'unpaired') return ['Not connected', 'CLICK TO PAIR'];
  if (link.status === 'waiting') return ['Pair code', link.code ?? ''];
  return [link.online ? 'Connected' : 'Offline', link.code ?? ''];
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

  const link = createLink(SELF);
  const pairing = createPairingPanel(document.getElementById('stage')!, link);
  let controls: Controls | null = null;
  const hits = (x: number, y: number) => pairing.contains(x, y) || (controls?.hits(x, y) ?? false);
  const drawer = await createDrawer(app, tab, hits, !IS_PARTNER);

  const actions: DeviceActions = {
    update() {
      device.press('update');
      if (state.power === 'off') return;
      if (link.status === 'unpaired') {
        device.flash('error');
        pairing.open();
        return;
      }
      state.unread = false;
      commit();
      void link.send([...state.you]).then((ok) => device.flash(ok ? 'sent' : 'error'));
    },
    acknowledge() {
      if (!state.unread) return;
      state.unread = false;
      commit();
    },
    pair() {
      pairing.open();
    },
  };
  controls = attachControls(canvas, stage.camera, device, actions, () => drawer.open);

  link.onUpdate(({ values, at }) => {
    const clean = cleanValues(values);
    if (!clean || at === state.themAt || state.power === 'off') return;
    state.them = clean;
    state.themAt = at;
    state.unread = true;
    commit();
    if (state.power === 'on' && !state.muted) doubleBeep();
  });

  const syncLink = () => {
    device.setLinked(link.status === 'paired' && link.online);
    device.setInfo(infoLines(link));
    pairing.render();
  };
  link.onChange(syncLink);
  syncLink();

  const syncState = () => {
    app.classList.toggle('unread', state.unread && state.power !== 'off');
    link.setActive(state.power !== 'off');
  };
  subscribe(syncState);
  syncState();

  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, primeAudio, { capture: true });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'q') quit();
  });
  tab.addEventListener('click', () => pairing.close());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') pairing.close();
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
