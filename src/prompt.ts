// --== TYPES ==--
export interface PromptOptions {
  title: string;
  value: string;
  maxLength: number;
  hint: string;
  onSave(value: string): void;
}

export interface Prompt {
  readonly visible: boolean;
  open(options: PromptOptions): void;
  close(): void;
  contains(clientX: number, clientY: number): boolean;
}

// -= Escape =-
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// -= Create =-
export function createPrompt(host: HTMLElement): Prompt {
  const panel = document.createElement('div');
  panel.id = 'prompt';
  panel.className = 'panel';
  panel.hidden = true;
  host.appendChild(panel);
  let current: PromptOptions | null = null;

  // -= Save =-
  function save(): void {
    const input = panel.querySelector<HTMLInputElement>('input');
    if (current && input) current.onSave(input.value.trim().slice(0, current.maxLength));
    close();
  }

  // -= Open =-
  function open(options: PromptOptions): void {
    current = options;
    panel.hidden = false;
    panel.innerHTML = `
      <button data-act="close" class="close" aria-label="Close">&times;</button>
      <h2>${escape(options.title)}</h2>
      <p>${escape(options.hint)}</p>
      <div class="row">
        <input maxlength="${options.maxLength}" spellcheck="false" autocomplete="off" value="${escape(options.value)}" />
        <button data-act="save">Save</button>
      </div>`;
    const input = panel.querySelector<HTMLInputElement>('input')!;
    setTimeout(() => {
      input.focus();
      input.select();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') save();
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    });
  }

  // -= Close =-
  function close(): void {
    panel.hidden = true;
    current = null;
  }

  panel.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.act;
    if (act === 'close') close();
    if (act === 'save') save();
  });

  return {
    get visible() {
      return !panel.hidden;
    },
    open,
    close,
    contains(x, y) {
      if (panel.hidden) return false;
      const r = panel.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
  };
}
