/**
 * The kind of item each action acts on (`ManifestAction.itemType`,
 * `ManifestSurface.itemType`), as the app declares it.
 *
 * On 2026-11-30 a person on a gallery of generated images asked the assistant
 * to name "these untitled images". The app-wide search answered "rename image"
 * with the rename of the asset library's images and the name field of a
 * layered picture in the image editor: other kinds of item, which share only
 * the word "image". Nothing said so, and the assistant renamed four layered
 * pictures the person had never pointed at. The build now records what kind of
 * item each action acts on, from what the page declares (an `AgentEntity`'s
 * type, or the named type its list's rows are), and the search says it with
 * every result, and says plainly when nothing it found acts on the kind the
 * person's page lists.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { createKnowledgeLookup, type ControlTable, type ManifestAction, type ManifestSurface } from '@ouispec/bindings';

import { generate, resolveConfig } from '../src/index.js';
import { TABLE, tempApp } from './fixture-config.js';

const CONTROLS: ControlTable = { Button: TABLE.Button, Input: TABLE.Input, Modal: TABLE.Modal, DropdownMenu: TABLE.DropdownMenu };

const DS = {
  name: '@fixture/ds',
  packageJson: { oui: { agentControls: './dist/agent-controls.json' } },
  files: { 'dist/agent-controls.json': JSON.stringify(CONTROLS) },
};
/** The agent SDK's entity wrapper, as its published types declare it. */
const AGENT_REACT = {
  name: '@ouispec/agent-react',
  packageJson: { types: './index.d.ts' },
  files: {
    'index.d.ts': [
      "import type { ReactNode } from 'react';",
      'export declare function AgentEntity(props: { type: string; id: string; intents?: string[]; displayContext?: Record<string, unknown>; children?: ReactNode }): JSX.Element;',
    ].join('\n'),
  },
};

const ROUTES = [
  "import { Route, Routes } from 'react-router';",
  "import { ImagesPage } from './ImagesPage';",
  "import { AssetsPage } from './AssetsPage';",
  "import { ImageHomePage, ImageEditorPage } from './ImageStudio';",
  "import { CharacterPage } from './CharacterPage';",
  'export function AppRoutes() {',
  '  return (',
  '    <Routes>',
  '      <Route path="/images" element={<ImagesPage />} />',
  '      <Route path="/assets" element={<AssetsPage />} />',
  '      <Route path="/image" element={<ImageHomePage />} />',
  '      <Route path="/image/:imageId" element={<ImageEditorPage />} />',
  '      <Route path="/characters/:id" element={<CharacterPage />} />',
  '    </Routes>',
  '  );',
  '}',
].join('\n');

const FILES: Record<string, string> = {
  'src/types.ts': [
    'export interface GalleryItem { id: string; name: string | null; prompt: string | null; tags: string[] }',
    'export interface AssetImage { id: string; name: string }',
    'export interface LayeredImageSummary { id: string; name: string }',
    '/** A choice of the date filter: it has an id, but it is an option, not an item of the app. */',
    "export interface DateRangeOption { id: string; label: string }",
  ].join('\n'),
  // A gallery whose rows each stand for a generated image, declared by AgentEntity; each row's tags are strings.
  'src/ImagesPage.tsx': [
    "import { Button, DropdownMenu } from '@fixture/ds';",
    "import { AgentEntity } from '@ouispec/agent-react';",
    "import type { DateRangeOption, GalleryItem } from './types';",
    "const RANGES: DateRangeOption[] = [{ id: 'day', label: 'Last day' }, { id: 'week', label: 'Last week' }];",
    '/** The images the account has generated. */',
    'export function ImagesPage({ items }: { items: GalleryItem[] }) {',
    '  return (',
    '    <div>',
    '      {RANGES.map(r => (',
    "        <Button key={r.id} agent={{ id: 'images.range', description: 'Show only images made in a period', item: { key: r.id, title: r.label } }} onClick={() => {}}>{r.label}</Button>",
    '      ))}',
    '      {items.map(item => (',
    '        <AgentEntity key={item.id} type="GalleryItem" id={item.id}>',
    "          <Button agent={{ id: 'images.open', description: 'Open an image in the detail panel', item: { key: item.id, title: item.name ?? 'Untitled image' } }} onClick={() => {}}>Open</Button>",
    '          {item.tags.map(tag => (',
    "            <Button key={tag} agent={{ id: 'images.tag', description: 'Show only images with this tag', item: { key: tag, title: tag } }} onClick={() => {}}>{tag}</Button>",
    '          ))}',
    '        </AgentEntity>',
    '      ))}',
    '    </div>',
    '  );',
    '}',
  ].join('\n'),
  // A library whose rows are typed, with no AgentEntity: a row's Rename opens a dialog outside the list.
  'src/AssetsPage.tsx': [
    "import { useState } from 'react';",
    "import { Button, Input, Modal } from '@fixture/ds';",
    "import type { AssetImage } from './types';",
    '/** The account’s uploaded images. */',
    'export function AssetsPage({ images }: { images: AssetImage[] }) {',
    '  const [renaming, setRenaming] = useState<AssetImage | null>(null);',
    '  return (',
    '    <div>',
    '      {images.map(image => (',
    "        <Button key={image.id} agent={{ id: 'assets.images.rename', description: 'Open the dialog that renames an image', item: { key: image.id, title: image.name } }} onClick={() => setRenaming(image)}>Rename</Button>",
    '      ))}',
    `      <Modal open={renaming !== null} onClose={() => setRenaming(null)} title="Rename image" agent={{ id: 'assets.images.rename.close', description: 'Close the rename dialog without renaming' }}>`,
    "        <Input label=\"Name\" onChange={() => {}} agent={{ id: 'assets.images.rename.name', description: 'The image’s new name' }} />",
    "        <Button agent={{ id: 'assets.images.rename.confirm', description: 'Rename the image to the name given' }} onClick={() => setRenaming(null)}>Rename</Button>",
    '      </Modal>',
    '    </div>',
    '  );',
    '}',
  ].join('\n'),
  // A studio whose home lists layered pictures (AgentEntity), and whose editor's address opens one.
  'src/ImageStudio.tsx': [
    "import { Button, Input } from '@fixture/ds';",
    "import { AgentEntity } from '@ouispec/agent-react';",
    "import type { LayeredImageSummary } from './types';",
    '/** Pictures in layers. */',
    'export function ImageHomePage({ images }: { images: LayeredImageSummary[] }) {',
    '  return (',
    '    <div>',
    "      <Button agent={{ id: 'image.home.new', description: 'Start a new image', effect: { kind: 'navigate', to: '/image/:imageId' } }} onClick={() => {}}>New image</Button>",
    '      {images.map(image => (',
    '        <AgentEntity key={image.id} type="LayeredImage" id={image.id}>',
    "          <Button agent={{ id: 'image.home.open', description: 'Open an image in the studio', item: { key: image.id, title: image.name }, effect: { kind: 'navigate', to: '/image/:imageId' } }} onClick={() => {}}>Open</Button>",
    '        </AgentEntity>',
    '      ))}',
    '    </div>',
    '  );',
    '}',
    '/** One picture, in layers. */',
    'export function ImageEditorPage() {',
    "  return <Input label=\"Rename\" onChange={() => {}} agent={{ id: 'image.editor.name', description: 'The image’s name in the library' }} />;",
    '}',
  ].join('\n'),
  // A page wrapped whole in the entity it stands for.
  'src/CharacterPage.tsx': [
    "import { Button } from '@fixture/ds';",
    "import { AgentEntity } from '@ouispec/agent-react';",
    '/** One character. */',
    'export function CharacterPage({ id }: { id: string }) {',
    '  return (',
    '    <AgentEntity type="Character" id={id}>',
    "      <Button agent={{ id: 'character.rename', description: 'Rename the character' }} onClick={() => {}}>Rename</Button>",
    '    </AgentEntity>',
    '  );',
    '}',
  ].join('\n'),
};

function app(files: Record<string, string> = FILES): string {
  const root = tempApp([DS, AGENT_REACT], ROUTES);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

async function run(root = app()) {
  return generate(
    resolveConfig(root, { tsconfig: 'tsconfig.json', routes: 'src/routes.tsx', designSystem: ['@fixture/ds'], apiSpec: null, out: 'src/agent/generated' }),
  );
}

const actionOf = (surfaces: readonly ManifestSurface[], name: string): ManifestAction => {
  const action = surfaces.flatMap(s => s.actions).find(a => a.name === name);
  if (!action) throw new Error(`no action ${name}`);
  return action;
};

describe('the kind of item an action acts on', () => {
  it('is a row’s AgentEntity type, else the named type its list maps, and a list of strings or options declares none', async () => {
    const r = await run();
    expect(r.errors.map(e => e.message)).toEqual([]);
    const s = r.manifest.surfaces;
    expect(actionOf(s, 'images_open').itemType).toBe('GalleryItem');
    expect(actionOf(s, 'image_home_open').itemType).toBe('LayeredImage');
    // No AgentEntity: the row's own type names it.
    expect(actionOf(s, 'assets_images_rename').itemType).toBe('AssetImage');
    // A tag chip of a row is a string, not the row: the nearest list decides.
    expect(actionOf(s, 'images_tag').itemType).toBeUndefined();
    // A type named as an option is a choice, not an item, even with an id.
    expect(actionOf(s, 'images_range').itemType).toBeUndefined();
    // A control on no item has none.
    expect(actionOf(s, 'image_home_new').itemType).toBeUndefined();
  });

  it('says each row’s kind in the tool’s description', async () => {
    const r = await run();
    expect(actionOf(r.manifest.surfaces, 'images_open').description).toContain('It is one per row, each row a gallery item: say which row with `item`.');
    expect(actionOf(r.manifest.surfaces, 'assets_images_rename').description).toContain('each row an asset image');
    expect(actionOf(r.manifest.surfaces, 'images_tag').description).toContain('It is one per row: say which row with `item`.');
  });

  it('carries a row’s kind to the dialog its control opens, and a page-wide entity to every control in it', async () => {
    const r = await run();
    const s = r.manifest.surfaces;
    expect(actionOf(s, 'assets_images_rename_name').itemType).toBe('AssetImage');
    expect(actionOf(s, 'assets_images_rename_confirm').itemType).toBe('AssetImage');
    expect(actionOf(s, 'character_rename').itemType).toBe('Character');
  });

  it('gives a page whose address opens one item that item’s kind: its page-wide entity, else the rows that open it', async () => {
    const r = await run();
    const page = (id: string) => r.manifest.surfaces.find(x => x.id === id)!;
    expect(page('page:CharacterPage').itemType).toBe('Character');
    // Opened by the studio home's rows; its New image declares no kind and says nothing against it.
    expect(page('page:ImageEditorPage').itemType).toBe('LayeredImage');
    // A page that lists items opens none by its address.
    expect(page('page:ImagesPage').itemType).toBeUndefined();
  });

  it('is what the app-wide search says with each result, and it says plainly when nothing found acts on what the page lists', async () => {
    const r = await run();
    const lookup = (path: string) => createKnowledgeLookup({ knowledge: r.knowledge, manifest: r.manifest, location: () => path });
    const answer = lookup('/images').find({ query: 'rename image', limit: 10 });
    expect(answer.success).toBe(true);
    const data = (answer as { data: { from: Record<string, unknown>; results: Record<string, unknown>[]; note?: string } }).data;
    expect(data.from).toEqual({ page: 'Images', route: '/images', lists: ['gallery item'] });
    const byTool = Object.fromEntries(data.results.filter(x => x.tool).map(x => [x.tool, x.actsOn]));
    expect(byTool).toMatchObject({
      assets_images_rename: 'an asset image',
      assets_images_rename_confirm: 'an asset image',
      assets_images_rename_name: 'an asset image',
      image_editor_name: 'a layered image',
    });
    expect(data.note).toBe(
      'Images lists gallery items. None of these results acts on a gallery item: those that act on items act on other kinds ' +
        '(asset image, character and layered image), which are not what the person is looking at, whatever their words. If the person means ' +
        'the items on their page, tell them plainly that nothing found does it for those, and ask before changing anything else.',
    );
    // On the asset library, its own rename is found for the images it lists: nothing to warn of.
    const there = lookup('/assets').find({ query: 'rename image', limit: 10 });
    const thereData = (there as { data: { from: Record<string, unknown>; note?: string } }).data;
    expect(thereData.from).toEqual({ page: 'Assets', route: '/assets', lists: ['asset image'] });
    expect(thereData.note).toBeUndefined();
    // In the editor, the open picture is what the person is looking at.
    const editor = (lookup('/image/abc').find({ query: 'rename the image' }) as { data: { from: Record<string, unknown>; note?: string } }).data;
    expect(editor.from).toEqual({ page: 'Image Editor', route: '/image/:imageId', opens: 'layered image' });
    expect(editor.note).toBeUndefined();
  });

  it('gives no kind where the build cannot read one: an AgentEntity whose type is not a literal', async () => {
    const files = {
      ...FILES,
      'src/ImagesPage.tsx': FILES['src/ImagesPage.tsx'].replace('type="GalleryItem"', 'type={kindOf(item)}').replace(
        '/** The images the account has generated. */',
        'declare function kindOf(item: GalleryItem): string;\n/** The images the account has generated. */',
      ),
    };
    const r = await run(app(files));
    expect(r.errors.map(e => e.message)).toEqual([]);
    // The wrapper decides, and says nothing: the row's own type is not taken in its place.
    expect(actionOf(r.manifest.surfaces, 'images_open').itemType).toBeUndefined();
  });
});
