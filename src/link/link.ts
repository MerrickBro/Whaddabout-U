import { createClient, type RealtimeChannel } from '@supabase/supabase-js';

// --== TYPES ==--
export type LinkStatus = 'unpaired' | 'paired';
export type SyncResult = 'linked' | 'no-match' | 'offline';
export type ClaimResult = 'linked' | 'invalid' | 'offline';

export interface Snapshot {
  mood: unknown;
  moodAt: string | null;
  key: unknown;
  pokedAt: string | null;
  partnerReceivedAt: string | null;
  myMood: unknown;
  myMoodAt: string | null;
  myReceivedAt: string | null;
  myKey: unknown;
}

export interface HistoryPoint {
  at: string;
  mood: number[];
}

export interface History {
  you: HistoryPoint[];
  them: HistoryPoint[];
}

export interface Link {
  readonly status: LinkStatus;
  readonly online: boolean;
  sync(preset: string, knobs: string, windowMs: number): Promise<SyncResult>;
  leave(): Promise<void>;
  send(values: number[]): Promise<string | null>;
  receive(at: string): Promise<boolean>;
  setKey(key: string[]): Promise<boolean>;
  invite(): Promise<string | null>;
  claim(code: string): Promise<ClaimResult>;
  poke(): Promise<boolean>;
  history(days: number): Promise<History | null>;
  setActive(active: boolean): void;
  onSnapshot(handler: (snapshot: Snapshot) => void): void;
  onChange(handler: () => void): void;
}

interface Identity {
  device: string;
  secret: string;
  channel: string;
}

// --== VARIABLES ==--
const SUPABASE_URL = 'https://xvhukcmeygqdykuvmqti.supabase.co';
const SUPABASE_KEY = 'sb_publishable_DXN4F8vQJSFhDuhaZHv81g_veAEi1qq';
const POLL_MS = 15000;
const SYNC_POLL_MS = 250;

// -= Helpers =-
function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// -= Create =-
export function createLink(self: string): Link {
  const storageKey = `whaddabout-u.link.${self}`;
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const snapshotHandlers = new Set<(snapshot: Snapshot) => void>();
  const changeHandlers = new Set<() => void>();
  let identity: Identity | null = null;
  let online = true;
  let active = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let channel: RealtimeChannel | null = null;

  try {
    identity = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
  } catch {
    identity = null;
  }

  const changed = () => changeHandlers.forEach((h) => h());
  const auth = () => ({ p_device: identity!.device, p_secret: identity!.secret });

  // -= Persist =-
  function remember(next: Identity | null): void {
    identity = next;
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch {
      /* storage unavailable */
    }
  }

  // -= Online =-
  function setOnline(next: boolean): void {
    if (next === online) return;
    online = next;
    changed();
  }

  // -= Forget =-
  function forget(): void {
    remember(null);
    disconnect();
    changed();
  }

  // -= Pull =-
  async function pull(): Promise<void> {
    if (!identity) return;
    const { data, error } = await client.rpc('whaddabout_pull', auth());
    if (error) {
      if (error.message.includes('unknown device')) return forget();
      return setOnline(false);
    }
    setOnline(true);
    if (!data.paired) return forget();
    const snapshot: Snapshot = {
      mood: data.mood,
      moodAt: data.mood_at,
      key: data.key,
      pokedAt: data.poked_at,
      partnerReceivedAt: data.partner_received_at,
      myMood: data.my_mood,
      myMoodAt: data.my_mood_at,
      myReceivedAt: data.my_received_at,
      myKey: data.my_key,
    };
    snapshotHandlers.forEach((h) => h(snapshot));
  }

  // -= Connect =-
  function connect(): void {
    if (!identity || !active || timer) return;
    void pull();
    timer = setInterval(() => void pull(), POLL_MS);
    channel = client.channel(`whaddabout-${identity.channel}`, { config: { broadcast: { self: false } } });
    channel.on('broadcast', { event: 'ping' }, () => void pull()).subscribe();
  }

  // -= Disconnect =-
  function disconnect(): void {
    if (timer) clearInterval(timer);
    timer = null;
    if (channel) void client.removeChannel(channel);
    channel = null;
  }

  // -= Ping =-
  function ping(): void {
    void channel?.send({ type: 'broadcast', event: 'ping', payload: {} });
  }

  // -= Linked =-
  function linked(device: string, secret: string, channelName: string): SyncResult {
    remember({ device, secret, channel: channelName });
    setOnline(true);
    changed();
    connect();
    ping();
    return 'linked';
  }

  window.addEventListener('focus', () => void pull());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !active) return;
    disconnect();
    connect();
  });

  return {
    get status() {
      return identity ? 'paired' : 'unpaired';
    },
    get online() {
      return online;
    },

    async sync(preset, knobs, windowMs) {
      const deadline = Date.now() + windowMs;
      const secret = newSecret();
      const first = await client.rpc('whaddabout_sync', { p_secret: secret, p_preset: preset, p_knobs: knobs });
      if (first.error) return 'offline';
      if (first.data.device) return linked(first.data.device, secret, first.data.channel);
      const request = { p_request: first.data.request, p_secret: secret };
      while (Date.now() + SYNC_POLL_MS < deadline) {
        await wait(SYNC_POLL_MS);
        const { data, error } = await client.rpc('whaddabout_sync_poll', request);
        if (!error && data.device) return linked(data.device, secret, data.channel);
      }
      await wait(Math.max(0, deadline - Date.now()));
      const { data, error } = await client.rpc('whaddabout_sync_cancel', request);
      if (error) return 'offline';
      return data.device ? linked(data.device, secret, data.channel) : 'no-match';
    },

    async leave() {
      if (!identity) return;
      await client.rpc('whaddabout_leave', auth());
      ping();
      forget();
    },

    async send(values) {
      if (!identity) return null;
      const { data, error } = await client.rpc('whaddabout_push', { ...auth(), p_mood: values });
      if (error) return null;
      ping();
      return data as string;
    },

    async receive(at) {
      if (!identity) return false;
      const { error } = await client.rpc('whaddabout_receive', { ...auth(), p_at: at });
      if (error) return false;
      ping();
      return true;
    },

    async invite() {
      if (!identity) return null;
      const { data, error } = await client.rpc('whaddabout_invite', auth());
      return error ? null : (data.code as string);
    },

    async claim(code) {
      const secret = newSecret();
      const { data, error } = await client.rpc('whaddabout_claim', { p_code: code, p_secret: secret });
      if (error) return error.message.includes('invite not found') ? 'invalid' : 'offline';
      disconnect();
      linked(data.device, secret, data.channel);
      return 'linked';
    },

    async setKey(key) {
      if (!identity) return false;
      const { error } = await client.rpc('whaddabout_set_key', { ...auth(), p_key: key });
      if (error) return false;
      ping();
      return true;
    },

    async poke() {
      if (!identity) return false;
      const { error } = await client.rpc('whaddabout_poke', auth());
      if (error) return false;
      ping();
      return true;
    },

    async history(days) {
      if (!identity) return null;
      const { data, error } = await client.rpc('whaddabout_history', { ...auth(), p_days: days });
      return error ? null : (data as History);
    },

    setActive(next) {
      active = next;
      if (active) connect();
      else disconnect();
    },

    onSnapshot: (handler) => void snapshotHandlers.add(handler),
    onChange: (handler) => void changeHandlers.add(handler),
  };
}
