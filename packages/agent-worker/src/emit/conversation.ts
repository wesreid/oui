/**
 * Every turn event says the conversation it belongs to.
 *
 * A host may give all of one person's turns one room (the person's), so that
 * each of their tabs hears its turns wherever it was started. A tab running
 * one conversation then hears the turns of the others, and a turn's id alone
 * does not tell it which are its own: a tab with no turn running knows no id
 * to compare. With `conversationId` on each event, a tab takes a turn's text,
 * calls, thinking, approval card, choices and end only from its own
 * conversation (`@ouispec/agent-react`).
 *
 * Only the turn events are stamped (`AGENT_SOCKET_EVENTS`), and only when the
 * payload says no conversation of its own: the approval card already carries
 * it. Everything else the adapter carries passes as it is.
 */
import { AGENT_SOCKET_EVENTS } from '@ouispec/agent-core';
import type { RealtimeEmitAdapter } from './types.js';

const TURN_EVENTS: ReadonlySet<string> = new Set(Object.values(AGENT_SOCKET_EVENTS));

/** `adapter`, with each turn event's payload saying `conversationId`. */
export function conversationEmitAdapter(adapter: RealtimeEmitAdapter, conversationId: string): RealtimeEmitAdapter {
  if (typeof conversationId !== 'string' || !conversationId) return adapter;
  return {
    emit(room, event, data) {
      if (!TURN_EVENTS.has(event) || !isPayload(data) || (typeof data.conversationId === 'string' && data.conversationId)) {
        return adapter.emit(room, event, data);
      }
      return adapter.emit(room, event, { ...data, conversationId });
    },
  };
}

function isPayload(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
