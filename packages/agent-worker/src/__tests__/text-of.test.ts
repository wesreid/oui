/**
 * Which of a turn's text is its reply (`textOf`), through the real `ai` loop
 * (only the model is a stand-in):
 *
 * - what is streamed is the same under either setting: every round's text as
 *   it is written, each round's end after it. Nothing in a provider's stream
 *   says a round will call a tool before its text has ended, so no text is
 *   held back;
 * - under `final-round`, a round that called tools and went on wrote working
 *   text. Once it ends, that text is not the turn's reply: a tool policy and
 *   `requireReplyBeforeChoice` read only the final rounds' words, and the turn
 *   is stored without it, its calls and their results kept;
 * - under `all`, the default, everything is as it was.
 */
import { describe, expect, it, vi } from 'vitest';
import { AGENT_SOCKET_EVENTS } from '@ouispec/agent-core';
import { REPLY_BEFORE_CHOICE_ERROR, runAgentTurn } from '../orchestrator.js';
import { createToolRegistry, type RegisteredTool } from '../tools/types.js';
import { loadBuiltinTools } from '../tools/builtin-tools.js';
import type { ToolPolicyContext } from '../authz/tool-policy.js';
import type { AgentWorkerConfig, TurnMessage } from '../types.js';
import { respondingOpenAI, type ScriptedReply } from './support/replay.js';

const lookup: RegisteredTool = {
  name: 'invoice_search',
  description: 'Searches the invoices.',
  effect: 'view',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  execute: vi.fn(async () => ({ success: true, data: { matches: 2 } })),
};

const choice = (id: string): ScriptedReply['toolCalls'] => [
  {
    id,
    name: 'present_options',
    args: { context: 'Two invoices are overdue.', prompt: 'Open one?', options: [{ label: 'The first', value: 'inv-1' }] },
  },
];

const search = (id: string): ScriptedReply['toolCalls'] => [{ id, name: 'invoice_search', args: { query: 'overdue' } }];

/** A turn that looks something up, saying so first, then answers. */
const LOOKUP_THEN_ANSWER: ScriptedReply[] = [
  { text: 'Let me look that up.', toolCalls: search('call_s') },
  { text: 'Two invoices are overdue.' },
];

/** Runs a turn the model answers with `replies`: what was streamed, what was stored, and what each model request carried. */
async function turn(replies: ScriptedReply[], extra: Partial<AgentWorkerConfig> = {}) {
  const m = respondingOpenAI((_request, i) => replies[i]);
  const stored: TurnMessage[] = [];
  const streamed: string[] = [];
  const result = await runAgentTurn(
    {
      tools: createToolRegistry([lookup, ...loadBuiltinTools().filter((t) => t.name === 'present_options')]),
      emit: {
        emit: async (_room, event, data) => {
          const d = data as Record<string, unknown>;
          if (event === AGENT_SOCKET_EVENTS.TOKEN) streamed.push(`${d.step}:${d.text}`);
          if (event === AGENT_SOCKET_EVENTS.ROUND_END) streamed.push(`end:${d.step}:${d.calledTools}:${d.final}`);
        },
      },
      systemPrompt: 'You help with a team’s invoices.',
      model: m.model,
      beforeTurnComplete: async ({ newMessages }) => void stored.push(...newMessages),
      ...extra,
    },
    { turnId: 'turn-text-of', conversationId: 'c1', userId: 'u1', accountId: 'a1', socketRoom: 'agent:turn:turn-text-of', content: 'Which invoices are overdue?' },
  );
  return { result, stored, requests: m.requests, streamed: joinPieces(streamed) };
}

/** Consecutive text of one round, as one entry: the stream coalesces pieces however it likes. */
function joinPieces(sequence: string[]): string[] {
  const out: string[] = [];
  for (const entry of sequence) {
    const prev = out.at(-1);
    const step = entry.split(':')[0];
    if (prev && !entry.startsWith('end:') && !prev.startsWith('end:') && prev.split(':')[0] === step) {
      out[out.length - 1] = prev + entry.slice(step.length + 1);
    } else out.push(entry);
  }
  return out;
}

const assistants = (stored: TurnMessage[]) => stored.filter((m) => m.role === 'assistant');

describe('what is streamed', () => {
  it('is the same under either setting: working text streams as it is written, never held for its round’s end', async () => {
    const all = await turn(LOOKUP_THEN_ANSWER);
    const finalRound = await turn(LOOKUP_THEN_ANSWER, { textOf: 'final-round' });
    expect(all.streamed).toEqual(['0:Let me look that up.', 'end:0:true:false', '1:\n\nTwo invoices are overdue.', 'end:1:false:true']);
    expect(finalRound.streamed).toEqual(all.streamed);
  });
});

describe('what is stored', () => {
  it('keeps every round’s text by default', async () => {
    const { stored } = await turn(LOOKUP_THEN_ANSWER);
    expect(assistants(stored).map((m) => m.content)).toEqual(['Let me look that up.', 'Two invoices are overdue.']);
  });

  it("under 'final-round', keeps a working round's calls and their results, not its text", async () => {
    const { stored, requests } = await turn(LOOKUP_THEN_ANSWER, { textOf: 'final-round' });
    expect(stored).toEqual([
      { role: 'assistant', content: null, toolCalls: [{ id: 'call_s', name: 'invoice_search', arguments: { query: 'overdue' } }] },
      { role: 'tool', content: JSON.stringify({ matches: 2 }), toolCallId: 'call_s', name: 'invoice_search' },
      { role: 'assistant', content: 'Two invoices are overdue.' },
    ]);
    // Within the turn the model still reads what it wrote: only what is kept changes.
    const before = requests[1].messages.find((msg) => msg.role === 'assistant');
    expect(JSON.stringify(before?.content)).toContain('Let me look that up.');
  });

  it("under 'final-round', keeps the text of a round that called tools and ended the turn", async () => {
    const { stored, result } = await turn(
      [
        { text: 'Let me look that up.', toolCalls: search('call_s') },
        { text: 'Two are overdue.', toolCalls: choice('call_c') },
      ],
      { textOf: 'final-round' },
    );
    expect(result.stopReason).toBe('present_options');
    expect(assistants(stored).map((m) => m.content)).toEqual([null, 'Two are overdue.']);
  });

  it("under 'final-round', hands the host each round so far without its working text (`afterRound`)", async () => {
    const handed: TurnMessage[][] = [];
    await turn(
      [
        { text: 'Let me look that up.', toolCalls: search('call_1') },
        { text: 'And the older ones.', toolCalls: search('call_2') },
        { text: 'Two invoices are overdue.' },
      ],
      { textOf: 'final-round', afterRound: ({ newMessages }) => void handed.push(newMessages) },
    );
    expect(handed).toHaveLength(2);
    for (const round of handed) expect(assistants(round).map((m) => m.content)).toEqual(round === handed[0] ? [null] : [null, null]);
  });

  it('hands the host each round with its text by default', async () => {
    const handed: TurnMessage[][] = [];
    await turn(LOOKUP_THEN_ANSWER, { afterRound: ({ newMessages }) => void handed.push(newMessages) });
    expect(assistants(handed[0]).map((m) => m.content)).toEqual(['Let me look that up.']);
  });
});

describe('what the turn has said, for policies and a choice waiting for a reply', () => {
  it("under 'final-round', tells a tool policy only the words of the round it is in, once earlier rounds went on", async () => {
    const seen: Array<Pick<ToolPolicyContext, 'toolName' | 'replyText'>> = [];
    await turn(
      [
        { text: 'Let me look that up.', toolCalls: search('call_s') },
        { text: 'Two are overdue.', toolCalls: choice('call_c') },
      ],
      { textOf: 'final-round', toolPolicy: { evaluate: async (ctx) => (seen.push({ toolName: ctx.toolName, replyText: ctx.replyText }), { action: 'allow' }) } },
    );
    expect(seen).toEqual([
      // The round's own words count while it runs: whether it is the last is not known yet.
      { toolName: 'invoice_search', replyText: 'Let me look that up.' },
      { toolName: 'present_options', replyText: 'Two are overdue.' },
    ]);
  });

  it('tells a tool policy every round’s words by default', async () => {
    const seen: string[] = [];
    await turn(
      [
        { text: 'Let me look that up.', toolCalls: search('call_s') },
        { text: 'Two are overdue.', toolCalls: choice('call_c') },
      ],
      { toolPolicy: { evaluate: async (ctx) => (seen.push(ctx.replyText ?? ''), { action: 'allow' }) } },
    );
    expect(seen.at(-1)).toBe('Let me look that up.Two are overdue.');
  });

  it("under 'final-round', sends back a choice whose only words before it were working text", async () => {
    const replies: ScriptedReply[] = [
      { text: 'Let me look that up.', toolCalls: search('call_s') },
      { toolCalls: choice('call_1') },
      { text: 'Two invoices are overdue.', toolCalls: choice('call_2') },
    ];
    const { result, stored, requests } = await turn(replies, { textOf: 'final-round', requireReplyBeforeChoice: true });
    expect(requests).toHaveLength(3);
    expect(result.stopReason).toBe('present_options');
    const results = stored.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content ?? '{}') as Record<string, unknown>);
    expect(results[1]).toMatchObject({ success: false, error: REPLY_BEFORE_CHOICE_ERROR, replyFirst: true });
    expect(assistants(stored).map((m) => m.content)).toEqual([null, null, 'Two invoices are overdue.']);
  });

  it('by default, counts working text as the reply a choice waits for', async () => {
    const { requests } = await turn([{ text: 'Let me look that up.', toolCalls: search('call_s') }, { toolCalls: choice('call_1') }], {
      requireReplyBeforeChoice: true,
    });
    expect(requests).toHaveLength(2);
  });

  it("under 'final-round', says a second empty choice's context as the reply when only working text came before", async () => {
    const { result, stored, streamed } = await turn(
      [{ text: 'Let me look that up.', toolCalls: search('call_s') }, { toolCalls: choice('call_1') }, { toolCalls: choice('call_2') }],
      { textOf: 'final-round', requireReplyBeforeChoice: true },
    );
    expect(result.stopReason).toBe('present_options');
    // The working text was streamed; the card's context is the reply, streamed and stored.
    expect(streamed.join('')).toContain('Let me look that up.');
    expect(streamed.join('')).toContain('Two invoices are overdue.');
    expect(assistants(stored).map((m) => m.content)).toEqual([null, null, 'Two invoices are overdue.']);
  });
});

describe('the setting', () => {
  it('is refused on a turn when it is one the worker does not know, before the model is called', async () => {
    const m = respondingOpenAI(() => ({ text: 'Hello.' }));
    await expect(
      runAgentTurn(
        { tools: createToolRegistry([]), emit: { emit: async () => {} }, systemPrompt: 'x', model: m.model, textOf: 'last' as never },
        { turnId: 't', conversationId: 'c', userId: 'u', accountId: 'a', socketRoom: 'agent:turn:t', content: 'Hi' },
      ),
    ).rejects.toThrow(/textOf must be one of/);
    expect(m.requests).toHaveLength(0);
  });
});
