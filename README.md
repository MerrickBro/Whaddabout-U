# Whaddabout-U
A software created to connect others via their emotions/statuses.

A desktop version of the Whaddabout-U box: two banks of five mood sliders (theirs on top, yours on the bottom), a status LED, an update button, a mute button and an On/Lowpower/Off switch. The layout and look follow `Physical Diagram.drawio`.

## Download (Windows)
Grab the installer from [`installer/Whaddabout-U_0.3.4_x64-setup.exe`](installer/Whaddabout-U_0.3.4_x64-setup.exe) (on GitHub, open the file and press **Download raw file**). Run it and tick **Create desktop shortcut** on the last page. Windows may warn that the app is unrecognised because it isn't code-signed; choose **More info**, then **Run anyway**.

## Stack
- [Tauri 2](https://tauri.app) for the desktop shell (small, frameless, transparent, always-on-top window)
- [three.js](https://threejs.org) for the rotatable 3D device
- Vite + TypeScript for the frontend

## Using it
The app starts collapsed as a slim tab on the right edge of the screen. Click the tab to slide the device out (about half the screen height); click it again or press `Esc` to tuck it away. Only the tab and the device catch the mouse; clicks anywhere else go through to your desktop.

| Where | What |
| --- | --- |
| Front | **Them** sliders (your partner's last received moods) and **You** sliders (yours) |
| Right side | **Receive** button (top), **Send** button (bottom) |
| Left side | **CONNECT** button, this device's pattern (five diamonds), **Your Key** and **Their Key** tables |
| Top | Status LED |
| Bottom | Speaker and mute button |
| Back | Guide/Info and the On / Low / Off switch |

| Action | How |
| --- | --- |
| Rotate | Drag anywhere that isn't a control |
| Reset view | Double-click empty space, or `Home` / `0` |
| Send your moods | Send button, or `Enter` / `S` |
| Receive theirs | Receive button, or `R` |
| Name your sliders | Click a row in Your Key (up to 12 characters). The first three letters, in capitals, appear under that slider on the front, and under your partner's Them sliders |
| Quit | `Ctrl+Q` (`Cmd+Q` on macOS), or right-click the tab |

## Connecting to your partner
Every device is given its own pattern when it's first started: the five diamonds on its left side, each sitting on one of 8 notches.

1. Look at your partner's diamonds (a photo or video call works) and set your **You** sliders to the same heights, while they set theirs to match your diamonds.
2. Both press **CONNECT** within the same 3 seconds. It counts down 3, 2, 1 while it looks for your partner, then shows **LINKED**, or **NO MATCH** with a fail sound.

Both slider banks have 8 notches matching the diamond heights; line each knob up with the notch your partner's diamond sits on.

Hold **CONNECT** for 3 seconds to disconnect; this unpairs both devices. While not connected, the status LED slowly pulses.

## Status LED
Your partner's update never moves your **Them** sliders on its own: you hear a double beep and the LED turns orange, and the sliders only move when you press **Receive**.

| Colour | Meaning |
| --- | --- |
| Green | All caught up |
| Orange | Your partner sent an update; press Receive |
| Blue | You sent; waiting for them to receive |
| Red | They sent while your update was still unread |
| Purple | You sent while their update was still unread (after a 3-second red flash) |

Nothing is dropped: in the red/purple case, whoever receives first moves to blue, the other moves to orange, and the next Receive brings both back to green. The tab's strip shows the same colour.

| Switch | LED | Beep | Updates |
| --- | --- | --- | --- |
| On | Bright | Yes (unless muted) | Yes |
| Low | Dim | No | Yes |
| Off | Off | No | Disconnected; catches up when switched back on |

## How the connection works
Updates go through a Supabase project (`supabase/migrations/` holds the schema). Pairing only succeeds when two CONNECT presses arrive within a few seconds of each other and each device's sliders match the other's pattern. Each device then gets a random secret; the server only stores a hash of it. The tables can't be read directly, only through functions that check the device's secret, so the app's public key can't be used to read anyone's moods or keys. A device checks for updates every 15 seconds and immediately when its partner pings it through Supabase Realtime.

## Testing with a second device
- Desktop (`npm run tauri dev`): press `Ctrl+Shift+P` on the device to open a second device window.
- Browser (`npm run dev`): open `http://localhost:1420/?as=b` in a second tab next to `http://localhost:1420/`.

The second device has its own identity and pattern, so you can pair the two and send updates between them.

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
