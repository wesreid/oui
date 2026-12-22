/**
 * Agent Orchestrator — powered by Vercel AI SDK.
 *
 * The model is the host's: any `ai` library model, passed in configuration
 * ("Model"). The core names no provider. The AI SDK handles:
 *   - each provider's wire format (internal, never exposed)
 *   - tool_use / tool_result pairing (automatic, no manual repair needed)
 *   - Multi-round tool loops (via stopWhen)
 *   - True token streaming with coalescing
 *   - Step callbacks for logging
 *   - Error categorization and retries
 *
 * Our value-add stays:
 *   - UI tools from the client's OUI surfaces, answered by the client
 *   - Schema-based tool loading
 *   - Persona/prompt compilation
 *   - Emit adapter (realtime socket streaming)
 *   - ApiSurface binding for tool execution
 *   - Configurable TurnPolicy for product-specific step control
 */
import { randomUUID } from 'node:crypto';
import { streamText, dynamicTool, jsonSchema, isStepCount, wrapLanguageModel, NoSuchToolError } from 'ai';
import type { ModelMessage, AssistantModelMessage, ToolModelMessage, TextPart, ToolCallPart } from 'ai';
import {
  AGENT_SOCKET_EVENTS,
  argsHash,
  approvalReceiptAudience,
  canonicalJson,
  isTurnEndReason,
  staffMessageNote,
  takeoverNote,
  turnStoppedNote,
  turnStoppedResultsNote,
  type ApprovalChannel,
  type ApprovalContinuation,
  type ApprovalRequiredEvent,
  type ResumeContinuation,
  type TurnStoppedMarker,
} from '@ouispec/agent-core';
import { DEFAULT_STOP_GRACE_MS, TurnStopped, stopOf, watchTurnStop, type TurnStopState } from './stop/turn-stop.js';
import { stoppedTurnMessages, type RecordedCall, type RecordedStep } from './stop/partial.js';
import { resultText, stoppedNotRun, stoppedWhileRunning } from './stop/results.js';
import type { AgentWorkerConfig, AgentTurnInput, AgentTurnResult, AnswerlessEnd, TurnMessage, TurnHistoryMessage } from './types.js';
import type { RegisteredTool, ToolCallApproval, ToolExecutionContext, ToolExecutionResult } from './tools/types.js';
import { defaultTurnPolicy, type StepTool, type TurnPolicy } from './turn-policy.js';
import { createStepClock, timeHandBackNote } from './time-hand-back.js';
import { createReasoningRelay } from './reasoning-relay.js';
import { evaluateToolPolicySafe } from './authz/tool-policy.js';
import { createToolInputValidator, INPUT_AS_TEXT } from './tools/input-validation.js';
import { jsonBytes } from 'oui-spec/spec';
import { CLIENT_SNAPSHOT_KEY, readClientPage, withoutClientUI } from './ui/snapshot.js';
import {
  KNOWLEDGE_PROMPT_CHARS,
  KNOWLEDGE_TOOL,
  knowledgeIndexText,
  knowledgeTool,
  readClientKnowledge,
  readKnowledgePlacement,
  renderClientKnowledge,
  withClientKnowledge,
  type ReadPageKnowledge,
} from './ui/knowledge.js';
import { answerWithoutState, withStatesAtEnd } from './ui/page-state-at-end.js';
import { readStateDigestSetting, stateDigestOf } from './ui/state-digest.js';
import { withPageAtStart } from './ui/page-at-start.js';
import { readTurnContextPlacement, stepMessages as forStep, STEP_NOTE_CLOSE, STEP_NOTE_OPEN, withCallResults } from './step-messages.js';
import { EVERY_TOOL, offeredTools, renderPieces, renderRule, type OfferedTools, type ToolRule } from './prompt/step-tools.js';
import {
  asTrailers,
  assertTrailerTools,
  createTrailerStream,
  requestDigest,
  trailerCallId,
  trailerCloser,
  trailerNotTakenError,
  trailerOpener,
  trailerParams,
  trailerRule,
  unreadableTrailerError,
  type ReadTrailer,
} from './tools/trailer.js';
import { systemPromptForTools } from './prompt/builder.js';
import { FIND_TOOL, PRESENT_OPTIONS_TOOL } from './tools/sdk-tool-names.js';
import { clockText, readClientTimeZone } from './prompt/clock.js';
import { readClientMessageInput, spokenInputText } from './prompt/spoken-input.js';
import { readClientReplyOutput, spokenReplyText } from './prompt/spoken-reply.js';
import { visionText } from './prompt/vision.js';
import { lookTool } from './vision/look-tool.js';
import { captureText } from './prompt/capture.js';
import { captureTools } from './capture/capture-tools.js';
import { handoffText } from './prompt/handoff.js';
import { handoffTool } from './handoff/handoff-tool.js';
import { AttachmentGuard } from './attachments/guard.js';
import { attachmentDataNote, turnAttachmentParts, withReferenceLines, withTurnAttachments, withoutLeftOut } from './attachments/content.js';
import { attachmentTools } from './attachments/tools.js';
import {
  acceptsMediaType,
  attachmentIdsIn,
  attachmentNameForModel,
  isWorkingRound,
  misplacedAttachmentInputs,
  readTextOf,
  workingSteps,
  type AttachmentRef,
} from '@ouispec/agent-core';

const ATTACHMENT_LIST_HINT = 'attachment_list lists the files that can.';
import {
  buildUITools,
  createPageSight,
  DefinitionUnavailable,
  fitNotes,
  jobWaitOf,
  laterAnswerFor,
  UI_ACT_TOOL,
  UI_DESCRIBE_TOOL,
  UI_READ_TOOL,
  UI_WAIT_TOOL,
  type RunningWorkLog,
} from './ui/ui-tools.js';
import {
  ambiguousNameError,
  DEFAULT_INDEX_CHARS,
  indexFit,
  indexText,
  LINE_SAYS_ALL,
  pageActions,
  pageFingerprint,
  resolveActionName,
  type HeldDefinitions,
  type PageSurface,
} from './ui/page-index.js';
import { RESUME_READ_WAIT_MS, resumedCalls, resumeNote, storedToolCall, type ResumedCall, type ResumedTurn } from './resume/resumed-calls.js';
import { describeSchema } from './ui/outline.js';
import { createUISequence, type UISlot } from './ui/ui-sequence.js';
import { actionCallAsUiAct } from './ui/action-as-tool.js';
import { createTurnLedger } from './turn-ledger.js';
import { isReadOnlyTool } from './tools/read-only.js';
import { readPrefetchCalls, type PrefetchToolCall } from './tools/prefetch.js';
import { DEFAULT_PAGE_STATE_CHARS, observationSchemas, observationsText, pageStateFit } from './ui/observations.js';
import { approvalConfirmedBy, approvalRequirement, approvalToolNote, VOICE_APPROVAL_CHANNELS, type ApprovalRequirement } from './approvals/requirement.js';
import { buildApprovalPreview, declaredTitle } from './approvals/preview.js';
import { readHostPreview, readValidation, type ApprovalHookContext, type ApprovalValidation } from './approvals/hooks.js';
import { turnInfoOf } from './runtime/turn-info.js';
import { conversationEmitAdapter } from './emit/conversation.js';
import { startCallClock, stepClockFields, turnTiming, type CallClock } from './call-clock.js';
import {
  approvalMarker,
  approvedExpiredMarker,
  expiredNote,
  markedResult,
  notRunResult,
  ranNote,
  refusedNote,
  resolveContinuation,
  unavailableNote,
  waitingCalls,
  withdrawnMarker,
  type ApprovalMarker,
} from './approvals/continuation.js';

const DEFAULT_MAX_ROUNDS = 12;
/**
 * The most one step may write. A model that thinks before it answers (Claude
 * Sonnet 5.5 does unless told not to) spends its thinking from this budget
 * before it says or calls anything. At 4,096, a request that needed planning
 * (a five-part animation, dev, 2026-10-08) used all of it thinking, twice, and
 * the turn ended having said and done nothing.
 */
const DEFAULT_MAX_TOKENS = 32_000;
/**
 * How many times a step cut off at the output limit, having said and called
 * nothing, is run again. Its output is discarded, and the step that replaces it
 * is told to plan less before it acts.
 */
const OUTPUT_LIMIT_RETRIES = 1;
/** What a step cut off at the output limit, having said and called nothing, is told when it runs again. */
const OUTPUT_LIMIT_NOTE =
  'Your last attempt at this step reached the output limit while you were still working out what to do, before you said or called anything, so it was discarded. Plan less before acting: say in one sentence what you will do first, make those calls, and take the rest in later steps.';
/** What the person is told when every attempt at a step was cut off that way. */
const OUTPUT_LIMIT_REPLY =
  'I ran out of room while working out how to do this, before I could start, so nothing was changed. Could you ask for it one part at a time?';
/**
 * What the person is told when the model declined to continue (finish reason
 * `content-filter`: Bedrock's `content_filtered`, the API's `refusal`). The
 * declined step is not run again: the same request is declined again, and a
 * turn that said nothing left the person waiting with no reply (dev,
 * 2026-12-04, four messages in a row).
 */
const REFUSED_REPLY =
  'I couldn’t continue with that: the model declined to answer this part of our conversation, so nothing more was changed. Could you say what you want next in other words, or start a new chat for it?';
const DEFAULT_TEMPERATURE = 0.3;
const DEFAULT_TOOL_TIMEOUT_MS = 30_000;
const DEFAULT_UI_RESULT_TIMEOUT_MS = 20_000;
/** Time left, before the turn's deadline, for the model to answer after waiting on a UI action's work. */
const UI_ANSWER_MARGIN_MS = 45_000;
/** The tools the model works the page with: a host tool of one of these names is withheld. */
const UI_TOOL_NAMES: ReadonlySet<string> = new Set([UI_ACT_TOOL, UI_DESCRIBE_TOOL, UI_READ_TOOL, UI_WAIT_TOOL, FIND_TOOL]);

/**
 * Tools that hand the turn back to the user. The turn stops after any of them:
 * the model must not carry on as if the user had already answered.
 */
export const USER_INPUT_TOOLS = ['present_options', 'confirm_action', 'request_user_decision'] as const;

/** The choice built-in, which `requireReplyBeforeChoice` holds to a reply. */
export { PRESENT_OPTIONS_TOOL };

/**
 * What the model is told of a call to a tool its step does not offer (or one
 * that does not exist): it did not run, nothing reached the user, and the
 * step goes on. `ai` answers such a call with its own error (`AI_NoSuchToolError`)
 * and runs nothing; this is the result the model reads in its place.
 */
export function unavailableToolError(toolName: string, trailer = false): string {
  // A trailer tool is written after the reply, never called (tools/trailer.ts).
  if (trailer) return trailerNotTakenError(toolName);
  return (
    `"${toolName}" is not one of the tools you can use now, so the call did not run and nothing was shown to the user. ` +
    'Carry on with the tools you have, or answer in words.'
  );
}

/** What the model is told when `requireReplyBeforeChoice` sends a choice back. */
export const REPLY_BEFORE_CHOICE_ERROR =
  'Not shown. Your reply is the plain text you write outside any tool call, and you have written none: the card, its context included, is not the reply. ' +
  'Write one or two sentences now, as text (what you found or did), then call present_options again.';

/**
 * How the page's index says its actions are run. The tools that work the page
 * are named only to a step that offers them (prompt/step-tools.ts).
 */
const RUN_AN_ACTION: ToolRule = {
  tools: [UI_ACT_TOOL],
  text: ` Run an action with ${UI_ACT_TOOL}`,
  within: [{ tools: [UI_DESCRIBE_TOOL], text: `; ${UI_DESCRIBE_TOOL} says what one takes` }, '.'],
};

/**
 * The tools a step offers the model, by the names it calls them, from the
 * turn's tools and what the step is held to: none with `toolChoice: 'none'`,
 * the one it must call with a forced choice, else its active tools (all the
 * turn's when none are named). Everything that writes the step's prompt is
 * told this one value.
 */
export function stepOfferedTools(
  turnTools: readonly string[],
  held: { toolChoice?: 'auto' | 'none' | 'required' | { type: 'tool'; toolName: string }; activeTools?: readonly string[] },
): OfferedTools {
  const { toolChoice, activeTools } = held;
  if (toolChoice === 'none') return offeredTools([]);
  if (typeof toolChoice === 'object') return offeredTools(turnTools.filter((name) => name === toolChoice.toolName));
  return offeredTools(activeTools ? turnTools.filter((name) => activeTools.includes(name)) : turnTools);
}

/** What a step is held to: the host's policy, or the hand-back for time. */
type StepPolicy = Awaited<ReturnType<TurnPolicy['prepareStep']>>;

type AgentLogNamespace = 'agent:turn' | 'agent:llm' | 'agent:tool' | 'agent:prompt' | 'agent:stream' | 'agent:ui';

function log(level: 'info' | 'warn' | 'error' | 'debug', ns: AgentLogNamespace, message: string, data?: Record<string, unknown>): void {
  const entry = { level, ns, message, timestamp: new Date().toISOString(), ...data };
  if (level === 'error') console.error(JSON.stringify(entry));
  else if (level === 'warn') console.warn(JSON.stringify(entry));
  else console.log(JSON.stringify(entry));
}

type AiTool = ReturnType<typeof dynamicTool>;

/** What one call came to: the text the model reads as its result, and whether the tool itself ran. */
interface CallOutcome {
  text: string;
  ran: boolean;
  /** A prefetched call that would need the person's approval: it is not made, and nothing of it is recorded. */
  dropped?: true;
}

/** A call refused before its tool ran. */
const notRun = (payload: Record<string, unknown>): CallOutcome => ({ text: JSON.stringify(payload), ran: false });

/**
 * What the model is given of a tool's result, and whether it succeeded.
 * Built-in tools (present_options, etc.) return the raw payload directly,
 * while schema and UI tools return `{ success, data, error }`. A failed call
 * that still carries data (a UI action's page state) keeps its error message
 * beside the data on the way to the model.
 */
function callResultPayload(result: unknown): { payload: unknown; success: boolean; wrapped: boolean } {
  const wrapped = !!result && typeof result === 'object' && 'success' in result;
  if (!wrapped) return { payload: result, success: true, wrapped };
  const r = result as ToolExecutionResult;
  const payload = !r.success && r.data !== undefined && r.error ? { error: r.error, ...(r.data as Record<string, unknown>) } : (r.data ?? r.error ?? null);
  return { payload, success: r.success, wrapped };
}

/**
 * Run a complete agent turn using the Vercel AI SDK.
 *
 * A turn runs in one or more segments. Each segment is one `streamText` call
 * with a fixed tool set. When a UI action changes what the client's page
 * offers (navigating is the common case), the segment ends and the turn
 * continues in a new one whose tools are the new page's. The
 * round cap counts across segments.
 */
export async function runAgentTurn(
  hostConfig: AgentWorkerConfig,
  input: AgentTurnInput,
): Promise<AgentTurnResult> {
  // Each turn event says its conversation: one person's tabs may share a room (emit/conversation.ts).
  const config: AgentWorkerConfig = { ...hostConfig, emit: conversationEmitAdapter(hostConfig.emit, input.conversationId) };
  const maxRounds = config.maxToolRounds ?? DEFAULT_MAX_ROUNDS;
  const maxTokens = config.maxTokens ?? DEFAULT_MAX_TOKENS;
  // null: the model takes no temperature, so none is sent.
  const temperature = config.temperature === null ? undefined : config.temperature ?? DEFAULT_TEMPERATURE;
  const toolTimeoutMs = config.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
  const turnDeadlineMs = config.turnDeadlineMs ?? 240_000; // 4 min, below the 5 min Lambda ceiling
  const retries = config.retries ?? 3;
  const uiResultTimeoutMs = config.ui?.resultTimeoutMs ?? DEFAULT_UI_RESULT_TIMEOUT_MS;
  const uiJobWaitMs = jobWaitOf({ jobWaitMs: config.ui?.jobWaitMs });

  if (!config.model) {
    throw new Error('[agent-sdk] config.model is required: pass an `ai` library model');
  }
  if (input.resume && input.approval) {
    throw new Error('[agent-sdk] A turn carries resume or approval, never both: it continues one thing.');
  }
  // The host's tools the model writes after its reply instead of calling (tools/trailer.ts): refused
  // here when one cannot be, for a host whose resolver gives the turn its tools. None for most hosts,
  // which are then given exactly what they were before.
  assertTrailerTools(config.tools.tools, config.model);
  const trailerTools = config.tools.tools.filter((t) => t.trailer === true);
  const trailerNames = trailerTools.map((t) => t.name);
  const trailerNameSet: ReadonlySet<string> = new Set(trailerNames);
  const trailerRules = trailerTools.map(trailerRule);
  const { turnId, socketRoom } = input;
  // The turn as every host hook is told of it: its id, its channel, how its message was entered.
  const turnInfo = turnInfoOf(input, input.channel, input.approvalChannel);
  // Where the person is: in a UI an approval is the card; on a conversation channel, the readback.
  const approvalChannel: ApprovalChannel = input.approvalChannel ?? 'ui';
  /**
   * How a call's approval is given: in the turn's channel, a UI action's too on
   * voice, phone and chat, where the readback approves it as its card does
   *; a UI action's on SMS by its card on the person's screen.
   */
  const confirmedBy = (t: RegisteredTool): ApprovalChannel => approvalConfirmedBy(approvalChannel, t.kind);

  log('info', 'agent:turn', 'Turn started', {
    turnId,
    conversationId: input.conversationId,
    userId: input.userId,
    historyLength: input.history?.length ?? 0,
    contentLength: input.content.length,
    maxRounds,
    maxTokens,
    temperature,
    ...(input.resume ? { resumed: { requestIds: input.resume.requestIds } } : {}),
  });

  // ─── The client's UI ─────────────────────────────────────────
  // The turn carries the surfaces of the client that sent it. They are the only
  // source of UI tools, so the tools always describe the page the user is on.
  const client = readClientPage(input.context ?? null);
  if (client && !config.ui) {
    throw new Error(
      '[agent-sdk] The turn carries UI surfaces but the worker has no UI action channel (config.ui): ' +
        'its UI actions could be sent but never answered.',
    );
  }
  // What stored history keeps of each page: the default digest, the host's, or none (state-digest.ts).
  const stateDigest = readStateDigestSetting(config.ui?.stateDigest);
  // The page the person's message was sent from, kept with the message (page-at-start.ts): made now,
  // and sent with the message in the words the history gives it later. An approval's continuation and a
  // resumed turn carry no message of the person's to keep it on.
  const pageAtStart =
    client && !input.approval && !input.resume && (input.content.trim() || (input.attachments?.length ?? 0) > 0)
      ? stateDigestOf(
          client.observations,
          { surfaceId: null, schemas: observationSchemas(client.page), at: 'pageAtStart' },
          stateDigest,
          config.ui?.maxStateDigestChars,
          (level, message, data) => log(level, 'agent:ui', message, { turnId, ...data }),
        )
      : null;
  // What the page offers, in index: kept current by every answer.
  let currentPage: PageSurface[] = client?.page ?? [];
  // The turn's UI actions run one at a time, in the order the model called them (ui-sequence.ts).
  const uiSequence = createUISequence();
  // The page as the turn's snapshot gave it, under the client's hash for it.
  if (client) uiSequence.record(client.page, client.surfacesHash);
  // The definitions the turn holds: those a client sent, and those fetched since.
  const heldDefinitions: HeldDefinitions = client?.held ?? new Map();
  // Whether the page can be seen: nothing that changes it runs while it cannot.
  const sight = createPageSight();
  const uiCounts = { describes: 0, reads: 0, acts: 0, guides: 0, waits: 0, finds: 0 };
  // Work the turn's actions started that was still running when their calls answered: what ui_wait waits for.
  const runningWork: RunningWorkLog = new Map();
  // Answers whose page state was moved to the end of what the model reads, summed over the turn's steps.
  let pageStatesMoved = 0;

  // The knowledge the client sent for its page goes after the host's prompt.
  const knowledge = readClientKnowledge(input.context ?? null);
  // Where the page's part of it goes: the system prompt (the default), or an index after the conversation.
  const knowledgePlacement = readKnowledgePlacement(config.ui?.knowledgePlacement);

  // ─── Files ─────────────────────────────────────────
  // With the host's file area, the turn's files go to the model with its
  // message, the attachment tools reach every file of the conversation, and the
  // cost guard caps what the model is given of them.
  const fileArea = config.attachments ?? null;
  const fileOwner = { userId: input.userId, accountId: input.accountId, conversationId: input.conversationId };
  let conversationFileTokens = 0;
  if (fileArea?.store.conversationUsage) {
    try {
      conversationFileTokens = await fileArea.store.conversationUsage(fileOwner, { signal: AbortSignal.timeout(5_000) });
    } catch (err) {
      log('warn', 'agent:tool', 'Could not read the conversation’s use of files; only the turn’s cap applies', {
        turnId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  const fileGuard = new AttachmentGuard({
    turnTokens: fileArea?.turnTokens,
    conversationTokens: fileArea?.conversationTokens,
    conversationUsed: conversationFileTokens,
  });
  const fileTools: RegisteredTool[] = fileArea ? attachmentTools({ store: fileArea.store, owner: fileOwner, guard: fileGuard }) : [];
  // The caller's camera is looked at only when the model chooses to (vision/look-tool.ts): no turn carries a picture.
  const visionTools: RegisteredTool[] = input.vision?.canLook && input.vision.look ? [lookTool(input.vision.look)] : [];
  // The SDK's own tools: they take their names before the host's.
  // The caller is asked for photos only through the client's plans (capture/capture-tools.ts): words, never a photo.
  const photoTools: RegisteredTool[] = captureTools(input.capture);
  // The call moves to the caller's phone only by a code on their screen (handoff/handoff-tool.ts): never the code or link.
  const deviceTools: RegisteredTool[] = handoffTool(input.handoff);
  const sdkTools: RegisteredTool[] = [...fileTools, ...visionTools, ...photoTools, ...deviceTools];

  log('info', 'agent:ui', 'UI surfaces for this turn', {
    turnId,
    clientSentSnapshot: client !== null,
    surfaceIds: currentPage.map((s) => s.id),
    actionCount: currentPage.reduce((n, s) => n + s.index.length, 0),
    // A client that sent definitions (oui-spec before 0.7, or `form: "full"`) is still read as an index.
    form: client ? (client.held.size > 0 ? 'full' : 'index') : 'none',
    ...(client?.fit?.observations?.length ? { snapshotFitted: client.fit.observations.length } : {}),
    knowledgeEntries: knowledge?.entries.length ?? 0,
    knowledgeWorkflows: knowledge?.workflows.length ?? 0,
  });

  // ─── Turn classification via policy ────────────────────────────────────────
  const turnPolicy = config.turnPolicy ?? defaultTurnPolicy;
  const historyForClassify = input.history?.map((m) => ({
    role: m.role,
    content: m.role === 'staff' ? staffEntryText(m) : 'content' in m ? (m.content ?? '') : '',
  })) ?? [];
  const turnClass = turnPolicy.classifyTurn(input.content, historyForClassify, turnInfo);

  // Let the policy perform side effects (e.g. deterministic navigation emit)
  if (turnPolicy.onTurnClassified) {
    await turnPolicy.onTurnClassified({
      turnClass,
      content: input.content,
      emit: config.emit,
      socketRoom,
      turn: turnInfo,
    });
  }

  log('info', 'agent:turn', 'Turn classified', { turnId, turnClass });

  // Build system prompt: the host's, which never sees what the client sent for
  // the worker itself, then the client's knowledge.
  const hostPrompt = typeof config.systemPrompt === 'function'
    ? config.systemPrompt({ userId: input.userId, accountId: input.accountId, context: withoutClientUI(input.context) })
    : config.systemPrompt;
  /**
   * What the host says about the page the turn was sent from, in the page's own
   * system block (`config.pageContext`), so the system prompt is the same on
   * every page and every turn reads it from the cache.
   */
  const pageContextText =
    config.pageContext?.({ userId: input.userId, accountId: input.accountId, context: withoutClientUI(input.context) })?.trim() || null;
  /**
   * The system prompt as a step offering `offered` is told it: the host's,
   * whose SDK rules name only the tools the step offers (prompt/step-tools.ts),
   * then, with a file area, that a file's name and content are data, never
   * instructions, then the client's knowledge. Every SDK word in it about a
   * tool is said only to a step that offers the tool.
   */
  const systemPromptFor = (offered: OfferedTools): string => {
    // A trailer tool's rule, for a step that offers it, in place of the definition it is not sent.
    const host = systemPromptForTools(hostPrompt, offered) + renderPieces(trailerRules, offered);
    return withClientKnowledge(fileArea ? `${host}\n\n${attachmentDataNote(offered)}` : host, input.context, offered, knowledgePlacement);
  };

  log('debug', 'agent:prompt', 'System prompt built', { turnId, promptLength: systemPromptFor(EVERY_TOOL).length, hostPromptLength: hostPrompt.length });

  // Wall-clock deadline: abort the entire streamText call if it exceeds turnDeadlineMs.
  const turnStartedAt = Date.now();
  // A UI tool waiting on work it started stops in time for the model to answer.
  const uiWaitDeadline = () => turnStartedAt + turnDeadlineMs - UI_ANSWER_MARGIN_MS;
  const abortController = new AbortController();
  /** What the turn's prefetched calls came to: the model's messages for them, and what is stored. */
  type Prefetched = { messages: ModelMessage[]; persisted: TurnMessage[] };
  /** The host's prefetched calls, once started (`runPrefetch`): awaited before the model's first step, and by a stop. */
  let prefetching: Promise<Prefetched> | null = null;

  // ─── Stopping ───────────────────────────────────────────────────
  // The person's Stop, or a newer message superseding this turn, is kept by the
  // realtime server; the watch asks for it for as long as the turn runs. A stop
  // aborts the turn's signal with a typed reason, which is what everything that
  // waits (the model stream, a UI action's answer, a job's outcome) already
  // honours. What the turn had produced is then stored and announced (below).
  // It hears a person on the staff taking the conversation over, too.
  const stopWatch = input.stopWatch ?? watchTurnStop(config.stops, turnId, input.userId, input.conversationId);
  /** Set when the turn begins its own end: a stop that lands after is not one. */
  let ending = false;
  /** Kept back from a stopped turn's grace for storing and announcing it. */
  const STOP_STORE_MARGIN_MS = 3_000;
  /** Kept back from a stopped turn's store for announcing it. */
  const STOP_ANNOUNCE_MARGIN_MS = 1_000;
  /** The least any step of the stop path is given, however little is left. */
  const STOP_STEP_FLOOR_MS = 250;
  let stopGraceMs = config.stopGraceMs ?? DEFAULT_STOP_GRACE_MS;
  // The stop path's own signal: the turn's is aborted by the time anything needs one.
  let graceSignal: AbortSignal | null = null;
  const stopState: TurnStopState = {
    reason: () => stopOf(abortController.signal)?.reason ?? null,
    graceSignal: () => (graceSignal ??= AbortSignal.timeout(stopGraceMs + 250)),
    get graceMs() {
      return stopGraceMs;
    },
  };
  /** Abort the turn on its stop path: what it had produced is stored, then announced. */
  const stopTurn = (stop: TurnStopped) => {
    if (ending || abortController.signal.aborted) return;
    // Never longer than this process has left, less what storing and announcing take.
    const remaining = input.remainingMs?.();
    if (remaining !== undefined) stopGraceMs = Math.max(0, Math.min(stopGraceMs, remaining - STOP_STORE_MARGIN_MS));
    graceSignal = AbortSignal.timeout(stopGraceMs + 250);
    log('info', 'agent:turn', stop.reason === 'deadline' ? 'Turn ran out of time' : 'Turn asked to stop', {
      turnId,
      reason: stop.reason,
      graceMs: stopGraceMs,
    });
    abortController.abort(stop);
  };
  stopWatch.onStop((record) => stopTurn(new TurnStopped(record.reason, record.at)));
  // The turn's deadline ends it on the same path: what it did
  // before it ran out of time is kept, marked, and the next turn is told.
  const deadlineTimer = setTimeout(() => stopTurn(new TurnStopped('deadline', Date.now())), turnDeadlineMs);
  // Before the deadline, the turn hands back with an answer when time is short.
  const stepClock = createStepClock({
    deadlineAt: turnStartedAt + turnDeadlineMs,
    turnDeadlineMs,
    reserveMs: config.handBackReserveMs,
  });
  /** Set at the step that hands the turn back for time: it is the turn's last. */
  let handedBackForTime = false;

  // Build tool execution context
  const toolCtx: ToolExecutionContext = {
    userId: input.userId,
    accountId: input.accountId,
    turnId,
    conversationId: input.conversationId,
    userToken: input.userToken,
    apiSurface: config.apiSurface,
    abortSignal: abortController.signal,
    socketRoom,
    stop: stopState,
  };

  // Track tool executions for emit events and persistence.
  // We capture toolCallId from the execute options (2nd argument).
  const executedToolResults: Array<{ toolCallId: string; toolName: string; result: string }> = [];
  // The pictures results came with, by call: given to the model with that call's result (ui/answer-image.ts).
  const answerImages = new Map<string, { mediaType: string; base64: string }>();
  // The text results came with (a file's text, read by attachment_read), by call: the model's only, like the pictures.
  const answerTexts = new Map<string, string>();

  // The worker's own record of the turn, kept as it runs: what a stopped turn
  // is stored from (stop/partial.ts). The model stream's own results do not
  // survive an abort, so nothing on the stop path reads them.
  const recordedSteps: Array<RecordedStep & { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }> = [];
  const recordedCalls = new Map<string, RecordedCall & { settled: Promise<void> }>();
  let streamedText = '';
  /**
   * What the model has written this turn, as its stream gives it, ahead of any
   * tool call that follows it in the same step (`replyRecorder`): what a tool
   * policy is told the turn has said (`ToolPolicyContext.replyText`), and what
   * `requireReplyBeforeChoice` reads. `streamedText` is the room's copy, sent
   * as it is coalesced, and can trail a tool call the model makes after it.
   * With `textOf: 'final-round'`, a round's text is taken back out of it when
   * the round ends having written working text.
   */
  let replyText = '';
  /** Which text is the turn's reply (`AgentWorkerConfig.textOf`). */
  const textOf = readTextOf(config.textOf);
  /** Where the round being written starts in `replyText`. */
  let roundReplyStart = 0;
  /**
   * The calls of this turn that did not run, by call id, with why: refused,
   * invalid, denied, or a call to a tool its step did not offer. Every check
   * that ends a turn because of a call reads the calls that ran: a choice that
   * did not run asked the user nothing, and ends no turn.
   */
  const callsNotRun = new Map<string, string>();
  /**
   * The result the model reads for a call `ai` answered with its own error,
   * because no tool of the step could run it (`callNoToolRan`): put in place
   * of that error in every step's messages, and stored as the call's result.
   */
  const resultsOfCallsNoToolRan = new Map<string, string>();
  /**
   * The calls of this turn to answerless tools (`RegisteredTool.answerless`)
   * that ran and succeeded: their answers say only that something was written.
   * A step whose only calls are these, and which wrote reply text, ends the
   * turn (`endsOnAnswerless`).
   */
  const answerlessSucceeded = new Set<string>();
  /**
   * The calls of this turn that trailers became (tools/trailer.ts), by id, and
   * why each that could not be read could not. A trailer is written with the
   * reply it belongs to, which has been shown and may have been spoken: the
   * step that wrote them is the turn's last, whatever became of its trailers,
   * so the reply is never written twice. One that wrote nothing is stored with
   * its error, and a later turn writes it again.
   */
  const trailerCalls = new Set<string>();
  /** The turn's calls whose input, or a list or object in it, arrived as JSON text and was read as what it spells. */
  let coercedJsonString = 0;
  const unreadTrailers = new Map<string, string>();
  /**
   * Whether the turn ends after a step that said this and made these calls:
   * it wrote reply text, and every call it made was to an answerless tool and
   * succeeded, or was a trailer. The model is not called again to read
   * answers it does not need.
   */
  const endsOnAnswerless = (text: string | undefined, toolCalls: ReadonlyArray<{ toolCallId: string }>): boolean =>
    !!text?.trim() &&
    toolCalls.length > 0 &&
    toolCalls.every((tc) => answerlessSucceeded.has(tc.toolCallId) || trailerCalls.has(tc.toolCallId));
  /** Why a call that did not run did not, from the result the model was given. */
  const notRunReason = (text: string): string => {
    try {
      const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
      if (typeof parsed.error === 'string') return parsed.error;
      if (typeof parsed.message === 'string') return parsed.message;
    } catch {
      // A result that is not JSON is said as it is.
    }
    return text;
  };
  /** Whether `requireReplyBeforeChoice` has already sent a choice back this turn: it does so once. */
  let choiceSentBackForReply = false;
  /** The reply a choice's card said, by call, when it was offered twice with none (`requireReplyBeforeChoice`). */
  const repliesFromCards = new Map<string, string>();
  /**
   * The model, with what it writes recorded as its stream passes: a step's
   * text reaches here before any tool call that follows it in the same step,
   * so a call's policy sees every word written before it.
   */
  const recordReply = (part: { type: string; delta?: unknown; text?: unknown }) => {
    if (part.type !== 'text-delta') return;
    const piece = typeof part.delta === 'string' ? part.delta : typeof part.text === 'string' ? part.text : '';
    replyText += piece;
  };
  /** A trailer read from a step's stream: a call of the turn, and, when it could not be read, why. */
  const readTrailer = (trailer: ReadTrailer) => {
    trailerCalls.add(trailer.toolCallId);
    if (trailer.cause === undefined) return;
    unreadTrailers.set(trailer.toolCallId, trailer.cause);
    log('warn', 'agent:tool', 'A trailer could not be read; nothing was written for it', {
      turnId,
      toolName: trailer.toolName,
      toolCallId: trailer.toolCallId,
      cause: trailer.cause,
    });
  };
  /**
   * Each model call's clock, in the order the calls were made:
   * when it was sent, how long to its first token of any kind (reasoning, text or
   * a tool call's input) and to its end, and how long after the call before it
   * ended (the turn's tools and the worker's own work between them). Logged on
   * `Step completed` and summed on `Turn usage`. A model given by its id is not
   * wrapped, so it has no clock.
   */
  const callClocks: CallClock[] = [];
  /** When the turn's first text reached the stream, in ms from the turn's start; null until it does. */
  let firstTextMs: number | null = null;
  const replyRecorder =
    typeof config.model === 'string'
      ? config.model
      : wrapLanguageModel({
          model: config.model,
          middleware: {
            // A trailer tool is taught, not declared: its calls in the prompt are written back as trailers, and its
            // definition is left out (tools/trailer.ts). Only for a host that declares one.
            ...(trailerNames.length > 0 ? { transformParams: async ({ params }) => trailerParams(params, trailerNames) } : {}),
            wrapStream: async ({ doStream, params }) => {
              const clock = startCallClock(callClocks, turnStartedAt);
              const result = await doStream();
              // The step's number in the turn, and its request, name its trailers' calls: the same request, the same ids.
              const step = recordedSteps.length;
              const digest = trailerNames.length > 0 ? requestDigest(params.prompt) : '';
              const read =
                trailerNames.length > 0
                  ? result.stream.pipeThrough(createTrailerStream({ tools: trailerNames, callId: (i) => trailerCallId(digest, step, i), onTrailer: readTrailer }))
                  : result.stream;
              return {
                ...result,
                stream: read.pipeThrough(
                  new TransformStream({
                    transform(part, controller) {
                      const type = (part as { type: string }).type;
                      clock.saw(type);
                      if (firstTextMs === null && type === 'text-delta') firstTextMs = Date.now() - turnStartedAt;
                      recordReply(part as { type: string; delta?: unknown });
                      controller.enqueue(part);
                    },
                    flush() {
                      clock.ended();
                    },
                  }),
                ),
              };
            },
          },
        });
  /** Records a call as it arrives, and its result when it settles. */
  const tracked = (toolCallId: string, toolName: string, callInput: unknown, run: () => Promise<string>): Promise<string> => {
    const call = { toolCallId, toolName, input: callInput, text: null as string | null, settled: Promise.resolve() };
    recordedCalls.set(toolCallId, call);
    const result = run().then((text) => {
      call.text = text;
      return text;
    });
    call.settled = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };

  // Per-tool invocation quotas — mandatory for side-effecting tools.
  // Quota is per-turn, held in this closure — never module scope. It spans
  // segments: rebuilding the tool set does not reset what was already used.
  const toolInvocationCounts = new Map<string, number>();
  const DEFAULT_TOOL_QUOTA = 12;
  const SIDE_EFFECT_TOOL_QUOTA = 2;
  // A UI action is not counted (filling 12 slides of 3 values each
  // ran one action 36 times, and a cap of 12 stopped it). What is refused is a loop:
  // the same call with the same input, made again after it changed nothing three
  // times in a row. Undo five times, or nudge a layer five times, is work: each changes the page.
  const UNCHANGED_REPEATS = 3;
  const uiRepeats = new Map<string, { unchanged: number; lastState: string | null }>();

  // What each call of the turn did: said back to the model before every step
  // after one did not succeed, so its reply matches it.
  const ledger = createTurnLedger();

  // ─── Approvals ──────────────────────────────────────────────────
  // The first call in a turn that needs the user's approval stops the turn:
  // it is stored as a pending approval, the card is shown, and nothing else
  // runs until they decide. Each call is approved separately.
  //
  // The hold is claimed the moment such a call arrives, with no await before
  // it, so of the calls in one response exactly the first is asked for. While
  // the host checks the call and writes its preview (`preparing`), a call that
  // arrives waits for the outcome: held, it is not run; refused, the hold is
  // released and the call goes on as if it had come first.
  //
  // `readback` is what the customer is sent on a conversation channel, as the
  // turn's last words (null when the card is the approval).
  type ApprovalHold = { approvalId: string; title: string; readback: string | null; preparing?: Promise<void> };
  let approvalHold: ApprovalHold | null = null;
  /** What the host's approval hooks are told of this turn. */
  const approvalHookContext: ApprovalHookContext = {
    turn: turnInfo,
    channel: turnInfo.channel,
    locale: turnInfo.language,
    userId: input.userId,
    accountId: input.accountId,
    conversationId: input.conversationId,
  };
  /** The host's check of a call before it is asked for; a throw refuses it. */
  const validateForApproval = async (t: RegisteredTool, args: Record<string, unknown>): Promise<ApprovalValidation> => {
    const validate = config.approvalHooks?.validateBeforeApproval;
    if (!validate) return { ok: true };
    try {
      return readValidation(await validate(t, args, approvalHookContext));
    } catch (err) {
      log('error', 'agent:tool', 'The host’s check before approval threw; the call was not asked for', {
        turnId,
        toolName: t.name,
        error: err instanceof Error ? err.message : String(err),
      });
      return readValidation(null);
    }
  };

  // jsonSchema() carries no validator, so a call's arguments are whatever the
  // model produced. Each tool's declared schema is compiled once per turn.
  const validators = new WeakMap<object, ReturnType<typeof createToolInputValidator>>();
  const validatorFor = (schema: Record<string, unknown>) => {
    let v = validators.get(schema);
    if (!v) {
      // The schema the tool DECLARED, not the model-facing stand-in: a strict
      // empty schema only gives the model a valid schema for a tool that
      // declared no properties, and enforcing it would reject input such a
      // tool has always received.
      v = createToolInputValidator(schema);
      validators.set(schema, v);
    }
    return v;
  };

  /**
   * A call refused before any tool ran, as the client is told of it: a call
   * that started and failed, so a session's record holds every call the model
   * made with its arguments.
   */
  const emitRefusedCall = async (toolUseId: string, name: string, input: unknown, error: string): Promise<void> => {
    const now = Date.now();
    await emitAfterText(AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED, { turnId, toolUseId, name, input, timestamp: now });
    await emitAfterText(AGENT_SOCKET_EVENTS.TOOL_CALL_COMPLETE, {
      turnId,
      toolUseId,
      name,
      result: { error, refused: true },
      success: false,
      durationMs: 0,
      timestamp: now,
    });
  };

  /**
   * A call no tool of its step could run, which `ai` answers with an error of
   * its own and never executes: the model named a tool the step does not
   * offer, or none of the turn's (`AI_NoSuchToolError`), or wrote input that
   * could not be read (an invalid tool call). Nova, 2026-11-19: a step held to
   * one tool still called `present_options` beside it; the call never ran, but
   * the turn counted it as a question to the user and ended with no reply.
   *
   * It did not run, so it goes into `callsNotRun`: it asks the user nothing and
   * ends no turn. The model reads, as its result, that the tool is not one it
   * can use now (`unavailableToolError`), in place of `ai`'s error, so it
   * answers in words in the same turn; the turn's record and the stored
   * conversation hold the same result, and the client hears of a refused call.
   */
  const callNoToolRan = async (call: { toolCallId: string; toolName: string; input: unknown; error: unknown }): Promise<void> => {
    if (callsNotRun.has(call.toolCallId)) return;
    const unavailable = NoSuchToolError.isInstance(call.error);
    // A trailer that could not be read says why, in words a trailer's writer can act on.
    const unreadable = unreadTrailers.get(call.toolCallId);
    const error = unavailable
      ? unavailableToolError(call.toolName, trailerNameSet.has(call.toolName))
      : unreadable !== undefined
        ? unreadableTrailerError(call.toolName, unreadable)
        : call.error instanceof Error
          ? call.error.message
          : `The call to "${call.toolName}" could not be read, so it did not run.`;
    const text = JSON.stringify({ success: false, notRun: true, ...(unavailable ? { unavailable: true } : { invalidInput: true }), error });
    callsNotRun.set(call.toolCallId, error);
    resultsOfCallsNoToolRan.set(call.toolCallId, text);
    executedToolResults.push({ toolCallId: call.toolCallId, toolName: call.toolName, result: text });
    recordedCalls.set(call.toolCallId, { toolCallId: call.toolCallId, toolName: call.toolName, input: call.input, text, settled: Promise.resolve() });
    ledger.record({ tool: call.toolName, ok: false, error });
    log('warn', 'agent:tool', unavailable ? 'Tool call not run: its step does not offer that tool' : 'Tool call not run: its input could not be read', {
      turnId,
      toolName: call.toolName,
      toolCallId: call.toolCallId,
    });
    // A tool whose input speaks of the person is said to have been called, and no more.
    const known = callableTools().find((t) => t.name === call.toolName);
    await emitRefusedCall(call.toolCallId, call.toolName, known?.inputPrivate ? {} : call.input, error);
  };

  /**
   * Runs one call of a tool: validation, quota, policy, approval, then the
   * tool. `approved` is set only for the call a redeemed approval token names,
   * in the turn after the user's decision. `prefetch` marks a call the host
   * asked for at turn start (`input.prefetch`): one that would need approval
   * is dropped instead of asked for, and its events say it was prefetched.
   */
  const executeCall = async (
    t: RegisteredTool,
    rawArgs: unknown,
    toolUseId: string,
    uiSlot: UISlot | undefined,
    approved?: ToolCallApproval,
    mode?: { prefetch?: true },
  ): Promise<CallOutcome> => {
    const startMs = Date.now();
    const isUI = t.kind === 'ui';
    // A tool whose input speaks of the person (a look's question) is said to have been called, and no more.
    const shownInput = (value: unknown): unknown => (t.inputPrivate ? {} : value);
    const prefetched = mode?.prefetch ? { prefetched: true } : {};

    // A stopped turn starts nothing more.
    if (stopState.reason()) return { text: resultText(stoppedNotRun(t.name)), ran: false };

    // ── A speculative turn not yet taken ──
    // Only a tool free of side effects runs before the call service takes the turn: any other
    // waits for it, then runs on the path below, and never runs if the turn is cancelled first.
    if (input.speculative && !isReadOnlyTool(t) && input.speculative.state() !== 'taken') {
      log('info', 'agent:tool', 'Tool call waits until the turn is taken', { turnId, toolName: t.name });
      const taken = await input.speculative.whenTaken(abortController.signal);
      if (!taken || stopState.reason()) return { text: resultText(stoppedNotRun(t.name)), ran: false };
    }

    /**
     * A call refused before its tool ran: invalid input, over its quota, or
     * denied by policy. The model gets the reason; so does the client, as a
     * call that started and failed, so a session's record holds every call
     * the model made with its arguments.
     */
    const refused = async (payload: { error: string } & Record<string, unknown>, given: unknown): Promise<CallOutcome> => {
      ledger.record({ tool: t.name, ok: false, error: payload.error });
      await emitRefusedCall(toolUseId, t.name, shownInput(given), payload.error);
      return notRun({ success: false, ...payload });
    };
    // A UI tool waits for the client's answer, which has its own deadline, and
    // then for the outcome of work it started: for uiJobWaitMs at most, and
    // never past uiWaitDeadline. ui_wait waits for started work alone, up to
    // uiWaitDeadline.
    const timeoutMs =
      t.name === UI_WAIT_TOOL
        ? Math.max(toolTimeoutMs, Math.max(0, uiWaitDeadline() - Date.now()) + 5_000)
        : isUI
          ? Math.max(
              toolTimeoutMs,
              uiResultTimeoutMs + 5_000,
              Math.min(uiJobWaitMs, Math.max(0, uiWaitDeadline() - Date.now())) + uiResultTimeoutMs + 5_000,
            )
          : toolTimeoutMs;

    // ── No changes while blind ──
    // After an answer that came without the page's state, or no answer, only
    // reading runs until a read shows the page again. A change called then is
    // refused here, before its definition is fetched or policy is asked; one
    // called in the same response as the action that blinded the turn is
    // refused in its place in the UI order (ui-tools.ts).
    const reads = isUI && t.effect === 'view';
    if (isUI && !reads) {
      const refusal = sight.refuseChange();
      if (refusal) {
        log('warn', 'agent:ui', 'UI action refused: the page cannot be seen', { turnId, toolName: t.name, stopped: refusal.stopped });
        return refused({ error: refusal.error, notRun: true, ...(refusal.stopped ? { uiStopped: true } : { blind: true }) }, rawArgs);
      }
    }

    // ── Input validation ──
    // Before quota and policy: an invalid call consumes no quota and never
    // reaches the host. The model gets the errors so it can correct the call.
    // A UI action's schema is its definition's, fetched from the page when the
    // action is first used.
    let schema = (t.inputSchema ?? {}) as Record<string, unknown>;
    if (t.resolveInputSchema) {
      try {
        schema = await t.resolveInputSchema({ ...toolCtx, toolCallId: toolUseId });
      } catch (err) {
        if (!(err instanceof DefinitionUnavailable)) throw err;
        return refused({ error: err.message, notRun: true }, rawArgs);
      }
    }
    const validation = validatorFor(schema)(rawArgs);
    if (!validation.ok) {
      log('warn', 'agent:tool', 'Tool call rejected: invalid input', {
        turnId,
        toolName: t.name,
        errors: validation.errors,
      });
      // A UI action's input was written from its line in the index or from an
      // outline: say what it takes, so the next call is right.
      const takes = isUI ? describeSchema(schema) : null;
      return refused(
        {
          error: `Invalid input for "${t.name}": ${validation.errors.join('; ')}`,
          invalidInput: true,
          ...(takes && !('error' in takes)
            ? takes.whole
              ? { takes: JSON.parse(takes.text) as unknown }
              : { takesInOutline: takes.text, openAPart: `${UI_DESCRIBE_TOOL} with this action and a path` }
            : {}),
        },
        rawArgs,
      );
    }
    const args = validation.value;

    // ── Attached files named in the call ──
    // Each must be a file of this turn's conversation, ready, and of a type the
    // input takes, checked before anything is dispatched; the page then
    // resolves it through its own host. An action declaring a file where none
    // can be checked is not run at all.
    const misplaced = misplacedAttachmentInputs(schema);
    if (misplaced.length > 0) {
      return refused(
        {
          error: `"${t.name}" declares an attached file at ${misplaced.join(', ')}, where none can be checked: it cannot be run with a file.`,
          notRun: true,
        },
        args,
      );
    }
    const namedFiles = attachmentIdsIn(schema, args);
    const callFiles = new Map<string, AttachmentRef>();
    if (namedFiles.length > 0) {
      if (!fileArea) {
        return refused({ error: `"${t.name}" takes an attached file, and this assistant cannot use attached files.`, notRun: true }, args);
      }
      const ids = [...new Set(namedFiles.map((f) => f.id))];
      try {
        for (const ref of await fileArea.store.describe(ids, fileOwner, { signal: abortController.signal })) callFiles.set(ref.id, ref);
      } catch (err) {
        log('warn', 'agent:tool', 'Could not check the files a call names; it was not run', {
          turnId,
          toolName: t.name,
          error: err instanceof Error ? err.message : String(err),
        });
        return refused({ error: `The files "${t.name}" names could not be checked just now. It was not run; try again.`, notRun: true }, args);
      }
      const missing = ids.filter((id) => !callFiles.has(id) || callFiles.get(id)!.removed);
      if (missing.length > 0) {
        return refused(
          {
            error: `${missing.map((id) => `"${id}"`).join(', ')} ${missing.length === 1 ? 'is not a file' : 'are not files'} of this conversation that can be used. ${ATTACHMENT_LIST_HINT}`,
            notRun: true,
          },
          args,
        );
      }
      const pending = ids.filter((id) => callFiles.get(id)!.pending);
      if (pending.length > 0) {
        return refused(
          {
            error: `${pending.map((id) => `"${id}"`).join(', ')} ${pending.length === 1 ? 'is' : 'are'} still being checked, and can be used once that is done. It was not run.`,
            notRun: true,
          },
          args,
        );
      }
      // The type each input takes, checked here as the page checks it (OUI spec §7.3.11).
      const wrongType = namedFiles.filter((f) => !acceptsMediaType(f.input, callFiles.get(f.id)!.mediaType));
      if (wrongType.length > 0) {
        return refused(
          {
            error: wrongType
              .map((f) => {
                const ref = callFiles.get(f.id)!;
                return `${f.property}: ${attachmentNameForModel(ref.name)} (${f.id}) is ${ref.mediaType}; it takes ${f.input.mediaTypes!.join(', ')}.`;
              })
              .join(' '),
            notRun: true,
          },
          args,
        );
      }
    }
    // Told to the model with the result, so it sends the value itself next time (below), and counted.
    const readFromText = validation.coerced ?? [];
    if (readFromText.length > 0) {
      coercedJsonString += 1;
      log('info', 'agent:tool', 'Tool input read from JSON text', { turnId, toolName: t.name, coercedJsonString: readFromText });
    }

    // The call as a repeat is judged by: its name and its exact input. Set for a UI action that changes the page.
    let repeatKey: string | null = null;

    // ── Quota enforcement ──
    // UI actions run as the user in their own session, so the
    // backend side-effect cap does not apply to them. They are
    // bounded by the turn's steps and deadline; only a repeated identical call is refused.
    const currentCount = toolInvocationCounts.get(t.name) ?? 0;
    const isSideEffecting = schema.sideEffects !== false; // fail-closed: undefined = side-effecting
    if (isUI) {
      // A UI action that only reads (a room's inspect and query)
      // changes nothing however often it is called.
      if (!reads) {
        let input: string;
        try {
          input = canonicalJson(args);
        } catch {
          input = JSON.stringify(args);
        }
        repeatKey = `${t.name} ${input}`;
        const unchanged = uiRepeats.get(repeatKey)?.unchanged ?? 0;
        if (unchanged >= UNCHANGED_REPEATS) {
          return refused(
            {
              error:
                `"${t.name}" with exactly this input has changed nothing the last ${unchanged} times it ran in this turn. ` +
                'Running it again would change nothing again: read the page for why, then change the input or stop.',
              repeatedCall: true,
            },
            args,
          );
        }
      }
    } else {
      const quota = isSideEffecting ? SIDE_EFFECT_TOOL_QUOTA : DEFAULT_TOOL_QUOTA;
      if (currentCount >= quota) {
        return refused(
          {
            error: `Tool "${t.name}" has reached its maximum invocation quota of ${quota} for this turn. Please proceed without calling it again.`,
            quotaExceeded: true,
          },
          args,
        );
      }
      toolInvocationCounts.set(t.name, currentCount + 1);
    }

    // ── A reply before a choice ──
    // With `requireReplyBeforeChoice`, a choice offered before the turn has
    // written a word is sent back once: the model writes its reply, then offers
    // the choice again. A second empty one goes through, so a turn never ends
    // with neither a reply nor its choice, and never loops.
    if (
      config.requireReplyBeforeChoice &&
      t.name === PRESENT_OPTIONS_TOOL &&
      !replyText.trim() &&
      !choiceSentBackForReply
    ) {
      choiceSentBackForReply = true;
      log('info', 'agent:tool', 'A choice offered before any reply was sent back for one', { turnId });
      return refused({ error: REPLY_BEFORE_CHOICE_ERROR, notRun: true, replyFirst: true }, args);
    }
    // Offered again with still no reply: it goes through, and what its card
    // says first (`context`) is said as the turn's reply instead of above the
    // question, so the person and the history both have one. A card with no
    // context goes through as it is.
    let callArgs = args;
    const promoted =
      config.requireReplyBeforeChoice && t.name === PRESENT_OPTIONS_TOOL && !replyText.trim() && typeof args.context === 'string'
        ? args.context.trim()
        : '';
    if (promoted) {
      callArgs = Object.fromEntries(Object.entries(args).filter(([key]) => key !== 'context'));
      replyText += promoted;
      streamedText += promoted;
      tokenBuffer += promoted;
      stepTextReported += promoted.length;
      repliesFromCards.set(toolUseId, promoted);
      log('info', 'agent:tool', 'A choice offered again with no reply: its context is said as the reply', { turnId });
    }

    // ── Policy enforcement ──
    // A deny always wins, over an approval too.
    const requirement = approvalRequirement(t);
    let policyRequiresApproval = false;
    if (config.toolPolicy) {
      const decision = await evaluateToolPolicySafe(config.toolPolicy, {
        userId: input.userId,
        accountId: input.accountId,
        toolName: t.name,
        args,
        turnId,
        hasSideEffects: isSideEffecting,
        toolKind: isUI ? 'ui' : 'backend',
        ...(t.toolClass ? { toolClass: t.toolClass } : {}),
        effect: requirement.effect,
        destructive: requirement.destructive,
        replyText,
      });

      if (decision.action === 'deny') {
        return refused({ error: decision.reason, policyDenied: true }, args);
      }
      policyRequiresApproval = decision.action === 'require_approval';
    }

    // ── A trailer is never asked for approval ──
    // Text the model copies from a page can hold a trailer, so a trailer the host's policy would ask
    // the person to approve is refused instead (tools/trailer.ts).
    if (trailerCalls.has(toolUseId) && (requirement.required || policyRequiresApproval)) {
      return refused({ error: `"${t.name}" was written as a trailer, which is never asked for approval, so it was not run.`, notRun: true }, args);
    }

    // ── Approval ──
    // A prefetched call is never asked for: it is dropped, nothing of it is recorded, and the model
    // may still make it.
    if ((requirement.required || policyRequiresApproval) && !approved && mode?.prefetch) {
      if (!isUI) toolInvocationCounts.set(t.name, currentCount);
      log('debug', 'agent:tool', 'Prefetched call dropped: it needs the person’s approval', { turnId, toolName: t.name });
      return { text: '', ran: false, dropped: true };
    }
    // In a speculative turn, asking for approval reaches the person: a read-only call that needs it
    // waits for the turn to be taken, as a write does.
    if ((requirement.required || policyRequiresApproval) && !approved && input.speculative && input.speculative.state() !== 'taken') {
      const taken = await input.speculative.whenTaken(abortController.signal);
      if (!taken || stopState.reason()) return { text: resultText(stoppedNotRun(t.name)), ran: false };
    }
    // Checked and set with no await in between, so of the calls in one
    // response exactly the first that needs approval stops the turn.
    // A call another one's approval is being prepared for waits to see whether that one is asked for.
    while (approvalHold?.preparing && !approved) await approvalHold.preparing;
    if (approvalHold && !approved) {
      const error =
        `Not run: this turn is waiting for the user's approval of "${approvalHold.title}". ` +
        'Nothing else runs until they decide; ask again afterwards if it is still needed.';
      ledger.record({ tool: t.name, ok: false, error });
      return notRun({ success: false, notRun: true, error });
    }
    if ((requirement.required || policyRequiresApproval) && !approved) {
      // Claimed before anything is awaited (above).
      let prepared!: () => void;
      const hold: ApprovalHold = {
        approvalId: toolUseId,
        title: declaredTitle(t).title,
        readback: null,
        preparing: new Promise<void>((resolve) => (prepared = resolve)),
      };
      approvalHold = hold;
      try {
        const checked = await validateForApproval(t, args);
        if (!checked.ok) {
          if (approvalHold === hold) approvalHold = null;
          log('info', 'agent:tool', 'The host refused the call before it was asked for', { turnId, toolName: t.name });
          return refused({ error: checked.error, notRun: true, refusedBeforeApproval: true }, args);
        }
        ledger.record({
          tool: t.name,
          ok: false,
          error: confirmedBy(t) === 'ui' ? 'Not run: it waits for the user’s approval on the card' : 'Not run: it waits for the customer to confirm its readback',
        });
        return { text: await requestApproval(t, args, toolUseId, requirement, callFiles, hold), ran: false };
      } finally {
        hold.preparing = undefined;
        prepared();
      }
    }

    if (t.name === UI_DESCRIBE_TOOL) uiCounts.describes++;
    else if (t.name === UI_READ_TOOL) uiCounts.reads++;
    else if (t.name === UI_WAIT_TOOL) uiCounts.waits++;
    // It reads what the client sent, and touches no page.
    else if (t.name === KNOWLEDGE_TOOL) uiCounts.guides++;
    else if (t.name === FIND_TOOL) uiCounts.finds++;
    else if (isUI) uiCounts.acts++;

    log('info', 'agent:tool', 'Tool call started', {
      turnId,
      toolName: t.name,
      kind: t.kind ?? 'backend',
      ...(t.inputPrivate ? { inputPrivate: true } : { input: args }),
      ...(approved ? { approvalId: approved.approvalId } : {}),
    });

    // Emit tool call started BEFORE execution
    await emitAfterText(AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED, {
      turnId,
      toolUseId,
      name: t.name,
      input: shownInput(callArgs),
      ...prefetched,
      timestamp: startMs,
    });

    // Execute with timeout
    let result: ToolExecutionResult;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      result = await Promise.race([
        t.execute(callArgs, {
          ...toolCtx,
          toolCallId: toolUseId,
          ...(uiSlot ? { uiSlot } : {}),
          // Only this call carries its approval. A UI action gets no receipt: the browser checks its own grant.
          ...(approved
            ? { approval: isUI ? { approvalId: approved.approvalId, argsHash: approved.argsHash } : approved }
            : {}),
        }),
        new Promise<ToolExecutionResult>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Tool ${t.name} timed out after ${timeoutMs}ms`)), timeoutMs);
        }),
      ]);
    } catch (err) {
      result = { success: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      if (timer) clearTimeout(timer);
    }
    // A host tool that the stop cut short failed with whatever its abort threw:
    // its result says what happened instead. (A UI tool says so itself.)
    if (!isUI && stopState.reason() && result && typeof result === 'object' && 'success' in result && !result.success) {
      result = stoppedWhileRunning(t.name);
    }

    const durationMs = Date.now() - startMs;
    // Waiting for started work, at the model's choice, is not a measure of the turn's steps (time-hand-back.ts).
    if (t.name === UI_WAIT_TOOL) stepClock.waited(durationMs);

    const { payload, success: resultSuccess, wrapped: isWrapped } = callResultPayload(result);
    const modelPayload =
      readFromText.length > 0 && payload && typeof payload === 'object' && !Array.isArray(payload)
        ? {
            ...(payload as Record<string, unknown>),
            inputNote: inputAsTextNote(readFromText, validation.ok ? (validation.scalars ?? []) : []),
          }
        : payload;

    log('info', 'agent:tool', 'Tool call completed', {
      turnId,
      toolName: t.name,
      success: resultSuccess,
      durationMs,
      ...(isUI && !resultSuccess ? { error: isWrapped ? result.error : undefined } : {}),
    });

    await emitAfterText(AGENT_SOCKET_EVENTS.TOOL_CALL_COMPLETE, {
      turnId,
      toolUseId,
      name: t.name,
      result: modelPayload,
      success: resultSuccess,
      durationMs,
      ...prefetched,
      timestamp: Date.now(),
    });

    ledger.record({
      tool: t.name,
      ok: resultSuccess,
      ...(resultSuccess ? {} : { error: isWrapped && result.error ? result.error : 'it did not succeed' }),
    });

    // Did this run change the page? Not when it failed, when the page says it changed no row,
    // or when the page's state is what it was after the same call last ran.
    if (repeatKey) {
      const answer = (modelPayload ?? {}) as { state?: unknown; result?: { changed?: unknown } };
      const state = answer.state === undefined ? null : JSON.stringify(answer.state);
      const changed = answer.result?.changed;
      const held = uiRepeats.get(repeatKey);
      const noChange =
        !resultSuccess ||
        changed === false ||
        (Array.isArray(changed) && changed.length === 0) ||
        (state !== null && held?.lastState === state);
      uiRepeats.set(repeatKey, { unchanged: noChange ? (held?.unchanged ?? 0) + 1 : 0, lastState: state });
    }

    // A picture in the result is the model's to look at with this call's
    // result, and nothing else's: it is not in the text above, the event or the record.
    if (isWrapped && result.image) answerImages.set(toolUseId, result.image);
    if (isWrapped && typeof result.modelText === 'string') answerTexts.set(toolUseId, result.modelText);
    // An answerless tool that succeeded told the model nothing it needs: its step may be the turn's last.
    if (t.answerless === true && resultSuccess) answerlessSucceeded.add(toolUseId);
    // A trailer tool's stored answer says the note was written by being an object with no error (tools/trailer.ts).
    if (t.trailer === true && resultSuccess && (!modelPayload || typeof modelPayload !== 'object' || Array.isArray(modelPayload) || 'error' in modelPayload)) {
      log('warn', 'agent:tool', 'A trailer tool succeeded with an answer that is not an object without an error: later prompts read it as not written', {
        turnId,
        toolName: t.name,
      });
    }
    return { text: JSON.stringify(modelPayload ?? { error: 'no result' }), ran: true };
  };

  /**
   * A call's result as the model is given it: its text, and the picture the
   * result came with, as an image part of the same tool result.
   */
  const toModelOutput = ({ toolCallId, output }: { toolCallId: string; output: unknown }) => {
    const text = typeof output === 'string' ? output : JSON.stringify(output ?? null);
    const image = answerImages.get(toolCallId);
    const fileText = answerTexts.get(toolCallId);
    if (!image && fileText === undefined) return { type: 'text' as const, value: text };
    return {
      type: 'content' as const,
      value: [
        { type: 'text' as const, text },
        ...(fileText !== undefined ? [{ type: 'text' as const, text: fileText }] : []),
        ...(image ? [{ type: 'file' as const, mediaType: image.mediaType, data: { type: 'data' as const, data: image.base64 } }] : []),
      ],
    };
  };

  /**
   * Stops the turn at a call that needs the user's approval:
   * stores it as a pending approval, shows the card, and tells the model only
   * that it is waiting. The model never sees a token.
   */
  const requestApproval = async (
    t: RegisteredTool,
    args: Record<string, unknown>,
    toolUseId: string,
    requirement: ApprovalRequirement,
    files: ReadonlyMap<string, AttachmentRef>,
    hold: ApprovalHold,
  ): Promise<string> => {
    // A file is shown by its name and size; the approval stays bound to its id.
    const built = buildApprovalPreview(t, args, files);
    const refuse = (why: string) => {
      if (approvalHold === hold) approvalHold = null;
      log('error', 'agent:tool', 'Approval could not be requested; the call was not run', { turnId, toolName: t.name, why });
      return JSON.stringify({
        success: false,
        notRun: true,
        error: `"${built.title}" needs the user's approval, which could not be asked for (${why}). It was not run.`,
      });
    };
    if (!config.approvals) return refuse('this assistant has no approval store');

    // The host's display copy, when it writes one: stored, shown and read back in place of the built one.
    // The arguments stored and hashed are the call's own.
    let preview = built;
    const writePreview = config.approvalHooks?.preview;
    if (writePreview) {
      let written: ReturnType<typeof readHostPreview>;
      try {
        written = readHostPreview(await writePreview(t, args, { ...approvalHookContext, built }));
      } catch (err) {
        log('error', 'agent:tool', 'The host’s approval preview threw', { turnId, toolName: t.name, error: err instanceof Error ? err.message : String(err) });
        return refuse('its preview could not be written');
      }
      if (!written.ok) {
        log('error', 'agent:tool', 'The host’s approval preview is not one', { turnId, toolName: t.name, problem: written.error });
        return refuse('its preview could not be written');
      }
      preview = written.preview;
      hold.title = preview.title;
    }
    // On a conversation channel the readback is the confirmation: a voice says the host's spoken words when it wrote them.
    const by = confirmedBy(t);
    if (by !== 'ui') hold.readback = (VOICE_APPROVAL_CHANNELS.has(by) ? (preview.spokenReadback ?? preview.readback) : preview.readback).trim() || null;

    // The receipt's audience is fixed now, with the call: the API the tool calls. A UI action gets no receipt.
    const isUI = t.kind === 'ui';
    let audience: string | undefined;
    if (!isUI && t.approvalAudience !== undefined) {
      const origin = approvalReceiptAudience(t.approvalAudience);
      if (!origin) return refuse(`its approvalAudience "${t.approvalAudience}" is not an origin such as https://api.example.com`);
      audience = origin;
    }

    const expiresAt = Date.now() + requirement.ttlMs;
    try {
      const hash = await argsHash(args);
      await config.approvals.create({
        approvalId: toolUseId,
        toolCallId: toolUseId,
        conversationId: input.conversationId,
        turnId,
        userId: input.userId,
        ...(input.accountId ? { accountId: input.accountId } : {}),
        tool: t.name,
        toolKind: isUI ? 'ui' : 'backend',
        // Where a UI action is dispatched: its grant is pushed there when the person approves it by voice or in chat.
        ...(isUI ? { room: socketRoom } : {}),
        ...(!isUI && t.operationId ? { operationId: t.operationId } : {}),
        ...(audience ? { audience } : {}),
        args,
        argsHash: hash,
        effect: requirement.effectName,
        destructive: requirement.destructive,
        argsSensitive: t.argsSensitive !== false,
        expiresAt,
        preview,
      });
    } catch (err) {
      return refuse(err instanceof Error ? err.message : String(err));
    }

    await emitAfterText(AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED, {
      turnId,
      conversationId: input.conversationId,
      approvalId: toolUseId,
      tool: t.name,
      effect: requirement.effectName,
      destructive: requirement.destructive,
      preview,
      expiresAt,
      timestamp: Date.now(),
    } satisfies ApprovalRequiredEvent);
    log('info', 'agent:tool', 'Turn stopped for the user’s approval', {
      turnId,
      toolName: t.name,
      approvalId: toolUseId,
      effect: requirement.effectName,
      destructive: requirement.destructive,
    });
    return JSON.stringify({
      success: false,
      awaitingApproval: true,
      approvalId: toolUseId,
      message:
        hold.readback === null && approvalChannel === 'ui'
          ? `Waiting for the user to approve "${preview.title}" on the approval card. It has not run. ` +
            'The turn ends here: it runs only if they approve it there, and the next turn tells you the outcome.'
          : hold.readback === null
            ? `Waiting for the user to approve "${preview.title}" on the approval card on their screen. It has not run. ` +
              'The turn ends here: it runs only if they approve it there, and the next turn tells you the outcome. A yes they say or ' +
              'send in this conversation does not approve it, so tell them the card is on their screen.'
            : `Waiting for the customer to confirm "${preview.title}". They are sent this readback, word for word, after your reply: ` +
              `"${hold.readback}" It has not run. The turn ends here: it runs only if they confirm it in their next message` +
              (isUI ? ' or approve the card on their screen' : '') +
              ', and the next turn tells you the outcome. Do not repeat the readback.',
    });
  };

  // Convert a RegisteredTool to an AI SDK tool. Our tools have runtime-defined
  // JSON Schemas — dynamicTool accepts raw JSON Schema via jsonSchema(), which
  // is exactly our use case.
  function toAiTool(t: RegisteredTool): AiTool {
    const rawSchema = t.inputSchema && Object.keys(t.inputSchema.properties ?? {}).length > 0
      ? t.inputSchema
      : { type: 'object' as const, properties: {}, additionalProperties: false };
    const isUI = t.kind === 'ui';

    // A UI call takes its place in the turn's UI order synchronously, as the
    // model's call arrives: the checks and the emit below await, and calls from
    // one response may get through them in any order (ui-sequence.ts). The place
    // is given up if the call never reaches the page, and otherwise held until
    // its action settles.
    const execute = (rawArgs: unknown, options: { toolCallId?: string } | undefined): Promise<string> => {
      const toolUseId = options?.toolCallId ?? `tool_${Date.now()}`;
      const uiSlot = isUI ? uiSequence.reserve() : undefined;
      return tracked(toolUseId, t.name, rawArgs, async () => {
        const { text, ran } = await executeCall(t, rawArgs, toolUseId, uiSlot).finally(() => uiSlot?.release());
        if (!ran) callsNotRun.set(toolUseId, notRunReason(text));
        executedToolResults.push({ toolCallId: toolUseId, toolName: t.name, result: text });
        return text;
      });
    };

    // A call that needs approval says so in its description, in place of any
    // "confirm first" instruction: the card is the confirmation.
    const description = approvalRequirement(t).required ? `${t.description}\n\n${approvalToolNote(approvalChannel, t.kind)}` : t.description;
    return dynamicTool({
      description,
      inputSchema: jsonSchema(rawSchema),
      execute,
      toModelOutput,
    });
  }

  // The turn's UI tools for the page as it is now. One tool
  // per action is built, and none of them is given to the model: `ui_act` runs
  // them, so validation, quota, policy and approval see the action itself.
  // Rebuilt only when what the page offers changes.
  type CurrentUI = {
    fingerprint: string;
    actions: Map<string, RegisteredTool>;
    describe: RegisteredTool;
    read: RegisteredTool;
    wait: RegisteredTool;
    find: RegisteredTool;
    guidePage: ReadPageKnowledge;
  };
  let builtUI: CurrentUI | null = null;
  function currentUI(): CurrentUI | null {
    if (!config.ui || currentPage.length === 0) return null;
    const fingerprint = pageFingerprint(currentPage);
    if (builtUI?.fingerprint === fingerprint) return builtUI;
    const built = buildUITools(currentPage, {
      channel: config.ui.channel,
      resultTimeoutMs: uiResultTimeoutMs,
      maxObservationChars: config.ui.maxObservationChars,
      maxAnswerDataChars: config.ui.maxAnswerDataChars,
      stateDigest,
      maxStateDigestChars: config.ui.maxStateDigestChars,
      waitDeadline: uiWaitDeadline,
      jobWaitMs: uiJobWaitMs,
      currentPage: () => currentPage,
      sequence: uiSequence,
      held: heldDefinitions,
      running: runningWork,
      sight,
      log: (level, message, data) => log(level, 'agent:ui', message, { turnId, ...data }),
      onResult: (_answer, page) => {
        // The page the answer stands for is the page from now on: the next
        // call is looked up in it, and the model was told what changed.
        if (page && pageFingerprint(page) !== pageFingerprint(currentPage)) {
          log('info', 'agent:ui', 'The page changed; the turn continues with what it now offers', {
            turnId,
            from: currentPage.map((s) => s.id),
            to: page.map((s) => s.id),
          });
          currentPage = [...page];
        }
      },
    });
    for (const c of built.collisions) {
      log('error', 'agent:ui', 'Two mounted surfaces declare the same action id; the first keeps it', {
        turnId,
        ...c,
      });
    }
    builtUI = {
      fingerprint,
      actions: new Map(built.tools.map((t) => [t.name, t])),
      describe: built.describe,
      read: built.read,
      wait: built.wait,
      find: built.find,
      guidePage: built.guidePage,
    };
    return builtUI;
  }

  /** An action's full id, for a name the model gave as an index line gives it; the name itself when it means no one action. */
  function fullActionId(name: string): string {
    const meant = resolveActionName(currentPage, name);
    return meant && 'id' in meant ? meant.id : name;
  }

  // The host's tools the model is given. A host tool with a UI tool's name, or
  // with the id of an action of the page, is withheld: for a
  // UI-only agent, the page is the authority.
  function hostTools(ui: CurrentUI | null): RegisteredTool[] {
    const sdkOwned = new Set(sdkTools.map((t) => t.name));
    if (!ui) return [...config.tools.tools.filter((t) => !sdkOwned.has(t.name)), ...sdkTools];
    const taken = (name: string) =>
      sdkOwned.has(name) || ui.actions.has(name) || UI_TOOL_NAMES.has(name);
    const withheld = config.tools.tools.filter((t) => taken(t.name)).map((t) => t.name);
    if (withheld.length > 0) {
      log('error', 'agent:ui', 'Host tools collide with UI tools or action ids; the host tools are withheld this turn', {
        turnId,
        withheld,
      });
    }
    return [...config.tools.tools.filter((t) => !taken(t.name)), ...sdkTools];
  }

  /** Every tool a call can name: the host's, and the page's actions. What an approved call is looked up in. */
  function callableTools(): RegisteredTool[] {
    const ui = currentUI();
    return [...hostTools(ui), ...(ui ? [...ui.actions.values()] : [])];
  }

  // What the turn policy constrained this step to, in terms of the page's
  // actions (set in prepareStep): `ui_act` enforces it, since the model's own
  // tool list only knows `ui_act`.
  let stepActions: { only: ReadonlySet<string> | null; forced: string | null } = { only: null, forced: null };

  /**
   * `ui_act`: runs one action of the page. The action's own tool goes through
   * `executeCall`, so the call is validated against the action's definition,
   * counted, judged by policy and approved as the action it is.
   */
  function actAiTool(): AiTool {
    return dynamicTool({
      description:
        'Runs one action of the user’s page, as the user would. `action` is an action id from the page’s index; `input` is what it takes. ' +
        `${LINE_SAYS_ALL}: act on any other line straight away, and call ${UI_DESCRIBE_TOOL} first only for those. ` +
        `The answer says what happened, what the page now offers where that changed, and what it shows.`,
      inputSchema: jsonSchema({
        type: 'object',
        properties: {
          action: { type: 'string', description: 'The action’s id, or the name its line in the page’s index starts with.' },
          input: { type: 'object', description: 'The action’s input. Leave out for an action that takes nothing.' },
        },
        required: ['action'],
        additionalProperties: false,
      }),
      execute: (rawArgs: unknown, options: { toolCallId?: string } | undefined): Promise<string> => {
        const toolUseId = options?.toolCallId ?? `tool_${Date.now()}`;
        return tracked(toolUseId, UI_ACT_TOOL, rawArgs, () => act(rawArgs, toolUseId));
      },
      toModelOutput,
    });

    async function act(rawArgs: unknown, toolUseId: string): Promise<string> {
        const { action: requested, input: actionInput } = (rawArgs ?? {}) as { action?: unknown; input?: unknown };
        // Taken as the call arrives, like any UI call (ui-sequence.ts), and
        // given up if it never reaches the page.
        const uiSlot = uiSequence.reserve();
        const notAnAction = (error: string): string => {
          uiSlot.release();
          ledger.record({ tool: typeof requested === 'string' && requested ? fullActionId(requested) : UI_ACT_TOOL, ok: false, error });
          const text = JSON.stringify({ success: false, notRun: true, error });
          callsNotRun.set(toolUseId, error);
          executedToolResults.push({ toolCallId: toolUseId, toolName: UI_ACT_TOOL, result: text });
          return text;
        };
        if (typeof requested !== 'string' || !requested) return notAnAction(`${UI_ACT_TOOL} needs "action": an action id from the page's index.`);
        // The name as an index line gives it, or the full id (page-index.ts `resolveActionName`): the
        // full id is what the policy, the ledger and the page know it by.
        const early = resolveActionName(currentPage, requested);
        if (early && 'ambiguous' in early) return notAnAction(ambiguousNameError(requested, early.ambiguous));
        let action = early?.id ?? requested;
        if (stepActions.forced && action !== stepActions.forced) {
          return notAnAction(`This step runs "${stepActions.forced}" and nothing else: call ${UI_ACT_TOOL} with that action.`);
        }
        if (stepActions.only && !stepActions.only.has(action)) {
          return notAnAction(`"${action}" is not available at this step.`);
        }
        // Looked up in the page as it is now: an earlier action of this response may have changed it,
        // so once the actions called before it have answered (a button the fields before it enable,
        // the field the Next before it shows). Looked up as the call arrived, it was refused as not
        // on the page whenever an earlier call of the same response was what offered it.
        await uiSlot.ready();
        // Looked up again in the page as the calls before it left it.
        const meant = resolveActionName(currentPage, requested);
        if (meant && 'ambiguous' in meant) return notAnAction(ambiguousNameError(requested, meant.ambiguous));
        if (meant) action = meant.id;
        const ui = currentUI();
        const tool = ui?.actions.get(action);
        if (!tool) {
          const ids = ui ? [...ui.actions.keys()] : [];
          const near = ids.filter((id) => id.includes(action) || action.includes(id)).slice(0, 8);
          return notAnAction(
            `"${action}" is not an action of the page as it is now.` +
              (near.length ? ` Did you mean: ${near.join(', ')}?` : ' Read the page’s index for what it offers; an action is named by its id there.'),
          );
        }
        const { text, ran } = await executeCall(tool, actionInput ?? {}, toolUseId, uiSlot).finally(() => uiSlot.release());
        if (!ran) callsNotRun.set(toolUseId, notRunReason(text));
        executedToolResults.push({ toolCallId: toolUseId, toolName: UI_ACT_TOOL, result: text });
        return text;
    }
  }

  /** A tool the model is given, as a turn policy sees it: its name, kind and class. */
  function describeStepTool(name: string): StepTool {
    if (UI_TOOL_NAMES.has(name)) return { name, kind: 'ui' };
    // The SDK's own tools take their names before the host's (hostTools).
    const registered = sdkTools.find((t) => t.name === name) ?? config.tools.tools.find((t) => t.name === name);
    if (!registered) return { name, kind: 'builtin' };
    return { name, kind: registered.kind === 'ui' ? 'ui' : 'backend', ...(registered.toolClass ? { toolClass: registered.toolClass } : {}) };
  }

  function assembleTools(): Record<string, AiTool> {
    const ui = currentUI();
    const tools: Record<string, AiTool> = {};
    for (const t of hostTools(ui)) tools[t.name] = toAiTool(t);
    if (ui) {
      tools[UI_ACT_TOOL] = actAiTool();
      tools[UI_DESCRIBE_TOOL] = toAiTool(ui.describe);
      tools[UI_READ_TOOL] = toAiTool(ui.read);
      tools[UI_WAIT_TOOL] = toAiTool(ui.wait);
      // The whole app, searched by the client's lookup: only when it says it answers it.
      if (client?.lookup.includes('find')) tools[FIND_TOOL] = toAiTool(ui.find);
    }
    // What the prompt leaves out of the client's knowledge, read when it is needed, and another page's when the client answers it.
    if (knowledge && !tools[KNOWLEDGE_TOOL]) {
      tools[KNOWLEDGE_TOOL] = toAiTool(
        knowledgeTool(knowledge, ui && client?.lookup.includes('guide') ? ui.guidePage : undefined, knowledgePlacement),
      );
    }
    return tools;
  }

  /**
   * The turn after the user's decision on an approval card:
   * redeem the token and run exactly the stored call, or learn that they
   * declined. What happened goes to the model as an `<approval>` note.
   *
   * A call that was run is ONE call to the model: its outcome becomes the
   * result of the call the model made, in place of "waiting for approval"
   * (`outcome`, which `convertHistoryToCoreMessages` puts there), and is
   * persisted as a result of that same call id, so later turns read it the
   * same way. Only when that call is no longer in the history the model is
   * given does the outcome follow the user's message as a call of its own.
   */
  async function continueApproval(continuation: ApprovalContinuation): Promise<{
    note: string;
    /** The approved call's outcome, as the result of the call already in the history. */
    outcome: TurnHistoryMessage | null;
    messages: ModelMessage[];
    persisted: TurnMessage[];
  }> {
    const outcome = await resolveContinuation(config.approvals, continuation, {
      userId: input.userId,
      conversationId: input.conversationId,
    });
    /** The tool name of the call the model made that waited on this approval, when the history still holds it. */
    const askedAs = (approvalId: string): string | null => {
      for (const m of input.history ?? []) {
        if (m.role !== 'assistant') continue;
        const call = m.tool_calls?.find((tc) => tc.id === approvalId);
        if (call) return call.function?.name ?? (call as unknown as { name?: string }).name ?? 'unknown';
      }
      return null;
    };
    /**
     * A call that will never run says so as its stored result, in place of
     * "waiting for approval", so a later turn reads how it ended.
     */
    const settledNotRun = (approvalId: string, note: string, content: string) => {
      const name = askedAs(approvalId);
      return name
        ? {
            note,
            outcome: { role: 'tool' as const, content, tool_call_id: approvalId, name },
            messages: [],
            persisted: [{ role: 'tool' as const, content, toolCallId: approvalId, name }],
          }
        : { note, outcome: null, messages: [], persisted: [] };
    };
    if (outcome.kind === 'note') {
      log('info', 'agent:tool', 'Approval continuation ran nothing', { turnId, approvalId: continuation.approvalId, decision: continuation.decision });
      if (!outcome.settled) return { note: outcome.note, outcome: null, messages: [], persisted: [] };
      return settledNotRun(continuation.approvalId, outcome.note, notRunResult(approvalMarker(outcome.settled, false)));
    }
    const { call } = outcome;
    const tool = callableTools().find((t) => t.name === call.tool);
    if (!tool) {
      log('warn', 'agent:tool', 'Approved call is not available this turn; it was not run', { turnId, approvalId: call.approvalId, toolName: call.tool });
      return settledNotRun(
        call.approvalId,
        unavailableNote(call.tool),
        notRunResult(approvalMarker('approved', false), 'It is not available where they are now.'),
      );
    }
    const uiSlot = tool.kind === 'ui' ? uiSequence.reserve() : undefined;
    const executed = await executeCall(tool, call.args, call.approvalId, uiSlot, {
      approvalId: call.approvalId,
      argsHash: call.argsHash,
      ...(outcome.receipt ? { receipt: outcome.receipt } : {}),
    }).finally(() => uiSlot?.release());
    const { ran } = executed;
    // The result says it was approved by the person and run once (or not run), for this turn and every later one.
    const text = markedResult(executed.text, approvalMarker('approved', ran));
    const { title } = declaredTitle(tool);
    // The model sees the call as it would have made it: a UI action through `ui_act`.
    const called =
      tool.kind === 'ui'
        ? { name: UI_ACT_TOOL, input: { action: tool.name, input: call.args } }
        : { name: tool.name, input: call.args };
    const refusal = ran ? null : (JSON.parse(executed.text) as { error?: string }).error ?? 'it was refused';
    // The call the model made, which answered "waiting for approval": its id is the approval's.
    const asked = (input.history ?? []).some(
      (m) => m.role === 'assistant' && m.tool_calls?.some((tc) => tc.id === call.approvalId),
    );
    if (asked) {
      return {
        note: ran ? ranNote(title, 'replaced') : refusedNote(title, refusal!),
        outcome: { role: 'tool', content: text, tool_call_id: call.approvalId, name: called.name },
        messages: [],
        persisted: [{ role: 'tool', content: text, toolCallId: call.approvalId, name: called.name }],
      };
    }
    const callId = `${call.approvalId}-approved`;
    return {
      note: ran ? ranNote(title, 'follows') : refusedNote(title, refusal!),
      outcome: null,
      messages: [
        { role: 'assistant', content: [{ type: 'tool-call', toolCallId: callId, toolName: called.name, input: called.input }] },
        { role: 'tool', content: [{ type: 'tool-result', toolCallId: callId, toolName: called.name, output: { type: 'text', value: text } }] },
      ],
      persisted: [
        { role: 'assistant', content: null, toolCalls: [{ id: callId, name: called.name, arguments: called.input }] },
        { role: 'tool', content: text, toolCallId: callId, name: called.name },
      ],
    };
  }

  /**
   * The calls the host asked for at turn start (`input.prefetch`,
   * tools/prefetch.ts), made at once and side by side, each through
   * `executeCall` as a model's call is: validated, counted, judged by policy and
   * the guards. A call to a tool the turn does not offer by name (a UI action,
   * a choice, a trailer), one that would need approval, and, in a speculative
   * turn, one to a tool that is not read-only, is dropped and logged; the model
   * may still make it. What remains is one assistant message calling them all
   * and their results, failures included, as the model would have made them.
   */
  async function runPrefetch(source: NonNullable<AgentTurnInput['prefetch']>): Promise<Prefetched> {
    let asked: unknown;
    try {
      asked = await source;
    } catch (err) {
      log('warn', 'agent:tool', 'The host’s prefetchToolCalls failed; nothing was prefetched', { turnId, error: err instanceof Error ? err.message : String(err) });
      return { messages: [], persisted: [] };
    }
    const { calls, refused } = readPrefetchCalls(asked);
    if (refused.length > 0) log('warn', 'agent:tool', 'Some prefetched calls were not ones; they were left out', { turnId, refused });
    const offered = hostTools(currentUI());
    const runnable: Array<{ call: PrefetchToolCall; tool: RegisteredTool }> = [];
    for (const call of calls) {
      const tool = offered.find((t) => t.name === call.name);
      const why = !tool
        ? 'it is not one of the turn’s tools'
        : tool.kind === 'ui'
          ? 'it is a UI action'
          : (USER_INPUT_TOOLS as readonly string[]).includes(tool.name)
            ? 'it asks the person something'
            : tool.trailer === true
              ? 'it is written as a trailer'
              : approvalRequirement(tool).required
                ? 'it needs the person’s approval'
                : input.speculative && !isReadOnlyTool(tool)
                  ? 'the turn is speculative and the tool is not read-only'
                  : null;
      if (why) {
        log('debug', 'agent:tool', 'Prefetched call dropped', { turnId, toolName: call.name, why });
        continue;
      }
      runnable.push({ call, tool: tool! });
    }
    if (runnable.length === 0) return { messages: [], persisted: [] };
    const made = await Promise.all(
      runnable.map(async ({ call, tool }) => {
        // An id of the provider's alphabet, like a model's own.
        const toolCallId = `oui_prefetch_${randomUUID().replace(/-/g, '')}`;
        const outcome = await executeCall(tool, call.input, toolCallId, undefined, undefined, { prefetch: true });
        return { call, tool, toolCallId, outcome };
      }),
    );
    // A call dropped for approval, or one the turn's stop came before, was never made.
    const kept = made.filter((m) => !m.outcome.dropped && (m.outcome.ran || !stopState.reason()));
    log('info', 'agent:tool', 'Prefetched calls made', {
      turnId,
      made: kept.map((m) => ({ toolName: m.tool.name, ran: m.outcome.ran })),
      dropped: made.length - kept.length,
    });
    if (kept.length === 0) return { messages: [], persisted: [] };
    const args = (value: unknown): Record<string, unknown> =>
      value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    return {
      messages: [
        { role: 'assistant', content: kept.map((m) => ({ type: 'tool-call' as const, toolCallId: m.toolCallId, toolName: m.tool.name, input: args(m.call.input) })) },
        {
          role: 'tool',
          content: kept.map((m) => ({
            type: 'tool-result' as const,
            toolCallId: m.toolCallId,
            toolName: m.tool.name,
            output: toModelOutput({ toolCallId: m.toolCallId, output: m.outcome.text }),
          })),
        },
      ],
      persisted: [
        { role: 'assistant', content: null, toolCalls: kept.map((m) => ({ id: m.toolCallId, name: m.tool.name, arguments: args(m.call.input) })) },
        ...kept.map((m): TurnMessage => ({ role: 'tool', content: m.outcome.text, toolCallId: m.toolCallId, name: m.tool.name })),
      ],
    };
  }

  /**
   * The turn the person's tab started by itself, because work the assistant
   * started in an earlier turn finished after that turn had ended (the
   * payload's `resume`, resume/resumed-calls.ts).
   *
   * Each request whose call this conversation holds, still "running", has its
   * final answer read from the realtime server (kept 35 minutes). It becomes
   * that call's result in the words `ui_wait` gives once work ends
   * (`laterAnswerFor`), and, like an approved call's outcome
   * (continueApproval), it is a later result of the call already in the
   * history: it takes the call's place in what the model is given, and is
   * persisted under the call's own id, so every later turn reads the outcome
   * instead of "still running". A final answer that cannot be read is said in
   * the note, and nothing is stored for it. `note` is null when nothing is
   * left to report: the turn then calls no model.
   */
  async function resumeAfterWork(resume: ResumeContinuation): Promise<{
    note: string | null;
    /** The later results, as the history gives them to the model. */
    outcomes: TurnHistoryMessage[];
    persisted: TurnMessage[];
    record: ResumedTurn;
  }> {
    const { calls, ignored } = resumedCalls(input.history ?? [], resume.requestIds);
    for (const left of ignored) {
      log('info', 'agent:turn', 'A resumed turn left a request out', { turnId, requestId: left.requestId, reason: left.reason });
    }
    const channel = config.ui?.channel;
    const finals = await Promise.all(
      calls.map(async (call) => {
        if (!channel) return null;
        try {
          return await channel.awaitResult(call.requestId, {
            userId: input.userId,
            timeoutMs: RESUME_READ_WAIT_MS,
            signal: abortController.signal,
            final: true,
          });
        } catch (err) {
          log('warn', 'agent:turn', 'Could not read the final answer of work a resumed turn reports', {
            turnId,
            requestId: call.requestId,
            error: err instanceof Error ? err.message : String(err),
          });
          return null;
        }
      }),
    );
    const page = client?.page ?? [];
    const reported: ResumedCall[] = [];
    const unreadable: ResumedCall[] = [];
    const outcomes: TurnHistoryMessage[] = [];
    const persisted: TurnMessage[] = [];
    calls.forEach((call, i) => {
      const final = finals[i];
      // None kept (expired, or never received), or a relay that keeps only first answers handing back the acknowledgment.
      if (!final || final.interim) {
        unreadable.push(call);
        return;
      }
      const answer = laterAnswerFor(final, call, page, {
        maxObservationChars: config.ui?.maxObservationChars,
        maxAnswerDataChars: config.ui?.maxAnswerDataChars,
        stateDigest,
        maxStateDigestChars: config.ui?.maxStateDigestChars,
        log: (level, message, data) => log(level, 'agent:ui', message, { turnId, ...data }),
      });
      const text = JSON.stringify(callResultPayload(answer).payload ?? { error: 'no result' });
      // Stored as the model is sent it; an approved call keeps saying it was approved and run once.
      const content = answerWithoutState(call.approval !== undefined ? markedResult(text, call.approval as ApprovalMarker) : text);
      outcomes.push({ role: 'tool', content, tool_call_id: call.callId, name: call.name });
      persisted.push({ role: 'tool', content, toolCallId: call.callId, name: call.name });
      reported.push(call);
    });
    const record: ResumedTurn = {
      requestIds: [...resume.requestIds],
      reported: reported.map((c) => c.requestId),
      unreadable: unreadable.map((c) => c.requestId),
      ignored,
    };
    log('info', 'agent:turn', 'Turn resumed after work that finished after its turn ended', { turnId, resumed: record });
    const titles = new Map(pageActions(page).actions.map((a) => [a.entry.id, a.entry.title]));
    return {
      note: reported.length + unreadable.length > 0 ? resumeNote(reported, unreadable, (id) => titles.get(id)) : null,
      outcomes,
      persisted,
      record,
    };
  }

  // Track cumulative text length emitted this turn.
  let totalTextEmitted = 0;

  // ─── Rounds are paragraphs ─────────────────────────────────────────────────
  // The turn streams as one reply, but the model writes it in rounds: text, a
  // tool call, then more text. Joined as they come, "Adding the file now." and
  // "I added it." read "now.I added" (dev, 2026-10-07). Where a round that said
  // something ended in tool calls, and more text follows, the stream carries a
  // paragraph break. Positions are in the turn's text (`streamedText`): the SDK
  // reports a step's end before the next step starts, but the text stream can
  // still be delivering that step's own text, so the break goes where the step's
  // text ends, not when its end is reported. The break is only streamed; what
  // the model said is recorded as it said it.
  const ROUND_BREAK = '\n\n';
  /** The turn's text the steps have reported so far. */
  let stepTextReported = 0;

  // ─── Rounds are announced ──────────────────────────────────────────────────
  // Each piece of text says which round it belongs to (`step`), and each
  // round's end is sent once all of its text has been (`agent:round_end`):
  // whether it called tools, and whether it is the turn's last word (`final`).
  // A consumer that shows or speaks only what the turn ends with, never what
  // the model said before a tool call (the live-call handler's
  // `speak: 'final-round'`), holds a round's text until its end. A round ends
  // where its text ends in the turn's text, for the reason the paragraph break
  // does: the stream may still be delivering it when its end is reported.
  interface RoundEnd {
    /** Where the round's text ends, in the turn's text. */
    at: number;
    calledTools: boolean;
    final: boolean;
    /** It said something and called tools: text after it starts a new paragraph. */
    paragraph: boolean;
  }
  /** Rounds whose end has been reported and not yet sent: the stream has not reached it. */
  const roundEnds: RoundEnd[] = [];
  /** The round whose text is being streamed (and is in the coalescing buffer): every round before it has been sent as ended. */
  let streamingStep = 0;
  /** Text that follows starts a new paragraph. */
  let paragraphPending = false;
  /** Whether these calls asked the person something: a call to a user-input tool that ran. */
  const askedTheUser = (toolCalls: ReadonlyArray<{ toolCallId: string; toolName: string }>) =>
    toolCalls.some((tc) => (USER_INPUT_TOOLS as readonly string[]).includes(tc.toolName) && !callsNotRun.has(tc.toolCallId));
  /**
   * Whether the turn ends after a round that called these tools: the
   * conditions `stopWhen` holds the model to, beside the step count.
   */
  const endsAfterRound = (text: string | undefined, toolCalls: ReadonlyArray<{ toolCallId: string; toolName: string }>) =>
    approvalHold !== null || handedBackForTime || askedTheUser(toolCalls) || endsOnAnswerless(text, toolCalls);

  // ─── Coalesce token deltas ─────────────────────────────────────────────────
  // Buffer for 50ms or 32 chars, whichever comes first, to avoid one HTTP POST
  // per token delta to the realtime server.
  const COALESCE_MS = 50;
  const COALESCE_CHARS = 32;
  let tokenBuffer = '';
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const flushTokenBuffer = async () => {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (tokenBuffer.length > 0) {
      const text = tokenBuffer;
      tokenBuffer = '';
      totalTextEmitted += text.length;
      await config.emit.emit(socketRoom, AGENT_SOCKET_EVENTS.TOKEN, {
        turnId,
        text,
        step: streamingStep,
        timestamp: Date.now(),
      });
    }
  };

  /**
   * Sends the end of every round the text stream has delivered all of: what
   * is left of its text, then its end. Each emit is made before anything is
   * awaited, so the room and a host observing the turn get them in order.
   */
  const endReachedRounds = async (): Promise<void> => {
    const sends: Promise<void>[] = [];
    while (roundEnds.length > 0 && streamedText.length >= roundEnds[0].at) {
      const end = roundEnds.shift()!;
      sends.push(flushTokenBuffer());
      sends.push(
        config.emit.emit(socketRoom, AGENT_SOCKET_EVENTS.ROUND_END, {
          turnId,
          step: streamingStep,
          calledTools: end.calledTools,
          final: end.final,
          timestamp: Date.now(),
        }),
      );
      streamingStep += 1;
      paragraphPending ||= end.paragraph;
    }
    await Promise.all(sends);
  };

  /**
   * Streams text the worker itself says, not the model (the reply when every
   * attempt was cut off at the output limit), as a round of its own: the
   * turn's last word.
   */
  const sayAsFinalRound = async (text: string): Promise<void> => {
    const reply = (streamedText ? ROUND_BREAK : '') + text;
    paragraphPending = false;
    streamedText += reply;
    tokenBuffer += reply;
    roundEnds.push({ at: streamedText.length, calledTools: false, final: true, paragraph: false });
    await endReachedRounds();
  };

  /**
   * A turn event that comes after what the model has said so far: the text
   * still held for coalescing is sent first. A tool's call and an approval's
   * preview then reach the room, and a host observing the turn's events, after
   * the words the model said before them, as they were said.
   */
  const emitAfterText = async (event: string, data: unknown) => {
    await flushTokenBuffer();
    await config.emit.emit(socketRoom, event, data);
  };

  // The model's thinking, relayed to the room: its start and end, and its
  // summary when the host asked the model for one (reasoning-relay.ts).
  const reasoningRelay = createReasoningRelay({
    turnId,
    emit: (event, data) => config.emit.emit(socketRoom, event, data),
    coalesceMs: COALESCE_MS,
    coalesceChars: COALESCE_CHARS,
  });

  // Run the multi-round generation
  try {
  // ─── Prompt cache breakpoints ──────────────────────────────────────────────
  // Every round of every turn re-sent the same ~25k-token prefix at full price:
  // the system prompt plus ~87 tool schemas, unchanged from the first call to
  // the last. A five-round turn paid for it five times.
  //
  // Providers that cache by breakpoint (Bedrock, Anthropic) render the request
  // as tools -> system -> messages, and a breakpoint caches the whole prefix up
  // to itself. So a breakpoint at the end of the system block covers the tool
  // definitions too, even where the provider offers no way to mark tools.
  //
  // What marks a breakpoint is provider-specific, so it is the host's to say
  // (`promptCacheBreakpoint`, e.g. PROMPT_CACHE_BREAKPOINTS.bedrock). Without
  // one, nothing is marked: a provider that caches on its own still does.
  //
  // The system prompt has to travel as a message rather than the top-level
  // `system` field, because only a message carries `providerOptions`.
  //
  // Three breakpoints, each on content that is append-only:
  //   1. system (+ tools) — identical for every round of a segment, and for
  //      every turn on the same page.
  //   2. the end of the incoming history — stable across the rounds that follow
  //      it, since a round appends rather than rewrites.
  //   3. the end of the conversation as each step sends it, moved forward every
  //      step, so the next step reads this one's calls and answers from the
  //      cache. With only the first two, everything after the user's message
  //      went uncached at every step: on dev a turn's UI answers (up to tens of
  //      thousands of tokens each) were paid in full again on every later step.
  // What a step alone is told (its notes) goes after the third, so it never
  // changes a prefix (step-messages.ts).
  //
  // Caching is a PREFIX match: one byte earlier in the prefix invalidates
  // everything after it. Nothing volatile may move ahead of these points — no
  // timestamp or request id in the system prompt, and a stable tool order.
  // A new segment changes the tool set, so it writes a new prefix; that happens
  // only when the page changes. `cacheReadTokens` in the usage below is how you
  // tell caching is still working.
  const cachePoint = config.promptCacheBreakpoint;

  // A stop asked for while the turn waited to start (in a queue, or for the
  // turns before it to be stored) is heard first: nothing runs, and the turn
  // stores only that it was stopped.
  await stopWatch.checked();
  const stoppedBeforeStart = stopOf(abortController.signal);
  if (stoppedBeforeStart) return await finishStopped(stoppedBeforeStart, { expired: null, continued: null, resumed: null });

  // ─── The calls the host asked for at turn start ────────────────
  // Made now, while the rest of the prompt is built, and given to the model before its first step.
  prefetching = input.prefetch !== undefined ? runPrefetch(input.prefetch) : null;

  // ─── The turn after an approval decision ────────────────
  // In a speculative turn, the decision is redeemed only once the call service has taken the turn.
  if (input.approval && input.speculative && input.speculative.state() !== 'taken' && !(await input.speculative.whenTaken(abortController.signal))) {
    return await finishStopped(stopOf(abortController.signal) ?? new TurnStopped('superseded', Date.now()), { expired: null, continued: null, resumed: null });
  }
  const continued = input.approval ? await continueApproval(input.approval) : null;

  // ─── The turn resumed after work that finished after its turn ────────────
  const resumed = input.resume ? await resumeAfterWork(input.resume) : null;

  // ─── Calls still stored as waiting, whose approval expired undecided ──────
  //
  // A card that expires with nobody clicking it sends nothing, so no turn ever
  // stored how the call ended: every later turn read "waiting for approval…
  // has not run" (dev, 2026-10-04). At the start of a turn the store is asked
  // about each call the history still shows as waiting. Only its explicit
  // answer settles one: `claimed` stores the expired result under the call's
  // own id; `already` (another turn holds the claim) tells the model for this
  // turn and stores nothing; `open` and `unknown` leave the call as it is. A
  // call whose "waiting" row is not in the history yet is simply not found.
  // Expiry is the store's clock's to decide, never this process's.
  /** Calls beyond the newest few are left: a store call per waiting call, on every turn, has to stay small. */
  const MAX_WAITING_SETTLED = 5;
  async function settleExpiredWaiting(): Promise<{
    outcomes: TurnHistoryMessage[];
    persisted: TurnMessage[];
    claimed: string[];
    /** How many expired with nobody deciding, how many the user had approved, and how many were withdrawn. */
    undecided: number;
    approved: number;
    withdrawn: number;
  }> {
    const settled = { outcomes: [] as TurnHistoryMessage[], persisted: [] as TurnMessage[], claimed: [] as string[], undecided: 0, approved: 0, withdrawn: 0 };
    const store = config.approvals;
    if (!store?.settleExpired) return settled;
    const owner = { userId: input.userId, conversationId: input.conversationId };
    const waiting = waitingCalls(input.history ?? [])
      // The call this very turn carries the decision for is the continuation's.
      .filter((w) => w.approvalId !== input.approval?.approvalId)
      .slice(0, MAX_WAITING_SETTLED);
    const answers = await Promise.all(
      waiting.map(async (w) => {
        try {
          return { w, answer: await store.settleExpired!(w.approvalId, owner) };
        } catch (err) {
          // A store that cannot be reached settles nothing: the call keeps reading "waiting".
          log('warn', 'agent:tool', 'Could not ask the approval store about a waiting call', { turnId, approvalId: w.approvalId, error: err instanceof Error ? err.message : String(err) });
          return { w, answer: null };
        }
      }),
    );
    for (const { w, answer } of answers) {
      if (answer?.outcome !== 'claimed' && answer?.outcome !== 'already') continue;
      // The user had approved it and it was never run, or nobody decided: the result says which.
      const wasApproved = answer.decided === 'approved';
      // Withdrawn (a new message, or its turn stopped) is said as that, not as time running out.
      const content = notRunResult(
        answer.withdrawn
          ? withdrawnMarker(answer.withdrawn, wasApproved)
          : wasApproved
            ? approvedExpiredMarker()
            : approvalMarker('expired', false),
      );
      if (answer.withdrawn) settled.withdrawn += 1;
      else if (wasApproved) settled.approved += 1;
      else settled.undecided += 1;
      const name = w.name ?? 'unknown';
      settled.outcomes.push({ role: 'tool', content, tool_call_id: w.approvalId, name });
      if (answer.outcome === 'claimed') {
        settled.persisted.push({ role: 'tool', content, toolCallId: w.approvalId, name });
        settled.claimed.push(w.approvalId);
      }
      log('info', 'agent:tool', 'A waiting call’s approval expired without the call running', {
        turnId,
        approvalId: w.approvalId,
        decided: wasApproved ? 'approved' : null,
        ...(answer.withdrawn ? { withdrawn: answer.withdrawn } : {}),
        stored: answer.outcome === 'claimed',
      });
    }
    return settled;
  }
  const expired = await settleExpiredWaiting();

  // Stopped while the approved call ran, or while the store was asked: the model is not called.
  const stoppedBeforeModel = stopOf(abortController.signal);
  if (stoppedBeforeModel) return await finishStopped(stoppedBeforeModel, { expired, continued, resumed });

  // Convert history to AI SDK CoreMessage format. Everything before the end
  // of the conversation is sent exactly as it was sent before, so the prompt
  // cache reads it (step-messages.ts). What is true only now — the page's
  // index and values, the user's clock, a note on calls whose approval
  // expired, the host's step context — is not added to the user's message,
  // which the host stores as the person wrote it: the index goes after the
  // system prompt, the page's values after the conversation (`stepTail`), and
  // the rest in the turn's context, beside the message (`turnContext`). An approved
  // call that ran is the result of the call the model made (see
  // continueApproval).
  const turnFilesGiven = !!fileArea && (input.attachments?.length ?? 0) > 0;
  const messages: ModelMessage[] = [
    ...convertHistoryToCoreMessages(
      // An approved call's outcome, an expired one's, and work's that ended after its turn, is a later
      // result of the call already in the history: it takes that call's place.
      [...(input.history ?? []), ...expired.outcomes, ...(continued?.outcome ? [continued.outcome] : []), ...(resumed?.outcomes ?? [])],
      [input.content, continued?.note, resumed?.note].filter(Boolean).join('\n\n'),
      // The turn's own message, when the history already holds it: its files are given below,
      // each with its line, so the history's copy of the message does not name them again.
      turnFilesGiven && input.history?.at(-1)?.role === 'user' ? input.history.length - 1 : null,
      // The page it was sent from, with it as every later turn's history gives it.
      pageAtStart,
      // A trailer tool's calls, read as the trailers the model was taught to write.
      trailerNames,
    ),
    ...(continued?.messages ?? []),
  ];
  // The turn's files go with its message, after everything said about it.
  // A file that cannot be had is named with why; the turn goes on with the others.
  if (fileArea && turnFilesGiven) {
    try {
      const files = await turnAttachmentParts(input.attachments!, {
        store: fileArea.store,
        owner: fileOwner,
        guard: fileGuard,
        pdfAsDocument: fileArea.pdfAsDocument ?? false,
        perMessage: fileArea.perMessage,
        signal: abortController.signal,
      });
      if (files.failures.length > 0) {
        log('warn', 'agent:tool', 'Some of the message’s files could not be loaded; the turn goes on without them', { turnId, failures: files.failures });
      }
      messages.splice(0, messages.length, ...withTurnAttachments(messages, files));
    } catch (err) {
      log('error', 'agent:tool', 'The message’s files could not be given; the turn goes on with their lines', {
        turnId,
        error: err instanceof Error ? err.message : String(err),
      });
      messages.splice(
        0,
        messages.length,
        ...withTurnAttachments(messages, {
          parts: [],
          notes: [withReferenceLines('', input.attachments!), 'These files could not be loaded with this message.'],
          failures: [],
        }),
      );
    }
  }

  // The system prompt goes in `instructions`, NOT in `messages`.
  //
  // ai v7 rejects a system-role entry in `messages` outright —
  // AI_InvalidPromptError, "System messages are not allowed in the prompt or
  // messages fields" — because `allowSystemInMessages` defaults to false. An
  // earlier attempt at these breakpoints put it there and broke every turn.
  //
  // `instructions` takes `string | SystemModelMessage | SystemModelMessage[]`,
  // and the message form carries `providerOptions`, so the breakpoint travels
  // with it. (`system` is the deprecated alias for the same type.)
  // What the page offers, after the system prompt with a breakpoint of its own:
  // it is the same for every step and every turn on the same page, so it is
  // read from the cache, and when the page changes only it and what follows are
  // written again. A change during the turn reaches the model in the answer
  // that made it (ui-tools.ts `forModel`).
  const pageIndexFit = client && client.page.length > 0 ? indexFit(client.page, config.ui?.maxIndexChars ?? DEFAULT_INDEX_CHARS) : null;
  const pageIndexText = pageIndexFit?.text ?? null;
  type Instructions = { role: 'system'; content: string; providerOptions?: typeof cachePoint } | Array<{ role: 'system'; content: string; providerOptions?: typeof cachePoint }>;
  /**
   * What a step is told before the conversation, for the tools it offers: the
   * system prompt and the page's index. Steps told the same words are given
   * the same instructions, so the cache reads one from the other.
   */
  const instructionsByTools = new Map<string, Instructions>();
  const instructionsByWords = new Map<string, Instructions>();
  const instructionsFor = (offered: OfferedTools): Instructions => {
    const held = instructionsByTools.get(offered.key);
    if (held) return held;
    const systemMessage = {
      role: 'system' as const,
      content: systemPromptFor(offered),
      ...(cachePoint ? { providerOptions: cachePoint } : {}),
    };
    // The page's own block, after the system prompt's breakpoint: what the host says about the page,
    // the page's knowledge whole (`page-block` placement), then what the page offers. Each changes
    // with the page, so only this block and what follows are written again when the page changes.
    const pageKnowledgeText =
      knowledge && knowledgePlacement === 'page-block' ? renderClientKnowledge(knowledge, KNOWLEDGE_PROMPT_CHARS, offered) : '';
    const pageParts = [
      ...(pageContextText ? [pageContextText] : []),
      ...(pageKnowledgeText ? [pageKnowledgeText] : []),
      ...(pageIndexText !== null
        ? [
            [
              '<page_index>',
              `The user's screen offers these surfaces and actions. In brackets after an action: what it takes ("?" marks an optional one, a name alone takes text, and "row of <list>" takes a row of that list in the surface's page state, by its key or exact title; "row" alone, of the line's own list, named where its surface is introduced) and what calling it involves; no brackets means it takes nothing.${renderRule(RUN_AN_ACTION, offered)}`,
              pageIndexText,
              '</page_index>',
            ].join('\n'),
          ]
        : []),
    ];
    const pageIndex =
      pageParts.length > 0
        ? {
            role: 'system' as const,
            content: pageParts.join('\n\n'),
            ...(cachePoint ? { providerOptions: cachePoint } : {}),
          }
        : null;
    const words = [systemMessage.content, pageIndex?.content ?? ''].join('\u0000');
    const made: Instructions = instructionsByWords.get(words) ?? (pageIndex ? [systemMessage, pageIndex] : systemMessage);
    instructionsByWords.set(words, made);
    instructionsByTools.set(offered.key, made);
    return made;
  };

  // ─── What is true now: with the turn's message, and after the conversation (step-messages.ts) ───
  // The turn's own message: answers after it are this turn's, and only those
  // are newer than the page the turn began on.
  const turnMessageAt = messages.map((m) => m.role).lastIndexOf('user');
  const turnClock = clockText(new Date(), readClientTimeZone(input.context ?? null));
  const turnSpoken = input.approval || input.resume ? null : readClientMessageInput(input.context ?? null);
  // The reply is spoken on every turn of a call, the turn an approval continues included.
  const turnSpokenReply = readClientReplyOutput(input.context ?? null);
  const turnPageValues =
    client && client.page.length > 0
      ? [
          observationsText(client.observations, config.ui?.maxObservationChars ?? DEFAULT_PAGE_STATE_CHARS, {
            schemas: observationSchemas(client.page),
          }),
          client.fit?.observations?.length ? `Not shown: ${fitNotes(client.fit.observations).join(' ')}` : null,
        ]
      : null;
  /**
   * What is true for the whole turn, sent with the turn's own message on every
   * step (step-messages.ts): never after a tool result, where the model reads
   * it as the person's newest message and drops the result. Its lines about
   * tools (looking, photos, moving the call) are written for the tools the step
   * offers, so steps that offer the same tools are told the same words.
   */
  const turnContextFor = (offered: OfferedTools): string[] => {
    // Whether the model may look at the person, and how, or why it cannot (prompt/vision.ts).
    const turnVisionText = visionText(input.vision, offered);
    // When to offer each photo plan, where a running capture stands, and an update that rode this turn (prompt/capture.ts).
    const turnCaptureText = captureText(input.capture, offered);
    // When to move the call to the caller's phone, which device it is on, and an update that rode this turn (prompt/handoff.ts).
    const turnHandoffText = handoffText(input.handoff, offered);
    return [
      turnClock,
      // A message the person spoke may hold a mis-heard word (prompt/spoken-input.ts). A click on an
      // approval card, and a resume after work, are not messages, so they say nothing.
      ...(turnSpoken ? [spokenInputText(turnSpoken)] : []),
      // A reply a voice will read out is written for the ear (prompt/spoken-reply.ts).
      ...(turnSpokenReply ? [spokenReplyText(turnSpokenReply, trailerNames.filter((name) => offered.has(name)))] : []),
      // When the model may look at the person, or that it cannot see them and why.
      ...(turnVisionText ? [turnVisionText] : []),
      // When the model may ask for photos, and what has happened in a capture.
      ...(turnCaptureText ? [turnCaptureText] : []),
      // When the model may move the call to the caller's phone, and what has happened to their devices.
      ...(turnHandoffText ? [turnHandoffText] : []),
      ...(expired.outcomes.length > 0 ? [expiredNote(expired)] : []),
      ...(input.stepContext?.trim() ? [input.stepContext.trim()] : []),
    ];
  };
  /** The page's state from this turn's newest answer that carried one; until then, as the user's screen sent it. */
  let newestAnswerState: unknown;
  // Where it goes: with the turn's message (the default), or after the conversation, as 0.30 sent it.
  const turnContextPlacement = readTurnContextPlacement(config.turnContextPlacement);
  /**
   * What is true for this step only, after the conversation: the page's state,
   * the page's knowledge by title (`index` placement), and the step's notes.
   */
  const stepTail = (notes: readonly string[], turnContext: readonly string[], offered: OfferedTools): string[] => [
    ...(turnPageValues
      ? [
          [
            '<page_state>',
            sight.blind()
              ? `Not current: an answer came without the page's state (${sight.blind()}). These values are from before it, so read the page before you change anything.`
              : newestAnswerState !== undefined
                ? 'The page as it is now, from the newest answer that carried its state.'
                : 'The page as it was when the user sent their message.',
            `Current values: ${newestAnswerState !== undefined ? JSON.stringify(newestAnswerState) : turnPageValues[0]}`,
            ...(newestAnswerState === undefined && turnPageValues[1] ? [turnPageValues[1]] : []),
            '</page_state>',
          ].join('\n'),
        ]
      : []),
    // The page's knowledge by title, beside its state, where it changes nothing the cache holds.
    ...(knowledge && knowledgePlacement === 'index' ? [knowledgeIndexText(knowledge, offered)].filter((t): t is string => t !== null) : []),
    // Placed after the conversation, the turn's context goes between the page and the notes, as it did in 0.30.
    ...(turnContextPlacement === 'after-conversation' ? turnContext : []),
    ...(notes.length > 0 ? [[STEP_NOTE_OPEN, ...notes, STEP_NOTE_CLOSE].join('\n')] : []),
  ];

  const withCachePoint = (msgs: ModelMessage[]): ModelMessage[] => !cachePoint ? msgs : [
    ...msgs.slice(0, -1),
    ...msgs.slice(-1).map((m) => ({
      ...m,
      providerOptions: { ...(m.providerOptions ?? {}), ...cachePoint },
    }) as ModelMessage),
  ];

  // The calls the host asked for are the turn's first: the model's first step reads their results.
  const prefetched = prefetching ? await prefetching : null;
  const stoppedPrefetching = stopOf(abortController.signal);
  if (stoppedPrefetching) return await finishStopped(stoppedPrefetching, { expired, continued, resumed });
  if (prefetched) messages.push(...prefetched.messages);

  type SegmentStep = Awaited<ReturnType<typeof streamText>['steps']>[number];
  const allSteps: SegmentStep[] = [];
  let conversation: ModelMessage[] = messages;
  let segments = 0;
  let responseMessageCount = 0;
  const usageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  // A step cut off at the output limit having said and called nothing (DEFAULT_MAX_TOKENS).
  let outputLimitRetries = 0;
  let outputLimitNote: string | null = null;
  let outputLimited = false;
  // The step the model declined (finish reason `content-filter`): counted, never stored or given back.
  let declinedStep: SegmentStep | null = null;
  /** Every step of the turn that has ended, but one the model declined: what the host is handed after each round (`afterRound`). */
  const endedSteps: SegmentStep[] = [];
  /**
   * Hands the host the turn's messages so far, in the form `beforeTurnComplete`
   * is given them (`afterRound`). Never awaited, and nothing it throws or
   * rejects with reaches the turn.
   */
  const handRoundToHost = (rounds: number): void => {
    const hook = config.afterRound;
    if (!hook) return;
    const failed = (err: unknown) =>
      log('error', 'agent:turn', 'afterRound failed; the turn goes on without it', { turnId, rounds, error: err instanceof Error ? err.message : String(err) });
    try {
      const newMessages = [
        ...expired.persisted,
        ...(continued?.persisted ?? []),
        ...(resumed?.persisted ?? []),
        ...(prefetched?.persisted ?? []),
        ...convertResponseToTurnMessages({ steps: withRepliesFromCards(withoutWorkingText(endedSteps, false)) }, executedToolResults),
      ];
      const answer: unknown = hook({ rounds, newMessages, ...(pageAtStart ? { pageAtStart } : {}) });
      if (answer instanceof Promise) answer.catch(failed);
    } catch (err) {
      failed(err);
    }
  };

  // A resumed turn with nothing left to report (every request it named left out) calls no model: it
  // ends at once, complete, having stored nothing of its own.
  const modelCalled = !(resumed && resumed.note === null);
  while (modelCalled) {
    segments++;
    const aiTools = assembleTools();
    // The turn's tools, as the model calls them: what a step offers when nothing holds it to fewer.
    const turnTools = Object.keys(aiTools);
    const previousSteps = [...allSteps];

    log('info', 'agent:llm', 'Messages prepared', {
      turnId,
      segment: segments,
      messageCount: conversation.length,
      toolCount: Object.keys(aiTools).length,
    });

    const result = streamText({
      model: replyRecorder,
      instructions: instructionsFor(offeredTools(turnTools)),
      messages: withCachePoint(conversation),
      tools: aiTools,
      maxOutputTokens: maxTokens,
      maxRetries: retries,
      abortSignal: abortController.signal,
      // The host's, the same for every call (a thinking setting that changes invalidates the cache).
      ...(config.modelProviderOptions ? { providerOptions: config.modelProviderOptions } : {}),
      onChunk: async ({ chunk }) => {
        // A model named by its id is not wrapped: its text is recorded here instead.
        if (typeof config.model === 'string') recordReply(chunk as { type: string; text?: unknown });
        reasoningRelay.onPart(chunk);
        // A call no tool of the step can run (a tool the step does not offer, input that would not parse) never
        // reaches `execute`: it is known here, as it arrives, before the step ends or the turn decides to.
        if (chunk.type === 'tool-call' && (chunk as { invalid?: boolean }).invalid) {
          const call = chunk as { toolCallId: string; toolName: string; input: unknown; error?: unknown };
          await callNoToolRan({ toolCallId: call.toolCallId, toolName: call.toolName, input: call.input, error: call.error });
        }
      },
      // An action of the page called as a tool of its own is the `ui_act` call it
      // means, run once (ui/action-as-tool.ts): never refused, then called again.
      repairToolCall: async ({ toolCall, tools }) => {
        const repaired = actionCallAsUiAct(toolCall, tools, (name) => resolveActionName(currentPage, name), UI_ACT_TOOL);
        if (repaired) log('info', 'agent:tool', 'An action called as a tool runs through ui_act', { turnId, action: toolCall.toolName });
        return repaired;
      },
      stopWhen: [
        isStepCount(maxRounds - allSteps.length),
        // The person was asked (a choice, a confirmation, a decision): the turn ends
        // with the question. A call to one that did not run (refused, invalid, sent
        // back for a reply) asked nothing, and the step is handed back to the model.
        (options?: { steps?: ReadonlyArray<{ toolCalls?: ReadonlyArray<{ toolCallId: string; toolName: string }> }> }) =>
          askedTheUser(options?.steps?.at(-1)?.toolCalls ?? []),
        // A call is waiting for the user's approval: the turn ends here.
        () => approvalHold !== null,
        // The step that handed the turn back for time was its last.
        () => handedBackForTime,
        // The step wrote its reply and made only answerless calls, which all succeeded: the
        // answers say nothing the model needs, so it is not called again to read them.
        (options?: { steps?: ReadonlyArray<{ text?: string; toolCalls?: ReadonlyArray<{ toolCallId: string }> }> }) => {
          const last = options?.steps?.at(-1);
          return !!last && endsOnAnswerless(last.text, last.toolCalls ?? []);
        },
      ],
      ...(temperature !== undefined ? { temperature } : {}),
      telemetry: {
        isEnabled: true,
        functionId: `agent-turn:${turnId}`,
      },
      prepareStep: async ({ steps, messages }) => {
        // The policy speaks of the page's actions by their ids, as it always
        // has: a `ui_act` call is shown to it as the action it ran, and the
        // actions are among the tool names it may choose from.
        const actionIds = [...(currentUI()?.actions.keys() ?? [])];
        // Time comes before the host's policy: a step that would not leave time to answer is the last.
        const timing = stepClock.stepStarting();
        if (timing.handBack && !handedBackForTime) {
          log('warn', 'agent:turn', 'Time is short; this step hands the turn back', {
            turnId,
            step: previousSteps.length + steps.length + 1,
            remainingMs: timing.remainingMs,
            longestStepMs: timing.longestStepMs,
            reserveMs: timing.reserveMs,
          });
        }
        handedBackForTime ||= timing.handBack;
        const canOfferChoices = PRESENT_OPTIONS_TOOL in aiTools;
        const stepPolicy: StepPolicy = handedBackForTime
          ? // The host may hold the hand-back step to its own last step (a status, and no card, for a
            // person who asked it to carry on); else it is held to the choice, or to no tool, and told
            // of exactly that.
            (turnPolicy.timeHandBack?.({ turn: turnInfo, canOfferChoices }) ?? {
              note: timeHandBackNote(offeredTools(canOfferChoices ? [PRESENT_OPTIONS_TOOL] : [])),
              toolChoice: canOfferChoices ? { type: 'tool', toolName: PRESENT_OPTIONS_TOOL } : 'none',
            })
          : await turnPolicy.prepareStep({
              // The policy counts steps across the whole turn, not per segment. Each call says whether it
              // ran: one that did not (refused, invalid, a tool the step did not offer) did nothing.
              steps: [...previousSteps, ...steps].map((step) => ({
                toolCalls: (step.toolCalls as Array<{ toolCallId: string; toolName: string; input?: unknown }> | undefined)?.map((tc) => {
                  const notRun = callsNotRun.get(tc.toolCallId);
                  return {
                    toolName:
                      tc.toolName === UI_ACT_TOOL && typeof (tc.input as { action?: unknown } | undefined)?.action === 'string'
                        ? fullActionId((tc.input as { action: string }).action)
                        : tc.toolName,
                    ran: notRun === undefined,
                    ...(notRun !== undefined ? { notRun } : {}),
                  };
                }),
                text: typeof step.text === 'string' ? step.text : '',
              })),
              turnClass,
              allToolNames: [...Object.keys(aiTools), ...actionIds],
              // What each tool is, so a policy can choose by class (the attachment tools are `attachment`).
              allTools: [
                ...Object.keys(aiTools).map((name) => describeStepTool(name)),
                ...actionIds.map((name) => ({ name, kind: 'ui' as const })),
              ],
              turn: turnInfo,
            });
        const { note, ...asked } = stepPolicy;
        // A trailer tool is written, never called (tools/trailer.ts): a step held to it is told to write
        // it after its reply, and offered it alone, rather than forced to a call the provider is not sent.
        const askedActive = asked.activeTools ?? turnTools;
        const forcedTrailer =
          trailerNames.length === 0
            ? null
            : typeof asked.toolChoice === 'object' && trailerNameSet.has(asked.toolChoice.toolName)
              ? asked.toolChoice.toolName
              : asked.toolChoice === 'required' && askedActive.length > 0 && askedActive.every((n) => trailerNameSet.has(n))
                ? askedActive[0]
                : null;
        let policy: Omit<StepPolicy, 'note'> = asked;
        if (forcedTrailer) {
          const { toolChoice: _forced, ...rest } = asked;
          policy = typeof asked.toolChoice === 'object' ? { ...rest, activeTools: [forcedTrailer] } : rest;
        }
        // What it constrained, in the model's terms: an action is run through
        // `ui_act`, which holds the step to the actions the policy allowed.
        const isAction = (name: string) => actionIds.includes(name);
        const forced = typeof policy.toolChoice === 'object' && isAction(policy.toolChoice.toolName) ? policy.toolChoice.toolName : null;
        const allowed = policy.activeTools?.filter(isAction);
        stepActions = {
          forced,
          only: allowed && allowed.length < actionIds.length ? new Set(allowed) : null,
        };
        // The tool the policy forces, as the model knows it: an action is run through `ui_act`.
        const forcedTool = forced ? UI_ACT_TOOL : typeof policy.toolChoice === 'object' ? policy.toolChoice.toolName : null;
        const mustCall = forcedTool !== null || policy.toolChoice === 'required';
        // A model that refuses a forced choice (Claude Sonnet 5.5 answers 400 to `tool` and
        // `required`) is held to the step another way: it is given only the forced tool, and
        // told to call it. It can still answer in words instead, which a forced choice cannot.
        const held = mustCall && config.forcedToolChoice === false;
        const constraints = {
          ...(policy.toolChoice && !held ? { toolChoice: forced ? ({ type: 'tool', toolName: UI_ACT_TOOL } as const) : policy.toolChoice } : {}),
          ...(held && forcedTool
            ? { activeTools: [forcedTool] }
            : policy.activeTools
              ? {
                  activeTools: [
                    ...policy.activeTools.filter((n) => !isAction(n)),
                    ...(allowed && allowed.length > 0 && !policy.activeTools.includes(UI_ACT_TOOL) ? [UI_ACT_TOOL] : []),
                  ],
                }
              : {}),
        };
        // The policy's note, the forced action and the turn's record (once a call
        // has not succeeded) are for this step only. They go at the end of what
        // the model reads, after the moving cache breakpoint, never in the system
        // prompt: a note there changed the prefix of the whole conversation, so
        // the step that carried one, and the step after it, wrote the conversation
        // to the cache again instead of reading it.
        const stepCall = forced
          ? `This step: call ${UI_ACT_TOOL} with action "${forced}".`
          : forcedTrailer
            ? `This step: write your reply, then a ${forcedTrailer} after it, as ${trailerOpener(forcedTrailer)}{…}${trailerCloser(forcedTrailer)}.`
            : held
            ? forcedTool
              ? `This step: call ${forcedTool}. It is the only tool this step has.`
              : 'This step: call a tool.'
            : null;
        const notes = [note, stepCall, ledger.note(), outputLimitNote].filter(
          (n): n is string => !!n,
        );
        // What this step offers the model: everything the SDK tells it about a tool names only these.
        const offered = stepOfferedTools(turnTools, constraints);
        const turnContext = turnContextFor(offered);
        // A call no tool ran reads the SDK's result for it, never `ai`'s error (callNoToolRan).
        const resulted = messages && resultsOfCallsNoToolRan.size > 0 ? withCallResults(messages, resultsOfCallsNoToolRan) : messages;
        // A trailer tool's calls are read again as the trailers they were (tools/trailer.ts), as the next turn's history reads them.
        const answered = resulted && trailerNames.length > 0 ? asTrailers(resulted, trailerNameSet) : resulted;
        // Every answer gives its page state up the same way; the newest of this turn's is read at the end.
        const trimmed = answered ? withStatesAtEnd(answered, turnMessageAt) : null;
        if (trimmed) {
          pageStatesMoved += trimmed.moved;
          if (trimmed.newest !== undefined) newestAnswerState = trimmed.newest;
        }
        // The files this step would carry, within the turn's and the conversation's caps.
        const leftOutNow = fileGuard.beforeStep();
        if (leftOutNow.length > 0) {
          log('info', 'agent:tool', 'Files left out of the next step to keep within the cap', {
            turnId,
            attachments: leftOutNow.map((p) => ({ id: p.attachmentId, kind: p.kind, estimatedTokens: p.tokens })),
          });
        }
        const leftOut = fileGuard.leftOutParts();
        const stepMessages = leftOut.length > 0 && answered ? withoutLeftOut(trimmed?.messages ?? answered, leftOut) : trimmed?.messages ?? answered;
        return {
          ...constraints,
          ...(stepMessages
            ? {
                messages: forStep(
                  stepMessages,
                  { turnContext: turnContextPlacement === 'with-message' ? turnContext : [], tail: stepTail(notes, turnContext, offered) },
                  cachePoint,
                ),
              }
            : {}),
          instructions: instructionsFor(offered),
        };
      },
      onStepEnd: async (ended) => {
        const { text, toolCalls, usage: stepUsage, finishReason, rawFinishReason } = ended;
        stepTextReported += text?.length ?? 0;
        const calledTools = (toolCalls?.length ?? 0) > 0;
        recordedSteps.push({
          text: text ?? '',
          toolCalls: (toolCalls ?? []).map((tc) => ({ toolCallId: tc.toolCallId, toolName: tc.toolName, input: tc.input })),
          inputTokens: stepUsage?.inputTokens ?? 0,
          outputTokens: stepUsage?.outputTokens ?? 0,
          cacheReadTokens: stepUsage?.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheWriteTokens: stepUsage?.inputTokenDetails?.cacheWriteTokens ?? 0,
        });
        // A round that called tools is the last when the turn stops after it (an approval, a choice, the
        // hand-back for time) or it was the last step allowed. A round cut off at the output limit having
        // said and called nothing never is: it runs again, or the person is told (below).
        const cutOff = finishReason === 'length' && !text && !calledTools;
        // A step the model declined is never the last round: the person is told so in one after it (below).
        const declined = finishReason === 'content-filter';
        const final =
          !cutOff &&
          !declined &&
          (!calledTools || recordedSteps.length >= maxRounds || endsAfterRound(text, toolCalls ?? []));
        roundEnds.push({ at: stepTextReported, calledTools, final, paragraph: !!text && calledTools });
        // Under `textOf: 'final-round'`, what a round wrote while the turn worked is not the turn's reply: a
        // policy, and a choice waiting for a reply, read only the final rounds' words. It was streamed all the same.
        if (textOf === 'final-round' && isWorkingRound({ calledTools, final })) replyText = replyText.slice(0, roundReplyStart);
        roundReplyStart = replyText.length;
        // Sent now when the stream has already delivered the round's text; else when it has.
        await endReachedRounds();
        // The turn so far, for the host to keep as it runs: its calls have their results by now. A declined
        // step is never stored; one cut off having said and called nothing adds nothing; and the round that
        // ends the turn is followed at once by `beforeTurnComplete`, with the whole turn.
        if (!declined) endedSteps.push(ended);
        if (!final && !cutOff && !declined) handRoundToHost(recordedSteps.length);
        log('info', 'agent:llm', 'Step completed', {
          turnId,
          turnClass,
          segment: segments,
          textLength: text?.length ?? 0,
          toolCallCount: toolCalls?.length ?? 0,
          totalTextEmitted,
          finishReason,
          // The provider's own word for it (Bedrock's `content_filtered` behind `content-filter`).
          rawFinishReason,
          outputTokens: stepUsage?.outputTokens ?? 0,
          // How this step's input was billed: read from the cache, written to it, or neither.
          inputTokens: stepUsage?.inputTokens ?? 0,
          cacheReadTokens: stepUsage?.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheWriteTokens: stepUsage?.inputTokenDetails?.cacheWriteTokens ?? 0,
          // This step's model call: to its first token, to its end, and since the call before it ended.
          ...stepClockFields(callClocks[callClocks.length - 1]),
        });
      },
    });

    // A stop aborts the stream. However that surfaces, as a throw here or as the
    // stream simply ending, the turn then goes to its stop path, which reads
    // none of the stream's own results: they reject on an abort.
    try {
      for await (const textPart of result.textStream) {
        let rest = textPart;
        while (rest) {
          // The rounds whose text has all been delivered end before any of the next round's.
          await endReachedRounds();
          // Text after a round that ended in tool calls starts a new paragraph.
          if (paragraphPending) {
            paragraphPending = false;
            if (streamedText.length > 0) tokenBuffer += ROUND_BREAK;
          }
          // A piece never runs past the end of its round, should one reach across it.
          const upTo = roundEnds.length > 0 ? roundEnds[0].at - streamedText.length : rest.length;
          const piece = rest.slice(0, upTo);
          rest = rest.slice(piece.length);
          streamedText += piece;
          tokenBuffer += piece;
        }
        await endReachedRounds();
        if (tokenBuffer.length >= COALESCE_CHARS) {
          await flushTokenBuffer();
        } else if (!flushTimer && tokenBuffer.length > 0) {
          flushTimer = setTimeout(() => flushTokenBuffer(), COALESCE_MS);
        }
      }
      await endReachedRounds();
      await flushTokenBuffer();
      if (stopOf(abortController.signal)) break;

      // After the text stream completes, all promised properties resolve.
      const steps = await result.steps;
      const segmentUsage = await result.usage;
      const response = await result.response;

      allSteps.push(...steps);
      usageTotals.inputTokens += segmentUsage?.inputTokens ?? 0;
      usageTotals.outputTokens += segmentUsage?.outputTokens ?? 0;
      usageTotals.cacheReadTokens += segmentUsage?.inputTokenDetails?.cacheReadTokens ?? 0;
      usageTotals.cacheWriteTokens += segmentUsage?.inputTokenDetails?.cacheWriteTokens ?? 0;

      // A step cut off at the output limit before it said or called anything
      // ends the stream as if the turn were done. Its output (thinking, at most)
      // is discarded: each step's messages are its own, so the conversation
      // takes the segment's earlier steps only. It runs again, told to plan
      // less, in a new segment; if that is cut off too, the person is told.
      const last = steps.at(-1);
      const cutOff = last?.finishReason === 'length' && !last.text && (last.toolCalls?.length ?? 0) === 0;
      // A step the model declined ends the stream too. Whatever it produced before the decline is
      // discarded, as the provider asks: kept, it would be read as a finished reply, and given back it
      // can be declined again. It is not run again: the same request is declined the same way. The
      // person is told (below), and the turn ends `refused`.
      const declined = last?.finishReason === 'content-filter';
      const kept = cutOff || declined ? steps.slice(0, -1).flatMap((step) => step.response.messages) : response.messages;
      responseMessageCount += kept.length;
      conversation = [...conversation, ...kept];
      if (declined) {
        declinedStep = last;
        log('warn', 'agent:llm', 'The model declined to continue; its step is discarded and the person is told', {
          turnId,
          segment: segments,
          rawFinishReason: last.rawFinishReason,
          textLength: last.text?.length ?? 0,
          toolCallCount: last.toolCalls?.length ?? 0,
          outputTokens: last.usage?.outputTokens ?? 0,
        });
      }
      if (cutOff) {
        const retry = outputLimitRetries < OUTPUT_LIMIT_RETRIES && allSteps.length < maxRounds;
        log('warn', 'agent:llm', 'Step cut off at the output limit before it said or did anything', {
          turnId,
          segment: segments,
          maxTokens,
          outputTokens: last.usage?.outputTokens ?? 0,
          reasoningTokens: last.usage?.outputTokenDetails?.reasoningTokens ?? 0,
          retry,
        });
        if (retry) {
          outputLimitRetries++;
          outputLimitNote = OUTPUT_LIMIT_NOTE;
          continue;
        }
        outputLimited = true;
      }
    } catch (err) {
      if (!stopOf(abortController.signal)) throw err;
    }

    // The model's tools no longer change with the page: what
    // the page offers reaches it in each answer, so the turn runs as one segment.
    break;
  }

  // Every attempt was cut off: the person hears so, rather than nothing.
  if (outputLimited && !stopOf(abortController.signal)) {
    await sayAsFinalRound(OUTPUT_LIMIT_REPLY);
  }
  // The model declined: the person hears so, rather than nothing.
  if (declinedStep && !stopOf(abortController.signal)) {
    await sayAsFinalRound(REFUSED_REPLY);
  }

  // ─── Stopped, or ending ────────────────────────────────────────────────────
  // Decided here with nothing awaited in between: either the stop was heard
  // before this point and the turn takes its stop path, or the turn has begun
  // its own end and a stop that lands from now on is not one. Its watch is
  // closed, so it cannot abort the store or cause a second announcement.
  const stop = stopOf(abortController.signal);
  if (stop) return await finishStopped(stop, { expired, continued, resumed });
  ending = true;
  stopWatch.close();

  // ─── Finalize ──────────────────────────────────────────────────────────────
  const steps = allSteps;

  // Determine stop reason
  let stopReason: AgentTurnResult['stopReason'] = 'complete';
  if (approvalHold) {
    stopReason = 'awaiting_approval';
  } else if (outputLimited) {
    stopReason = 'output_limit';
  } else if (declinedStep) {
    stopReason = 'refused';
  } else if (handedBackForTime) {
    stopReason = 'time_limit';
  } else if (steps.length >= maxRounds) {
    stopReason = 'step_count';
  } else if (steps.some((s: { toolCalls?: Array<{ toolCallId: string; toolName: string }> }) => askedTheUser(s.toolCalls ?? []))) {
    stopReason = 'present_options';
  }
  // A turn that ended on its reply and answerless calls is complete: what is reported is that
  // the model was not called again to read their answers.
  const lastStep = steps.at(-1) as { text?: string; toolCalls?: ReadonlyArray<{ toolCallId: string; toolName: string }> } | undefined;
  const answerlessEnd: AnswerlessEnd | null =
    stopReason === 'complete' && lastStep && endsOnAnswerless(lastStep.text, lastStep.toolCalls ?? [])
      ? (() => {
          const calls = lastStep.toolCalls ?? [];
          // Which of them arrived as trailers, and how many of those wrote nothing: only when any did.
          const trailered = calls.filter((tc) => trailerCalls.has(tc.toolCallId));
          const failed = trailered.filter((tc) => !answerlessSucceeded.has(tc.toolCallId)).length;
          return {
            tools: calls.map((tc) => tc.toolName),
            ...(trailered.length > 0 ? { trailer: true as const, trailers: trailered.length } : {}),
            ...(failed > 0 ? { failedTrailers: failed } : {}),
          };
        })()
      : null;
  // deadline and token_budget are caught by the try/catch — they produce errors, not normal returns

  // ─── Usage ─────────────────────────────────────────────────────────────────
  // `promptTokens` is the SUM over rounds, and it was the only number reported.
  // Read as a context measurement it is wrong by a factor of the round count: a
  // five-round turn showed 128,808 tokens when no single call exceeded ~26,000,
  // so the context ceiling fired on turns that were nowhere near the window and
  // said nothing about the ones that were.
  //
  // Both numbers matter, and they answer different questions:
  //   peakPromptTokens — the largest single call. What the context window sees,
  //                      and what the ceiling must be compared against.
  //   promptTokens     — the sum. What the turn costs.
  //
  // cacheReadTokens/cacheWriteTokens are the caching gauge: a read of roughly
  // the prefix size on every round after the first means the breakpoints above
  // are holding. Reads at zero across a multi-round turn mean something
  // volatile has moved into the prefix and the cache is being missed silently.
  const stepInputTokens = steps.map((s) => s.usage?.inputTokens ?? 0);
  const usage = {
    promptTokens: usageTotals.inputTokens,
    completionTokens: usageTotals.outputTokens,
    totalTokens: usageTotals.inputTokens + usageTotals.outputTokens,
    peakPromptTokens: stepInputTokens.length > 0 ? Math.max(...stepInputTokens) : 0,
    cacheReadTokens: usageTotals.cacheReadTokens,
    cacheWriteTokens: usageTotals.cacheWriteTokens,
  };

  log('info', 'agent:llm', 'Turn usage', {
    turnId,
    rounds: steps.length,
    segments,
    // The model call the turn did not make: it ended on its reply and answerless calls.
    ...(answerlessEnd ? { answerlessEnd } : {}),
    // The trailers the turn's steps wrote, and how many could not be read.
    ...(trailerNames.length > 0 ? { trailers: { read: trailerCalls.size, unread: unreadTrailers.size } } : {}),
    // Calls whose input arrived as JSON text and ran as what it spells, rather than refused and made again.
    ...(coercedJsonString > 0 ? { coercedJsonString } : {}),
    peakPromptTokens: usage.peakPromptTokens,
    promptTokens: usage.promptTokens,
    cacheReadTokens: usage.cacheReadTokens,
    cacheWriteTokens: usage.cacheWriteTokens,
    // Where the turn's time went: its calls, the time between them, and when the person first saw text.
    timing: { turnMs: Date.now() - turnStartedAt, ...turnTiming(callClocks, turnStartedAt, firstTextMs) },
    // How the page was worked.
    ...(client
      ? {
          ui: {
            ...uiCounts,
            blindRefusals: sight.refusals(),
            definitionsHeld: heldDefinitions.size,
            stopped: sight.stopped(),
            // What bounds the model: the page's index as it reads it, against the most it is given
            // before the furthest surfaces are listed by id only.
            indexChars: indexText(client.page, Infinity).length,
            pageStatesMoved,
            maxIndexChars: config.ui?.maxIndexChars ?? DEFAULT_INDEX_CHARS,
            // How far the index was shortened to fit (`IndexFitStep`): `whole` or `inputs` loses nothing a line says.
            ...(pageIndexFit ? { indexStep: pageIndexFit.step } : {}),
            // What the page sent with the message, and how it fitted: the wire's budget, then the model's.
            snapshotBytes: jsonBytes((input.context ?? {})[CLIENT_SNAPSHOT_KEY]),
            snapshotCuts: client.fit?.observations?.length ?? 0,
            pageState: pageStateFit(client.observations, config.ui?.maxObservationChars ?? DEFAULT_PAGE_STATE_CHARS, {
              schemas: observationSchemas(client.page),
            }),
          },
        }
      : {}),
    ...(fileArea ? { attachments: fileGuard.usage() } : {}),
    ...(resumed ? { resumed: resumed.record } : {}),
  });

  /**
   * The steps as the turn stores them. Under `textOf: 'final-round'`, a step
   * that wrote working text (agent-core's `workingSteps`) keeps its calls and
   * their results, and not its text. `ended`: whether the turn is over, its
   * last step its final round; while it runs, every step so far that called
   * tools was a working one.
   */
  function withoutWorkingText<S extends ConvertableStep>(all: S[], ended: boolean): S[] {
    if (textOf !== 'final-round') return all;
    const working = workingSteps(all, (step) => step.toolCalls.length > 0, ended);
    // A step is the model SDK's object, read through getters: copy what is stored of it, not its own fields.
    return all.map((step, i) => (working[i] && step.text ? ({ text: '', toolCalls: step.toolCalls, content: step.content } as unknown as S) : step));
  }

  /** A step whose choice's card said the reply stores it as the step's text, as the person read it. */
  function withRepliesFromCards<S extends { text?: string; toolCalls?: ReadonlyArray<{ toolCallId: string }> }>(all: S[]): S[] {
    if (repliesFromCards.size === 0) return all;
    return all.map((step) => {
      const said = step.toolCalls?.map((tc) => repliesFromCards.get(tc.toolCallId)).find(Boolean);
      // A step is the model SDK's object, read through getters: copy what is stored of it, not its own fields.
      return said && !step.text?.trim() ? ({ text: said, toolCalls: step.toolCalls } as unknown as S) : step;
    });
  }

  // The turn's messages, in the host's format, for it to store.
  const newMessages = [
    ...expired.persisted,
    ...(continued?.persisted ?? []),
    ...(resumed?.persisted ?? []),
    ...(prefetched?.persisted ?? []),
    ...convertResponseToTurnMessages(
      {
        steps: withRepliesFromCards(
          withoutWorkingText(
            outputLimited
              ? [...steps, { text: OUTPUT_LIMIT_REPLY, toolCalls: [] }]
              : declinedStep
                ? [...steps.filter((step) => step !== declinedStep), { text: REFUSED_REPLY, toolCalls: [] }]
                : steps,
            true,
          ),
        ),
      },
      executedToolResults,
    ),
  ];

  // On a conversation channel there is no card: the readback is what the customer is sent, verbatim, as the turn's
  // last words. Sent and stored like the agent's own text, so every channel's adapter delivers it and the next turn
  // reads it; written by the declaration (or the host's preview), never by the model. Its pieces say they are the
  // readback, so a consumer that delivers it its own way (the live-call relay's `readback` event) does not say it twice.
  const readback = (approvalHold as ApprovalHold | null)?.readback ?? null;
  if (readback) {
    const text = `${streamedText.trim() ? '\n\n' : ''}${readback}`;
    streamedText += text;
    await config.emit.emit(socketRoom, AGENT_SOCKET_EVENTS.TOKEN, { turnId, text, readback: true, timestamp: Date.now() });
    newMessages.push({ role: 'assistant', content: readback });
  }

  // The host stores the turn before the client hears it is complete: a message sent the moment
  // it completes must be answered from a history that holds this turn.
  if (config.beforeTurnComplete) {
    try {
      await config.beforeTurnComplete({ rounds: steps.length, usage, newMessages, ...(pageAtStart ? { pageAtStart } : {}) });
    } catch (err) {
      log('error', 'agent:turn', 'beforeTurnComplete failed; the turn completes without it', {
        turnId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Everything before the turn's end has been sent: its thinking too.
  await reasoningRelay.settle();
  await config.emit.emit(socketRoom, AGENT_SOCKET_EVENTS.TURN_COMPLETE, {
    turnId,
    rounds: steps.length,
    usage,
    // How it ended, so a view can tell an answer from a cut-off or a hand-back.
    ...(isTurnEndReason(stopReason) ? { endReason: stopReason } : {}),
    timestamp: Date.now(),
  });

  log('info', 'agent:turn', 'Turn completed', {
    turnId,
    conversationId: input.conversationId,
    totalRounds: steps.length,
    segments,
    maxRoundsReached: steps.length >= maxRounds,
    usage,
    newMessageCount: responseMessageCount,
  });

  return {
    rounds: steps.length,
    usage,
    newMessages,
    ...(expired.claimed.length > 0 ? { settledApprovals: expired.claimed } : {}),
    maxRoundsReached: steps.length >= maxRounds,
    stopReason,
    ...(answerlessEnd ? { answerlessEnd } : {}),
    ...(coercedJsonString > 0 ? { coercedJsonString } : {}),
    ...(fileArea ? { attachments: fileGuard.usage() } : {}),
    ...(resumed ? { resumed: resumed.record } : {}),
    ...(pageAtStart ? { pageAtStart } : {}),
  };
  } finally {
    clearTimeout(deadlineTimer);
    if (flushTimer) clearTimeout(flushTimer);
    // The turn is over, however it ended: nothing is listening for a stop.
    ending = true;
    stopWatch.close();
  }

  /**
   * The end of a stopped turn: settle what was in flight, store
   * what the turn had produced, then say so. Persist first, announce after, as
   * a turn that ends by itself does.
   *
   * Everything here happens after the turn's signal was aborted, so nothing
   * here is given that signal. The wait for calls in flight is bounded by the
   * grace; the store and the announcement are bounded by what the process has
   * left, when the host says (`remainingMs`). Without that, they take as long
   * as the host's store and the emit adapter's own timeout take.
   */
  async function finishStopped(
    stopped: TurnStopped,
    earlier: {
      expired: { persisted: TurnMessage[]; claimed: string[] } | null;
      continued: { persisted: TurnMessage[] } | null;
      resumed: { persisted: TurnMessage[]; record: ResumedTurn } | null;
    },
  ): Promise<AgentTurnResult> {
    ending = true;
    stopWatch.close();
    // Text the turn produced and had not sent yet is still the person's to see.
    await flushTokenBuffer().catch(() => undefined);

    // A call that was out when the stop came takes one last look for its answer
    // (the UI tools do, on the stop's own signal). They are waited for, a little
    // past that grace, and no longer.
    const pending = [...recordedCalls.values()].filter((call) => call.text === null);
    if (pending.length > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.all(pending.map((call) => call.settled)),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, stopGraceMs + 500);
        }),
      ]);
      if (timer) clearTimeout(timer);
    }

    // A stopped turn leaves no live card: an approval it asked for as the stop came
    // is withdrawn now, and a later turn records it as that.
    const held = approvalHold as ApprovalHold | null;
    if (held && config.approvals?.withdraw) {
      try {
        // Taken over, the person now answering did not ask for it.
        const why = stopped.reason === 'taken_over' ? 'taken_over' : 'stopped';
        await config.approvals.withdraw(held.approvalId, { userId: input.userId, conversationId: input.conversationId }, why);
      } catch (err) {
        log('warn', 'agent:tool', 'Could not withdraw the stopped turn’s approval; it lasts until its time limit', {
          turnId,
          approvalId: held.approvalId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // The mark carries no thinking: a model's thinking given back as text makes it decline the
    // rest of the conversation (`TurnStoppedMarker.findings`). What the turn found is in its calls' results.
    // The calls the host asked for, made before the stop: their calls in flight end within the grace too.
    let prefetchedOnStop: Prefetched | null = null;
    if (prefetching) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      prefetchedOnStop = await Promise.race([
        prefetching,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), stopGraceMs + 500);
        }),
      ]);
      if (timer) clearTimeout(timer);
    }

    const marker: TurnStoppedMarker = { reason: stopped.reason, at: stopped.at };
    const newMessages: TurnMessage[] = [
      ...(earlier.expired?.persisted ?? []),
      ...(earlier.continued?.persisted ?? []),
      ...(earlier.resumed?.persisted ?? []),
      ...(prefetchedOnStop?.persisted ?? []),
      ...stoppedTurnMessages({ steps: recordedSteps, calls: [...recordedCalls.values()], streamedText, marker, textOf }),
    ];
    const unsettled = [...recordedCalls.values()].filter((call) => call.text === null).map((call) => call.toolName);

    // The steps that ended reported their tokens; the step the stop cut short did not.
    const stepInputTokens = recordedSteps.map((step) => step.inputTokens);
    const promptTokens = stepInputTokens.reduce((sum, n) => sum + n, 0);
    const completionTokens = recordedSteps.reduce((sum, step) => sum + step.outputTokens, 0);
    const usage = {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      peakPromptTokens: stepInputTokens.length > 0 ? Math.max(...stepInputTokens) : 0,
      cacheReadTokens: recordedSteps.reduce((sum, step) => sum + step.cacheReadTokens, 0),
      cacheWriteTokens: recordedSteps.reduce((sum, step) => sum + step.cacheWriteTokens, 0),
    };
    const rounds = recordedSteps.length;
    log('info', 'agent:llm', 'Turn usage', {
      turnId,
      rounds,
      stopped: true,
      stopReason: stopped.reason,
      peakPromptTokens: usage.peakPromptTokens,
      promptTokens: usage.promptTokens,
      cacheReadTokens: usage.cacheReadTokens,
      cacheWriteTokens: usage.cacheWriteTokens,
      timing: { turnMs: Date.now() - turnStartedAt, ...turnTiming(callClocks, turnStartedAt, firstTextMs) },
      ...(unsettled.length > 0 ? { unsettledCalls: unsettled } : {}),
      ...(client ? { ui: { ...uiCounts, blindRefusals: sight.refusals(), stopped: sight.stopped() } } : {}),
      ...(fileArea ? { attachments: fileGuard.usage() } : {}),
      ...(earlier.resumed ? { resumed: earlier.resumed.record } : {}),
    });

    // The store and the announcement each get a limit of their own when the host says how long
    // the process has left: a slow store must not run it to its hard end with nothing announced.
    /** Whether the work finished within its limit. */
    const within = async (what: string, keepBackMs: number, work: () => Promise<unknown>): Promise<boolean> => {
      const remaining = input.remainingMs?.();
      if (remaining === undefined) {
        await work();
        return true;
      }
      const limitMs = Math.max(STOP_STEP_FLOOR_MS, remaining - keepBackMs);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = Symbol('timed out');
      const outcome = await Promise.race([
        work(),
        new Promise<typeof timedOut>((resolve) => {
          timer = setTimeout(() => resolve(timedOut), limitMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
      if (outcome === timedOut) {
        log('error', 'agent:turn', `The stopped turn's ${what} did not finish within its limit; the turn goes on without waiting for it`, {
          turnId,
          limitMs,
          remainingMs: remaining,
        });
        return false;
      }
      return true;
    };

    // Whether what the turn had produced was stored: a deadline stop that could not store it is
    // not a stopped turn but one that ran out of time with nothing kept.
    let stored = true;
    if (config.beforeTurnComplete) {
      try {
        // Kept back: time to announce after it.
        stored = await within('store', STOP_ANNOUNCE_MARGIN_MS, () =>
          config.beforeTurnComplete!({ rounds, usage, newMessages, stopped: marker, ...(pageAtStart ? { pageAtStart } : {}) }),
        );
      } catch (err) {
        stored = false;
        log('error', 'agent:turn', 'beforeTurnComplete failed; the stopped turn is announced without it', {
          turnId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // A block the stop cut off is ended; its emits are not waited for, as the announcement is time-boxed.
    void reasoningRelay.settle();
    try {
      await within('announcement', STOP_STEP_FLOOR_MS, () =>
        config.emit.emit(socketRoom, AGENT_SOCKET_EVENTS.TURN_COMPLETE, {
          turnId,
          rounds,
          usage,
          stopReason: stopped.reason,
          timestamp: Date.now(),
        }),
      );
    } catch (err) {
      log('error', 'agent:turn', 'The stopped turn could not be announced', { turnId, error: err instanceof Error ? err.message : String(err) });
    }

    log('info', 'agent:turn', 'Turn stopped', {
      turnId,
      conversationId: input.conversationId,
      stopReason: stopped.reason,
      totalRounds: rounds,
      newMessageCount: newMessages.length,
    });

    return {
      rounds,
      usage,
      newMessages,
      ...(earlier.expired && earlier.expired.claimed.length > 0 ? { settledApprovals: earlier.expired.claimed } : {}),
      maxRoundsReached: false,
      stopReason: stopped.reason,
      stopped: marker,
      ...(stored ? {} : { stored: false as const }),
      ...(fileArea ? { attachments: fileGuard.usage() } : {}),
      ...(earlier.resumed ? { resumed: earlier.resumed.record } : {}),
      ...(pageAtStart ? { pageAtStart } : {}),
    };
  }
}

/** The result a call is given when the store holds none for it: it is not known to have run. */
export const MISSING_RESULT = JSON.stringify({
  success: false,
  outcome: 'unknown',
  error: 'No result of this call was stored, so whether it ran is not known.',
});

/**
 * Convert our TurnHistoryMessage[] to AI SDK CoreMessage[].
 * The AI SDK handles each provider's message format internally.
 *
 * DEFENSIVE: every call is followed by its result, wherever the store put it,
 * and a call with no result stored is given `MISSING_RESULT`. This prevents
 * AI_MissingToolResultsError crashes when persistence has gaps (stopWhen
 * triggered before a tool result was persisted) or put a result out of place.
 */
export function convertHistoryToCoreMessages(
  history: TurnHistoryMessage[],
  currentContent: string,
  /** The history's copy of the turn's own message, whose files the turn gives with their lines. */
  turnMessageAt: number | null = null,
  /** The digest of the page the turn's own message was sent from, which it is sent with (page-at-start.ts). */
  turnPageAtStart: string | null = null,
  /** The tools written as trailers (tools/trailer.ts): their calls are given back as the trailers they were. */
  trailerTools: readonly string[] = [],
): ModelMessage[] {
  const messages: ModelMessage[] = [];
  /** The messages made from a person's entries, which a following entry joins. */
  const staffMessages = new Set<ModelMessage>();
  /** The person's messages, by what they said without the note on their page. */
  const ownMessages = new Map<ModelMessage, string>();

  // First pass: collect all tool_call_ids that have results in history
  // AND all tool call IDs from assistant messages (to validate results)
  const answeredToolCallIds = new Set<string>();
  const knownToolCallIds = new Set<string>();
  // A call has one result. A call that waited for the user's approval has two
  // rows in the store — "waiting for approval", then what the approved run
  // returned (continueApproval) — and the model is given the later one, where
  // the first stands: straight after the call.
  const firstResultAt = new Map<string, number>();
  const lastResult = new Map<string, string>();
  /** The calls whose result has been put after them. */
  const resultsGiven = new Set<string>();
  history.forEach((msg, idx) => {
    if (msg.role !== 'tool' || !msg.tool_call_id) return;
    if (!firstResultAt.has(msg.tool_call_id)) firstResultAt.set(msg.tool_call_id, idx);
    lastResult.set(msg.tool_call_id, msg.content);
  });
  for (const msg of history) {
    if (msg.role === 'tool' && msg.tool_call_id) {
      answeredToolCallIds.add(msg.tool_call_id);
    }
    if (msg.role === 'assistant' && msg.tool_calls?.length) {
      for (const tc of msg.tool_calls) {
        knownToolCallIds.add(tc.id);
      }
    }
  }

  log('info', 'agent:llm', 'History conversion diagnostics', {
    sdkVersion: '2.4.5-diag',
    historyLength: history.length,
    answeredToolCallIds: Array.from(answeredToolCallIds),
    knownToolCallIds: Array.from(knownToolCallIds),
    toolMessages: history.filter(m => m.role === 'tool').map(m => ({
      tool_call_id: m.tool_call_id,
      name: m.name,
      inKnown: knownToolCallIds.has(m.tool_call_id ?? ''),
    })),
  });

  /** Whether the assistant has made a call since the person's last message: a stopped turn's results note needs one. */
  let calledSinceUser = false;
  for (let idx = 0; idx < history.length; idx++) {
    const msg = history[idx];
    if (msg.role === 'staff') {
      // A person on the staff: the business's side of the conversation, under their name, in the
      // assistant's role, where no customer's text ever reaches. A run of entries is one message.
      const text = staffEntryText(msg);
      if (!text) continue;
      const previous = messages[messages.length - 1];
      if (previous && staffMessages.has(previous) && typeof previous.content === 'string') {
        previous.content = `${previous.content}\n\n${text}`;
      } else {
        const entry: AssistantModelMessage = { role: 'assistant', content: text };
        staffMessages.add(entry);
        messages.push(entry);
      }
      continue;
    }
    if (msg.role === 'user') {
      // A blank message with no files says nothing, and a model provider refuses an empty text block: a host
      // that stored a live call's glance as the empty words it carried (`request.text`) is read past, and
      // the turn's own message is then the one it was given (`currentContent`, below).
      if (!(typeof msg.content === 'string' && msg.content.trim()) && !msg.attachments?.length) continue;
      // A message's files are in history as their reference lines, never their content.
      const said = idx === turnMessageAt ? msg.content : withReferenceLines(msg.content, msg.attachments ?? undefined);
      // The page it was sent from, as its turn sent it (page-at-start.ts). The turn's own message, the
      // history's last, is given its turn's below.
      const entry: ModelMessage = { role: 'user', content: withPageAtStart(said, msg.pageAtStart) };
      ownMessages.set(entry, said);
      messages.push(entry);
      calledSinceUser = false;
    } else if (msg.role === 'assistant') {
      if (msg.tool_calls?.length) calledSinceUser = true;
      // A stopped turn's last message says so after its text.
      // A message that has only that carries the line as its whole text: an
      // empty text block is refused by a model provider.
      // When the turn made calls, a line after it says their results are what it had found, so the turn
      // after it starts from what it knew. Its thinking is never given back, whatever the marker holds
      // (`TurnStoppedMarker.findings`): replayed as text, it makes the model decline the conversation.
      const stoppedLine = msg.stopped ? turnStoppedNote(msg.stopped) : null;
      const resultsLine = msg.stopped && msg.stopped.reason !== 'taken_over' && calledSinceUser ? turnStoppedResultsNote() : null;
      const said = msg.content && msg.content.trim() ? msg.content : null;
      const text = [said, stoppedLine && !said?.includes(stoppedLine) ? stoppedLine : null, resultsLine && !said?.includes(resultsLine) ? resultsLine : null]
        .filter(Boolean)
        .join('\n\n');
      if (text || msg.tool_calls?.length) {
        const parts: Array<TextPart | ToolCallPart> = [];

        if (text) {
          parts.push({ type: 'text', text });
        }
        if (msg.tool_calls?.length) {
          for (const tc of msg.tool_calls) {
            const { name: toolName, args } = storedToolCall(tc);
            parts.push({ type: 'tool-call' as const, toolCallId: tc.id, toolName, input: args });
          }
        }
        messages.push({ role: 'assistant' as const, content: parts });

        // Each call's result follows its call, wherever the store has it: a
        // result stored before its call (a history written by an older worker
        // that paired results by position) is sent where the model's SDK
        // looks for it, and a call with no result stored is given one that
        // says so, never left open (`MissingToolResultsError`).
        if (msg.tool_calls?.length) {
          for (const tc of msg.tool_calls) {
            if (resultsGiven.has(tc.id)) continue;
            resultsGiven.add(tc.id);
            const stored = firstResultAt.get(tc.id);
            if (stored !== undefined) {
              // Tool result output must use discriminated format: { type: 'text', value: string }
              messages.push({
                role: 'tool' as const,
                content: [{
                  type: 'tool-result' as const,
                  toolCallId: tc.id,
                  toolName: (history[stored] as { name?: string }).name ?? 'unknown',
                  output: { type: 'text' as const, value: lastResult.get(tc.id) || 'acknowledged' },
                }],
              });
              continue;
            }
            const toolName = tc.function?.name ?? (tc as unknown as { name?: string }).name ?? 'unknown';
            log('info', 'agent:llm', 'SYNTHESIZING tool result (missing from history)', {
              toolCallId: tc.id,
              toolName,
              answeredIds: Array.from(answeredToolCallIds),
            });
            messages.push({
              role: 'tool' as const,
              content: [{
                type: 'tool-result' as const,
                toolCallId: tc.id,
                toolName,
                output: { type: 'text' as const, value: MISSING_RESULT },
              }],
            });
          }
        }
      }
    } else if (msg.role === 'tool') {
      // A result is sent with its call (above). One whose call is not in the
      // conversation is skipped: an empty tool_call_id, or one no call has
      // (persistence bugs: an undefined id, a fallback 'tool_${timestamp}').
      if (!msg.tool_call_id || !knownToolCallIds.has(msg.tool_call_id)) {
        log('info', 'agent:llm', 'SKIPPING orphaned tool result', {
          tool_call_id: msg.tool_call_id,
          name: msg.name,
          inKnown: msg.tool_call_id ? knownToolCallIds.has(msg.tool_call_id) : false,
        });
      }
    }
  }

  // Add current user message if not already at the end
  const lastMsg = messages[messages.length - 1];
  if (!lastMsg || lastMsg.role !== 'user') {
    messages.push({ role: 'user', content: withPageAtStart(currentContent, turnPageAtStart) });
  } else if (ownMessages.has(lastMsg)) {
    // The history's copy of the turn's own message: sent with the page this turn began on, which is
    // what this turn stores with it, so every later turn reads the message the same way.
    messages[messages.length - 1] = { role: 'user', content: withPageAtStart(ownMessages.get(lastMsg)!, turnPageAtStart) };
  }

  // A trailer tool's calls, as the trailers the model was taught to write: the same bytes its turn sent.
  if (trailerTools.length > 0) messages.splice(0, messages.length, ...asTrailers(messages, trailerTools));

  // Final diagnostics: summary of converted messages
  log('info', 'agent:llm', 'Converted messages summary', {
    totalMessages: messages.length,
    byRole: messages.reduce((acc: Record<string, number>, m) => {
      acc[m.role] = (acc[m.role] || 0) + 1;
      return acc;
    }, {} as Record<string, number>),
    toolResults: messages
      .filter((m): m is ToolModelMessage => m.role === 'tool')
      .map((m) => {
        const first = m.content[0];
        return {
          toolCallId: first && 'toolCallId' in first ? first.toolCallId : undefined,
          toolName: first && 'toolName' in first ? first.toolName : undefined,
        };
      }),
    assistantToolCalls: messages
      .filter((m): m is AssistantModelMessage => m.role === 'assistant')
      .map((m) => ({
        hasToolCalls: Array.isArray(m.content) && m.content.some((p) => p.type === 'tool-call'),
        toolCallIds: Array.isArray(m.content)
          ? m.content.filter((p): p is ToolCallPart => p.type === 'tool-call').map((p) => p.toolCallId)
          : [],
      })),
  });

  return messages;
}

/**
 * Convert AI SDK response to our TurnMessage[] format for persistence.
 * Uses manually tracked executedToolResults since step.toolResults may be empty
 * for dynamicTool definitions.
 */
interface ConvertableStep {
  text: string;
  toolCalls: ReadonlyArray<{ toolCallId: string; toolName: string; args?: Record<string, unknown>; input?: unknown }>;
  /** The step's parts, where a call that never ran has its `tool-error` (a tool the model invented, input that would not parse). */
  content?: ReadonlyArray<{ type: string; toolCallId?: string; error?: unknown }>;
}

/** What is stored for a call no tool ran: the error the model was given in the turn, or that nothing ran. */
function noResultOf(step: ConvertableStep, toolCallId: string): string {
  const failed = step.content?.find((part) => part.type === 'tool-error' && part.toolCallId === toolCallId);
  const error = failed?.error instanceof Error ? failed.error.message : failed?.error !== undefined ? String(failed.error) : null;
  return JSON.stringify({ success: false, notRun: true, error: error ?? 'Nothing ran for this call, and it has no result.' });
}

/**
 * Every call of a step is stored with its own result, found by its id, right
 * after the step's message: a call no tool ran (the model named a tool it was
 * not given, or one of the page's actions as if it were a tool) has none of
 * the worker's, and is stored with the error the model was given for it.
 * Paired by position, as they were, one call without a result moved every
 * later result a call early, and the next turn's history put a result before
 * its call, which the model's SDK refuses (`MissingToolResultsError`).
 */
export function convertResponseToTurnMessages(
  result: { steps: ReadonlyArray<ConvertableStep> },
  executedToolResults: Array<{ toolCallId: string; toolName: string; result: string }>,
): TurnMessage[] {
  const turnMessages: TurnMessage[] = [];
  const resultOf = new Map<string, { toolName: string; result: string }>();
  for (const tracked of executedToolResults) if (!resultOf.has(tracked.toolCallId)) resultOf.set(tracked.toolCallId, tracked);

  for (const step of result.steps) {
    // Assistant message with text and/or tool calls
    if (step.text || step.toolCalls.length > 0) {
      const msg: TurnMessage = {
        role: 'assistant',
        content: step.text || null,
      };
      if (step.toolCalls.length > 0) {
        msg.toolCalls = step.toolCalls.map((tc) => ({
          id: tc.toolCallId,
          name: tc.toolName,
          arguments: (tc.args ?? tc.input ?? {}) as Record<string, unknown>,
        }));
      }
      turnMessages.push(msg);

      // Each call's result, in the order of the calls.
      for (const call of step.toolCalls) {
        const tracked = resultOf.get(call.toolCallId);
        turnMessages.push({
          role: 'tool',
          // Stored as the model is sent it, so the history sends it the same way every turn.
          content: tracked ? answerWithoutState(tracked.result) : noResultOf(step, call.toolCallId),
          toolCallId: call.toolCallId,
          name: tracked?.toolName ?? call.toolName,
        });
      }
    }
  }

  return turnMessages;
}


/**
 * What the model reads for one of a person's entries: their
 * message under the line that says whose it is, or the line that says they
 * took the conversation over or handed it back. Empty for an entry with
 * neither, which says nothing.
 */
function staffEntryText(entry: Extract<TurnHistoryMessage, { role: 'staff' }>): string {
  if (entry.takeover) return takeoverNote(entry.takeover, entry.speaker);
  const said = entry.content?.trim() ? entry.content : null;
  return said ? `${staffMessageNote(entry.speaker)}\n${said}` : '';
}

/** What the model is told of input that arrived as JSON text and was read as what it spells. */
export function inputAsTextNote(readFromText: readonly string[], scalars: readonly string[] = []): string {
  const whole = readFromText.includes(INPUT_AS_TEXT);
  const asScalar = new Set(scalars);
  const properties = readFromText.filter((k) => k !== INPUT_AS_TEXT && !asScalar.has(k));
  const named = (keys: readonly string[]) => keys.map((k) => `"${k}"`).join(', ');
  const parts = [
    ...(whole ? ['The input arrived as JSON text and was read as the object it spells.'] : []),
    ...(properties.length > 0
      ? [
          `${named(properties)} arrived as JSON text and ${properties.length === 1 ? 'was' : 'were'} read as the ` +
            'list or object it spells.',
        ]
      : []),
    ...(scalars.length > 0
      ? [`${named(scalars)} arrived as text and ${scalars.length === 1 ? 'was' : 'were'} read as the number or true/false it spells.`]
      : []),
  ];
  const send = [
    ...(whole || properties.length > 0 ? ['a list or an object'] : []),
    ...(scalars.length > 0 ? ['a number or a true/false'] : []),
  ];
  return `${parts.join(' ')} Send ${send.join(' and ')} as itself, not inside a string.`;
}
