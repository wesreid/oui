/**
 * `prefetchToolCalls` (tools/prefetch.ts): the tool calls a host makes at the
 * start of a turn, before the model's first step, through the runtime a host
 * creates, the real orchestrator and `ai` loop, and a model scripted through
 * the real `@ai-sdk/openai` package.
 *
 * What is checked is what the model is given in its first request (the calls
 * and their results, so it answers in one round), what the host stores (the
 * same, as the turn's first assistant tool call and tool results), that the
 * calls run side by side and through the normal tool path (validation, the
 * host's policy, the approval rule), and that a call needing approval is
 * dropped without asking anyone.
 */
import { describe, expect, it } from 'vitest';
import { AGENT_SOCKET_EVENTS } from '@ouispec/agent-core';
import { noteTurn, scriptedOpenAIModel } from './support/note-turn.js';
import { readPrefetchCalls, MAX_PREFETCH_CALLS, type PrefetchTurn } from '../tools/prefetch.js';
import { isReadOnlyTool } from '../tools/read-only.js';
import type { RegisteredTool } from '../tools/types.js';
import type { ToolPolicy } from '../authz/tool-policy.js';

const ASKED = 'Do you have a blue RAV4 hybrid, and what are your hours today?';
const ANSWER = 'Yes: a blue RAV4 Hybrid, stock T1234, at $26,795. We are open until 8 pm today.';

interface Lookups {
  tools: RegisteredTool[];
  ran: string[];
  /** When each call started and ended, in order. */
  timeline: string[];
}

/** The dealer's tools: two lookups that wait for each other (so they only finish when run side by side), and a sale. */
function dealerTools(options: { barrier?: boolean } = {}): Lookups {
  const ran: string[] = [];
  const timeline: string[] = [];
  let arrived = 0;
  let open!: () => void;
  const bothStarted = new Promise<void>((resolve) => (open = resolve));
  const lookup = (name: string, data: Record<string, unknown>, required: string[] = []): RegisteredTool => ({
    name,
    effect: 'view',
    description: name,
    inputSchema: {
      type: 'object',
      properties: Object.fromEntries(required.map((key) => [key, { type: 'string' }])),
      required,
      additionalProperties: false,
    },
    async execute(input) {
      timeline.push(`start:${name}`);
      if (options.barrier) {
        if (++arrived === 2) open();
        await Promise.race([bothStarted, new Promise((_, reject) => setTimeout(() => reject(new Error(`${name} ran alone`)), 2_000))]);
      }
      ran.push(name);
      timeline.push(`end:${name}`);
      return { success: true, data: { ...data, ...input } };
    },
  });
  return {
    ran,
    timeline,
    tools: [
      lookup('search_inventory', { vehicles: [{ stock: 'T1234', model: 'RAV4 Hybrid', colour: 'blue', price: 26795 }] }, ['query']),
      lookup('store_hours', { today: '9 am – 8 pm' }),
      {
        name: 'reserve_vehicle',
        effect: { kind: 'transaction' },
        description: 'Take a deposit to reserve a vehicle.',
        inputSchema: { type: 'object', properties: { stock: { type: 'string' } }, required: ['stock'], additionalProperties: false },
        async execute(input) {
          ran.push('reserve_vehicle');
          return { success: true, data: { reserved: input.stock } };
        },
      },
      {
        name: 'note_interest',
        effect: 'mutate',
        description: 'Note what the caller is interested in.',
        inputSchema: { type: 'object', properties: { model: { type: 'string' } }, additionalProperties: false },
        async execute() {
          ran.push('note_interest');
          return { success: true, data: { noted: true } };
        },
      },
    ],
  };
}

type ChatBody = { messages: Array<{ role: string; content?: unknown; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>; tool_call_id?: string }> };

/** The first request's assistant tool calls, and the results given for them. */
function prefetchedIn(request: unknown) {
  const messages = (request as ChatBody).messages;
  const calls = messages.filter((m) => m.role === 'assistant' && m.tool_calls).flatMap((m) => m.tool_calls!);
  const results = messages.filter((m) => m.role === 'tool');
  return { messages, calls, results };
}

describe('prefetchToolCalls', () => {
  it('runs the calls side by side before the first step, gives them and their results to the model, and the model answers in one round', async () => {
    const dealer = dealerTools({ barrier: true });
    const provider = scriptedOpenAIModel([{ text: ANSWER }]);
    const asked: PrefetchTurn[] = [];
    const run = await noteTurn({
      tools: dealer.tools,
      provider,
      content: ASKED,
      context: { currentPath: '/inventory', input: { mode: 'voice', language: 'en-US' } },
      config: {
        prefetchToolCalls: (turn) => {
          asked.push(turn);
          return [
            { name: 'search_inventory', input: { query: 'blue RAV4 hybrid' } },
            { name: 'store_hours', input: {} },
          ];
        },
      },
    });

    // The hook is told the turn.
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      turnId: 'turn-note-1',
      conversationId: 'conv-1',
      userId: 'user-1',
      accountId: 'account-1',
      text: ASKED,
      channel: 'chat',
      speculative: false,
      input: { mode: 'voice', language: 'en-US' },
      context: { currentPath: '/inventory' },
    });
    expect(asked[0].signal).toBeInstanceOf(AbortSignal);

    // Side by side: each waited for the other to start (the barrier would have failed it otherwise).
    expect(dealer.timeline.slice(0, 2).sort()).toEqual(['start:search_inventory', 'start:store_hours']);
    expect(dealer.ran.sort()).toEqual(['search_inventory', 'store_hours']);

    // One round: the model was given the calls and their results in its first request.
    expect(provider.requests).toHaveLength(1);
    const first = prefetchedIn(provider.requests[0]);
    expect(first.calls.map((c) => [c.function.name, JSON.parse(c.function.arguments)])).toEqual([
      ['search_inventory', { query: 'blue RAV4 hybrid' }],
      ['store_hours', {}],
    ]);
    expect(first.results.map((r) => r.tool_call_id)).toEqual(first.calls.map((c) => c.id));
    expect(String(first.results[0].content)).toContain('T1234');
    expect(String(first.results[1].content)).toContain('9 am – 8 pm');
    // After the person's message, as the turn's own first step.
    const lastUser = first.messages.map((m) => m.role).lastIndexOf('user');
    expect(first.messages.findIndex((m) => m.tool_calls)).toBeGreaterThan(lastUser);
    for (const call of first.calls) expect(call.id).toMatch(/^oui_prefetch_[0-9a-f]+$/);

    // Stored as the turn's first assistant tool call and its tool results, then the answer.
    expect(run.stored.map((m) => m.role)).toEqual(['assistant', 'tool', 'tool', 'assistant']);
    expect(run.stored[0]).toMatchObject({
      role: 'assistant',
      content: null,
      toolCalls: [
        { id: first.calls[0].id, name: 'search_inventory', arguments: { query: 'blue RAV4 hybrid' } },
        { id: first.calls[1].id, name: 'store_hours', arguments: {} },
      ],
    });
    expect(run.stored.slice(1, 3).map((m) => [m.toolCallId, m.name])).toEqual([
      [first.calls[0].id, 'search_inventory'],
      [first.calls[1].id, 'store_hours'],
    ]);
    expect(run.stored[3]).toEqual({ role: 'assistant', content: ANSWER });
    expect(run.recorded?.rounds).toBe(1);

    // The room is told of each call as a prefetch.
    const started = run.events.filter((e) => e.event === AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED);
    expect(started.map((e) => [e.data.name, e.data.prefetched])).toEqual([
      ['search_inventory', true],
      ['store_hours', true],
    ]);
  });

  it('is asked while the history is read, before the model is called', async () => {
    const order: string[] = [];
    const provider = scriptedOpenAIModel([{ text: ANSWER }]);
    let historyRead!: () => void;
    const read = new Promise<void>((resolve) => (historyRead = resolve));
    await noteTurn({
      tools: dealerTools().tools,
      provider,
      content: ASKED,
      config: {
        getHistory: async () => {
          order.push('history:start');
          await Promise.race([read, new Promise((resolve) => setTimeout(resolve, 500))]);
          order.push('history:end');
          return [{ role: 'user', content: ASKED }];
        },
        prefetchToolCalls: () => {
          order.push('prefetch:asked');
          historyRead();
          return [{ name: 'store_hours', input: {} }];
        },
      },
    });
    expect(order.indexOf('prefetch:asked')).toBeLessThan(order.indexOf('history:end'));
  });

  it('runs each call through the normal path: a call the policy denies, or whose input is invalid, is recorded as failed', async () => {
    const dealer = dealerTools();
    const provider = scriptedOpenAIModel([{ text: 'We are open until 8 pm.' }]);
    const policy: ToolPolicy = {
      evaluate: async ({ toolName }) => (toolName === 'store_hours' ? { action: 'deny', reason: 'Hours are not shared on this line.' } : { action: 'allow' }),
    };
    const run = await noteTurn({
      tools: dealer.tools,
      provider,
      content: ASKED,
      config: {
        toolPolicy: policy,
        prefetchToolCalls: () => [
          { name: 'search_inventory', input: { colour: 'blue' } },
          { name: 'store_hours', input: {} },
        ],
      },
    });
    expect(dealer.ran).toEqual([]);
    const first = prefetchedIn(provider.requests[0]);
    expect(first.calls.map((c) => c.function.name)).toEqual(['search_inventory', 'store_hours']);
    expect(String(first.results[0].content)).toMatch(/query|invalid|required/i);
    expect(String(first.results[1].content)).toContain('Hours are not shared on this line.');
    expect(run.stored.filter((m) => m.role === 'tool')).toHaveLength(2);
    const complete = run.events.filter((e) => e.event === AGENT_SOCKET_EVENTS.TOOL_CALL_COMPLETE);
    expect(complete.map((e) => [e.data.name, e.data.success])).toEqual([
      ['search_inventory', false],
      ['store_hours', false],
    ]);
  });

  it('drops a call that needs approval, by its effect or by the policy, without asking anyone; the model may still make it', async () => {
    const dealer = dealerTools();
    const asked: unknown[] = [];
    const provider = scriptedOpenAIModel([{ text: ANSWER }]);
    const run = await noteTurn({
      tools: dealer.tools,
      provider,
      content: ASKED,
      config: {
        toolPolicy: { evaluate: async ({ toolName }) => (toolName === 'note_interest' ? { action: 'require_approval', reason: 'Ask first.' } : { action: 'allow' }) },
        approvals: {
          store: {
            create: async (record: unknown) => {
              asked.push(record);
            },
            redeem: async () => ({ ok: false, reason: 'used', error: 'used' }),
            status: async () => null,
          },
        } as never,
        prefetchToolCalls: () => [
          { name: 'reserve_vehicle', input: { stock: 'T1234' } },
          { name: 'note_interest', input: { model: 'RAV4' } },
          { name: 'store_hours', input: {} },
        ],
      },
    });
    expect(asked).toEqual([]);
    expect(dealer.ran).toEqual(['store_hours']);
    const first = prefetchedIn(provider.requests[0]);
    expect(first.calls.map((c) => c.function.name)).toEqual(['store_hours']);
    expect(run.stored.flatMap((m) => m.toolCalls ?? []).map((c) => c.name)).toEqual(['store_hours']);
    // The model is still offered both tools.
    const offered = ((provider.requests[0] as { tools?: Array<{ function: { name: string } }> }).tools ?? []).map((t) => t.function.name);
    expect(offered).toEqual(expect.arrayContaining(['reserve_vehicle', 'note_interest']));
    expect(provider.requests).toHaveLength(1);
  });

  it('drops a call to a tool the turn does not have, and prefetches nothing when the hook throws', async () => {
    const dropped = await noteTurn({
      tools: dealerTools().tools,
      provider: scriptedOpenAIModel([{ text: ANSWER }]),
      content: ASKED,
      config: { prefetchToolCalls: () => [{ name: 'not_a_tool', input: {} }] },
    });
    expect(dropped.stored).toEqual([{ role: 'assistant', content: ANSWER }]);

    const provider = scriptedOpenAIModel([{ text: ANSWER }]);
    const thrown = await noteTurn({
      tools: dealerTools().tools,
      provider,
      content: ASKED,
      config: {
        prefetchToolCalls: () => {
          throw new Error('inventory index offline');
        },
      },
    });
    expect(thrown.outcome.status).toBe('completed');
    expect(thrown.stored).toEqual([{ role: 'assistant', content: ANSWER }]);
    expect(prefetchedIn(provider.requests[0]).calls).toEqual([]);
  });

  it('changes nothing when the hook returns no calls', async () => {
    const run = await noteTurn({
      tools: dealerTools().tools,
      provider: scriptedOpenAIModel([{ text: ANSWER }]),
      content: ASKED,
      config: { prefetchToolCalls: async () => [] },
    });
    expect(run.stored).toEqual([{ role: 'assistant', content: ANSWER }]);
    expect(run.events.some((e) => e.event === AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED)).toBe(false);
  });
});

describe('readPrefetchCalls', () => {
  it('keeps well-formed calls, up to the limit, and counts the rest refused', () => {
    const many = Array.from({ length: MAX_PREFETCH_CALLS + 2 }, (_, i) => ({ name: `t${i}`, input: {} }));
    expect(readPrefetchCalls(many).calls).toHaveLength(MAX_PREFETCH_CALLS);
    const read = readPrefetchCalls([{ name: 'ok', input: { a: 1 } }, { name: '', input: {} }, { name: 'x', input: [] }, null, 'call']);
    expect(read.calls).toEqual([{ name: 'ok', input: { a: 1 } }]);
    expect(read.refused).toHaveLength(4);
    expect(readPrefetchCalls('not a list').calls).toEqual([]);
  });
});

describe('isReadOnlyTool', () => {
  const tool = (extra: Partial<RegisteredTool>): RegisteredTool => ({
    name: 't',
    description: 't',
    inputSchema: { type: 'object', properties: {} },
    execute: async () => ({ success: true, data: {} }),
    ...extra,
  });
  it('follows the declared readOnly, else an effect that only reads', () => {
    expect(isReadOnlyTool(tool({ effect: 'view' }))).toBe(true);
    expect(isReadOnlyTool(tool({ effect: 'navigate' }))).toBe(true);
    expect(isReadOnlyTool(tool({ effect: 'edit' }))).toBe(false);
    expect(isReadOnlyTool(tool({ effect: 'mutate' }))).toBe(false);
    expect(isReadOnlyTool(tool({ effect: { kind: 'transaction' } }))).toBe(false);
    expect(isReadOnlyTool(tool({}))).toBe(false);
    expect(isReadOnlyTool(tool({ effect: 'mutate', readOnly: true }))).toBe(true);
    expect(isReadOnlyTool(tool({ effect: 'view', readOnly: false }))).toBe(false);
  });
});
