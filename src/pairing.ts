import type { Link } from './link/link';

// --== TYPES ==--
export interface PairingPanel {
  readonly visible: boolean;
  open(): void;
  close(): void;
  render(): void;
  contains(clientX: number, clientY: number): boolean;
}

// -= Create =-
export function createPairingPanel(host: HTMLElement, link: Link): PairingPanel {
  const panel = document.createElement('div');
  panel.id = 'pairing';
  panel.hidden = true;
  host.appendChild(panel);

  let busy = false;
  let error = '';
  let confirmLeave = false;
  let draft = '';

  // -= Run =-
  async function run(task: () => Promise<void>): Promise<void> {
    busy = true;
    error = '';
    render();
    try {
      await task();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    busy = false;
    confirmLeave = false;
    render();
  }

  // -= Body =-
  function body(): string {
    if (link.status === 'unpaired') {
      return `
        <h2>Connect</h2>
        <p>Create a code and send it to your partner, or type in the code they sent you.</p>
        <button data-act="create">Create a pair code</button>
        <div class="or">or</div>
        <div class="row">
          <input data-input maxlength="6" placeholder="CODE" spellcheck="false" autocomplete="off" />
          <button data-act="join">Join</button>
        </div>`;
    }
    const leave = confirmLeave ? 'Click again to confirm' : link.status === 'paired' ? 'Disconnect' : 'Cancel';
    if (link.status === 'waiting') {
      return `
        <h2>Your pair code</h2>
        <div class="code">${link.code}</div>
        <button data-act="copy">Copy code</button>
        <p>Send this code to your partner. When they join, this will change to Connected.</p>
        <button data-act="leave" class="quiet">${leave}</button>`;
    }
    return `
      <h2>Connected</h2>
      <p>You are paired with your partner${link.online ? '' : ', but the server cannot be reached right now'}.</p>
      <div class="code small">${link.code}</div>
      <button data-act="leave" class="quiet">${leave}</button>`;
  }

  // -= Render =-
  function render(): void {
    if (panel.hidden) return;
    panel.innerHTML = `
      <button data-act="close" class="close" aria-label="Close">&times;</button>
      ${body()}
      <div class="error">${error}</div>`;
    panel.querySelectorAll('button').forEach((b) => (b.disabled = busy && b.dataset.act !== 'close'));
    const input = panel.querySelector<HTMLInputElement>('[data-input]');
    if (input) {
      input.value = draft;
      input.addEventListener('input', () => {
        draft = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
        input.value = draft;
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') panel.querySelector<HTMLButtonElement>('[data-act="join"]')?.click();
      });
    }
  }

  // -= Actions =-
  panel.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.act;
    if (act === 'close') close();
    if (act === 'create') void run(() => link.create());
    if (act === 'join') {
      if (draft.length !== 6) {
        error = 'Pair codes are 6 characters.';
        return render();
      }
      void run(() => link.join(draft));
    }
    if (act === 'copy') {
      navigator.clipboard?.writeText(link.code ?? '').catch(() => {});
    }
    if (act === 'leave') {
      if (!confirmLeave) {
        confirmLeave = true;
        return render();
      }
      void run(() => link.leave());
    }
  });

  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  });

  // -= Open / Close =-
  function open(): void {
    panel.hidden = false;
    error = '';
    confirmLeave = false;
    render();
    panel.querySelector<HTMLInputElement>('[data-input]')?.focus();
  }

  function close(): void {
    panel.hidden = true;
  }

  return {
    get visible() {
      return !panel.hidden;
    },
    open,
    close,
    render,
    contains(x, y) {
      if (panel.hidden) return false;
      const r = panel.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
  };
}
