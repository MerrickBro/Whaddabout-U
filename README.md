# Whaddabout-U
A software created to connect others via their emotions/statuses.

A desktop version of the Whaddabout-U box: two banks of five mood sliders (theirs on top, yours on the bottom), a status LED, an update button, a mute button and an On/Lowpower/Off switch. The layout and look follow `Physical Diagram.drawio`.

## Stack
- [Tauri 2](https://tauri.app) for the desktop shell (small, frameless, transparent, always-on-top window)
- [three.js](https://threejs.org) for the rotatable 3D device
- Vite + TypeScript for the frontend

## Using it
The app starts collapsed as a slim tab in the bottom-right corner of the screen. Click the tab to slide the device out (about 40% of the screen height); click it again or press `Esc` to tuck it away. Only the tab and the device catch the mouse; clicks anywhere else around them go through to your desktop.

| Action | How |
| --- | --- |
| Rotate | Drag anywhere that isn't a control |
| Reset view | Double-click empty space, or `Home` / `0` |
| Set your moods | Drag the sliders in the "You" panel |
| Update | Click the button on the right side, or `Enter` / `U` |
| Mute | Click the button on the bottom |
| Power | Click a position on the back switch (On / Low / Off) |
| Clear a new update | Press Update, or click the status LED |
| Quit | `Ctrl+Q` (`Cmd+Q` on macOS), or right-click the tab |

When your partner pushes an update, their sliders glide to the new values, the status LED turns orange and the device plays a short double beep. If the device is tucked away, the tab glows orange instead.

| Switch | LED | Beep | Receives updates |
| --- | --- | --- | --- |
| On | Bright | Yes (unless muted) | Yes |
| Low | Dim | No | Yes |
| Off | Off | No | No |

Everything is remembered between launches.

## Testing with a fake partner
Until the online connection is added, two copies of the device can talk to each other locally.

- Desktop (`npm run tauri dev`): press `Ctrl+Shift+P` on the device to open a partner window.
- Browser (`npm run dev`): open `http://localhost:1420/?as=b` in a second tab next to `http://localhost:1420/`.

Move the partner's bottom sliders and press its update button to see the notification on the main device.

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
