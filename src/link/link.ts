import { createClient, type RealtimeChannel } from '@supabase/supabase-js';

// --== TYPES ==--
export type LinkStatus = 'unpaired' | 'waiting' | 'paired';

export interface MoodUpdate {
  values: unknown;
  at: string;
}

export interface Link {
  readonly status: LinkStatus;
  readonly code: string | null;
  readonly online: boolean;
  create(): Promise<void>;
  join(code: string): Promise<void>;
  leave(): Promise<void>;
  send(values: number[]): Promise<boolean>;
  setActive(active: boolean): void;
  onUpdate(handler: (update: MoodUpdate) => void): void;
  onChange(handler: () => void): void;
}

interface Identity {
  device: string;
  secret: string;
  code: string;
  channel: string;
}

// --== VARIABLES ==--
const SUPABASE_URL = 'https://xvhukcmeygqdykuvmqti.supabase.co';
const SUPABASE_KEY = 'sb_publishable_DXN4F8vQJSFhDuhaZHv81g_veAEi1qq';
const POLL_MS = 15000;

// -= Secret =-
function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// -= Friendly Errors =-
function friendly(message: string): string {
  if (message.includes('pair code not found')) return 'That code was not found. Check it and try again.';
  if (message.includes('already full')) return 'That code has already been used by someone else.';
  if (message.includes('Failed to fetch') || message.includes('NetworkError')) return 'Could not reach the server. Check your internet connection.';
  return message;
}

// -= Create =-
export function createLink(self: string): Link {
  const storageKey = `whaddabout-u.link.${self}`;
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const updateHandlers = new Set<(update: MoodUpdate) => void>();
  const changeHandlers = new Set<() => void>();
  let identity: Identity | null = null;
  let status: LinkStatus = 'unpaired';
  let online = true;
  let active = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let channel: RealtimeChannel | null = null;

  try {
    identity = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
  } catch {
    identity = null;
  }
  if (identity) status = 'waiting';

  const changed = () => changeHandlers.forEach((h) => h());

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

  // -= Forget =-
  function forget(): void {
    remember(null);
    status = 'unpaired';
    disconnect();
    changed();
  }

  // -= Pull =-
  async function pull(): Promise<void> {
    if (!identity) return;
    const { data, error } = await client.rpc('whaddabout_pull', { p_device: identity.device, p_secret: identity.secret });
    if (error) {
      if (error.message.includes('unknown device')) return forget();
      if (online) {
        online = false;
        changed();
      }
      return;
    }
    const next: LinkStatus = data.paired ? 'paired' : 'waiting';
    if (next !== status || !online) {
      status = next;
      online = true;
      changed();
    }
    if (data.paired && data.mood_at) updateHandlers.forEach((h) => h({ values: data.mood, at: data.mood_at }));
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

  // -= Pair =-
  async function pair(rpc: string, args: Record<string, string>): Promise<void> {
    const secret = newSecret();
    const { data, error } = await client.rpc(rpc, { ...args, p_secret: secret });
    if (error) throw new Error(friendly(error.message));
    remember({ device: data.device, secret, code: data.code, channel: data.channel });
    status = 'waiting';
    online = true;
    changed();
    connect();
    ping();
  }

  window.addEventListener('focus', () => void pull());

  return {
    get status() {
      return status;
    },
    get code() {
      return identity?.code ?? null;
    },
    get online() {
      return online;
    },

    create: () => pair('whaddabout_create_pair', {}),

    join: (code) => pair('whaddabout_join_pair', { p_code: code }),

    async leave() {
      if (!identity) return;
      const { error } = await client.rpc('whaddabout_leave', { p_device: identity.device, p_secret: identity.secret });
      if (error && !error.message.includes('unknown device')) throw new Error(friendly(error.message));
      ping();
      forget();
    },

    async send(values) {
      if (!identity) return false;
      const { error } = await client.rpc('whaddabout_push', {
        p_device: identity.device,
        p_secret: identity.secret,
        p_mood: values,
      });
      if (error) return false;
      ping();
      return true;
    },

    setActive(next) {
      active = next;
      if (active) connect();
      else disconnect();
    },

    onUpdate: (handler) => void updateHandlers.add(handler),
    onChange: (handler) => void changeHandlers.add(handler),
  };
}
