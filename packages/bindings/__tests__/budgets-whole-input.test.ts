/**
 * An index entry's budget holds what the build writes for it (its id and title, the rest bounded by rule),
 * without what it takes said whole (`inputWhole`, oui-spec 0.19), which is bounded by rule and counted in the
 * surface's index that carries it. With it in, studio-ui's build failed on 99 entries (2026-11-30): 46 of
 * Image Studio's, 18 of Document Studio's, none of them over for its id or its title.
 */
import { describe, expect, it } from 'vitest';
import { indexEntry, jsonBytes } from 'oui-spec/spec';

import { BUDGETS, manifestBudgetProblems, offeredAction, type Budgets, type ManifestAction, type ManifestSurface } from '../src/index.js';

/** Image Studio's lens blur as studio-ui's build declares it: its line said "+1 more", so its entry says it whole. */
const lensBlur: ManifestAction = {
  name: 'image_studio_lens_blur',
  id: 'image-studio/action/lens-blur',
  source: 'room-action',
  title: 'Lens blur',
  description:
    'Blurs the picture by depth, as a lens with a shallow focus does: what is at the focus stays sharp, and the farther a part is from it the more it blurs.',
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      depthLayerId: { type: 'string', description: 'The depth map layer to work from, by id.' },
      focus: { type: 'number', minimum: 0, maximum: 1, 'x-unit': 'fraction' },
      focusPoint: { type: 'array', items: { type: 'number', 'x-unit': 'px' }, minItems: 2, maxItems: 2 },
      radius: { type: 'number', minimum: 1, maximum: 200, 'x-unit': 'px' },
      range: { type: 'number', minimum: 0, maximum: 1, 'x-unit': 'fraction' },
    },
  },
  reach: [],
};
const room = (actions: ManifestAction[]): ManifestSurface => ({
  id: 'room:image-studio',
  kind: 'room',
  title: 'Image Studio',
  description: 'A picture',
  routes: ['/image/:imageId'],
  actions,
  observations: [],
});

describe('an index entry that says what its action takes whole', () => {
  const entry = indexEntry(offeredAction(lensBlur));
  const { inputWhole, ...written } = entry;

  it('is held to its budget by what the build writes for it, and its surface counts it whole', () => {
    expect(inputWhole).toBe('depthLayerId?, focus?: 0–1 fraction, focusPoint?: [px]×2, radius?: 1–200 px, range?: 0–1 fraction');
    const writtenBytes = jsonBytes(written);
    const wholeBytes = jsonBytes(entry);
    expect(wholeBytes).toBeGreaterThan(writtenBytes);
    const problems = (budgets: Partial<Budgets>) => manifestBudgetProblems({ surfaces: [room([lensBlur])] }, { ...BUDGETS, ...budgets });
    expect(problems({ indexEntryBytes: writtenBytes })).toEqual([]);
    expect(problems({ indexEntryBytes: writtenBytes - 1 }).map((p) => [p.kind, p.bytes])).toEqual([['index-entry', writtenBytes]]);
    expect(problems({ surfaceIndexBytes: wholeBytes })).toEqual([]);
    expect(problems({ surfaceIndexBytes: wholeBytes - 1 }).map((p) => [p.kind, p.bytes])).toEqual([['surface-index', wholeBytes]]);
  });

  it('still fails an id or a title too long, whatever it takes', () => {
    const long = { ...lensBlur, name: `image_studio_${'very_long_name_'.repeat(20)}`, title: 'A title '.repeat(20) };
    const [problem] = manifestBudgetProblems({ surfaces: [room([long])] });
    expect(problem).toMatchObject({ kind: 'index-entry', limit: BUDGETS.indexEntryBytes });
    expect(problem.message).toMatch(/Shorten its id or its title\.$/);
  });
});
