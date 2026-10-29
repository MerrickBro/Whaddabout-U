# Whaddabout-U
A software created to connect others via their emotions/statuses.

A desktop version of the Whaddabout-U box: two banks of five mood sliders (theirs on top, yours on the bottom), a status LED, an update button, a mute button and an On/Lowpower/Off switch. The layout and look follow `Physical Diagram.drawio`.

## Download (Windows)
Grab the installer from [`installer/Whaddabout-U_0.2.0_x64-setup.exe`](installer/Whaddabout-U_0.2.0_x64-setup.exe) (on GitHub, open the file and press **Download raw file**). Run it and tick **Create desktop shortcut** on the last page. Windows may warn that the app is unrecognised because it isn't code-signed; choose **More info**, then **Run anyway**.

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
| Connect to your partner | Click the Info panel on the back |
| Clear a new update | Press Update, or click the status LED |
| Quit | `Ctrl+Q` (`Cmd+Q` on macOS), or right-click the tab |

When your partner pushes an update, their sliders glide to the new values, the status LED turns orange and the device plays a short double beep. If the device is tucked away, the tab glows orange instead.

| Switch | LED | Beep | Receives updates |
| --- | --- | --- | --- |
| On | Bright | Yes (unless muted) | Yes |
| Low | Dim | No | Yes |
| Off | Off | No | Disconnected; catches up when switched back on |

Everything is remembered between launches.

## Connecting to your partner
1. Both of you install and open the app.
2. One person turns the device around, clicks the **Info** panel on the back, and picks **Create a pair code**.
3. Send that 6-character code to your partner (text, chat, anything).
4. Your partner clicks their Info panel, types the code and presses **Join**.

Both devices then show **Connected** on the Info panel. Each code can only be used by one partner, and unused codes expire after 7 days. To unpair, open the Info panel and press **Disconnect** twice; this disconnects both devices.

While a device is not connected, its status LED slowly pulses and pressing Update opens the pairing panel.

## How the connection works
Updates go through a Supabase project (`supabase/migrations/` holds the schema). Each device gets a random secret when it pairs; the server only stores a hash of it. The tables can't be read directly, only through functions that check the device's secret, so the app's public key can't be used to read anyone's moods. A device checks for updates every 15 seconds and immediately when its partner pings it through Supabase Realtime.

## Testing with a second device
- Desktop (`npm run tauri dev`): press `Ctrl+Shift+P` on the device to open a second device window.
- Browser (`npm run dev`): open `http://localhost:1420/?as=b` in a second tab next to `http://localhost:1420/`.

The second device has its own identity, so you can pair the two through the Info panel and send updates between them.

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
