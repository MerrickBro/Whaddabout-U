import { invoke, isTauri } from '@tauri-apps/api/core';
import { currentMonitor, getCurrentWindow, primaryMonitor } from '@tauri-apps/api/window';

// --== VARIABLES ==--
export const DEVICE_SCREEN_RATIO = 0.4;
export const DEVICE_FILL = 0.8;

const TAB = { w: 26, h: 96 };
const EDGE_GAP = 12;
const STAGE_ASPECT = 0.72;
const SLIDE_MS = 420;

export interface Drawer {
  readonly open: boolean;
  readonly visible: boolean;
  toggle(): Promise<void>;
  collapse(): Promise<void>;
}

interface Screen {
  height: number;
  right: number;
  bottom: number;
}

// -= Helpers =-
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

// -= Screen =-
async function readScreen(): Promise<Screen> {
  if (!isTauri()) return { height: window.innerHeight, right: window.innerWidth, bottom: window.innerHeight };
  const monitor = (await currentMonitor()) ?? (await primaryMonitor());
  if (!monitor) return { height: 1080, right: 1920, bottom: 1040 };
  const sf = monitor.scaleFactor;
  const area = monitor.workArea;
  return {
    height: monitor.size.height / sf,
    right: (area.position.x + area.size.width) / sf,
    bottom: (area.position.y + area.size.height) / sf,
  };
}

// -= Free Window =-
function freeDrawer(app: HTMLElement): Drawer {
  document.documentElement.classList.add('free');
  app.classList.add('open');
  return { open: true, visible: true, toggle: async () => {}, collapse: async () => {} };
}

// -= Create =-
export async function createDrawer(app: HTMLElement, tab: HTMLButtonElement, docked = true): Promise<Drawer> {
  if (!docked) return freeDrawer(app);
  const root = document.documentElement.style;
  let open = false;
  let visible = false;
  let busy = false;
  let size = { w: TAB.w, h: TAB.h };

  root.setProperty('--tab-w', `${TAB.w}px`);
  root.setProperty('--tab-h', `${TAB.h}px`);
  root.setProperty('--slide-ms', `${SLIDE_MS}ms`);

  // -= Layout =-
  async function layout(): Promise<Screen> {
    const screen = await readScreen();
    const stageH = Math.round((screen.height * DEVICE_SCREEN_RATIO) / DEVICE_FILL);
    const stageW = Math.round(stageH * STAGE_ASPECT);
    root.setProperty('--stage-w', `${stageW}px`);
    root.setProperty('--stage-h', `${stageH}px`);
    size = { w: stageW + TAB.w, h: Math.max(stageH, TAB.h) };
    return screen;
  }

  // -= Window Frame =-
  async function frame(expanded: boolean, screen: Screen): Promise<void> {
    if (!isTauri()) return;
    const w = expanded ? size.w : TAB.w;
    const h = expanded ? size.h : TAB.h;
    const x = Math.round(screen.right - EDGE_GAP - w);
    const y = Math.round(screen.bottom - EDGE_GAP - h);
    await invoke('set_frame', { x, y, w, h });
  }

  // -= Expand =-
  async function expand(): Promise<void> {
    await frame(true, await layout());
    visible = true;
    await nextFrame();
    app.classList.add('open');
    tab.setAttribute('aria-label', 'Collapse device');
    open = true;
  }

  // -= Collapse =-
  async function collapse(): Promise<void> {
    if (!open || busy) return;
    busy = true;
    open = false;
    app.classList.remove('open');
    tab.setAttribute('aria-label', 'Open device');
    await wait(SLIDE_MS);
    visible = false;
    await frame(false, await readScreen());
    busy = false;
  }

  // -= Toggle =-
  async function toggle(): Promise<void> {
    if (busy) return;
    if (open) return collapse();
    busy = true;
    await expand();
    busy = false;
  }

  tab.addEventListener('click', () => void toggle());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') void collapse();
  });

  await frame(false, await layout());
  if (isTauri()) await getCurrentWindow().show();

  return {
    get open() {
      return open;
    },
    get visible() {
      return visible;
    },
    toggle,
    collapse,
  };
}
