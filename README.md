# Whaddabout-U
A software created to connect others via their emotions/statuses.

A desktop version of the Whaddabout-U box: two banks of five mood sliders (theirs on top, yours on the bottom), a status LED, an update button, a mute button and an On/Lowpower/Off switch. The layout follows `Physical Diagram.drawio`.

## Stack
- [Tauri 2](https://tauri.app) for the desktop shell (small, frameless, transparent, always-on-top window)
- [three.js](https://threejs.org) for the rotatable 3D device
- Vite + TypeScript for the frontend

## Using it
The app starts collapsed as a slim tab in the bottom-right corner of the screen. Click the tab to slide the device out (about 40% of the screen height); click it again or press `Esc` to tuck it away.

| Action | How |
| --- | --- |
| Rotate | Drag anywhere that isn't a control |
| Reset view | Double-click empty space, or `Home` / `0` |
| Set your moods | Drag the bottom (green) sliders |
| Update | Click the button on the right side, or `Enter` / `U` |
| Mute | Click the button on the bottom |
| Power | Click a position on the back switch (On / Low / Off) |

Your slider values, mute and power state are remembered between launches. Networking with a partner comes in a later step.

## Development
Requires Node 20+, Rust, and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
npm install
```

```bash
npm run tauri dev
```

```bash
npm run tauri build
```

`npm run dev` alone runs the frontend in a browser, treating the browser viewport as the screen.

On Linux, window transparency needs a running compositor.
