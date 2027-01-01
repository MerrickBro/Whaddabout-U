import { invoke, isTauri } from '@tauri-apps/api/core';
import { currentMonitor, cursorPosition, getCurrentWindow, primaryMonitor } from '@tauri-apps/api/window';
import type { Side, Slide } from './device/state';

// --== VARIABLES ==--
export const DEVICE_SCREEN_RATIO = 0.48;
export const DEVICE_FILL = 0.8;

const TAB = { w: 20, h: 64 };
const TAB_RAISE = 0.3;
const DEFAULT_LIFT = 12;
const DRAG_THRESHOLD = 6;
const STAGE_ASPECT = 0.72;
const SLIDE_MS: Record<Slide, number> = { slow: 900, normal: 420, fast: 180 };
const POP_W = 372;
const POP_TUCK = 0.08;
const POP_GAP = 8;
const POLL_MS = 40;

export interface Placement {
  side: Side;
  lift: number | null;
}

export interface Fit {
  size: number;
  slide: Slide;
}

export interface Drawer {
  readonly open: boolean;
  readonly visible: boolean;
  fit(next: Fit): void;
  toggle(): Promise<void>;
  collapse(): Promise<void>;
  span(popped: boolean): { x: number; w: number };
}

interface Screen {
  height: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type HitTest = (clientX: number, clientY: number) => boolean;

// -= Helpers =-
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// -= Screen =-
async function readScreen(): Promise<Screen> {
  if (!isTauri()) return { height: window.innerHeight, left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  const monitor = (await currentMonitor()) ?? (await primaryMonitor());
  if (!monitor) return { height: 1080, left: 0, top: 0, right: 1920, bottom: 1040 };
  const sf = monitor.scaleFactor;
  const area = monitor.workArea;
  return {
    height: monitor.size.height / sf,
    left: area.position.x / sf,
    top: area.position.y / sf,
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
function freeDrawer(app: HTMLElement, mobile: boolean): Drawer {
  document.documentElement.classList.add(mobile ? 'mobile' : 'free');
  app.classList.add('open');
  if (isTauri()) void getCurrentWindow().show().catch(() => {});
  return { open: true, visible: true, fit: () => {}, toggle: async () => {}, collapse: async () => {}, span: () => ({ x: 0, w: window.innerWidth }) };
}

// -= Create =-
export async function createDrawer(
  app: HTMLElement,
  tab: HTMLButtonElement,
  hitsDevice: HitTest,
  placement: Placement,
  onPlace: (placement: Placement) => void,
  start: Fit,
  mode: 'docked' | 'free' | 'mobile' = 'docked',
): Promise<Drawer> {
  if (mode !== 'docked') return freeDrawer(app, mode === 'mobile');
  const root = document.documentElement.style;
  const scene = app.querySelector('#scene')!;
  let open = false;
  let visible = false;
  let moveId = 0;

  // -= Layout =-
  const screen = await readScreen();
  let size = 0;
  let slideMs = 0;
  let deviceW = 0;
  let w = 0;
  let h = 0;
  let maxLift = 0;

  // -= Measure =-
  function measure(next: Fit): void {
    size = next.size;
    slideMs = SLIDE_MS[next.slide];
    const stageH = Math.round(Math.min((screen.height * DEVICE_SCREEN_RATIO * size) / DEVICE_FILL, screen.bottom - screen.top));
    const stageW = Math.round(stageH * STAGE_ASPECT);
    const tabBottom = Math.round(stageH * TAB_RAISE - TAB.h / 2);
    deviceW = stageW + TAB.w;
    const tuck = Math.round(stageW * POP_TUCK);
    const popW = Math.min(POP_W, screen.right - screen.left - deviceW + tuck - POP_GAP);
    w = deviceW + popW - tuck + POP_GAP;
    h = Math.max(stageH, tabBottom + TAB.h);
    maxLift = Math.max(0, screen.bottom - screen.top - h);
    root.setProperty('--tab-bottom', `${tabBottom}px`);
    root.setProperty('--slide-ms', `${slideMs}ms`);
    root.setProperty('--pop-w', `${popW}px`);
    root.setProperty('--pop-tuck', `${tuck}px`);
    root.setProperty('--stage-w', `${stageW}px`);
    root.setProperty('--stage-h', `${stageH}px`);
  }

  measure(start);
  root.setProperty('--tab-w', `${TAB.w}px`);
  root.setProperty('--tab-h', `${TAB.h}px`);

  let side = placement.side;
  let lift = clamp(placement.lift ?? DEFAULT_LIFT, 0, maxLift);
  let drag: { startY: number; startLift: number; moved: boolean } | null = null;
  let suppressClick = false;
  let placing = false;

  // -= Frame =-
  const frameX = () => Math.round(side === 'left' ? screen.left : screen.right - w);
  const frameY = () => Math.round(screen.bottom - lift - h);

  // -= Place =-
  function place(): void {
    app.classList.toggle('left', side === 'left');
    if (!isTauri()) {
      app.style.bottom = `${lift}px`;
      return;
    }
    if (placing) return;
    placing = true;
    requestAnimationFrame(() => {
      placing = false;
      void invoke('move_to', { x: frameX(), y: frameY() });
    });
  }

  // -= Fit =-
  function fit(next: Fit): void {
    const resized = next.size !== size;
    if (!resized && SLIDE_MS[next.slide] === slideMs) return;
    measure(next);
    if (!resized) return;
    lift = clamp(placement.lift ?? DEFAULT_LIFT, 0, maxLift);
    if (isTauri()) void invoke('set_frame', { x: frameX(), y: frameY(), w, h });
    else place();
  }

  // -= Solid Areas =-
  const isSolid: HitTest = (x, y) => {
    if (drag) return true;
    const r = tab.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    return open && hitsDevice(x, y);
  };

  // -= Slide =-
  async function setOpen(next: boolean): Promise<void> {
    if (open === next) return;
    const id = ++moveId;
    open = next;
    if (!visible) {
      visible = true;
      await nextFrame(); // Render the first WebGL frame before revealing it.
      if (id !== moveId) return;
    }
    app.classList.add('sliding');
    app.classList.toggle('open', open);
    tab.setAttribute('aria-expanded', String(open));
    tab.setAttribute('aria-label', open ? 'Collapse device' : 'Open device');

    // A reversal cancels the previous transition. Only the latest move can stop rendering.
    await Promise.allSettled(scene.getAnimations().map((animation) => animation.finished));
    if (id !== moveId) return;
    app.classList.remove('sliding');
    visible = open;
  }

  const toggle = () => setOpen(!open);
  const collapse = () => setOpen(false);

  // --== TAB DRAG ==--
  const sideAt = (e: PointerEvent): Side => {
    const x = isTauri() ? e.screenX : e.clientX;
    const mid = isTauri() ? (screen.left + screen.right) / 2 : window.innerWidth / 2;
    return x < mid ? 'left' : 'right';
  };

  tab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    tab.setPointerCapture(e.pointerId);
    drag = { startY: e.screenY, startLift: lift, moved: false };
  });

  tab.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = e.screenY - drag.startY;
    if (!drag.moved && Math.abs(dy) < DRAG_THRESHOLD && sideAt(e) === side) return;
    drag.moved = true;
    lift = clamp(drag.startLift - dy, 0, maxLift);
    side = sideAt(e);
    place();
  });

  const endDrag = () => {
    if (drag?.moved) {
      suppressClick = true;
      placement = { side, lift };
      onPlace(placement);
    }
    drag = null;
  };
  tab.addEventListener('pointerup', endDrag);
  tab.addEventListener('pointercancel', endDrag);

  tab.addEventListener('click', () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    void toggle();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') void collapse();
  });

  app.classList.toggle('left', side === 'left');
  if (isTauri()) {
    await invoke('set_frame', { x: frameX(), y: frameY(), w, h });
    clickThrough(isSolid);
    await getCurrentWindow().show();
  } else {
    place();
  }

  return {
    get open() {
      return open;
    },
    get visible() {
      return visible;
    },
    fit,
    toggle,
    collapse,
    span: (popped) => (popped ? { x: 0, w } : { x: side === 'left' ? 0 : w - deviceW, w: deviceW }),
  };
}
