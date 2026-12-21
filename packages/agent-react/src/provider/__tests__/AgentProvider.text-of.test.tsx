// @vitest-environment jsdom
/**
 * Working text in the live view (`AgentClientConfig.textOf`): text is shown
 * as it streams under either setting. With `final-round`, a round that called
 * tools and went on (`round_end`, `final: false`) marks how far the turn's
 * working text reaches (`workingChars`); nothing shown is taken away.
 */
import React from 'react';
import { act, render, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentClientConfig, TextOf } from '@ouispec/agent-core';
import { createFakeSocket, type FakeSocket } from './fake-socket.js';

vi.mock('socket.io-client', () => ({
  io: () => {
    throw new Error('the host supplies createSocket');
  },
}));

const { AgentProvider, useAgent } = await import('../AgentProvider.js');

let agent: ReturnType<typeof useAgent>;
function Probe() {
  agent = useAgent();
  return null;
}
afterEach(cleanup);

async function started(textOf?: TextOf) {
  let made: FakeSocket | null = null;
  const config: AgentClientConfig = {
    createConversation: async () => ({ conversationId: 'conv-1' }),
    sendMessage: async () => ({ turnId: 'turn-1', socketRoom: 'chat:turn:turn-1', roomToken: 'tok-1' }),
    realtime: {
      url: 'wss://rt.example',
      getToken: () => 'jwt',
      createSocket: () => {
        made = createFakeSocket();
        return made;
      },
    },
    ...(textOf ? { textOf } : {}),
  };
  render(React.createElement(AgentProvider, { config }, React.createElement(Probe)));
  await act(async () => {
    await agent.sendMessage('Which invoices are overdue?');
  });
  return made as unknown as FakeSocket;
}

const reply = () => agent.messages.filter((m) => m.role === 'assistant').at(-1);

/** A turn that says it will look, looks, and answers: each event delivered and rendered before the next. */
function lookupThenAnswer(socket: FakeSocket, after?: () => void) {
  const fire = (event: string, data: Record<string, unknown>) => act(() => socket.fire(event, { turnId: 'turn-1', ...data }));
  fire('agent:token', { text: 'Let me look that up.', step: 0 });
  after?.();
  fire('agent:round_end', { step: 0, calledTools: true, final: false });
  fire('agent:token', { text: '\n\nTwo invoices are overdue.', step: 1 });
  fire('agent:round_end', { step: 1, calledTools: false, final: true });
  fire('agent:turn_complete', {});
}

describe("textOf 'final-round' in the live view", () => {
  it('shows working text as it streams, keeps it, and marks how far it reaches', async () => {
    const socket = await started('final-round');
    let midTurn: string | null | undefined;
    lookupThenAnswer(socket, () => void (midTurn = reply()?.content));
    // Shown the moment it arrived, before its round's end said a tool call followed.
    expect(midTurn).toBe('Let me look that up.');
    const message = reply();
    expect(message?.content).toBe('Let me look that up.\n\nTwo invoices are overdue.');
    expect(message?.workingChars).toBe('Let me look that up.'.length);
    expect(message?.content?.slice(message.workingChars)).toBe('\n\nTwo invoices are overdue.');
  });

  it('marks nothing when the turn wrote nothing while it worked', async () => {
    const socket = await started('final-round');
    act(() => {
      socket.fire('agent:round_end', { turnId: 'turn-1', step: 0, calledTools: true, final: false });
      socket.fire('agent:token', { turnId: 'turn-1', text: 'Two invoices are overdue.', step: 1 });
      socket.fire('agent:round_end', { turnId: 'turn-1', step: 1, calledTools: false, final: true });
      socket.fire('agent:turn_complete', { turnId: 'turn-1' });
    });
    expect(reply()?.content).toBe('Two invoices are overdue.');
    expect(reply()).not.toHaveProperty('workingChars');
  });

  it('marks nothing for a round that called tools and ended the turn', async () => {
    const socket = await started('final-round');
    act(() => {
      socket.fire('agent:token', { turnId: 'turn-1', text: 'Two are overdue.', step: 0 });
      socket.fire('agent:round_end', { turnId: 'turn-1', step: 0, calledTools: true, final: true });
      socket.fire('agent:turn_complete', { turnId: 'turn-1' });
    });
    expect(reply()).not.toHaveProperty('workingChars');
  });
});

describe('by default', () => {
  it('shows the same text and marks nothing', async () => {
    const socket = await started();
    lookupThenAnswer(socket);
    expect(reply()?.content).toBe('Let me look that up.\n\nTwo invoices are overdue.');
    expect(reply()).not.toHaveProperty('workingChars');
  });
});

describe("a history stored by a worker set to textOf 'final-round'", () => {
  it('reads back with the call and the final words, and no working text, as the worker stored it', async () => {
    const { storedToAgentMessages } = await import('../stored-messages.js');
    const at = '2026-03-01T17:00:00Z';
    const shown = storedToAgentMessages([
      { id: 'm1', role: 'user', content: 'Which invoices are overdue?', createdAt: at },
      { id: 'm2', role: 'assistant', content: null, toolCalls: [{ id: 'call_s', name: 'invoice_search', arguments: { query: 'overdue' } }], createdAt: at },
      { id: 'm3', role: 'tool', content: JSON.stringify({ matches: 2 }), toolCallId: 'call_s', createdAt: at },
      { id: 'm4', role: 'assistant', content: 'Two invoices are overdue.', createdAt: at },
    ]);
    expect(shown.map((m) => [m.role, m.content])).toEqual([
      ['user', 'Which invoices are overdue?'],
      ['tool', null],
      ['assistant', 'Two invoices are overdue.'],
    ]);
    expect(shown.find((m) => m.role === 'tool')?.toolCall).toMatchObject({ name: 'invoice_search', status: 'complete', result: { matches: 2 } });
  });
});
