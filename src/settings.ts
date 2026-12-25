import { invoke, isTauri } from '@tauri-apps/api/core';
import { KEY_MAX, commit, state } from './device/state';
import type { Panel } from './panel';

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
    el('h3', {}, 'Updates'),
    el('p', {}, `Version ${info.version}`),
    ...(desktop && info.can_install ? [el('label', { className: 'check' }, auto, 'Update automatically')] : []),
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
    addStatus.textContent = 'On your other device open Settings and type this code under Join my other device within 10 minutes.';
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
    el(
      'p',
      {},
      'Use the same connection on your computer and your phone. Sends, receives, history and key names stay in step on both.',
    ),
    ...(linked ? [add, code, addStatus] : []),
    el('p', {}, linked ? 'Or replace this device with another one of yours:' : 'Join my other device:'),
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

// -= Open =-
export function openSettings(panel: Panel, actions: SettingsActions, desktop: boolean): void {
  const body = panel.open('Settings');
  body.append(...devicesSection(actions));

  const enabled = el('input', { type: 'checkbox', checked: state.quiet.enabled });
  const start = el('input', { type: 'time', value: state.quiet.start });
  const end = el('input', { type: 'time', value: state.quiet.end });
  const saveQuiet = () => {
    if (!start.value || !end.value) return;
    state.quiet = { enabled: enabled.checked, start: start.value, end: end.value };
    commit();
  };
  for (const input of [enabled, start, end]) input.addEventListener('change', saveQuiet);

  body.append(
    el('h3', {}, 'Quiet hours'),
    el('p', {}, 'Acts like Low power at these times: dim lights and no beeps.'),
    el('label', { className: 'check' }, enabled, 'Use quiet hours'),
    el('div', { className: 'row' }, el('label', {}, 'From', start), el('label', {}, 'to', end)),
  );

  const ambientOn = el('input', { type: 'checkbox', checked: state.ambient.enabled });
  const ambientLevel = el('input', { type: 'range', min: '10', max: '100', value: String(Math.round(state.ambient.intensity * 100)) });
  const saveAmbient = () => {
    state.ambient = { enabled: ambientOn.checked, intensity: Number(ambientLevel.value) / 100 };
    commit();
  };
  ambientOn.addEventListener('change', saveAmbient);
  ambientLevel.addEventListener('input', saveAmbient);
  if (desktop) body.append(
    el('h3', {}, 'Ambient lighting'),
    el('p', {}, 'Lights the front of the device with the colour of the screen around it, or a soft white lamp when the screen is dark. It samples the screen a little over once a second while the device is open, so leave it off to save resources.'),
    el('label', { className: 'check' }, ambientOn, 'Use ambient lighting'),
    el('label', { className: 'range' }, 'Strength', ambientLevel),
  );

  const presets = el('div', { className: 'presets' });
  for (const preset of KEY_PRESETS) {
    const button = el('button', { title: preset.keys.join(', ') }, preset.name);
    button.addEventListener('click', () => actions.applyKeys(preset.keys.map((k) => k.slice(0, KEY_MAX))));
    presets.append(button);
  }
  body.append(
    el('h3', {}, 'Key presets'),
    el('p', {}, 'Fills Your Key with a set of five names. You can still rename any row.'),
    presets,
  );

  if (desktop) body.append(
    el('h3', {}, 'Shortcuts'),
    el('p', {}, 'Ctrl+Alt+W slides the device in or out from anywhere. Drag the tab to move it along the edge, or across to the other side.'),
    el('p', {}, 'The tray icon has power, mute, quiet hours, start with computer and quit.'),
  );

  if (isTauri()) {
    const updates = el('div');
    body.append(updates);
    void fillUpdates(updates, desktop).catch(() => {});
  }
}
