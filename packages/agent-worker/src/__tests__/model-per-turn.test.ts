/**
 * A model chosen for each turn. A host that must call the model as the person
 * the turn is for (their token on a gateway that checks and records the
 * caller) gives `modelFactory`, and every call of that turn goes to what it
 * returns. Through a whole turn: the runtime a host creates, the real
 * orchestrator and `ai` loop, and models scripted through the real
 * `@ai-sdk/openai` package, so what is checked is which model was sent the
 * request.
 */
import { describe, expect, it } from 'vitest';
import { noteTurn, tokens } from './support/note-turn.js';
import { scriptedOpenAIWire } from './support/provider-wire.js';

const says = (text: string) => scriptedOpenAIWire([{ text: [text] }]);

describe('a model chosen for each turn', () => {
  it('is built from who the turn is for, and the turn calls it, not `model`', async () => {
    const fallback = says('from the configured model');
    const personal = says('from the personal model');
    const asked: unknown[] = [];

    const run = await noteTurn({
      tools: [],
      provider: fallback,
      turnId: 'turn-9',
      userId: 'user-7',
      userToken: 'token-7',
      config: {
        modelFactory: (turn) => {
          asked.push(turn);
          return personal.model;
        },
      },
    });

    expect(asked).toEqual([{ userId: 'user-7', accountId: 'account-1', turnId: 'turn-9', userToken: 'token-7' }]);
    expect(personal.requests).toHaveLength(1);
    expect(fallback.requests).toHaveLength(0);
    expect(tokens(run)).toBe('from the personal model');
    expect(run.outcome).toMatchObject({ status: 'completed' });
  });

  it('is asked again for every turn, so two people are never given the same model', async () => {
    const a = says('for a');
    const b = says('for b');
    const byToken: Record<string, ReturnType<typeof says>> = { 'token-a': a, 'token-b': b };
    const config = { modelFactory: (turn: { userToken?: string }) => byToken[turn.userToken!].model };

    const first = await noteTurn({ tools: [], provider: says('unused'), turnId: 'turn-a', userId: 'user-a', userToken: 'token-a', config });
    const second = await noteTurn({ tools: [], provider: says('unused'), turnId: 'turn-b', userId: 'user-b', userToken: 'token-b', config });

    expect(tokens(first)).toBe('for a');
    expect(tokens(second)).toBe('for b');
    expect(a.requests).toHaveLength(1);
    expect(b.requests).toHaveLength(1);
  });

  it('leaves a host without one unchanged: every turn calls `model`', async () => {
    const configured = says('from the configured model');
    const run = await noteTurn({ tools: [], provider: configured, userToken: 'token-1' });
    expect(configured.requests).toHaveLength(1);
    expect(tokens(run)).toBe('from the configured model');
  });

  it('fails the turn when the factory fails, and never falls back to `model`', async () => {
    const fallback = says('from the configured model');
    const run = await noteTurn({
      tools: [],
      provider: fallback,
      userToken: 'token-1',
      config: {
        modelFactory: async () => {
          throw new Error('no credentials for this person');
        },
      },
    });

    // A fallback would be a call made as the wrong identity.
    expect(fallback.requests).toHaveLength(0);
    expect(run.outcome.status).not.toBe('completed');
  });
});
