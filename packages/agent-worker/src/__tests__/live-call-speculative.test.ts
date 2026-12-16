/**
 * A live call's speculative turns, through the real runtime:
 * the call service's HTTP requests to the mounted live-call handler, the
 * runtime a host creates (`createAgentTurnRunner`), the real orchestrator and
 * `ai` loop, and a model scripted through the real `@ai-sdk/openai` package.
 *
 * What is checked is what each destination gets, and when: the event stream
 * the call service reads (never held), the conversation's room (held until
 * `turn_taken`, in order), what the product stores and records (nothing until
 * taken; nothing ever when cancelled), the tools a turn runs before it is
 * taken (read-only ones only), and the product's `discardTurn` (once per
 * cancelled turn, whichever way it was cancelled).
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENT_SOCKET_EVENTS } from '@ouispec/agent-core';
import { createAgentTurnRunner, type AgentTurnRunner } from '../runtime/turn-runner.js';
import { createLiveCallTurnHandler, type LiveCallDiscardedTurn, type LiveCallTurnHandler, type LiveCallTurnOptions } from '../live-call/handler.js';
import { LIVE_CALL_SPEAK_NOW_KEY } from '../live-call/protocol.js';
import { stopClient } from './support/note-turn.js';
import { scriptedOpenAIWire, type WireReply } from './support/provider-wire.js';
import type { AgentRuntimeConfig } from '../runtime/types.js';
import type { RegisteredTool } from '../tools/types.js';
import type { TurnHistoryMessage, TurnMessage } from '../types.js';

const quiet = { info() {}, warn() {}, error() {}, debug() {} };
const CREDENTIAL = 'speculative-test-credential';
const SPECULATIVE_END = {
  probability: 0.58,
  threshold: 0.7,
  mode: 'adaptive',
  decidedBy: null,
  silenceMs: 320,
  held: false,
  holds: [],
  reopened: 0,
  provisional: false,
  speculative: true,
};

interface Emitted {
  event: string;
  data: Record<string, unknown>;
}

/** The product: its conversation store, its room, its records, and the live-call route on its own server. */
interface Product {
  url: string;
  handler: LiveCallTurnHandler;
  /** Every event the conversation's room received, in order. */
  room: Emitted[];
  /** What the product saw happen, in order: room events, stores, records, resolutions, discards, turn ends. */
  timeline: string[];
  /** What the product stored of each turn's own messages. */
  stored: Map<string, TurnMessage[]>;
  /** The conversation: the person's messages (stored by `resolveTurn`) and each turn's stored messages, by turn. */
  conversation: Array<{ turnId: string; message: TurnHistoryMessage }>;
  discards: LiveCallDiscardedTurn[];
  /** Each history read, by turn: what the model was given before the turn's own message. */
  histories: Map<string, TurnHistoryMessage[]>;
  requests: unknown[];
  calls: { search: unknown[]; hold: unknown[] };
}

let servers: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.map(
      (s) =>
        new Promise<void>((resolve) => {
          s.close(() => resolve());
          s.closeAllConnections();
        }),
    ),
  );
  servers = [];
});

const searchTool = (calls: unknown[]): RegisteredTool => ({
  name: 'search_inventory',
  effect: 'view',
  description: 'Search the dealer’s inventory.',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
  async execute(input) {
    calls.push(input);
    return { success: true, data: { vehicles: [{ stock: 'T1234', model: 'RAV4 Hybrid', price: 26795 }] } };
  },
});

const holdTool = (calls: unknown[]): RegisteredTool => ({
  name: 'hold_vehicle',
  effect: 'mutate',
  description: 'Hold a vehicle for the caller.',
  inputSchema: { type: 'object', properties: { stock: { type: 'string' } }, required: ['stock'], additionalProperties: false },
  async execute(input) {
    calls.push(input);
    return { success: true, data: { held: input.stock } };
  },
});

async function mount(
  replies: WireReply[],
  options: {
    route?: Partial<LiveCallTurnOptions>;
    runtime?: Partial<AgentRuntimeConfig<object>>;
    hold?: (index: number, signal: AbortSignal) => Promise<void>;
    tools?: (calls: Product['calls']) => RegisteredTool[];
    /** The host's wrapper around its runner, as a host that marks its calls' words has. */
    wrapRunner?: (runner: AgentTurnRunner) => AgentTurnRunner;
  } = {},
): Promise<Product> {
  const provider = scriptedOpenAIWire(replies, options.hold ? { hold: options.hold } : {});
  const product: Product = {
    url: '',
    handler: null as unknown as LiveCallTurnHandler,
    room: [],
    timeline: [],
    stored: new Map(),
    conversation: [],
    discards: [],
    histories: new Map(),
    requests: provider.requests,
    calls: { search: [], hold: [] },
  };
  const config: AgentRuntimeConfig<object> = {
    model: provider.model,
    realtime: {
      url: 'http://127.0.0.1:9',
      apiKey: 'realtime-key',
      emit: {
        async emit(_room, event, data) {
          product.room.push({ event, data: data as Record<string, unknown> });
          product.timeline.push(`room:${event}`);
        },
      },
    },
    systemPrompt: () => 'You help callers find a car.',
    tools: options.tools ? options.tools(product.calls) : [searchTool(product.calls.search), holdTool(product.calls.hold)],
    getDb: async () => ({}),
    getHistory: async (_conversationId, _db, { turnId }) => {
      const messages = product.conversation.map((m) => m.message);
      product.histories.set(turnId, messages);
      return messages;
    },
    persistMessages: async ({ turnId, messages }) => {
      product.stored.set(turnId, messages);
      product.timeline.push(`persist:${turnId}`);
      for (const m of messages) {
        product.conversation.push({
          turnId,
          message:
            m.role === 'tool'
              ? { role: 'tool', content: m.content ?? '', tool_call_id: m.toolCallId!, ...(m.name ? { name: m.name } : {}) }
              : {
                  role: 'assistant',
                  content: m.content,
                  ...(m.toolCalls
                    ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } })) }
                    : {}),
                },
        });
      }
    },
    recordTurnComplete: async ({ turnId }) => {
      product.timeline.push(`recordComplete:${turnId}`);
    },
    logger: quiet,
    approvals: { store: { create: async () => {}, redeem: async () => ({ ok: false, reason: 'used', error: 'used' }), status: async () => null } },
    stops: { client: stopClient(), graceMs: 50 },
    uiActions: { channel: { request: async () => ({ success: false, error: 'not used' }) } as never },
    ...options.runtime,
  };
  const runner = createAgentTurnRunner(config);
  const handler = createLiveCallTurnHandler({
    runner: options.wrapRunner ? options.wrapRunner(runner) : runner,
    credential: CREDENTIAL,
    resolveTurn: (request) => {
      product.timeline.push(`resolve:${request.turnId}`);
      product.conversation.push({ turnId: request.turnId, message: { role: 'user', content: request.text } });
      return { conversationId: 'conv-1', userId: 'caller-1', accountId: 'dealer-1', socketRoom: 'conversation:conv-1', content: request.text };
    },
    speculativeTurns: true,
    discardTurn: async (turn) => {
      product.discards.push(turn);
      product.timeline.push(`discard:${turn.turnId}:${turn.reason}`);
      // As a product does: everything stored under the turn goes.
      for (let i = product.conversation.length - 1; i >= 0; i--) if (product.conversation[i].turnId === turn.turnId) product.conversation.splice(i, 1);
    },
    onTurnEnd: (outcome) => product.timeline.push(`turnEnd:${outcome.turnId}`),
    ...options.route,
  });
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  product.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  product.handler = handler;
  return product;
}

/** One turn request; its events once the stream ends (or nothing, when it was aborted). */
function turn(
  product: Product,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ status: number; events: Array<{ event: string; data: unknown }> }> {
  return (async () => {
    const res = await fetch(product.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${CREDENTIAL}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId: 's-1',
        clientRef: 'ref-1',
        turnId: 't-1',
        kind: 'message',
        text: 'Do you have a blue RAV4 hybrid?',
        input: { mode: 'voice', language: 'en-US', endOfTurn: SPECULATIVE_END },
        output: { mode: 'voice' },
        ...body,
      }),
      signal,
    });
    const text = await res.text();
    const events = text
      .split('\n\n')
      .filter((block) => block.startsWith('event: '))
      .map((block) => {
        const [event, data] = block.split('\n');
        return { event: event.slice('event: '.length), data: JSON.parse(data.slice('data: '.length)) };
      });
    return { status: res.status, events };
  })();
}

/** The call service's notice that it took a turn. */
async function taken(product: Product, turnId: string, extra: Record<string, unknown> = {}): Promise<{ status: number; body: string }> {
  const res = await fetch(product.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${CREDENTIAL}`, 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'turn_taken', sessionId: 's-1', clientRef: 'ref-1', turnId, ...extra }),
  });
  return { status: res.status, body: await res.text() };
}

const ofTurn = (product: Product, turnId: string) => product.room.filter((e) => e.data.turnId === turnId);
const eventNames = (events: Emitted[]) => events.map((e) => e.event);
const withoutTimes = (events: Emitted[]) =>
  events.map((e) => ({ event: e.event, data: Object.fromEntries(Object.entries(e.data).filter(([k]) => k !== 'timestamp' && k !== 'durationMs' && k !== 'usage')) }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

const SAYS = 'Yes, we have a blue RAV4 Hybrid at $26,795.';

describe('the turn_taken notice', () => {
  it('is answered 204 with no body, for a turn the worker does not know too', async () => {
    const product = await mount([]);
    expect(await taken(product, 'never-seen')).toEqual({ status: 204, body: '' });
    expect(product.requests).toEqual([]);
    expect(product.room).toEqual([]);
  });

  it('is answered 204 with speculative turns off, and changes nothing', async () => {
    const product = await mount([], { route: { speculativeTurns: false, discardTurn: undefined } });
    expect((await taken(product, 't-9')).status).toBe(204);
  });

  it('is refused 400 when it names no turn, and 401 without the credential', async () => {
    const product = await mount([]);
    expect((await taken(product, 'not an id!')).status).toBe(400);
    const res = await fetch(product.url, { method: 'POST', body: JSON.stringify({ kind: 'turn_taken', sessionId: 's-1', clientRef: 'ref-1', turnId: 't-1' }) });
    expect(res.status).toBe(401);
  });
});

describe('a speculative turn', () => {
  it('streams its reply to the call service at once, and holds its room, its store and its records until it is taken', async () => {
    const product = await mount([{ text: ['Yes, we have ', 'a blue RAV4 Hybrid at $26,795.'] }]);
    const { status, events } = await turn(product, {});
    expect(status).toBe(200);
    // The stream is not held: the call service holds what it speaks itself.
    expect(events.filter((e) => e.event === 'text').map((e) => (e.data as { text: string }).text).join('')).toBe(SAYS);
    expect(events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
    await settle();
    expect(ofTurn(product, 't-1')).toEqual([]);
    expect(product.stored.has('t-1')).toBe(false);
    expect(product.timeline).toEqual(['resolve:t-1']);
    expect(product.handler.held()).toBe(1);

    expect((await taken(product, 't-1')).status).toBe(204);
    await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-1'));
    // Everything held, in the turn's own order: its room's events, stored before the room hears it is complete, then its records.
    const after = product.timeline.slice(1);
    expect(after.filter((line) => line.startsWith('room:'))).toEqual(eventNames(ofTurn(product, 't-1')).map((e) => `room:${e}`));
    expect(after.filter((line) => !line.startsWith('room:'))).toEqual(['persist:t-1', 'recordComplete:t-1', 'turnEnd:t-1']);
    expect(after.indexOf('persist:t-1')).toBeLessThan(after.indexOf('room:agent:turn_complete'));
    expect(after.at(-3)).toBe('room:agent:turn_complete');
    expect(ofTurn(product, 't-1').filter((e) => e.event === AGENT_SOCKET_EVENTS.TOKEN).map((e) => e.data.text).join('')).toBe(SAYS);
    expect(product.stored.get('t-1')).toEqual([{ role: 'assistant', content: SAYS }]);
    expect(product.handler.held()).toBe(0);
    // Taken twice is taken once.
    expect((await taken(product, 't-1')).status).toBe(204);
    await settle();
    expect(product.timeline.filter((line) => line === 'persist:t-1')).toHaveLength(1);
  });

  it('gives its room, once taken, exactly what a turn that was never speculative gives it, in the same order', async () => {
    const speculative = await mount([{ text: ['Yes, we have ', 'a blue RAV4 Hybrid at $26,795.'] }]);
    await turn(speculative, {});
    await taken(speculative, 't-1');
    await vi.waitFor(() => expect(speculative.timeline).toContain('turnEnd:t-1'));

    const plain = await mount([{ text: ['Yes, we have ', 'a blue RAV4 Hybrid at $26,795.'] }], { route: { speculativeTurns: false, discardTurn: undefined } });
    await turn(plain, {});
    await vi.waitFor(() => expect(plain.timeline).toContain('turnEnd:t-1'));

    expect(withoutTimes(ofTurn(speculative, 't-1'))).toEqual(withoutTimes(ofTurn(plain, 't-1')));
    expect(speculative.stored.get('t-1')).toEqual(plain.stored.get('t-1'));
  });

  it('taken while it runs, sends what it held, then the rest live', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const product = await mount([{ text: ['Let me look. ', 'Yes, we have one.'] }], { hold: () => gate });
    const answer = turn(product, {});
    await vi.waitFor(() => expect(product.requests).toHaveLength(1));
    await settle();
    expect(ofTurn(product, 't-1')).toEqual([]);
    expect((await taken(product, 't-1')).status).toBe(204);
    await vi.waitFor(() => expect(ofTurn(product, 't-1').length).toBeGreaterThan(0));
    release();
    const { events } = await answer;
    expect(events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
    await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-1'));
    expect(eventNames(ofTurn(product, 't-1')).filter((e) => e !== AGENT_SOCKET_EVENTS.TURN_STARTED)).toEqual([
      AGENT_SOCKET_EVENTS.TOKEN,
      AGENT_SOCKET_EVENTS.TOKEN,
      AGENT_SOCKET_EVENTS.ROUND_END,
      AGENT_SOCKET_EVENTS.TURN_COMPLETE,
    ]);
    // The token held before the notice comes first, then the one streamed after it.
    expect(ofTurn(product, 't-1').filter((e) => e.event === AGENT_SOCKET_EVENTS.TOKEN).map((e) => e.data.text)).toEqual(['Let me look. ', 'Yes, we have one.']);
    expect(product.timeline.indexOf('persist:t-1')).toBeLessThan(product.timeline.indexOf('room:agent:turn_complete'));
  });

  describe('cancelled by a later request’s supersedes', () => {
    it('drops what it held, is never stored, and its message is gone before the next turn reads its history', async () => {
      const product = await mount([{ text: [SAYS] }, { text: ['Sure, what colour?'] }], {
        route: {},
      });
      await turn(product, {});
      await settle();
      const next = await turn(product, { turnId: 't-2', text: 'Do you have a blue RAV4 hybrid in the XSE trim?', input: { mode: 'voice' }, supersedes: ['t-1'] });
      expect(next.status).toBe(200);
      await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-2'));

      expect(product.discards).toEqual([{ turnId: 't-1', sessionId: 's-1', clientRef: 'ref-1', conversationId: 'conv-1', reason: 'superseded' }]);
      expect(ofTurn(product, 't-1')).toEqual([]);
      expect(product.stored.has('t-1')).toBe(false);
      expect(product.timeline).not.toContain('recordComplete:t-1');
      expect(product.timeline).not.toContain('turnEnd:t-1');
      // Discarded before the next turn was resolved, so its history holds nothing of the first.
      expect(product.timeline.indexOf('discard:t-1:superseded')).toBeLessThan(product.timeline.indexOf('resolve:t-2'));
      expect(product.histories.get('t-2')).toEqual([{ role: 'user', content: 'Do you have a blue RAV4 hybrid in the XSE trim?' }]);
      expect(product.conversation.map((m) => m.turnId)).toEqual(['t-2', 't-2']);
      // The turn the next one superseded is not taken by a late notice.
      expect((await taken(product, 't-1')).status).toBe(204);
      await settle();
      expect(ofTurn(product, 't-1')).toEqual([]);
    });

    it('is idempotent: named again, it is discarded once', async () => {
      const product = await mount([{ text: [SAYS] }, { text: ['One.'] }, { text: ['Two.'] }]);
      await turn(product, {});
      await turn(product, { turnId: 't-2', input: { mode: 'voice' }, supersedes: ['t-1'] });
      await turn(product, { turnId: 't-3', input: { mode: 'voice' }, supersedes: ['t-1', 't-2'] });
      expect(await product.handler.cancelTurn('t-1')).toBe(false);
      expect(product.discards.map((d) => d.turnId)).toEqual(['t-1']);
    });
  });

  describe('cancelled by its connection closing', () => {
    it('stops the model, drops what it held, is never stored, and is discarded once, whichever way it is cancelled after', async () => {
      const aborted: number[] = [];
      const product = await mount([{ text: ['Let me check that for you.'] }, { text: ['Sure.'] }], {
        hold: (index, signal) =>
          index > 0
            ? Promise.resolve()
            : new Promise<void>((_, reject) =>
            signal.addEventListener('abort', () => {
              aborted.push(index);
              reject(signal.reason);
            }),
          ),
      });
      const hangUp = new AbortController();
      const first = turn(product, {}, hangUp.signal).catch(() => null);
      await vi.waitFor(() => expect(product.requests).toHaveLength(1));
      hangUp.abort();
      await first;
      await vi.waitFor(() => expect(product.discards).toHaveLength(1));
      expect(product.discards[0]).toMatchObject({ turnId: 't-1', reason: 'closed' });
      await vi.waitFor(() => expect(aborted).toEqual([0]));

      // The next request names it too: it was discarded already, and is not again.
      await turn(product, { turnId: 't-2', input: { mode: 'voice' }, supersedes: ['t-1'] });
      await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-2'));
      expect(product.discards.map((d) => `${d.turnId}:${d.reason}`)).toEqual(['t-1:closed']);
      expect(ofTurn(product, 't-1')).toEqual([]);
      expect(product.stored.has('t-1')).toBe(false);
      expect(product.timeline).not.toContain('recordComplete:t-1');
      expect(product.conversation.some((m) => m.turnId === 't-1')).toBe(false);
    });
  });

  it('is discarded when neither taken nor cancelled within speculativeHoldMs', async () => {
    const product = await mount([{ text: [SAYS] }], { route: { speculativeHoldMs: 80 } });
    await turn(product, {});
    await vi.waitFor(() => expect(product.discards).toEqual([expect.objectContaining({ turnId: 't-1', reason: 'expired' })]));
    expect(product.stored.has('t-1')).toBe(false);
    expect(ofTurn(product, 't-1')).toEqual([]);
  });

  it('runs as taken when the notice came before its request was read', async () => {
    const product = await mount([{ text: [SAYS] }]);
    expect((await taken(product, 't-1')).status).toBe(204);
    await turn(product, {});
    await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-1'));
    expect(product.stored.get('t-1')).toEqual([{ role: 'assistant', content: SAYS }]);
    expect(product.handler.held()).toBe(0);
  });

  it('is not taken by a notice of another session', async () => {
    const product = await mount([{ text: [SAYS] }]);
    await turn(product, {});
    expect((await taken(product, 't-1', { sessionId: 's-other' })).status).toBe(204);
    await settle();
    expect(product.stored.has('t-1')).toBe(false);
    expect(product.handler.held()).toBe(1);
  });

  describe('tools', () => {
    const SEARCH = { id: 'call_search', name: 'search_inventory', args: { query: 'blue RAV4 hybrid' } };
    const HOLD = { id: 'call_hold', name: 'hold_vehicle', args: { stock: 'T1234' } };

    it('runs a read-only tool at once, and a call to any other only once the turn is taken', async () => {
      const product = await mount([{ toolCalls: [SEARCH, HOLD] }, { text: ['It is yours until tomorrow.'] }]);
      const answer = turn(product, {});
      await vi.waitFor(() => expect(product.calls.search).toEqual([{ query: 'blue RAV4 hybrid' }]));
      await settle();
      expect(product.calls.hold).toEqual([]);
      expect(product.requests).toHaveLength(1);

      expect((await taken(product, 't-1')).status).toBe(204);
      const { events } = await answer;
      expect(product.calls.hold).toEqual([{ stock: 'T1234' }]);
      expect(events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-1'));
      const stored = product.stored.get('t-1')!;
      expect(stored.filter((m) => m.role === 'tool').map((m) => m.name)).toEqual(['search_inventory', 'hold_vehicle']);
    });

    it('never runs a waiting call when the turn is cancelled first', async () => {
      const product = await mount([{ toolCalls: [HOLD] }, { text: ['unused'] }, { text: ['Sure.'] }]);
      const first = turn(product, {});
      await vi.waitFor(() => expect(product.requests).toHaveLength(1));
      await settle();
      await turn(product, { turnId: 't-2', input: { mode: 'voice' }, supersedes: ['t-1'] });
      await first;
      await settle();
      expect(product.calls.hold).toEqual([]);
      expect(product.discards.map((d) => d.turnId)).toEqual(['t-1']);
      expect(ofTurn(product, 't-1')).toEqual([]);
      expect(product.stored.has('t-1')).toBe(false);
    });

    it('streams a piece the host marked speakNow with its mark before the turn is taken, and the answer after the take with its own', async () => {
      // The host marks each piece that ends a sentence, so a short acknowledgement is said the moment the call service lets it go.
      const marking = (runner: AgentTurnRunner): AgentTurnRunner => ({
        model: runner.model,
        logger: runner.logger,
        reply: (payload, text, host) => runner.reply(payload, text, host),
        run: (payload, host = {}) => {
          const observe = host.observe;
          return runner.run(payload, {
            ...host,
            ...(observe
              ? {
                  observe: (event, data) => {
                    const text = (data as { text?: unknown }).text;
                    const ends = event === AGENT_SOCKET_EVENTS.TOKEN && typeof text === 'string' && /[.!?]\s*$/.test(text);
                    observe(event, ends ? { ...(data as Record<string, unknown>), [LIVE_CALL_SPEAK_NOW_KEY]: true } : data);
                  },
                }
              : {}),
          });
        },
      });
      const product = await mount([{ text: ['Okay. '], toolCalls: [HOLD] }, { text: ['It is yours until tomorrow.'] }], { wrapRunner: marking });
      const res = await fetch(product.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${CREDENTIAL}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: 's-1',
          clientRef: 'ref-1',
          turnId: 't-1',
          kind: 'message',
          text: 'Can you hold the blue one for me?',
          input: { mode: 'voice', language: 'en-US', endOfTurn: SPECULATIVE_END },
          output: { mode: 'voice' },
        }),
      });
      // The stream, read as it comes: what arrived before the notice, then the rest.
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffered = '';
      const received: Array<{ event: string; data: Record<string, unknown> }> = [];
      const pump = (async () => {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          buffered += decoder.decode(value, { stream: true });
          let cut: number;
          while ((cut = buffered.indexOf('\n\n')) >= 0) {
            const block = buffered.slice(0, cut);
            buffered = buffered.slice(cut + 2);
            if (!block.startsWith('event: ')) continue;
            const [event, data] = block.split('\n');
            received.push({ event: event.slice('event: '.length), data: JSON.parse(data.slice('data: '.length)) });
          }
        }
      })();

      // Held: the hold waits for the notice, but the acknowledgement is already on the stream, marked.
      await vi.waitFor(() => expect(received.filter((e) => e.event === 'text')).toEqual([{ event: 'text', data: { text: 'Okay. ', speakNow: true } }]));
      await settle();
      expect(product.calls.hold).toEqual([]);
      expect(ofTurn(product, 't-1')).toEqual([]);

      expect((await taken(product, 't-1')).status).toBe(204);
      await pump;
      expect(product.calls.hold).toEqual([{ stock: 'T1234' }]);
      expect(received.filter((e) => e.event === 'text').map((e) => e.data)).toEqual([
        { text: 'Okay. ', speakNow: true },
        { text: '\n\nIt is yours until tomorrow.', speakNow: true },
      ]);
      expect(received.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
      // The room, given what it held once taken, reads the turn's words as written: the mark is the call's stream's alone.
      await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-1'));
      const tokens = ofTurn(product, 't-1').filter((e) => e.event === AGENT_SOCKET_EVENTS.TOKEN);
      expect(tokens.map((e) => e.data.text).join('')).toContain('Okay.');
      for (const token of tokens) expect(token.data).not.toHaveProperty(LIVE_CALL_SPEAK_NOW_KEY);
    });

    it('waits for a tool declared readOnly: false whatever its effect, and runs one declared readOnly: true', async () => {
      const ran: string[] = [];
      const lookup = (name: string, readOnly: boolean): RegisteredTool => ({
        name,
        effect: 'view',
        readOnly,
        description: name,
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        async execute() {
          ran.push(name);
          return { success: true, data: {} };
        },
      });
      const product = await mount(
        [{ toolCalls: [{ id: 'c1', name: 'reads', args: {} }, { id: 'c2', name: 'counts_views', args: {} }] }, { text: ['Done.'] }],
        { tools: () => [lookup('reads', true), lookup('counts_views', false)] },
      );
      const answer = turn(product, {});
      await vi.waitFor(() => expect(ran).toEqual(['reads']));
      await settle();
      expect(ran).toEqual(['reads']);
      await taken(product, 't-1');
      await answer;
      expect(ran).toEqual(['reads', 'counts_views']);
    });
  });
});

describe('prefetchToolCalls on a live call', () => {
  it('is told the call, and in a speculative turn prefetches only read-only tools', async () => {
    const asked: Array<Record<string, unknown>> = [];
    const product = await mount([{ text: [SAYS] }], {
      route: {
        prefetchToolCalls: (prefetch) => {
          asked.push({ ...prefetch, signal: undefined });
          return [
            { name: 'search_inventory', input: { query: 'blue RAV4 hybrid' } },
            { name: 'hold_vehicle', input: { stock: 'T1234' } },
          ];
        },
      },
    });
    await turn(product, {});
    expect(asked).toEqual([
      expect.objectContaining({ sessionId: 's-1', clientRef: 'ref-1', kind: 'message', turnId: 't-1', conversationId: 'conv-1', speculative: true, channel: 'live-call' }),
    ]);
    expect(product.calls.search).toEqual([{ query: 'blue RAV4 hybrid' }]);
    expect(product.calls.hold).toEqual([]);
    const messages = (product.requests[0] as { messages: Array<{ role: string; tool_calls?: Array<{ function: { name: string } }> }> }).messages;
    expect(messages.flatMap((m) => m.tool_calls ?? []).map((c) => c.function.name)).toEqual(['search_inventory']);
    expect(product.requests).toHaveLength(1);

    await taken(product, 't-1');
    await vi.waitFor(() => expect(product.timeline).toContain('turnEnd:t-1'));
    expect(product.stored.get('t-1')!.map((m) => m.role)).toEqual(['assistant', 'tool', 'assistant']);
    // The call service never hears a holding line for a call it did not ask for.
    expect(product.calls.hold).toEqual([]);
  });

  it('prefetches every allowed tool in a turn that is not speculative, and speaks no holding line for it', async () => {
    const HOLDING = 'One moment while I check.';
    const product = await mount([{ text: [SAYS] }], {
      route: {
        speculativeTurns: false,
        discardTurn: undefined,
        speak: 'final-round',
        holdingLine: HOLDING,
        prefetchToolCalls: () => [
          { name: 'search_inventory', input: { query: 'blue RAV4 hybrid' } },
          { name: 'hold_vehicle', input: { stock: 'T1234' } },
        ],
      },
    });
    const { events } = await turn(product, {});
    expect(product.calls.search).toHaveLength(1);
    expect(product.calls.hold).toEqual([{ stock: 'T1234' }]);
    expect(product.requests).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain(HOLDING);

    // A call the model makes itself still gets it.
    const asked = await mount(
      [{ toolCalls: [{ id: 'call_search', name: 'search_inventory', args: { query: 'blue RAV4 hybrid' } }] }, { text: [SAYS] }],
      { route: { speculativeTurns: false, discardTurn: undefined, speak: 'final-round', holdingLine: HOLDING } },
    );
    expect(JSON.stringify((await turn(asked, {})).events)).toContain(HOLDING);
  });
});

describe('speculative turns off', () => {
  it('runs a speculative request as before: its room, store and records at once, and nothing discarded', async () => {
    const product = await mount([{ text: [SAYS] }, { text: ['Sure.'] }], { route: { speculativeTurns: false, discardTurn: undefined } });
    const { events } = await turn(product, {});
    expect(events.at(-1)).toEqual({ event: 'done', data: { stopReason: 'complete' } });
    // Stored and announced before the stream's end, as before.
    expect(eventNames(ofTurn(product, 't-1'))).toContain(AGENT_SOCKET_EVENTS.TURN_COMPLETE);
    expect(product.stored.get('t-1')).toEqual([{ role: 'assistant', content: SAYS }]);
    const next = await turn(product, { turnId: 't-2', input: { mode: 'voice' }, supersedes: ['t-1'] });
    expect(next.status).toBe(200);
    expect(product.discards).toEqual([]);
    expect(product.stored.get('t-1')).toEqual([{ role: 'assistant', content: SAYS }]);
  });

  it('runs a turn that is not speculative as before with the mode on', async () => {
    const product = await mount([{ text: [SAYS] }]);
    await turn(product, { input: { mode: 'voice', endOfTurn: { ...SPECULATIVE_END, speculative: false, decidedBy: 'agent' } } });
    expect(product.stored.get('t-1')).toEqual([{ role: 'assistant', content: SAYS }]);
    expect(eventNames(ofTurn(product, 't-1'))).toContain(AGENT_SOCKET_EVENTS.TURN_COMPLETE);
    expect(product.handler.held()).toBe(0);
  });

  it('refuses to mount speculative turns without discardTurn', async () => {
    await expect(mount([], { route: { discardTurn: undefined } })).rejects.toThrow(/speculativeTurns needs discardTurn/);
  });
});
