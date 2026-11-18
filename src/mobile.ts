// --== TYPES ==--
export interface MobileActions {
  send(): void;
  receive(): void;
  poke(): void;
  history(): void;
  settings(): void;
  showFace(face: number): void;
}

export interface MobileChrome {
  setStatus(color: string, text: string): void;
  setFace(face: number): void;
  hint(text: string): void;
}

// --== VARIABLES ==--
const FACES = ['Front', 'Buttons', 'Guide', 'Pair & keys'];
const HINT_MS = 1400;
const ICONS = {
  receive: '<path d="M18 7a8 8 0 1 0 2 6"/><path d="M19 2v5h-5"/>',
  send: '<path d="M3 11 21 3l-6 18-4-7z"/><path d="M11 14 21 3"/>',
  poke: '<circle cx="12" cy="12" r="2.5"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
  history: '<path d="M3 20h18"/><path d="M5 16l4-5 4 3 6-8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
};

// -= Icon =-
function icon(name: keyof typeof ICONS): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
}

// -= Button =-
function button(className: string, html: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.innerHTML = html;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

// -= Create =-
export function createMobileChrome(actions: MobileActions): MobileChrome {
  const top = document.createElement('div');
  top.id = 'm-top';
  const led = document.createElement('i');
  led.className = 'm-led';
  const status = document.createElement('span');
  status.className = 'm-status';
  top.append(
    led,
    status,
    button('m-icon', icon('poke'), 'Poke your partner', actions.poke),
    button('m-icon', icon('history'), 'Mood history', actions.history),
    button('m-icon', icon('settings'), 'Settings', actions.settings),
  );

  const bottom = document.createElement('div');
  bottom.id = 'm-bottom';
  const faces = document.createElement('div');
  faces.className = 'm-faces';
  const faceButtons = FACES.map((name, i) => {
    const b = button('m-face', `<i></i><span>${name}</span>`, `Turn to ${name}`, () => actions.showFace(i));
    faces.append(b);
    return b;
  });
  const row = document.createElement('div');
  row.className = 'm-actions';
  row.append(
    button('m-action', `${icon('receive')}<span>Receive</span>`, "Receive your partner's moods", actions.receive),
    button('m-action', `${icon('send')}<span>Send</span>`, 'Send your moods', actions.send),
  );
  bottom.append(faces, row);

  const bubble = document.createElement('div');
  bubble.id = 'm-hint';
  bubble.hidden = true;
  document.body.append(top, bottom, bubble);

  let hintTimer: ReturnType<typeof setTimeout> | null = null;
  let current = -1;

  return {
    setStatus(color, text) {
      led.style.background = color;
      top.style.setProperty('--m-led', color);
      status.textContent = text;
    },

    setFace(face) {
      if (face === current) return;
      current = face;
      faceButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === face)));
    },

    hint(text) {
      bubble.textContent = text;
      bubble.hidden = false;
      if (hintTimer) clearTimeout(hintTimer);
      hintTimer = setTimeout(() => (bubble.hidden = true), HINT_MS);
    },
  };
}
