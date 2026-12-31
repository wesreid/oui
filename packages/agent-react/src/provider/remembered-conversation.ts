/**
 * The conversation a client returns to when it opens again: in the host's
 * `activeConversationStorage`, or the tab's `sessionStorage`, so a reload
 * returns to it and a new tab starts fresh. Storage can be missing (an app
 * outside a browser that gives none) or fail (private windows, blocked site
 * data): then nothing is remembered, and the conversation still works.
 */
import type { ActiveConversationStorage, AgentClientConfig } from '@ouispec/agent-core';

const DEFAULT_ACTIVE_CONVERSATION_KEY = 'agent-sdk.activeConversation';

export interface RememberedConversation {
  /** The id remembered, or null. A promise only when the host's storage answers with one. */
  read: () => string | null | Promise<string | null>;
  write: (conversationId: string | null) => void;
}

function keyOf(config: AgentClientConfig): string | null {
  if (!config.getConversation || config.activeConversationKey === false) return null;
  return config.activeConversationKey ?? DEFAULT_ACTIVE_CONVERSATION_KEY;
}

/** The host's storage, or the tab's. Reading `sessionStorage` itself can throw. */
function storageOf(config: AgentClientConfig): ActiveConversationStorage | null {
  if (config.activeConversationStorage) return config.activeConversationStorage;
  return typeof window === 'undefined' ? null : (window.sessionStorage ?? null);
}

function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return typeof (value as { then?: unknown } | null | undefined)?.then === 'function';
}

export function createRememberedConversation(config: () => AgentClientConfig): RememberedConversation {
  // Changes to a storage that answers later are made one after the other: the last one is the one kept.
  let changing: Promise<void> | null = null;

  return {
    read() {
      const key = keyOf(config());
      if (!key) return null;
      try {
        const found = storageOf(config())?.getItem(key) ?? null;
        return isPromise(found) ? found.then(id => id ?? null, () => null) : found;
      } catch {
        return null;
      }
    },
    write(conversationId) {
      const key = keyOf(config());
      if (!key) return;
      const change = () => {
        const storage = storageOf(config());
        return conversationId ? storage?.setItem(key, conversationId) : storage?.removeItem(key);
      };
      try {
        const done = changing ? changing.then(change) : change();
        if (!isPromise(done)) return;
        const settled: Promise<void> = done
          .then(() => undefined, () => undefined)
          .then(() => {
            if (changing === settled) changing = null;
          });
        changing = settled;
      } catch {
        // Nothing is remembered; the conversation still works.
      }
    },
  };
}
