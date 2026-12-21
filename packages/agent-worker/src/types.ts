import type { ApprovalChannel, AttachmentRef, StaffSpeaker, TakeoverChange, TurnStoppedReason, TurnStoppedMarker } from '@ouispec/agent-core';
import type { AttachmentWorkerConfig } from './attachments/store.js';
import type { AttachmentUsage } from './attachments/guard.js';
import type { TurnVision } from './prompt/vision.js';
import type { TurnCapture } from './prompt/capture.js';
import type { TurnHandoff } from './prompt/handoff.js';
import type { TurnStopClient, TurnStopWatch } from './stop/turn-stop.js';
import type { LanguageModel, ProviderOptions } from './model.js';
import type { RealtimeEmitAdapter } from './emit/types.js';
import type { ToolRegistry } from './tools/types.js';
import type { TurnPolicy } from './turn-policy.js';
import type { ToolPolicy } from './authz/tool-policy.js';
import type { UIActionChannel } from './ui/channel.js';
import type { ApprovalStoreClient } from './approvals/client.js';
import type { ApprovalHooks } from './approvals/hooks.js';
import type { AgentTurnChannel } from './runtime/turn-info.js';
import type { ApprovalContinuation, ResumeContinuation, TextOf } from '@ouispec/agent-core';
import type { ResumedTurn } from './resume/resumed-calls.js';
import type { TurnContextPlacement } from './step-messages.js';
import type { StateDigestSetting } from './ui/state-digest.js';
import type { KnowledgePlacement } from './ui/knowledge.js';
import type { PrefetchToolCall } from './tools/prefetch.js';
import type { SpeculativeTurn } from './runtime/speculative.js';

/**
 * Configuration for the agent worker.
 * Platforms provide this to run the orchestration loop.
 */
export interface AgentWorkerConfig {
  tools: ToolRegistry;
  emit: RealtimeEmitAdapter;
  /**
   * The host's AgentApiSurface binding, threaded into ToolExecutionContext
   * so schema-generated tools can call executeIntent. Optional.
   */
  apiSurface?: import('@ouispec/agent-core').AgentApiSurface;
  systemPrompt: string | ((context: SystemPromptContext) => string);
  /**
   * What the host says about the page the turn was sent from (its address, the
   * thing in focus): rendered at the start of the page's own system block, after
   * the system prompt's cache breakpoint, so the system prompt stays the same on
   * every page and every turn reads it from the cache. A host that gives this
   * renders none of it in `systemPrompt`. Called with the same context as
   * `systemPrompt`; null or blank for none.
   */
  pageContext?: (context: SystemPromptContext) => string | null;
  /** The model, from any `ai` library provider. Required. */
  model: LanguageModel;
  /**
   * Provider options that mark a prompt-cache breakpoint, placed after the
   * system prompt (which covers the tools) and at the end of the history.
   * See PROMPT_CACHE_BREAKPOINTS. Omit for a provider that caches on its own.
   */
  promptCacheBreakpoint?: ProviderOptions;
  /**
   * Provider options sent with every model call of every turn, e.g. the
   * thinking the model returns (`{ amazonBedrock: { additionalModelRequestFields:
   * { thinking: { type: 'adaptive', display: 'summarized' } } } }`). Keep them
   * the same for every turn: a thinking setting that changes between calls
   * invalidates the prompt cache. A summary the model returns streams to the
   * turn's room (`agent:reasoning_delta`); it is never stored with the
   * conversation.
   */
  modelProviderOptions?: ProviderOptions;
  maxToolRounds?: number;
  /** The most one model response may write, thinking included. Default 32,000. */
  maxTokens?: number;
  /**
   * The sampling temperature. Default 0.3. `null` sends none: for a model that
   * does not take one (Claude Sonnet 5.5 on Bedrock refuses a request that
   * names it), the model's own sampling is used.
   */
  temperature?: number | null;
  toolTimeoutMs?: number;
  turnDeadlineMs?: number;
  /**
   * Time kept back, before the turn's deadline, for a last step that says what
   * is done and offers to continue. A step starts as the last
   * when a step as long as the turn's longest so far would leave less than this.
   * Default 30 s (`DEFAULT_HAND_BACK_RESERVE_MS`), never more than a quarter of
   * the turn's deadline.
   */
  handBackReserveMs?: number;
  retries?: number;
  /**
   * Whether the model takes a forced tool choice. Default true. `false`, for a
   * model that refuses one (Claude Sonnet 5.5 answers 400 to `tool` and
   * `required`): a step a turn policy forces to a tool is given only that tool
   * and told to call it, and no tool choice is sent.
   */
  forcedToolChoice?: boolean;
  /**
   * Where the turn's context goes: what is true for the whole turn (the clock,
   * how the message was entered and how the reply is delivered, vision and
   * capture lines, the host's `stepContext`).
   *
   * - `'with-message'` (the default): straight after the turn's own user
   *   message, on every step, in the same words. Never after a tool result.
   * - `'after-conversation'`: after the conversation's end on every step, as
   *   0.30 and earlier sent it. After a tool result it reads as the person's
   *   newest message, and a model can drop what the tool said (Claude Haiku
   *   5.5 with thinking off answered a live call’s `look` correctly in 0–6 of
   *   20). In return the next turn reads the whole of this one from the prompt
   *   cache; with the default it writes this turn's tool calls and results to
   *   the cache once more. Choose it only for a model that the turn-context
   *   eval (`evals/turn-context.live-eval.ts`) shows answers from its tool
   *   results with it.
   */
  turnContextPlacement?: TurnContextPlacement;
  /**
   * Whether a choice (`present_options`) waits for a reply. Default false.
   * `true`: a choice offered before the turn has written a word is sent back
   * to the model once, with \`REPLY_BEFORE_CHOICE_ERROR\` (write your reply,
   * then offer the choice again), and the turn goes on: a choice that did not
   * run ends no turn. A second choice with still no reply goes through, so a
   * turn never ends with neither, and never loops. For a product whose panel
   * shows the reply as the answer and the card as the question that follows it.
   */
  requireReplyBeforeChoice?: boolean;
  /**
   * Which of a turn's text is its reply (agent-core's `TEXT_OF`). Default `all`.
   * `final-round`: a round that called tools and was followed by another
   * wrote working text ("Let me look that up"). It is streamed as it is
   * written (`agent:token`), exactly as under `all`, since nothing in the
   * provider's stream says a round will call a tool before its text has
   * ended; but once the round ends (`agent:round_end` with `final: false`)
   * its text is no longer the turn's: it is left out of what the tool policy
   * and `requireReplyBeforeChoice` read as the turn's reply, and the turn is
   * stored without it, its calls and their results kept. The turn's reply is
   * then its final rounds' words, which is what a history read back later
   * shows.
   */
  textOf?: TextOf;
  /** Optional turn policy for product-specific step control. */
  turnPolicy?: TurnPolicy;
  /**
   * Per-tool authorization policy. Evaluated before every tool execution.
   * If omitted, the default policy allows all tools.
   * Policy errors are fail-closed (treated as deny).
   */
  toolPolicy?: ToolPolicy;
  /**
   * The approval store, in the realtime server. A call that needs
   * the user's approval is stored there and the turn stops; without a store,
   * such a call is refused and never runs.
   */
  approvals?: ApprovalStoreClient;
  /**
   * The host's say before an approval is asked for: whether the call may be
   * asked for (`validateBeforeApproval`), and its display copy (`preview`).
   */
  approvalHooks?: ApprovalHooks;
  /**
   * How UI actions reach the client that sent the turn and how its answers
   * come back. Required when a turn's context carries a client
   * snapshot (`context.oui`).
   */
  ui?: {
    channel: UIActionChannel;
    /** How long a UI tool waits for the client's answer. Default 20 s. */
    resultTimeoutMs?: number;
    /**
     * The longest a UI tool waits, in the call, for the outcome of work its
     * action started (a GPU job, an export). Work that ends within it is
     * reported done; work that does not is reported still running, and the
     * turn ends: its outcome is in the page state the next turn reads.
     * Default 20 s (`DEFAULT_JOB_WAIT_MS`).
     */
    jobWaitMs?: number;
    /** Largest page-state payload given to the model, in characters. Default 12000 (`DEFAULT_PAGE_STATE_CHARS`). */
    maxObservationChars?: number;
    /** How much of one action's result the model is given, in characters of JSON. Default 24000 (`DEFAULT_ANSWER_DATA_CHARS`): over it, the longest lists are cut to their first rows and the model is told. */
    maxAnswerDataChars?: number;
    /** Largest index of the page's actions given to the model, in characters. Default 60000 (`DEFAULT_INDEX_CHARS`). */
    maxIndexChars?: number;
    /**
     * What stored history keeps of the pages the conversation was on: a digest
     * of each, made once and never changed, so a later turn can still say what
     * an earlier page showed. Each UI answer keeps one of the page it showed as
     * `shown` (which `answerWithoutState` keeps), and the turn keeps one of the
     * page its message was sent from as `pageAtStart` (`AgentTurnResult`).
     *
     * Left out: the default digest (state-digest.ts `pageDigest`): the surface
     * acted on first, each display's facts by label, each list's count and its
     * first rows' titles. A function: the host's own, given the observations
     * and `{ surfaceId, schemas, at }`; null keeps no digest for that page.
     * `false`: no digest at all, as before 0.38.
     */
    stateDigest?: StateDigestSetting;
    /**
     * A name for what a host's `stateDigest` function writes, which changes
     * whenever what it writes does (for example `dealer-facts-v2`). The worker
     * never reads it; a recording of a conversation (agent-evals) is
     * fingerprinted by it, since a function cannot be, so a recording made
     * with another digest is stale. Required by agent-evals when
     * `stateDigest` is a function.
     */
    stateDigestId?: string;
    /** The longest a page's digest is, in characters. Default 600 (`DEFAULT_STATE_DIGEST_CHARS`). */
    maxStateDigestChars?: number;
    /**
     * Where the page's knowledge (`context.uiKnowledge`: the entries and
     * workflows of the page the user is on) goes. The app's map is in the
     * system prompt either way.
     * - `'prompt'` (default): in the system prompt after the map, within
     *   12,000 characters (`KNOWLEDGE_PROMPT_CHARS`), as before this option.
     *   The system prompt then changes with the page, so a turn sent from
     *   another page writes the prompt cache again from its start.
     * - `'index'`: the system prompt carries the map only, the same on every
     *   page of a build, so it is read from the cache. The page's entries and
     *   workflows are listed by title only after the conversation, beside the
     *   page's newest state, in `<page_knowledge>` (`knowledgeIndexText`), and
     *   the model reads each with `ui_guide` (`entry`, `workflow`, or `page`
     *   for another page).
     * - `'page-block'`: the system prompt carries the map only, as with
     *   `'index'`, and the page's knowledge goes whole (within the same 12,000
     *   characters as `'prompt'`) into the page's own system block, beside the
     *   page's index, behind a cache breakpoint of its own. Nothing is taken
     *   from what the model reads: the system prompt is the same on every page
     *   of a build, so every turn reads it from the cache, and only the page's
     *   block is written again when the page changes.
     */
    knowledgePlacement?: KnowledgePlacement;
  };
  /**
   * Called with what the turn produced, after its last step and before the
   * client is told the turn is complete. A host stores the turn's messages
   * here, so that a message the person sends the moment the turn completes is
   * answered from a history that holds it: told first and stored after, the
   * next turn read a history without the turn that had just finished, and the
   * model did its work again.
   *
   * It is awaited. If it rejects, the rejection is logged and the turn still
   * completes: a turn that answered is not turned into a failure by its record.
   *
   * A stopped turn calls it too, with what it had produced and `stopped`
   *: stored first, announced after, on both paths.
   */
  beforeTurnComplete?: (turn: Pick<AgentTurnResult, 'rounds' | 'usage' | 'newMessages' | 'stopped' | 'pageAtStart'>) => Promise<void>;
  /**
   * Called after each round that is not the turn's last, once its tool calls
   * have their results, with the turn's messages so far: what
   * `beforeTurnComplete` would be given if the turn ended there (`newMessages`,
   * in the same form), and how many rounds have ended (`rounds`). A host keeps
   * them as the turn runs, so a process that dies mid-turn does not lose the
   * rounds it finished (the runtime's `checkpointMessages`).
   *
   * Not awaited: the turn goes on at once. What it throws is logged, and the
   * turn goes on. Not called for a round that ends the turn, a round the model
   * declined, or one cut off having said and called nothing:
   * `beforeTurnComplete` follows with the whole turn, and is what the turn is.
   */
  afterRound?: (turn: Pick<AgentTurnResult, 'rounds' | 'newMessages' | 'pageAtStart'>) => void;
  /**
   * Where the turn hears that it was asked to stop: the
   * person's Stop, or a newer message superseding it. Without one, or without
   * `stopWatch` on the turn's input, a turn cannot be stopped.
   */
  stops?: TurnStopClient;
  /**
   * How long after a stop an answer already on its way is still waited for,
   * before its call is stored as sent with its outcome unknown. Default 2 s.
   */
  stopGraceMs?: number;
  /**
   * The host's file area. With it, a turn's files are given to
   * the model with its message, and the attachment tools reach the
   * conversation's files. Without it a turn's attachments are left out.
   */
  attachments?: AttachmentWorkerConfig;
}

export interface SystemPromptContext {
  userId: string;
  accountId: string;
  context?: Record<string, unknown> | null;
}

/**
 * Input for a single agent turn.
 */
export interface AgentTurnInput {
  turnId: string;
  conversationId: string;
  userId: string;
  accountId: string;
  socketRoom: string;
  content: string;
  context?: Record<string, unknown> | null;
  history?: TurnHistoryMessage[];
  /**
   * Memory the host keeps beside the conversation, such as an index of work
   * notes: the last part of the turn's context, which every step sends straight
   * after the turn's message, in the same words (`turnContextPlacement`; never
   * after a tool result, where the model reads it as the person's newest
   * message). It is never stored as part of a message, so the messages before
   * it are sent the same way every turn and read from the prompt cache.
   */
  stepContext?: string;
  userToken?: string;
  /**
   * Set on the turn that follows the user's decision on an approval card: the
   * token to redeem, or that they declined. Never in the
   * message text.
   */
  approval?: ApprovalContinuation;
  /**
   * Set on the turn a tab starts by itself when work the assistant started
   * finished after the turn that started it had ended: the requests whose
   * final answers the turn reads from the realtime server and gives the model
   * as the later results of the calls that started the work. Never with
   * `approval`.
   */
  resume?: ResumeContinuation;
  /**
   * The turn's watch for a stop, when the caller opened it before this call:
   * the turn runner does, before it reads history, so a stop asked for while
   * the turn waited is heard first. Without it, one is opened from
   * `config.stops`.
   */
  stopWatch?: TurnStopWatch;
  /**
   * How long this process has left, in ms, when the host knows (a Lambda's
   * remaining time). A stopped turn stores and announces within it.
   */
  remainingMs?: () => number;
  /**
   * The files attached to the turn's message, by reference:
   * given to the model with it, through `config.attachments`.
   */
  attachments?: AttachmentRef[];
  /**
   * Whether the model may look at the person's camera on this turn (a live
   * call's `client.vision`): with `canLook` it has the `look` tool, answered
   * in words (vision/look-tool.ts), and is told when to use it; otherwise it
   * is told it cannot see them and why (prompt/vision.ts). No picture.
   */
  vision?: TurnVision;
  /**
   * The session's photo captures (a live call's `client.capture`): with plans
   * and a control route, the `capture_start`, `capture_status` and
   * `capture_stop` tools (capture/capture-tools.ts), and a line telling the
   * model when to offer each plan and where a running capture stands
   * (prompt/capture.ts). Words only: no photo.
   */
  capture?: TurnCapture;
  /**
   * The call moving between the caller's devices (a live call's
   * `client.handoff`): with a control route, the `call_handoff`
   * tool (handoff/handoff-tool.ts), and a line telling the model when to
   * offer it, which device the call is on and what just happened to the
   * devices (prompt/handoff.ts). Words only: never the code or the link.
   */
  handoff?: TurnHandoff;
  /**
   * How the turn reached the runtime, as the host's hooks are told
   * (`AgentTurnInfo.channel`). Default `direct`.
   */
  channel?: AgentTurnChannel;
  /**
   * Where the person is: `ui` (the default), where an approval is the card; or
   * a conversation channel (`chat`, `sms`, `voice`, `phone`), where the
   * readback is sent as the turn's last words and the next message confirms
   * it. The model is told about approvals in that channel's terms. The turn
   * payload's `channel`.
   */
  approvalChannel?: ApprovalChannel;
  /**
   * The calls the host asked for at turn start (`prefetchToolCalls`), or the
   * promise of them: each is run through the same path as a model's call, and
   * recorded as the turn's first assistant tool call and its results, before
   * the model's first step (tools/prefetch.ts). The turn runner sets it.
   */
  prefetch?: ReadonlyArray<PrefetchToolCall> | Promise<ReadonlyArray<PrefetchToolCall>>;
  /**
   * Set on a live call's speculative turn, started before it was taken
   * (runtime/speculative.ts): a call to a tool that is not read-only
   * (`isReadOnlyTool`) waits until the turn is taken, and never runs if it is
   * cancelled. The turn runner holds the turn's room events and stores with
   * the same gate.
   */
  speculative?: Pick<SpeculativeTurn, 'state' | 'whenTaken'>;
}

/**
 * Rich history message — supports full conversation state including tool calls and results.
 * This is the format integrators prepare from their conversation store.
 */
export type TurnHistoryMessage =
  | {
      role: 'user';
      content: string;
      /** The files the person attached to this message: the model reads their reference lines. */
      attachments?: AttachmentRef[] | null;
      /**
       * The digest of the page the message was sent from, as its turn gave it
       * (`AgentTurnResult.pageAtStart`). The model reads it as a short note
       * after the message (`<page_at_start>`), in the words the turn itself
       * sent, so a later turn can say what that page showed.
       */
      pageAtStart?: string | null;
    }
  | {
      role: 'assistant';
      content: string | null;
      tool_calls?: ToolCallRef[];
      /**
       * Set on the last assistant message of a turn that was stopped
       * (`TurnMessage.stopped`, as the host stored it). The model is told so
       * after the message's text.
       */
      stopped?: TurnStoppedMarker | null;
    }
  | { role: 'tool'; content: string; tool_call_id: string; name?: string }
  /**
   * A person on the staff: a message they wrote to the
   * customer, or, with `takeover` and no content, where they took the
   * conversation over or handed it back. The model reads it under their name
   * as the business's side of the conversation, never as its own words.
   */
  | { role: 'staff'; content: string | null; speaker: StaffSpeaker; takeover?: TakeoverChange | null };

export interface ToolCallRef {
  id: string;
  type?: string;
  function: {
    name: string;
    arguments: string;
  };
}

/**
 * Result from a completed agent turn.
 */
export interface AgentTurnResult {
  rounds: number;
  usage: {
    /** Input tokens summed over every round of the turn — what the turn cost. */
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    /**
     * Input tokens on the LARGEST single round — what the context window sees.
     * Compare a context ceiling against this, never against `promptTokens`:
     * the sum grows with round count and reports a context problem that is not
     * there while staying silent about one that is.
     */
    peakPromptTokens: number;
    /** Prefix tokens served from cache. Zero across a multi-round turn means the cache is being missed. */
    cacheReadTokens: number;
    /** Prefix tokens written to cache — expected on the first round of a turn. */
    cacheWriteTokens: number;
  };
  newMessages: TurnMessage[];
  /**
   * Approvals this turn found expired undecided and claimed: their "expired,
   * not run" results are in `newMessages`. Once the host has stored those
   * messages, confirm each with the approval store (`confirmExpirySettled`),
   * or the claim lapses and a later turn stores the result again. The turn
   * runner does this after `persistMessages`.
   */
  settledApprovals?: string[];
  maxRoundsReached: boolean;
  /**
   * Why the turn ended: which bound or condition terminated the loop, or
   * that it was stopped (`user_stop`, `superseded`).
   */
  stopReason:
    | 'present_options'
    | 'awaiting_approval'
    | 'step_count'
    // Time was short, so the turn's last step said what was done and offered to
    // continue.
    | 'time_limit'
    | 'token_budget'
    | 'deadline'
    // Every attempt at a step reached the output limit before it said or called anything.
    | 'output_limit'
    // The model declined to continue (finish reason `content-filter`: Bedrock's `content_filtered`, the
    // API's `refusal`). Its output was discarded and the person was told.
    | 'refused'
    | 'complete'
    | 'error'
    | TurnStoppedReason;
  /**
   * Set when the turn was stopped: `newMessages` is what it had produced, each
   * call with exactly one result, the last assistant message marked.
   */
  stopped?: TurnStoppedMarker;
  /**
   * `false` when the turn was stopped and what it had produced could not be
   * stored (`beforeTurnComplete` failed or ran out of time). A turn that ran
   * out of time and stored nothing is recorded as such, not as stopped
   *.
   */
  stored?: false;
  /** What the turn gave the model of its files, when the host has a file area. */
  attachments?: AttachmentUsage;
  /** Set on a turn resumed after work: which requests it reported, could not read, and left out. */
  resumed?: ResumedTurn;
  /**
   * The digest of the page the person's message was sent from (the turn's
   * `context.oui` snapshot, `ui.stateDigest`), made when the turn began. The
   * host writes it on the turn's stored user message and hands it back in
   * history as that message's `pageAtStart`: the model was sent the message
   * with it, so a history without it reads that message differently from the
   * turn that sent it. Absent on a turn with no page, no digest, or no message
   * of the person's (an approval's continuation, a resumed turn).
   */
  pageAtStart?: string;
  /**
   * Set when the turn ended at a step that wrote its reply and made only calls
   * to answerless tools (`RegisteredTool.answerless`), which all succeeded: the
   * model was not called again to read their answers. `tools` names them, in
   * the order they were called. The turn's `stopReason` is `complete`.
   */
  answerlessEnd?: AnswerlessEnd;
  /**
   * How many of the turn's calls had input, or a list or object in it, that
   * arrived as JSON text and ran as what it spells (tools/input-validation.ts),
   * when any did: each a call that would otherwise have been refused and made
   * again.
   */
  coercedJsonString?: number;
}

/** How a turn ended on answerless calls (`AgentTurnResult.answerlessEnd`). */
export interface AnswerlessEnd {
  /** The answerless tools the last step called, in order. */
  tools: string[];
  /** Set when any of those calls arrived as a trailer (`RegisteredTool.trailer`). */
  trailer?: true;
  /** How many of them arrived as trailers, when any did. */
  trailers?: number;
  /**
   * How many of those trailers wrote nothing, when any did: one that could not
   * be read, or whose tool refused or failed it. The reply stood and the turn
   * ended; the call is stored with its error, so a later turn writes it again.
   */
  failedTrailers?: number;
}

export interface TurnMessage {
  role: 'assistant' | 'tool';
  content: string | null;
  toolCalls?: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  toolCallId?: string;
  name?: string;
  /**
   * On the last assistant message of a stopped turn. The host
   * stores it with the message and hands it back in history
   * (`TurnHistoryMessage.stopped`). A message that has only the marker carries
   * the marker's line as its `content`, so it is never empty.
   */
  stopped?: TurnStoppedMarker;
}
