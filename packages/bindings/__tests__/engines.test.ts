/**
 * The engines a build's features run on, as a tab reads them
 * (`engines.ts`, and the lookup and scoping over them): a feature read whole by
 * its name, its uses said only on pages the session may see, its summary
 * carried with the pages that use it, and a control that runs on it found by
 * its task's words.
 */
import { describe, expect, it } from 'vitest';

import type { EngineKnowledge, GeneratedKnowledge, OuiManifest, PageKnowledge } from '@ouispec/contract';

import { createKnowledgeLookup, directingBudgetProblems, directingEntry, engineGuideText, engineUsesText, namedEngine, pageEngines, resolveKnowledge, scopeKnowledge } from '../src/index.js';
import { knowledge as base, manifest as baseManifest } from './support/app-fixture.js';

const imaging: EngineKnowledge = {
  title: 'Sample Imaging',
  capabilities: ['image'],
  summary: { title: 'Sample Imaging: what it can do', content: 'Sample Imaging, an engine the app’s features run on: Makes and edits pictures. It does: Generate, Remove an object.' },
  detail: { title: 'Sample Imaging: everything it can do', content: 'Makes and edits pictures.\nTasks:\n- Generate: Makes pictures.\n- Remove an object: Removes an object or a person from a picture.' },
  tasks: [
    { capability: 'image', id: 'generate', label: 'Generate', description: 'Makes pictures from a prompt.', takes: ['Prompt (required)', 'Reference pictures, up to 4'] },
    { capability: 'image', id: 'remove', label: 'Remove an object', description: 'Removes an object or a person from a picture and fills in behind it.' },
  ],
  inputs: [
    { label: 'Prompt', kind: 'text', description: 'What to make.' },
    { label: 'Reference pictures', kind: 'picture', maxCount: 4, description: 'Pictures the result follows.' },
  ],
  usedBy: [
    { surface: 'page:ImageEditorPage', page: 'Image Editor', route: '/image/:imageId', tool: 'image_studio_generative_remove', title: 'Remove', where: 'Image Studio › Edit › Remove', task: 'Remove an object' },
    { surface: 'page:CharacterDetailPage', page: 'Character Detail', route: '/characters/:id', tool: 'characters_images_add', title: 'Add Images', where: '' },
    { surface: 'shell:StudioShell', page: 'Studio Shell', route: '*', tool: 'shell_capture_website', title: 'Capture a website', where: '' },
  ],
};

/** The app's frame, on every page: what the fixture's knowledge leaves out. */
const frame: PageKnowledge = {
  surface: 'shell:StudioShell',
  routes: ['*'],
  summary: { title: 'Studio Shell', content: 'Studio Shell: The frame.' },
  detail: { title: 'Studio Shell', content: 'The frame.' },
  relationships: null,
  recipes: [],
  adjacent: [],
};

const withEngines = (pages: readonly PageKnowledge[] = base.pages): GeneratedKnowledge => ({
  ...base,
  frames: [frame],
  pages: pages.map(p => (p.surface === 'page:ImageEditorPage' || p.surface === 'page:CharacterDetailPage' ? { ...p, engines: ['Sample Imaging'] } : p)),
  engines: [imaging],
});

/** The fixture's manifest with the editor's Remove declaring what it runs on. */
const manifest: OuiManifest = {
  ...baseManifest,
  surfaces: baseManifest.surfaces.map(s =>
    s.id === 'room:image-studio'
      ? { ...s, actions: s.actions.map(a => (a.name === 'image_studio_generative_remove' ? { ...a, capability: 'image', task: 'remove' } : a)) }
      : s,
  ),
};

describe('a feature’s engines as a tab reads them', () => {
  it('says each control that uses it once, with every page it is on, and the frame as every page', () => {
    expect(engineUsesText(imaging)).toBe(
      'Where it is used in the app:\n' +
        '- Remove [image_studio_generative_remove] (Remove an object): Image Editor (/image/:imageId), Image Studio › Edit › Remove\n' +
        '- Add Images [characters_images_add]: Character Detail (/characters/:id)\n' +
        '- Capture a website [shell_capture_website]: Studio Shell, on every page',
    );
    expect(engineUsesText({ ...imaging, usedBy: [] })).toBe('Nothing in the app runs on it yet.');
    expect(engineGuideText(imaging).startsWith('Sample Imaging: everything it can do\nMakes and edits pictures.')).toBe(true);
  });

  it('is named by its title in any case, or the one title a name starts', () => {
    const other = { ...imaging, title: 'Sample Voice' };
    expect(namedEngine([imaging, other], 'sample imaging')?.title).toBe('Sample Imaging');
    expect(namedEngine([imaging, other], 'Sample I')?.title).toBe('Sample Imaging');
    expect(namedEngine([imaging, other], 'Sample')).toBeNull();
  });

  it('rides with the pages that use it, once, and no other', () => {
    const knowledge = withEngines();
    expect(pageEngines(knowledge, knowledge.pages.find(p => p.surface === 'page:ImageEditorPage')!).map(e => e.title)).toEqual(['Sample Imaging']);
    const titles = (path: string) => resolveKnowledge(knowledge, path).entries.map(e => e.title);
    expect(titles('/image/i_1').filter(t => t === 'Sample Imaging: what it can do')).toHaveLength(1);
    expect(titles('/images')).not.toContain('Sample Imaging: what it can do');
  });

  it('says only the uses on pages the session may see', () => {
    const gated = withEngines(base.pages.map(p => (p.surface === 'page:CharacterDetailPage' ? { ...p, gates: { '/characters/:id': ['cast'], '/characters/:id/:tab': ['cast'] } } : p)));
    const scoped = scopeKnowledge(gated, gate => gate !== 'cast');
    expect(scoped.engines![0].usedBy.map(u => u.tool)).toEqual(['image_studio_generative_remove', 'shell_capture_website']);
    expect(scopeKnowledge(gated, () => true).engines![0].usedBy).toHaveLength(3);
  });
});

/** Two variants, one rule of both, and a control on each page: the editor's runs on one variant only. */
const directed: EngineKnowledge = {
  ...imaging,
  variants: ['Pictures', 'Typography'],
  directing: [
    { variants: ['Pictures'], rules: ['Name each reference picture’s role.'] },
    { variants: ['Pictures', 'Typography'], rules: ['Quote the words the picture shows.', 'For a plain wall, ask for a quiet background.'] },
    { variants: ['Typography'], rules: ['Say how the text is ordered.'] },
  ],
  usedBy: imaging.usedBy.map(u => (u.surface === 'page:ImageEditorPage' ? { ...u, variants: ['Pictures'] } : u)).filter(u => u.surface !== 'shell:StudioShell'),
};
const withDirected = (pages?: readonly PageKnowledge[]): GeneratedKnowledge => ({ ...withEngines(pages), engines: [directed] });

describe('how to direct a feature, where the work is done', () => {
  it('rides with the page, last, with the rules of the variants that page runs on and no others', () => {
    const at = (path: string) => resolveKnowledge(withDirected(), path).entries.at(-1);
    expect(at('/image/i_1')).toEqual({
      kind: 'directing',
      title: 'How to direct Sample Imaging',
      content: 'Pictures:\n- Name each reference picture’s role.\n- Quote the words the picture shows.\n- For a plain wall, ask for a quiet background.',
    });
    // The character's page names no variants: its control may run on any.
    expect(at('/characters/c_1')!.content).toBe(
      'Pictures:\n- Name each reference picture’s role.\nPictures, Typography:\n- Quote the words the picture shows.\n- For a plain wall, ask for a quiet background.\nTypography:\n- Say how the text is ordered.',
    );
    expect(resolveKnowledge(withDirected(), '/images').entries.some(e => e.kind === 'directing')).toBe(false);
  });

  it('is not there for a feature with no rules', () => {
    expect(directingEntry(imaging, new Set(['page:ImageEditorPage']))).toBeNull();
    expect(resolveKnowledge(withEngines(), '/image/i_1').entries.some(e => e.kind === 'directing')).toBe(false);
  });

  it('names every page whose rules are over the limit, counting what it is shown and nothing else', () => {
    const knowledge = withDirected();
    expect(directingBudgetProblems(knowledge)).toEqual([]);
    const shown = (path: string) => resolveKnowledge(knowledge, path).entries.filter(e => e.kind === 'directing').reduce((n, e) => n + e.title.length + e.content.length, 0);
    const character = shown('/characters/c_1');
    const over = directingBudgetProblems(knowledge, character - 1);
    expect(over).toMatchObject([{ surface: 'page:CharacterDetailPage', chars: character, limit: character - 1 }]);
    expect(over[0].message).toContain(`(Sample Imaging ${character})`);
    expect(directingBudgetProblems(knowledge, character)).toEqual([]);
  });

  it('is found by what a person asks for, best first, beside results that do not change', () => {
    const find = (knowledge: GeneratedKnowledge, query: string) =>
      (createKnowledgeLookup({ knowledge, manifest, location: () => '/images' }).find({ query }) as { data: { results: unknown[]; directing?: { rule: string }[]; note?: string } }).data;
    const quiet = find(withDirected(), 'quiet background');
    expect(quiet.directing).toEqual([{ feature: 'Sample Imaging', variants: ['Pictures', 'Typography'], rule: 'For a plain wall, ask for a quiet background.' }]);
    // Nothing the app does matches; the rule does, so the answer does not say nothing matches.
    expect(quiet.note).toBeUndefined();
    // The doing in what is asked is not what is asked about; with what the feature does, one word of the rule is enough.
    for (const query of ['make a background', 'the wall in a generated picture']) expect(find(withDirected(), query).directing, query).toEqual(quiet.directing);
    // One shared word of two says nothing about directing.
    expect(find(withDirected(), 'quiet notifications').directing).toBeUndefined();
    const plain: GeneratedKnowledge = { ...withDirected(), engines: [{ ...directed, directing: undefined }] };
    for (const query of ['remove a picture', 'quote the words in a picture']) expect(find(withDirected(), query).results).toEqual(find(plain, query).results);
  });
});

describe('the lookup over a build’s engines', () => {
  const at = (path: string) => createKnowledgeLookup({ knowledge: withEngines(), manifest, location: () => path });

  it('reads a feature whole by its name, after the pages', () => {
    const answer = at('/images').guide({ page: 'Sample Imaging' }) as { success: true; data: { engine: string; text: string; total: number } };
    expect(answer.data.engine).toBe('Sample Imaging');
    expect(answer.data.text).toContain('Where it is used in the app:\n- Remove [image_studio_generative_remove] (Remove an object)');
    expect(answer.data.total).toBe(engineGuideText(imaging).length);
    // A page's own title is still the page.
    expect((at('/images').guide({ page: 'Image Editor' }) as { data: { page: string } }).data.page).toBe('Image Editor');
  });

  it('names the features beside the pages when it knows no such page', () => {
    const answer = at('/images').guide({ page: 'Nowhere' }) as { error: { code: string; message: string } };
    expect(answer.error.code).toBe('NOT_FOUND');
    expect(answer.error.message).toContain('Features the app runs on: "Sample Imaging".');
  });

  it('finds a control by the words of the task it runs, which are not its own, and says what it runs on', () => {
    const query = 'a person, and what is behind them';
    const results = (at('/images').find({ query }) as { data: { results: Record<string, unknown>[] } }).data.results;
    // The feature that does it, then the control that runs it there.
    expect(results.slice(0, 2).map(r => r.capability)).toEqual(['Sample Imaging', 'Remove']);
    expect(results[1]).toMatchObject({ tool: 'image_studio_generative_remove', runsOn: ['Sample Imaging (Remove an object)'] });
    // Without what it runs on, its own words never say so.
    const plain = createKnowledgeLookup({ knowledge: base, manifest: baseManifest, location: () => '/images' });
    expect((plain.find({ query }) as { data: { results: Record<string, unknown>[] } }).data.results.map(r => r.tool)).not.toContain('image_studio_generative_remove');
  });

  it('gives a feature as a result: what it does, its tasks, what it takes and where it is used', () => {
    const top = (at('/images').find({ query: 'what can Sample Imaging do' }) as { data: { results: Record<string, unknown>[] } }).data.results[0];
    expect(top).toEqual({
      kind: 'engine',
      capability: 'Sample Imaging',
      what: 'Makes and edits pictures. It does: Generate, Remove an object.',
      does: ['Generate', 'Remove an object'],
      takes: ['Prompt (text)', 'Reference pictures (picture, up to 4)'],
      usedBy: [
        'Capture a website [shell_capture_website]: every page',
        'Remove [image_studio_generative_remove] (Remove an object): Image Editor (/image/:imageId), Image Studio › Edit › Remove',
        'Add Images [characters_images_add]: Character Detail (/characters/:id)',
      ],
      guide: { page: 'Sample Imaging' },
    });
  });
});
