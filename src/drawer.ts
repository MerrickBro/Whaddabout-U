import { invoke, isTauri } from '@tauri-apps/api/core';
import { currentMonitor, cursorPosition, getCurrentWindow, primaryMonitor } from '@tauri-apps/api/window';

// --== VARIABLES ==--
export const DEVICE_SCREEN_RATIO = 0.48;
export const DEVICE_FILL = 0.8;

const TAB = { w: 26, h: 96 };
const TAB_RAISE = 0.3;
const EDGE_GAP = { right: 0, bottom: 12 };
const STAGE_ASPECT = 0.72;
const SLIDE_MS = 420;
const POLL_MS = 40;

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

type HitTest = (clientX: number, clientY: number) => boolean;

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

// -= Click Through =-
function clickThrough(isSolid: HitTest): void {
  const win = getCurrentWindow();
  let ignoring = false;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const [cursor, origin, sf] = await Promise.all([cursorPosition(), win.innerPosition(), win.scaleFactor()]);
      const solid = isSolid((cursor.x - origin.x) / sf, (cursor.y - origin.y) / sf);
      if (solid === ignoring) {
        ignoring = !solid;
        await win.setIgnoreCursorEvents(ignoring);
      }
    } finally {
      busy = false;
    }
  }, POLL_MS);
}

// -= Free Window =-
function freeDrawer(app: HTMLElement): Drawer {
  document.documentElement.classList.add('free');
  app.classList.add('open');
  return { open: true, visible: true, toggle: async () => {}, collapse: async () => {} };
}

// -= Create =-
export async function createDrawer(
  app: HTMLElement,
  tab: HTMLButtonElement,
  hitsDevice: HitTest,
  docked = true,
): Promise<Drawer> {
  if (!docked) return freeDrawer(app);
  const root = document.documentElement.style;
  let open = false;
  let visible = false;
  let busy = false;

  // -= Layout =-
  const screen = await readScreen();
  const stageH = Math.round((screen.height * DEVICE_SCREEN_RATIO) / DEVICE_FILL);
  const stageW = Math.round(stageH * STAGE_ASPECT);
  const tabBottom = Math.round(stageH * TAB_RAISE - TAB.h / 2);
  root.setProperty('--tab-w', `${TAB.w}px`);
  root.setProperty('--tab-h', `${TAB.h}px`);
  root.setProperty('--tab-bottom', `${tabBottom}px`);
  root.setProperty('--slide-ms', `${SLIDE_MS}ms`);
  root.setProperty('--stage-w', `${stageW}px`);
  root.setProperty('--stage-h', `${stageH}px`);

  // -= Solid Areas =-
  const isSolid: HitTest = (x, y) => {
    const r = tab.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    return open && hitsDevice(x, y);
  };

  // -= Toggle =-
  async function toggle(): Promise<void> {
    if (busy) return;
    if (open) return collapse();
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
    busy = false;
  }

  tab.addEventListener('click', () => void toggle());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') void collapse();
  });

  if (isTauri()) {
    const w = stageW + TAB.w;
    const h = Math.max(stageH, tabBottom + TAB.h);
    await invoke('set_frame', {
      x: Math.round(screen.right - EDGE_GAP.right - w),
      y: Math.round(screen.bottom - EDGE_GAP.bottom - h),
      w,
      h,
    });
    clickThrough(isSolid);
    await getCurrentWindow().show();
  }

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
