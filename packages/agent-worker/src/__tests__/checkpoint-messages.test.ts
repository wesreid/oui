/**
 * A running turn's messages, kept after each of its rounds (`checkpointMessages`
 * on the runtime config, `afterRound` on the orchestrator), through the real
 * `ai` loop and a model scripted through the real `@ai-sdk/openai` package.
 *
 * Stored only at its end, a turn whose process died partway through lost every
 * round it had finished, and a host that wanted them rebuilt the turn's
 * messages from its room events. What is checked is what the host is handed
 * after each round, that nothing it does there reaches the turn, and that the
 * turn's own store at its end is unchanged and comes last.
 */
import { describe, expect, it, vi } from 'vitest';
import { runAgentTurn } from '../orchestrator.js';
import { createAgentTurnRunner } from '../runtime/turn-runner.js';
import { createSpeculativeTurn } from '../runtime/speculative.js';
import { createToolRegistry, type RegisteredTool } from '../tools/types.js';
import type { AgentRuntimeConfig, AgentTurnPayload } from '../runtime/types.js';
import type { AgentWorkerConfig, TurnMessage } from '../types.js';
import { respondingOpenAI, type ScriptedReply } from './support/replay.js';

const lookup: RegisteredTool = {
  name: 'inventory_search',
  description: 'Searches the inventory.',
  effect: 'view',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  execute: async (input) => ({ success: true, data: { query: input.query, matches: 2 } }),
};

/** Three rounds: two that call the search, then the reply. */
const THREE_ROUNDS: ScriptedReply[] = [
  { text: 'Let me check the lot.', toolCalls: [{ id: 'call_1', name: 'inventory_search', args: { query: 'blue' } }] },
  { toolCalls: [{ id: 'call_2', name: 'inventory_search', args: { query: 'RAV4' } }] },
  { text: 'We have two blue RAV4s.' },
];

const quiet = { info() {}, warn() {}, error() {}, debug() {} };

/** What a host keeps of a message: enough to compare two stores of the same turn. */
const shape = (messages: TurnMessage[]) =>
  messages.map((m) => ({ role: m.role, content: m.content, calls: m.toolCalls?.map((c) => c.id) ?? [], callId: m.toolCallId ?? null }));

describe('the orchestrator, after each round', () => {
  async function turn(extra: Partial<AgentWorkerConfig>) {
    const m = respondingOpenAI((_request, i) => THREE_ROUNDS[i]);
    let completed: TurnMessage[] | null = null;
    const result = await runAgentTurn(
      {
        tools: createToolRegistry([lookup]),
        emit: { emit: async () => {} },
        systemPrompt: 'You help on a dealer’s site.',
        model: m.model,
        beforeTurnComplete: async ({ newMessages }) => {
          completed = newMessages;
        },
        ...extra,
      },
      { turnId: 'turn-rounds', conversationId: 'c1', userId: 'u1', accountId: 'a1', socketRoom: 'agent:turn:turn-rounds', content: 'Any blue RAV4s?' },
    );
    return { result, completed: completed as TurnMessage[] | null };
  }

  it('hands the host the turn’s messages so far, in order, each call with its result; the last round is left to beforeTurnComplete', async () => {
    const rounds: Array<{ rounds: number; newMessages: TurnMessage[] }> = [];
    const { result, completed } = await turn({ afterRound: ({ rounds: n, newMessages }) => void rounds.push({ rounds: n, newMessages }) });

    expect(result.stopReason).toBe('complete');
    expect(rounds.map((r) => r.rounds)).toEqual([1, 2]);
    expect(shape(rounds[0].newMessages)).toEqual([
      { role: 'assistant', content: 'Let me check the lot.', calls: ['call_1'], callId: null },
      { role: 'tool', content: expect.stringContaining('"matches":2'), calls: [], callId: 'call_1' },
    ]);
    expect(shape(rounds[1].newMessages)).toEqual([
      ...shape(rounds[0].newMessages),
      { role: 'assistant', content: null, calls: ['call_2'], callId: null },
      { role: 'tool', content: expect.stringContaining('"query":"RAV4"'), calls: [], callId: 'call_2' },
    ]);
    // Each is what the turn's own store begins with, in the same form.
    expect(completed).toEqual(result.newMessages);
    for (const r of rounds) expect(result.newMessages.slice(0, r.newMessages.length)).toEqual(r.newMessages);
    expect(shape(result.newMessages).at(-1)).toEqual({ role: 'assistant', content: 'We have two blue RAV4s.', calls: [], callId: null });
  });

  it('goes on when the host’s hook throws or rejects, and stores the same turn', async () => {
    const plain = await turn({});
    const throwing = await turn({
      afterRound: () => {
        throw new Error('the database is away');
      },
    });
    const rejecting = await turn({ afterRound: (async () => Promise.reject(new Error('the database is away'))) as never });

    for (const t of [throwing, rejecting]) {
      expect(t.result.stopReason).toBe('complete');
      expect(t.result.rounds).toBe(3);
      expect(shape(t.completed!)).toEqual(shape(plain.completed!));
    }
  });
});

describe('the turn runner’s checkpointMessages', () => {
  const PAYLOAD: AgentTurnPayload = {
    turnId: 't1',
    conversationId: 'c1',
    userId: 'u1',
    accountId: 'a1',
    socketRoom: 'agent:turn:t1',
    content: 'Any blue RAV4s?',
  };

  function runner(extra: Partial<AgentRuntimeConfig<{ name: string }>>) {
    const m = respondingOpenAI((_request, i) => THREE_ROUNDS[i]);
    const persistMessages = vi.fn<AgentRuntimeConfig<{ name: string }>['persistMessages']>(async () => {});
    const config: AgentRuntimeConfig<{ name: string }> = {
      model: m.model,
      realtime: { url: 'http://127.0.0.1:1', apiKey: 'realtime-key', emit: { emit: async () => {} } },
      systemPrompt: () => 'You help on a dealer’s site.',
      tools: [lookup],
      getDb: async () => ({ name: 'the store' }),
      getHistory: async () => [],
      persistMessages,
      logger: quiet,
      approvals: { store: { create: async () => {}, redeem: async () => ({ ok: false, reason: 'used', error: 'used' }), status: async () => null } },
      // Nobody stops the turn: the first question is answered at once.
      stops: {
        client: {
          watch: (_t, _u, signal, onChecked) => {
            onChecked?.();
            return new Promise((resolve) => signal.addEventListener('abort', () => resolve(null), { once: true }));
          },
        },
      },
      ...extra,
    };
    return { run: createAgentTurnRunner(config), persistMessages };
  }

  it('is given the turn, its store’s handle and its messages after each round, in order; the turn’s own store is unchanged', async () => {
    const checkpoints: Array<{ turnId: string; conversationId: string; rounds: number; messages: TurnMessage[]; db: { name: string } }> = [];
    const kept = runner({ checkpointMessages: async (input) => void checkpoints.push(input) });
    const plain = runner({});

    expect(await kept.run.run(PAYLOAD)).toMatchObject({ status: 'completed', rounds: 3 });
    await plain.run.run(PAYLOAD);

    expect(checkpoints.map(({ turnId, conversationId, rounds, db }) => ({ turnId, conversationId, rounds, db }))).toEqual([
      { turnId: 't1', conversationId: 'c1', rounds: 1, db: { name: 'the store' } },
      { turnId: 't1', conversationId: 'c1', rounds: 2, db: { name: 'the store' } },
    ]);
    expect(checkpoints.map((c) => c.messages.map((m) => m.toolCallId ?? m.toolCalls?.[0]?.id))).toEqual([
      ['call_1', 'call_1'],
      ['call_1', 'call_1', 'call_2', 'call_2'],
    ]);

    // Called once, at the end, with the whole turn: what a turn without the hook stores.
    expect(kept.persistMessages).toHaveBeenCalledTimes(1);
    const stored = kept.persistMessages.mock.calls[0][0].messages;
    expect(shape(stored)).toEqual(shape(plain.persistMessages.mock.calls[0][0].messages));
    expect(stored.slice(0, checkpoints[1].messages.length)).toEqual(checkpoints[1].messages);
    expect(stored).toHaveLength(5);
  });

  it('logs what the hook throws, and the turn completes and stores as it would have', async () => {
    const warn = vi.fn();
    const checkpointMessages = vi.fn(async () => {
      throw new Error('the database is away');
    });
    const { run, persistMessages } = runner({ checkpointMessages, logger: { ...quiet, warn } });

    expect(await run.run(PAYLOAD)).toMatchObject({ status: 'completed', rounds: 3 });
    expect(checkpointMessages).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith('[agent-sdk] checkpointMessages failed; the turn goes on', expect.objectContaining({ turnId: 't1', error: 'the database is away' }));
    expect(persistMessages).toHaveBeenCalledTimes(1);
    expect(persistMessages.mock.calls[0][0].messages).toHaveLength(5);
  });

  it('lets a checkpoint still being written land before the turn’s own store, and starts none after it', async () => {
    const order: string[] = [];
    const { run, persistMessages } = runner({
      // A slow store: the model's next two rounds end while it writes the first.
      checkpointMessages: async ({ rounds }) => {
        order.push(`checkpoint ${rounds} begun`);
        await new Promise((resolve) => setTimeout(resolve, 150));
        order.push(`checkpoint ${rounds} written`);
      },
    });
    persistMessages.mockImplementation(async () => void order.push('stored'));

    expect(await run.run(PAYLOAD)).toMatchObject({ status: 'completed', rounds: 3 });
    await new Promise((resolve) => setTimeout(resolve, 200));

    // The second round's checkpoint waited behind the first, and the turn's own store, which holds it, took its place.
    expect(order).toEqual(['checkpoint 1 begun', 'checkpoint 1 written', 'stored']);
    expect(persistMessages.mock.calls[0][0].messages).toHaveLength(5);
  });

  it('leaves a checkpoint that never settles behind, and the turn is still stored', async () => {
    const warn = vi.fn();
    const { run, persistMessages } = runner({ checkpointMessages: () => new Promise<void>(() => {}), logger: { ...quiet, warn } });

    expect(await run.run(PAYLOAD)).toMatchObject({ status: 'completed', rounds: 3 });
    expect(persistMessages).toHaveBeenCalledTimes(1);
    expect(persistMessages.mock.calls[0][0].messages).toHaveLength(5);
    expect(warn).toHaveBeenCalledWith('[agent-sdk] checkpointMessages failed; the turn goes on', expect.objectContaining({ error: 'not written within 5000 ms' }));
  }, 15_000);

  it('is refused when it is not a function, before any turn', () => {
    expect(() => runner({ checkpointMessages: 'yes' as never })).toThrow('[agent-sdk] checkpointMessages must be a function');
  });

  it('holds a speculative turn’s checkpoints with its store: written in order once taken, never once cancelled', async () => {
    const neverWritten = vi.fn();
    const cancelled = runner({ checkpointMessages: neverWritten });
    const gate = createSpeculativeTurn('t1', () => {});
    // The turn runs to its end while held: its rounds have ended, and nothing of them is written yet.
    expect(await cancelled.run.run(PAYLOAD, { speculative: gate })).toMatchObject({ status: 'completed', rounds: 3 });
    expect(neverWritten).not.toHaveBeenCalled();
    gate.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(neverWritten).not.toHaveBeenCalled();
    expect(cancelled.persistMessages).not.toHaveBeenCalled();

    const order: string[] = [];
    const taken = runner({ checkpointMessages: async ({ rounds }) => void order.push(`checkpoint ${rounds}`) });
    taken.persistMessages.mockImplementation(async () => void order.push('stored'));
    const takenGate = createSpeculativeTurn('t1', () => {});
    await taken.run.run(PAYLOAD, { speculative: takenGate });
    expect(order).toEqual([]);
    await takenGate.take();
    expect(order).toEqual(['checkpoint 1', 'checkpoint 2', 'stored']);
  });
});
