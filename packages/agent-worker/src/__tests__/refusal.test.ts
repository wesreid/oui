/**
 * A step the model declines (finish reason `content-filter`: Bedrock's
 * `content_filtered`, the API's `refusal`), through the real `ai` loop. Only
 * the model is a stand-in.
 *
 * On dev (2026-12-04) a PA chat answered nothing to four messages in a row.
 * Each turn's one step was declined after a few dozen tokens of thinking, the
 * stream ended as if the turn were done, and the turn completed having said,
 * called and stored nothing: no reply, no error, an input box waiting. The
 * declined step's output is discarded, it is not run again (the same request
 * is declined the same way), and the person is told.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { AGENT_SOCKET_EVENTS } from '@ouispec/agent-core';
import type { AgentTurnInput, AgentWorkerConfig } from '../types.js';
import { createToolRegistry, type RegisteredTool } from '../tools/types.js';

type PromptPart = { type: string; text?: string };
type PromptMessage = { role: string; content: string | PromptPart[] };

const usage = (output: number) => ({
  inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: output, text: 0, reasoning: output },
});

/** One step of the stand-in model. `declined` may carry the text streamed before the decline. */
type Step = { call: string } | { say: string } | { declined: string };

function chunksOf(step: Step, n: number) {
  if ('declined' in step) {
    return [
      { type: 'stream-start', warnings: [] },
      { type: 'reasoning-start', id: 'r' },
      { type: 'reasoning-delta', id: 'r', delta: 'Considering the request' },
      { type: 'reasoning-end', id: 'r' },
      ...(step.declined
        ? [
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: step.declined },
            { type: 'text-end', id: 't' },
          ]
        : []),
      { type: 'finish', finishReason: { unified: 'content-filter', raw: 'content_filtered' }, usage: usage(121) },
    ];
  }
  if ('call' in step) {
    return [
      { type: 'stream-start', warnings: [] },
      { type: 'tool-call', toolCallId: `call-${n}`, toolName: step.call, input: '{}' },
      { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage: usage(40) },
    ];
  }
  return [
    { type: 'stream-start', warnings: [] },
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: step.say },
    { type: 'text-end', id: 't' },
    { type: 'finish', finishReason: { unified: 'stop', raw: 'end_turn' }, usage: usage(20) },
  ];
}

/** A model that takes these steps, one per call, and fails the test if called more often. */
function scripted(steps: Step[]) {
  const prompts: PromptMessage[][] = [];
  const model = new MockLanguageModelV4({
    doStream: async (options: { prompt: unknown }) => {
      prompts.push(structuredClone(options.prompt) as PromptMessage[]);
      const step = steps[prompts.length - 1];
      if (!step) throw new Error(`The model was called ${prompts.length} times; the script has ${steps.length} steps`);
      return { stream: simulateReadableStream({ chunks: chunksOf(step, prompts.length) as never[] }) };
    },
  } as never);
  return { model, prompts };
}

const designNew: RegisteredTool = {
  name: 'voices_design_new',
  description: 'Start a new voice design',
  inputSchema: { type: 'object', properties: {} },
  execute: vi.fn(async () => ({ success: true, data: { ok: true } })),
};

async function turn(model: unknown) {
  const tokens: string[] = [];
  /** The turn's text and round ends, in order: `step:text` and `end:step:final`. */
  const rounds: string[] = [];
  const done: Array<Record<string, unknown>> = [];
  const config: AgentWorkerConfig = {
    tools: createToolRegistry([designNew]),
    emit: {
      emit: vi.fn(async (_room: string, event: string, data: unknown) => {
        const d = data as { text: string; step: number; final: boolean };
        if (event === 'agent:token') {
          tokens.push(d.text);
          rounds.push(`${d.step}:${d.text}`);
        }
        if (event === 'agent:round_end') rounds.push(`end:${d.step}:${d.final}`);
        if (event === AGENT_SOCKET_EVENTS.TURN_COMPLETE) done.push(data as Record<string, unknown>);
      }),
    },
    model: model as AgentWorkerConfig['model'],
    systemPrompt: 'You are the assistant.',
  };
  const input: AgentTurnInput = {
    turnId: 'turn-refused',
    conversationId: 'conv-1',
    userId: 'user-1',
    accountId: 'acct-1',
    socketRoom: 'agent:turn:turn-refused',
    content: 'so you need to redo the georgia woman and the irish bostonian man',
  };
  const { runAgentTurn } = await import('../orchestrator.js');
  const result = await runAgentTurn(config, input);
  return { result, reply: tokens.join(''), rounds, done };
}

const REFUSED = /^I couldn’t continue with that: the model declined to answer this part of our conversation/;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('a step the model declines', () => {
  it('ends the turn with the person told, stored as the reply, never silent, and is not run again', async () => {
    const { model, prompts } = scripted([{ declined: '' }]);
    const { result, reply, rounds, done } = await turn(model);

    expect(prompts).toHaveLength(1);
    expect(reply).toMatch(REFUSED);
    // The declined round is not the turn's last word; the round that says so is.
    expect(rounds).toEqual(['end:0:false', `1:${reply}`, 'end:1:true']);
    expect(result.stopReason).toBe('refused');
    expect(result.newMessages).toEqual([{ role: 'assistant', content: reply }]);
    // The room hears how it ended, as a problem the panel shows.
    expect(done.at(-1)).toMatchObject({ endReason: 'refused' });
  });

  it('keeps what the turn did before the decline, and none of the declined step’s partial text', async () => {
    const { model } = scripted([{ call: 'voices_design_new' }, { declined: 'I will redo Odessa by' }]);
    const { result } = await turn(model);

    expect(result.stopReason).toBe('refused');
    const stored = result.newMessages.map((m) => [m.role, m.content]);
    expect(stored).toEqual([
      ['assistant', null],
      ['tool', expect.any(String)],
      ['assistant', expect.stringMatching(REFUSED)],
    ]);
    expect(JSON.stringify(result.newMessages)).not.toContain('I will redo Odessa by');
    // Every call counts: the declined one cost its tokens.
    expect(result.rounds).toBe(2);
  });
});
