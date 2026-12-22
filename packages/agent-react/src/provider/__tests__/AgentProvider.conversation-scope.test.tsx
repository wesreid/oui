// @vitest-environment jsdom
/**
 * A tab takes a turn's events only from its own conversation.
 *
 * One person, two tabs, each running its own chat. The host gives all of the
 * person's turns one room, so each tab hears the other's turns. In 2 of 18
 * chats a tab briefly showed the "What next?" choices card of the other tab's
 * chat (an `agent:tool_call_complete` carrying `__present_options`), and a
 * click on it would have answered the wrong chat. A turn's id alone cannot
 * tell the two apart: a tab with no turn running has no id to compare. Each
 * turn event now says its conversation, and a tab leaves another
 * conversation's events to the tab running it: its text, calls, thinking,
 * choices, approval card, end and failure.
 */
import React, { useContext } from 'react';
import { act, render, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentClientConfig } from '@ouispec/agent-core';
import { createFakeSocket, type FakeSocket } from './fake-socket.js';

vi.mock('socket.io-client', () => ({
  io: () => {
    throw new Error('Socket.IO must not be used when the host supplies createSocket');
  },
}));

const { AgentProvider, useAgent } = await import('../AgentProvider.js');
const { ApprovalDecisionContext } = await import('../../approvals/decision.js');

afterEach(cleanup);

/** Every turn of the person goes to the person's room, whichever tab started it. */
const PERSON_ROOM = 'person:p1';

interface Tab {
  conversationId: string;
  socket: FakeSocket;
  agent: ReturnType<typeof useAgent>;
  approval: NonNullable<React.ContextType<typeof ApprovalDecisionContext>>;
  /** The turn ids its starts were given, in order. */
  turns: string[];
  /** The next start fails, as a request that never reached the platform. */
  failNextStart: () => void;
}

/** A tab running conversation `conversationId`, its turns in the person's room. */
function openTab(conversationId: string): Tab {
  let failNext = false;
  const tab = { conversationId, turns: [] as string[], failNextStart: () => (failNext = true) } as Tab;
  const config: AgentClientConfig = {
    createConversation: async () => ({ conversationId }),
    sendMessage: async () => {
      if (failNext) {
        failNext = false;
        throw new Error('The platform could not be reached.');
      }
      const turnId = `${conversationId}-turn-${tab.turns.length + 1}`;
      tab.turns.push(turnId);
      return { turnId, socketRoom: PERSON_ROOM, roomToken: 'room-token' };
    },
    realtime: {
      url: 'wss://rt.example',
      getToken: () => 'jwt',
      createSocket: () => (tab.socket = createFakeSocket()),
    },
  };
  function Probe() {
    tab.agent = useAgent();
    tab.approval = useContext(ApprovalDecisionContext)!;
    return null;
  }
  render(React.createElement(AgentProvider, { config }, React.createElement(Probe)));
  return tab;
}

/** What the person's room delivers: every tab's socket hears it. */
function room(tabs: Tab[], event: string, payload: Record<string, unknown>) {
  act(() => {
    for (const tab of tabs) tab.socket.fire(event, payload);
  });
}

async function send(tab: Tab, text: string) {
  await act(async () => {
    await tab.agent.sendMessage(text);
  });
}

/** Whether the tab still listens for turn events: its turn subscription's handlers are on the socket. */
const listening = (tab: Tab) => (tab.socket.handlers.get('agent:tool_call_complete') ?? []).length > 0;

/** What a turn sends when it asks the person to choose, as the worker says it. */
function choices(turnId: string, conversationId: string | null) {
  return {
    turnId,
    ...(conversationId ? { conversationId } : {}),
    toolUseId: `call_options_${turnId}`,
    name: 'present_options',
    result: { __present_options: true, prompt: 'What next?', options: [{ id: 'export', label: 'Export it' }] },
    success: true,
  };
}

/** What a turn sends when it stops at a call for the person's approval. */
function approvalCard(turnId: string, conversationId: string | null) {
  return {
    turnId,
    ...(conversationId ? { conversationId } : { conversationId: '' }),
    approvalId: `call_delete_${turnId}`,
    tool: 'project_delete',
    destructive: true,
    preview: { title: 'Delete the project', arguments: [], readback: 'Delete the project?' },
    expiresAt: Date.now() + 60_000,
  };
}

describe("two tabs of one person, each in its own conversation, in one room", () => {
  it('only the owner shows the choices card and the approval card while the other tab is mid-turn', async () => {
    const a = openTab('conv-a');
    const b = openTab('conv-b');
    await send(a, 'Edit the intro');
    await send(b, 'Make a poster');
    const [aTurn] = a.turns;
    expect(a.agent.isStreaming && b.agent.isStreaming).toBe(true);

    room([a, b], 'agent:tool_call_complete', choices(aTurn, 'conv-a'));
    expect(a.agent.presentedOptions?.prompt).toBe('What next?');
    expect(b.agent.presentedOptions).toBeNull();

    room([a, b], 'agent:approval_required', approvalCard(aTurn, 'conv-a'));
    expect(a.approval.pending?.approvalId).toBe(`call_delete_${aTurn}`);
    expect(b.approval.pending).toBeNull();
  });

  it('only the owner shows them while the other tab is idle, its own turn over', async () => {
    const a = openTab('conv-a');
    const b = openTab('conv-b');
    await send(b, 'Make a poster');
    room([b], 'agent:turn_complete', { turnId: b.turns[0], conversationId: 'conv-b', endReason: 'complete' });
    expect(b.agent.isStreaming).toBe(false);
    await send(a, 'Edit the intro');
    const [aTurn] = a.turns;

    room([a, b], 'agent:tool_call_complete', choices(aTurn, 'conv-a'));
    room([a, b], 'agent:approval_required', approvalCard(aTurn, 'conv-a'));
    expect(a.agent.presentedOptions?.prompt).toBe('What next?');
    expect(a.approval.pending?.approvalId).toBe(`call_delete_${aTurn}`);
    expect(b.agent.presentedOptions).toBeNull();
    expect(b.approval.pending).toBeNull();
  });

  it('an idle tab still listening to a superseded turn takes nothing of another conversation’s turn', async () => {
    const a = openTab('conv-a');
    const b = openTab('conv-b');
    await send(b, 'Make a poster');
    // A second message supersedes the first turn and fails to start: the tab runs no turn, and it still
    // listens to the room of the one it superseded.
    b.failNextStart();
    await send(b, 'No, a flyer');
    expect(b.agent.isStreaming).toBe(false);
    expect(listening(b)).toBe(true);
    const bMessages = b.agent.messages;

    await send(a, 'Edit the intro');
    const [aTurn] = a.turns;
    room([a, b], 'agent:reasoning_started', { turnId: aTurn, conversationId: 'conv-a', reasoningId: 'r1' });
    room([a, b], 'agent:token', { turnId: aTurn, conversationId: 'conv-a', text: 'Here are the cuts.', step: 0 });
    room([a, b], 'agent:tool_call_started', { turnId: aTurn, conversationId: 'conv-a', toolUseId: 'call_cut', name: 'clip_cut', input: {} });
    room([a, b], 'agent:tool_call_complete', { turnId: aTurn, conversationId: 'conv-a', toolUseId: 'call_cut', name: 'clip_cut', result: { ok: true }, success: true });
    room([a, b], 'agent:round_end', { turnId: aTurn, conversationId: 'conv-a', step: 0, calledTools: true, final: true });
    room([a, b], 'agent:tool_call_complete', choices(aTurn, 'conv-a'));
    room([a, b], 'agent:approval_required', approvalCard(aTurn, 'conv-a'));

    expect(a.agent.presentedOptions?.prompt).toBe('What next?');
    expect(a.approval.pending?.approvalId).toBe(`call_delete_${aTurn}`);
    expect(a.agent.messages.some((m) => m.content === 'Here are the cuts.')).toBe(true);
    expect(a.agent.messages.find((m) => m.toolCall?.id === 'call_cut')?.toolCall?.status).toBe('complete');

    expect(b.agent.presentedOptions).toBeNull();
    expect(b.approval.pending).toBeNull();
    expect(b.agent.reasoning).toEqual([]);
    expect(b.agent.messages).toBe(bMessages);

    // Its failure and its end are not this tab's either: no error is said here, and nothing ends.
    room([a, b], 'agent:turn_error', { turnId: aTurn, conversationId: 'conv-a', error: { code: 'X', message: 'It broke.' } });
    room([a, b], 'agent:turn_complete', { turnId: aTurn, conversationId: 'conv-a', endReason: 'complete' });
    expect(b.agent.messages).toBe(bMessages);
    expect(b.agent.lastTurnEnd?.kind).toBe('problem');
    expect(b.agent.lastTurnEnd?.error).toBe('The platform could not be reached.');
  });

  it("the other conversation's text and calls never reach a tab mid-turn", async () => {
    const a = openTab('conv-a');
    const b = openTab('conv-b');
    await send(a, 'Edit the intro');
    await send(b, 'Make a poster');
    const [aTurn] = a.turns;
    const bMessages = b.agent.messages;
    room([a, b], 'agent:token', { turnId: aTurn, conversationId: 'conv-a', text: 'Here are the cuts.', step: 0 });
    room([a, b], 'agent:tool_call_started', { turnId: aTurn, conversationId: 'conv-a', toolUseId: 'call_cut', name: 'clip_cut', input: {} });
    room([a, b], 'agent:turn_error', { turnId: aTurn, conversationId: 'conv-a', error: { code: 'X', message: 'It broke.' } });
    expect(b.agent.messages).toBe(bMessages);
    expect(b.agent.isStreaming).toBe(true);
  });
});

describe('a worker that names no conversation', () => {
  it("a tab mid-turn shows no choices card or approval card of another tab's turn", async () => {
    const a = openTab('conv-a');
    const b = openTab('conv-b');
    await send(a, 'Edit the intro');
    await send(b, 'Make a poster');
    const [aTurn] = a.turns;

    room([a, b], 'agent:tool_call_complete', choices(aTurn, null));
    room([a, b], 'agent:approval_required', approvalCard(aTurn, null));
    expect(a.agent.presentedOptions?.prompt).toBe('What next?');
    expect(a.approval.pending?.approvalId).toBe(`call_delete_${aTurn}`);
    expect(b.agent.presentedOptions).toBeNull();
    expect(b.approval.pending).toBeNull();
  });

  it("a tab's own turn's cards are shown as before", async () => {
    const a = openTab('conv-a');
    await send(a, 'Edit the intro');
    const [aTurn] = a.turns;
    room([a], 'agent:tool_call_complete', choices(aTurn, null));
    expect(a.agent.presentedOptions?.options).toEqual([{ id: 'export', label: 'Export it' }]);
  });

  it('a superseded turn’s choices card is not shown once the next turn runs', async () => {
    const a = openTab('conv-a');
    await send(a, 'Edit the intro');
    await send(a, 'No, the outro');
    const [first, second] = a.turns;
    expect(a.agent.currentTurnId).toBe(second);
    room([a], 'agent:tool_call_complete', choices(first, null));
    expect(a.agent.presentedOptions).toBeNull();
  });
});
