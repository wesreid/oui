/**
 * The platform's own events: what the agent worker emits to a turn's room,
 * turn events and UI action dispatches.
 * Declared like any product's, so the realtime server holds them to the same
 * rule: a declared name, a valid payload, a declared room.
 *
 * Every catalog a realtime server or client uses includes this document
 * beside the product's (`createEventCatalog(PLATFORM_EVENTS, productEvents)`).
 */
import { CONTRACT_SCHEMAS } from '@ouispec/contract';
import { OUI_WIRE } from './oui-wire.js';
import { CONVERSATION_ROOM, TURN_ROOM, type EventDeclarationDocument, type JsonSchema } from './types.js';

/**
 * The agent's turn events on the wire. A client parses all of them
 * (`parseSocketEvent` in agent-sdk-core); the worker emits the ones
 * `PLATFORM_EVENTS` declares.
 */
export const AGENT_TURN_EVENTS = {
  TURN_STARTED: 'agent:turn_started',
  TOKEN: 'agent:token',
  TOKEN_CLEAR: 'agent:token_clear',
  /** A round (one model step) of the turn ended, after all of its text: whether it called tools, and whether it is the turn's last. */
  ROUND_END: 'agent:round_end',
  TOOL_CALL_STARTED: 'agent:tool_call_started',
  TOOL_CALL_COMPLETE: 'agent:tool_call_complete',
  TURN_COMPLETE: 'agent:turn_complete',
  TURN_ERROR: 'agent:turn_error',
  ERROR: 'agent:error',
  /** The turn stopped at a call that needs the user's approval; the payload is agent-sdk-core's `ApprovalRequiredEvent`. */
  APPROVAL_REQUIRED: 'agent:approval_required',
  /** The model began thinking: until it ends, the turn is planning, not acting. */
  REASONING_STARTED: 'agent:reasoning_started',
  /** The summary of the model's thinking as it streams, where the host asked the model for one. */
  REASONING_DELTA: 'agent:reasoning_delta',
  /** The model stopped thinking: what follows is text or a call. */
  REASONING_ENDED: 'agent:reasoning_ended',
} as const;

/**
 * A conversation's events: a person on the staff took it over,
 * handed it back, or a message of it was stored. They go to the
 * conversation's room, which each host names, and only the realtime server's
 * conversation routes send them: its emit API refuses them, so an event never
 * says a conversation changed hands when it did not.
 */
export const AGENT_CONVERSATION_EVENTS = {
  TAKEN_OVER: 'agent:conversation_taken_over',
  HANDED_BACK: 'agent:conversation_handed_back',
  MESSAGE: 'agent:conversation_message',
} as const;

/**
 * What the approval store pushes to the room of the turn that asked for an
 * approval of an action on the person's page, when the person decides it in
 * a conversation channel: the single-use grant one tab claims, or
 * the decline, so the card on screen says so. Only the approval store sends
 * them, in the step that decides: the realtime server's emit API refuses
 * them, so no backend or relay announces a grant the person did not give.
 */
export const AGENT_APPROVAL_EVENTS = {
  GRANTED: 'agent:approval_granted',
  DECLINED: 'agent:approval_declined',
} as const;

/** The takeover shapes, as the contract defines them; the conversation events' payloads refer to them. */
const TAKEOVER_DEFS = CONTRACT_SCHEMAS['conversation-takeover.json'].$defs as unknown as Record<string, JsonSchema>;
/** The approval shapes, as the contract defines them; the pushed approval events' payloads refer to them. */
const APPROVAL_DEFS = CONTRACT_SCHEMAS['approvals.json'].$defs as unknown as Record<string, JsonSchema>;

const conversationEvent = (description: string, def: string) => ({
  description,
  payload: { $ref: `#/$defs/${def}` } satisfies JsonSchema,
  rooms: [CONVERSATION_ROOM],
  correlation: ['conversationId'],
  role: 'notice' as const,
});

const approvalEvent = (description: string, def: string) => ({
  description,
  payload: { $ref: `#/$defs/${def}` } satisfies JsonSchema,
  // The room stored with the approval: the room of the turn that asked, which the host named.
  rooms: [TURN_ROOM, CONVERSATION_ROOM],
  correlation: ['approvalId'],
  role: 'notice' as const,
});

const turnId: JsonSchema = { type: 'string', minLength: 1, description: 'The turn the event belongs to.' };
const conversationId: JsonSchema = {
  type: 'string',
  minLength: 1,
  description:
    "The conversation the turn belongs to. One person's tabs can share a room while each runs its own conversation: a tab takes a turn's text, calls, thinking, cards and end only when this is its own conversation. Absent from a worker that does not say.",
};
const timestamp: JsonSchema = { type: 'number', description: 'When it happened, epoch ms.' };
const step: JsonSchema = { type: 'integer', minimum: 0, description: 'The round (model step) of the turn, from 0.' };

const turnEvent = (description: string, properties: Record<string, JsonSchema>, required: string[]) => ({
  description,
  payload: {
    type: 'object',
    // An event's own `conversationId` (the approval card's, which it requires) is the one declared.
    properties: { turnId, conversationId, ...properties, timestamp },
    required: ['turnId', ...required, 'timestamp'],
  } satisfies JsonSchema,
  rooms: [TURN_ROOM],
  correlation: ['turnId'],
  role: 'notice' as const,
});

export const PLATFORM_EVENTS: EventDeclarationDocument = {
  version: 1,
  product: 'agent-sdk',
  description:
    "The agent worker's turn events and UI action dispatches, emitted to the room of the turn they belong to; a conversation's take-over, hand-back and stored messages, emitted to the room of the conversation; and the grant or decline of an approval given in a conversation channel, pushed to the room of the turn that asked for it.",
  $defs: { ...TAKEOVER_DEFS, ...APPROVAL_DEFS },
  rooms: {},
  events: {
    [AGENT_TURN_EVENTS.TOKEN]: turnEvent(
      'Reply text as it streams: the next piece, not the whole reply. Each piece belongs to one round, which `step` names.',
      {
        text: { type: 'string' },
        step,
        readback: {
          type: 'boolean',
          description:
            "`true` on the readback of the approval the turn stopped at, sent after every round as the turn's last words on a conversation channel (chat, SMS, voice, phone). It belongs to no round. A consumer that delivers the readback its own way skips it.",
        },
      },
      ['text'],
    ),
    [AGENT_TURN_EVENTS.ROUND_END]: turnEvent(
      "A round of the turn ended, and all of its text has been sent. A consumer that shows or speaks only the turn's last word holds each round's text until this, and keeps it when `final`.",
      {
        step,
        calledTools: { type: 'boolean', description: 'The round called tools.' },
        final: {
          type: 'boolean',
          description:
            "No round follows it: its text is the turn's last word. A round that ended at an approval, a choice for the person or the hand-back for time is final though it called a tool.",
        },
      },
      ['step', 'calledTools', 'final'],
    ),
    [AGENT_TURN_EVENTS.TOOL_CALL_STARTED]: turnEvent(
      'A tool call began.',
      {
        toolUseId: { type: 'string', description: 'The call id, which its completion repeats.' },
        name: { type: 'string', description: 'The tool.' },
        input: { type: 'object', description: 'The arguments.' },
      },
      ['toolUseId', 'name'],
    ),
    [AGENT_TURN_EVENTS.TOOL_CALL_COMPLETE]: turnEvent(
      'A tool call ended, with its result or error.',
      {
        toolUseId: { type: 'string' },
        name: { type: 'string' },
        result: { description: 'What the model was given.' },
        success: { type: 'boolean' },
        durationMs: { type: 'number' },
      },
      ['toolUseId', 'name', 'success'],
    ),
    [AGENT_TURN_EVENTS.TURN_COMPLETE]: turnEvent(
      'The turn finished. The last event of a turn: everything before it has been sent.',
      {
        rounds: { type: 'integer', description: 'Model calls the turn made.' },
        usage: { type: 'object', description: 'Token usage.' },
        stopReason: {
          type: 'string',
          enum: ['user_stop', 'superseded', 'deadline', 'taken_over'],
          description:
            'Set when the turn did not end by itself: the person stopped it, a newer message superseded it, it ran out of time, or a person on the staff took the conversation over.',
        },
        endReason: {
          type: 'string',
          enum: ['complete', 'present_options', 'awaiting_approval', 'time_limit', 'output_limit', 'refused', 'step_count'],
          description:
            'How a turn that ended by itself ended: it answered, it asked the person to choose or approve, it handed back for time, it was cut off at the output limit, the model declined to continue (a safety filter), or it used every step.',
        },
      },
      [],
    ),
    [AGENT_TURN_EVENTS.REASONING_STARTED]: turnEvent(
      'The model began thinking. Its end, with the same id, follows before any text or call of that step.',
      { reasoningId: { type: 'string', minLength: 1, description: 'The thinking block, which its deltas and end repeat.' } },
      ['reasoningId'],
    ),
    [AGENT_TURN_EVENTS.REASONING_DELTA]: turnEvent(
      "The summary of the model's thinking as it streams: the next piece, not the whole. Sent only when the model returns one.",
      { reasoningId: { type: 'string', minLength: 1 }, text: { type: 'string', minLength: 1 } },
      ['reasoningId', 'text'],
    ),
    [AGENT_TURN_EVENTS.REASONING_ENDED]: turnEvent(
      'The model stopped thinking.',
      { reasoningId: { type: 'string', minLength: 1 } },
      ['reasoningId'],
    ),
    [AGENT_TURN_EVENTS.TURN_ERROR]: turnEvent(
      'The turn failed.',
      {
        error: {
          type: 'object',
          properties: { code: { type: 'string' }, message: { type: 'string' } },
          required: ['code', 'message'],
        },
      },
      ['error'],
    ),
    [AGENT_TURN_EVENTS.APPROVAL_REQUIRED]: turnEvent(
      "The turn stopped at a call that needs the user's approval: the card the tab shows, and what the approval is bound to.",
      {
        conversationId: { type: 'string' },
        approvalId: { type: 'string', minLength: 1, description: 'Equals the tool call id.' },
        tool: { type: 'string' },
        effect: { type: 'string', description: "The action's declared effect kind, or `write`." },
        destructive: { type: 'boolean' },
        preview: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            consequence: { type: 'string' },
            arguments: { type: 'array', items: { type: 'object' } },
            readback: { type: 'string' },
            spokenReadback: { type: 'string', description: 'The readback as a voice should say it, when the host wrote one.' },
          },
          required: ['title', 'arguments', 'readback'],
        },
        expiresAt: { type: 'number', description: 'Epoch ms.' },
      },
      ['conversationId', 'approvalId', 'tool', 'effect', 'destructive', 'preview', 'expiresAt'],
    ),
    [AGENT_CONVERSATION_EVENTS.TAKEN_OVER]: conversationEvent(
      'A person on the staff took the conversation over: the agent stopped answering it.',
      'ConversationTakenOverEvent',
    ),
    [AGENT_CONVERSATION_EVENTS.HANDED_BACK]: conversationEvent(
      'The person who held the conversation, or the product, handed it back: the agent answers it again.',
      'ConversationHandedBackEvent',
    ),
    [AGENT_CONVERSATION_EVENTS.MESSAGE]: conversationEvent(
      "A message of the conversation was stored: the customer's, the agent's, or a person's on the staff, for the people watching it.",
      'ConversationMessageEvent',
    ),
    [AGENT_APPROVAL_EVENTS.GRANTED]: approvalEvent(
      "The person approved an action on their page by voice, on the phone or in chat, after its verbatim readback: the single-use grant a tab on the conversation claims (`approval:claim`) and hands to its OUI runtime.",
      'ApprovalGrantedEvent',
    ),
    [AGENT_APPROVAL_EVENTS.DECLINED]: approvalEvent(
      'The person declined an action on their page in a conversation channel: the card on screen says so.',
      'ApprovalDeclinedEvent',
    ),
    [OUI_WIRE.dispatch]: {
      description: "A UI action request for the tab that sent the turn. The tab answers on OUI's result event.",
      payload: {
        type: 'object',
        properties: {
          requestId: { type: 'string', minLength: 1 },
          surfaceId: { type: 'string', minLength: 1 },
          actionId: { type: 'string', minLength: 1 },
          params: { type: 'object' },
          timestamp: { type: 'number' },
          turnId: {
            type: 'string',
            minLength: 1,
            description: 'The turn the request belongs to: a tab runs a request only for its current turn.',
          },
        },
        required: ['requestId', 'surfaceId', 'actionId'],
      },
      rooms: [TURN_ROOM],
      correlation: ['requestId'],
      role: 'notice',
    },
  },
};
