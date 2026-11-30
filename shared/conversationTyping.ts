const TYPING_EVENT = 'typing';
const REFRESH_INTERVAL_MS = 1000;
const IDLE_TIMEOUT_MS = 2400;
const RECEIVE_TIMEOUT_MS = 4000;

type TypingPayload = { senderId: string; source: string; typing: boolean };
type RoomListener = { onMessage: (payload: unknown) => void; onConnected: () => void };
type Timer = ReturnType<typeof setTimeout>;
type TypingChannel = {
  on(type: 'broadcast', filter: { event: string }, callback: (message: { payload: unknown }) => void): TypingChannel;
  subscribe(callback: (status: string) => void): TypingChannel;
  send(message: { type: 'broadcast'; event: string; payload: TypingPayload }): Promise<unknown>;
};
type ChatClient<Channel extends TypingChannel> = {
  channel(topic: string, options: { config: { private: true } }): Channel;
  removeChannel(channel: Channel): Promise<unknown>;
};

const roomsByClient = new WeakMap<object, Map<string, ReturnType<typeof createRoom>>>();

function createRoom<Channel extends TypingChannel>(client: ChatClient<Channel>, conversationId: string, onEmpty: () => void) {
  const listeners = new Set<RoomListener>();
  const topic = `chat-typing:${conversationId}`;
  let channel: Channel | null = null;
  let connected = false;
  let leaving = false;

  function connect() {
    if (channel || leaving) return;
    const next = client.channel(topic, { config: { private: true } });
    channel = next;
    next.on('broadcast', { event: TYPING_EVENT }, ({ payload }) => {
      if (next === channel) listeners.forEach(listener => listener.onMessage(payload));
    }).subscribe(status => {
      if (next !== channel) return;
      connected = status === 'SUBSCRIBED';
      if (connected) listeners.forEach(listener => listener.onConnected());
    });
  }

  return {
    listen(listener: RoomListener) {
      listeners.add(listener);
      connect();
      return () => {
        listeners.delete(listener);
        // React can clean up and reattach an effect in the same turn.
        void Promise.resolve().then(async () => {
          if (listeners.size || !channel) return;
          const previous = channel;
          channel = null;
          connected = false;
          leaving = true;
          try {
            await client.removeChannel(previous);
          } finally {
            leaving = false;
            if (listeners.size) connect();
            else onEmpty();
          }
        }).catch(() => {});
      };
    },
    send(payload: TypingPayload) {
      if (!connected || !channel) return false;
      void channel.send({ type: 'broadcast', event: TYPING_EVENT, payload }).catch(() => {});
      return true;
    },
  };
}

export function watchConversationTyping<Channel extends TypingChannel>(
  client: ChatClient<Channel>,
  conversationId: string,
  userId: string,
  otherUserId: string,
  onPeerTyping: (typing: boolean) => void,
) {
  let rooms = roomsByClient.get(client);
  if (!rooms) {
    rooms = new Map();
    roomsByClient.set(client, rooms);
  }
  const clientRooms = rooms;
  let existing = clientRooms.get(conversationId);
  if (!existing) {
    existing = createRoom(client, conversationId, () => clientRooms.delete(conversationId));
    clientRooms.set(conversationId, existing);
  }
  const room = existing;
  const source = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const peerTimers = new Map<string, Timer>();
  let idleTimer: Timer | undefined;
  let lastSentAt = -Infinity;

  function sendTyping() {
    if (room.send({ senderId: userId, source, typing: true })) lastSentAt = Date.now();
  }

  function stop() {
    clearTimeout(idleTimer);
    idleTimer = undefined;
    if (lastSentAt === -Infinity) return;
    lastSentAt = -Infinity;
    room.send({ senderId: userId, source, typing: false });
  }

  const unlisten = room.listen({
    onConnected: () => {
      if (idleTimer !== undefined) sendTyping();
    },
    onMessage: payload => {
      const signal = payload as Partial<TypingPayload> | null;
      if (!signal || signal.senderId !== otherUserId || typeof signal.source !== 'string' || typeof signal.typing !== 'boolean') return;
      const peerSource = signal.source;
      clearTimeout(peerTimers.get(peerSource));
      if (signal.typing) {
        peerTimers.set(peerSource, setTimeout(() => {
          peerTimers.delete(peerSource);
          onPeerTyping(peerTimers.size > 0);
        }, RECEIVE_TIMEOUT_MS));
      } else {
        peerTimers.delete(peerSource);
      }
      onPeerTyping(peerTimers.size > 0);
    },
  });

  return {
    update(hasDraft: boolean) {
      if (!hasDraft) {
        stop();
        return;
      }
      if (Date.now() - lastSentAt >= REFRESH_INTERVAL_MS) sendTyping();
      clearTimeout(idleTimer);
      idleTimer = setTimeout(stop, IDLE_TIMEOUT_MS);
    },
    stop,
    dispose() {
      stop();
      unlisten();
      peerTimers.forEach(timer => clearTimeout(timer));
    },
  };
}
