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
export function openSettings(panel: Panel, actions: SettingsActions): void {
  const body = panel.open('Settings');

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

  body.append(
    el('h3', {}, 'Shortcuts'),
    el('p', {}, 'Ctrl+Alt+W slides the device in or out from anywhere. Drag the tab to move it along the edge, or across to the other side.'),
    el('p', {}, 'The tray icon has power, mute, quiet hours, start with computer and quit.'),
  );
}
