/**
 * The kind of item an action acts on (`items.ts`), and how the app-wide search
 * says it (`lookup.ts`): with each result, and in a note when the person's page
 * lists items of a kind no result acts on while some act on another kind.
 */
import type { ManifestAction, ManifestSurface } from '@ouispec/contract';
import { describe, expect, it } from 'vitest';

import { actionItemType, anItem, createKnowledgeLookup, itemTypeWords, listedItemTypes } from '../src/index.js';
import { knowledge, manifest } from './support/app-fixture.js';

/** The fixture as a build that declares kinds emits it: the gallery's rows, the studio's rows, its editor's open picture. */
function withKinds(extra: (surfaces: ManifestSurface[]) => void = () => {}) {
  const surfaces: ManifestSurface[] = structuredClone(manifest.surfaces) as ManifestSurface[];
  const action = (name: string) => surfaces.flatMap(s => s.actions).find(a => a.name === name)! as ManifestAction & { itemType?: string };
  action('images_open_in_editor').itemType = 'GalleryItem';
  action('image_home_open').itemType = 'LayeredImage';
  action('characters_open').itemType = 'Character';
  action('characters_delete').itemType = 'Character';
  (surfaces.find(s => s.id === 'page:ImageEditorPage')! as { itemType?: string }).itemType = 'LayeredImage';
  extra(surfaces);
  return { ...manifest, surfaces };
}

const findAt = (m: typeof manifest, path: string, query: string) => {
  const answer = createKnowledgeLookup({ knowledge, manifest: m, location: () => path }).find({ query, limit: 10 });
  expect(answer.success).toBe(true);
  return (answer as { data: { from?: Record<string, unknown>; results: Record<string, unknown>[]; note?: string } }).data;
};

describe('a kind of item, in words', () => {
  it('is the type’s words, without an ending that says only how it is stored', () => {
    expect(itemTypeWords('GalleryItem')).toBe('gallery item');
    expect(itemTypeWords('ImageDocumentSummary')).toBe('image document');
    expect(itemTypeWords('PDFPage')).toBe('pdf page');
    expect(itemTypeWords('team_record')).toBe('team record');
    // An ending that is the whole name stays.
    expect(itemTypeWords('Data')).toBe('data');
    expect(anItem('AssetImage')).toBe('an asset image');
    expect(anItem('LayeredImage')).toBe('a layered image');
  });
});

describe('the kind an action acts on', () => {
  const surfaces = withKinds().surfaces;
  const editor = surfaces.find(s => s.id === 'page:ImageEditorPage')!;
  const room = surfaces.find(s => s.id === 'room:image-studio')!;

  it('is its own, else the item its page’s address opens, for a page’s and a room’s actions alike', () => {
    expect(actionItemType(surfaces.find(s => s.id === 'page:ImagesPage')!.actions[1], [])).toBe('GalleryItem');
    expect(actionItemType(room.actions[0], [editor])).toBe('LayeredImage');
    expect(actionItemType(editor.actions[0], [editor])).toBe('LayeredImage');
  });

  it('is none for a row that declares no kind, and none where the pages it is on open different kinds', () => {
    const row: ManifestAction = { ...room.actions[0], itemized: true };
    expect(actionItemType(row, [editor])).toBeUndefined();
    const other = { ...editor, id: 'page:Other', itemType: 'Graphic' };
    expect(actionItemType(room.actions[0], [editor, other])).toBeUndefined();
  });

  it('lists what a page’s rows are, never a dialog’s or a menu’s', () => {
    const page = (actions: Partial<ManifestAction>[]): ManifestSurface => ({
      id: 'page:P',
      kind: 'page',
      title: 'P',
      description: '',
      routes: ['/p'],
      observations: [],
      actions: actions.map((a, i) => ({ name: `a${i}`, id: `a.${i}`, source: 'control', title: 'A', description: '', input: { type: 'object' }, reach: [{ kind: 'route', path: '/p', title: 'P' }], ...a }) as ManifestAction),
    });
    expect(
      listedItemTypes([
        page([
          { itemized: true, itemType: 'Song' },
          { itemized: true, itemType: 'Project', reach: [{ kind: 'route', path: '/p', title: 'P' }, { kind: 'dialog', title: 'Move', openedBy: ['p.move'] }] },
          { itemized: true, itemType: 'Tag', reach: [{ kind: 'route', path: '/p', title: 'P' }, { kind: 'menu', title: 'Filter' }] },
          { itemType: 'Song' },
          { itemized: true, itemType: 'Album' },
        ]),
      ]),
    ).toEqual(['Album', 'Song']);
  });
});

describe('the search, on a page that lists items', () => {
  it('says what each result acts on, and what the person’s page lists', () => {
    const data = findAt(withKinds(), '/images', 'remove an object from a picture');
    expect(data.from).toEqual({ page: 'Images', route: '/images', lists: ['gallery item'] });
    const remove = data.results.find(r => r.tool === 'image_studio_generative_remove')!;
    expect(remove.actsOn).toBe('a layered image');
  });

  it('says plainly that nothing found acts on what the page lists, when what it found acts on another kind', () => {
    const data = findAt(withKinds(), '/images', 'relight');
    expect(data.results.find(r => r.tool === 'image_studio_relight')?.actsOn).toBe('a layered image');
    expect(data.note).toMatch(/^Images lists gallery items\. None of these results acts on a gallery item: those that act on items act on another kind \(layered image\)/);
    expect(data.note).toContain('tell them plainly that nothing found does it for those, and ask before changing anything else');
  });

  it('says nothing once a result acts on the kind the page lists', () => {
    const m = withKinds(surfaces => {
      const images = surfaces.find(s => s.id === 'page:ImagesPage')!;
      (images.actions as ManifestAction[]).push({
        name: 'images_remove_object',
        id: 'images.remove-object',
        source: 'control',
        control: 'button',
        title: 'Remove an object',
        description: 'Press "Remove an object": Remove an object from a generated picture. It is one per row, each row a gallery item: say which row with `item`.',
        input: { type: 'object', properties: { item: { type: 'string' } }, required: ['item'] },
        itemized: true,
        itemType: 'GalleryItem',
        reach: [{ kind: 'route', path: '/images', title: 'Images' }],
      });
    });
    const data = findAt(m, '/images', 'remove an object');
    expect(data.results.map(r => r.actsOn)).toContain('a gallery item');
    expect(data.results.map(r => r.actsOn)).toContain('a layered image');
    expect(data.note).toBeUndefined();
  });

  it('says nothing when no result acts on an item, or the page lists none, or the build declares no kinds', () => {
    // Nothing found acts on an item: a frame action.
    expect(findAt(withKinds(), '/images', 'capture a website').note).toBeUndefined();
    // A page that lists no kind of item.
    expect(findAt(withKinds(), '/characters/create', 'remove an object from a picture').note).toBeUndefined();
    // A build generated before kinds were declared: the search is as it was.
    const plain = findAt(manifest, '/images', 'remove an object from a picture');
    expect(plain.note).toBeUndefined();
    expect(plain.from).toEqual({ page: 'Images', route: '/images' });
    expect(plain.results.some(r => 'actsOn' in r)).toBe(false);
  });

  it('on an item’s own page, takes the item it has open for what the person is looking at', () => {
    const data = findAt(withKinds(), '/image/abc', 'remove an object from a picture');
    expect(data.from).toEqual({ page: 'Image Editor', route: '/image/:imageId', opens: 'layered image' });
    expect(data.note).toBeUndefined();
    const character = findAt(withKinds(), '/characters/c_alex', 'open in image studio');
    expect(character.from).toEqual({ page: 'Character Detail', route: '/characters/:id' });
  });
});
