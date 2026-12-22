/**
 * Every turn event says the conversation it belongs to.
 *
 * A host may give all of one person's turns one room, so each of their tabs
 * hears every turn. A tab then takes a turn's text, calls, thinking, choices,
 * approval card and end only from its own conversation (`@ouispec/agent-react`),
 * which it can tell only when each event says it. Checked here through the
 * real `ai` loop (only the model is a stand-in) and through the runner's own
 * events: a host's reply, a failed turn, and what the host's filter and
 * observer are given.
 */
import { describe, expect, it, vi } from 'vitest';
import { AGENT_SOCKET_EVENTS } from '@ouispec/agent-core';
import { runAgentTurn } from '../orchestrator.js';
import { createAgentTurnRunner } from '../runtime/turn-runner.js';
import { conversationEmitAdapter } from '../emit/conversation.js';
import { createToolRegistry } from '../tools/types.js';
import { loadBuiltinTools } from '../tools/builtin-tools.js';
import type { RealtimeEmitAdapter } from '../emit/types.js';
import type { AgentRuntimeConfig, AgentTurnPayload } from '../runtime/types.js';
import { respondingOpenAI } from './support/replay.js';

type Sent = { room: string; event: string; data: Record<string, unknown> };

function capture(): { sent: Sent[]; adapter: RealtimeEmitAdapter } {
  const sent: Sent[] = [];
  return { sent, adapter: { emit: async (room, event, data) => void sent.push({ room, event, data: data as Record<string, unknown> }) } };
}

const TURN_EVENTS = new Set<string>(Object.values(AGENT_SOCKET_EVENTS));

describe('conversationEmitAdapter', () => {
  it('stamps each turn event with the conversation, and leaves everything else as it is', async () => {
    const { sent, adapter } = capture();
    const emit = conversationEmitAdapter(adapter, 'conv-1');
    await emit.emit('person:p1', AGENT_SOCKET_EVENTS.TOKEN, { turnId: 't1', text: 'Hi', step: 0, timestamp: 1 });
    // The approval card says its conversation itself: that is kept.
    await emit.emit('person:p1', AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED, { turnId: 't1', conversationId: 'conv-1', approvalId: 'call_1' });
    // Not a turn event, or not a payload: passed through untouched.
    await emit.emit('person:p1', 'oui:dispatch', { requestId: 'r1', turnId: 't1' });
    await emit.emit('person:p1', AGENT_SOCKET_EVENTS.TOKEN, 'not a payload');

    expect(sent).toEqual([
      { room: 'person:p1', event: AGENT_SOCKET_EVENTS.TOKEN, data: { turnId: 't1', text: 'Hi', step: 0, timestamp: 1, conversationId: 'conv-1' } },
      { room: 'person:p1', event: AGENT_SOCKET_EVENTS.APPROVAL_REQUIRED, data: { turnId: 't1', conversationId: 'conv-1', approvalId: 'call_1' } },
      { room: 'person:p1', event: 'oui:dispatch', data: { requestId: 'r1', turnId: 't1' } },
      { room: 'person:p1', event: AGENT_SOCKET_EVENTS.TOKEN, data: 'not a payload' },
    ]);
  });

  it('does not change the payload it was given', async () => {
    const { adapter } = capture();
    const payload = { turnId: 't1', text: 'Hi' };
    await conversationEmitAdapter(adapter, 'conv-1').emit('r', AGENT_SOCKET_EVENTS.TOKEN, payload);
    expect(payload).toEqual({ turnId: 't1', text: 'Hi' });
  });

  it('is the adapter itself when there is no conversation to say', () => {
    const { adapter } = capture();
    expect(conversationEmitAdapter(adapter, '')).toBe(adapter);
  });
});

describe("a turn's events, through the real loop", () => {
  it('each says its conversation, the choices card among them', async () => {
    const { sent, adapter } = capture();
    const m = respondingOpenAI(() => ({
      text: 'Which format?',
      toolCalls: [{ id: 'call_opts', name: 'present_options', args: { context: 'Two formats fit.', prompt: 'Which format?', options: [{ label: 'Poster', value: 'poster' }] } }],
    }));
    const result = await runAgentTurn(
      {
        tools: createToolRegistry(loadBuiltinTools().filter((t) => t.name === 'present_options')),
        emit: adapter,
        systemPrompt: 'You help.',
        model: m.model,
      },
      { turnId: 'turn-1', conversationId: 'conv-1', userId: 'u1', accountId: 'a1', socketRoom: 'person:p1', content: 'Make me something' },
    );
    expect(result.stopReason).toBe('present_options');

    const turnEvents = sent.filter((s) => TURN_EVENTS.has(s.event));
    expect(turnEvents.map((s) => s.event)).toEqual(
      expect.arrayContaining([
        AGENT_SOCKET_EVENTS.TOKEN,
        AGENT_SOCKET_EVENTS.TOOL_CALL_STARTED,
        AGENT_SOCKET_EVENTS.TOOL_CALL_COMPLETE,
        AGENT_SOCKET_EVENTS.ROUND_END,
        AGENT_SOCKET_EVENTS.TURN_COMPLETE,
      ]),
    );
    for (const s of turnEvents) expect(s.data, s.event).toMatchObject({ turnId: 'turn-1', conversationId: 'conv-1' });
    const card = sent.find((s) => s.event === AGENT_SOCKET_EVENTS.TOOL_CALL_COMPLETE)!;
    expect(card.data.result).toMatchObject({ __present_options: true });
  });
});

describe("the runner's own events", () => {
  const TURN: AgentTurnPayload = {
    turnId: 't1',
    conversationId: 'conv-1',
    userId: 'u1',
    accountId: 'a1',
    socketRoom: 'person:p1',
    content: 'Hello',
  };

  function config(emit: RealtimeEmitAdapter, extra: Partial<AgentRuntimeConfig<object>> = {}): AgentRuntimeConfig<object> {
    return {
      model: 'provider/model-id',
      realtime: { url: 'http://127.0.0.1:1', apiKey: 'realtime-key', emit },
      systemPrompt: () => 'You help.',
      tools: [],
      getDb: vi.fn(async () => ({})),
      getHistory: async () => [],
      persistMessages: vi.fn(async () => {}),
      logger: { info() {}, warn() {}, error() {}, debug() {} },
      approvals: { store: { create: async () => {}, redeem: async () => ({ ok: false, reason: 'used', error: 'used' }), status: async () => null } },
      stops: { client: { watch: (_t, _u, signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve(null), { once: true })) } },
      uiActions: { channel: { request: vi.fn() } as never },
      ...extra,
    };
  }

  it("a host's reply says its conversation, and the host's filter and observer see it as the room does", async () => {
    const { sent, adapter } = capture();
    const filtered: Array<Record<string, unknown>> = [];
    const observed: Array<Record<string, unknown>> = [];
    const runner = createAgentTurnRunner(
      config(adapter, {
        filterEvent: (_event, data) => {
          filtered.push(data);
          return data;
        },
      }),
    );
    const outcome = await runner.reply(TURN, 'Here you are.', { observe: (_event, data) => void observed.push(data as Record<string, unknown>) });
    expect(outcome.status).toBe('completed');
    expect(sent.map((s) => s.event)).toEqual([AGENT_SOCKET_EVENTS.TOKEN, AGENT_SOCKET_EVENTS.ROUND_END, AGENT_SOCKET_EVENTS.TURN_COMPLETE]);
    for (const seen of [sent.map((s) => s.data), filtered, observed]) {
      expect(seen).toHaveLength(3);
      for (const data of seen) expect(data).toMatchObject({ turnId: 't1', conversationId: 'conv-1' });
    }
  });

  it('a failed turn says its conversation', async () => {
    const { sent, adapter } = capture();
    const runner = createAgentTurnRunner(
      config(adapter, {
        getDb: async () => {
          throw new Error('no database');
        },
      }),
    );
    const outcome = await runner.run(TURN);
    expect(outcome.status).toBe('failed');
    expect(sent).toEqual([
      expect.objectContaining({ event: AGENT_SOCKET_EVENTS.TURN_ERROR, data: expect.objectContaining({ turnId: 't1', conversationId: 'conv-1' }) }),
    ]);
  });
});
