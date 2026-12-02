/**
 * A live call answered by the product's own agent, end to end: the call
 * service's real HTTP requests to the mounted live-call handler, the SDK
 * realtime server on a real Redis, a real browser tab joined to the
 * conversation's room whose OUI runtime answers UI actions, and a model
 * scripted through the real `@ai-sdk/openai` package.
 *
 * The artifacts checked are what the call service receives (the event
 * stream: the reply's text, an approval's readback, the turn's end), what the
 * conversation's page receives (the same turn, streamed to its room, and every
 * UI action), and what the product stores.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createOpenAI } from '@ai-sdk/openai';
import { AGENT_SOCKET_EVENTS, APPROVAL_CLAIM_EVENT, APPROVAL_PUSH_EVENTS, argsHash, type ApprovalRequiredEvent, type TurnStoppedMarker } from '@ouispec/agent-core';
import {
  inboxSurface,
  INTERNAL_KEY,
  reportsSurface,
  shellSurface,
  startFixtureProduct,
  type FixtureProduct,
  type FixtureTab,
} from './support/fixture-product.js';
import { FixtureConversation } from './support/fixture-turn.js';
import { chunk, sse, type ChatRequest, type ScriptedReply } from './support/replay.js';
import { createAgentTurnRunner, type AgentTurnRunner, type TurnOutcome } from '../runtime/turn-runner.js';
import { startContainerAgentWorker, DEFAULT_LIVE_CALL_PATH } from '../container/server.js';
import {
  createLiveCallTurnHandler,
  LIVE_CALL_MAX_BODY_BYTES,
  liveCallTurnMessage,
  type LiveCallTurnHandler,
  type LiveCallTurnOptions,
  type LiveCallTurnTarget,
} from '../live-call/handler.js';
import {
  LIVE_CALL_GLANCE_MESSAGE,
  LIVE_CALL_OPENING_MESSAGE,
  liveCallCaptureMessage,
  liveCallDeviceMessage,
  liveCallOpeningMessage,
  type LiveCallTurnRequest,
} from '../live-call/protocol.js';
import { LOOK_WHEN } from '../prompt/vision.js';
import { spokenInputText } from '../prompt/spoken-input.js';
import { CAPTURE_RESUME_WHEN, captureWhen } from '../prompt/capture.js';
import { offeredTools } from '../prompt/step-tools.js';
import { CAPTURE_TOOLS } from '../capture/capture-tools.js';
import { HANDOFF_WHEN } from '../prompt/handoff.js';
import { CALL_HANDOFF_TOOL } from '../handoff/handoff-tool.js';
import { createHttpApprovalStoreClient } from '../approvals/client.js';
import { createHttpConversationClient } from '../conversations/client.js';
import { READBACK_APPROVAL_TOOL_NOTE } from '../approvals/requirement.js';
import { buildApprovalPreview } from '../approvals/preview.js';
import type { AgentRuntimeConfig } from '../runtime/types.js';
import type { RegisteredTool } from '../tools/types.js';
import type { TurnMessage } from '../types.js';
import type { LanguageModel } from '../model.js';

let product: FixtureProduct;
beforeAll(async () => {
  product = await startFixtureProduct();
}, 20_000);
afterAll(async () => {
  await product?.stop();
});

const CREDENTIAL = 'live-call-brain-credential-2f8c1a';
const NEXT_CREDENTIAL = 'live-call-brain-credential-rotated-9d0e';
const SYSTEM_PROMPT = "You are Desk's assistant on a live call. Help the caller with the page's tools.";
const quiet = { info() {}, warn() {}, error() {}, debug() {} };
/** The page the conversation is open on: what the product sends with each of its turns. */
const ON_INBOX = { currentPath: '/inbox', oui: { surfaces: [shellSurface, inboxSurface], observations: {} } };

// ─── The model ──────────────────────────────────────────────────────────────

/**
 * One model request's answer: a scripted reply, a reply streamed in several pieces, a reply whose
 * stream stays open until the turn is stopped, or a provider failure.
 */
type ModelStep = ScriptedReply | { pieces: string[] } | { hold: string } | { fail: number };

/**
 * OpenAI Chat Completions through the real provider package, answering its
 * requests in order from `steps`. A request past the end fails the turn.
 */
function scriptedModel(steps: ModelStep[]): { model: LanguageModel; requests: ChatRequest[]; aborted: number[] } {
  const requests: ChatRequest[] = [];
  const aborted: number[] = [];
  const encode = (text: string) => new TextEncoder().encode(text);
  const respond: typeof fetch = async (_input, init) => {
    const index = requests.push(JSON.parse(String(init?.body)) as ChatRequest) - 1;
    const step = steps[index];
    if (!step) throw new Error(`scripted model: no reply for request ${index}`);
    if ('fail' in step) {
      return new Response(JSON.stringify({ error: { message: 'upstream exploded: internal detail 0x7f3a', type: 'server_error' } }), {
        status: step.fail,
        headers: { 'content-type': 'application/json' },
      });
    }
    if ('hold' in step) {
      const signal = init?.signal ?? undefined;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encode(`data: ${JSON.stringify(chunk([{ index: 0, delta: { role: 'assistant', content: step.hold }, finish_reason: null }]))}\n\n`));
          const stop = () => {
            aborted.push(index);
            controller.error(signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
          };
          if (signal?.aborted) stop();
          else signal?.addEventListener('abort', stop, { once: true });
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    const chunks: unknown[] = [];
    if ('pieces' in step) {
      for (const piece of step.pieces) chunks.push(chunk([{ index: 0, delta: { role: 'assistant', content: piece }, finish_reason: null }]));
      chunks.push(chunk([{ index: 0, delta: {}, finish_reason: 'stop' }]));
      chunks.push(chunk([], { usage: { prompt_tokens: 500, completion_tokens: 20, total_tokens: 520 } }));
      return new Response(Buffer.from(sse(chunks).bodyBase64, 'base64'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    if (step.text) chunks.push(chunk([{ index: 0, delta: { role: 'assistant', content: step.text }, finish_reason: null }]));
    if (step.toolCalls?.length) {
      chunks.push(
        chunk([
          {
            index: 0,
            delta: {
              role: 'assistant',
              content: null,
              tool_calls: step.toolCalls.map((c, i) => ({ index: i, id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })),
            },
            finish_reason: null,
          },
        ]),
      );
    }
    chunks.push(chunk([{ index: 0, delta: {}, finish_reason: step.toolCalls?.length ? 'tool_calls' : 'stop' }]));
    chunks.push(chunk([], { usage: { prompt_tokens: 500, completion_tokens: 20, total_tokens: 520 } }));
    return new Response(Buffer.from(sse(chunks).bodyBase64, 'base64'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  return { model: createOpenAI({ apiKey: 'fixture-live-call-key', fetch: respond }).chat('gpt-fixture'), requests, aborted };
}

/** The text of a model request's messages, in order. */
const textsOf = (request: ChatRequest) =>
  request.messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')));
/** The turn's context in what the model was sent: straight after the turn's message, opening with the clock. */
const turnContextOf = (said: string[]) => said.find((t) => t.includes('<now>'))!;
/** The message the turn's context follows: the turn's own. */
const turnMessageOf = (said: string[]) => said[said.findIndex((t) => t.includes('<now>')) - 1];

// ─── The product ────────────────────────────────────────────────────────────

/** A pending approval the conversation shows: the newest result of its call still says it waits. */
function waitingApproval(conversation: FixtureConversation): string | null {
  const latest = new Map<string, string>();
  for (const m of conversation.history) if (m.role === 'tool' && m.tool_call_id) latest.set(m.tool_call_id, m.content);
  const waiting = [...latest].filter(([, content]) => {
    try {
      return (JSON.parse(content) as { awaitingApproval?: unknown }).awaitingApproval === true;
    } catch {
      return false;
    }
  });
  return waiting.at(-1)?.[0] ?? null;
}

/** The product's classifier for an answer to a readback: a plain yes. */
const AFFIRMATIVE = /^\s*(yes|yeah|yep|sure|go ahead|please do)\b/i;
/** And a plain no. */
const NEGATIVE = /^\s*(no|nope|don't|do not)\b/i;

/**
 * The product's side of the call: its conversation for the call's
 * `clientRef`, what it stores, and the live-call handler on its own server.
 */
interface CallProduct {
  url: string;
  clientRef: string;
  room: string;
  conversationId: string;
  tab: FixtureTab;
  conversation: FixtureConversation;
  /** Each request the host's resolver was given. */
  resolved: LiveCallTurnRequest[];
  /** What each turn's history read was told. */
  histories: Array<{ turnId: string; supersedes: string[] }>;
  persisted: Array<{ turnId: string; messages: TurnMessage[]; stopped?: TurnStoppedMarker }>;
  outcomes: TurnOutcome[];
  /** The decisions the product made on a readback from what the person said. */
  decisions: Array<{ approvalId: string; channel: string; decision?: 'decline' }>;
  handler: LiveCallTurnHandler;
  close(): Promise<void>;
}

interface CallProductOptions {
  model: LanguageModel;
  tools?: RegisteredTool[];
  opening?: LiveCallTurnOptions['opening'];
  keepAliveMs?: number;
  retries?: number;
  resolveFails?: boolean;
  /** The product's redaction of what the person said: what the model reads and the product stores. */
  redact?: (text: string) => string;
  /** The runtime's host hooks: `beforeTurn`, `filterEvent`, `approvals.preview` and the rest. */
  runtime?: Partial<AgentRuntimeConfig<object>>;
  /** What of the reply is spoken, and the holding line. */
  speech?: Pick<LiveCallTurnOptions, 'speak' | 'holdingLine'>;
  /** The page the conversation is open on, when not the inbox. */
  context?: Record<string, unknown>;
  /** The product's own runner around the SDK's, as a host that shapes what its calls say wraps it. */
  wrapRunner?: (runner: AgentTurnRunner) => AgentTurnRunner;
}

function runtimeConfig(name: string, options: CallProductOptions, state: Pick<CallProduct, 'conversation' | 'histories' | 'persisted'>): AgentRuntimeConfig<object> {
  return {
    model: options.model,
    realtime: { url: product.realtimeUrl, apiKey: INTERNAL_KEY },
    systemPrompt: () => SYSTEM_PROMPT,
    tools: options.tools ?? [],
    uiActions: { resultTimeoutMs: 10_000 },
    ...(options.retries !== undefined ? { retries: options.retries } : {}),
    getDb: async () => ({ name }),
    getHistory: async (_conversationId, _db, turn) => {
      state.histories.push({ turnId: turn.turnId, supersedes: [...turn.supersedes] });
      return [...state.conversation.history];
    },
    persistMessages: async ({ turnId, messages, stopped }) => {
      state.persisted.push({ turnId, messages, ...(stopped ? { stopped } : {}) });
      state.conversation.persist(messages);
    },
    logger: quiet,
    ...options.runtime,
  };
}

/** The product's resolver: its conversation for the call, the person's message stored, and a spoken yes decided. */
function resolver(state: Omit<CallProduct, 'url' | 'handler' | 'close' | 'outcomes'>, options: CallProductOptions): LiveCallTurnOptions['resolveTurn'] {
  const approvals = createHttpApprovalStoreClient({ url: product.realtimeUrl, apiKey: INTERNAL_KEY });
  return async (request) => {
    state.resolved.push(request);
    if (options.resolveFails) throw new Error('database unreachable: password=hunter2');
    if (request.clientRef !== state.clientRef) return null;
    const target: LiveCallTurnTarget = {
      conversationId: state.conversationId,
      userId: 'ana',
      accountId: 'desk-1',
      socketRoom: state.room,
      context: { ...(options.context ?? ON_INBOX), output: { mode: 'text' } },
    };
    // The readback waiting for an answer is answered by this message, or dropped by it.
    const waiting = request.kind === 'message' ? waitingApproval(state.conversation) : null;
    // What the product keeps is what the model reads: its redacted copy, when it redacts.
    const said = request.kind === 'message' && options.redact ? options.redact(request.text) : null;
    if (said !== null) target.content = said;
    // An opening's, a capture's and a device turn's readable row is the message the model reads; a glance is stored as the empty words it carried.
    state.conversation.addUser(
      request.kind === 'opening' || request.kind === 'capture' || request.kind === 'device' ? liveCallTurnMessage(request) : (said ?? request.text),
    );
    if (waiting && AFFIRMATIVE.test(request.text)) {
      const decided = await approvals.decide!(waiting, { userId: 'ana', decision: 'approve', channel: 'voice' });
      if (!decided.ok || decided.decision !== 'approve') throw new Error(`the store refused the decision: ${JSON.stringify(decided)}`);
      state.decisions.push({ approvalId: waiting, channel: decided.channel });
      target.approval = { approvalId: waiting, decision: 'approve', token: decided.token };
    } else if (waiting && NEGATIVE.test(request.text)) {
      const decided = await approvals.decide!(waiting, { userId: 'ana', decision: 'decline', channel: 'voice' });
      if (!decided.ok || decided.decision !== 'decline') throw new Error(`the store refused the decision: ${JSON.stringify(decided)}`);
      state.decisions.push({ approvalId: waiting, channel: 'voice', decision: 'decline' });
      target.approval = { approvalId: waiting, decision: 'decline' };
    }
    return target;
  };
}

let products = 0;
async function startCallProduct(options: CallProductOptions): Promise<CallProduct> {
  const n = ++products;
  const room = `chat:turn:call-conv-${n}`;
  const state = {
    clientRef: `desk-call-${n}`,
    room,
    conversationId: `conv-call-${n}`,
    tab: await product.openTab('session-ana', room),
    conversation: new FixtureConversation(),
    resolved: [] as LiveCallTurnRequest[],
    histories: [] as CallProduct['histories'],
    persisted: [] as CallProduct['persisted'],
    decisions: [] as CallProduct['decisions'],
  };
  const outcomes: TurnOutcome[] = [];
  const sdkRunner = createAgentTurnRunner(runtimeConfig(`call-${n}`, options, state));
  const runner = options.wrapRunner ? options.wrapRunner(sdkRunner) : sdkRunner;
  const handler = createLiveCallTurnHandler({
    runner,
    credential: [CREDENTIAL, NEXT_CREDENTIAL],
    resolveTurn: resolver(state, options),
    ...(options.opening ? { opening: options.opening } : {}),
    ...(options.keepAliveMs ? { keepAliveMs: options.keepAliveMs } : {}),
    ...options.speech,
    onTurnEnd: (outcome) => outcomes.push(outcome),
  });
  // The product's own server, with the handler mounted on one of its routes.
  const server = http.createServer((req, res) => {
    if (req.url === '/agent/live-call/turns') handler(req, res);
    else res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    ...state,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/agent/live-call/turns`,
    outcomes,
    handler,
    async close() {
      await handler.close();
      state.tab.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

// ─── The call service ───────────────────────────────────────────────────────

let turns = 0;
/** A turn request as the call service sends it. */
function turnRequest(call: { clientRef: string }, overrides: Record<string, unknown> = {}) {
  return {
    sessionId: '098a0789-5b1f-4c34-9e0a-2f1c7a0d55e1',
    clientRef: call.clientRef,
    turnId: `call-turn-${++turns}`,
    kind: 'message',
    text: 'Open my reports',
    input: { mode: 'voice', language: 'en' },
    output: { mode: 'voice' },
    ...overrides,
  };
}

function post(url: string, body: unknown, init: { credential?: string | null; contentType?: string; signal?: AbortSignal; method?: string } = {}) {
  const headers: Record<string, string> = { accept: 'text/event-stream', 'content-type': init.contentType ?? 'application/json' };
  if (init.credential !== null) headers.authorization = `Bearer ${init.credential ?? CREDENTIAL}`;
  return fetch(url, {
    method: init.method ?? 'POST',
    headers,
    ...(init.method === 'GET' ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    ...(init.signal ? { signal: init.signal } : {}),
  });
}

type StreamEvent = { event: string; data: Record<string, unknown> };

/** Reads a server-sent event stream as the call service does: event by event, comments kept apart. */
class EventStreamReader {
  readonly events: StreamEvent[] = [];
  readonly comments: string[] = [];
  /** Every block in order, an event as its name and a comment as itself. */
  readonly sequence: string[] = [];
  private buffer = '';
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;
  private readonly decoder = new TextDecoder();

  constructor(res: Response) {
    this.reader = res.body!.getReader();
  }

  async next(): Promise<StreamEvent | null> {
    for (;;) {
      const end = this.buffer.indexOf('\n\n');
      if (end !== -1) {
        const block = this.buffer.slice(0, end);
        this.buffer = this.buffer.slice(end + 2);
        if (block.startsWith(':')) {
          this.comments.push(block);
          this.sequence.push(block);
          continue;
        }
        const lines = block.split('\n');
        expect(lines).toHaveLength(2);
        const event = { event: lines[0].replace(/^event: /, ''), data: JSON.parse(lines[1].replace(/^data: /, '')) as Record<string, unknown> };
        this.events.push(event);
        this.sequence.push(event.event);
        return event;
      }
      const { value, done } = await this.reader.read();
      if (done) {
        expect(this.buffer).toBe('');
        return null;
      }
      this.buffer += this.decoder.decode(value, { stream: true });
    }
  }

  /** Reads until the stream ends. */
  async rest(): Promise<StreamEvent[]> {
    while (await this.next());
    return this.events;
  }

  /** The reply's text, as the call service assembles it from the `text` events. */
  text(): string {
    return this.events
      .filter((e) => e.event === 'text')
      .map((e) => e.data.text as string)
      .join('');
  }
}

async function streamOf(res: Response): Promise<EventStreamReader> {
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
  const reader = new EventStreamReader(res);
  await reader.rest();
  return reader;
}

/** The text the conversation's page received for a turn, in order. */
const roomText = (tab: FixtureTab, turnId: string) =>
  tab
    .turnEvents(turnId)
    .filter((e) => e.event === AGENT_SOCKET_EVENTS.TOKEN)
    .map((e) => (e.data as { text: string }).text)
    .join('');

// ─── The tests ──────────────────────────────────────────────────────────────

describe('a spoken message on a live call', () => {
  it('is answered on the stream with the model’s reply, while the conversation’s page gets the same turn and its UI action', async () => {
    const m = scriptedModel([
      { text: 'Opening your reports now.', toolCalls: [{ id: 'call_nav_1', name: 'ui_act', args: { action: 'navigate', input: { path: '/reports' } } }] },
      { text: 'Your two reports are on screen: Q3 results and Q2 results.' },
    ]);
    const call = await startCallProduct({ model: m.model });
    try {
      const body = turnRequest(call, { text: 'Can you open my reports?' });
      const stream = await streamOf(await post(call.url, body));

      // ── What the call service receives ──
      expect(stream.text()).toBe('Opening your reports now.\n\nYour two reports are on screen: Q3 results and Q2 results.');
      expect(stream.events.filter((e) => e.event === 'text').length).toBeGreaterThanOrEqual(2);
      expect(stream.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      expect(stream.events.map((e) => e.event)).not.toContain('error');
      expect(stream.events.map((e) => e.event)).not.toContain('readback');

      // ── What the conversation's page receives: the same turn, through its room ──
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, body.turnId);
      expect(roomText(call.tab, body.turnId)).toBe(stream.text());
      expect(call.tab.turnEvents(body.turnId).map((e) => e.event)).toEqual(
        expect.arrayContaining([AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED, AGENT_SOCKET_EVENTS.TOOL_CALL_COMPLETE, AGENT_SOCKET_EVENTS.TURN_COMPLETE]),
      );
      // In the order it happened: the words said before the action, then the action.
      const order = call.tab.turnEvents(body.turnId).map((e) => e.event);
      expect(order.indexOf(AGENT_SOCKET_EVENTS.TOKEN)).toBeLessThan(order.indexOf(AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED));
      // The UI action reached the page, and its runtime ran it: the model read the page it opened.
      expect(call.tab.dispatches).toEqual([expect.objectContaining({ actionId: 'navigate', surfaceId: 'app-shell', params: { path: '/reports' } })]);
      expect(textsOf(m.requests[1]).join('\n')).toContain('"navigatedTo":"/reports"');

      // ── What the model was told ──
      const [first] = m.requests;
      const said = textsOf(first);
      expect(said[0]).toBe(SYSTEM_PROMPT);
      expect(said.some((t) => t === 'Can you open my reports?')).toBe(true);
      // The turn's context, straight after the person's words; the page's state after it, at the end.
      const context = turnContextOf(said);
      expect(turnMessageOf(said)).toBe('Can you open my reports?');
      expect(context).toContain('<input>The user spoke their newest message');
      expect(context).toContain('<output>Your reply will be spoken aloud to the user on a live call');
      expect(said.filter((t) => t !== context).join('\n')).not.toMatch(/<output>|<input>/);
      expect(said.at(-1)).toContain('<page_state>');
      // The step after the action sends the same context in the same place, and ends with the action's answer and the page.
      const second = textsOf(m.requests[1]);
      expect(turnContextOf(second)).toBe(context);
      expect(turnMessageOf(second)).toBe('Can you open my reports?');
      expect(m.requests[1].messages.at(-2)!.role).toBe('tool');

      // ── What the product resolved and stored ──
      expect(call.resolved).toEqual([
        expect.objectContaining({ clientRef: call.clientRef, turnId: body.turnId, kind: 'message', input: { mode: 'voice', language: 'en' }, output: { mode: 'voice' } }),
      ]);
      const stored = call.persisted.find((p) => p.turnId === body.turnId)!;
      expect(stored.messages.filter((msg) => msg.role === 'assistant').map((msg) => msg.content)).toEqual([
        'Opening your reports now.',
        'Your two reports are on screen: Q3 results and Q2 results.',
      ]);
      expect(call.outcomes).toEqual([{ status: 'completed', turnId: body.turnId, rounds: 2 }]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('answers a message typed during the call as typed, and still writes the reply for the ear', async () => {
    const m = scriptedModel([{ text: 'The stock number is A one two three four.' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const body = turnRequest(call, { text: 'What is the stock number?', input: { mode: 'text' } });
      const stream = await streamOf(await post(call.url, body));
      expect(stream.text()).toBe('The stock number is A one two three four.');
      expect(stream.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      expect(call.resolved[0]).toMatchObject({ text: 'What is the stock number?', input: null, output: { mode: 'voice' } });
      const context = turnContextOf(textsOf(m.requests[0]));
      expect(context).not.toContain('<input>');
      expect(context).toContain('<output>Your reply will be spoken aloud to the user on a live call');
    } finally {
      await call.close();
    }
  }, 30_000);

  it('passes on how sure the call service’s speech recogniser was: the product resolves and stores it, and the model is told when it was unsure', async () => {
    const m = scriptedModel([{ text: 'Sorry, I did not catch that. Could you say it again?' }, { text: 'Yes, it is on the lot today.' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      // As a call service sent a scrap of quiet audio its recogniser wrote words for, and then a real question.
      const unsure = { languageProbability: 0.31, noSpeechProb: 0.74, avgLogprob: -1.18, voicedSeconds: 0.25, audioSeconds: 1.75 };
      const doubted = turnRequest(call, { text: 'Thank you.', input: { mode: 'voice', language: 'en', confidence: unsure } });
      const first = await streamOf(await post(call.url, doubted));
      expect(first.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      const sure = { languageProbability: 0.998, noSpeechProb: 0.02, avgLogprob: -0.21, voicedSeconds: 1.62, audioSeconds: 2.4 };
      const heard = turnRequest(call, { text: 'Is the blue one still available?', input: { mode: 'voice', language: 'en', confidence: sure } });
      const second = await streamOf(await post(call.url, heard));
      expect(second.text()).toBe('Yes, it is on the lot today.');

      // What the product resolved: the whole input, confidence and all, to store with the message.
      expect(call.resolved).toEqual([
        expect.objectContaining({ turnId: doubted.turnId, input: { mode: 'voice', language: 'en', confidence: unsure } }),
        expect.objectContaining({ turnId: heard.turnId, input: { mode: 'voice', language: 'en', confidence: sure } }),
      ]);
      // What the model was told: the doubted message may be noise; the sure one is an ordinary spoken message.
      const doubtedContext = turnContextOf(textsOf(m.requests[0]));
      expect(doubtedContext).toContain('<input>The user spoke their newest message');
      expect(doubtedContext).toContain('this message may be background noise rather than the user speaking');
      const heardContext = turnContextOf(textsOf(m.requests[1]));
      expect(heardContext).toContain('<input>The user spoke their newest message');
      expect(heardContext).not.toContain('background noise');
      // Never a number, and never the cached prefix.
      expect(doubtedContext).not.toMatch(/0\.31|0\.74|-1\.18/);
      expect(textsOf(m.requests[0])[0]).toBe(SYSTEM_PROMPT);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('passes on how the call service ended each turn: the product resolves and stores it, the turn’s context carries it, and the model is told nothing of it', async () => {
    const m = scriptedModel([{ text: 'Yes, the blue one is on the lot today.' }, { text: 'Perfecto, te la reservo para el sábado.' }]);
    const contexts: Array<Record<string, unknown> | null> = [];
    const call = await startCallProduct({
      model: m.model,
      runtime: {
        beforeTurn: (payload, info) => {
          contexts.push(info.context);
          return payload;
        },
      },
    });
    try {
      // As a call service sends a turn it took on confidence after the caller's "uh" held it…
      const heldOnFiller = {
        probability: 0.91,
        threshold: 0.7,
        mode: 'adaptive',
        decidedBy: 'confidence',
        silenceMs: 340,
        held: true,
        holds: [{ kind: 'filler', silenceMs: 1850 }],
        reopened: 0,
        provisional: false,
        speculative: false,
        signals: { audio: 0.88, text: 0.93 },
      };
      const english = turnRequest(call, {
        text: 'I’m interested in, uh, the blue one. Is it still available?',
        input: { mode: 'voice', language: 'en', endOfTurn: heldOnFiller },
      });
      const first = await streamOf(await post(call.url, english));
      expect(first.text()).toBe('Yes, the blue one is on the lot today.');
      expect(first.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      // …and a Spanish one taken at the longer wait after "Déjame pensar", reopened once, with a field it does not know.
      const afterWaitRequest = {
        probability: 0.64,
        threshold: 0.8,
        mode: 'adaptive',
        decidedBy: 'extended_wait',
        silenceMs: 8000,
        held: true,
        holds: [
          { kind: 'wait_request', silenceMs: 2600 },
          { kind: 'open_ending', silenceMs: 900 },
        ],
        reopened: 1,
        provisional: false,
        speculative: false,
        signals: { text: 0.71 },
      };
      const spanish = turnRequest(call, {
        text: 'Déjame pensar… sí, la azul, para el sábado.',
        input: { mode: 'voice', language: 'es', endOfTurn: { ...afterWaitRequest, transcript: 'Déjame pensar' } },
      });
      const second = await streamOf(await post(call.url, spanish));
      expect(second.text()).toBe('Perfecto, te la reservo para el sábado.');

      // What the product resolved: the whole input, end of turn and all, to store with the message; an unknown field read past.
      expect(call.resolved).toEqual([
        expect.objectContaining({ turnId: english.turnId, input: { mode: 'voice', language: 'en', endOfTurn: heldOnFiller } }),
        expect.objectContaining({ turnId: spanish.turnId, input: { mode: 'voice', language: 'es', endOfTurn: afterWaitRequest } }),
      ]);
      // The turn's context carries it, as the runtime's hooks see it.
      expect(contexts.map((c) => c?.input)).toEqual([
        { mode: 'voice', language: 'en', endOfTurn: heldOnFiller },
        { mode: 'voice', language: 'es', endOfTurn: afterWaitRequest },
      ]);
      // What the model was told: the spoken-input line exactly as for a turn with no end of turn, and nothing of the decision.
      for (const [request, language] of [
        [m.requests[0], 'en'],
        [m.requests[1], 'es'],
      ] as const) {
        const said = textsOf(request);
        expect(turnContextOf(said)).toContain(spokenInputText({ mode: 'voice', language }));
        expect(said.join('\n')).not.toMatch(/endOfTurn|decidedBy|extended_wait|wait_request|open_ending|filler|threshold|provisional|speculative/);
        expect(said.join('\n')).not.toMatch(/0\.91|0\.88|0\.93|1850|0\.64|2600/);
        expect(said[0]).toBe(SYSTEM_PROMPT);
      }
    } finally {
      await call.close();
    }
  }, 30_000);

  it('keeps a stream that is silent through a long tool call alive with comments', async () => {
    const lookups: unknown[] = [];
    const inventory: RegisteredTool = {
      name: 'inventory_search',
      description: 'Searches the store’s inventory.',
      effect: { kind: 'read' },
      inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      async execute(input) {
        lookups.push(input);
        await new Promise((r) => setTimeout(r, 300));
        return { success: true, data: { matches: [{ model: 'RAV4', colour: 'blue', price: 28_500 }] } };
      },
    };
    const m = scriptedModel([
      { text: 'Let me look.', toolCalls: [{ id: 'call_inv_1', name: 'inventory_search', args: { query: 'blue RAV4' } }] },
      { text: 'We have one blue RAV4 at twenty-eight thousand five hundred dollars.' },
    ]);
    const call = await startCallProduct({ model: m.model, tools: [inventory], keepAliveMs: 60 });
    try {
      const stream = await streamOf(await post(call.url, turnRequest(call, { text: 'Any blue RAV4s?' })));
      expect(lookups).toEqual([{ query: 'blue RAV4' }]);
      expect(stream.text()).toBe('Let me look.\n\nWe have one blue RAV4 at twenty-eight thousand five hundred dollars.');
      // While the tool ran, the stream said nothing but stayed alive.
      const firstText = stream.sequence.indexOf('text');
      const lastText = stream.sequence.lastIndexOf('text');
      const between = stream.sequence.slice(firstText, lastText).filter((b) => b === ': keep-alive');
      expect(between.length).toBeGreaterThanOrEqual(2);
      expect(stream.sequence.at(-1)).toBe('done');
    } finally {
      await call.close();
    }
  }, 30_000);
});

describe('the opening of a live call', () => {
  it('is a greeting the model gives, to an instruction where the person’s words would be', async () => {
    const m = scriptedModel([{ text: 'Hi, this is Desk. What can I help you with today?' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const body = turnRequest(call, { kind: 'opening', text: '', input: undefined });
      const stream = await streamOf(await post(call.url, body));
      expect(stream.text()).toBe('Hi, this is Desk. What can I help you with today?');
      expect(stream.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });

      const said = textsOf(m.requests[0]);
      expect(said).toContain(LIVE_CALL_OPENING_MESSAGE);
      // Nothing was said, so nothing is said to be spoken; the reply still is.
      expect(turnMessageOf(said)).toBe(LIVE_CALL_OPENING_MESSAGE);
      expect(turnContextOf(said)).not.toContain('<input>');
      expect(turnContextOf(said)).toContain('<output>Your reply will be spoken aloud');
      expect(call.resolved[0]).toMatchObject({ kind: 'opening', text: '', input: null });

      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, body.turnId);
      expect(roomText(call.tab, body.turnId)).toBe(stream.text());
      expect(call.conversation.history.map((h) => [h.role, h.content])).toEqual([
        ['user', LIVE_CALL_OPENING_MESSAGE],
        ['assistant', 'Hi, this is Desk. What can I help you with today?'],
      ]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('is the product’s template when it gives one: streamed, sent to the room and stored as the model’s would be, with no model call', async () => {
    const m = scriptedModel([]);
    const greeted: Array<{ kind: string; conversationId: string }> = [];
    const call = await startCallProduct({
      model: m.model,
      opening: (request, target) => {
        greeted.push({ kind: request.kind, conversationId: target.conversationId });
        return '  Hello, you have reached Desk. How can I help?  ';
      },
    });
    try {
      const body = turnRequest(call, { kind: 'opening', text: '' });
      const stream = await streamOf(await post(call.url, body));
      expect(m.requests).toHaveLength(0);
      expect(greeted).toEqual([{ kind: 'opening', conversationId: call.conversationId }]);
      expect(stream.events).toEqual([
        { event: 'text', data: { text: 'Hello, you have reached Desk. How can I help?' } },
        { event: 'done', data: { stopReason: 'complete' } },
      ]);
      const complete = (await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, body.turnId)) as { endReason?: string; rounds?: number };
      expect(complete).toMatchObject({ endReason: 'complete', rounds: 0 });
      expect(roomText(call.tab, body.turnId)).toBe('Hello, you have reached Desk. How can I help?');
      expect(call.persisted).toEqual([{ turnId: body.turnId, messages: [{ role: 'assistant', content: 'Hello, you have reached Desk. How can I help?' }] }]);
      expect(call.outcomes).toEqual([{ status: 'completed', turnId: body.turnId, rounds: 0 }]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('fails the turn when the template throws: the model does not greet instead', async () => {
    const m = scriptedModel([]);
    const call = await startCallProduct({
      model: m.model,
      opening: () => {
        throw new Error('template store down');
      },
    });
    try {
      const stream = await streamOf(await post(call.url, turnRequest(call, { kind: 'opening', text: '' })));
      expect(m.requests).toHaveLength(0);
      expect(stream.events).toEqual([{ event: 'error', data: { code: 'WORKER_ERROR', message: 'The turn failed.' } }]);
    } finally {
      await call.close();
    }
  }, 30_000);
});

describe('an irreversible action on a live call', () => {
  const booked: Array<Record<string, unknown>> = [];
  const bookService: RegisteredTool = {
    name: 'service_book',
    title: 'Book a service appointment',
    description: 'Books a service appointment for the caller’s vehicle.',
    consequence: 'Reserves the slot and texts the caller a confirmation.',
    effect: { kind: 'transaction' },
    inputSchema: {
      type: 'object',
      properties: { slot: { type: 'string', title: 'Time' }, vehicle: { type: 'string', title: 'Vehicle' } },
      required: ['slot', 'vehicle'],
      additionalProperties: false,
    },
    async execute(input) {
      booked.push(input);
      return { success: true, data: { booked: true, confirmation: 'SV-2231', ...input } };
    },
  };
  const args = { slot: 'Tuesday 9:00', vehicle: '2021 RAV4' };

  it('is read back verbatim from its preview; a spoken yes runs exactly the stored call, once', async () => {
    const m = scriptedModel([
      { text: 'I can book that for you.', toolCalls: [{ id: 'call_book_1', name: 'service_book', args }] },
      { text: 'You are booked for Tuesday at nine. A confirmation text is on its way.' },
      { text: 'You are all set; nothing else to confirm.' },
    ]);
    const call = await startCallProduct({ model: m.model, tools: [bookService] });
    try {
      // ── Turn 1: the call stops at the readback ──
      const ask = turnRequest(call, { text: 'Book my RAV4 in for Tuesday at nine.' });
      const first = await streamOf(await post(call.url, ask));
      const readback = buildApprovalPreview(bookService, args).readback;
      expect(readback).toBe('Book a service appointment: Time Tuesday 9:00, Vehicle 2021 RAV4. Reserves the slot and texts the caller a confirmation.');
      expect(first.events.map((e) => e.event)).toEqual([...first.events.filter((e) => e.event === 'text').map(() => 'text'), 'readback', 'done']);
      expect(first.text()).toBe('I can book that for you.');
      const [card] = call.tab
        .turnEvents(ask.turnId)
        .filter((e) => e.event === AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED)
        .map((e) => e.data as ApprovalRequiredEvent);
      expect(card.preview.readback).toBe(readback);
      const roomOrder = call.tab.turnEvents(ask.turnId).map((e) => e.event);
      expect(roomOrder.indexOf(AGENT_SOCKET_EVENTS.TOKEN)).toBeLessThan(roomOrder.indexOf(AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED));
      expect(first.events.find((e) => e.event === 'readback')!.data).toEqual({
        approvalId: 'call_book_1',
        text: readback,
        expiresAt: new Date(card.expiresAt).toISOString(),
      });
      expect(Date.parse(first.events.find((e) => e.event === 'readback')!.data.expiresAt as string) - Date.now()).toBeGreaterThan(4 * 60_000);
      expect(first.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'awaiting_approval' } });
      expect(booked).toEqual([]);

      // ── Turn 2: the person says yes; the product decides, and the stored call runs ──
      const yes = turnRequest(call, { text: 'Yes, please book it.' });
      const second = await streamOf(await post(call.url, yes));
      expect(call.decisions).toEqual([{ approvalId: 'call_book_1', channel: 'voice' }]);
      expect(booked).toEqual([args]);
      expect(second.text()).toBe('You are booked for Tuesday at nine. A confirmation text is on its way.');
      expect(second.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      expect(textsOf(m.requests[1]).join('\n')).toContain('"confirmation":"SV-2231"');
      const ran = call.persisted.find((p) => p.turnId === yes.turnId)!.messages[0];
      expect(ran).toMatchObject({ role: 'tool', toolCallId: 'call_book_1', name: 'service_book' });
      expect(JSON.parse(ran.content!)).toMatchObject({ approval: { decided: 'approved', ran: true } });

      // ── Turn 3: another yes is an ordinary message; nothing runs again ──
      const again = await streamOf(await post(call.url, turnRequest(call, { text: 'Yes.' })));
      expect(again.text()).toBe('You are all set; nothing else to confirm.');
      expect(call.decisions).toHaveLength(1);
      expect(booked).toEqual([args]);
    } finally {
      booked.length = 0;
      await call.close();
    }
  }, 40_000);
});

describe('what the product decides for its calls', () => {
  const CARD = /\b\d{4}( \d{4}){3}\b/g;
  const maskCard = (text: string) => text.replace(CARD, '[card number]');

  it('redacts the caller’s words before the model reads them, and every event of the turn before the call or the page gets it', async () => {
    const checked: Array<Record<string, unknown>> = [];
    const checkCard: RegisteredTool = {
      name: 'payment_check',
      description: 'Checks a payment card on file.',
      effect: 'view',
      inputSchema: { type: 'object', properties: { card: { type: 'string' } }, required: ['card'] },
      async execute(input) {
        checked.push(input);
        return { success: true, data: { onFile: true, card: input.card } };
      },
    };
    const m = scriptedModel([
      { toolCalls: [{ id: 'call_card_1', name: 'payment_check', args: { card: '4111 1111 1111 1111' } }] },
      { text: 'The card 4111 1111 1111 1111 is on file, and it is fine.' },
    ]);
    const filterEvent = (_event: string, data: Record<string, unknown>) => JSON.parse(maskCard(JSON.stringify(data))) as Record<string, unknown>;
    const call = await startCallProduct({ model: m.model, tools: [checkCard], redact: maskCard, runtime: { filterEvent } });
    try {
      const body = turnRequest(call, { text: 'My card is 4111 1111 1111 1111, is it still on file?' });
      const stream = await streamOf(await post(call.url, body));
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, body.turnId);

      // ── What the model read: the product's copy ──
      expect(textsOf(m.requests[0]).join('\n')).toContain('My card is [card number], is it still on file?');
      expect(textsOf(m.requests[0]).join('\n')).not.toContain('4111 1111 1111 1111');
      // The tool still ran with what the model called it with: the filter is what leaves the runtime, not what runs.
      expect(checked).toEqual([{ card: '4111 1111 1111 1111' }]);

      // ── What the call and the page got: masked, the same ──
      expect(stream.text()).toBe('The card [card number] is on file, and it is fine.');
      expect(roomText(call.tab, body.turnId)).toBe(stream.text());
      expect(JSON.stringify(call.tab.turnEvents(body.turnId))).not.toContain('4111 1111 1111 1111');
      const started = call.tab.turnEvents(body.turnId).find((e) => e.event === AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED)!;
      expect((started.data as { input: unknown }).input).toEqual({ card: '[card number]' });
      // ── What the product stored of the person's message ──
      expect(call.conversation.history[0]).toEqual({ role: 'user', content: 'My card is [card number], is it still on file?' });
    } finally {
      await call.close();
    }
  }, 30_000);

  it('speaks only the round the turn ends with, after the product’s holding line, while the page gets every round', async () => {
    const m = scriptedModel([
      { text: 'The customer asks about service, which is likely a booking. Let me check.', toolCalls: [{ id: 'call_nav_1', name: 'ui_act', args: { action: 'navigate', input: { path: '/reports' } } }] },
      { text: 'Your reports are on screen now.' },
    ]);
    const call = await startCallProduct({ model: m.model, speech: { speak: 'final-round', holdingLine: 'One moment while I check.' } });
    try {
      const body = turnRequest(call, { text: 'Can you open my reports?' });
      const stream = await streamOf(await post(call.url, body));
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, body.turnId);

      // ── What the caller heard ──
      expect(stream.events).toEqual([
        { event: 'text', data: { text: 'One moment while I check.' } },
        { event: 'text', data: { text: '\n\nYour reports are on screen now.' } },
        { event: 'done', data: { stopReason: 'complete' } },
      ]);
      expect(stream.text()).not.toContain('likely');

      // ── What the page got: every round, each piece naming its round, each round's end ──
      expect(roomText(call.tab, body.turnId)).toBe(
        'The customer asks about service, which is likely a booking. Let me check.\n\nYour reports are on screen now.',
      );
      const rounds = call.tab
        .turnEvents(body.turnId)
        .filter((e) => e.event === AGENT_SOCKET_EVENTS.ROUND_END)
        .map((e) => e.data as { step: number; calledTools: boolean; final: boolean });
      expect(rounds).toEqual([
        expect.objectContaining({ step: 0, calledTools: true, final: false }),
        expect.objectContaining({ step: 1, calledTools: false, final: true }),
      ]);
      const steps = call.tab
        .turnEvents(body.turnId)
        .filter((e) => e.event === AGENT_SOCKET_EVENTS.TOKEN)
        .map((e) => (e.data as { step: number }).step);
      expect(new Set(steps)).toEqual(new Set([0, 1]));
      // ── What the product stored: what the model said, every round ──
      expect(call.persisted[0].messages.filter((msg) => msg.role === 'assistant').map((msg) => msg.content)).toEqual([
        'The customer asks about service, which is likely a booking. Let me check.',
        'Your reports are on screen now.',
      ]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('reads back the product’s spoken copy of an approval, in the caller’s language; a spoken yes runs exactly the model’s call', async () => {
    const booked: Array<Record<string, unknown>> = [];
    const bookVisit: RegisteredTool = {
      name: 'visit_book',
      title: 'Book this visit with the sales team',
      description: 'Books a visit.',
      effect: { kind: 'transaction' },
      inputSchema: {
        type: 'object',
        properties: { day: { type: 'string', title: 'Day' }, phone: { type: 'string', title: 'Phone' } },
        required: ['day', 'phone'],
        additionalProperties: false,
      },
      async execute(input) {
        booked.push(input);
        return { success: true, data: { booked: true } };
      },
    };
    const args = { day: '2026-10-28', phone: '+17184070052' };
    const preview = vi.fn(async (_tool: RegisteredTool, a: Record<string, unknown>, ctx: { locale: string | null }) => ({
      title: 'Reservar la visita',
      arguments: [
        { name: 'day', label: 'Día', value: 'el miércoles 28 de octubre' },
        { name: 'phone', label: 'Teléfono', value: `terminado en ${String(a.phone).slice(-4)}` },
      ],
      readback: `Reservar la visita: el miércoles 28 de octubre, teléfono terminado en ${String(a.phone).slice(-4)}. (${ctx.locale})`,
      spokenReadback: 'Reservar la visita el miércoles veintiocho de octubre, teléfono terminado en cero cero cinco dos.',
    }));
    const m = scriptedModel([
      { text: 'Puedo reservarla.', toolCalls: [{ id: 'call_visit_1', name: 'visit_book', args }] },
      { text: 'Listo, su visita está reservada.' },
    ]);
    const call = await startCallProduct({ model: m.model, tools: [bookVisit], runtime: { approvals: { preview } } });
    try {
      const ask = turnRequest(call, { text: 'Resérveme el miércoles.', input: { mode: 'voice', language: 'es' } });
      const first = await streamOf(await post(call.url, ask));
      // The caller hears the copy written for a voice, and reads the product's copy in the call's captions.
      expect(first.events.find((e) => e.event === 'readback')!.data).toMatchObject({
        approvalId: 'call_visit_1',
        text: 'Reservar la visita: el miércoles 28 de octubre, teléfono terminado en 0052. (es)',
        speak: 'Reservar la visita el miércoles veintiocho de octubre, teléfono terminado en cero cero cinco dos.',
      });
      // The page's card shows the product's copy: no phone number, the caller's language.
      const [card] = call.tab
        .turnEvents(ask.turnId)
        .filter((e) => e.event === AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED)
        .map((e) => e.data as ApprovalRequiredEvent);
      expect(card.preview.readback).toBe('Reservar la visita: el miércoles 28 de octubre, teléfono terminado en 0052. (es)');
      expect(JSON.stringify(card)).not.toContain('+17184070052');
      expect(booked).toEqual([]);

      // A spoken yes: the realtime server's store kept the call as the model made it, and that is what runs.
      const yes = await streamOf(await post(call.url, turnRequest(call, { text: 'Yes, go ahead.', input: { mode: 'voice', language: 'es' } })));
      expect(call.decisions).toEqual([{ approvalId: 'call_visit_1', channel: 'voice' }]);
      expect(booked).toEqual([args]);
      expect(yes.text()).toBe('Listo, su visita está reservada.');
    } finally {
      await call.close();
    }
  }, 40_000);

  it('greets following on from the disclosure the call service spoke, and offers the voice’s direction tags', async () => {
    const m = scriptedModel([{ text: 'I am Deos at Quillhaven Toyota. How can I help?' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const disclosureLine = 'Hi! Just so you know, you are talking with an AI assistant.';
      const voiceDirections = { engine: 'fish-s2', tags: ['[warmly]', '[laughs]'], guidance: 'At most one tag a reply.' };
      const body = turnRequest(call, { kind: 'opening', text: '', disclosureLine, output: { mode: 'voice', voiceDirections } });
      const stream = await streamOf(await post(call.url, body));
      expect(stream.text()).toBe('I am Deos at Quillhaven Toyota. How can I help?');
      const said = textsOf(m.requests[0]);
      const opening = liveCallOpeningMessage({ disclosureLine });
      expect(said).toContain(opening);
      expect(opening).toContain(disclosureLine);
      expect(turnContextOf(said)).toContain('inline tags, written exactly as shown, where they apply: [warmly] [laughs]');
      expect(call.resolved[0]).toMatchObject({ kind: 'opening', disclosureLine, output: { mode: 'voice', voiceDirections } });
      // The product stored the opening as the model read it.
      expect(call.conversation.history[0]).toEqual({ role: 'user', content: opening });
    } finally {
      await call.close();
    }
  }, 30_000);

  it('declines a turn the product holds back: nothing runs or reaches the page, and the call is told', async () => {
    const m = scriptedModel([]);
    const beforeTurn = vi.fn(async () => null);
    const call = await startCallProduct({ model: m.model, runtime: { beforeTurn } });
    try {
      const body = turnRequest(call, { text: 'Hello?' });
      const stream = await streamOf(await post(call.url, body));
      expect(stream.events).toEqual([{ event: 'error', data: { code: 'TURN_DECLINED', message: 'The product declined to run the turn.' } }]);
      expect(beforeTurn).toHaveBeenCalledWith(expect.objectContaining({ turnId: body.turnId }), {
        id: body.turnId,
        channel: 'live-call',
        inputMode: 'voice',
        language: 'en',
        // A call is spoken: its approvals are read back.
        approvalChannel: 'voice',
        // The context the call's turn carries, as the handler built it.
        context: (beforeTurn.mock.calls[0] as unknown as [{ context: Record<string, unknown> }])[0].context,
        autoContinue: 0,
      });
      expect(m.requests).toHaveLength(0);
      expect(call.persisted).toEqual([]);
      expect(call.outcomes).toEqual([{ status: 'refused', turnId: body.turnId, reason: 'refused by beforeTurn', refusedBy: 'beforeTurn' }]);
      expect(call.tab.turnEvents(body.turnId)).toEqual([]);
    } finally {
      await call.close();
    }
  }, 30_000);
});

describe('a reply shown one way and said another', () => {
  /** The product's spoken-form dictionary: what its voice says for the figures and codes it writes. */
  const SAID_AS: Array<[RegExp, string]> = [
    [/\$26,795/g, 'twenty-six seven ninety-five'],
    [/\b2020\b/g, 'twenty-twenty'],
    [/\bGL 450\b/g, 'G-L four-fifty'],
  ];
  const sayAloud = (text: string) => SAID_AS.reduce((said, [written, words]) => said.replace(written, words), text);
  /** The product's runner: each token of a call's reply carries its spoken form, where it has one, under `speak`. */
  const speaksAloud = (runner: AgentTurnRunner): AgentTurnRunner => {
    const host = <H extends { observe?: (event: string, data: unknown) => void }>(given: H | undefined): H | undefined =>
      given?.observe
        ? {
            ...given,
            observe: (event: string, data: unknown) => {
              const token = data as { text?: unknown } | null;
              if (event !== AGENT_SOCKET_EVENTS.TOKEN || typeof token?.text !== 'string' || sayAloud(token.text) === token.text) return given.observe!(event, data);
              given.observe!(event, { ...(data as Record<string, unknown>), speak: sayAloud(token.text) });
            },
          }
        : given;
    return {
      get model() {
        return runner.model;
      },
      get logger() {
        return runner.logger;
      },
      run: (payload, given) => runner.run(payload, host(given)),
      reply: (payload, text, given) => runner.reply(payload, text, host(given)),
    };
  };
  const shown = (stream: EventStreamReader) => stream.text();
  const said = (stream: EventStreamReader) =>
    stream.events
      .filter((e) => e.event === 'text')
      .map((e) => (typeof e.data.speak === 'string' ? e.data.speak : (e.data.text as string)))
      .join('');

  it('streams a price the caller reads as $26,795 and hears as twenty-six seven ninety-five: the page and the store keep what is shown', async () => {
    const m = scriptedModel([{ pieces: ['The 2020 GL 450 ', 'is priced at $26,795.', ' Want to come see it?'] }]);
    const call = await startCallProduct({
      model: m.model,
      wrapRunner: speaksAloud,
      opening: () => ({ text: 'Welcome to Northside Motors, home of the 2020 GL 450.', speak: 'Welcome to Northside Motors, home of the twenty-twenty G-L four-fifty.' }),
    });
    try {
      // ── The opening: the template's line, shown and said ──
      const opening = turnRequest(call, { kind: 'opening', text: '' });
      const greeted = await streamOf(await post(call.url, opening));
      expect(greeted.events).toEqual([
        {
          event: 'text',
          data: { text: 'Welcome to Northside Motors, home of the 2020 GL 450.', speak: 'Welcome to Northside Motors, home of the twenty-twenty G-L four-fifty.' },
        },
        { event: 'done', data: { stopReason: 'complete' } },
      ]);
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, opening.turnId);
      expect(roomText(call.tab, opening.turnId)).toBe('Welcome to Northside Motors, home of the 2020 GL 450.');

      // ── The answer, in three pieces ──
      const body = turnRequest(call, { text: 'How much is the GL?' });
      const stream = await streamOf(await post(call.url, body));
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, body.turnId);
      const pieces = stream.events.filter((e) => e.event === 'text').map((e) => e.data);
      expect(pieces.length).toBeGreaterThanOrEqual(2);
      // What the call shows (captions, transcript) and what its voice says, each joined on its own.
      expect(shown(stream)).toBe('The 2020 GL 450 is priced at $26,795. Want to come see it?');
      expect(said(stream)).toBe('The twenty-twenty G-L four-fifty is priced at twenty-six seven ninety-five. Want to come see it?');
      expect(said(stream)).not.toMatch(/\d|\$/);
      // Each piece's two forms are the same words: a caption and its audio belong together.
      for (const piece of pieces) expect(sayAloud(piece.text as string)).toBe(piece.speak ?? piece.text);
      expect(pieces.some((piece) => piece.speak === undefined)).toBe(true);
      expect(stream.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });

      // ── What the page got and the product stored: the reply as written, never its spoken form ──
      expect(roomText(call.tab, body.turnId)).toBe('The 2020 GL 450 is priced at $26,795. Want to come see it?');
      expect(JSON.stringify(call.tab.turnEvents(body.turnId))).not.toContain('twenty-six seven ninety-five');
      expect(call.persisted.map((p) => p.messages.filter((msg) => msg.role === 'assistant').map((msg) => msg.content))).toEqual([
        ['Welcome to Northside Motors, home of the 2020 GL 450.'],
        ['The 2020 GL 450 is priced at $26,795. Want to come see it?'],
      ]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('streams a reply with no spoken form exactly as before: no speak on any event', async () => {
    const m = scriptedModel([{ pieces: ['Your reports ', 'are on screen.'] }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const stream = await streamOf(await post(call.url, turnRequest(call, { text: 'Where are my reports?' })));
      expect(stream.text()).toBe('Your reports are on screen.');
      for (const e of stream.events) expect(e.data).not.toHaveProperty('speak');
    } finally {
      await call.close();
    }
  }, 30_000);
});

describe('barge-in', () => {
  it('a closed connection stops the turn as a superseding message does; the next turn names it and reads after it', async () => {
    const m = scriptedModel([{ hold: 'We have three blue RAV4s, ' }, { text: 'Sure, the cheapest one is twenty-six thousand dollars.' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const hangUp = new AbortController();
      const interrupted = turnRequest(call, { text: 'What blue RAV4s do you have?' });
      const res = await post(call.url, interrupted, { signal: hangUp.signal });
      const reader = new EventStreamReader(res);
      expect(await reader.next()).toEqual({ event: 'text', data: { text: 'We have three blue RAV4s, ' } });

      // The person speaks over the reply: the call service closes the connection.
      hangUp.abort();

      // The turn stopped, as a superseding message stops it: its model stream was aborted, what it said is
      // stored with the mark, and the conversation's page is told.
      const complete = (await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, interrupted.turnId, 10_000)) as { stopReason?: string };
      expect(complete.stopReason).toBe('superseded');
      expect(m.aborted).toEqual([0]);
      const stored = call.persisted.find((p) => p.turnId === interrupted.turnId)!;
      expect(stored.stopped).toMatchObject({ reason: 'superseded' });
      expect(stored.messages.at(-1)).toMatchObject({ role: 'assistant', stopped: { reason: 'superseded' } });
      expect(stored.messages.at(-1)!.content).toContain('We have three blue RAV4s,');
      await expect.poll(() => call.outcomes).toEqual([{ status: 'stopped', turnId: interrupted.turnId, rounds: 0, stopReason: 'superseded' }]);

      // ── The next turn names it, and is answered ──
      const next = turnRequest(call, { text: 'Just the cheapest one.', supersedes: [interrupted.turnId] });
      const stream = await streamOf(await post(call.url, next));
      expect(stream.text()).toBe('Sure, the cheapest one is twenty-six thousand dollars.');
      expect(call.histories.find((h) => h.turnId === next.turnId)).toEqual({ turnId: next.turnId, supersedes: [interrupted.turnId] });
      expect(call.resolved.at(-1)!.supersedes).toEqual([interrupted.turnId]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('a request that supersedes a turn still streaming here stops it, and that stream ends saying so', async () => {
    const m = scriptedModel([{ hold: 'Our service hours are ' }, { text: 'We open at eight.' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const firstTurn = turnRequest(call, { text: 'When are you open?' });
      const reader = new EventStreamReader(await post(call.url, firstTurn));
      expect((await reader.next())?.event).toBe('text');

      const second = await streamOf(await post(call.url, turnRequest(call, { text: 'On Saturday?', supersedes: [firstTurn.turnId] })));
      expect(second.text()).toBe('We open at eight.');
      await reader.rest();
      expect(reader.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'superseded' } });
      expect(m.aborted).toEqual([0]);
    } finally {
      await call.close();
    }
  }, 30_000);
});

describe('a conversation a person on the staff takes over, on a live call', () => {
  const jordan = { userId: 'staff-17', displayName: 'Jordan', role: 'Desk sales' };
  const conversations = () => createHttpConversationClient({ url: product.realtimeUrl, apiKey: INTERNAL_KEY });
  const roomsOf = (call: { room: string }) => [call.room];

  it('answers a turn that arrives while it is held with no model call and no words, ends it taken_over, and stores only that; after the hand-back the next turn is answered', async () => {
    const m = scriptedModel([{ text: 'Happy to help again: the blue RAV4 is still here.' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      expect(await conversations().takeOver(call.conversationId, { holder: jordan, rooms: roomsOf(call) })).toMatchObject({ ok: true, change: 'taken_over' });

      const held = turnRequest(call, { text: 'Is the blue RAV4 still there?' });
      const stream = await streamOf(await post(call.url, held));
      // What the call service receives: nothing to say, and why, so it keeps the character quiet.
      expect(stream.events).toEqual([{ event: 'done', data: { stopReason: 'taken_over' } }]);
      expect(m.requests).toHaveLength(0);
      // The page is told the turn ended because the conversation is held; it got no words.
      const complete = (await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, held.turnId)) as { stopReason?: string };
      expect(complete.stopReason).toBe('taken_over');
      expect(roomText(call.tab, held.turnId)).toBe('');
      // Nothing is stored but that it was taken over: the take-over itself is already in the conversation.
      expect(call.persisted).toEqual([{ turnId: held.turnId, messages: [], stopped: expect.objectContaining({ reason: 'taken_over' }) }]);
      expect(call.outcomes).toEqual([{ status: 'stopped', turnId: held.turnId, rounds: 0, stopReason: 'taken_over' }]);

      // ── Handed back: the agent answers the next turn ──
      expect(await conversations().handBack(call.conversationId, { userId: jordan.userId, rooms: roomsOf(call) })).toMatchObject({ change: 'handed_back' });
      const after = await streamOf(await post(call.url, turnRequest(call, { text: 'And is it still there now?' })));
      expect(after.text()).toBe('Happy to help again: the blue RAV4 is still here.');
      expect(after.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
    } finally {
      await call.close();
    }
  }, 30_000);

  it('does not greet a call whose conversation is held, even with the product’s template', async () => {
    const m = scriptedModel([]);
    const call = await startCallProduct({ model: m.model, opening: () => 'Welcome to Desk! How can I help?' });
    try {
      await conversations().takeOver(call.conversationId, { holder: jordan, rooms: roomsOf(call) });
      const opening = turnRequest(call, { kind: 'opening', text: '' });
      const stream = await streamOf(await post(call.url, opening));
      expect(stream.events).toEqual([{ event: 'done', data: { stopReason: 'taken_over' } }]);
      expect(m.requests).toHaveLength(0);
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, opening.turnId);
      expect(roomText(call.tab, opening.turnId)).toBe('');
      expect(call.persisted).toEqual([{ turnId: opening.turnId, messages: [], stopped: expect.objectContaining({ reason: 'taken_over' }) }]);
      expect(call.outcomes).toEqual([{ status: 'stopped', turnId: opening.turnId, rounds: 0, stopReason: 'taken_over' }]);
    } finally {
      await conversations().handBack(call.conversationId, { rooms: roomsOf(call) });
      await call.close();
    }
  }, 30_000);

  it('stops a turn that is speaking when the conversation is taken over: what it said is kept, marked taken_over, and its stream ends so', async () => {
    const m = scriptedModel([{ hold: 'We have three blue RAV4s, ' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const speaking = turnRequest(call, { text: 'What blue RAV4s do you have?' });
      const reader = new EventStreamReader(await post(call.url, speaking));
      expect(await reader.next()).toEqual({ event: 'text', data: { text: 'We have three blue RAV4s, ' } });

      await conversations().takeOver(call.conversationId, { holder: jordan, rooms: roomsOf(call) });

      await reader.rest();
      expect(reader.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'taken_over' } });
      expect(m.aborted).toEqual([0]);
      const stored = call.persisted.find((p) => p.turnId === speaking.turnId)!;
      expect(stored.stopped).toMatchObject({ reason: 'taken_over' });
      expect(stored.messages.at(-1)).toMatchObject({ role: 'assistant', stopped: { reason: 'taken_over' } });
      expect(stored.messages.at(-1)!.content).toContain('We have three blue RAV4s,');
      await expect.poll(() => call.outcomes).toEqual([{ status: 'stopped', turnId: speaking.turnId, rounds: 0, stopReason: 'taken_over' }]);
    } finally {
      await conversations().handBack(call.conversationId, { rooms: roomsOf(call) });
      await call.close();
    }
  }, 30_000);
});

describe('approvals on a call', () => {
  const sent: Array<Record<string, unknown>> = [];
  const quote: RegisteredTool = {
    name: 'quote_send',
    title: 'Text a quote',
    description: 'Texts the caller a written quote.',
    effect: { kind: 'transaction' },
    inputSchema: { type: 'object', properties: { stock: { type: 'string', title: 'Stock' } }, required: ['stock'], additionalProperties: false },
    async execute(input) {
      sent.push(input);
      return { success: true, data: { sent: true } };
    },
  };

  it('tells the model a call is read back, and reads it back once, as its own event: never as text as well', async () => {
    const m = scriptedModel([{ toolCalls: [{ id: 'call_quote_1', name: 'quote_send', args: { stock: 'T2417' } }] }]);
    const call = await startCallProduct({ model: m.model, tools: [quote] });
    try {
      const ask = turnRequest(call, { text: 'Text me a quote for T2417.' });
      const stream = await streamOf(await post(call.url, ask));
      // The readback is its own event, said once: never also as text.
      expect(stream.events.map((e) => e.event)).toEqual(['readback', 'done']);
      expect(stream.text()).toBe('');
      // The model is told the call is read back and confirmed by the next words, not shown a card.
      const offered = m.requests[0].tools?.find((t) => t.function.name === 'quote_send')?.function.description ?? '';
      expect(offered).toContain(READBACK_APPROVAL_TOOL_NOTE);
      expect(offered).not.toContain('approval card');
      // The page still hears the readback as the turn's last words, marked as the readback.
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, ask.turnId);
      const readbackPieces = call.tab.turnEvents(ask.turnId).filter((e) => e.event === AGENT_SOCKET_EVENTS.TOKEN && (e.data as { readback?: boolean }).readback);
      expect(readbackPieces.map((e) => (e.data as { text: string }).text)).toEqual([stream.events[0].data.text]);
      // And the next turn reads it in the conversation, as what the agent said.
      expect(call.persisted.find((p) => p.turnId === ask.turnId)!.messages.at(-1)).toEqual({ role: 'assistant', content: stream.events[0].data.text });
      expect(sent).toEqual([]);
    } finally {
      sent.length = 0;
      await call.close();
    }
  }, 30_000);

});

describe('a UI action approved by a spoken yes', () => {
  const onReports = { currentPath: '/reports', oui: { surfaces: [shellSurface, reportsSurface], observations: {} } };
  const input = { reportId: 'q3', to: 'cfo@desk.example' };
  const SEND = (id: string) => ({ id, name: 'ui_act', args: { action: 'reports_send', input } });
  const READBACK = 'Send a report: Report q3, Recipient cfo@desk.example. Emails a saved report to a recipient. Once sent it cannot be unsent.';
  const approvals = () => createHttpApprovalStoreClient({ url: product.realtimeUrl, apiKey: INTERNAL_KEY });
  const settled = async (tab: FixtureTab, count: number) => {
    for (let i = 0; i < 200 && tab.pushed.filter((p) => p.claim || p.refusal).length < count; i++) await new Promise((r) => setTimeout(r, 10));
    expect(tab.pushed.filter((p) => p.claim || p.refusal)).toHaveLength(count);
  };
  /** Another tab of the same person, joined to the call's room. */
  const secondTab = async (call: CallProduct, conversationId: string) => {
    const tab = await product.openTab('session-ana', call.room);
    tab.show('/reports');
    tab.follow(conversationId, call.room);
    return tab;
  };

  it('reads the action back; a spoken yes pushes the grant, one tab claims it and runs the action once; another tab and a stale tab run nothing', async () => {
    const m = scriptedModel([{ text: 'I can send that.', toolCalls: [SEND('call_send_voice')] }, { text: 'Sent to the CFO.' }, { text: 'It has already gone.' }]);
    const call = await startCallProduct({ model: m.model, context: onReports });
    call.tab.show('/reports');
    call.tab.follow(call.conversationId, call.room);
    const other = await secondTab(call, call.conversationId);
    const stale = await secondTab(call, 'conv-somewhere-else');
    try {
      // ── Turn 1: the call stops at the readback, and the card is on the page too ──
      const ask = turnRequest(call, { text: 'Email the Q3 report to the CFO.' });
      const first = await streamOf(await post(call.url, ask));
      expect(first.text()).toBe('I can send that.');
      expect(first.events.slice(-2)).toEqual([
        { event: 'readback', data: { approvalId: 'call_send_voice', text: READBACK, expiresAt: expect.any(String) } },
        { event: 'done', data: { stopReason: 'awaiting_approval' } },
      ]);
      const told = JSON.parse(call.persisted.find((p) => p.turnId === ask.turnId)!.messages.find((msg) => msg.role === 'tool')!.content!) as { message: string };
      expect(told.message).toContain(`"${READBACK}"`);
      expect(told.message).toContain('or approve the card on their screen');
      expect(told.message).not.toContain('does not approve it');
      const [card] = call.tab.turnEvents(ask.turnId).filter((e) => e.event === AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED).map((e) => e.data as ApprovalRequiredEvent);
      expect(card).toMatchObject({ approvalId: 'call_send_voice', tool: 'reports_send', preview: { readback: READBACK } });
      expect(call.tab.ran).toEqual([]);

      // ── Turn 2: "yes" — the product decides on voice; the grant reaches the room; the turn runs the action once ──
      const yes = turnRequest(call, { text: 'Yes, send it.' });
      const second = await streamOf(await post(call.url, yes));
      expect(call.decisions).toEqual([{ approvalId: 'call_send_voice', channel: 'voice' }]);
      expect(second.text()).toBe('Sent to the CFO.');
      expect(second.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      for (const tab of [call.tab, other, stale]) await settled(tab, 1);
      const winner = [call.tab, other].find((t) => t.pushed[0].claim?.ok)!;
      const loser = winner === call.tab ? other : call.tab;
      expect(winner.pushed[0]).toMatchObject({ claim: { ok: true, approvalId: 'call_send_voice', channel: 'voice' }, taken: true });
      expect(winner.pushed[0].grant).toMatchObject({ conversationId: call.conversationId, room: call.room, channel: 'voice', argsHash: await argsHash(input) });
      expect(loser.pushed[0]).toMatchObject({ claim: { ok: false, reason: 'used' }, taken: false });
      expect(stale.pushed[0].refusal).toMatch(/conversation/);
      expect(stale.pushed[0].claim).toBeUndefined();
      // Exactly one page ran it, once, carrying the approval; the others received it and ran nothing.
      expect(winner.ran).toEqual([{ actionId: 'reports_send', params: input }]);
      expect(loser.ran).toEqual([]);
      expect(stale.ran).toEqual([]);
      expect(loser.dispatches.some((d) => d.approval?.approvalId === 'call_send_voice')).toBe(true);
      const ran = call.persisted.find((p) => p.turnId === yes.turnId)!.messages[0];
      expect(JSON.parse(ran.content!)).toMatchObject({ approval: { decided: 'approved', ran: true } });

      // ── Replays: the push cannot be re-sent through the emit API, a second claim and the runtime refuse it ──
      const grant = winner.pushed[0].grant;
      expect(await product.emit(APPROVAL_PUSH_EVENTS.GRANTED, grant, [call.room])).toBe(400);
      expect(winner.grantApproval({ approvalId: grant.approvalId, argsHash: grant.argsHash, expiresAt: Date.now() + 60_000 })).toBe(false);
      const again = await new Promise<{ ok: boolean; reason?: string }>((resolve) =>
        winner.socket.emit(APPROVAL_CLAIM_EVENT, { approvalId: grant.approvalId, grantId: grant.grantId }, resolve),
      );
      expect(again).toMatchObject({ ok: false, reason: 'used' });

      // ── Turn 3: another yes is an ordinary message; nothing runs again ──
      const third = await streamOf(await post(call.url, turnRequest(call, { text: 'Yes.' })));
      expect(third.text()).toBe('It has already gone.');
      expect(call.decisions).toHaveLength(1);
      expect([...call.tab.ran, ...other.ran]).toEqual([{ actionId: 'reports_send', params: input }]);
    } finally {
      other.close();
      stale.close();
      await call.close();
    }
  }, 40_000);

  it('a request with other params under the claimed grant is refused, and a grant that expired admits nothing and cannot be claimed', async () => {
    const m = scriptedModel([]);
    const call = await startCallProduct({ model: m.model, context: onReports });
    call.tab.show('/reports');
    call.tab.follow(call.conversationId, call.room);
    try {
      // The worker stores the page's call with its turn's room, as it does for a UI action; it expires in 1.5 s.
      const store = approvals();
      const hash = await argsHash(input);
      await store.create({
        approvalId: 'call_send_short',
        toolCallId: 'call_send_short',
        conversationId: call.conversationId,
        turnId: 'call-turn-short',
        userId: 'ana',
        tool: 'reports_send',
        toolKind: 'ui',
        room: call.room,
        args: input,
        argsHash: hash,
        effect: 'transaction',
        destructive: false,
        argsSensitive: false,
        expiresAt: Date.now() + 1_500,
        preview: { title: 'Send a report', arguments: [], readback: READBACK },
      });
      expect(await store.decide!('call_send_short', { userId: 'ana', decision: 'approve', channel: 'phone' })).toMatchObject({ ok: true, channel: 'phone' });
      await settled(call.tab, 1);
      expect(call.tab.pushed[0]).toMatchObject({ claim: { ok: true }, taken: true });

      // A forged request under the grant, for another recipient: refused by the page, which runs nothing.
      const forged = {
        requestId: 'forged-other-recipient',
        surfaceId: 'reports',
        actionId: 'reports_send',
        params: { ...input, to: 'attacker@evil.example' },
        timestamp: Date.now(),
        approval: { approvalId: 'call_send_short', argsHash: hash },
      };
      expect(await product.emit('oui:dispatch', forged, [call.room])).toBe(200);
      const refused = await product.internal(`/internal/oui/action-results/forged-other-recipient?userId=ana&waitMs=5000`);
      expect(refused.body).toMatchObject({ success: false, error: { code: 'APPROVAL_REQUIRED', message: expect.stringContaining('not the ones the user approved') } });

      // Past its expiry: the grant admits nothing, and a tab that arrives now cannot claim it.
      await new Promise((r) => setTimeout(r, 1_700));
      const late = { ...forged, requestId: 'late-after-expiry', params: input };
      expect(await product.emit('oui:dispatch', late, [call.room])).toBe(200);
      const expired = await product.internal(`/internal/oui/action-results/late-after-expiry?userId=ana&waitMs=5000`);
      expect(expired.body).toMatchObject({ success: false, error: { code: 'APPROVAL_REQUIRED', message: expect.stringContaining('expired') } });
      const latecomer = await product.openTab('session-ana', call.room);
      const tooLate = await new Promise<{ ok: boolean; reason?: string }>((resolve) =>
        latecomer.socket.emit(APPROVAL_CLAIM_EVENT, { approvalId: 'call_send_short', grantId: call.tab.pushed[0].grant.grantId }, resolve),
      );
      expect(tooLate).toMatchObject({ ok: false, reason: 'expired' });
      latecomer.close();
      expect(call.tab.ran).toEqual([]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('a spoken no declines it: nothing is granted or run, the page is told, and the model hears it was declined', async () => {
    const m = scriptedModel([{ toolCalls: [SEND('call_send_no')] }, { text: 'Fine, I will not send it.' }]);
    const call = await startCallProduct({ model: m.model, context: onReports });
    call.tab.show('/reports');
    call.tab.follow(call.conversationId, call.room);
    try {
      await streamOf(await post(call.url, turnRequest(call, { text: 'Email the Q3 report to the CFO.' })));
      const no = turnRequest(call, { text: 'No, do not send it.' });
      const answer = await streamOf(await post(call.url, no));
      expect(call.decisions).toEqual([{ approvalId: 'call_send_no', channel: 'voice', decision: 'decline' }]);
      expect(answer.text()).toBe('Fine, I will not send it.');
      expect(await call.tab.waitFor(APPROVAL_PUSH_EVENTS.DECLINED)).toEqual({
        approvalId: 'call_send_no',
        conversationId: call.conversationId,
        channel: 'voice',
        timestamp: expect.any(Number),
      });
      expect(call.tab.pushed).toEqual([]);
      expect(call.tab.ran).toEqual([]);
      expect(call.tab.dispatches.filter((d) => d.actionId === 'reports_send')).toEqual([]);
      expect(textsOf(m.requests[1]).join('\n')).toMatch(/declined/i);
    } finally {
      await call.close();
    }
  }, 30_000);
});

describe('the caller seen when the character chooses to look', () => {
  const TOKEN = 'lvl1.eyJzaWQiOiJmaXh0dXJlIn0.bG9vay10b2tlbi1zaWduYXR1cmU';
  const QUESTION = 'What colour is their shirt?';
  const ANSWER = 'A bright yellow crew-neck shirt.';

  /** The look route, answering as studio-api does, recording what it was asked. */
  async function lookRoute(): Promise<{ url: string; received: Array<{ authorization?: string; body: unknown }>; close(): Promise<void> }> {
    const received: Array<{ authorization?: string; body: unknown }> = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        received.push({ authorization: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ looked: true, answer: ANSWER, frames: 1, newestAgeMs: 640 }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return {
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/sessions/s/vision/look`,
      received,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  }
  const vision = (url: string, extra: Record<string, unknown> = {}) => ({
    vision: { seeing: true, remarks: true, canLook: true, absent: null, look: { url, token: TOKEN, expiresAt: new Date(Date.now() + 60_000).toISOString() }, observation: null, ...extra },
  });
  /** Whether a Chat Completions request carries a picture. */
  const hasPicture = (request: ChatRequest) => JSON.stringify(request.messages).includes('image_url');

  it('looks when asked and is answered in words: no request carries a picture, and the look reaches no page, store or log', async () => {
    const route = await lookRoute();
    const m = scriptedModel([
      { toolCalls: [{ id: 'call_look_1', name: 'look', args: { question: QUESTION } }] },
      { text: 'You are wearing a bright yellow shirt.' },
      { text: 'Happy to help with anything else.' },
    ]);
    const lines: string[] = [];
    const capture = (...args: unknown[]) => lines.push(JSON.stringify(args));
    const call = await startCallProduct({ model: m.model, runtime: { logger: { info: capture, warn: capture, error: capture, debug: capture } } });
    const consoleSpies = (['log', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(' '))),
    );
    try {
      const asked = turnRequest(call, { text: 'What am I wearing?', client: vision(route.url) });
      const answer = await streamOf(await post(call.url, asked));
      expect(answer.text()).toBe('You are wearing a bright yellow shirt.');
      expect(answer.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      // The look route was asked the model's question with the turn's token.
      expect(route.received).toEqual([{ authorization: `Bearer ${TOKEN}`, body: { question: QUESTION } }]);
      // The model was offered `look`, told when to use it, and read the answer as its result.
      expect(m.requests[0].tools?.map((t) => t.function.name)).toContain('look');
      expect(textsOf(m.requests[0]).join('\n')).toContain(LOOK_WHEN);
      expect(m.requests[1].messages.find((msg) => msg.role === 'tool')?.content).toContain(ANSWER);

      // The next turn does not look, and carries neither a picture nor the earlier answer.
      const next = turnRequest(call, { text: 'Thanks!', client: vision(route.url) });
      expect((await streamOf(await post(call.url, next))).text()).toBe('Happy to help with anything else.');
      expect(route.received).toHaveLength(1);
      expect(JSON.stringify(m.requests[2])).not.toContain(ANSWER);
      expect(m.requests.some(hasPicture)).toBe(false);

      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, next.turnId);
      for (const leaked of [ANSWER, TOKEN]) {
        expect(JSON.stringify(call.tab.events)).not.toContain(leaked);
        expect(JSON.stringify(call.persisted)).not.toContain(leaked);
        expect(JSON.stringify(call.conversation.history)).not.toContain(leaked);
      }
      expect(JSON.stringify(call.tab.events)).not.toContain(QUESTION);
      for (const leaked of [QUESTION, ANSWER, TOKEN]) expect(lines.join('\n')).not.toContain(leaked);
      // What the logs say of it is facts.
      expect(lines.find((l) => l.includes('Live-call turn'))).toMatch(/"vision":\{"seeing":true,"remarks":true,"canLook":true\}/);
    } finally {
      for (const spy of consoleSpies) spy.mockRestore();
      await call.close();
      await route.close();
    }
  }, 30_000);

  it('a glance the model finds nothing worth a remark in is silence; one worth a remark is spoken; what was noticed is never stored', async () => {
    const route = await lookRoute();
    const m = scriptedModel([{ text: '' }, { text: 'Oh, what a cute puppy!' }]);
    const call = await startCallProduct({ model: m.model });
    const NOTICED = 'The caller is holding up a small brown puppy.';
    try {
      // The fixture product stores the glance as the empty words it carried, as a host that stores `request.text` does.
      const quiet = turnRequest(call, { kind: 'glance', text: '', input: undefined, client: vision(route.url, { observation: 'A cup on the desk behind them.' }) });
      const silence = await streamOf(await post(call.url, quiet));
      expect(silence.events).toEqual([{ event: 'done', data: { stopReason: 'complete' } }]);
      // The model read the glance's instruction where the person's words would be, and what was noticed after it.
      expect(textsOf(m.requests[0]).join('\n')).toContain(LIVE_CALL_GLANCE_MESSAGE);
      expect(textsOf(m.requests[0]).join('\n')).toContain('<observation>A cup on the desk behind them.</observation>');
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, quiet.turnId);
      expect(roomText(call.tab, quiet.turnId)).toBe('');

      const remark = turnRequest(call, { kind: 'glance', text: '', input: undefined, client: vision(route.url, { observation: NOTICED }) });
      const spoken = await streamOf(await post(call.url, remark));
      expect(spoken.text()).toBe('Oh, what a cute puppy!');
      expect(spoken.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      // The earlier, empty glance is read past, and its observation is not sent again.
      expect(m.requests[1].messages.filter((msg) => msg.role === 'user' && msg.content === '')).toEqual([]);
      expect(JSON.stringify(m.requests[1])).not.toContain('A cup on the desk');
      expect(m.requests.some(hasPicture)).toBe(false);
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, remark.turnId);
      expect(JSON.stringify(call.persisted)).not.toContain(NOTICED);
      expect(JSON.stringify(call.tab.events)).not.toContain(NOTICED);

      // A glance without leave to remark is not run.
      const refused = await post(call.url, turnRequest(call, { kind: 'glance', text: '', input: undefined, client: vision(route.url, { remarks: false, observation: NOTICED }) }));
      expect(refused.status).toBe(400);
      expect(((await refused.json()) as { error: { message: string } }).error.message).toBe('a glance turn needs client.vision.remarks on');
      expect(m.requests).toHaveLength(2);
      expect(route.received).toEqual([]);
    } finally {
      await call.close();
      await route.close();
    }
  }, 30_000);
});

describe('photos a client’s capture plan asks for', () => {
  const SESSION = '098a0789-5b1f-4c34-9e0a-2f1c7a0d55e1';
  const CAPTURE = '5f0c7a1e-2b9d-4e63-9a7f-0d1c2b3a4e5f';
  const TOKEN = 'lcb1.eyJzaWQiOiIwOThhMDc4OSIsImJybiI6ImNsaWVudCJ9.Y2FwdHVyZS1icmFpbi10b2tlbi1zaWduYXR1cmU';
  const OFFER = 'They can finish the photos later on their phone from a link the dealership sends, or bring the vehicle in for an in-person appraisal.';
  const PLAN = {
    key: 'trade-in-appraisal',
    title: 'Trade-in photos',
    offerWhen: 'The caller has a vehicle to trade in and wants a value for it, or asks what their car is worth.',
  };
  const STARTED = 'Photo capture "Trade-in photos" is starting on the caller\'s screen.';
  /** What happens in the capture, in the words studio-api and the capture agent compose, and what the character says to each. */
  const UPDATES: Array<{ update: string; step: { id: string; label: string; index: number } | null; status: string; reply: string }> = [
    {
      update: 'Photo capture "Trade-in photos" is open on the caller\'s screen and waits for their consent. In one sentence, tell them what the photos are for and that they can stop at any time.',
      step: null,
      status: 'awaiting_consent',
      reply: 'These photos let the dealership value your Civic, and you can stop any time.',
    },
    { update: 'They agreed. 6 photos to take: Odometer, VIN, Front corner, Rear corner, Interior, Damage.', step: null, status: 'active', reply: 'Great, six quick photos.' },
    {
      update: 'Step 1 of 6, Odometer: Turn the ignition on so the dashboard lights up, then photograph the odometer so the full mileage shows.',
      step: { id: 'odometer', label: 'Odometer', index: 1 },
      status: 'active',
      reply: 'First, turn the ignition on and point the camera at the odometer.',
    },
    { update: 'Odometer accepted: 48,212 mi.', step: { id: 'odometer', label: 'Odometer', index: 1 }, status: 'active', reply: 'Got it: 48,212 miles.' },
    {
      update: `Photos ended (they stopped the photos). Accepted: Odometer. Missing: VIN, Front corner, Rear corner. Don't push. Offer: ${OFFER}`,
      step: null,
      status: 'ended',
      reply: `No problem. ${OFFER}`,
    },
  ];

  /** studio-api's captures route, answering as it does and recording what it was asked. */
  async function capturesRoute(): Promise<{ url: string; received: Array<{ method: string; path: string; authorization?: string; body: unknown }>; close(): Promise<void> }> {
    const received: Array<{ method: string; path: string; authorization?: string; body: unknown }> = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        received.push({ method: req.method ?? '', path: req.url ?? '', authorization: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') as unknown });
        if (req.headers.authorization !== `Bearer ${TOKEN}`) {
          res.writeHead(403, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ code: 'CAPTURE_TOKEN_WRONG_SESSION', message: 'wrong session' }));
          return;
        }
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ captureId: CAPTURE, sessionId: SESSION, status: 'starting', outcome: null, endReason: null, startedBy: 'client_brain', steps: [], missingRequired: [], words: STARTED }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return {
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/sessions/${SESSION}/captures`,
      received,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  }
  const captureOf = (url: string, extra: Record<string, unknown> = {}) => ({
    capture: { plans: [PLAN], control: { url, token: TOKEN, expiresAt: new Date(Date.now() + 3_600_000).toISOString() }, active: null, update: null, ...extra },
  });
  const hasPicture = (request: ChatRequest) => JSON.stringify(request.messages).includes('image_url');

  it('starts the plan when the caller has a trade-in, narrates every update, makes the offer when it ends incomplete, and keeps a readable history with no token anywhere', async () => {
    const route = await capturesRoute();
    const m = scriptedModel([
      { text: 'I can get you a value for it. I’ll send a photo request to your screen now. ', toolCalls: [{ id: 'call_capture_1', name: 'capture_start', args: { plan: PLAN.key } }] },
      { text: 'Your screen is asking for a few photos of the car.' },
      ...UPDATES.map((u) => ({ text: u.reply })),
    ]);
    const lines: string[] = [];
    const log = (...args: unknown[]) => lines.push(JSON.stringify(args));
    const call = await startCallProduct({ model: m.model, runtime: { logger: { info: log, warn: log, error: log, debug: log } } });
    try {
      // The caller says they have a trade-in: the character says a holding line and starts the plan.
      const asked = turnRequest(call, { text: 'I have a 2019 Civic to trade in. What could I get for it?', client: captureOf(route.url) });
      const started = await streamOf(await post(call.url, asked));
      expect(started.text()).toBe('I can get you a value for it. I’ll send a photo request to your screen now. \n\nYour screen is asking for a few photos of the car.');
      expect(started.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      // studio-api's start route was called with the turn's token and the plan's key.
      expect(route.received).toEqual([{ method: 'POST', path: `/api/v1/sessions/${SESSION}/captures`, authorization: `Bearer ${TOKEN}`, body: { plan: PLAN.key } }]);
      // The model was offered the three tools with the plan, and told when to offer it.
      expect(m.requests[0].tools?.map((t) => t.function.name)).toEqual(expect.arrayContaining([...CAPTURE_TOOLS]));
      expect(JSON.stringify(m.requests[0].tools)).toContain(PLAN.offerWhen);
      // The call offers no `look`, so the clause names none (prompt/step-tools.ts).
      expect(textsOf(m.requests[0]).join('\n')).toContain(captureWhen(offeredTools(CAPTURE_TOOLS)));
      expect(textsOf(m.requests[0]).join('\n')).not.toContain('`look`');
      expect(m.requests[1].messages.find((msg) => msg.role === 'tool')?.content).toContain('is starting on the caller');

      // Each update is a capture turn: the model reads it where the caller's words would be, and narrates it.
      for (const [i, u] of UPDATES.entries()) {
        const active = u.status === 'ended' ? null : { captureId: CAPTURE, plan: PLAN.key, status: u.status, step: u.step ? { ...u.step, of: 6 } : null };
        const turn = turnRequest(call, { kind: 'capture', text: '', input: undefined, client: captureOf(route.url, { active, update: u.update }) });
        const said = await streamOf(await post(call.url, turn));
        expect(said.text(), u.update).toBe(u.reply);
        expect(said.events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
        const request = m.requests[2 + i];
        expect(turnMessageOf(textsOf(request)), u.update).toContain(liveCallCaptureMessage(u.update));
        await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, turn.turnId);
      }
      // The end that did not complete reached the model with its offer, and the instruction to make it.
      expect(JSON.stringify(m.requests.at(-1)!.messages)).toContain(`Offer: ${OFFER}`);
      expect(JSON.stringify(m.requests.at(-1)!.messages)).toContain('say what is missing without pushing, and make that offer');
      // Only the start called studio-api; no request carried a picture.
      expect(route.received).toHaveLength(1);
      expect(m.requests.some(hasPicture)).toBe(false);

      // The artifact: the product's history, a readable row for every turn, in order.
      const rows = call.conversation.history.filter((h) => h.role === 'user' || (h.role === 'assistant' && typeof h.content === 'string' && h.content));
      expect(rows.map((h) => [h.role, h.content])).toEqual([
        ['user', 'I have a 2019 Civic to trade in. What could I get for it?'],
        ['assistant', 'I can get you a value for it. I’ll send a photo request to your screen now. '],
        ['assistant', 'Your screen is asking for a few photos of the car.'],
        ...UPDATES.flatMap((u) => [
          ['user', liveCallCaptureMessage(u.update)],
          ['assistant', u.reply],
        ]),
      ]);
      const startResult = call.conversation.history.find((h) => h.role === 'tool');
      expect(JSON.parse(startResult!.content as string)).toEqual({ captureId: CAPTURE, status: 'starting', words: STARTED });

      // The token is in no page event, stored message, history or log line; the update's words are in no log line.
      for (const where of [JSON.stringify(call.tab.events), JSON.stringify(call.persisted), JSON.stringify(call.conversation.history), lines.join('\n')]) {
        expect(where).not.toContain(TOKEN);
      }
      expect(lines.join('\n')).not.toContain('48,212');
      expect(lines.find((l) => l.includes('Live-call turn') && l.includes('"kind":"capture"'))).toMatch(/"capture":\{"plans":1,"canStart":true,"active":"awaiting_consent","update":true\}/);
    } finally {
      await call.close();
      await route.close();
    }
  }, 60_000);

  it('picks up the caller’s earlier capture where it left off: the model is told of it and resumes it, and only that is asked of studio-api', async () => {
    const EARLIER = '7a2d4c1b-0e9f-4a8b-b6c5-3d2e1f0a9b8c';
    // As studio-gateway sends it: the captures this caller can continue, newest first.
    const resumable = [{ captureId: EARLIER, planKey: PLAN.key, outcome: 'partial', endedAt: '2026-11-17T10:00:00.000Z', missingSteps: ['vin', 'front_three_quarter'] }];
    const route = await capturesRoute();
    const m = scriptedModel([
      { text: 'Of course, let’s pick up where you left off. ', toolCalls: [{ id: 'call_resume_1', name: 'capture_start', args: { plan: PLAN.key, resumeCaptureId: EARLIER } }] },
      { text: 'Just the VIN and one front corner to go.' },
    ]);
    const lines: string[] = [];
    const log = (...args: unknown[]) => lines.push(JSON.stringify(args));
    const call = await startCallProduct({ model: m.model, runtime: { logger: { info: log, warn: log, error: log, debug: log } } });
    try {
      const asked = turnRequest(call, { text: 'I started the photos yesterday but had to go. Can I finish them?', client: captureOf(route.url, { resumable }) });
      const said = await streamOf(await post(call.url, asked));
      expect(said.text()).toBe('Of course, let’s pick up where you left off. \n\nJust the VIN and one front corner to go.');
      // The model was shown the capture it could continue, and told to offer it.
      const start = m.requests[0].tools?.find((t) => t.function.name === 'capture_start');
      expect(start?.function.description).toContain(`- ${EARLIER} (plan ${PLAN.key}): partial, ended 2026-11-17T10:00:00.000Z; missing: vin, front_three_quarter`);
      expect(textsOf(m.requests[0]).join('\n')).toContain(CAPTURE_RESUME_WHEN);
      // The artifact: studio-api was asked to continue that capture, with the turn's token.
      expect(route.received).toEqual([
        { method: 'POST', path: `/api/v1/sessions/${SESSION}/captures`, authorization: `Bearer ${TOKEN}`, body: { plan: PLAN.key, resumeCaptureId: EARLIER } },
      ]);
      expect(lines.find((l) => l.includes('Live-call turn'))).toMatch(/"resumable":1/);
      expect(lines.join('\n')).not.toContain(TOKEN);
    } finally {
      await call.close();
      await route.close();
    }
  }, 60_000);

  it('a worker before captures would refuse the turn kind; this one refuses a capture turn with nothing to pass on, and runs nothing', async () => {
    const route = await capturesRoute();
    const m = scriptedModel([]);
    const call = await startCallProduct({ model: m.model });
    try {
      const refused = await post(call.url, turnRequest(call, { kind: 'capture', text: '', input: undefined, client: captureOf(route.url) }));
      expect(refused.status).toBe(400);
      expect(((await refused.json()) as { error: { message: string } }).error.message).toBe('a capture turn needs client.capture.update');
      const unknown = await post(call.url, turnRequest(call, { kind: 'capture_v2', text: '' }));
      expect(unknown.status).toBe(400);
      expect(((await unknown.json()) as { error: { message: string } }).error.message).toBe('kind must be one of message, opening, glance, capture, device');
      expect(m.requests).toEqual([]);
      expect(route.received).toEqual([]);
    } finally {
      await call.close();
      await route.close();
    }
  }, 30_000);
});

describe('a call that moves to the caller’s phone', () => {
  const SESSION = '098a0789-5b1f-4c34-9e0a-2f1c7a0d55e1';
  const HANDOFF = '3c1d9e2a-7b40-4f6e-9a15-8d2c0b4e7f61';
  const TOKEN = 'lhb1.eyJzaWQiOiIwOThhMDc4OSIsImJybiI6ImNsaWVudCJ9.aGFuZG9mZi1icmFpbi10b2tlbi1zaWduYXR1cmU';
  const CAPTURE_TOKEN = 'lcb1.eyJzaWQiOiIwOThhMDc4OSIsImJybiI6ImNsaWVudCJ9.Y2FwdHVyZS1icmFpbi10b2tlbi1zaWduYXR1cmU';
  const CODE = 'lhc1_Q2xvc3VyZUhhbmRvZmZGaXh0dXJlQ29kZS1Gb3JUc3Q';
  const PLAN = { key: 'trade-in-appraisal', title: 'Trade-in photos', offerWhen: 'The caller has a vehicle to trade in and wants a value for it.' };
  const NO_REAR_CAMERA =
    "This device has no rear camera, so Odometer, VIN, Front corner and Rear corner can't be taken on it. Offer to continue on their phone with call_handoff; the photos carry on there.";
  const OFFERED =
    "A QR code is on their screen. Tell them to scan it with their phone's camera to carry on the call there; the photos continue there. This screen will pause. Never read out a code or link.";
  const SWITCHED = 'The caller moved the call to their phone. Their computer is paused. Carry on where you left off.';
  const BROUGHT_BACK = 'The caller moved the call back to their computer.';

  /** studio-api's H1, answering as it does and recording what it was asked. It sends a link it should not, to prove it never reaches the model. */
  async function handoffsRoute(): Promise<{ url: string; received: Array<{ method: string; path: string; authorization?: string; body: unknown }>; close(): Promise<void> }> {
    const received: Array<{ method: string; path: string; authorization?: string; body: unknown }> = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        received.push({ method: req.method ?? '', path: req.url ?? '', authorization: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') as unknown });
        if (req.headers.authorization !== `Bearer ${TOKEN}`) {
          res.writeHead(403, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ code: 'HANDOFF_TOKEN_WRONG_SESSION', message: 'wrong session' }));
          return;
        }
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            handoffId: HANDOFF,
            sessionId: SESSION,
            status: 'offered',
            offeredBy: 'client_brain',
            purpose: 'photos',
            urlOrigin: 'https://chat.deos1.com',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            url: `https://chat.deos1.com/continue#${CODE}`,
            words: OFFERED,
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return {
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/sessions/${SESSION}/handoffs`,
      received,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  }
  /** `client` as the call service sends it: the session's plan, a capture blocked on the computer, and the call's devices. */
  const clientOf = (url: string, handoff: Record<string, unknown> = {}, capture: Record<string, unknown> = {}) => ({
    capture: {
      plans: [PLAN],
      control: { url: `https://api.closurestudio.ai/api/v1/sessions/${SESSION}/captures`, token: CAPTURE_TOKEN, expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
      active: { captureId: '5f0c7a1e-2b9d-4e63-9a7f-0d1c2b3a4e5f', plan: PLAN.key, status: 'blocked', blockedReason: 'no_rear_camera', step: { id: 'odometer', label: 'Odometer', index: 1, of: 6 } },
      update: null,
      ...capture,
    },
    handoff: { control: { url, token: TOKEN, expiresAt: new Date(Date.now() + 3_600_000).toISOString() }, device: { formFactor: 'desktop', switches: 0 }, offer: null, update: null, ...handoff },
  });

  it('offers the phone when the computer has no rear camera, moves the call once the caller agrees, narrates each switch, and keeps a readable history with no token, code or link anywhere', async () => {
    const route = await handoffsRoute();
    const m = scriptedModel([
      { text: 'This computer has no rear camera. Shall we carry on with the photos on your phone?' },
      { text: 'Great. ', toolCalls: [{ id: 'call_handoff_1', name: 'call_handoff', args: { purpose: 'photos' } }] },
      { text: 'Scan the code on your screen with your phone’s camera, and we’ll carry on there.' },
      { text: 'You’re on your phone now. Let’s start with the odometer.' },
      { text: 'Welcome back to your computer.' },
    ]);
    const lines: string[] = [];
    const log = (...args: unknown[]) => lines.push(JSON.stringify(args));
    const call = await startCallProduct({ model: m.model, runtime: { logger: { info: log, warn: log, error: log, debug: log } } });
    try {
      // The capture is blocked on the computer: the character offers the phone, and does not move the call yet.
      const blocked = turnRequest(call, { kind: 'capture', text: '', input: undefined, client: clientOf(route.url, {}, { update: NO_REAR_CAMERA }) });
      const offered = await streamOf(await post(call.url, blocked));
      expect(offered.text()).toBe('This computer has no rear camera. Shall we carry on with the photos on your phone?');
      expect(m.requests[0].tools?.map((t) => t.function.name)).toEqual(expect.arrayContaining([CALL_HANDOFF_TOOL, ...CAPTURE_TOOLS]));
      expect(textsOf(m.requests[0]).join('\n')).toContain(HANDOFF_WHEN);
      expect(turnMessageOf(textsOf(m.requests[0]))).toContain(liveCallCaptureMessage(NO_REAR_CAMERA));
      expect(route.received).toEqual([]);
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, blocked.turnId);

      // The caller agrees: the character offers the move with the turn's token, and tells them to scan the code.
      const agreed = turnRequest(call, { text: 'Yes, let’s do that.', client: clientOf(route.url) });
      const moving = await streamOf(await post(call.url, agreed));
      expect(moving.text()).toBe('Great. \n\nScan the code on your screen with your phone’s camera, and we’ll carry on there.');
      expect(route.received).toEqual([{ method: 'POST', path: `/api/v1/sessions/${SESSION}/handoffs`, authorization: `Bearer ${TOKEN}`, body: { purpose: 'photos' } }]);
      expect(m.requests[2].messages.find((msg) => msg.role === 'tool')?.content).toContain('A QR code is on their screen');
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, agreed.turnId);

      // The phone joined: a device turn, which the model reads where the caller's words would be.
      const switched = turnRequest(call, {
        kind: 'device',
        text: '',
        input: undefined,
        client: clientOf(route.url, { device: { formFactor: 'phone', switches: 1 }, update: SWITCHED }, { active: { captureId: '5f0c7a1e-2b9d-4e63-9a7f-0d1c2b3a4e5f', plan: PLAN.key, status: 'active', step: null } }),
      });
      expect((await streamOf(await post(call.url, switched))).text()).toBe('You’re on your phone now. Let’s start with the odometer.');
      expect(turnMessageOf(textsOf(m.requests[3]))).toContain(liveCallDeviceMessage(SWITCHED));
      expect(turnContextOf(textsOf(m.requests[3]))).toContain('The call is live on their phone now; it has moved between their devices once.');
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, switched.turnId);

      // Brought back on the computer.
      const back = turnRequest(call, { kind: 'device', text: '', input: undefined, client: clientOf(route.url, { device: { formFactor: 'desktop', switches: 2 }, update: BROUGHT_BACK }) });
      expect((await streamOf(await post(call.url, back))).text()).toBe('Welcome back to your computer.');
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, back.turnId);
      expect(route.received).toHaveLength(1);

      // The artifact: the product's history, a readable row for every turn, in order.
      const rows = call.conversation.history.filter((h) => h.role === 'user' || (h.role === 'assistant' && typeof h.content === 'string' && h.content));
      expect(rows.map((h) => [h.role, h.content])).toEqual([
        ['user', liveCallCaptureMessage(NO_REAR_CAMERA)],
        ['assistant', 'This computer has no rear camera. Shall we carry on with the photos on your phone?'],
        ['user', 'Yes, let’s do that.'],
        ['assistant', 'Great. '],
        ['assistant', 'Scan the code on your screen with your phone’s camera, and we’ll carry on there.'],
        ['user', liveCallDeviceMessage(SWITCHED)],
        ['assistant', 'You’re on your phone now. Let’s start with the odometer.'],
        ['user', liveCallDeviceMessage(BROUGHT_BACK)],
        ['assistant', 'Welcome back to your computer.'],
      ]);
      const offerResult = call.conversation.history.find((h) => h.role === 'tool');
      expect(JSON.parse(offerResult!.content as string)).toEqual({ handoffId: HANDOFF, status: 'offered', words: OFFERED });

      // The token, the code and the link are in no model request, page event, stored message, history or log line; the update's words are in no log line.
      for (const where of [JSON.stringify(m.requests), JSON.stringify(call.tab.events), JSON.stringify(call.persisted), JSON.stringify(call.conversation.history), lines.join('\n')]) {
        expect(where).not.toContain(TOKEN);
        expect(where).not.toContain(CODE);
        expect(where).not.toContain('chat.deos1.com');
      }
      expect(lines.join('\n')).not.toContain('Carry on where you left off');
      expect(lines.find((l) => l.includes('Live-call turn') && l.includes('"kind":"device"'))).toMatch(/"handoff":\{"canOffer":true,"device":"phone","switches":1,"update":true\}/);
    } finally {
      await call.close();
      await route.close();
    }
  }, 60_000);

  it('a worker before hand-offs would refuse the turn kind; this one refuses a device turn with nothing to pass on, and runs nothing', async () => {
    const route = await handoffsRoute();
    const m = scriptedModel([]);
    const call = await startCallProduct({ model: m.model });
    try {
      const refused = await post(call.url, turnRequest(call, { kind: 'device', text: '', input: undefined, client: clientOf(route.url) }));
      expect(refused.status).toBe(400);
      expect(((await refused.json()) as { error: { message: string } }).error.message).toBe('a device turn needs client.handoff.update');
      const unknown = await post(call.url, turnRequest(call, { kind: 'device_v2', text: '' }));
      expect(unknown.status).toBe(400);
      expect(((await unknown.json()) as { error: { message: string } }).error.message).toBe('kind must be one of message, opening, glance, capture, device');
      expect(m.requests).toEqual([]);
      expect(route.received).toEqual([]);
    } finally {
      await call.close();
      await route.close();
    }
  }, 30_000);
});

describe('requests that are not a turn it can run', () => {
  it('refuses a missing, wrong or badly sent credential with 401, and runs nothing', async () => {
    const m = scriptedModel([]);
    const call = await startCallProduct({ model: m.model });
    try {
      for (const credential of [null, 'wrong-credential', `${CREDENTIAL}x`]) {
        const res = await post(call.url, turnRequest(call), { credential });
        expect(res.status).toBe(401);
        expect(res.headers.get('www-authenticate')).toBe('Bearer');
        expect(await res.json()).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Invalid or missing credential' } });
      }
      const basic = await fetch(call.url, { method: 'POST', headers: { authorization: `Basic ${CREDENTIAL}`, 'content-type': 'application/json' }, body: JSON.stringify(turnRequest(call)) });
      expect(basic.status).toBe(401);
      expect(call.resolved).toEqual([]);
      expect(m.requests).toEqual([]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('accepts either credential while one is rotated', async () => {
    const m = scriptedModel([{ text: 'Hello again.' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const stream = await streamOf(await post(call.url, turnRequest(call, { text: 'Hello?' }), { credential: NEXT_CREDENTIAL }));
      expect(stream.text()).toBe('Hello again.');
    } finally {
      await call.close();
    }
  }, 30_000);

  it('refuses a malformed request with 400, 405, 413 or 415 naming what is wrong, and runs nothing', async () => {
    const m = scriptedModel([]);
    const call = await startCallProduct({ model: m.model });
    try {
      const refused = async (res: Response, status: number, code: string, message?: RegExp) => {
        expect(res.status).toBe(status);
        const body = (await res.json()) as { error: { code: string; message: string } };
        expect(body.error.code).toBe(code);
        if (message) expect(body.error.message).toMatch(message);
      };
      await refused(await post(call.url, '{"sessionId": ', {}), 400, 'INVALID_REQUEST', /not JSON/);
      await refused(await post(call.url, turnRequest(call, { text: '' })), 400, 'INVALID_REQUEST', /needs the text the person said/);
      await refused(await post(call.url, turnRequest(call, { kind: 'hello' })), 400, 'INVALID_REQUEST', /^kind/);
      await refused(await post(call.url, turnRequest(call, { turnId: 'not an id' })), 400, 'INVALID_REQUEST', /^turnId/);
      await refused(await post(call.url, turnRequest(call, { supersedes: 'call-turn-1' })), 400, 'INVALID_REQUEST', /^supersedes/);
      await refused(await post(call.url, turnRequest(call), { contentType: 'text/plain' }), 415, 'UNSUPPORTED_MEDIA_TYPE');
      await refused(await post(call.url, turnRequest(call, { text: 'x'.repeat(LIVE_CALL_MAX_BODY_BYTES + 1024) })), 413, 'BODY_TOO_LARGE');
      const get = await post(call.url, undefined, { method: 'GET' });
      expect(get.status).toBe(405);
      expect(get.headers.get('allow')).toBe('POST');
      expect(call.resolved).toEqual([]);
      expect(m.requests).toEqual([]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('answers 404 for a clientRef the product does not know, and 409 for a turn already running', async () => {
    const m = scriptedModel([{ hold: 'Let me think, ' }]);
    const call = await startCallProduct({ model: m.model });
    try {
      const unknown = await post(call.url, turnRequest(call, { clientRef: 'someone-elses-call' }));
      expect(unknown.status).toBe(404);
      expect(await unknown.json()).toEqual({ error: { code: 'UNKNOWN_CLIENT_REF', message: 'No conversation for this clientRef' } });
      expect(m.requests).toEqual([]);

      const hangUp = new AbortController();
      const running = turnRequest(call, { text: 'Tell me about financing.' });
      const reader = new EventStreamReader(await post(call.url, running, { signal: hangUp.signal }));
      await reader.next();
      const again = await post(call.url, running);
      expect(again.status).toBe(409);
      expect((await again.json()) as unknown).toEqual({ error: { code: 'TURN_RUNNING', message: `turn ${running.turnId} is already running` } });
      expect(call.handler.running()).toBe(1);
      hangUp.abort();
      await expect.poll(() => call.handler.running()).toBe(0);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('answers 500 when the product cannot resolve the turn, without saying why', async () => {
    const m = scriptedModel([]);
    const call = await startCallProduct({ model: m.model, resolveFails: true });
    try {
      const res = await post(call.url, turnRequest(call));
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ error: { code: 'RESOLVE_FAILED', message: 'The turn could not be resolved' } });
      expect(text).not.toContain('hunter2');
      expect(m.requests).toEqual([]);
    } finally {
      await call.close();
    }
  }, 30_000);

  it('ends a turn the model provider fails with an error event carrying the code and a fixed line, never the cause', async () => {
    const m = scriptedModel([{ fail: 500 }]);
    const call = await startCallProduct({ model: m.model, retries: 0 });
    try {
      const body = turnRequest(call, { text: 'Hello?' });
      const res = await post(call.url, body);
      const reader = new EventStreamReader(res);
      await reader.rest();
      expect(reader.events).toEqual([{ event: 'error', data: { code: 'WORKER_ERROR', message: 'The turn failed.' } }]);
      expect(JSON.stringify(reader.events)).not.toContain('0x7f3a');
      // The conversation's page is told too, as for any failed turn.
      await call.tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_ERROR, body.turnId);
      expect(call.outcomes).toEqual([expect.objectContaining({ status: 'failed', turnId: body.turnId })]);
    } finally {
      await call.close();
    }
  }, 30_000);
});

describe('on the container adapter', () => {
  it('serves the live-call route beside /turns, from the same turn slots', async () => {
    const m = scriptedModel([{ hold: 'Checking the calendar, ' }]);
    const room = 'chat:turn:container-call-conv';
    const tab = await product.openTab('session-ana', room);
    const conversation = new FixtureConversation();
    const state = { conversation, histories: [] as CallProduct['histories'], persisted: [] as CallProduct['persisted'] };
    const outcomes: TurnOutcome[] = [];
    const worker = await startContainerAgentWorker({
      ...runtimeConfig('container', { model: m.model }, state),
      port: 0,
      workerApiKey: 'container-worker-key',
      onTurnEnd: (outcome) => outcomes.push(outcome),
      liveCall: {
        credential: CREDENTIAL,
        resolveTurn: (request) => {
          conversation.addUser(request.text);
          return { conversationId: 'conv-container', userId: 'ana', accountId: 'desk-1', socketRoom: room, context: ON_INBOX };
        },
      },
    });
    try {
      const url = `http://127.0.0.1:${worker.port}${DEFAULT_LIVE_CALL_PATH}`;
      const hangUp = new AbortController();
      const body = { ...turnRequest({ clientRef: 'container-call' }), text: 'Can I come in tomorrow?' };
      const reader = new EventStreamReader(await post(url, body, { signal: hangUp.signal }));
      expect(await reader.next()).toEqual({ event: 'text', data: { text: 'Checking the calendar, ' } });

      // One set of slots: the same turn id cannot also arrive on /turns, and health counts it.
      const health = (await (await fetch(`http://127.0.0.1:${worker.port}/health`)).json()) as { running: number };
      expect(health.running).toBe(1);
      const queued = await fetch(`http://127.0.0.1:${worker.port}/turns`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': 'container-worker-key' },
        body: JSON.stringify({ turnId: body.turnId, conversationId: 'conv-container', userId: 'ana', accountId: 'desk-1', socketRoom: room, content: 'x' }),
      });
      expect(queued.status).toBe(409);
      // The live-call route takes the call service's credential, not the worker's key.
      expect((await post(url, turnRequest({ clientRef: 'container-call' }), { credential: 'container-worker-key' })).status).toBe(401);

      hangUp.abort();
      const complete = (await tab.waitForTurn(AGENT_SOCKET_EVENTS.TURN_COMPLETE, body.turnId, 10_000)) as { stopReason?: string };
      expect(complete.stopReason).toBe('superseded');
      await expect.poll(() => outcomes).toEqual([{ status: 'stopped', turnId: body.turnId, rounds: 0, stopReason: 'superseded' }]);
      expect(state.persisted[0].stopped).toMatchObject({ reason: 'superseded' });
    } finally {
      await worker.close();
      tab.close();
    }
  }, 30_000);

  it('refuses a live-call path that is not its own', async () => {
    const m = scriptedModel([]);
    const base = runtimeConfig('container', { model: m.model }, { conversation: new FixtureConversation(), histories: [], persisted: [] });
    for (const path of ['/turns', 'live', '/health']) {
      await expect(
        startContainerAgentWorker({ ...base, port: 0, workerApiKey: 'k', liveCall: { path, credential: CREDENTIAL, resolveTurn: () => null } }),
      ).rejects.toThrow(/liveCall\.path must be a path of its own/);
    }
    await expect(startContainerAgentWorker({ ...base, port: 0, workerApiKey: 'k', liveCall: { credential: '', resolveTurn: () => null } })).rejects.toThrow(
      /Missing required configuration for the live-call route: credential/,
    );
  });
});
