/**
 * The engines an app's features run on (`models`, `engine-catalog.json`), as
 * knowledge, end to end: a sample app's catalog, its controls and room actions
 * declaring `capability` and `task`, the knowledge the generator emits, and
 * the tab's lookup answering from it.
 *
 * Asked "can the picture generator take a reference picture?", the assistant
 * could not tell: no word of what an engine does reached its knowledge, the
 * search did not join "generator" to "generate", and two pages called the same
 * could not be read by name. The catalog is the app's own input: nothing here
 * names a real product's engine.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { createKnowledgeLookup, resolveKnowledge, type ControlTable, type ManifestAction, type RoomCatalogData } from '@ouispec/bindings';

import { engineIndex, withEngineSettings } from '../src/engines.js';
import { generate, resolveConfig, type GenerateResult, type OuiConfigFile } from '../src/index.js';
import { FIXTURES, TABLE, tempApp } from './fixture-config.js';

const DS = {
  name: '@fixture/ds',
  packageJson: { oui: { agentControls: './dist/agent-controls.json' } },
  files: { 'dist/agent-controls.json': JSON.stringify({ Button: TABLE.Button, NumericScrubField: TABLE.NumericScrubField } satisfies ControlTable) },
};
const ROOM_PACKAGE = {
  name: '@fixture/image-room',
  packageJson: { types: 'index.d.ts' },
  files: { 'index.d.ts': 'export declare function ImageRoom(): unknown;' },
};

const job = { kind: 'job', estimatedDuration: '10 seconds' } as const;

const ROOM: RoomCatalogData = {
  room: 'image-room',
  title: 'Image Editor',
  description: 'A layered picture editor.',
  actions: [
    {
      kind: 'action',
      id: 'generative-remove',
      title: 'Remove',
      description: 'Removes what is selected and fills the area from what surrounds it.',
      control: 'Edit › Remove',
      input: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'What should be there instead, in words. Leave it out to fill from the surroundings.' },
          layer: { type: 'string', description: 'The layer to edit, by id; the active layer when absent.' },
        },
        required: ['layer'],
      },
      effect: job,
      capability: 'image',
      task: 'remove',
    },
    {
      kind: 'action',
      id: 'generative-expand',
      title: 'Generative Expand',
      description: 'Widens the canvas and paints what lies beyond its edges.',
      control: 'Image › Generative Expand',
      input: {
        type: 'object',
        properties: {
          side: { type: 'string', enum: ['left', 'right', 'top', 'bottom'], description: 'Which edge.' },
          // The engine's own setting: its choices, default and words come from the catalog.
          quality: { type: 'integer', 'x-engine-parameter': 'steps' } as Record<string, unknown>,
        },
      },
      effect: job,
      capability: 'image',
      task: 'expand',
    },
    {
      kind: 'action',
      id: 'select-object',
      title: 'Select an object',
      description: 'Selects the object a point is on.',
      control: 'Object Selection tool',
      input: { type: 'object', properties: { x: { type: 'number', 'x-unit': 'px', description: 'Across, from the left.' }, y: { type: 'number', 'x-unit': 'px', description: 'Down, from the top.' } } },
      effect: 'selection',
    },
  ],
  fields: [],
  commands: [],
  observations: [{ id: 'image-document', description: 'Every layer.', schema: { type: 'object' } }],
};

const button = (id: string, label: string, description: string, extra = '') =>
  `<Button agent={{ id: '${id}', description: '${description}'${extra} }} onClick={() => {}}>${label}</Button>`;

const FILES: Record<string, string> = {
  'src/routes.tsx': [
    "import { Route, Routes } from 'react-router';",
    "import { ImageEditorPage, ImageHomePage, ImagesCreatePage, ProfilePage, VoicesPage } from './pages';",
    'export function AppRoutes() {',
    '  return (',
    '    <Routes>',
    '      <Route path="/images/create" element={<ImagesCreatePage />} />',
    '      <Route path="/image" element={<ImageHomePage />} />',
    '      <Route path="/image/:imageId" element={<ImageEditorPage />} />',
    '      <Route path="/profile" element={<ProfilePage />} />',
    '      <Route path="/voices" element={<VoicesPage />} />',
    '    </Routes>',
    '  );',
    '}',
  ].join('\n'),
  'src/nav.ts': [
    'export const NAV = [',
    "  { label: 'Image Studio', route: '/images/create', group: 'Create' },",
    "  { label: 'Image Studio', route: '/image', group: 'Studios' },",
    "  { label: 'Voices', route: '/voices', group: 'Create' },",
    "  { label: 'Profile', route: '/profile', group: 'Account' },",
    '];',
  ].join('\n'),
  'src/pages.tsx': [
    "import { Button, NumericScrubField } from '@fixture/ds';",
    "import { ImageRoom } from '@fixture/image-room';",
    'export function ImagesCreatePage() {',
    `  return <div>${button('images.create.generate', 'Generate', 'Makes pictures from the prompt.', ", capability: 'image', task: 'generate'")}` +
      "<NumericScrubField label=\"Seed\" min={-5} max={99999999999} value={0} agent={{ id: 'images.create.seed', description: 'The seed the next pictures are made with.', capability: 'image', parameter: 'seed' }} onChange={() => {}} /></div>;",
    '}',
    'export function ImageHomePage() {',
    `  return <div>${button('image.home.new', 'New image', 'Starts a new picture in the editor.', ", effect: { kind: 'navigate', to: '/image/:imageId' }")}</div>;`,
    '}',
    'export function ImageEditorPage() {',
    '  return <div><ImageRoom /></div>;',
    '}',
    'export function ProfilePage() {',
    `  return <div>${button('profile.photo.remove', 'Remove photo', 'Removes your profile photo.')}${button('profile.photo.upload', 'Upload photo', 'Sets a new profile photo.')}</div>;`,
    '}',
    'export function VoicesPage() {',
    `  return <div>${button('voices.read', 'Read aloud', 'Reads the script aloud.', ", capability: 'speech'")}</div>;`,
    '}',
  ].join('\n'),
};

function app(files: Record<string, string> = FILES): string {
  const root = tempApp([DS, ROOM_PACKAGE], files['src/routes.tsx']);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  mkdirSync(join(root, 'engines'), { recursive: true });
  copyFileSync(join(FIXTURES, 'engines/engines.json'), join(root, 'engines/engines.json'));
  return root;
}

const settings = (extra: Partial<OuiConfigFile> = {}): OuiConfigFile => ({
  tsconfig: 'tsconfig.json',
  routes: 'src/routes.tsx',
  nav: ['src/nav.ts'],
  designSystem: ['@fixture/ds'],
  apiSpec: null,
  out: 'out',
  models: 'engines/engines.json',
  ...extra,
});

const run = (root: string, extra: Partial<OuiConfigFile> = {}) =>
  generate(resolveConfig(root, settings(extra), { catalogs: [{ package: '@fixture/image-room', hosts: ['ImageRoom'], catalog: ROOM }] }));

type Results = { data: { results: Record<string, unknown>[] } };

describe('the engines an app’s features run on', () => {
  let result: GenerateResult;
  beforeAll(async () => {
    result = await run(app());
  });

  it('generates with no errors', () => {
    expect(result.errors).toEqual([]);
  });

  it('emits a feature each, its variants together, and leaves out an engine people cannot use', () => {
    const engines = result.knowledge.engines!;
    expect(engines.map(e => e.title)).toEqual(['Studio Imaging', 'Studio Voice']);
    const voice = engines[1];
    expect(voice.variants).toEqual(['Natural', 'Expressive']);
    expect(voice.detail.content).toContain('Expressive:\nAvailability: In preview for some accounts.');
    expect(voice.summary.content).toContain('Expressive: In preview for some accounts.');
    expect(JSON.stringify(result.knowledge)).not.toContain('Studio Depth');
  });

  it('says every task, input, setting, limit and prompting rule, in the catalog’s words, and never an engine’s id', () => {
    const imaging = result.knowledge.engines![0];
    const detail = imaging.detail.content;
    expect(detail).toContain(
      '- Generate from a prompt: Makes new pictures from the prompt, following the reference pictures when there are any. ' +
        'Takes Prompt (required); Reference pictures, up to 10. Not Source picture or Selection. Settings: Seed, Quality. ' +
        'Output area: at most 1,048,576 pixels, with two or more reference pictures.',
    );
    expect(detail).toContain(
      "- Reference pictures (picture, up to 10): Pictures the result follows: a person to keep, a product, a style, a background. Name each one's role in the prompt.",
    );
    expect(detail).toContain('- Seed (integer, 0 to 2,147,483,647): The same seed and prompt make the same picture.');
    expect(detail).toContain('- Quality (integer, one of 8 (Draft), 16 (Full), default 16): Draft is about twice as fast.');
    expect(detail).toContain('Limits:\n- Output area: at most 2,088,960 pixels');
    expect(detail).toContain('How to write its prompt:\n- Put text the picture shows in quotation marks, exactly as it should read.');
    expect(imaging.summary.content).toBe(
      "Studio Imaging, an engine the app's features run on: Makes pictures from a prompt, following up to ten reference pictures, and edits a picture: by an instruction in words, by filling or removing what is selected, by widening the canvas, or by lighting it again. " +
        'It does: Generate from a prompt, Edit by instruction, Remove an object, Expand the canvas. ' +
        'Its inputs, settings, limits and how to write its prompt: read "Studio Imaging" whole by its name, as a page is read.',
    );
    const text = JSON.stringify(result.knowledge);
    for (const id of ['pictures-v3', 'voice-a', 'voice-b', 'depth-x']) expect(text).not.toContain(id);
  });

  it('joins each feature to the controls and room actions that run on it, with the task each does', () => {
    const imaging = result.knowledge.engines![0];
    // In the pages' order, each page's own controls before its rooms'.
    expect(imaging.usedBy).toEqual([
      { surface: 'page:ImageEditorPage', page: 'Image Editor', route: '/image/:imageId', tool: 'image_room_generative_remove', title: 'Remove', where: 'Image Editor › Edit › Remove', task: 'Remove an object' },
      { surface: 'page:ImageEditorPage', page: 'Image Editor', route: '/image/:imageId', tool: 'image_room_generative_expand', title: 'Generative Expand', where: 'Image Editor › Image › Generative Expand', task: 'Expand the canvas' },
      { surface: 'page:ImagesCreatePage', page: 'Image Studio', route: '/images/create', tool: 'images_create_generate', title: 'Generate', where: '', task: 'Generate from a prompt' },
      { surface: 'page:ImagesCreatePage', page: 'Image Studio', route: '/images/create', tool: 'images_create_seed', title: 'Seed', where: '' },
    ]);
    expect(result.manifest.surfaces.flatMap(s => s.actions).find(a => a.name === 'images_create_generate')).toMatchObject({ capability: 'image', task: 'generate' });
    expect(result.knowledge.engines![1].usedBy.map(u => u.tool)).toEqual(['voices_read']);
  });

  it('names the feature beside each control on its page, and a room action’s inputs, briefly', () => {
    const create = result.knowledge.pages.find(p => p.surface === 'page:ImagesCreatePage')!;
    expect(create.engines).toEqual(['Studio Imaging']);
    expect(create.detail.content).toContain('- Generate [images_create_generate] Runs on Studio Imaging (Generate from a prompt).');
    const editor = result.knowledge.pages.find(p => p.surface === 'page:ImageEditorPage')!;
    expect(editor.detail.content).toContain(
      '- Remove [image_room_generative_remove]: Edit › Remove. Takes prompt: What should be there instead, in words; layer (required): The layer to edit, by id. Runs on Studio Imaging (Remove an object).',
    );
    expect(editor.detail.content).toContain('- Generative Expand [image_room_generative_expand]: Image › Generative Expand. Takes side: one of left|right|top|bottom; quality: one of 8|16. Runs on Studio Imaging (Expand the canvas).');
    expect(editor.detail.content).toContain('- Select an object [image_room_select_object]: Object Selection tool. Takes x: Across, from the left; y: Down, from the top.');
    expect(result.knowledge.pages.find(p => p.surface === 'page:ProfilePage')!.engines).toBeUndefined();
  });

  it('gives a field and a room input that set an engine setting its range, choices, default and words', () => {
    const actions = result.manifest.surfaces.flatMap(s => s.actions);
    // The catalog's range, narrowed to the control's own.
    expect(actions.find(a => a.name === 'images_create_seed')!.input.properties!.value).toMatchObject({
      type: 'number',
      minimum: 0,
      maximum: 2147483647,
      description: 'Seed: The same seed and prompt make the same picture. From 0 to 2,147,483,647.',
    });
    expect(actions.find(a => a.name === 'image_room_generative_expand')!.input.properties!.quality).toMatchObject({
      type: 'integer',
      enum: [8, 16],
      default: 16,
      description: 'Quality: Draft is about twice as fast.',
    });
  });

  it('carries each used feature’s summary with its page’s knowledge, and no other', () => {
    const titles = (path: string) => resolveKnowledge(result.knowledge, path).entries.map(e => e.title);
    expect(titles('/images/create')).toContain('Studio Imaging: what it can do');
    expect(titles('/images/create')).not.toContain('Studio Voice: what it can do');
    expect(titles('/profile').some(t => t.endsWith(': what it can do'))).toBe(false);
  });

  it('lists every feature on the app’s map, within its budget', () => {
    const map = result.knowledge.overview.content;
    expect(map).toContain(
      "What the app's features run on, each read whole by its name as a page is (what it does, what it takes, its settings and limits): Studio Imaging, Studio Voice.",
    );
    expect(map.length).toBeLessThanOrEqual(8000);
  });

  it('is the same, byte for byte, on every run', async () => {
    const again = await run(app());
    expect(again.knowledge).toEqual(result.knowledge);
    expect(again.manifest.buildId).toBe(result.manifest.buildId);
  });
});

describe('the lookup over a build with engines', () => {
  let result: GenerateResult;
  beforeAll(async () => {
    result = await run(app());
  });
  const at = (path: string) => createKnowledgeLookup({ knowledge: result.knowledge, manifest: result.manifest, location: () => path });
  const find = (path: string, query: string) => (at(path).find({ query }) as Results).data.results;

  it('answers whether the picture generator takes a reference picture: the control that generates, with what it takes, then its feature', () => {
    for (const query of ['does the image generator take a reference image', 'can the picture generator use a source photo']) {
      const results = find('/profile', query);
      expect(results[0], query).toMatchObject({
        tool: 'images_create_generate',
        page: 'Image Studio',
        route: '/images/create',
        way: ['Go to Image Studio (/images/create) with app_navigate.'],
        runsOn: ['Studio Imaging (Generate from a prompt)'],
        takes: ['Prompt (required)', 'Reference pictures, up to 10'],
      });
      expect(results[1], query).toMatchObject({
        kind: 'engine',
        capability: 'Studio Imaging',
        takes: ['Prompt (text)', 'Reference pictures (picture, up to 10)', 'Source picture (picture)', 'Selection (mask)'],
        guide: { page: 'Studio Imaging' },
      });
      expect(results[1].usedBy as string[], query).toContain('Generate [images_create_generate] (Generate from a prompt): Image Studio (/images/create)');
    }
  });

  it('answers what a feature can do, from anywhere, and reads it whole by its name', () => {
    const top = find('/voices', 'what can Studio Imaging do')[0];
    expect(top).toMatchObject({ kind: 'engine', capability: 'Studio Imaging', does: ['Generate from a prompt', 'Edit by instruction', 'Remove an object', 'Expand the canvas'] });
    const guide = at('/voices').guide({ page: 'studio imaging' }) as { success: true; data: { engine: string; text: string } };
    expect(guide.success).toBe(true);
    expect(guide.data.engine).toBe('Studio Imaging');
    expect(guide.data.text).toContain('Tasks:\n- Generate from a prompt:');
    expect(guide.data.text).toContain(
      'Where it is used in the app:\n- Remove [image_room_generative_remove] (Remove an object): Image Editor (/image/:imageId), Image Editor › Edit › Remove\n' +
        '- Generative Expand [image_room_generative_expand] (Expand the canvas): Image Editor (/image/:imageId), Image Editor › Image › Generative Expand\n' +
        '- Generate [images_create_generate] (Generate from a prompt): Image Studio (/images/create)',
    );
  });

  it('finds the editor’s Remove for an object in a photo, above the profile’s own photo controls', () => {
    const results = find('/profile', 'remove an object from a photo');
    expect(results[0]).toMatchObject({ tool: 'image_room_generative_remove', page: 'Image Editor', runsOn: ['Studio Imaging (Remove an object)'] });
    expect(results.findIndex(r => r.tool === 'profile_photo_remove')).toBeGreaterThan(0);
  });

  it('finds a page by what it is called, with the way there', () => {
    const top = find('/profile', 'voices page')[0];
    expect(top).toMatchObject({ kind: 'page', capability: 'Voices', route: '/voices', guide: { page: 'Voices /voices' } });
  });

  it('tells two pages that share a title apart: by route, or as the map writes them', () => {
    const lookup = at('/profile');
    const both = lookup.guide({ page: 'Image Studio' });
    expect(both).toMatchObject({ success: false, error: { code: 'AMBIGUOUS' } });
    expect((both as { error: { message: string } }).error.message).toBe(
      '2 pages are called "Image Studio": "Image Studio /image", "Image Studio /images/create". Name one by its route, or as the map writes it.',
    );
    for (const name of ['Image Studio /image', 'Image Studio (/image)', '/image']) {
      expect((lookup.guide({ page: name }) as { data: { routes: string[] } }).data.routes, name).toEqual(['/image']);
    }
    expect((lookup.guide({ page: 'Image Studio /images/create' }) as { data: { routes: string[] } }).data.routes).toEqual(['/images/create']);
  });
});

describe('declaring what a control runs on', () => {
  const withButton = (extra: string) => ({
    ...FILES,
    'src/pages.tsx': FILES['src/pages.tsx'].replace(", capability: 'speech'", extra),
  });

  it('refuses a capability the catalog does not name, and a task none of its engines does', async () => {
    const unknown = await run(app(withButton(", capability: 'speach'")));
    expect(unknown.errors.map(e => e.message)).toEqual([
      '"voices.read" runs on the capability "speach", which the engine catalog does not name: it names "depth", "image", "speech"',
    ]);
    const task = await run(app(withButton(", capability: 'speech', task: 'sing'")));
    expect(task.errors.map(e => e.message)).toEqual(['"voices.read" does the task "sing", which no engine of "speech" does']);
  });

  it('refuses a setting none of the capability’s engines has, or of another type', async () => {
    const seed = (setting: string) => ({
      ...FILES,
      'src/pages.tsx': FILES['src/pages.tsx'].replace("parameter: 'seed'", `parameter: '${setting}'`),
    });
    const unknown = await run(app(seed('sharpness')));
    expect(unknown.errors.map(e => e.message)).toEqual(['"images.create.seed" sets the setting "sharpness", which no engine of "image" has: they have "seed", "steps"']);
    const voice = await run(app({ ...FILES, 'src/pages.tsx': FILES['src/pages.tsx'].replace(", capability: 'speech'", ", capability: 'speech', parameter: 'speed'") }));
    expect(voice.errors.map(e => e.message)).toEqual(['"voices.read" sets the engine setting "speed", but its input has no value to carry it']);
  });

  it('refuses a setting whose type is not the field’s, and one with no capability', () => {
    const catalog = JSON.parse(readFileSync(join(FIXTURES, 'engines/engines.json'), 'utf8'));
    const field = (extra: Partial<ManifestAction>): ManifestAction => ({
      name: 'f',
      id: 'f',
      source: 'control',
      title: 'F',
      description: 'F.',
      reach: [],
      input: { type: 'object', properties: { value: { type: 'string' } } },
      ...extra,
    });
    const { problems } = withEngineSettings(
      [{ id: 'page:P', kind: 'page', title: 'P', description: 'P.', routes: ['/p'], observations: [], actions: [field({ capability: 'image', parameter: 'seed' }), field({ parameter: 'seed' })] }],
      engineIndex(catalog),
    );
    expect(problems.map(p => p.message)).toEqual([
      'sets "seed", an integer, but its value is string',
      'sets the engine setting "seed" but runs on no capability: declare its `capability`',
    ]);
  });

  it('refuses a task with no capability', async () => {
    const r = await run(app(withButton(", task: 'generate'")));
    expect(r.errors.map(e => e.message)).toContain('"voices.read": `task` names a task of a capability: give its `capability` too');
  });

  it('carries a declaration as written when the app names no catalog, and emits no engines', async () => {
    const { models: _models, ...none } = settings();
    const r = await generate(resolveConfig(app(), none, { catalogs: [{ package: '@fixture/image-room', hosts: ['ImageRoom'], catalog: ROOM }] }));
    expect(r.errors).toEqual([]);
    expect(r.knowledge.engines).toBeUndefined();
    expect(r.manifest.surfaces.flatMap(s => s.actions).find(a => a.name === 'voices_read')).toMatchObject({ capability: 'speech' });
    expect(r.knowledge.pages.every(p => p.engines === undefined)).toBe(true);
    expect(r.knowledge.overview.content).not.toContain('run on');
  });

  it('refuses a catalog that breaks the contract or itself, naming the setting', async () => {
    const root = app();
    writeFileSync(join(root, 'engines/broken.json'), JSON.stringify({ engines: [{ id: 'a', capability: 'x', feature: 'F', description: 'D.', tasks: [{ id: 't', label: 'T', description: 'D.', inputs: { nothing: 'required' } }], inputs: [], parameters: [], limits: [{ label: 'Area' }] }] }));
    const r = await run(root, { models: 'engines/broken.json' });
    expect(r.errors.map(e => e.message)).toEqual(
      expect.arrayContaining([
        'the engine catalog "engines/broken.json": engine a\'s task t names the input nothing, which the engine does not take',
        'the engine catalog "engines/broken.json": engine a: its limit "Area" has neither a min nor a max',
      ]),
    );
    const missing = await run(root, { models: 'engines/none.json' });
    expect(missing.errors[0].message).toMatch(/^models "engines\/none\.json" cannot be read/);
  });
});
