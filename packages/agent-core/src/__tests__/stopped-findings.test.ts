/**
 * What a stopped turn had worked out (`TurnStoppedMarker.findings`), as the
 * turn that follows it reads it.
 */
import { describe, expect, it } from 'vitest';

import { STOPPED_FINDINGS_MAX_CHARS, stoppedTurnFindings, turnStoppedFindingsNote, turnStoppedNote } from '../index.js';

describe('a stopped turn’s findings', () => {
  it('are its thinking, trimmed, and nothing when it thought nothing', () => {
    expect(stoppedTurnFindings('  The gallery has no rename.\n')).toBe('The gallery has no rename.');
    expect(stoppedTurnFindings('')).toBeUndefined();
    expect(stoppedTurnFindings(' \n\n ')).toBeUndefined();
  });

  it('keep the end of a long thinking, from a paragraph or sentence that starts within it', () => {
    const thinking = `${'First I looked at the layers panel. '.repeat(80)}\n\nThe gallery has no rename: I must say so.`;
    const kept = stoppedTurnFindings(thinking)!;
    expect(kept.length).toBeLessThanOrEqual(STOPPED_FINDINGS_MAX_CHARS + 1);
    expect(kept.startsWith('…First I looked')).toBe(true);
    expect(kept.endsWith('The gallery has no rename: I must say so.')).toBe(true);
    // One unbroken run of words is cut where the limit falls.
    const run = stoppedTurnFindings('x'.repeat(STOPPED_FINDINGS_MAX_CHARS * 2))!;
    expect(run).toBe(`…${'x'.repeat(STOPPED_FINDINGS_MAX_CHARS)}`);
  });

  it('are read after the stopped note, as what still holds for the newer message', () => {
    const note = turnStoppedFindingsNote('The gallery has no rename.');
    expect(note).toContain('had not yet told the person: The gallery has no rename.');
    expect(note).toContain('tell the person what it found that bears on what they ask now');
    // The stopped note itself is unchanged by findings: a store that kept only the mark still matches it.
    expect(turnStoppedNote({ reason: 'superseded' })).toBe(turnStoppedNote({ reason: 'superseded', findings: 'x' } as never));
  });
});
