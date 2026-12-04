/**
 * What a later turn's model reads of a stopped turn: the stopped note, and,
 * when it made calls, that their results are what it had found. Never its
 * thinking (`TurnStoppedMarker.findings`).
 */
import { describe, expect, it } from 'vitest';

import * as core from '../index.js';
import { turnStoppedNote, turnStoppedResultsNote } from '../index.js';

describe('a stopped turn, as a later turn reads it', () => {
  it('points at its calls’ results as what it had found, with none of its reasoning', () => {
    const note = turnStoppedResultsNote();
    expect(note).toContain('What its calls above returned is what it had found');
    expect(note).toContain('holds unless the newer message changes it');
  });

  it('has no way left to turn a stopped turn’s thinking into text for the model', () => {
    // Replayed as text, a model's own thinking makes Claude decline the rest of the conversation.
    expect(core).not.toHaveProperty('stoppedTurnFindings');
    expect(core).not.toHaveProperty('turnStoppedFindingsNote');
    expect(core).not.toHaveProperty('STOPPED_FINDINGS_MAX_CHARS');
  });

  it('says it was stopped the same way whatever an old marker carries', () => {
    expect(turnStoppedNote({ reason: 'superseded' })).toBe(turnStoppedNote({ reason: 'superseded', findings: 'x' } as never));
  });
});
