// @vitest-environment node
/**
 * The provider where there is no page: React Native has `window` (the global
 * object itself) and `navigator`, and neither `document`, `window.location`,
 * `sessionStorage` nor `CustomEvent`. It mounts, sends, says where the person
 * is, and returns to the last conversation through the host's own storage.
 */
import React from 'react';
import { create, act, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveConversationStorage, AgentClientConfig, AgentMessageContext } from '@ouispec/agent-core';
import { createFakeSocket } from './fake-socket.js';

vi.mock('socket.io-client', () => ({
  io: () => {
    throw new Error('the test supplies its socket');
  },
}));

const { AgentProvider, useAgent } = await import('../AgentProvider.js');
const { useFeedback } = await import('../../hooks/useFeedback.js');
const { ApprovalCard } = await import('../../approvals/ApprovalCard.js');

let agent: ReturnType<typeof useAgent>;
let feedback: ReturnType<typeof useFeedback>;
function Probe() {
  agent = useAgent();
  feedback = useFeedback();
  return null;
}

let mounted: ReactTestRenderer | null = null;
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('navigator', { product: 'ReactNative' });
  vi.stubGlobal('CustomEvent', undefined);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});
afterEach(async () => {
  await act(async () => mounted?.unmount());
  mounted = null;
  vi.unstubAllGlobals();
});

function hostConfig(extra: Partial<AgentClientConfig> = {}) {
  const sent: { conversationId: string; context: AgentMessageContext }[] = [];
  let made = 0;
  const config: AgentClientConfig = {
    createConversation: async () => ({ conversationId: `new-${++made}` }),
    sendMessage: async ({ conversationId, context }) => {
      sent.push({ conversationId, context });
      return { turnId: `turn-${sent.length}`, socketRoom: `chat:turn:${sent.length}`, roomToken: 'tok' };
    },
    realtime: { url: 'wss://rt.example', getToken: () => 'jwt', createSocket: () => createFakeSocket() },
    ...extra,
  };
  return { config, sent };
}
async function mount(config: AgentClientConfig) {
  await act(async () => {
    mounted = create(React.createElement(AgentProvider, { config }, React.createElement(Probe)));
  });
}
const stored = (conversationId: string) => ({ conversationId, messages: [] });

/** A store that answers when it is told to, as AsyncStorage answers later. */
function slowStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const waiting: (() => void)[] = [];
  const later = <T>(answer: () => T) => new Promise<T>(resolve => waiting.push(() => resolve(answer())));
  const storage: ActiveConversationStorage = {
    getItem: key => later(() => values.get(key) ?? null),
    setItem: (key, value) => later(() => void values.set(key, value)),
    removeItem: key => later(() => void values.delete(key)),
  };
  const answer = () => act(async () => waiting.splice(0).forEach(go => go()));
  return { storage, values, waiting, answer };
}
const KEY = 'agent-sdk.activeConversation';

describe('the provider without a document', () => {
  it('has none of what a page has', () => {
    expect(typeof document).toBe('undefined');
    expect((window as unknown as Record<string, unknown>).location).toBeUndefined();
    expect((window as unknown as Record<string, unknown>).sessionStorage).toBeUndefined();
  });

  it('mounts and sends a message, with no path when the host says none', async () => {
    const { config, sent } = hostConfig();
    await mount(config);
    await act(async () => void (await agent.sendMessage('hello')));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.context.currentPath).toBeUndefined();
  });

  it('says where the person is from config.currentPath, read at each message', async () => {
    let path = '/inbox';
    const { config, sent } = hostConfig({ currentPath: () => path });
    await mount(config);
    await act(async () => void (await agent.sendMessage('one')));
    path = '/inbox/42';
    await act(async () => void (await agent.sendMessage('two')));
    expect(sent.map(s => s.context.currentPath)).toEqual(['/inbox', '/inbox/42']);
    expect(agent.debug.sessionRecord().environment).toMatchObject({ userAgent: 'unknown', url: '/inbox/42' });
  });

  it('says that an export needs a document, and takes feedback without DOM events', async () => {
    await mount(hostConfig().config);
    expect(() => agent.debug.exportSession()).toThrow(/sessionRecord/);
    expect(() => feedback.thumbsUp('turn-1')).not.toThrow();
  });

  it('remembers nothing when the host gives no storage', async () => {
    const getConversation = vi.fn(async (id: string) => stored(id));
    const { config, sent } = hostConfig({ getConversation });
    await mount(config);
    await act(async () => void (await agent.sendMessage('hello')));
    expect(getConversation).not.toHaveBeenCalled();
    expect(sent[0]!.conversationId).toBe('new-1');
  });
});

describe('a conversation remembered in the host’s storage', () => {
  it('is returned to when the storage answers at once', async () => {
    const values = new Map([[KEY, 'conv-7']]);
    const storage: ActiveConversationStorage = {
      getItem: key => values.get(key),
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    };
    const { config } = hostConfig({ getConversation: async id => stored(id), activeConversationStorage: storage });
    await mount(config);
    expect(agent.conversationId).toBe('conv-7');
  });

  it('is returned to when the storage answers later, and a message sent before then goes to it', async () => {
    const { storage, answer } = slowStorage({ [KEY]: 'conv-7' });
    const { config, sent } = hostConfig({ getConversation: async id => stored(id), activeConversationStorage: storage });
    await mount(config);
    expect(agent.conversationId).toBeNull();
    let sending: Promise<unknown> | undefined;
    await act(async () => void (sending = agent.sendMessage('hello')));
    expect(sent).toHaveLength(0);
    await answer();
    await act(async () => void (await sending));
    expect(sent.map(s => s.conversationId)).toEqual(['conv-7']);
  });

  it('gives way to a conversation the person opened while the storage was answering', async () => {
    const { storage, answer } = slowStorage({ [KEY]: 'conv-7' });
    const { config } = hostConfig({
      getConversation: async id => stored(id),
      activeConversationStorage: storage,
    });
    await mount(config);
    await act(async () => void (await agent.switchConversation('conv-9')));
    await answer();
    expect(agent.conversationId).toBe('conv-9');
  });

  it('keeps the last change when the storage is slow, and a failing storage costs only the memory', async () => {
    const { storage, values, answer } = slowStorage();
    const { config } = hostConfig({ getConversation: async id => stored(id), activeConversationStorage: storage });
    await mount(config);
    await answer();
    await act(async () => void (await agent.switchConversation('conv-1')));
    await act(async () => void (await agent.switchConversation('conv-2')));
    await answer();
    await answer();
    expect(values.get(KEY)).toBe('conv-2');

    await act(async () => mounted?.unmount());
    const failing: ActiveConversationStorage = {
      getItem: async () => Promise.reject(new Error('disk')),
      setItem: async () => Promise.reject(new Error('disk')),
      removeItem: async () => Promise.reject(new Error('disk')),
    };
    const second = hostConfig({ getConversation: async id => stored(id), activeConversationStorage: failing });
    await mount(second.config);
    await act(async () => void (await agent.sendMessage('hello')));
    expect(second.sent[0]!.conversationId).toBe('new-1');
  });
});

describe('the approval card without HTML', () => {
  it('draws only the host’s parts, and its button decides', async () => {
    let socket!: ReturnType<typeof createFakeSocket>;
    const { config } = hostConfig();
    config.realtime.createSocket = () => (socket = createFakeSocket());
    const part = (name: string) => (props: Record<string, unknown>) => React.createElement(name, props, props.children as React.ReactNode, props.actions as React.ReactNode);
    const components = { Card: part('NativeCard'), Button: part('NativeButton'), Arguments: part('NativeArguments'), Message: part('NativeMessage') };
    await act(async () => {
      mounted = create(
        React.createElement(AgentProvider, { config }, React.createElement(Probe), React.createElement(ApprovalCard, { components })),
      );
    });
    await act(async () => void (await agent.sendMessage('place it')));
    await act(async () =>
      socket.fire('agent:approval_required', {
        turnId: 'turn-1',
        conversationId: 'new-1',
        approvalId: 'call_1',
        tool: 'orders_place',
        effect: 'transaction',
        destructive: false,
        expiresAt: Date.now() + 60_000,
        timestamp: Date.now(),
        preview: { title: 'Place an order', consequence: 'It cannot be undone.', arguments: [{ name: 'symbol', label: 'Symbol', value: 'ACME' }], readback: 'Place an order.' },
      }),
    );
    const drawn = mounted!.root.findAll(node => typeof node.type === 'string').map(node => node.type as string);
    expect(new Set(drawn)).toEqual(new Set(['NativeCard', 'NativeArguments', 'NativeMessage', 'NativeButton']));
    const [decline, approve] = mounted!.root.findAll(node => (node.type as unknown) === 'NativeButton');
    expect(approve!.props.disabled).toBe(false);
    await act(async () => void decline!.props.onClick());
    expect(socket.emitted.some(e => JSON.stringify(e).includes('call_1'))).toBe(true);
  });
});
