import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  CLOSE_MINUTES,
  DEFAULT_LOOK,
  FINISHES,
  FRAME_RATES,
  INKS,
  KEY_MAX,
  RETURN_SECONDS,
  SIZE_RANGE,
  SLIDES,
  TONES,
  commit,
  state,
  subscribe,
  type Angle,
  type Finish,
  type Slide,
  type Tone,
} from './device/state';
import type { Popout, Tab } from './popout';

// --== VARIABLES ==--
export const KEY_PRESETS: { name: string; keys: string[] }[] = [
  { name: 'Moods', keys: ['Energy', 'Stress', 'Social', 'Hungry', 'Affection'] },
  { name: 'Feelings', keys: ['Happy', 'Calm', 'Anxious', 'Tired', 'Loved'] },
  { name: 'Needs', keys: ['Sleep', 'Food', 'Space', 'Talk', 'Hugs'] },
  { name: 'Day', keys: ['Work', 'Fun', 'Health', 'Social', 'Rest'] },
];

const FINISH_NAMES: Record<Finish, string> = { gloss: 'Gloss black', metal: 'Brushed metal', carbon: 'Carbon fibre', walnut: 'Walnut' };
const TONE_NAMES: Record<Tone, string> = { classic: 'Classic', soft: 'Soft', chime: 'Chime' };
const SLIDE_NAMES: Record<Slide, string> = { slow: 'Slow', normal: 'Normal', fast: 'Fast' };
const INK_NAMES = ['White', 'Ice blue', 'Mint', 'Amber', 'Pink', 'Violet'];

export interface SettingsActions {
  angle(): Angle;
  turnHome(): void;
  preview(): void;
  applyKeys(keys: string[]): void;
  linked(): boolean;
  invite(): Promise<string | null>;
  claim(code: string): Promise<'linked' | 'invalid' | 'offline'>;
}

let lastTab = 'look';
let refreshNames = () => {};
subscribe(() => refreshNames());

interface UpdateInfo {
  version: string;
  auto: boolean;
  can_install: boolean;
}

// -= Updates Section =-
async function fillUpdates(host: HTMLElement, desktop: boolean): Promise<void> {
  const info = await invoke<UpdateInfo>('update_info');
  const status = el('p', { className: 'status' });
  const auto = el('input', { type: 'checkbox', checked: info.auto });
  auto.addEventListener('change', () => void invoke('set_auto_update', { enabled: auto.checked }).catch(() => (auto.checked = !auto.checked)));

  const button = el('button', {}, 'Check for updates');
  let found: string | null = null;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if (found) {
        status.textContent = `Updating to ${found}. Whaddabout-U will restart.`;
        await invoke('install_update');
        return;
      }
      status.textContent = 'Checking...';
      const next = await invoke<string | null>('check_update');
      if (!next) status.textContent = 'You have the newest version.';
      else if (info.can_install) {
        found = next;
        status.textContent = `Version ${next} is out.`;
        button.textContent = 'Update now';
      } else status.textContent = `Version ${next} is out. Download it from github.com/MerrickBro/Whaddabout-U/releases.`;
    } catch {
      status.textContent = found ? 'The update did not install. Try again later.' : 'Could not check. Check your connection.';
    }
    button.disabled = false;
  });

  host.append(
    el('h3', {}, `Version ${info.version}`),
    ...(desktop && info.can_install ? [toggle('Update automatically', auto)] : []),
    button,
    status,
  );
}

// -= Devices Section =-
function devicesSection(actions: SettingsActions): HTMLElement[] {
  const status = el('p', { className: 'status' });
  const addStatus = el('p', { className: 'status' });
  const code = el('div', { className: 'code', hidden: true });

  const add = el('button', {}, 'Add another device');
  add.addEventListener('click', async () => {
    add.disabled = true;
    addStatus.textContent = '';
    const next = await actions.invite();
    add.disabled = false;
    if (!next) {
      addStatus.textContent = 'Could not create a code. Check your connection.';
      return;
    }
    code.textContent = next;
    code.hidden = false;
    addStatus.textContent = 'Type this in Settings on your other device within 10 minutes.';
  });

  const input = el('input', { maxLength: 6, placeholder: 'CODE', spellcheck: false, autocomplete: 'off' });
  input.addEventListener('input', () => (input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
  const join = el('button', {}, 'Join');
  join.addEventListener('click', async () => {
    if (input.value.length !== 6) {
      status.textContent = 'Codes are 6 characters.';
      return;
    }
    join.disabled = true;
    const result = await actions.claim(input.value);
    join.disabled = false;
    status.textContent =
      result === 'linked'
        ? 'Joined. This device now shares your connection.'
        : result === 'invalid'
          ? 'That code was not found or has expired.'
          : 'Could not reach the server. Check your connection.';
  });

  const linked = actions.linked();
  return [
    el('h3', {}, 'Your devices'),
    el('p', {}, 'Share one connection between your computer and phone.'),
    ...(linked ? [add, code, addStatus] : []),
    el('p', {}, linked ? 'Or join another device of yours instead:' : 'Join my other device:'),
    el('div', { className: 'row' }, input, join),
    status,
  ];
}

// -= Element =-
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

// -= Toggle =-
function toggle(text: string, input: HTMLInputElement): HTMLElement {
  input.classList.add('switch');
  return el('label', { className: 'toggle' }, text, input);
}

// -= Range =-
function range(text: string, [min, max]: [number, number], value: number, onInput: (value: number) => void, onDone = () => {}): HTMLElement {
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: '5', value: String(Math.round(value * 100)) });
  const readout = el('output', {}, `${input.value}%`);
  input.addEventListener('input', () => {
    readout.textContent = `${input.value}%`;
    onInput(Number(input.value) / 100);
  });
  input.addEventListener('change', onDone);
  return el('label', { className: 'range' }, el('span', {}, text), input, readout);
}

// -= Switch =-
function flip(text: string, checked: boolean, onChange: (on: boolean) => void): HTMLElement {
  const input = el('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => {
    onChange(input.checked);
    commit();
  });
  return toggle(text, input);
}

// -= Choice =-
function choice<T>(text: string, options: [T, string][], value: T, onPick: (value: T) => void, className = ''): HTMLElement {
  const buttons = options.map(([option, name]) => {
    const button = el('button', { className: 'preset' }, name);
    button.setAttribute('aria-pressed', String(option === value));
    button.addEventListener('click', () => {
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      onPick(option);
      commit();
    });
    return button;
  });
  const group = el('div', { className: `choice ${className}` }, ...buttons);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', text);
  return el('div', { className: 'field' }, el('span', {}, text), group);
}

// -= Look Tab =-
function fillLook(host: HTMLElement, actions: SettingsActions, desktop: boolean): void {
  const colours = choice('Lines and text', INKS.map((ink, i) => [ink, INK_NAMES[i]]), state.look.ink, (ink) => (state.look.ink = ink), 'swatches');
  colours.querySelectorAll('button').forEach((b, i) => {
    b.style.setProperty('--ink', INKS[i]);
    b.setAttribute('aria-label', INK_NAMES[i]);
    b.title = INK_NAMES[i];
    b.textContent = '';
  });
  host.append(
    el('h3', {}, 'Device'),
    choice('Finish', FINISHES.map((f) => [f, FINISH_NAMES[f]]), state.look.finish, (f) => (state.look.finish = f), 'two'),
    colours,
  );
  if (desktop) {
    let size = state.look.size;
    host.append(
      range('Size', [SIZE_RANGE[0] * 100, SIZE_RANGE[1] * 100], size, (v) => (size = v), () => {
        state.look.size = size;
        commit();
      }),
    );
  }
  const reset = el('button', {}, 'Reset look');
  reset.addEventListener('click', () => {
    state.look = { ...DEFAULT_LOOK, light: state.look.light };
    commit();
    host.replaceChildren();
    fillLook(host, actions, desktop);
  });
  host.append(reset);
  if (!desktop) return;

  const status = el('p', { className: 'status' });
  const save = el('button', {}, 'Rest at this angle');
  save.addEventListener('click', () => {
    state.motion.rest = actions.angle();
    commit();
    status.textContent = 'Saved.';
  });
  const clear = el('button', {}, 'Reset angle');
  clear.addEventListener('click', () => {
    state.motion.rest = null;
    commit();
    actions.turnHome();
    status.textContent = '';
  });
  host.append(
    el('h3', {}, 'Angle'),
    el('div', { className: 'pair' }, save, clear),
    choice('Turn back after', RETURN_SECONDS.map((s) => [s, s ? (s < 60 ? `${s} s` : `${s / 60} min`) : 'Never']), state.motion.returnAfter, (s) => (state.motion.returnAfter = s)),
    status,
  );
}

// -= Lights Tab =-
function fillLights(host: HTMLElement, desktop: boolean): void {
  const enabled = el('input', { type: 'checkbox', checked: state.quiet.enabled });
  const start = el('input', { type: 'time', value: state.quiet.start });
  const end = el('input', { type: 'time', value: state.quiet.end });
  const saveQuiet = () => {
    if (!start.value || !end.value) return;
    state.quiet = { enabled: enabled.checked, start: start.value, end: end.value };
    commit();
  };
  for (const input of [enabled, start, end]) input.addEventListener('change', saveQuiet);
  host.append(
    el('h3', {}, 'Status light'),
    range('Brightness', [10, 100], state.look.light, (v) => {
      state.look.light = v;
      commit();
    }),
    el('h3', {}, 'Quiet hours'),
    toggle('Use quiet hours', enabled),
    el('div', { className: 'times' }, el('label', {}, 'From', start), el('label', {}, 'To', end)),
    el('p', {}, 'Dim lights and no beeps between these times.'),
  );
  if (!desktop) return;

  host.append(
    el('h3', {}, 'Screen'),
    flip('Reflect your screen', state.reflect, (on) => (state.reflect = on)),
    range('Reflection', [10, 100], state.mirror.strength, (v) => {
      state.mirror.strength = v;
      commit();
    }),
    choice('Reflection frame rate', FRAME_RATES.map((f) => [f, `${f} fps`]), state.mirror.fps, (f) => (state.mirror.fps = f)),
    flip('Dim reflections behind text', state.mirror.dimText, (on) => (state.mirror.dimText = on)),
    flip('Ambient lighting', state.ambient.enabled, (on) => (state.ambient.enabled = on)),
    range('Ambient', [10, 100], state.ambient.intensity, (v) => {
      state.ambient.intensity = v;
      commit();
    }),
    el('p', {}, 'Ambient lighting tints the device with the colour of your screen.'),
  );
}

// -= Sound Tab =-
function fillSound(host: HTMLElement, actions: SettingsActions): void {
  const { sound } = state;
  host.append(
    el('h3', {}, 'Sound'),
    flip('Sound on', !state.muted, (on) => (state.muted = !on)),
    range('Volume', [5, 100], sound.volume, (v) => {
      sound.volume = v;
      commit();
    }, actions.preview),
    choice('Tone', TONES.map((t) => [t, TONE_NAMES[t]]), sound.tone, (t) => {
      sound.tone = t;
      actions.preview();
    }),
    el('h3', {}, 'Play for'),
    flip('New updates', sound.updates, (on) => (sound.updates = on)),
    flip('Pokes', sound.pokes, (on) => (sound.pokes = on)),
    flip('Connecting', sound.connecting, (on) => (sound.connecting = on)),
  );
}

// -= Names Tab =-
function fillNames(host: HTMLElement, actions: SettingsActions): void {
  const buttons = KEY_PRESETS.map((preset) => {
    const button = el('button', { className: 'preset' }, el('b', {}, preset.name), el('span', {}, preset.keys.join(', ')));
    button.addEventListener('click', () => actions.applyKeys(preset.keys.map((k) => k.slice(0, KEY_MAX))));
    return button;
  });
  refreshNames = () =>
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(KEY_PRESETS[i].keys.every((k, row) => k === state.yourKey[row]))));
  refreshNames();
  host.append(el('h3', {}, 'Slider names'), ...buttons, el('p', {}, 'You can rename any row in Your Key.'));
}

// -= App Tab =-
function fillApp(host: HTMLElement, desktop: boolean): void {
  if (isTauri()) {
    const updates = el('div');
    host.append(updates);
    void fillUpdates(updates, desktop).catch(() => {});
  }
  if (!desktop) return;
  const { motion } = state;
  host.append(
    el('h3', {}, 'Sliding'),
    choice('Speed', SLIDES.map((s) => [s, SLIDE_NAMES[s]]), motion.slide, (s) => (motion.slide = s)),
    flip('Slide out for new updates', motion.openOnUpdate, (on) => (motion.openOnUpdate = on)),
    choice('Slide away after', CLOSE_MINUTES.map((m) => [m, m ? `${m} min` : 'Never']), motion.closeAfter, (m) => (motion.closeAfter = m)),
  );
  const keys = [
    ['Slide in or out', 'Ctrl+Alt+W'],
    ['Mood history', 'H'],
    ['Settings', 'Comma, or right-click the tab'],
    ['Move the device', 'Drag the tab'],
  ];
  host.append(
    el('h3', {}, 'Shortcuts'),
    el('dl', {}, ...keys.map(([what, how]) => el('div', {}, el('dt', {}, what), el('dd', {}, how)))),
    el('p', {}, 'Power, mute and start with computer are in the tray menu.'),
  );
}

// -= Open =-
export function openSettings(panel: Popout, actions: SettingsActions, desktop: boolean): void {
  const tabs: Tab[] = [
    { id: 'look', label: 'Look', fill: (host) => fillLook(host, actions, desktop) },
    { id: 'lights', label: 'Lights', fill: (host) => fillLights(host, desktop) },
    { id: 'sound', label: 'Sound', fill: (host) => fillSound(host, actions) },
    { id: 'names', label: 'Names', fill: (host) => fillNames(host, actions) },
    { id: 'devices', label: 'Devices', fill: (host) => host.append(...devicesSection(actions)) },
  ];
  if (desktop || isTauri()) tabs.push({ id: 'app', label: 'App', fill: (host) => fillApp(host, desktop) });
  panel.openTabs('Settings', tabs, lastTab, (id) => (lastTab = id));
}
