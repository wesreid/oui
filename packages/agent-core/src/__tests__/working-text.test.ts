/**
 * The one rule for working text: a round that called tools and was followed
 * by another wrote its text while the turn worked.
 */
import { describe, expect, it } from 'vitest';
import { TEXT_OF, isWorkingRound, readTextOf, workingSteps } from '../index.js';

describe('isWorkingRound', () => {
  it('is a round that called tools and that the turn went on after', () => {
    expect(isWorkingRound({ calledTools: true, final: false })).toBe(true);
    expect(isWorkingRound({ calledTools: true, final: true })).toBe(false);
    expect(isWorkingRound({ calledTools: false, final: true })).toBe(false);
    // A round that called nothing and was not the last (one cut off having said nothing) wrote no working text.
    expect(isWorkingRound({ calledTools: false, final: false })).toBe(false);
  });
});

describe('workingSteps', () => {
  const steps = [{ calls: 1 }, { calls: 0 }, { calls: 2 }, { calls: 1 }];
  const called = (s: { calls: number }) => s.calls > 0;

  it('of an ended turn: every step but the last that called tools', () => {
    expect(workingSteps(steps, called)).toEqual([true, false, true, false]);
    expect(workingSteps([{ calls: 1 }], called)).toEqual([false]);
    expect(workingSteps([], called)).toEqual([]);
  });

  it('of a turn still running: every step so far that called tools', () => {
    expect(workingSteps(steps, called, false)).toEqual([true, false, true, true]);
  });
});

describe('readTextOf', () => {
  it('reads the settings there are, all by default', () => {
    expect(TEXT_OF).toEqual(['all', 'final-round']);
    expect(readTextOf(undefined)).toBe('all');
    expect(readTextOf('final-round')).toBe('final-round');
  });

  it('refuses one it does not know, naming the field and the ones there are', () => {
    expect(() => readTextOf('last')).toThrow('[agent-sdk] textOf must be one of all, final-round, not "last"');
    expect(() => readTextOf(1, 'config.textOf')).toThrow('config.textOf must be one of all, final-round, not 1');
  });
});
