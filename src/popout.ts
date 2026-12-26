import type { Panel } from './panel';

// --== TYPES ==--
export interface Tab {
  id: string;
  label: string;
  fill(host: HTMLElement): void;
}

export interface Popout extends Panel {
  openTabs(title: string, tabs: Tab[], start: string, onPick: (id: string) => void): void;
}

// -= Create =-
export function createPopout(host: HTMLElement, id: string): Popout {
  const dock = document.createElement('div');
  dock.className = 'pop-dock';
  const panel = document.createElement('div');
  panel.id = id;
  panel.className = 'panel pop';
  panel.inert = true;
  panel.setAttribute('role', 'dialog');
  const close = document.createElement('button');
  close.className = 'close';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  const heading = document.createElement('h2');
  heading.id = `${id}-title`;
  panel.setAttribute('aria-labelledby', heading.id);
  const bar = document.createElement('div');
  bar.className = 'tabs';
  bar.setAttribute('role', 'tablist');
  const fit = document.createElement('div');
  fit.className = 'fit';
  const body = document.createElement('div');
  body.id = `${id}-body`;
  fit.append(body);
  panel.append(close, heading, bar, fit);
  dock.append(panel);
  host.append(dock);
  let shown = false;

  // -= Fit To Content =-
  const resize = () => (fit.style.height = `${body.offsetHeight}px`);
  new ResizeObserver(resize).observe(body);

  // -= Show =-
  function show(title: string): void {
    heading.textContent = title;
    shown = true;
    panel.inert = false;
    panel.classList.add('shown');
  }

  // -= Hide =-
  function hide(): void {
    shown = false;
    panel.inert = true;
    panel.classList.remove('shown');
  }
  close.addEventListener('click', hide);
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      hide();
    }
  });

  return {
    get visible() {
      return shown;
    },
    body,
    open(title) {
      bar.replaceChildren();
      body.replaceChildren();
      show(title);
      return body;
    },
    openTabs(title, tabs, start, onPick) {
      // -= Pick =-
      const pick = (index: number, focus: boolean) => {
        buttons.forEach((b, i) => {
          b.setAttribute('aria-selected', String(i === index));
          b.tabIndex = i === index ? 0 : -1;
        });
        const page = document.createElement('div');
        page.className = 'page';
        tabs[index].fill(page);
        body.replaceChildren(page);
        body.setAttribute('aria-labelledby', buttons[index].id);
        fit.scrollTop = 0;
        if (focus) buttons[index].focus({ preventScroll: true });
        onPick(tabs[index].id);
      };
      const buttons = tabs.map((tab, i) => {
        const b = document.createElement('button');
        b.id = `${id}-tab-${tab.id}`;
        b.textContent = tab.label;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', body.id);
        b.addEventListener('click', () => pick(i, false));
        return b;
      });
      bar.onkeydown = (e) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        const now = buttons.findIndex((b) => b.getAttribute('aria-selected') === 'true');
        pick((now + step + tabs.length) % tabs.length, true);
      };
      body.setAttribute('role', 'tabpanel');
      bar.replaceChildren(...buttons);
      show(title);
      pick(Math.max(0, tabs.findIndex((t) => t.id === start)), true);
      resize();
    },
    close: hide,
    contains(x, y) {
      if (!shown) return false;
      const r = panel.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
  };
}
