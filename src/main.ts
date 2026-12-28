import '@fontsource/exo/400.css';
import '@fontsource/exo/400-italic.css';
import '@fontsource/exo/700.css';
import '@fontsource/exo/700-italic.css';
import './style.css';
import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { doubleBeep, failSound, primeAudio, tick } from './audio';
import { createAmbient, type AmbientSample } from './device/ambient';
import { attachControls, type Controls, type DeviceActions } from './device/controls';
import { LED_COLORS, buildDevice } from './device/model';
import { createStage } from './device/scene';
import {
  KEY_MAX,
  SELF,
  cleanKey,
  cleanValues,
  commit,
  effectivePower,
  isNewer,
  latest,
  ledState,
  type Led,
  loadState,
  sliderPattern,
  state,
  subscribe,
} from './device/state';
import { FONT_FAMILY, type GuideLine } from './device/textures';
import { createDrawer, DEVICE_FILL } from './drawer';
import { createLink, type Link } from './link/link';
import { openHistory } from './history';
import { createPanel } from './panel';
import { createPopout } from './popout';
import { createPrompt } from './prompt';
import { createMobileChrome } from './mobile';
import { openSettings, type SettingsActions } from './settings';

// --== VARIABLES ==--
const app = document.getElementById('app')!;
const tab = document.getElementById('tab') as HTMLButtonElement;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const IS_PARTNER = SELF === 'b';
const IS_MOBILE = new URLSearchParams(location.search).has('mobile') || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const DESKTOP_APP = isTauri() && !IS_PARTNER && !IS_MOBILE;
const MOBILE_FILL = 0.92;
const LED_MEANING: Record<Led, string> = {
  idle: 'All caught up',
  incoming: 'New update, tap Receive',
  outgoing: 'Sent, waiting for them',
  crossed: 'They sent over your update',
  both: 'You sent over their update',
};
const COUNTDOWN = 3;
const HOLD_TO_LEAVE_MS = 3000;
const KEY_SETTLE_MS = 5000;

type ConnectPhase = 'idle' | 'syncing' | 'holding' | 'result';

// -= Partner Window =-
async function openPartner(): Promise<void> {
  if (!isTauri()) {
    window.open('/?as=b', 'whaddabout-partner', 'width=420,height=600');
    return;
  }
  const existing = await WebviewWindow.getByLabel('partner');
  if (existing) return existing.setFocus();
  new WebviewWindow('partner', { url: 'index.html?as=b', title: 'Whaddabout-U (partner)', width: 420, height: 600 });
}

// -= Guide =-
function guideLines(link: Link): GuideLine[] {
  const status = link.status === 'unpaired' ? 'Not connected' : link.online ? 'Connected' : 'Offline';
  const body = 0.6;
  const head = { size: 0.66, bold: true };
  const gap = { text: '', size: 0.28 };
  return [
    { text: 'GUIDE', size: 1.0, bold: true },
    { text: `Status: ${status}`, ...head },
    gap,
    { text: 'CONNECT', ...head },
    { text: 'Set your You sliders to the notches where', size: body },
    { text: "your partner's diamonds sit while they match", size: body },
    { text: 'yours, then both press CONNECT within 3 s.', size: body },
    { text: 'Hold CONNECT for 3 seconds to disconnect.', size: body },
    gap,
    { text: 'SEND & RECEIVE', ...head },
    { text: 'Send (lower right) shares your sliders.', size: body },
    { text: 'Receive (upper right) moves Them to theirs.', size: body },
    { text: 'Name your sliders in Your Key on the left.', size: body },
    gap,
    { text: 'LIGHT', ...head },
    { text: 'All caught up', swatch: LED_COLORS.idle, text2: 'New, press Receive', swatch2: LED_COLORS.incoming, size: body },
    { text: 'Waiting on them', swatch: LED_COLORS.outgoing, text2: 'They sent over yours', swatch2: LED_COLORS.crossed, size: body },
    { text: 'You sent over theirs', swatch: LED_COLORS.both, size: body },
  ];
}

// -= Audible =-
const audible = () => effectivePower() === 'on' && !state.muted;
const connectSound = () => audible() && state.sound.connecting;

// -= Time Ago =-
function timeAgo(at: string | null): string {
  if (!at) return '';
  const minutes = Math.floor((Date.now() - Date.parse(at)) / 60000);
  if (minutes < 1) return 'SENT JUST NOW';
  if (minutes < 60) return `SENT ${minutes}M AGO`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `SENT ${hours}H AGO`;
  return `SENT ${Math.floor(hours / 24)}D AGO`;
}

// -= Quit =-
function quit(): void {
  if (isTauri()) void invoke('quit');
}

// -= Main =-
async function main(): Promise<void> {
  loadState();
  commit();
  await Promise.all(
    ['400', 'italic 400', '700', 'italic 700'].map((style) =>
      document.fonts.load(`${style} 16px "${FONT_FAMILY}"`).catch(() => []),
    ),
  );
  const stage = createStage(canvas, IS_MOBILE ? MOBILE_FILL : DEVICE_FILL);
  const device = buildDevice(stage.reflection);
  stage.scene.add(device.root);
  const ambient = createAmbient(stage.scene);

  const link = createLink(SELF);
  const stageEl = document.getElementById('stage')!;
  const prompt = createPrompt(stageEl);
  const settingsPanel = createPopout(IS_MOBILE || IS_PARTNER ? stageEl : app, 'settings');
  const historyPanel = createPanel(stageEl, 'history');
  const panels = [prompt, settingsPanel, historyPanel];
  let controls: Controls | null = null;
  const hits = (x: number, y: number) => panels.some((p) => p.contains(x, y)) || (controls?.hits(x, y) ?? false);
  const drawer = await createDrawer(
    app,
    tab,
    hits,
    { side: state.tabSide, lift: state.tabLift },
    ({ side, lift }) => {
      state.tabSide = side;
      state.tabLift = lift;
      commit();
    },
    { size: state.look.size, slide: state.motion.slide },
    IS_MOBILE ? 'mobile' : IS_PARTNER ? 'free' : 'docked',
  );
  const closePanels = () => panels.forEach((p) => p.close());
  const showPanel = async (open: () => void) => {
    closePanels();
    if (!drawer.open) await drawer.toggle();
    open();
  };
  const showSettings = async (desktop: boolean) => {
    closePanels();
    if (!drawer.open) {
      await drawer.toggle();
      await new Promise((r) => setTimeout(r, drawer.slideMs));
      if (!drawer.open) return;
    }
    openSettings(settingsPanel, settingsActions, desktop);
  };
  let lastKeyEdit = 0;
  let claiming = false;
  const saveKeys = () => {
    lastKeyEdit = Date.now();
    void link.setKey([...state.yourKey]);
  };
  const settingsActions: SettingsActions = {
    applyKeys(keys) {
      state.yourKey = [...keys];
      commit();
      saveKeys();
    },
    angle: () => controls!.angle,
    turnHome: () => controls?.home(),
    preview: () => void (!state.muted && doubleBeep()),
    linked: () => link.status === 'paired',
    invite: () => link.invite(),
    async claim(code) {
      claiming = true;
      const result = await link.claim(code);
      claiming = false;
      if (result === 'linked') {
        state.yourKey = state.yourKey.map(() => '');
        state.incoming = null;
        state.incomingAt = state.themAt = state.sentAt = state.seenAt = state.heardAt = null;
        commit();
        say('Joined your other device');
      }
      return result;
    },
  };
  let lastPoke = 0;

  // --== CONNECT BUTTON ==--
  let phase: ConnectPhase = 'idle';
  let connectTimer: ReturnType<typeof setTimeout> | null = null;

  const restingLabel = () => (link.status === 'paired' ? 'LINKED' : 'CONNECT');
  const showResting = () => {
    phase = 'idle';
    device.setConnectLabel(restingLabel());
  };
  const showResult = (text: string) => {
    phase = 'result';
    device.setConnectLabel(text);
    connectTimer = setTimeout(showResting, 2000);
  };

  // -= Countdown =-
  function countdown(left: number): void {
    if (phase !== 'syncing' || left === 0) return;
    device.setConnectLabel(String(left));
    if (connectSound()) tick();
    connectTimer = setTimeout(() => countdown(left - 1), 1000);
  }

  // -= Sync =-
  function startSync(): void {
    phase = 'syncing';
    countdown(COUNTDOWN);
    void link.sync(state.preset, sliderPattern(), COUNTDOWN * 1000).then((result) => {
      if (connectTimer) clearTimeout(connectTimer);
      if (result === 'linked') {
        if (connectSound()) doubleBeep();
        device.flash('sent');
        showResult('LINKED');
        say('Linked with your partner');
      } else {
        if (connectSound()) failSound();
        device.flash('error');
        showResult(result === 'offline' ? 'OFFLINE' : 'NO MATCH');
        say(result === 'offline' ? 'Offline, check your connection' : "No match, check both patterns and press together");
      }
    });
  }

  // -= Hold To Leave =-
  function holdStep(left: number): void {
    if (left === 0) {
      device.release('connect');
      void link.leave().then(() => {
        if (connectSound()) tick(true);
        showResult('UNLINKED');
        say('Disconnected');
      });
      return;
    }
    device.setConnectLabel(`HOLD ${left}`);
    connectTimer = setTimeout(() => holdStep(left - 1), HOLD_TO_LEAVE_MS / COUNTDOWN);
  }

  // --== ACTIONS ==--
  let say: (text: string) => void = () => {};
  const actions: DeviceActions = {
    send() {
      device.press('send');
      if (state.power === 'off') return say('Switched off');
      if (link.status !== 'paired') {
        device.flash('error');
        return say('Not connected, turn to Pair');
      }
      const crossing = ledState() === 'incoming' || ledState() === 'crossed';
      void link.send([...state.you]).then((at) => {
        if (!at) {
          device.flash('error');
          return say("Couldn't send, check your connection");
        }
        state.sentAt = at;
        commit();
        device.flash(crossing ? 'crossed' : 'sent');
        say(crossing ? 'Sent, but you have an update waiting' : 'Sent');
      });
    },

    receive() {
      device.press('receive');
      if (state.power === 'off') return say('Switched off');
      if (!state.incoming || !isNewer(state.incomingAt, state.themAt)) return say('Nothing new to receive');
      state.them = [...state.incoming];
      state.themAt = state.incomingAt;
      commit();
      void link.receive(state.themAt!);
      say('Received');
    },

    editKey(row) {
      prompt.open({
        title: `Your key ${row + 1}`,
        value: state.yourKey[row],
        maxLength: KEY_MAX,
        hint: `What does slider ${row + 1} mean to you? Up to ${KEY_MAX} characters. Your partner sees it under Their Key.`,
        onSave(value) {
          state.yourKey[row] = value;
          commit();
          saveKeys();
        },
      });
    },

    poke() {
      if (state.power === 'off' || link.status !== 'paired') {
        device.flash('error');
        return say('Not connected, turn to Pair');
      }
      if (Date.now() - lastPoke < 3000) return say('Poked, give it a moment');
      lastPoke = Date.now();
      void link.poke().then((ok) => {
        device.flash(ok ? 'poke' : 'error');
        say(ok ? 'Poke sent' : "Couldn't poke, check your connection");
      });
    },

    connectDown() {
      if (state.power === 'off' || phase === 'syncing') return;
      if (connectTimer) clearTimeout(connectTimer);
      if (link.status === 'paired') {
        phase = 'holding';
        device.press('connect', true);
        holdStep(COUNTDOWN);
        return;
      }
      device.press('connect');
      startSync();
    },

    connectUp() {
      if (phase !== 'holding') return;
      if (connectTimer) clearTimeout(connectTimer);
      device.release('connect');
      showResting();
    },

    describeConnect() {
      return link.status === 'paired' ? 'Hold for 3 seconds to disconnect' : "Press together with your partner once your You sliders match their pattern";
    },
  };
  const mobile = IS_MOBILE
    ? createMobileChrome({
        send: () => actions.send(),
        receive: () => actions.receive(),
        poke: () => actions.poke(),
        history: () => void showPanel(() => openHistory(historyPanel, link)),
        settings: () => void showSettings(false),
        showFace: (face) => controls?.showFace(face),
      })
    : null;
  say = (text) => mobile?.hint(text);
  if (IS_MOBILE) {
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!settingsPanel.visible && !document.querySelector('.panel:not(.pop):not([hidden])')) return;
        closePanels();
        e.stopImmediatePropagation();
      },
      { capture: true },
    );
  }
  controls = attachControls(
    canvas,
    stage.camera,
    device,
    actions,
    () => drawer.open,
    IS_MOBILE ? { home: { yaw: 0, pitch: 0.06 }, snapFaces: true, hint: (text) => mobile?.hint(text) } : { busy: () => panels.some((p) => p.visible) },
  );

  // --== LINK EVENTS ==--
  link.onSnapshot((s) => {
    if (state.power === 'off') return;
    const values = cleanValues(s.mood);
    if (values && s.moodAt) {
      state.incoming = values;
      state.incomingAt = s.moodAt;
    }
    const myValues = cleanValues(s.myMood);
    if (myValues && isNewer(s.myMoodAt, state.sentAt)) state.you = myValues;
    if (values && isNewer(s.myReceivedAt, state.themAt) && !isNewer(s.moodAt, s.myReceivedAt)) state.them = values;
    state.themAt = latest(state.themAt, s.myReceivedAt);
    if (state.themAt === s.moodAt && isNewer(state.themAt, s.myReceivedAt)) void link.receive(state.themAt!);
    state.sentAt = latest(state.sentAt, s.myMoodAt);
    state.seenAt = latest(state.seenAt, s.partnerReceivedAt);
    state.theirKey = cleanKey(s.key) ?? state.theirKey;
    const serverKey = cleanKey(s.myKey);
    const keyChanged = serverKey && serverKey.join('\u0000') !== state.yourKey.join('\u0000');
    if (keyChanged && Date.now() - lastKeyEdit > KEY_SETTLE_MS) {
      if (serverKey.every((k) => !k) && state.yourKey.some((k) => k)) saveKeys();
      else state.yourKey = serverKey;
    }

    const fresh = isNewer(state.incomingAt, state.themAt) && state.incomingAt !== state.heardAt;
    if (fresh) {
      state.heardAt = state.incomingAt;
      if (audible() && state.sound.updates) doubleBeep();
      if (state.motion.openOnUpdate && effectivePower() === 'on' && !drawer.open) void drawer.toggle();
    }
    if (s.pokedAt && isNewer(s.pokedAt, state.pokeSeenAt)) {
      const recent = Date.now() - Date.parse(s.pokedAt) < 10 * 60000;
      if (state.pokeSeenAt || recent) {
        device.flash('poke');
        if (audible() && state.sound.pokes) tick(true);
      }
      state.pokeSeenAt = s.pokedAt;
    }
    commit();
  });

  let wasPaired = link.status === 'paired';
  link.onChange(() => {
    const paired = link.status === 'paired';
    if (paired && !wasPaired && !claiming && state.yourKey.some((k) => k)) saveKeys();
    wasPaired = paired;
    if (link.status === 'unpaired') {
      state.incoming = null;
      state.incomingAt = state.sentAt = state.seenAt = null;
      state.theirKey = state.theirKey.map(() => '');
      commit();
    }
    if (phase === 'idle') showResting();
    sync();
  });

  // --== RENDER STATE ==--
  const sync = () => {
    const linked = link.status === 'paired' && link.online;
    const led = ledState();
    device.setLed(led, linked);
    device.setLook(state.look);
    drawer.fit({ size: state.look.size, slide: state.motion.slide });
    stage.reflection.setStrength(state.mirror.strength);
    document.documentElement.style.setProperty('--line', state.look.ink);
    device.setKeys(state.yourKey, state.theirKey, linked);
    device.setGuide(guideLines(link));
    const live = state.power !== 'off';
    app.style.setProperty('--led', live ? LED_COLORS[led] : '#1c1c1c');
    app.classList.toggle('unread', live && (led === 'incoming' || led === 'crossed'));
    link.setActive(live);
    device.setLastSent(link.status === 'paired' ? timeAgo(state.incomingAt) : '');
    if (mobile) {
      const text = !live ? 'Off' : link.status !== 'paired' ? 'Not connected, turn to Pair' : !link.online ? 'Offline' : LED_MEANING[led];
      mobile.setStatus(live ? LED_COLORS[led] : '#1c1c1c', text);
    }
    if (DESKTOP_APP) {
      void invoke('sync_tray', { muted: state.muted, power: state.power, quiet: state.quiet.enabled }).catch(() => {});
    }
  };
  subscribe(sync);
  showResting();
  sync();
  setInterval(sync, 30000);

  // --== AMBIENT LIGHT ==--
  let sampling = '';
  let frames: Channel<ArrayBuffer> | null = null;
  let framePending = false;
  const reflecting = () => drawer.visible && state.reflect && effectivePower() !== 'off';
  const ambientLevel = () => {
    const power = effectivePower();
    if (!state.ambient.enabled || power === 'off') return 0;
    return state.ambient.intensity * (power === 'low' ? 0.4 : 1);
  };
  const syncSampling = () => {
    const reflect = reflecting();
    const want = DESKTOP_APP && drawer.visible && (ambientLevel() > 0 || reflect);
    const next = `${want} ${reflect} ${settingsPanel.visible} ${state.tabSide} ${state.look.size} ${state.mirror.fps}`;
    if (next === sampling) return;
    sampling = next;
    if (!reflect) stage.reflection.clear();
    if (!DESKTOP_APP) return;
    const channel = reflect ? new Channel<ArrayBuffer>() : null;
    frames = channel;
    framePending = false;
    if (channel)
      channel.onmessage = (frame) => {
        if (frames !== channel) return;
        if (reflecting()) stage.reflection.show(frame);
        framePending = true;
      };
    void invoke('set_ambient', { enabled: want, frames, fps: state.mirror.fps, ...drawer.span(settingsPanel.visible) }).catch(() => {});
  };
  let reportedOpen = false;
  const syncOpen = () => {
    if (!DESKTOP_APP || drawer.visible === reportedOpen) return;
    reportedOpen = drawer.visible;
    void invoke('set_open', { open: reportedOpen }).catch(() => {});
  };
  if (DESKTOP_APP) void listen<AmbientSample>('ambient', ({ payload }) => ambient.setSample(payload));
  if (import.meta.env.DEV) Object.assign(window, {
    __ambient: ambient.setSample,
    __reflection: (frame: ArrayBuffer) => reflecting() && stage.reflection.show(frame),
  });

  // --== TRAY & HOTKEY ==--
  if (DESKTOP_APP) {
    void listen<string>('tray', ({ payload }) => {
      if (payload === 'toggle') {
        if (drawer.open) closePanels();
        void drawer.toggle();
      }
      if (payload === 'mute') state.muted = !state.muted;
      if (payload === 'power_on') state.power = 'on';
      if (payload === 'power_low') state.power = 'low';
      if (payload === 'power_off') state.power = 'off';
      if (payload === 'quiet') state.quiet = { ...state.quiet, enabled: !state.quiet.enabled };
      if (payload === 'history') void showPanel(() => openHistory(historyPanel, link));
      if (payload === 'settings') void showSettings(true);
      commit();
    });
  }

  // --== WINDOW EVENTS ==--
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, primeAudio, { capture: true });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'q') quit();
    if (e.key === 'Escape') closePanels();
    if (!drawer.open || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'h' || e.key === 'H') void showPanel(() => openHistory(historyPanel, link));
    if (e.key === ',') void showSettings(true);
  });
  tab.addEventListener('click', closePanels);
  tab.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    void showSettings(true);
  });
  if (import.meta.env.DEV && !IS_PARTNER) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p') void openPartner();
    });
  }

  // --== SLIDE AWAY ==--
  let active = performance.now();
  for (const type of ['pointerdown', 'pointermove', 'keydown']) window.addEventListener(type, () => (active = performance.now()), { capture: true });
  const slideAway = (now: number) => {
    if (!drawer.open || panels.some((p) => p.visible) || phase !== 'idle') active = now;
    if (state.motion.closeAfter && now - active > state.motion.closeAfter * 60000) void drawer.collapse();
  };

  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    syncSampling();
    syncOpen();
    if (!IS_MOBILE && !IS_PARTNER) slideAway(now);
    if (drawer.visible) {
      controls?.update(dt);
      device.update(dt);
      ambient.update(dt, ambientLevel());
      if (controls) mobile?.setFace(controls.face);
      stage.render();
      // Apply backpressure until WebGL has consumed the texture.
      if (framePending) {
        framePending = false;
        void invoke('frame_shown').catch(() => {});
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void main();
