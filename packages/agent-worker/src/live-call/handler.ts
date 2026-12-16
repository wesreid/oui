/**
 * The live-call turn handler: one route a product mounts so that the
 * service running a live call reaches the product's own agent.
 *
 * Each request is one turn (protocol.ts). The handler checks the bearer
 * credential, asks the host which conversation, user and realtime room the
 * call's `clientRef` is, and runs the turn on the same runtime as every other
 * turn (runtime/turn-runner.ts). So the turn still streams to the
 * conversation's room, and every page joined to it receives the reply and
 * every UI action, as for a typed message. The handler sees the turn's events
 * as the room does (emit/tee.ts) and writes the reply's text, an approval's
 * readback and the turn's end to the response as server-sent events: one
 * stream of events, two destinations, no second model call.
 *
 * A closed connection is the call service's barge-in: the person spoke over
 * the reply. The turn is stopped as a superseding message stops it, and the
 * next request names it in `supersedes`.
 *
 * A conversation a person on the staff has taken over is theirs to answer: a
 * turn that arrives while it is held runs no model call, says nothing and
 * ends `done { stopReason: 'taken_over' }`; one running when it is taken over
 * stops there, with the same end. The call service quiets the character on it
 * until the conversation is handed back.
 *
 * The person's page can send its UI into the call: the call service then
 * carries its latest on every turn (`client.ui`), and the handler puts it on
 * the turn's context under the names a typed turn from that page uses (`oui`,
 * `uiKnowledge`, `currentPath`). The turn's UI tools are then the page's, as on
 * a typed turn, and its UI actions reach that page through the room. What the
 * host's `context` sets itself is kept.
 *
 * The character can see the caller when it chooses to: the call service
 * says on a turn whether it may look (`client.vision`), and the handler sets
 * that as the turn's `vision`. With `canLook`, the model has the `look` tool,
 * which the call service answers in words (vision/look-tool.ts); otherwise it
 * is told it cannot see the caller and why (prompt/vision.ts). No picture ever
 * reaches the worker. A `glance` turn, run when the call service's own look
 * noticed something while nobody spoke, gives the model that `observation`
 * to phrase one remark on; when the model says nothing, the stream ends
 * `done` with no `text`, and the call stays silent. The turn's log line
 * records facts only: never the look's token or the observation.
 *
 * The character can ask the caller for photos when the client defined
 * capture plans: the call service carries `client.capture` on
 * every turn, and the handler sets it as the turn's `capture`. With plans and
 * a control route, the model has `capture_start`, `capture_status` and
 * `capture_stop` (capture/capture-tools.ts), and is told when to offer each
 * plan (prompt/capture.ts). A `capture` turn passes on what happened in a
 * capture: the model reads `liveCallCaptureMessage(update)` where the person's
 * words would be, and says it in a short line or stays silent. The log line
 * records facts only: never the capture token or the update's words.
 *
 * The character can move the call to the caller's phone when the session
 * allows it: the call service carries `client.handoff` on every
 * turn, and the handler sets it as the turn's `handoff`. With a control
 * route, the model has `call_handoff` (handoff/handoff-tool.ts), and is told
 * when to offer it (prompt/handoff.ts). A `device` turn passes on what
 * happened to the caller's devices: the model reads
 * `liveCallDeviceMessage(update)` where the person's words would be (with
 * `liveCallCaptureMessage` after it when a capture update arrived with it),
 * and answers in one short sentence or stays silent. The log line records
 * facts only: never the hand-off token or the update's words.
 *
 * A call is a voice: an approval is read back (the host's `spokenReadback`
 * when it wrote one) and the person's next words confirm it, as on any voice
 * channel. A UI action's too: its card is also on the person's
 * screen, and when the host decides a spoken yes, the realtime server pushes
 * the page the grant it runs the action on.
 *
 * What the caller hears is the host's to choose (`speak`): every round of the
 * reply as the model writes it (`all`, the default), or only the round the turn
 * ends with (`final-round`), so nothing the model wrote before a tool call is
 * spoken, save a holding line of the host's own while a tool runs.
 *
 * How it is said can differ from how it is shown (protocol.ts, "Shown and
 * spoken"): a host whose voice needs words where the reply has figures ("twenty-six
 * seven ninety-five" for "$26,795") puts each piece's spoken form on its
 * `agent:token` event under `speak` (`LIVE_CALL_SPEAK_KEY`), returns
 * `{ text, speak }` from `opening` and `holdingLine`, and writes an approval's
 * `spokenReadback`. The stream then carries both, and the call service shows
 * `text` and says `speak`. A piece without one is said as written.
 *
 * When it is said can be the host's too: a piece whose `agent:token` event
 * carries `speakNow: true` (`LIVE_CALL_SPEAK_NOW_KEY`), or a line returned as
 * `{ text, speakNow: true }`, has the call service speak every complete
 * sentence sent so far at once, however short (a quick "Okay." before a
 * lookup), instead of holding the reply's first words.
 *
 * A host can take turns early (`speculativeTurns`): the call
 * service then sends a turn as soon as it thinks the person has finished
 * (`input.endOfTurn.speculative`), and the model starts at once. Until the call
 * service says it took the turn (`turn_taken`), the turn's room events, its
 * stored messages and the host's records of it are held, and only read-only
 * tools run (runtime/speculative.ts); the stream back to the call service is
 * not held, since it holds what it speaks itself. Taken, all of it goes out
 * in order. Cancelled (its connection closed first, or a later request names
 * it in `supersedes`), it is dropped, and the host's `discardTurn` removes
 * what `resolveTurn` stored for it.
 *
 * The host can name tool calls to make at a turn's start (`prefetchToolCalls`,
 * tools/prefetch.ts), so a lookup every such question needs is made before the
 * model's first step and the reply comes in one round.
 *
 *   POST <path>   200 text/event-stream    the turn
 *                 204 a `turn_taken` notice, whatever turn it names
 *                 400 not a turn · 401 wrong credential · 404 unknown clientRef
 *                 405 not POST · 409 turn already running · 413 too large
 *                 415 not JSON · 500 the host's resolver failed · 503 at capacity or closing
 */
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AGENT_SOCKET_EVENTS,
  MESSAGE_INPUT_CONTEXT_KEY,
  REPLY_OUTPUT_CONTEXT_KEY,
  type ApprovalChannel,
  type ApprovalContinuation,
  type ApprovalRequiredEvent,
} from '@ouispec/agent-core';
import { payloadRefusal, type AgentTurnRunner, type TurnOutcome } from '../runtime/turn-runner.js';
import { CLIENT_SNAPSHOT_KEY } from '../ui/snapshot.js';
import { CLIENT_KNOWLEDGE_KEY } from '../ui/knowledge.js';
import { USER_INPUT_TOOLS } from '../orchestrator.js';
import { createTurnSlots, type TurnSlots } from '../runtime/turn-slots.js';
import type { AgentTurnPayload } from '../runtime/types.js';
import type { TurnEventObserver } from '../emit/tee.js';
import { DEFAULT_KEEP_ALIVE_MS, openLiveCallEventStream, type LiveCallEventStream } from './event-stream.js';
import {
  LIVE_CALL_GLANCE_MESSAGE,
  LIVE_CALL_SPEAK_KEY,
  LIVE_CALL_SPEAK_NOW_KEY,
  liveCallCaptureMessage,
  liveCallDeviceMessage,
  liveCallError,
  liveCallOpeningMessage,
  readLiveCallLine,
  readLiveCallTurnRequest,
  type LiveCallLine,
  type LiveCallSpokenText,
  type LiveCallStreamEvents,
  type LiveCallTurnRequest,
} from './protocol.js';
import { createSpeculativeTurn, type SpeculativeTurn } from '../runtime/speculative.js';
import type { PrefetchToolCalls, PrefetchTurn } from '../tools/prefetch.js';
import { isLiveCallTurnTaken, readLiveCallTurnTaken, type LiveCallTurnKind, type LiveCallTurnTakenNotice } from './protocol.js';
import { visionFacts } from '../prompt/vision.js';
import { captureFacts, type TurnCapture } from '../prompt/capture.js';
import { handoffFacts, type TurnHandoff } from '../prompt/handoff.js';

/** Who and where a live-call turn is, in the product: what the host resolves a call's `clientRef` to. */
export interface LiveCallTurnTarget {
  /** The product's conversation: the call is one more way to reach it. */
  conversationId: string;
  /** The user the turn acts as: the conversation's principal. */
  userId: string;
  accountId: string;
  /** The conversation's realtime room: the turn streams there, and its UI actions reach every page joined to it. */
  socketRoom: string;
  /** Passed to the turn's tools as the payload's `userToken`. */
  userToken?: string;
  /**
   * What the model reads as the person's message, in place of `request.text`
   * (or, for an `opening`, of `liveCallOpeningMessage(request)`): the words
   * with a card number or an account number redacted. Store the same copy.
   * The runtime's `beforeTurn`, which every channel passes through, can do
   * this too.
   */
  content?: string;
  /**
   * The turn's context, as the product would send it for a typed message on
   * the conversation's page: its OUI snapshot, its knowledge, its page
   * context. `input` and `output` are the request's, and are set by the handler.
   * When the call carries the person's page (`request.client.ui`), its `oui`,
   * `uiKnowledge` and `currentPath` are added under those names, except where
   * this context already sets them.
   */
  context?: Record<string, unknown> | null;
  /**
   * The decision on an approval the agent read back, when the host takes this
   * message as the answer to it: the host classified the person's words, and
   * decided as the user (`ApprovalStoreClient.decide` with the target's
   * `channel`). With `approve`, its `token`: the turn redeems it and runs
   * exactly the stored call.
   */
  approval?: ApprovalContinuation;
  /**
   * The conversation channel the call is, for approvals: `voice` (the
   * default: a call in the product's page) or `phone` (a call through a
   * carrier). Either way a call that needs approval is read back and the
   * person's next words confirm it; decide on it with this channel.
   */
  channel?: LiveCallApprovalChannel;
}

/** The approval channels a live call can be: it is always spoken. */
export const LIVE_CALL_APPROVAL_CHANNELS = ['voice', 'phone'] as const satisfies readonly ApprovalChannel[];

export type LiveCallApprovalChannel = (typeof LIVE_CALL_APPROVAL_CHANNELS)[number];

/** What the host's callbacks are told beside the request. */
export interface LiveCallTurnCallContext {
  /** Aborts when the call service closes the connection: the person spoke again. */
  signal: AbortSignal;
  /**
   * The turn is speculative and not yet taken (`speculativeTurns`): what
   * `resolveTurn` stores for it is removed by `discardTurn` if it is cancelled.
   * Leave a waiting readback undecided on such a turn, or undo the decision in
   * `discardTurn`: the person may not have finished speaking.
   */
  speculative: boolean;
}

/** Why a speculative turn was cancelled before it was taken. */
export type LiveCallDiscardReason =
  /** The call service closed its connection before taking it. */
  | 'closed'
  /** A later request named it in `supersedes`. */
  | 'superseded'
  /** Neither a `turn_taken` nor a cancellation came within `speculativeHoldMs`. */
  | 'expired';

/** A speculative turn that was cancelled: what the host's `discardTurn` is given. */
export interface LiveCallDiscardedTurn {
  turnId: string;
  sessionId: string;
  clientRef: string;
  /** The conversation `resolveTurn` resolved it to. */
  conversationId: string;
  reason: LiveCallDiscardReason;
}

/** The turn a live call's `prefetchToolCalls` is asked about: the runtime's turn, and the call's ids. */
export interface LiveCallPrefetchTurn extends PrefetchTurn {
  sessionId: string;
  clientRef: string;
  kind: LiveCallTurnKind;
}

/** The live-call route's own settings, wherever it is mounted. */
export interface LiveCallTurnOptions {
  /**
   * The credential the call service sends as `Authorization: Bearer …`, from
   * the product's secret store. Several are accepted while one is rotated.
   * Required.
   */
  credential: string | readonly string[];
  /**
   * Resolves the call's `clientRef` to the turn's conversation, user and room,
   * or null when the product has no such conversation (answered `404`).
   * Required.
   *
   * This is where the product does what its API does for a message from its
   * own chat: store the person's message (`request.text`, entered as
   * `request.input`, or the redacted copy you return as `content`) in the
   * conversation, or for an `opening` turn `liveCallOpeningMessage(request)`;
   * claim the turn record; and, when a readback
   * is waiting, decide on it from what the person said. What it throws is
   * answered `500`, and nothing runs.
   */
  resolveTurn: (
    request: LiveCallTurnRequest,
    call: LiveCallTurnCallContext,
  ) => LiveCallTurnTarget | null | Promise<LiveCallTurnTarget | null>;
  /**
   * A greeting for an `opening` turn from the product's template, instead of
   * the model's: the turn's reply is this text, streamed and stored as the
   * model's would be. `{ text, speak }` shows and stores `text` and has the
   * voice say `speak`; `speakNow: true` has it said at once, however short.
   * Null, undefined or blank lets the model greet. What it
   * throws, or answers that is not a line, fails the turn (`error` event); the
   * model does not greet instead.
   */
  opening?: (
    request: LiveCallTurnRequest,
    target: LiveCallTurnTarget,
    call: LiveCallTurnCallContext,
  ) => LiveCallLine | null | undefined | Promise<LiveCallLine | null | undefined>;
  /** How long the response may be silent before a `: keep-alive` comment. Default 5 s, well inside the call service's 15 s. */
  keepAliveMs?: number;
  /**
   * What of the reply is spoken. `all` (the default): every round, as the
   * model writes it, the text before a tool call included. `final-round`:
   * only the round the turn ends with. A round's text is held until the round
   * ends (`agent:round_end`) and sent only when no round follows it, so
   * nothing the model wrote before a tool call is spoken; the reply then
   * starts when its last round is written, not as its first words are.
   */
  speak?: LiveCallSpeech;
  /**
   * With `speak: 'final-round'`: a line of your own spoken once, as the
   * turn's first tool starts, so the caller does not wait in silence ("One
   * moment while I check."). `{ text, speak }` shows `text` and has the voice
   * say `speak`; `speakNow: true` has it said at once, without waiting for the
   * round after it. A function is given the request (its `input.language`) and
   * the target, once per turn; null, undefined or blank says nothing. What it
   * throws, or answers that is not a line, fails the turn. Not used with
   * `all`, where the model's own words before a tool call are spoken.
   */
  holdingLine?:
    | LiveCallLine
    | ((
        request: LiveCallTurnRequest,
        target: LiveCallTurnTarget,
      ) => LiveCallLine | null | undefined | Promise<LiveCallLine | null | undefined>);
  /**
   * Take turns before the call service has taken them. Declare
   * `acceptsSpeculativeTurns` on your brain endpoint once this is on: the call
   * service then sends a turn early, with `input.endOfTurn.speculative: true`,
   * and the model starts at once. Until the call service's `turn_taken` notice
   * arrives, the turn's room events (`agent:token` and every other) are held
   * in order, its messages are not stored, the host's records
   * (`recordTurnComplete`, `recordTurnFailure`, `onTurnEnd`) wait, and only
   * read-only tools run (`RegisteredTool.readOnly`, `isReadOnlyTool`): a call
   * to any other waits for the notice, then runs. The stream to the call
   * service is not held. Taken, everything held goes out in order and the
   * turn carries on. Cancelled, by the connection closing before the notice
   * or by the turn's id in a later request's `supersedes`, the turn is
   * stopped, everything held is dropped, a waiting call never runs, and
   * `discardTurn` is called once. Default false: a speculative turn is run as
   * any other, as before.
   *
   * The notice reaches the route that holds the turn only if the call
   * service's requests for a session reach one process: run one, route by
   * session, or relay notices with the handler's `turnTaken` and
   * `cancelTurn`.
   */
  speculativeTurns?: boolean;
  /**
   * With `speculativeTurns`, required: removes what `resolveTurn` stored for a
   * speculative turn that was cancelled (the person's message, the turn's
   * record), so no later turn reads it. Called once per cancelled turn, after
   * its run has ended and before a turn that supersedes it is resolved. What
   * the worker stores itself is never stored for such a turn. Make it
   * idempotent (delete by turn id). What it throws is logged.
   */
  discardTurn?: (turn: LiveCallDiscardedTurn) => void | Promise<void>;
  /** How long a speculative turn is held for its `turn_taken` before it is discarded (`expired`). Default 60 s. */
  speculativeHoldMs?: number;
  /**
   * Tool calls to make at a live-call turn's start, before the model's first
   * step, so it answers in one round (`AgentRuntimeConfig.prefetchToolCalls`,
   * which this takes the place of on a live call). Given the turn and the
   * call's `sessionId`, `clientRef` and `kind`.
   */
  prefetchToolCalls?: PrefetchToolCalls<LiveCallPrefetchTurn>;
}

/** How long a speculative turn is held for its `turn_taken` by default. */
export const DEFAULT_SPECULATIVE_HOLD_MS = 60_000;

/** What of a live-call turn's reply is spoken (`LiveCallTurnOptions.speak`). */
export const LIVE_CALL_SPEECH = ['all', 'final-round'] as const;

export type LiveCallSpeech = (typeof LIVE_CALL_SPEECH)[number];

/** `createLiveCallTurnHandler`'s configuration: the route's settings and the runtime that runs its turns. */
export interface LiveCallTurnHandlerConfig extends LiveCallTurnOptions {
  /** The runtime (`createAgentTurnRunner`): the same one that runs the product's other turns. Required. */
  runner: AgentTurnRunner;
  /** Turns run at once; more are answered `503`. Default 8. */
  maxConcurrentTurns?: number;
  /**
   * Largest request body, in bytes. Default 384 KiB (`LIVE_CALL_MAX_BODY_BYTES`):
   * a turn with the page's UI context at its 64 KiB bound fits, and so does
   * one from a call service that still sends a camera frame (read past).
   */
  maxBodyBytes?: number;
  /** Called with each turn's outcome, after it ends. */
  onTurnEnd?: (outcome: TurnOutcome) => void;
}

/**
 * A speculative turn's relay, for a host whose call service's requests can
 * reach more than one process: a `turn_taken` notice or a `supersedes` heard
 * by another process is passed on here.
 */
export interface LiveCallSpeculativeTurns {
  /** The call service took this turn: true when this process held it. */
  turnTaken(notice: Pick<LiveCallTurnTakenNotice, 'sessionId' | 'turnId'>): boolean;
  /** A later turn superseded this one: true when this process held it. Resolves once `discardTurn` has run. */
  cancelTurn(turnId: string): Promise<boolean>;
  /** Speculative turns held now, waiting to be taken. */
  held(): number;
}

/** A Node request handler: mount it on a `POST` route of the product's own server. */
export interface LiveCallTurnHandler extends LiveCallSpeculativeTurns {
  (req: IncomingMessage, res: ServerResponse): void;
  /** Turns running now. */
  running(): number;
  /** Takes no more turns, and resolves once every running one has ended. */
  close(): Promise<void>;
}

/** What the route needs from its host: the runtime and the process's turn slots. */
interface LiveCallRouteHost {
  runner: AgentTurnRunner;
  slots: TurnSlots;
  maxBodyBytes: number;
  onTurnEnd?: (outcome: TurnOutcome) => void;
}

/**
 * Room for the largest turn: its text, its directions and the page's UI
 * (`LIVE_CALL_LIMITS.clientUiBytes`), and for a call service from before
 * looking that still sends a camera frame of up to 256 KiB with it: the
 * frame is read past, never given to the model, and the turn still runs.
 */
export const LIVE_CALL_MAX_BODY_BYTES = 384 * 1024;

/**
 * Creates the live-call turn handler.
 *
 * @example
 * ```ts
 * const runner = createAgentTurnRunner(runtimeConfig);
 * const liveCall = createLiveCallTurnHandler({
 *   runner,
 *   credential: env.LIVE_CALL_BRAIN_CREDENTIAL,
 *   resolveTurn: async (request) => {
 *     const conversation = await db.conversation.findUnique({ where: { callRef: request.clientRef } });
 *     if (!conversation) return null;
 *     await db.message.create({ data: { conversationId: conversation.id, role: 'user', content: request.text, input: request.input } });
 *     return { conversationId: conversation.id, userId: conversation.userId, accountId: conversation.accountId, socketRoom: `conversation:${conversation.id}` };
 *   },
 * });
 * app.post('/agent/live-call/turns', liveCall);
 * process.on('SIGTERM', () => liveCall.close());
 * ```
 */
export function createLiveCallTurnHandler(config: LiveCallTurnHandlerConfig): LiveCallTurnHandler {
  if (!config?.runner || typeof config.runner.run !== 'function' || typeof config.runner.reply !== 'function') {
    throw new Error('[agent-sdk] Missing required configuration: runner (createAgentTurnRunner(config))');
  }
  const slots = createTurnSlots(config.maxConcurrentTurns ?? 8);
  const handle = liveCallRoute(config, {
    runner: config.runner,
    slots,
    maxBodyBytes: config.maxBodyBytes ?? LIVE_CALL_MAX_BODY_BYTES,
    onTurnEnd: config.onTurnEnd,
  });
  return Object.assign((req: IncomingMessage, res: ServerResponse) => handle(req, res), {
    running: () => slots.running(),
    close: () => slots.drain(),
    turnTaken: handle.turnTaken,
    cancelTurn: handle.cancelTurn,
    held: handle.held,
  });
}

/**
 * The route, for a host that already runs turns (the container adapter): it
 * shares that host's runtime and slots.
 */
export function liveCallRoute(
  options: LiveCallTurnOptions,
  host: LiveCallRouteHost,
): ((req: IncomingMessage, res: ServerResponse) => void) & LiveCallSpeculativeTurns {
  const credentials = (typeof options?.credential === 'string' ? [options.credential] : [...(options?.credential ?? [])]).filter(
    (c) => typeof c === 'string' && c.length > 0,
  );
  const missing = [
    credentials.length === 0 && 'credential (the bearer credential the call service sends)',
    typeof options?.resolveTurn !== 'function' && 'resolveTurn (the call’s clientRef → its conversation, user and room)',
  ].filter(Boolean);
  if (missing.length > 0) throw new Error(`[agent-sdk] Missing required configuration for the live-call route: ${missing.join('; ')}`);
  const keepAliveMs = options.keepAliveMs ?? DEFAULT_KEEP_ALIVE_MS;
  if (!(Number.isFinite(keepAliveMs) && keepAliveMs > 0)) throw new Error(`[agent-sdk] keepAliveMs must be a positive number of ms, not ${keepAliveMs}`);
  const speak = options.speak ?? 'all';
  if (!(LIVE_CALL_SPEECH as readonly string[]).includes(speak)) {
    throw new Error(`[agent-sdk] speak must be one of ${LIVE_CALL_SPEECH.join(', ')}, not ${JSON.stringify(speak)}`);
  }
  if (options.holdingLine !== undefined && speak !== 'final-round') {
    throw new Error("[agent-sdk] holdingLine is spoken only with speak: 'final-round'; with 'all' the model's own words before a tool call are spoken");
  }
  // A fixed line is read now, so a malformed one stops the route from mounting rather than failing every turn.
  if (options.holdingLine !== undefined && typeof options.holdingLine !== 'function') {
    try {
      readLiveCallLine(options.holdingLine, 'holdingLine');
    } catch {
      throw new Error('[agent-sdk] holdingLine must be a string, { text: string, speak?: string, speakNow?: boolean } or a function');
    }
  }
  if (options.speculativeTurns !== undefined && typeof options.speculativeTurns !== 'boolean') {
    throw new Error('[agent-sdk] speculativeTurns must be true or false');
  }
  const speculativeTurns = options.speculativeTurns === true;
  if (speculativeTurns && typeof options.discardTurn !== 'function') {
    throw new Error('[agent-sdk] speculativeTurns needs discardTurn: it removes what resolveTurn stored for a turn that was cancelled');
  }
  const holdMs = options.speculativeHoldMs ?? DEFAULT_SPECULATIVE_HOLD_MS;
  if (!(Number.isFinite(holdMs) && holdMs > 0)) throw new Error(`[agent-sdk] speculativeHoldMs must be a positive number of ms, not ${holdMs}`);
  if (options.prefetchToolCalls !== undefined && typeof options.prefetchToolCalls !== 'function') {
    throw new Error('[agent-sdk] prefetchToolCalls must be a function of the turn');
  }

  const { runner, slots, maxBodyBytes } = host;
  const logger = runner.logger;
  // Compared as digests: equal length whatever was presented, so the comparison takes the same time.
  const expected = credentials.map(digest);
  const isCredential = (header: string | undefined) => {
    const presented = /^Bearer[ ]+(\S+)\s*$/i.exec(header ?? '')?.[1];
    if (!presented) return false;
    const given = digest(presented);
    // Every credential is compared, matched or not.
    return expected.map((e) => crypto.timingSafeEqual(given, e)).includes(true);
  };

  /** The hang-up of each running live-call turn, by turn id: a newer turn that supersedes one stops it here at once. */
  const hangUps = new Map<string, AbortController>();

  // ─── Speculative turns ──────────────────────────────────────────────
  /** A speculative turn this process holds until it is taken. */
  interface HeldTurn {
    gate: SpeculativeTurn;
    sessionId: string;
    clientRef: string;
    /** What `resolveTurn` resolved it to, once it has: null when nothing ran. */
    target: Promise<LiveCallTurnTarget | null>;
    resolveTarget(target: LiveCallTurnTarget | null): void;
    /** Settles once the turn's run has ended: after it, nothing of the turn is stored. */
    ran: Promise<void>;
    endRun(): void;
    hangUp: AbortController | null;
    timer: ReturnType<typeof setTimeout>;
  }
  const held = new Map<string, HeldTurn>();
  /**
   * Turns no longer held, kept for a while: taken (a notice that came before
   * its turn's request was read is kept here too), or cancelled with their
   * discard, so the close path and the `supersedes` path share one.
   */
  const past = new Map<string, { taken: true } | { discarded: Promise<void> }>();
  /** How many past turns are kept, oldest out first. */
  const PAST_TURNS_KEPT = 1_024;
  const remember = (turnId: string, entry: { taken: true } | { discarded: Promise<void> }) => {
    past.delete(turnId);
    past.set(turnId, entry);
    while (past.size > PAST_TURNS_KEPT) past.delete(past.keys().next().value as string);
    const forget = setTimeout(() => {
      if (past.get(turnId) === entry) past.delete(turnId);
    }, holdMs);
    forget.unref?.();
  };

  /** Whether the call service took this turn before its request was read. */
  const takenEarly = (turnId: string): boolean => {
    const known = past.get(turnId);
    return !!known && 'taken' in known;
  };

  /** Holds a speculative turn from the moment its request is read, so a notice or a cancel that comes first finds it. */
  const holdTurn = (request: LiveCallTurnRequest): SpeculativeTurn => {
    const { turnId, sessionId, clientRef } = request;
    const gate = createSpeculativeTurn(turnId, (error) =>
      logger.error('[agent-sdk] Held work of a speculative live-call turn failed when it was taken', { turnId, sessionId, error: messageOf(error) }),
    );
    let resolveTarget!: (target: LiveCallTurnTarget | null) => void;
    let endRun!: () => void;
    const target = new Promise<LiveCallTurnTarget | null>((resolve) => (resolveTarget = resolve));
    const ran = new Promise<void>((resolve) => (endRun = resolve));
    const timer = setTimeout(() => {
      logger.warn('[agent-sdk] A speculative live-call turn was neither taken nor cancelled in time; it is discarded', { turnId, sessionId, holdMs });
      void cancelHeld(turnId, 'expired');
    }, holdMs);
    timer.unref?.();
    held.set(turnId, { gate, sessionId, clientRef, target, resolveTarget, ran, endRun, hangUp: null, timer });
    return gate;
  };

  /** Lets go of a held turn that ran nothing: there is nothing to take or discard. */
  const releaseHeld = (turnId: string) => {
    const entry = held.get(turnId);
    if (!entry) return;
    held.delete(turnId);
    clearTimeout(entry.timer);
    entry.resolveTarget(null);
    entry.endRun();
  };

  /**
   * Cancels a held speculative turn: it is stopped, what it held is dropped,
   * and, once its run has ended, the host's `discardTurn` removes what it
   * stored. The close path and the `supersedes` path share one discard.
   */
  const cancelHeld = (turnId: string, reason: LiveCallDiscardReason): Promise<void> => {
    const entry = held.get(turnId);
    if (!entry) {
      const known = past.get(turnId);
      return known && 'discarded' in known ? known.discarded : Promise.resolve();
    }
    held.delete(turnId);
    clearTimeout(entry.timer);
    entry.gate.cancel();
    entry.hangUp?.abort('superseded');
    logger.info('[agent-sdk] Speculative live-call turn cancelled; nothing of it is kept', { turnId, sessionId: entry.sessionId, reason });
    const discarded = (async () => {
      await entry.ran;
      const target = await entry.target;
      if (!target) return;
      try {
        await options.discardTurn!({ turnId, sessionId: entry.sessionId, clientRef: entry.clientRef, conversationId: target.conversationId, reason });
      } catch (error) {
        logger.error('[agent-sdk] discardTurn failed; what resolveTurn stored for the cancelled turn may still be in its conversation', {
          turnId,
          sessionId: entry.sessionId,
          error: messageOf(error),
        });
      }
    })();
    remember(turnId, { discarded });
    return discarded;
  };

  /** The call service took a turn: what it held goes out, and it carries on. */
  const takeHeld = (notice: Pick<LiveCallTurnTakenNotice, 'sessionId' | 'turnId'>): boolean => {
    const { turnId, sessionId } = notice;
    const entry = held.get(turnId);
    if (!entry) {
      // Its request may not have been read yet: it runs as taken when it is.
      if (speculativeTurns && !past.has(turnId)) remember(turnId, { taken: true });
      logger.debug('[agent-sdk] turn_taken for a turn not held here', { turnId, sessionId });
      return false;
    }
    if (entry.sessionId !== sessionId) {
      logger.warn('[agent-sdk] turn_taken names a turn of another session; it is not taken', { turnId, sessionId });
      return false;
    }
    held.delete(turnId);
    clearTimeout(entry.timer);
    remember(turnId, { taken: true });
    logger.info('[agent-sdk] Speculative live-call turn taken', { turnId, sessionId });
    void entry.gate.take();
    return true;
  };

  const route = (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      refuse(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST');
      return;
    }
    if (!isCredential(req.headers.authorization)) {
      res.setHeader('www-authenticate', 'Bearer');
      refuse(res, 401, 'UNAUTHORIZED', 'Invalid or missing credential');
      return;
    }
    const type = req.headers['content-type'];
    if (type && !/^application\/json\s*(;|$)/i.test(type)) {
      refuse(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'The body must be application/json');
      return;
    }

    void readJsonBody(req, maxBodyBytes).then((body) => {
      if (res.writableEnded) return;
      if (body.status !== 'ok') {
        if (body.status === 'too_large') refuse(res, 413, 'BODY_TOO_LARGE', `The body is larger than ${maxBodyBytes} bytes`);
        else refuse(res, 400, 'INVALID_REQUEST', 'The body is not JSON');
        return;
      }
      // The call service took a speculative turn: answered at once, whatever turn it names.
      if (isLiveCallTurnTaken(body.value)) {
        const notice = readLiveCallTurnTaken(body.value);
        if (!notice.ok) {
          refuse(res, 400, 'INVALID_REQUEST', notice.error);
          return;
        }
        takeHeld(notice.notice);
        res.writeHead(204);
        res.end();
        return;
      }
      const reading = readLiveCallTurnRequest(body.value);
      if (!reading.ok) {
        refuse(res, 400, 'INVALID_REQUEST', reading.error);
        return;
      }
      const request = reading.request;
      // The turns this one replaces stop now, if they still run here: their connections closed, or are closing.
      // One still held as speculative is cancelled, and this turn is resolved only once it is discarded.
      const discarded = Promise.all(request.supersedes.map((id) => cancelHeld(id, 'superseded')));
      for (const id of request.supersedes) hangUps.get(id)?.abort('superseded');

      if (held.has(request.turnId)) {
        refuse(res, 409, 'TURN_RUNNING', `turn ${request.turnId} is already held`);
        return;
      }
      // A speculative turn is held until it is taken, unless the notice that takes it came first.
      const speculative = speculativeTurns && request.input?.endOfTurn?.speculative === true && !takenEarly(request.turnId) ? holdTurn(request) : null;
      const refusal = slots.take(request.turnId, () => serve(request, res, speculative, discarded));
      if (refusal) {
        releaseHeld(request.turnId);
        refuse(res, refusal.status, refusal.status === 409 ? 'TURN_RUNNING' : 'UNAVAILABLE', refusal.error);
      }
    });
  };

  return Object.assign(route, {
    turnTaken: (notice: Pick<LiveCallTurnTakenNotice, 'sessionId' | 'turnId'>) => takeHeld(notice),
    cancelTurn: async (turnId: string) => {
      const was = held.has(turnId);
      await cancelHeld(turnId, 'superseded');
      return was;
    },
    held: () => held.size,
  });

  async function serve(
    request: LiveCallTurnRequest,
    res: ServerResponse,
    speculative: SpeculativeTurn | null,
    discarded: Promise<unknown>,
  ): Promise<void> {
    const { turnId } = request;
    const hangUp = new AbortController();
    const holding = speculative ? held.get(turnId) : undefined;
    if (holding) holding.hangUp = hangUp;
    // The caller closed the connection before the turn's answer ended: it stops the turn, and a
    // speculative turn not yet taken is cancelled.
    const onClose = () => {
      if (res.writableEnded) return;
      if (speculative) void cancelHeld(turnId, 'closed');
      hangUp.abort('superseded');
    };
    res.once('close', onClose);
    hangUps.set(turnId, hangUp);
    const call: LiveCallTurnCallContext = { signal: hangUp.signal, speculative: speculative?.state() === 'held' };
    let ranNothing = true;

    try {
      // A speculative turn this one supersedes is gone from the conversation before this one is resolved.
      await discarded;
      let target: LiveCallTurnTarget | null;
      try {
        target = await options.resolveTurn(request, call);
      } catch (error) {
        logger.error('[agent-sdk] The live-call turn could not be resolved; nothing was run', {
          turnId,
          sessionId: request.sessionId,
          error: messageOf(error),
        });
        refuse(res, 500, 'RESOLVE_FAILED', 'The turn could not be resolved');
        return;
      }
      if (!target) {
        refuse(res, 404, 'UNKNOWN_CLIENT_REF', 'No conversation for this clientRef');
        return;
      }
      holding?.resolveTarget(target);

      const payload = turnPayload(request, target);
      const invalid =
        target.content !== undefined && typeof target.content !== 'string'
          ? 'content must be a string'
          : target.channel !== undefined && !(LIVE_CALL_APPROVAL_CHANNELS as readonly unknown[]).includes(target.channel)
            ? `channel must be one of ${LIVE_CALL_APPROVAL_CHANNELS.join(', ')}`
            : payloadRefusal(payload);
      if (invalid) {
        logger.error('[agent-sdk] resolveTurn answered a turn that cannot run; nothing was run', { turnId, error: invalid });
        refuse(res, 500, 'RESOLVE_FAILED', 'The turn could not be resolved');
        return;
      }

      const stream = openLiveCallEventStream(res, keepAliveMs);
      const relay = relayTurn(turnId, stream, speak);
      ranNothing = false;
      logger.info('[agent-sdk] Live-call turn', {
        turnId,
        sessionId: request.sessionId,
        kind: request.kind,
        conversationId: target.conversationId,
        ...(request.supersedes.length ? { supersedes: request.supersedes } : {}),
        // Facts only: the switches, whether it can look, why not. Never the look's token or the observation.
        ...(request.client?.vision ? { vision: visionFacts(request.client.vision) } : {}),
        // Facts only: how many plans, whether it can start, where a capture stands. Never the token or the update's words.
        ...(request.client?.capture ? { capture: captureFacts(request.client.capture) } : {}),
        // Facts only: whether it can offer, the live device, an open offer. Never the token or the update's words.
        ...(request.client?.handoff ? { handoff: handoffFacts(request.client.handoff) } : {}),
        ...(speculative ? { speculative: speculative.state() } : {}),
      });
      // The host's calls for the turn's start, told which call it is.
      const prefetch = options.prefetchToolCalls;
      const prefetchToolCalls: PrefetchToolCalls | undefined = prefetch
        ? (turn) => prefetch({ ...turn, sessionId: request.sessionId, clientRef: request.clientRef, kind: request.kind })
        : undefined;

      let outcome: TurnOutcome;
      try {
        const greeting =
          request.kind === 'opening' && options.opening ? readLiveCallLine(await options.opening(request, target, call), 'opening’s greeting') : null;
        const holding = readLiveCallLine(
          typeof options.holdingLine === 'function' ? await options.holdingLine(request, target) : options.holdingLine,
          'holdingLine',
        );
        if (holding) relay.holdWith(holding);
        // A caller already gone gets no greeting: the turn stops before it starts, and stores only that.
        outcome = greeting && !hangUp.signal.aborted
          ? // The greeting is stored and shown as its text; its spoken form rides its token to the stream alone.
            await runner.reply(payload, greeting.text, { observe: spokenAs(turnId, greeting, relay.observe), channel: LIVE_CALL_CHANNEL })
          : await runner.run(payload, {
              observe: relay.observe,
              stopSignal: hangUp.signal,
              channel: LIVE_CALL_CHANNEL,
              ...(speculative ? { speculative } : {}),
              ...(prefetchToolCalls ? { prefetchToolCalls } : {}),
            });
      } catch (error) {
        // A turn's own failure is an outcome; this is the host's opening template, or the runtime around the turn.
        logger.error('[agent-sdk] The live-call turn could not run', { turnId, error: messageOf(error) });
        outcome = { status: 'failed', turnId, error: { code: 'WORKER_ERROR', message: messageOf(error), recoverable: false }, cause: error };
      }
      const turnEnded = () => {
        try {
          host.onTurnEnd?.(outcome);
        } catch (error) {
          logger.warn('[agent-sdk] onTurnEnd threw', { turnId, error: messageOf(error) });
        }
      };
      // A speculative turn's end is the host's to hear once it is taken, after its records; never if it is cancelled.
      if (speculative) void speculative.defer(turnEnded);
      else turnEnded();

      if (outcome.status === 'failed') stream.send('error', liveCallError(outcome.error.code));
      else if (outcome.status === 'refused') stream.send('error', liveCallError(outcome.refusedBy === 'beforeTurn' ? 'TURN_DECLINED' : 'TURN_REFUSED'));
      else if (outcome.status === 'stopped' && outcome.stored === false) stream.send('error', liveCallError('TURN_DEADLINE_EXCEEDED'));
      else stream.send('done', relay.ended() ?? (outcome.status === 'stopped' ? { stopReason: outcome.stopReason } : {}));
      stream.end();
    } finally {
      res.off('close', onClose);
      if (hangUps.get(turnId) === hangUp) hangUps.delete(turnId);
      if (holding) {
        // Its run has ended (a target already resolved is kept), so a discard waiting on it goes ahead.
        holding.resolveTarget(null);
        holding.endRun();
        // Nothing ran: a speculative turn still held has nothing to take or discard.
        if (ranNothing && held.get(turnId) === holding) releaseHeld(turnId);
      }
    }
  }
}

/** The turn as the runtime takes it: the host's target, and what the request says. */
function turnPayload(request: LiveCallTurnRequest, target: LiveCallTurnTarget): AgentTurnPayload {
  const context: Record<string, unknown> = { ...(target.context ?? {}) };
  // How the message was entered and how the reply reaches the person are the request's to say.
  delete context[MESSAGE_INPUT_CONTEXT_KEY];
  delete context[REPLY_OUTPUT_CONTEXT_KEY];
  if (request.input) context[MESSAGE_INPUT_CONTEXT_KEY] = request.input;
  if (request.output) context[REPLY_OUTPUT_CONTEXT_KEY] = request.output;
  // The person's page, as its typed turns carry it: the host's own context wins.
  const ui = request.client?.ui;
  for (const [key, value] of [
    [CLIENT_SNAPSHOT_KEY, ui?.oui],
    [CLIENT_KNOWLEDGE_KEY, ui?.uiKnowledge],
    [PAGE_PATH_CONTEXT_KEY, ui?.currentPath],
  ] as const) {
    if (value !== undefined && !(key in context)) context[key] = value;
  }
  return {
    turnId: request.turnId,
    conversationId: target.conversationId,
    userId: target.userId,
    accountId: target.accountId,
    socketRoom: target.socketRoom,
    // An opening's, a glance's, a capture's or a device turn's blank content is no redaction: the model reads the instruction that stands for it.
    content:
      request.kind !== 'message' && !(typeof target.content === 'string' && target.content.trim())
        ? turnMessage(request)
        : (target.content ?? turnMessage(request)),
    context,
    // A call is spoken: an approval is read back, and the person's next words confirm it.
    channel: target.channel ?? 'voice',
    ...(target.userToken ? { userToken: target.userToken } : {}),
    ...(target.approval ? { approval: target.approval } : {}),
    ...(request.supersedes.length > 0 ? { supersedes: request.supersedes } : {}),
    // What the caller's camera shows, for this turn only.
    ...(request.client?.vision ? { vision: request.client.vision } : {}),
    // The session's photo captures. A capture or device turn's update is its message, so it is not said twice.
    ...(request.client?.capture
      ? { capture: request.kind === 'capture' || request.kind === 'device' ? { ...request.client.capture, update: null } : request.client.capture }
      : {}),
    // The call's devices. A device turn's update is its message, so it is not said twice.
    ...(request.client?.handoff
      ? { handoff: request.kind === 'device' ? { ...request.client.handoff, update: null } : request.client.handoff }
      : {}),
  };
}

/** What of a request its turn's message is made from. */
export type LiveCallTurnMessageSource = Pick<LiveCallTurnRequest, 'kind' | 'text' | 'disclosureLine'> & {
  /**
   * On a `capture` turn, its `client.capture.update` is the message. On a
   * `device` turn, its `client.handoff.update` is, followed by a
   * `client.capture.update` that arrived with it.
   */
  client?: { capture?: Pick<TurnCapture, 'update'> | null; handoff?: Pick<TurnHandoff, 'update'> | null } | null;
};

/**
 * What the model reads as the person's message, unless the host's target
 * gives its own `content`: what they said, or for an `opening`, a `glance`, a
 * `capture` and a `device` turn the instruction that stands in for it (a
 * capture's carries what happened, `liveCallCaptureMessage(update)`; a device
 * turn's, `liveCallDeviceMessage(update)`). A host that stores the person's
 * messages stores the same, so its history has a readable row for each turn.
 */
export function liveCallTurnMessage(request: LiveCallTurnMessageSource): string {
  return turnMessage(request);
}

function turnMessage(request: LiveCallTurnMessageSource): string {
  switch (request.kind) {
    case 'opening':
      return liveCallOpeningMessage(request);
    case 'glance':
      return LIVE_CALL_GLANCE_MESSAGE;
    case 'capture': {
      const update = request.client?.capture?.update;
      if (typeof update !== 'string' || !update.trim()) throw new Error('[agent-sdk] A capture turn’s message needs its client.capture.update');
      return liveCallCaptureMessage(update);
    }
    case 'device': {
      const update = request.client?.handoff?.update;
      if (typeof update !== 'string' || !update.trim()) throw new Error('[agent-sdk] A device turn’s message needs its client.handoff.update');
      // Device and capture updates that arrived together are one turn: both are its message.
      const capture = request.client?.capture?.update;
      return typeof capture === 'string' && capture.trim() ? `${liveCallDeviceMessage(update)} ${liveCallCaptureMessage(capture)}` : liveCallDeviceMessage(update);
    }
    default:
      return request.text;
  }
}

/** Where the person is in the page, on a typed turn's context (`AgentMessageContext.currentPath`). */
const PAGE_PATH_CONTEXT_KEY = 'currentPath';

/** The channel the live-call handler's turns run on, as the host's hooks are told. */
export const LIVE_CALL_CHANNEL = 'live-call';

/**
 * The observer for a reply the host wrote itself (an opening's greeting): the
 * runtime streams and stores its `text`, and its token reaches the stream with
 * the line's spoken form and its `speakNow` beside it.
 */
function spokenAs(turnId: string, line: LiveCallSpokenText, observe: TurnEventObserver): TurnEventObserver {
  if (line.speak === undefined && line.speakNow !== true) return observe;
  const marks = {
    ...(line.speak !== undefined ? { [LIVE_CALL_SPEAK_KEY]: line.speak } : {}),
    ...(line.speakNow === true ? { [LIVE_CALL_SPEAK_NOW_KEY]: true } : {}),
  };
  return (event, data) => {
    const own = event === AGENT_SOCKET_EVENTS.TOKEN && !!data && typeof data === 'object' && (data as { turnId?: unknown }).turnId === turnId;
    observe(event, own ? { ...(data as Record<string, unknown>), ...marks } : data);
  };
}

/** A piece of the reply on its way out: what is shown, what is said when it differs, and whether it is said at once. */
type Piece = LiveCallSpokenText;

/** `piece`'s `speakNow`, as the wire carries it: only `true`, else nothing. */
function nowOf(piece: Piece): { speakNow?: true } {
  return piece.speakNow === true ? { speakNow: true } : {};
}

/**
 * `a` then `b`, each stream joined on its own: a spoken form is kept once
 * either piece has one, and the joined piece is said at once if either was.
 */
function joinPieces(a: Piece, b: Piece): Piece {
  const text = a.text + b.text;
  const now = a.speakNow === true || b.speakNow === true ? { speakNow: true } : {};
  return a.speak === undefined && b.speak === undefined ? { text, ...now } : { text, speak: (a.speak ?? a.text) + (b.speak ?? b.text), ...now };
}

/** `piece` with `f` applied to what is shown and to what is said; when it is said is kept. */
function mapPiece(piece: Piece, f: (words: string) => string): Piece {
  return piece.speak === undefined ? { text: f(piece.text), ...nowOf(piece) } : { text: f(piece.text), speak: f(piece.speak), ...nowOf(piece) };
}

/** Whether `piece` neither shows nor says anything. */
function isBlank(piece: Piece): boolean {
  return !piece.text.trim() && !(piece.speak ?? '').trim();
}

/**
 * The turn's events, as the response carries them: its text as `text`, an
 * approval's readback as `readback`, and how it ended, for `done`.
 *
 * With `speak: 'all'` each piece of text is sent as it comes. With
 * `final-round` a round's text is held until the round ends, and sent only
 * when the round is final; the host's holding line, if any, is sent once as
 * the turn's first tool starts, in place of what the model said before it.
 *
 * A token's spoken form (`speak`, `LIVE_CALL_SPEAK_KEY`) goes with it, on the
 * same `text` event: a held round keeps both, joined each on its own, so the
 * round is sent as one piece shown and said alike. So does `speakNow`
 * (`LIVE_CALL_SPEAK_NOW_KEY`), sent only as `true`: a held round carries it
 * when any of its pieces did, and a holding line keeps its own.
 *
 * The readback is sent when the turn has ended, after every piece of its
 * text: it is spoken after what the model said before the call. Its `text` is
 * the preview's `readback`, as shown; its `speak` the host's `spokenReadback`,
 * when it wrote one that differs. It is sent only when the turn read it back
 * (its readback pieces, which are not sent as `text`). A turn that was stopped
 * instead withdrew its approval, so its readback is never sent.
 */
function relayTurn(
  turnId: string,
  stream: LiveCallEventStream,
  speak: LiveCallSpeech,
): { observe: TurnEventObserver; holdWith(line: Piece): void; ended(): { stopReason?: string } | null } {
  let ended: { stopReason?: string } | null = null;
  let readback: LiveCallStreamEvents['readback'] | null = null;
  /** The holding line, until it is said: once a turn. */
  let holdingLine: Piece | null = null;
  /** Whether any text has been sent: what follows is set off from it. */
  let sent = false;
  /** With `final-round`: the text of the round being written, until it ends. */
  let held: { step: number; piece: Piece } | null = null;
  /** Whether the turn read its approval back: only then is the person's next utterance the answer to it. */
  let readBack = false;
  const send = (given: Piece) => {
    // Nothing is shown or spoken before the reply's first words: a reply that is only whitespace (a glance with
    // nothing worth a remark) sends no text at all.
    const piece = sent ? given : mapPiece(given, (words) => words.trimStart());
    // A piece blank in both forms is sent only to have what came before it said at once: never as the first.
    if (!piece.text && !piece.speak && !(sent && piece.speakNow === true)) return;
    stream.send('text', piece);
    sent = true;
  };
  /** Set off from what was already sent, by a paragraph. */
  const setOff = (piece: Piece) => (sent ? mapPiece(piece, (words) => `\n\n${words.trimStart()}`) : mapPiece(piece, (words) => words.trimStart()));
  const ofTurn = (data: unknown): data is Record<string, unknown> =>
    !!data && typeof data === 'object' && (data as { turnId?: unknown }).turnId === turnId;
  return {
    holdWith(line) {
      holdingLine = line;
    },
    observe(event, data) {
      if (!ofTurn(data)) return;
      switch (event) {
        case AGENT_SOCKET_EVENTS.TOKEN: {
          const text = data.text;
          const spoken = data[LIVE_CALL_SPEAK_KEY];
          if (typeof text !== 'string') return;
          // Only `true` is carried: false, absent, or what is not a boolean, reads as a piece spoken as before.
          const now = data[LIVE_CALL_SPEAK_NOW_KEY] === true ? { speakNow: true } : {};
          const piece: Piece = typeof spoken === 'string' ? { text, speak: spoken, ...now } : { text, ...now };
          if (!piece.text && !piece.speak && piece.speakNow !== true) return;
          // The readback goes as its own event, after the turn: never said twice.
          if (data.readback === true) {
            readBack = true;
            return;
          }
          if (speak === 'all') {
            send(piece);
            return;
          }
          const step = typeof data.step === 'number' ? data.step : (held?.step ?? 0);
          // A round that never announced its end is not the one being written now: it is not spoken.
          if (held && held.step !== step) held = null;
          held = { step, piece: held ? joinPieces(held.piece, piece) : piece };
          return;
        }
        case AGENT_SOCKET_EVENTS.ROUND_END: {
          if (speak === 'all') return;
          const round = held && held.step === data.step ? held.piece : null;
          held = null;
          if (data.final !== true || !round || isBlank(round)) return;
          // The round the turn ends with; what was said before it (a holding line) is set off from it.
          send(setOff(round));
          return;
        }
        case AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED: {
          // A call the host prefetched is made before the model's first step, which answers from it: no wait to fill.
          if (data.prefetched === true) return;
          // A tool that asks the person something (a choice) is the turn's end, not a wait.
          const name = data.name;
          if (holdingLine && !(typeof name === 'string' && (USER_INPUT_TOOLS as readonly string[]).includes(name))) {
            send(setOff(holdingLine));
            holdingLine = null;
          }
          return;
        }
        case AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED: {
          const approval = data as unknown as ApprovalRequiredEvent;
          const spokenReadback = approval.preview.spokenReadback;
          readback = {
            approvalId: approval.approvalId,
            text: approval.preview.readback,
            ...(typeof spokenReadback === 'string' && spokenReadback !== approval.preview.readback ? { speak: spokenReadback } : {}),
            expiresAt: new Date(approval.expiresAt).toISOString(),
          };
          return;
        }
        case AGENT_SOCKET_EVENTS.TURN_COMPLETE: {
          if (readback && readBack && data.stopReason === undefined) stream.send('readback', readback);
          const reason = data.stopReason ?? data.endReason;
          ended = typeof reason === 'string' ? { stopReason: reason } : {};
          return;
        }
      }
    },
    ended: () => ended,
  };
}

type BodyReading = { status: 'ok'; value: unknown } | { status: 'too_large' } | { status: 'not_json' };

/**
 * The request's JSON body. A body a framework has already parsed (Express's
 * `json()`) is taken as it is.
 */
function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<BodyReading> {
  const parsed = (req as IncomingMessage & { body?: unknown }).body;
  if (req.readableEnded && parsed !== undefined) {
    if (typeof parsed === 'string' || Buffer.isBuffer(parsed)) return Promise.resolve(parseJson(String(parsed), maxBytes));
    return Promise.resolve({ status: 'ok', value: parsed });
  }
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let done = false;
    const finish = (reading: BodyReading) => {
      if (done) return;
      done = true;
      resolve(reading);
    };
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Past the limit, the rest is read and dropped, so the refusal can still be answered.
      if (size > maxBytes) {
        finish({ status: 'too_large' });
        return;
      }
      if (!done) chunks.push(chunk);
    });
    req.on('end', () => finish(parseJson(Buffer.concat(chunks).toString('utf8'), maxBytes)));
    req.on('error', () => finish({ status: 'not_json' }));
  });
}

function parseJson(text: string, maxBytes: number): BodyReading {
  if (Buffer.byteLength(text) > maxBytes) return { status: 'too_large' };
  try {
    return { status: 'ok', value: JSON.parse(text) };
  } catch {
    return { status: 'not_json' };
  }
}

/** A refusal before the stream opens: a status and `{ error: { code, message } }`. Nothing once the caller has gone. */
function refuse(res: ServerResponse, status: number, code: string, message: string): void {
  if (res.headersSent || res.writableEnded || res.destroyed) return;
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { code, message } }));
}

function digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
