/**
 * The agent protocol — wire format types for the SDK's native protocol.
 * Richer than MCP; designed for deeply integrated hosts.
 */
import { AGENT_TURN_EVENTS } from '@ouispec/agent-events';
import type { ApprovalRequiredEvent } from '../approvals/types.js';
import { isTurnStoppedReason, type TurnStoppedReason } from '../turns/types.js';

/**
 * Canonical Socket.IO event names of an agent turn. Declared with their
 * payloads among the platform's events (`PLATFORM_EVENTS`,
 * @ouispec/agent-events); the SDK listens for these, with no
 * platform-side mapping.
 */
export const AGENT_SOCKET_EVENTS = AGENT_TURN_EVENTS;

export type AgentSocketEventName = (typeof AGENT_SOCKET_EVENTS)[keyof typeof AGENT_SOCKET_EVENTS];

export const ALL_AGENT_SOCKET_EVENTS: AgentSocketEventName[] = Object.values(AGENT_SOCKET_EVENTS);

/**
 * The tools an agent works a client's UI with: the model runs
 * one action of the page through `act`, learns what actions take through
 * `describe`, reads the page through `read`, and waits for work an action
 * started that was still running when its call answered through `wait`. A
 * stored `act` call names the action in its arguments (`{ action, input }`).
 */
export const AGENT_UI_TOOLS = { act: 'ui_act', describe: 'ui_describe', read: 'ui_read', wait: 'ui_wait' } as const;

/**
 * A tool call as a person should see it: an `act` call is the action it ran,
 * with that action's input; any other call is itself.
 */
export function displayedToolCall(call: { name: string; arguments?: Record<string, unknown> }): {
  name: string;
  arguments?: Record<string, unknown>;
} {
  const action = call.arguments?.action;
  if (call.name !== AGENT_UI_TOOLS.act || typeof action !== 'string' || !action) return call;
  const input = call.arguments?.input;
  return { name: action, ...(input && typeof input === 'object' ? { arguments: input as Record<string, unknown> } : {}) };
}

export type AgentProtocolEvent =
  | TokenEvent
  | TokenClearEvent
  | RoundEndEvent
  | IntentCallEvent
  | IntentResultEvent
  | UICommandEvent

  | ContextSyncEvent
  | LearningSignalEvent
  | SessionUpdateEvent
  | ErrorEvent
  | DoneEvent
  | ApprovalRequiredProtocolEvent
  | ReasoningEvent;

/**
 * The conversation a turn event belongs to (`conversationId` on the wire), when
 * its worker says. One person's tabs can share a room while each runs its own
 * conversation: a tab takes an event of another conversation for none of its
 * own. Absent from a worker that does not say.
 */
export interface ConversationScoped {
  conversationId?: string;
}

export interface TokenEvent extends ConversationScoped {
  type: 'token';
  content: string;
  turnId: string;
  /** The round (model step) of the turn the text belongs to, from 0. Absent from a worker that does not say. */
  step?: number;
}

/**
 * A round (one model step) of the turn ended, and all of its text has been
 * sent. `calledTools`: the round called tools. `final`: no round follows it,
 * so its text is the turn's last word (a round that ended at an approval or a
 * choice for the person is final though it called a tool). A consumer that
 * shows or speaks only what the turn ends with holds each round's text until
 * this, and keeps it when `final`.
 */
export interface RoundEndEvent extends ConversationScoped {
  type: 'round_end';
  step: number;
  calledTools: boolean;
  final: boolean;
  turnId: string;
}

export interface TokenClearEvent extends ConversationScoped {
  type: 'token_clear';
  turnId: string;
}

export interface IntentCallEvent extends ConversationScoped {
  type: 'intent_call';
  id: string;
  intentId: string;
  parameters: Record<string, unknown>;
  turnId: string;
}

export interface IntentResultEvent extends ConversationScoped {
  type: 'intent_result';
  callId: string;
  intentId: string;
  result: unknown;
  success: boolean;
  durationMs: number;
  turnId: string;
}

export interface UICommandEvent {
  type: 'ui_command';
  command: UICommand;
  turnId: string;
}

export type UICommand =
  | { action: 'navigate'; route: string; params?: Record<string, string> }
  | { action: 'annotate_focus'; entityType: string; entityId: string }
  | { action: 'annotate_highlight'; entityType: string; entityId: string; durationMs?: number }
  | { action: 'type_text'; target: string; value: string; animate?: boolean }
  | { action: 'click'; target: string }
  | { action: 'scroll_to'; target: string }
  | { action: 'select'; target: string; value: string }
  | { action: 'present_options'; options: PresentedOption[] }
  | { action: 'wait'; durationMs: number };

export interface PresentedOption {
  id: string;
  label: string;
  description?: string;
  image?: string;
  intent?: string;
  params?: Record<string, unknown>;
}

export interface ContextSyncEvent {
  type: 'context_sync';
  annotations: Array<{ entityType: string; entityId: string; visible: boolean }>;
  navigation: { route: string; params?: Record<string, string> };
  turnId: string;
}

export interface LearningSignalEvent {
  type: 'learning_signal';
  signal: 'positive' | 'negative' | 'neutral';
  source: 'explicit' | 'implicit' | 'outcome';
  detail?: string;
  turnId: string;
}

export interface SessionUpdateEvent {
  type: 'session_update';
  sessionId: string;
  update:
    | { kind: 'objective_status'; objectiveId: string; status: string; result?: unknown }
    | { kind: 'artifact_added'; artifact: { type: string; id: string; label: string } }
    | { kind: 'phase_change'; phase: string };
  turnId: string;
}

export interface ErrorEvent extends ConversationScoped {
  type: 'error';
  code: string;
  message: string;
  turnId: string;
  recoverable: boolean;
}

/** The turn stopped at a call that needs the user's approval: what the approval card renders. */
export interface ApprovalRequiredProtocolEvent extends Omit<ApprovalRequiredEvent, 'timestamp'> {
  type: 'approval_required';
}

/**
 * The model's thinking: `start` when it begins, `delta` with the next piece of
 * its summary (sent only when the model returns one), `end` when it stops.
 * Until `end`, the turn is planning rather than acting.
 */
export interface ReasoningEvent extends ConversationScoped {
  type: 'reasoning';
  phase: 'start' | 'delta' | 'end';
  /** The thinking block: its deltas and end repeat it. */
  id: string;
  /** The next piece of the summary, on a `delta`. */
  text?: string;
  turnId: string;
}

/**
 * How a turn that ended by itself ended (`DoneEvent.endReason`). `refused`: the
 * model declined to continue the conversation (a provider's safety filter), and
 * the person was told so.
 */
export type TurnEndReason =
  | 'complete'
  | 'present_options'
  | 'awaiting_approval'
  | 'time_limit'
  | 'output_limit'
  | 'refused'
  | 'step_count';

export const TURN_END_REASONS: readonly TurnEndReason[] = [
  'complete',
  'present_options',
  'awaiting_approval',
  'time_limit',
  'output_limit',
  'refused',
  'step_count',
];

export function isTurnEndReason(value: unknown): value is TurnEndReason {
  return typeof value === 'string' && (TURN_END_REASONS as readonly string[]).includes(value);
}

export interface DoneEvent extends ConversationScoped {
  type: 'done';
  turnId: string;
  messageId?: string;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  maxRoundsReached?: boolean;
  /**
   * Set when the turn did not end by itself: the person stopped it,
   * a newer message superseded it, or it ran out of time. What it had produced
   * is stored.
   */
  stopReason?: TurnStoppedReason;
  /**
   * How a turn that ended by itself ended: it answered, asked the person to
   * choose or approve, handed back for time, was cut off at the output limit,
   * or used every step. Absent from a worker that does not say.
   */
  endReason?: TurnEndReason;
}

/** A round index: a whole number from 0. */
function isStep(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/**
 * Maps a raw Socket.IO event (name + payload) to an AgentProtocolEvent.
 * This is the canonical mapping — platforms never need to write their own.
 */
export function parseSocketEvent(event: string, data: unknown, fallbackTurnId: string): AgentProtocolEvent | null {
  const payload = (data ?? {}) as Record<string, unknown>;
  const turnId = (payload.turnId as string) ?? fallbackTurnId;
  // Carried only when the worker said: an event with none is taken as it was before workers said.
  const ofConversation: ConversationScoped =
    typeof payload.conversationId === 'string' && payload.conversationId ? { conversationId: payload.conversationId } : {};

  switch (event) {
    case AGENT_SOCKET_EVENTS.TURN_STARTED:
      // Turn started is informational — don't create an empty token.
      return null;

    case AGENT_SOCKET_EVENTS.TOKEN:
      return {
        type: 'token',
        content: (payload.text as string) ?? (payload.token as string) ?? (payload.content as string) ?? '',
        turnId,
        ...(isStep(payload.step) ? { step: payload.step } : {}),
        ...ofConversation,
      };

    case AGENT_SOCKET_EVENTS.ROUND_END:
      if (!isStep(payload.step) || typeof payload.calledTools !== 'boolean' || typeof payload.final !== 'boolean') return null;
      return { type: 'round_end', step: payload.step, calledTools: payload.calledTools, final: payload.final, turnId, ...ofConversation };

    case AGENT_SOCKET_EVENTS.TOKEN_CLEAR:
      return {
        type: 'token_clear',
        turnId,
        ...ofConversation,
      };

    case AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED:
      return {
        type: 'intent_call',
        id: (payload.callId as string) ?? (payload.toolUseId as string) ?? unnamedCallId(),
        intentId: (payload.toolName as string) ?? (payload.name as string) ?? 'unknown',
        // The worker sends the call's arguments as `input`.
        parameters:
          (payload.input as Record<string, unknown>) ??
          (payload.parameters as Record<string, unknown>) ??
          (payload.args as Record<string, unknown>) ??
          {},
        turnId,
        ...ofConversation,
      };

    case AGENT_SOCKET_EVENTS.TOOL_CALL_COMPLETE:
      return {
        type: 'intent_result',
        callId: (payload.callId as string) ?? (payload.toolUseId as string) ?? '',
        intentId: (payload.toolName as string) ?? (payload.name as string) ?? 'unknown',
        result: payload.result ?? payload.output ?? null,
        success: (payload.success as boolean) ?? !(payload.error),
        durationMs: (payload.durationMs as number) ?? 0,
        turnId,
        ...ofConversation,
      };

    case AGENT_SOCKET_EVENTS.TURN_COMPLETE:
      return {
        type: 'done',
        turnId,
        messageId: payload.messageId as string | undefined,
        usage: payload.usage as { promptTokens: number; completionTokens: number; totalTokens: number } | undefined,
        ...(isTurnStoppedReason(payload.stopReason) ? { stopReason: payload.stopReason } : {}),
        ...(isTurnEndReason(payload.endReason) ? { endReason: payload.endReason } : {}),
        ...ofConversation,
      };

    case AGENT_SOCKET_EVENTS.REASONING_STARTED:
    case AGENT_SOCKET_EVENTS.REASONING_ENDED: {
      const id = payload.reasoningId;
      if (typeof id !== 'string' || !id) return null;
      return { type: 'reasoning', phase: event === AGENT_SOCKET_EVENTS.REASONING_STARTED ? 'start' : 'end', id, turnId, ...ofConversation };
    }

    case AGENT_SOCKET_EVENTS.REASONING_DELTA: {
      const id = payload.reasoningId;
      const text = payload.text;
      if (typeof id !== 'string' || !id || typeof text !== 'string' || !text) return null;
      return { type: 'reasoning', phase: 'delta', id, text, turnId, ...ofConversation };
    }

    case AGENT_SOCKET_EVENTS.TURN_ERROR: {
      const errObj = (payload.error ?? payload) as Record<string, unknown>;
      return {
        type: 'error',
        code: (errObj.code as string) ?? 'TURN_ERROR',
        message: (errObj.message as string) ?? 'The agent turn failed',
        turnId,
        recoverable: (errObj.recoverable as boolean) ?? false,
        ...ofConversation,
      };
    }

    case AGENT_SOCKET_EVENTS.ERROR: {
      const errorObj = payload.error as Record<string, unknown> | string | undefined;
      const errorMessage = (payload.message as string)
        ?? (typeof errorObj === 'string' ? errorObj : (errorObj as Record<string, unknown>)?.message as string | undefined)
        ?? 'An error occurred';
      return {
        type: 'error',
        code: (payload.code as string) ?? (typeof errorObj === 'object' ? (errorObj as Record<string, unknown>)?.code as string : undefined) ?? 'AGENT_ERROR',
        message: errorMessage,
        turnId,
        recoverable: (payload.recoverable as boolean) ?? (typeof errorObj === 'object' ? (errorObj as Record<string, unknown>)?.recoverable as boolean : false) ?? false,
        ...ofConversation,
      };
    }



    case AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED: {
      const event = payload as Partial<ApprovalRequiredEvent>;
      return {
        type: 'approval_required',
        turnId,
        conversationId: event.conversationId ?? '',
        approvalId: event.approvalId ?? '',
        tool: event.tool ?? '',
        effect: event.effect ?? 'write',
        destructive: event.destructive ?? false,
        preview: event.preview ?? { title: event.tool ?? '', arguments: [], readback: '' },
        expiresAt: event.expiresAt ?? 0,
      };
    }

    default:
      return null;
  }
}

let unnamedCalls = 0;
/** An id for a call the worker sent without one. `crypto.randomUUID` is missing outside secure contexts and in React Native. */
function unnamedCallId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `call_${Date.now().toString(36)}_${++unnamedCalls}`;
}
