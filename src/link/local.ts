import { isTauri } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import type { Link, MoodMessage } from './types';

// --== VARIABLES ==--
const CHANNEL = 'whaddabout-link';

// -= Create =-
export function createLocalLink(self: string): Link {
  const handlers = new Set<(msg: MoodMessage) => void>();
  const deliver = (msg: MoodMessage) => {
    if (msg?.type === 'update' && msg.from !== self) handlers.forEach((h) => h(msg));
  };

  let post: (msg: MoodMessage) => Promise<void>;
  if (isTauri()) {
    void listen<MoodMessage>(CHANNEL, (e) => deliver(e.payload));
    post = (msg) => emit(CHANNEL, msg);
  } else {
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e) => deliver(e.data);
    post = async (msg) => channel.postMessage(msg);
  }

  return {
    self,
    send: (values) => post({ type: 'update', from: self, values, ts: Date.now() }),
    onUpdate: (handler) => void handlers.add(handler),
  };
}
