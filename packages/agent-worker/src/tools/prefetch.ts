/**
 * Tool calls the host makes at the start of a turn (`prefetchToolCalls`), so
 * the model answers in one round.
 *
 * Some questions always need the same lookup first: a caller who asks about a
 * car is answered from the inventory. Left to the model, that is two model
 * calls (one to ask for the search, one to answer from it) and a silence in
 * the middle of a spoken reply. The host knows the lookup from the turn alone,
 * so it names the calls, and the worker runs them at turn start, in parallel
 * with building the prompt, through the same path as the model's own calls:
 * input validation, quota, the tool policy and the guards. A call that would
 * need the person's approval is never prefetched (the model may still make
 * it). The calls and their results go into the conversation as the turn's
 * first assistant tool call and its results, before the model's first step,
 * and are stored with the turn, so the model and every later turn read them as
 * calls the assistant made.
 */
import type { MessageInput } from '@ouispec/agent-core';
import type { AgentTurnChannel } from '../runtime/turn-info.js';

/** One call to make before the model's first step: a tool of the turn, by name, and its input. */
export interface PrefetchToolCall {
  name: string;
  input: Record<string, unknown>;
}

/** The turn a host's `prefetchToolCalls` is asked about. */
export interface PrefetchTurn {
  turnId: string;
  conversationId: string;
  userId: string;
  accountId: string;
  /** The person's message as the model reads it (the turn's `content`). */
  text: string;
  /** How it was entered, from the turn's context (`context.input`): a spoken message's language and confidence. Null when typed. */
  input: MessageInput | null;
  /** The turn's context, as the host sent it. */
  context: Record<string, unknown> | null;
  /** How the turn reached the runtime (`live-call`, `container`, …). */
  channel: AgentTurnChannel;
  /** A live call's speculative turn, not yet taken: only read-only calls are made (`isReadOnlyTool`). */
  speculative: boolean;
  /** Aborts when the turn is stopped. */
  signal: AbortSignal;
}

/**
 * The host's hook: the calls to make for this turn, or none. Called once at
 * turn start, alongside reading the history. What it throws, or answers that
 * is not a list of `{ name, input }`, prefetches nothing, and the turn goes on.
 */
export type PrefetchToolCalls<TTurn extends PrefetchTurn = PrefetchTurn> = (
  turn: TTurn,
) => ReadonlyArray<PrefetchToolCall> | Promise<ReadonlyArray<PrefetchToolCall>>;

/** The most calls one turn prefetches; any after are left to the model. */
export const MAX_PREFETCH_CALLS = 8;

/**
 * What the hook answered, as calls to make: each `{ name: string, input }`
 * with a non-empty name, at most `MAX_PREFETCH_CALLS`. `refused` says why each
 * other entry was left out, for the log.
 */
export function readPrefetchCalls(value: unknown): { calls: PrefetchToolCall[]; refused: string[] } {
  if (value === null || value === undefined) return { calls: [], refused: [] };
  if (!Array.isArray(value)) return { calls: [], refused: ['the answer is not a list of { name, input }'] };
  const calls: PrefetchToolCall[] = [];
  const refused: string[] = [];
  for (const [i, entry] of value.entries()) {
    const name = entry && typeof entry === 'object' ? (entry as { name?: unknown }).name : undefined;
    if (typeof name !== 'string' || !name.trim()) {
      refused.push(`entry ${i} has no tool name`);
      continue;
    }
    if (calls.length >= MAX_PREFETCH_CALLS) {
      refused.push(`${name}: more than ${MAX_PREFETCH_CALLS} calls`);
      continue;
    }
    const input = (entry as { input?: unknown }).input ?? {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      refused.push(`${name}: its input is not an object`);
      continue;
    }
    calls.push({ name, input: input as Record<string, unknown> });
  }
  return { calls, refused };
}
