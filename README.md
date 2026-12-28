# Whaddabout-U
A software created to connect others via their emotions/statuses.

A desktop version of the Whaddabout-U box: two banks of five mood sliders (theirs on top, yours on the bottom), a status LED, an update button, a mute button and an On/Lowpower/Off switch. The layout and look follow `Physical Diagram.drawio`.

## Download
Everything is on the [latest release](https://github.com/MerrickBro/Whaddabout-U/releases/latest).

| File | For |
| --- | --- |
| `Whaddabout-U-setup.exe` | Windows installer |
| `Whaddabout-U-portable.exe` | Windows, no install |
| `Whaddabout-U.dmg` | macOS |
| `Whaddabout-U.ipa` | iPhone, see [On iPhone](#on-iphone) |
| `Whaddabout-U.app.tar.gz` | Used by the Mac app to update itself |

**Windows:** run the installer and tick **Create desktop shortcut** on the last page. Windows may warn that the app is unrecognised because it isn't code-signed; choose **More info**, then **Run anyway**.

**macOS:** the build isn't signed: if macOS says the app is damaged, run `xattr -cr /Applications/Whaddabout-U.app` once.

The app starts with your computer (toggle it in the tray menu).

## Updates
The installed Windows app and the Mac app check for a new release shortly after they start and every 4 hours. The update is downloaded, compared with the SHA-256 checksum GitHub lists, and installed while the device is tucked away; the app then restarts by itself. **Settings → App** shows the version, checks right away, and turns automatic updates off. The portable and iPhone versions only tell you when a new version is out.

Versions before 0.7 can't update themselves: install 0.7 or newer over them once. Your connection and settings are kept.

## Stack
- [Tauri 2](https://tauri.app) for the desktop shell (small, frameless, transparent, always-on-top window)
- [three.js](https://threejs.org) for the rotatable 3D device
- Vite + TypeScript for the frontend

## Using it
The app starts collapsed as a slim tab on the edge of the screen. Click the tab, or press **Ctrl+Alt+W** from anywhere, to slide the device out (about half the screen height); do it again or press `Esc` to tuck it away. Drag the tab up or down to move it, or across the screen to dock it on the other edge. Only the tab and the device catch the mouse; clicks anywhere else go through to your desktop.

| Where | What |
| --- | --- |
| Front | **Them** sliders (your partner's last received moods) and **You** sliders (yours) |
| Right side | **Receive** button (top), **Send** button (bottom) |
| Left side | **CONNECT** button, this device's pattern (five diamonds), **Your Key** and **Their Key** tables |
| Top | Status LED (tap it to poke your partner) |
| Bottom | Speaker and mute button |
| Back | Guide/Info and the On / Low / Off switch |

| Action | How |
| --- | --- |
| Rotate | Drag anywhere that isn't a control |
| Reset view | Double-click empty space, or `Home` / `0` |
| Send your moods | Send button, or `Enter` / `S` |
| Receive theirs | Receive button, or `R` |
| Name your sliders | Click a row in Your Key (up to 12 characters), or pick a preset in Settings. The first three letters, in capitals, appear under that slider on the front, and under your partner's Them sliders |
| Exact values | Hover any slider to see its full name and value |
| Poke | Tap the status LED: your partner gets a soft beep and a pink pulse, without changing any sliders |
| Mood history | `H`, or **Mood history** in the tray menu: a chart per slider for the last 7 or 30 days |
| Settings | Right-click the tab, `,`, or **Settings** in the tray menu. A panel slides out from the side of the device with six tabs: **Look** (finish, colour of the lines and text, size, resting angle), **Lights** (status light, quiet hours, screen reflections, ambient lighting), **Sound** (volume, tone, what beeps), **Names** (slider name presets), **Devices** and **App** (updates, sliding, shortcuts) |
| Slide in / out | `Ctrl+Alt+W` from anywhere, or click the tray icon |
| Quit | `Ctrl+Q` (`Cmd+Q` on macOS), or **Quit** in the tray menu |

Next to **Them** the device shows how long ago your partner last sent. The tray menu also has mute, the power switch, quiet hours and start with computer.

**Reflect your screen** (Settings, off by default) makes the device a real mirror standing against your monitor. Every surface shows the exact spot on the screen a mirror at that angle would, so a side facing you shows nothing and a side turned toward the screen shows what's next to it. Past the monitor's edge the picture carries on, mirrored, and fades out. The part of the screen hidden behind the device is filled in from around it. The picture refreshes up to 5, 10, 15 or 30 times a second (10 to start with) while the device is open and powered on. When the desktop looks still for 0.8 seconds, capture drops to 5 fps until movement is detected. Tilting the device still updates the reflection every render. Its strength is adjustable, and it can be dimmed behind the guide and key tables. On supported Windows displays, Direct3D captures and scales the desktop on the GPU, keeping up to 1280 pixels on the longer side even at 30 fps. The app still transfers each resized frame to the WebView. On other platforms or when GPU capture is unavailable, the CPU path caps the longer side at 1280 pixels at 5 or 10 fps, 1024 at 15 fps and 768 at 30 fps. The image stays in memory on your computer and is never saved or sent.

**Ambient lighting** (Settings, off by default) samples the screen around the device a little over once a second while it's open. The screen's light falls on the front of the device: a coloured screen tints it in the dominant colour, a bright neutral screen lights it white (brighter screens light it more), and on a dark screen a soft white front lamp illuminates it. Nothing is drawn on the desktop around it. On macOS it asks once for Screen Recording permission.

**Angle** (Settings, Look): turn the device how you like it and press **Rest at this angle**. It can turn back to that angle by itself after 10 seconds, 30 seconds or a minute. **Sliding** (Settings, App) sets how fast it slides, whether it slides out for new updates, and whether it slides away when left alone.

**Quiet hours** (Settings) act like Low power between the times you choose: dim lights and no beeps, while updates still arrive. Your history only shows your partner's updates once you've received them.

## On iPhone
Download `Whaddabout-U.ipa` from the [latest release](https://github.com/MerrickBro/Whaddabout-U/releases/latest). Install it with [Sideloadly](https://sideloadly.io) (Windows needs iTunes from Apple's website) using your Apple ID, then on the iPhone trust it under **Settings → General → VPN & Device Management** and, on iOS 16+, turn on **Settings → Privacy & Security → Developer Mode**. Apps signed with a free Apple ID expire after 7 days; re-run Sideloadly or use AltStore to refresh.

The phone layout: swipe left or right to turn the device one side at a time (Front, Buttons, Guide, Pair & keys, or tap the dots), big **Receive** and **Send** buttons at the bottom, and a top bar showing the status light and what it means, with Poke, History and Settings. A short message confirms each action, touching a slider shows its name and value, and panels open at the top, clear of the keyboard. The app is portrait-only on iPhone and catches up as soon as it's opened. Desktop-only parts (the tab, tray, hotkey, start with computer, screen reflections and ambient lighting) are left out.

Notifications only arrive while the app is open: iOS pauses sideloaded apps in the background, and push notifications need an Apple Developer account.

To preview the layout in a browser, run `npm run dev` and open `http://localhost:1420/?mobile`.

## Connecting to your partner
Every device is given its own pattern when it's first started: the five diamonds on its left side, each sitting on one of 8 notches.

1. Look at your partner's diamonds (a photo or video call works) and set your **You** sliders to the same heights, while they set theirs to match your diamonds.
2. Both press **CONNECT** within the same 3 seconds. It counts down 3, 2, 1 while it looks for your partner, then shows **LINKED**, or **NO MATCH** with a fail sound.

Both slider banks have 8 notches matching the diamond heights; line each knob up with the notch your partner's diamond sits on.

Hold **CONNECT** for 3 seconds to disconnect; this unpairs both devices. While not connected, the status LED slowly pulses.

## Using it on more than one device
Your computer and phone can share one connection to your partner:

1. On the device that's already connected, open **Settings → Devices → Add another device**. It shows a 6-character code that works once, for 10 minutes.
2. On the other device, open **Settings → Devices** and type the code under **Join my other device**.

Both devices are then the same "you": whatever you send from either is what your partner sees, receiving on one clears it on the other, and your sliders, key names, history and pokes stay in step. Each device has its own secret; the code never reveals it. Holding **CONNECT** to disconnect still ends the pairing for all of your devices.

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
Requires Node 22.12+, Rust, and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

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

## Releases
Every push to `main` that touches the app builds all platforms, tests a real self-update on Windows and macOS, and publishes a release. `VERSION` holds major.minor; the patch number is the count of commits since `VERSION` last changed. For a fix, leave `VERSION` alone. For a feature, raise the minor.
