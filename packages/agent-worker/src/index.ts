/**
 * @ouispec/agent-worker — the agent runtime.
 *
 * Hosts provide: the model (any `ai` provider), the realtime server, the
 * persona, tools and persistence callbacks.
 * The worker handles: the multi-round tool loop, UI actions, streaming,
 * retries and timeouts, on Lambda + SQS or in a container.
 */

export type { AgentWorkerConfig, AgentTurnInput, AgentTurnResult, AnswerlessEnd, TurnMessage, TurnHistoryMessage, ToolCallRef, SystemPromptContext } from './types.js';
export { historyOf } from './history.js';
export { TURN_CONTEXT_PLACEMENTS } from './step-messages.js';
export type { TurnContextPlacement } from './step-messages.js';
export type { RealtimeEmitAdapter } from './emit/types.js';
export { filterEmitAdapter } from './emit/filter.js';
export type { TurnEventFilter } from './emit/filter.js';
export type { ToolRegistry, RegisteredTool, ToolExecutionResult, ToolExecutionContext, ToolCallApproval } from './tools/types.js';
// Tools free of side effects: what a speculative turn runs before it is taken, and prefetches (`RegisteredTool.readOnly`).
export { isReadOnlyTool } from './tools/read-only.js';
// Tool calls the host makes at a turn's start, so the model answers in one round (`prefetchToolCalls`).
export { readPrefetchCalls, MAX_PREFETCH_CALLS } from './tools/prefetch.js';
export type { PrefetchToolCall, PrefetchToolCalls, PrefetchTurn } from './tools/prefetch.js';
// A turn started before it was taken (a live call's speculative turn): its gate.
export { createSpeculativeTurn } from './runtime/speculative.js';
export type { SpeculativeTurn, SpeculativeTurnState } from './runtime/speculative.js';
export { createToolRegistry } from './tools/types.js';
// Answerless tools the model writes after its reply instead of calling (`RegisteredTool.trailer`).
export {
  asTrailers,
  isTrailerCallId,
  MAX_TRAILER_CHARS,
  MAX_TRAILERS_PER_STEP,
  TRAILER_CALL_ID_PREFIX,
  TRAILER_TOOL_NAME,
  trailerToolProblem,
} from './tools/trailer.js';
export { loadToolsFromSchema } from './tools/schema-loader.js';
export type { LoadToolsOptions } from './tools/schema-loader.js';
// Async tools wait on the product's declared events
export { bindAsyncTool, awaitAsyncTool } from './tools/async-binding.js';
export type { AsyncToolSpec, BoundAsyncTool, AsyncToolSettlement } from './tools/async-binding.js';
export { createHttpEventWaiter } from './events/http-waiter.js';
export type { HttpEventWaiterConfig } from './events/http-waiter.js';
export { loadEntityToolsFromSchema } from './tools/entity-tools.js';
export { loadBuiltinTools } from './tools/builtin-tools.js';
export { loadAllTools } from './tools/load-all-tools.js';
export type { LoadAllToolsOptions } from './tools/load-all-tools.js';
export { createToolInputValidator } from './tools/input-validation.js';
export type { ToolInputValidation, ToolInputValidator } from './tools/input-validation.js';

// API tools generated from any OpenAPI 3 document, each call acting
// as the caller the host's actAs seam names. Also at `/openapi`.
export { loadOpenApiTools, OpenApiToolError, API_OPERATION_EFFECTS } from './openapi/index.js';
export type {
  OpenApiTool,
  OpenApiToolsOptions,
  OpenApiToolAudience,
  ActAs,
  OperationRef,
  OpenApiDocument,
  OpenApiOperation,
  OpenApiParameter,
  OpenApiPathItem,
  OpenApiRequestBody,
  SecurityRequirement,
  HttpMethod,
} from './openapi/index.js';

// Tool Authorization
export type { ToolPolicy, ToolPolicyContext, ToolPolicyDecision } from './authz/tool-policy.js';
export { defaultToolPolicy, evaluateToolPolicySafe } from './authz/tool-policy.js';

// Approvals: an irreversible action runs only on an approval the
// user gave, bound to the call, kept by the realtime server's approval store.
export { createHttpApprovalStoreClient } from './approvals/client.js';
export type { ApprovalStoreClient, HttpApprovalStoreClientConfig } from './approvals/client.js';
export {
  approvalConfirmedBy,
  approvalRequirement,
  approvalToolNote,
  APPROVAL_TOOL_NOTE,
  READBACK_APPROVAL_TOOL_NOTE,
  READBACK_UI_APPROVAL_TOOL_NOTE,
  SCREEN_APPROVAL_TOOL_NOTE,
  VOICE_APPROVAL_CHANNELS,
} from './approvals/requirement.js';
export type { ApprovalRequirement } from './approvals/requirement.js';
export { buildApprovalPreview } from './approvals/preview.js';
// The host's say before an approval is asked for: a check, and the display copy.
export { readHostPreview, readValidation, MAX_VALIDATION_ERROR_CHARS } from './approvals/hooks.js';
export type {
  ApprovalHookContext,
  ApprovalPreviewContext,
  ApprovalPreviewHook,
  ApprovalValidation,
  ValidateBeforeApproval,
  ApprovalHooks,
} from './approvals/hooks.js';

// Stopping a turn: the person's Stop, or a newer message that
// supersedes the turn, is kept by the realtime server and asked for by the
// turn. What the turn had produced is stored, then announced.
export { createHttpTurnStopClient, watchTurnStop, withLocalStop, stopOf, TurnStopped, DEFAULT_STOP_GRACE_MS } from './stop/turn-stop.js';
export type { TurnStopClient, HttpTurnStopClientConfig, TurnStopWatch, TurnStopState } from './stop/turn-stop.js';
export { stoppedTurnMessages } from './stop/partial.js';
// A person takes a conversation over and hands it back: the product API's client for the
// realtime server's conversation routes.
export { createHttpConversationClient } from './conversations/client.js';
export type { ConversationClient, HttpConversationClientConfig } from './conversations/client.js';
// Files the person attaches: the host's file area, the cost guard, the attachment tools.
export type { AttachmentStore, AttachmentStoreCallOptions, AttachmentOwner, AttachmentLoadAs, AttachmentContent, AttachmentWorkerConfig } from './attachments/store.js';
export { AttachmentGuard, type AttachmentUsage, type GuardedPart, type AttachmentCap } from './attachments/guard.js';
export { attachmentTools, ATTACHMENT_TOOLS, ATTACHMENT_TOOL_CLASS } from './attachments/tools.js';
export {
  VIEW_TOOL as ATTACHMENT_VIEW_TOOL,
  READ_TOOL as ATTACHMENT_READ_TOOL,
  LIST_TOOL as ATTACHMENT_LIST_TOOL,
  ATTACHMENT_DATA_NOTE,
  attachmentDataNote,
  escapeAttachmentText,
} from './attachments/content.js';
export * as attachmentLimits from './attachments/limits.js';
export type { RecordedStep, RecordedCall } from './stop/partial.js';

// UI actions: the client's surfaces become the turn's UI tools,
// and every UI action is answered by the client.
export type { UIActionChannel, HttpUIActionChannelConfig } from './ui/channel.js';
// The realtime server's internal key: fixed, or read by the host's getter, cached and refreshed.
export { createRealtimeKeySource, isRealtimeKeySource, DEFAULT_REALTIME_KEY_MAX_AGE_MS } from './realtime/api-key.js';
export type { RealtimeApiKey, RealtimeApiKeyGetter, RealtimeKeySource, RealtimeKeySourceOptions } from './realtime/api-key.js';
export { createHttpUIActionChannel } from './ui/channel.js';
export { readClientPage, withoutClientSnapshot, withoutClientUI, capabilityFingerprint, CLIENT_SNAPSHOT_KEY, type ClientPage } from './ui/snapshot.js';
// What stored history keeps of each page: a digest, made once (state-digest.ts, page-at-start.ts).
export {
  DEFAULT_STATE_DIGEST_CHARS,
  DIGEST_FIRST_ROWS,
  pageDigest,
  stateDigestOf,
  type StateDigest,
  type StateDigestContext,
  type StateDigestSetting,
} from './ui/state-digest.js';
export { PAGE_AT_START_OPEN, PAGE_AT_START_CLOSE, pageAtStartNote, withPageAtStart } from './ui/page-at-start.js';
export {
  DEFAULT_PAGE_STATE_CHARS,
  observationSchemas,
  observationsText,
  pageStateFit,
  type PageStateFit,
} from './ui/observations.js';
export {
  COMPACT_LINES_NOTE,
  DEFAULT_INDEX_CHARS,
  indexDiff,
  indexLine,
  indexText,
  indexFit,
  type IndexFitStep,
  LINE_SAYS_ALL,
  pageActions,
  pageFingerprint,
  pageFromIndex,
  pageFromSurfaces,
  foldedPrefixes,
  resolvablePrefixes,
  resolveActionName,
  sharedIdPrefix,
  sharedPrefixNote,
  foldedListStart,
  ownListStart,
  ownRowNote,
  OWN_ROW,
  rowListsOf,
  sharedListNote,
  sharedListStart,
  type ActionNameResolution,
  type HeldDefinitions,
  type IndexTextOptions,
  type PageAction,
  type PageSurface,
} from './ui/page-index.js';
export { liftAnswerImage, ANSWER_IMAGE_MEDIA_TYPES, MAX_ANSWER_IMAGE_BASE64_CHARS, type AnswerImage } from './ui/answer-image.js';
export { describeSchema, schemaAt, WHOLE_SCHEMA_CHARS, type SchemaView } from './ui/outline.js';
export {
  readClientKnowledge,
  renderClientKnowledge,
  withClientKnowledge,
  knowledgeIndexText,
  readKnowledgePlacement,
  CLIENT_KNOWLEDGE_KEY,
  KNOWLEDGE_PLACEMENTS,
  DIRECTING_PROMPT_CHARS,
  KNOWLEDGE_INDEX_OPEN,
  KNOWLEDGE_INDEX_CLOSE,
  type ClientKnowledge,
  type KnowledgePlacement,
} from './ui/knowledge.js';
export { BLIND_REFUSALS_BEFORE_STOP, buildUITools, createPageSight, fitNotes, UI_ACT_TOOL, UI_DESCRIBE_TOOL, UI_READ_TOOL, UI_WAIT_TOOL } from './ui/ui-tools.js';
export type { RunningWork, RunningWorkLog } from './ui/ui-tools.js';
export type { ResumedTurn, ResumeIgnoredReason } from './resume/resumed-calls.js';
export type { PageSight, UIToolDependencies, UIToolCollision } from './ui/ui-tools.js';
export { createUISequence } from './ui/ui-sequence.js';
export type { UISequence } from './ui/ui-sequence.js';

// Re-export AgentApiSurface types from core so hosts only need to depend on the worker
export type {
  AgentApiSurface,
  EntityInstance,
  EntityFilter,
  EntityMutation,
  IntentResult,
  ViewAnnotationState,
  NavigationState,
  SessionApiSurface,
  LearningApiSurface,
} from '@ouispec/agent-core';
export { runAgentTurn, unavailableToolError } from './orchestrator.js';

// The model seam: any `ai` library model; the worker imports no provider.
export { PROMPT_CACHE_BREAKPOINTS, describeModel } from './model.js';
// An answer as the model is sent it and as it is stored, for a host that fits answers stored before 0.11.
export { answerWithoutState } from './ui/page-state-at-end.js';
export type { LanguageModel, ProviderOptions } from './model.js';
export type { TurnPolicy, StepTool, TimeHandBackContext, TimeHandBackStep } from './turn-policy.js';
export { defaultTurnPolicy } from './turn-policy.js';
export { createHttpEmitAdapter } from './emit/http-adapter.js';
export type { HttpEmitAdapterConfig } from './emit/http-adapter.js';
export { teeEmitAdapter } from './emit/tee.js';
export type { TurnEventObserver } from './emit/tee.js';

// The runtime: one core, two host adapters (Lambda + SQS, container)
export { createAgentTurnRunner, categorizeError, hostSystemPrompt, payloadRefusal, TURN_DEADLINE_EXCEEDED } from './runtime/turn-runner.js';
export type { AgentTurnRunner, TurnHost, TurnOutcome, CategorizedError } from './runtime/turn-runner.js';
export { assertAgentRuntimeConfig } from './runtime/config.js';
export { turnInfoOf, autoContinueOf, DEFAULT_TURN_CHANNEL } from './runtime/turn-info.js';
export type { AgentTurnInfo, AgentTurnChannel, AgentTurnInputMode } from './runtime/turn-info.js';
export type { AgentRuntimeConfig, LambdaAgentConfig, AgentTurnPayload, HistoryRequest, TurnHistory } from './runtime/types.js';
export { createLambdaAgentHandler } from './lambda/handler.js';
export { startContainerAgentWorker, DEFAULT_LIVE_CALL_PATH } from './container/server.js';
export type { ContainerAgentConfig, ContainerAgentWorker, ContainerLiveCallRoute } from './container/server.js';

// Live calls: the call service's turns, answered by the product's own agent as
// a server-sent event stream, while the turn streams to its room as any turn does.
export {
  createLiveCallTurnHandler,
  liveCallTurnMessage,
  LIVE_CALL_SPEECH,
  LIVE_CALL_CHANNEL,
  LIVE_CALL_APPROVAL_CHANNELS,
  LIVE_CALL_MAX_BODY_BYTES,
  DEFAULT_SPECULATIVE_HOLD_MS,
} from './live-call/handler.js';
export type {
  LiveCallSpeech,
  LiveCallSpeculativeTurns,
  LiveCallDiscardedTurn,
  LiveCallDiscardReason,
  LiveCallPrefetchTurn,
  LiveCallApprovalChannel,
  LiveCallTurnHandler,
  LiveCallTurnHandlerConfig,
  LiveCallTurnOptions,
  LiveCallTurnTarget,
  LiveCallTurnCallContext,
  LiveCallTurnMessageSource,
} from './live-call/handler.js';
export {
  readLiveCallTurnRequest,
  liveCallError,
  LIVE_CALL_TURN_KINDS,
  LIVE_CALL_OPENING_MESSAGE,
  LIVE_CALL_GLANCE_MESSAGE,
  liveCallCaptureMessage,
  liveCallDeviceMessage,
  liveCallOpeningMessage,
  LIVE_CALL_TYPED_INPUT_MODE,
  LIVE_CALL_LIMITS,
  LIVE_CALL_ERROR_MESSAGES,
  LIVE_CALL_SPEAK_KEY,
  LIVE_CALL_SPEAK_NOW_KEY,
  readLiveCallLine,
  readLiveCallTurnTaken,
  isLiveCallTurnTaken,
  LIVE_CALL_TURN_TAKEN_KIND,
} from './live-call/protocol.js';
export type {
  LiveCallTurnTakenNotice,
  LiveCallTurnKind,
  LiveCallTurnRequest,
  LiveCallPreviousReply,
  LiveCallStreamEvents,
  LiveCallStreamEventName,
  LiveCallRequestReading,
  LiveCallClient,
  LiveCallClientUi,
  LiveCallSpokenText,
  LiveCallLine,
} from './live-call/protocol.js';
export { DEFAULT_KEEP_ALIVE_MS as LIVE_CALL_KEEP_ALIVE_MS } from './live-call/event-stream.js';
// Whether the model may look at the person's camera on a turn: read, and told to the model; and the look itself.
export { readTurnVision, visionText, visionFacts, VISION_ABSENCES, VISION_LIMITS, LOOK_WHEN, CAMERA_FACINGS, FACING_AWAY } from './prompt/vision.js';
export type { TurnVision, VisionLook, VisionAbsence, CameraFacing } from './prompt/vision.js';
export { lookTool, LOOK_TOOL, LOOK_LIMITS, LOOK_ABSENCES, VISION_TOOL_CLASS } from './vision/look-tool.js';
export type { LookAbsence } from './vision/look-tool.js';
// A client's photo captures on a call: read, told to the model, and the tools that start, read and stop them.
export {
  readTurnCapture,
  captureText,
  captureFacts,
  canCapture,
  CAPTURE_LIMITS,
  CAPTURE_WHEN,
  captureWhen,
  CAPTURE_NEVER,
  CAPTURE_STATUSES,
  CAPTURE_OUTCOMES,
  CAPTURE_END_REASONS,
  CAPTURE_BRAIN_UPDATE_KINDS,
  CAPTURE_UPDATE_TEXT_MAX,
  CAPTURE_BLOCKED_REASONS,
  CAPTURE_RESUMABLE_OUTCOMES,
  CAPTURE_RESUMABLE_MAX,
  CAPTURE_RESUME_WHEN,
  resumableLines,
} from './prompt/capture.js';
export type {
  TurnCapture,
  CapturePlanOffer,
  CaptureControl,
  CaptureActive,
  CaptureActiveStep,
  CaptureStatus,
  CaptureOutcome,
  CaptureEndReason,
  CaptureBrainUpdateKind,
  CaptureBlockedReason,
  CaptureResumable,
  CaptureResumableOutcome,
} from './prompt/capture.js';
export {
  captureTools,
  CAPTURE_START_TOOL,
  CAPTURE_STATUS_TOOL,
  CAPTURE_STOP_TOOL,
  CAPTURE_TOOLS,
  CAPTURE_TOOL_CLASS,
  CAPTURE_TOOL_LIMITS,
} from './capture/capture-tools.js';
// The call moving between the caller's devices: read, told to the model, and the tool that offers the move.
export {
  readTurnHandoff,
  handoffText,
  handoffFacts,
  canHandoff,
  HANDOFF_LIMITS,
  HANDOFF_WHEN,
  HANDOFF_NEVER,
  HANDOFF_CODE_TTL_S,
  CALL_HANDOFF_PURPOSES,
  CALL_HANDOFF_STATUSES,
  CALL_FORM_FACTORS,
  CALL_DEVICE_UPDATE_KINDS,
  DEVICE_UPDATE_TEXT_MAX,
  FORM_FACTOR_WORDS,
} from './prompt/handoff.js';
export type {
  TurnHandoff,
  HandoffControl,
  HandoffDevice,
  HandoffOffer,
  CallHandoffPurpose,
  CallHandoffStatus,
  CallFormFactor,
  CallDeviceUpdateKind,
} from './prompt/handoff.js';
export {
  handoffTool,
  CALL_HANDOFF_TOOL,
  CALL_HANDOFF_DESCRIPTION,
  HANDOFF_TOOL_CLASS,
  HANDOFF_TOOL_LIMITS,
  HANDOFF_REFUSALS,
} from './handoff/handoff-tool.js';

// Prompt Framework
export { buildAgentSystemPrompt, systemPromptForTools } from './prompt/index.js';
// What a step is told about tools: only the ones it offers (prompt/step-tools.ts).
export { offeredTools, EVERY_TOOL, type OfferedTools, type ToolRule } from './prompt/step-tools.js';
export type {
  AgentPersonaConfig,
  AgentKnowledgeEntry,
  AgentWorkflow,
  AgentFewShotExample,
  AgentPersonaOverrides,
  PromptBuildContext,
  CommunicationStyle,
  CommunicationFormat,
  CommunicationStyleOptions,
  CommunicationStyleSetting,
  ResolvedCommunicationStyle,
  NarrationSetting,
} from './prompt/index.js';
export {
  getBaseRules,
  resolveNarration,
  resolveNarrationDefault,
  NARRATION_SETTINGS,
  getCommunicationRules,
  resolveCommunicationStyle,
  COMMUNICATION_STYLES,
  COMMUNICATION_FORMATS,
  getToolStrategyRules,
  getUIControlRules,
} from './prompt/index.js';
