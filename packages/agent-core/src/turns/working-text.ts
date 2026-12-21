/**
 * Working text: what a turn wrote while it worked, as against what it ended on.
 *
 * A round (one model call of a turn) that called tools and was followed by
 * another round wrote its text while it worked: "Let me look that up",
 * before the lookup. The turn's final round, the one it ends on, says what it
 * found, or the words above the card or approval it ends with. One rule says
 * which is which, wherever a turn's text is judged: the worker, when it
 * stores a turn and reads what the turn has said (`textOf`); agent-evals,
 * when it records what a turn wrote while it worked (`workingOf`); and the
 * React provider, when it marks a live message's working text.
 *
 * Which round is the last cannot be told while its text streams: a model
 * writes a round's text before any tool call in it, and the provider's stream
 * says a call follows only once the text has ended (a `tool_use` block starts
 * after the text block stops; the stop reason comes last). So a consumer that
 * shows text as it streams shows working text too, and none of this changes
 * what is streamed: only what is kept and counted once a round has ended.
 */

/**
 * Which text of a turn is its reply (`textOf`):
 * - `all`, the default: every round's text, as it was streamed;
 * - `final-round`: the final rounds' text only. A round that called tools
 *   and was followed by another wrote working text, which is shown as it
 *   streams but is not kept as the turn's reply.
 */
export const TEXT_OF = ['all', 'final-round'] as const;

export type TextOf = (typeof TEXT_OF)[number];

/** The setting named, `all` when none is, or a refusal naming the ones there are. */
export function readTextOf(value: unknown, field = 'textOf'): TextOf {
  if (value === undefined) return 'all';
  if ((TEXT_OF as readonly unknown[]).includes(value)) return value as TextOf;
  throw new Error(`[agent-sdk] ${field} must be one of ${TEXT_OF.join(', ')}, not ${JSON.stringify(value)}`);
}

/** A round as its end tells it: whether it called tools, and whether the turn ends with it (`agent:round_end`). */
export interface RoundOutcome {
  calledTools: boolean;
  final: boolean;
}

/** Whether a round's text was written while the turn worked: it called tools, and the turn went on after it. */
export function isWorkingRound(round: RoundOutcome): boolean {
  return round.calledTools && !round.final;
}

/**
 * Which of a turn's steps, in order, wrote working text. When the turn has
 * ended (`ended`, the default), its last step is its final round, and every
 * step before it that called tools was a working one. While it runs, none of
 * its steps so far is final: each that called tools was working.
 */
export function workingSteps<S>(steps: readonly S[], calledTools: (step: S) => boolean, ended = true): boolean[] {
  return steps.map((step, i) => isWorkingRound({ calledTools: calledTools(step), final: ended && i === steps.length - 1 }));
}
