// --== TYPES ==--
export interface Panel {
  readonly visible: boolean;
  readonly body: HTMLElement;
  open(title: string): HTMLElement;
  close(): void;
  contains(clientX: number, clientY: number): boolean;
}

// -= Create =-
export function createPanel(host: HTMLElement, id: string, onClose?: () => void): Panel {
  const panel = document.createElement('div');
  panel.id = id;
  panel.className = 'panel wide';
  panel.hidden = true;
  const close = document.createElement('button');
  close.className = 'close';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  const heading = document.createElement('h2');
  const body = document.createElement('div');
  panel.append(close, heading, body);
  host.appendChild(panel);

  // -= Close =-
  function hide(): void {
    panel.hidden = true;
    onClose?.();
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
      return !panel.hidden;
    },
    body,
    open(title) {
      heading.textContent = title;
      body.replaceChildren();
      panel.hidden = false;
      return body;
    },
    close: hide,
    contains(x, y) {
      if (panel.hidden) return false;
      const r = panel.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
  };
}
