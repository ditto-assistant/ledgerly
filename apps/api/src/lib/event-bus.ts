import type { ServerEvent } from "@ledgerly/contract";

type Listener = (event: ServerEvent) => void;

/**
 * In-process pub/sub for server-sent events, keyed by user id. Ledgerly runs
 * as one API process; a multi-instance deployment would swap this for
 * Postgres LISTEN/NOTIFY or Redis.
 */
export class EventBus {
  private listeners = new Map<string, Set<Listener>>();

  subscribe(userId: string, listener: Listener): () => void {
    let set = this.listeners.get(userId);
    if (!set) {
      set = new Set();
      this.listeners.set(userId, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(userId);
    };
  }

  publish(userId: string, event: ServerEvent): number {
    const set = this.listeners.get(userId);
    if (!set) return 0;
    for (const listener of set) listener(event);
    return set.size;
  }
}

export const eventBus = new EventBus();
