/**
 * Stopping a turn: the shapes the tab, the realtime server, the
 * worker and a host's API exchange when a person stops a running turn, or
 * sends a new message that supersedes it.
 *
 * A stop is a request kept by the realtime server. The worker has no socket:
 * it asks for the request, as it asks for UI answers and approvals.
 */

/** The client event a user's socket sends to stop its own running turn. */
export const TURN_STOP_EVENT = 'agent:turn_stop';

/**
 * Why a turn was stopped:
 * - `user_stop`: the person pressed Stop.
 * - `superseded`: a newer message arrived in the conversation, and it runs instead.
 */
export type TurnStopReason = 'user_stop' | 'superseded';

export const TURN_STOP_REASONS: readonly TurnStopReason[] = ['user_stop', 'superseded'];

export function isTurnStopReason(value: unknown): value is TurnStopReason {
  return typeof value === 'string' && (TURN_STOP_REASONS as readonly string[]).includes(value);
}

/**
 * Why a turn's stop record says it must stop: a stop that was asked for
 * (`TurnStopReason`), or a person on the staff holding its conversation
 * (`taken_over`). Nobody asks for `taken_over`: the realtime server answers it
 * from the conversation's hold.
 */
export type TurnStopRecordReason = TurnStopReason | 'taken_over';

/**
 * Why a turn ended on the stop path, keeping what it had produced: a stop that
 * was asked for (`TurnStopReason`), its conversation taken over by a person
 * (`taken_over`), or its own deadline (`deadline`: it ran out of time).
 * Nobody asks for `deadline` either: it is only a stopped
 * turn's reason.
 */
export type TurnStoppedReason = TurnStopRecordReason | 'deadline';

export const TURN_STOPPED_REASONS: readonly TurnStoppedReason[] = [...TURN_STOP_REASONS, 'taken_over', 'deadline'];

export function isTurnStoppedReason(value: unknown): value is TurnStoppedReason {
  return typeof value === 'string' && (TURN_STOPPED_REASONS as readonly string[]).includes(value);
}

/**
 * What the tab sends with `TURN_STOP_EVENT`. A stop from a socket is always
 * the person's own (`user_stop`). `room` is the turn's room, which the tab
 * joined with the turn's room token: being in it is what shows the turn is
 * this user's.
 */
export interface TurnStopPayload {
  turnId: string;
  room: string;
}

/**
 * The server's answer to `TURN_STOP_EVENT`.
 * - `requested`: the stop is recorded; the turn's worker hears it and ends the turn.
 * - `already`: a stop was recorded before this one; that one stands.
 */
export type TurnStopResult =
  | { ok: true; stop: 'requested' | 'already' }
  | { ok: false; reason: 'not_in_turn_room' | 'invalid' | 'unavailable' };

/** The stop the realtime server keeps for a turn, written once. */
export interface TurnStopRecord {
  turnId: string;
  /** The user who asked, or on whose behalf the host asked; for `taken_over`, the person who holds the conversation. */
  by: string;
  reason: TurnStopRecordReason;
  /** Epoch ms, by the store's clock. */
  at: number;
}

/**
 * How long the server keeps a stop: far longer than any turn runs, so a worker
 * that was slow to start, or whose watch failed and retried, still hears it.
 */
export const TURN_STOP_RECORD_TTL_MS = 30 * 60_000;

/**
 * A stopped turn's mark on its last stored assistant message. A later turn's
 * history says, after that message's text, that the turn was stopped there.
 */
export interface TurnStoppedMarker {
  reason: TurnStoppedReason;
  /** Epoch ms. */
  at: number;
  /**
   * Never written, and never read: markers stored by agent SDK 0.50.0 to 0.57.x
   * carry the end of the stopped turn's thinking here, and the history ignores it.
   *
   * Those versions gave it back to the next turn's model as text. A model's own
   * thinking, replayed as text, makes Claude decline every later call of the
   * conversation (Bedrock `content_filtered`, the API's `refusal`): on dev,
   * 2026-12-04, one superseded turn's thinking left a chat that answered
   * nothing to four more messages. What a stopped turn had found reaches the
   * next turn through its calls' results, which are stored with it
   * (`turnStoppedResultsNote`).
   *
   * @deprecated Kept so a stored marker that has it still parses.
   */
  findings?: string;
}

/**
 * What a later turn's model reads after a stopped turn's note, when that turn
 * made calls: their results are what it had found, and still hold. The stopped
 * turn's thinking is never given back (`TurnStoppedMarker.findings`): this says
 * where its findings are without repeating any of its reasoning.
 */
export function turnStoppedResultsNote(): string {
  return '[What its calls above returned is what it had found: it holds unless the newer message changes it, so answer with it in mind.]';
}

/**
 * The line a stopped turn leaves in the conversation: what a later turn's
 * model reads after the stopped message's text, and the whole text of a
 * stopped message that has none (a model provider refuses an empty text
 * block, so a stopped turn that produced nothing still says this).
 */
export function turnStoppedNote(marker: Pick<TurnStoppedMarker, 'reason'>): string {
  switch (marker.reason) {
    case 'superseded':
      return '[This turn was stopped here because the person sent a new message. Calls marked "not run" did not run.]';
    case 'deadline':
      return '[This turn ran out of time and was stopped here. Calls marked "not run" did not run.]';
    case 'taken_over':
      return '[A person on the staff took this conversation over here, and this turn was stopped. Calls marked "not run" did not run.]';
    default:
      return '[The person stopped this turn here. Calls marked "not run" did not run.]';
  }
}
