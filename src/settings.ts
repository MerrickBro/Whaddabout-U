import { invoke, isTauri } from '@tauri-apps/api/core';
import { KEY_MAX, commit, state, subscribe } from './device/state';
import type { Popout, Tab } from './popout';

// --== VARIABLES ==--
export const KEY_PRESETS: { name: string; keys: string[] }[] = [
  { name: 'Moods', keys: ['Energy', 'Stress', 'Social', 'Hungry', 'Affection'] },
  { name: 'Feelings', keys: ['Happy', 'Calm', 'Anxious', 'Tired', 'Loved'] },
  { name: 'Needs', keys: ['Sleep', 'Food', 'Space', 'Talk', 'Hugs'] },
  { name: 'Day', keys: ['Work', 'Fun', 'Health', 'Social', 'Rest'] },
];

export interface SettingsActions {
  applyKeys(keys: string[]): void;
  linked(): boolean;
  invite(): Promise<string | null>;
  claim(code: string): Promise<'linked' | 'invalid' | 'offline'>;
}

let lastTab = 'lights';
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
    el('h3', {}, 'Quiet hours'),
    toggle('Use quiet hours', enabled),
    el('div', { className: 'times' }, el('label', {}, 'From', start), el('label', {}, 'To', end)),
    el('p', {}, 'Dim lights and no beeps between these times.'),
  );
  if (!desktop) return;

  const reflect = el('input', { type: 'checkbox', checked: state.reflect });
  reflect.addEventListener('change', () => {
    state.reflect = reflect.checked;
    commit();
  });
  const ambientOn = el('input', { type: 'checkbox', checked: state.ambient.enabled });
  const level = el('input', { type: 'range', min: '10', max: '100', value: String(Math.round(state.ambient.intensity * 100)) });
  const readout = el('output', {}, `${level.value}%`);
  const saveAmbient = () => {
    readout.textContent = `${level.value}%`;
    state.ambient = { enabled: ambientOn.checked, intensity: Number(level.value) / 100 };
    commit();
  };
  ambientOn.addEventListener('change', saveAmbient);
  level.addEventListener('input', saveAmbient);
  host.append(
    el('h3', {}, 'Screen'),
    toggle('Reflect your screen', reflect),
    toggle('Ambient lighting', ambientOn),
    el('label', { className: 'range' }, 'Ambient strength', level, readout),
    el('p', {}, 'Ambient lighting tints the device with the colour of your screen.'),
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
    { id: 'lights', label: 'Lights', fill: (host) => fillLights(host, desktop) },
    { id: 'names', label: 'Names', fill: (host) => fillNames(host, actions) },
    { id: 'devices', label: 'Devices', fill: (host) => host.append(...devicesSection(actions)) },
  ];
  if (desktop || isTauri()) tabs.push({ id: 'app', label: 'App', fill: (host) => fillApp(host, desktop) });
  panel.openTabs('Settings', tabs, lastTab, (id) => (lastTab = id));
}
