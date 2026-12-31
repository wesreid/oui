/**
 * The page as the worker holds it: one index, whichever
 * form the client sent, and the lines the model reads of it.
 */
import { describe, expect, it } from 'vitest';
import { surfaceIndex, type OUISurface } from 'oui-spec/spec';
import {
  COMPACT_LINES_NOTE,
  definitionKey,
  indexDiff,
  indexLine,
  indexText,
  shortInput,
  pageActions,
  pageFingerprint,
  pageFromIndex,
  pageFromSurfaces,
  ambiguousNameError,
  foldedPrefixes,
  resolvablePrefixes,
  resolveActionName,
  sharedIdPrefix,
  sharedPrefixNote,
  foldedListStart,
  ownListStart,
  ownRowNote,
  rowListsOf,
  sharedListNote,
  sharedListStart,
  withChoices,
  isSurfaceIndex,
  indexFit,
  type HeldDefinitions,
  type PageSurface,
} from '../ui/page-index.js';

const shell: OUISurface = {
  id: 'app-shell',
  name: 'App Shell',
  description: 'The frame around every page',
  actions: [{ id: 'navigate', description: 'Go to a page. The address is one of the app’s routes.', input: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }],
};
const reports: OUISurface = {
  id: 'reports',
  name: 'Reports',
  description: 'Saved reports',
  observations: [{ id: 'reports', description: 'The saved reports', schema: { type: 'array', 'x-rows': { ref: 'id', title: 'title' } } }],
  actions: [
    { id: 'reports_export', description: 'Export a report', async: true, estimatedDuration: '30-60s', polling: { intervalMs: 1000, maxDurationMs: 120_000 }, input: { type: 'object', properties: {} } },
    { id: 'reports_send', title: 'Send a report', description: 'Emails a saved report. Once sent it cannot be unsent.', effect: 'transaction', input: { type: 'object', required: ['reportId', 'to'], properties: { reportId: { type: 'string' }, to: { type: 'string' } } } },
    { id: 'reports_query', description: 'Finds reports by title.', effect: 'view', input: { type: 'object', properties: { title_contains: { type: 'string' } } } },
    { id: 'reports_delete', description: 'Deletes a report.', confirm: true, input: { type: 'object', required: ['reportId'], properties: { reportId: { type: 'string' } } } },
  ],
};

describe('the page, from either form a client sends', () => {
  it('is the same from definitions as from the index a client would have sent, and keeps the definitions', () => {
    const held: HeldDefinitions = new Map();
    const fromFull = pageFromSurfaces([shell, reports], held);
    const fromIndex = pageFromIndex([surfaceIndex(shell), surfaceIndex(reports)]);
    expect(fromFull).toEqual(fromIndex);
    expect(pageFingerprint(fromFull)).toBe(pageFingerprint(fromIndex));
    // Each definition is held under its action and its hash: good until the action changes.
    expect(held.size).toBe(5);
    const send = fromFull[1].index[1];
    expect(held.get(definitionKey('reports', send))).toBe(reports.actions[1]);
    // An observation travels with what says how to shorten its rows.
    expect(fromIndex[1].observations).toEqual([{ id: 'reports', schema: { 'x-rows': { ref: 'id', title: 'title' } } }]);
  });

  it('gives an action id to the first surface that offers it, and names the collision', () => {
    const twice: OUISurface = { ...shell, id: 'other-shell', name: 'Other' };
    const { actions, collisions } = pageActions(pageFromSurfaces([shell, twice], new Map()));
    expect(actions.map((a) => [a.surface.id, a.entry.id])).toEqual([['app-shell', 'navigate']]);
    expect(collisions).toEqual([{ actionId: 'navigate', keptSurface: 'app-shell', droppedSurface: 'other-shell' }]);
  });
});

describe('the index as the model reads it', () => {
  const page = pageFromSurfaces([shell, reports], new Map());

  it('gives each action a line: its id, what it does, what it takes, and what running it involves', () => {
    expect(page[1].index.map(indexLine)).toEqual([
      '- reports_export: Export a report (waits for its work, 30-60s)',
      '- reports_send: Emails a saved report. (reportId, to; needs approval)',
      '- reports_query: Finds reports by title. (title_contains?; reads)',
      '- reports_delete: Deletes a report. (reportId; needs approval)',
    ]);
  });

  it('lists every surface with its actions, and past its budget lists the furthest by id only, never dropping one', () => {
    const whole = indexText(page);
    expect(whole).toContain('App Shell (app-shell): The frame around every page\n- navigate: Go to a page. (path)');
    expect(whole).toContain('Reports (reports): Saved reports\n- reports_export: ');
    const tight = indexText(page, 200);
    expect(tight).toContain('- 4 actions, listed by id only to save room; describe one to learn what it does: reports_export, reports_send, reports_query, reports_delete');
    for (const id of ['navigate', 'reports_export', 'reports_send', 'reports_query', 'reports_delete']) expect(tight).toContain(id);
  });

  it('names what an answer added, changed and removed', () => {
    const changed: OUISurface = {
      ...reports,
      actions: [
        reports.actions[0],
        // The same action, taking one more thing: listed again.
        { ...reports.actions[1], input: { type: 'object', required: ['reportId', 'to'], properties: { reportId: { type: 'string' }, to: { type: 'string' }, cc: { type: 'string' } } } },
        reports.actions[2],
        { id: 'reports_archive', description: 'Archives a report.', input: { type: 'object', properties: {} } },
      ],
    };
    expect(indexDiff(page, pageFromSurfaces([shell, changed], new Map()))).toEqual({
      added: [
        '- reports_send: Emails a saved report. (reportId, to, cc?; needs approval)',
        '- reports_archive: Archives a report.',
      ],
      removed: ['reports_delete'],
    });
    expect(indexDiff(page, page)).toEqual({ added: [], removed: [] });
  });
});

describe('an index over what the model is given', () => {
  const surface = (id: string, actions: number): PageSurface => ({
    id,
    name: id,
    description: id,
    index: Array.from({ length: actions }, (_, i) => ({
      id: `${id}_${i}`,
      description: 'Does the one thing this control does on this surface of the page.',
      input: 'value: string',
      definitionHash: '00000000',
    })),
  });
  const idsOnly = (text: string, id: string) => new RegExp(`${id} \\(${id}(; [^)]*)?\\): ${id}\\n- \\d+ actions, listed by id only`).test(text);
  // As a client lists them: the frame first, then what mounted, the studio docked last of all.
  const page = [surface('app:navigation', 2), surface('shell:Frame', 20), surface('room:editor', 200), surface('page:Editor', 100), surface('room:studio', 200)];

  it('leaves it whole when it fits', () => {
    expect(indexText(page, 1_000_000)).not.toContain('listed by id only');
  });

  /** A surface whose lines say each action's name and what it takes, without what it does. */
  const compact = (text: string, id: string) =>
    text.includes(`${id} (${id}; ${COMPACT_LINES_NOTE}`) && /\n- 0 \(value\)\n/.test(text.slice(text.indexOf(`${id} (${id}; `)));
  /** Shortened either way: compact lines, or ids only. */
  const shortened = (text: string, id: string) => compact(text, id) || idsOnly(text, id);

  it('first leaves out what each line says an action does, keeping its name and what it takes, then lists by id', () => {
    const whole = indexText(page, Infinity).length;
    // Just over: the frame's lines go compact, and nothing is listed by id.
    const over = indexText(page, whole - 1);
    expect(compact(over, 'shell:Frame')).toBe(true);
    expect(over).not.toContain('listed by id only');
    expect(over.length).toBeLessThanOrEqual(whole - 1);
    // With every surface compact, nothing is listed by id: that is the least the index takes before it does.
    const allCompact = (() => {
      let lo = 0;
      let hi = whole;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (indexText(page, mid).includes('listed by id only')) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    })();
    const leastCompact = indexText(page, allCompact);
    for (const s of page.filter((s) => s.index.length >= 20)) expect(compact(leastCompact, s.id)).toBe(true);
    expect(allCompact).toBeLessThan(whole / 2);
    // Past it, surfaces are listed by id, the frame first, the studio docked last of all.
    const tight = indexText(page, allCompact - 1);
    expect(idsOnly(tight, 'shell:Frame')).toBe(true);
    expect(compact(tight, 'room:studio')).toBe(true);
  });

  it('lists the frame shortened before any page or room', () => {
    const whole = indexText(page, Infinity).length;
    const text = indexText(page, whole - 1);
    expect(shortened(text, 'shell:Frame')).toBe(true);
    expect(shortened(text, 'room:editor')).toBe(false);
    expect(shortened(text, 'room:studio')).toBe(false);
  });

  it('keeps the lines of what mounted last, the studio docked on the page, longest', () => {
    const studio = indexText([surface('room:studio', 200)], Infinity).length;
    const text = indexText(page, studio + 6_500);
    expect(shortened(text, 'room:editor')).toBe(true);
    expect(shortened(text, 'page:Editor')).toBe(true);
    expect(shortened(text, 'room:studio')).toBe(false);
  });

  it('keeps every action findable, whatever it lists by id', () => {
    const text = indexText(page, 100);
    for (const s of page) {
      const prefix = sharedIdPrefix(s);
      if (prefix) expect(text).toContain(sharedPrefixNote(prefix));
      for (const entry of s.index) {
        expect(text).toContain(entry.id.slice(prefix.length));
        // Every surface here numbers its actions alike: a bare number is several surfaces' action, listed by its full ids.
        const meant = resolveActionName(page, entry.id.slice(prefix.length));
        expect(meant && ('id' in meant ? [meant.id] : meant.ambiguous)).toContain(entry.id);
      }
    }
    expect(text.indexOf('app:navigation')).toBeLessThan(text.indexOf('room:studio'));
  });
});

describe('what an action takes, in a line of the index', () => {
  it('keeps an enum’s first values and how many it has, and a number’s range', () => {
    const input = 'preset: rotating-long-shadow|warp-wave-loop|shadow-grow|stroke-draw|…(64), kind: fill|stroke, width: number 0–100 px';
    expect(shortInput(input)).toBe(input);
  });

  it('leaves a text as its name, and says a list or an object is one', () => {
    expect(shortInput('value: string, item?: string, ids?: list of string, paint?: object(4), +3 more')).toBe('value, item?, ids?: list, paint?: object, +3 more');
  });

  it('keeps the list a row it takes comes from, which is what lets the model act from the line', () => {
    const input = 'item: row of state/lists/editor.storyboard.overlay.anchor, value: string';
    expect(shortInput(input)).toBe('item: row of state/lists/editor.storyboard.overlay.anchor, value');
    expect(shortInput('layer_id: row of document/layers, ids?: rows of document/layers|document/artboards')).toBe(
      'layer_id: row of document/layers, ids?: rows of document/layers|document/artboards',
    );
  });

  it('leaves what has no properties to name as the entry gives it', () => {
    expect(shortInput('one of 60 shapes by effect')).toBe('one of 60 shapes by effect');
    expect(shortInput('number 0–100 px')).toBe('number 0–100 px');
    expect(shortInput('a|b|c')).toBe('a|b|c');
  });
});

describe('the start a surface’s action ids share, said once', () => {
  const room = (id: string, prefix: string, names: string[]): OUISurface => ({
    id,
    name: id,
    description: `The ${id}`,
    actions: names.map((n) => ({ id: `${prefix}${n}`, description: `Does ${n}.`, input: { type: 'object', properties: {} } })),
  });
  const editor = room('room:video-editor', 'video_editor_', ['add_clip', 'remove_clips', 'set_zoom', 'run_command', 'add_marker', 'add_track', 'set_playhead']);
  const studio = room('room:vector-studio', 'vector_studio_', ['add_text', 'add_shape', 'run_command', 'set_grid', 'export', 'add_guide', 'set_swatch']);
  const page = pageFromSurfaces([shell, editor, studio], new Map());

  it('is the longest start of whole words every id shares, leaving each id a word of its own', () => {
    expect(sharedIdPrefix(page[1])).toBe('video_editor_');
    expect(sharedIdPrefix(page[2])).toBe('vector_studio_');
    // One action: no start to share. Ids that share nothing: none.
    expect(sharedIdPrefix(page[0])).toBe('');
    expect(sharedIdPrefix(pageFromSurfaces([room('r', '', ['add_a', 'set_b', 'run_c'])], new Map())[0])).toBe('');
    // Every id is the start and one more word: the last word stays each id's own.
    const short = pageFromSurfaces([room('r', 'a_b_', ['x', 'y', 'z', 'w', 'v', 'u', 'q', 't'])], new Map());
    expect(sharedIdPrefix(short[0])).toBe('a_b_');
    // Saying it once would be longer than repeating it: its lines keep their full ids, and a name still resolves.
    expect(foldedPrefixes(short).get('r')).toBe('');
    expect(indexText(short)).toContain('- a_b_x: ');
    expect(resolveActionName(short, 'x')).toEqual({ id: 'a_b_x' });
  });

  it('says the start in the surface’s heading once, and each line gives the rest of its id', () => {
    const text = indexText(page);
    expect(text).toContain(`room:video-editor (room:video-editor; ${sharedPrefixNote('video_editor_')}): The room:video-editor\n- add_clip: Does add_clip.`);
    expect(text).toContain('\n- run_command: Does run_command.');
    expect(text).not.toContain('- video_editor_');
    expect(text).not.toContain('- vector_studio_');
    // Shorter than every id written whole, which is what the model was given before.
    expect(text.length).toBeLessThan(indexText(page, Infinity, { foldSharedPrefix: false }).length);
  });

  it('gives every id whole where a line is read on its own', () => {
    const text = indexText(page, Infinity, { foldSharedPrefix: false });
    expect(text).toContain('- video_editor_add_clip: Does add_clip.');
    expect(text).not.toContain(sharedPrefixNote('video_editor_'));
    // What an answer adds is listed whole too.
    const more = pageFromSurfaces([shell, { ...editor, actions: [...editor.actions, { id: 'video_editor_split_clip', description: 'Splits.', input: { type: 'object', properties: {} } }] }, studio], new Map());
    expect(indexDiff(page, more).added).toEqual(['- video_editor_split_clip: Splits.']);
  });

  it('lists a surface by id only with the start still said once', () => {
    const text = indexText(page, 300);
    expect(text).toContain(`${sharedPrefixNote('vector_studio_')}): The room:vector-studio\n- 7 actions, listed by id only to save room; describe one to learn what it does: add_text, add_shape, run_command, set_grid, export, add_guide, set_swatch`);
  });

  it('resolves a full id exactly as before, and a line’s name to the one action it means', () => {
    for (const s of page) for (const entry of s.index) expect(resolveActionName(page, entry.id)).toEqual({ id: entry.id });
    expect(resolveActionName(page, 'add_clip')).toEqual({ id: 'video_editor_add_clip' });
    expect(resolveActionName(page, 'export')).toEqual({ id: 'vector_studio_export' });
    expect(resolveActionName(page, 'navigate')).toEqual({ id: 'navigate' });
    expect(resolveActionName(page, 'add_bus')).toBeNull();
    // A start is never added twice.
    expect(resolveActionName(page, 'video_editor_add_bus')).toBeNull();
  });

  it('never guesses a name more than one surface’s actions end in: it lists their full ids', () => {
    const meant = resolveActionName(page, 'run_command');
    expect(meant).toEqual({ ambiguous: ['video_editor_run_command', 'vector_studio_run_command'] });
    expect(ambiguousNameError('run_command', ['video_editor_run_command', 'vector_studio_run_command'])).toBe(
      '"run_command" names an action on more than one part of the page: video_editor_run_command, vector_studio_run_command. Call it by its full id.',
    );
  });

  it('resolves only to the surface that keeps an id two surfaces declare', () => {
    const twice = room('room:copy', 'video_editor_', ['add_clip', 'remove_clips', 'set_zoom', 'run_command', 'add_marker', 'add_track', 'set_playhead']);
    const both = pageFromSurfaces([editor, twice], new Map());
    expect(resolveActionName(both, 'add_clip')).toEqual({ id: 'video_editor_add_clip' });
  });
});

describe('a start the client declares from its whole catalog', () => {
  const entry = (id: string) => ({ id, description: `Does ${id}.`, input: 'none', definitionHash: '0' });
  const shown = (ids: string[], idPrefix?: string): PageSurface => ({
    id: 'room:storyboard',
    name: 'Storyboard',
    description: 'The Storyboard',
    index: ids.map(entry),
    ...(idPrefix !== undefined ? { idPrefix } : {}),
  });

  it('is the start folded, whatever the actions shown now share, so a name stays the same between turns', () => {
    const now = shown(
      ['shot_add', 'shot_move', 'shot_split', 'shot_remove', 'shot_duplicate', 'shot_retime'].map((n) => `storyboard_editor_storyboard_${n}`),
      'storyboard_editor_storyboard_',
    );
    // Taken from what shows now, the start would swallow `shot_` too, and the names would change as other sections open.
    expect(sharedIdPrefix({ index: now.index })).toBe('storyboard_editor_storyboard_shot_');
    expect(sharedIdPrefix(now)).toBe('storyboard_editor_storyboard_');
    expect(indexText([now])).toContain('- shot_add: Does storyboard_editor_storyboard_shot_add.');
    // One action shown: its line is whole, since the heading's note would cost more, and the name still means it.
    const one = shown(['storyboard_editor_storyboard_shot_add'], 'storyboard_editor_storyboard_');
    expect(indexText([one])).toContain('- storyboard_editor_storyboard_shot_add: ');
    expect(resolveActionName([one], 'shot_add')).toEqual({ id: 'storyboard_editor_storyboard_shot_add' });
  });

  it('reads a line’s name with only the front of its surface’s start before it, when one action alone is meant', () => {
    const start = 'storyboard_cut_editor_storyboard_';
    const cuts: PageSurface = { ...shown([`${start}director_cut_type`, `${start}shot_add`], start), id: 'room:storyboard-cut' };
    const board = shown(['storyboard_editor_storyboard_shot_add', 'storyboard_editor_storyboard_music_level'], 'storyboard_editor_storyboard_');
    expect(resolveActionName([board, cuts], 'storyboard_cut_director_cut_type')).toEqual({ id: `${start}director_cut_type` });
    expect(resolveActionName([board, cuts], 'storyboard_cut_editor_director_cut_type')).toEqual({ id: `${start}director_cut_type` });
    expect(resolveActionName([board, cuts], 'storyboard_music_level')).toEqual({ id: 'storyboard_editor_storyboard_music_level' });
    // Two surfaces' starts begin with "storyboard_" and both have a shot_add: never guessed.
    expect(resolveActionName([board, cuts], 'storyboard_shot_add')).toEqual({ ambiguous: ['storyboard_editor_storyboard_shot_add', `${start}shot_add`] });
    // An end no action has, and part of a word of the start, mean nothing.
    expect(resolveActionName([board, cuts], 'storyboard_cut_director_cut')).toBeNull();
    expect(resolveActionName([board, cuts], 'story_director_cut_type')).toBeNull();
  });

  it('folds nothing when the client declares there is none, or when an action shown does not start with it', () => {
    const ids = ['video_editor_a', 'video_editor_b', 'video_editor_c', 'video_editor_d', 'video_editor_e', 'video_editor_f', 'video_editor_g'];
    expect(sharedIdPrefix(shown(ids, ''))).toBe('');
    expect(indexText([shown(ids, '')])).toContain('- video_editor_a: ');
    expect(sharedIdPrefix(shown([...ids, 'other_x'], 'video_editor_'))).toBe('');
    // Undeclared, a start is taken from what is offered.
    expect(sharedIdPrefix(shown(ids))).toBe('video_editor_');
  });

  it('arrives with the index a client sends', () => {
    expect(pageFromIndex([{ id: 's', name: 'S', description: 's', index: [entry('studio_a')], idPrefix: 'studio_' }])[0].idPrefix).toBe('studio_');
  });
});

describe('a surface whose folded name would be another action’s full id', () => {
  // As on /audio/compose: the Song room's song_voice_track, and the page's own voice_track.
  const entry = (id: string) => ({ id, description: `Does ${id}.`, input: 'none', definitionHash: '0' });
  const song: PageSurface = {
    id: 'room:song',
    name: 'Song',
    description: 'The song',
    index: ['song_voice_track', 'song_add_track', 'song_set_tempo', 'song_play'].map(entry),
    idPrefix: 'song_',
  };
  const page: PageSurface = { id: 'page:Compose', name: 'Compose', description: 'Compose', index: ['voice_track', 'compose_save'].map(entry) };

  it('keeps its full ids, so the name the page’s own action has runs that action and no other', () => {
    expect(foldedPrefixes([page, song]).get('room:song')).toBe('');
    const text = indexText([page, song]);
    expect(text).toContain('- song_voice_track: ');
    expect(text).toContain('- voice_track: ');
    expect(text).not.toContain(sharedPrefixNote('song_'));
    expect(resolveActionName([page, song], 'voice_track')).toEqual({ id: 'voice_track' });
    expect(resolveActionName([page, song], 'add_track')).toBeNull();
    expect(resolveActionName([page, song], 'song_add_track')).toEqual({ id: 'song_add_track' });
  });

  it('reads its names through its start again on a page where nothing has that id', () => {
    expect(resolvablePrefixes([song]).get('room:song')).toBe('song_');
    expect(resolvablePrefixes([page, song]).get('room:song')).toBe('');
    expect(resolveActionName([song], 'voice_track')).toEqual({ id: 'song_voice_track' });
  });
});

describe('the list a row an action takes comes from, said on its line', () => {
  /** A room whose actions each take a row of one of its controls' lists, and a value. */
  const storyboard = (controls: string[]): OUISurface => ({
    id: 'room:storyboard',
    name: 'Storyboard',
    description: 'The Storyboard',
    actions: controls.map((c) => ({
      // Named apart from their lists, so each line names its list (the own-list form is tested below).
      id: `storyboard_set_${c.replace(/[.-]/g, '_')}`,
      description: `Sets ${c}.`,
      input: {
        type: 'object',
        required: ['item', 'value'],
        properties: { item: { type: 'string', 'x-row-of': `state/lists/editor.storyboard.${c}` }, value: { type: 'string' } },
      },
    })),
  });
  const CONTROLS = ['overlay.anchor', 'shot.camera.target', 'shot.points.add-region', 'line.language'];

  it('names each list by what follows the start its lines share, said once in the heading', () => {
    const page = pageFromSurfaces([storyboard(CONTROLS)], new Map());
    expect(rowListsOf(page[0].index[0].input)).toEqual(['state/lists/editor.storyboard.overlay.anchor']);
    expect(sharedListStart(CONTROLS.map((c) => `state/lists/editor.storyboard.${c}`))).toBe('state/lists/editor.storyboard.');
    expect(foldedListStart(page[0])).toBe('state/lists/editor.storyboard.');
    const text = indexText(page);
    expect(text).toContain(`${sharedListNote('state/lists/editor.storyboard.')}): The Storyboard`);
    expect(text).toContain('- storyboard_set_overlay_anchor: Sets overlay.anchor. (item: row of overlay.anchor, value)');
    expect(text).toContain('- storyboard_set_shot_points_add_region: Sets shot.points.add-region. (item: row of shot.points.add-region, value)');
    // Read on its own, a line names its list whole.
    expect(indexDiff([], page).added[0]).toBe(
      '- storyboard_set_overlay_anchor: Sets overlay.anchor. (item: row of state/lists/editor.storyboard.overlay.anchor, value)',
    );
  });

  it('keeps every list whole where saying a start once is no shorter, or the lists share none', () => {
    const one = pageFromSurfaces([storyboard(['overlay.anchor'])], new Map());
    expect(foldedListStart(one[0])).toBe('');
    expect(indexText(one)).toContain('(item: row of state/lists/editor.storyboard.overlay.anchor, value)');
    // Each name keeps a word of its own, and names with nothing in common share no start.
    expect(sharedListStart(['document/layers', 'document/artboards'])).toBe('document/');
    expect(sharedListStart(['document/layers', 'timeline/clips'])).toBe('');
    expect(sharedListStart(['document/layers', 'document/layers'])).toBe('document/');
  });

  it('folds each of several lists a line names, and a line with no list is as it was', () => {
    const studio: OUISurface = {
      id: 'room:vector-studio',
      name: 'Vector Studio',
      description: 'Artwork',
      actions: ['align', 'group', 'delete', 'rename'].map((id) => ({
        id: `vector_studio_${id}`,
        description: `Does ${id}.`,
        input: {
          type: 'object',
          required: ['ids'],
          properties: { ids: { type: 'array', items: { type: 'string', 'x-ref': ['document/layers', 'document/artboards'] } }, name: { type: 'string' } },
        },
      })),
    };
    const page = pageFromSurfaces([studio, shell], new Map());
    const text = indexText(page);
    expect(text).toContain(sharedListNote('document/'));
    expect(text).toContain('- vector_studio_align: Does align. (ids: rows of layers|artboards, name?)');
    expect(text).toContain('- navigate: Go to a page. (path)');
  });
});

describe('a row of the line’s own list, said once for the surface', () => {
  /** A page whose row controls each list their rows under their own id, as the bindings report them. */
  const page = (ids: string[], extra: OUISurface['actions'] = []): OUISurface => ({
    id: 'page:Studio',
    name: 'Studio',
    description: 'A studio',
    actions: [
      ...ids.map((id) => ({
        id: id.replace(/[.-]/g, '_'),
        description: `Does ${id}.`,
        input: {
          type: 'object' as const,
          required: ['item'],
          properties: { item: { type: 'string' as const, 'x-row-of': `state/lists/${id}` } },
        },
      })),
      ...extra,
    ],
  });
  const IDS = ['studio.track.mute', 'studio.track.solo', 'pitch-stage.zoom.length-out', 'studio.bus.fx'];

  it('writes "row" where the line’s list is its own id, "." or "-" for its "_", and names the list once in the heading', () => {
    const surfaces = pageFromSurfaces([page(IDS)], new Map());
    expect(ownListStart(surfaces[0])).toBe('state/lists/');
    const text = indexText(surfaces);
    expect(text).toContain(`Studio (page:Studio; ${ownRowNote('state/lists/')}): A studio`);
    expect(text).toContain('- studio_track_mute: Does studio.track.mute. (item: row)');
    expect(text).toContain('- pitch_stage_zoom_length_out: Does pitch-stage.zoom.length-out. (item: row)');
    expect(text).not.toContain('(item: row of');
    // Shorter than naming every list, which 0.47 did.
    expect(text.length).toBeLessThan(indexText(surfaces, Infinity, { foldSharedPrefix: false }).length);
    // Read on its own, a line names its list whole.
    expect(indexDiff([], surfaces).added[0]).toBe('- studio_track_mute: Does studio.track.mute. (item: row of state/lists/studio.track.mute)');
  });

  it('keeps naming a list that is not the line’s own, and a line of several lists', () => {
    const other: OUISurface['actions'] = [
      {
        id: 'studio_send_level',
        description: 'Sends.',
        input: { type: 'object', required: ['item'], properties: { item: { type: 'string', 'x-row-of': 'state/lists/studio.track.mute' } } },
      },
      {
        id: 'studio_align',
        description: 'Aligns.',
        input: { type: 'object', required: ['ids'], properties: { ids: { type: 'array', items: { type: 'string', 'x-ref': ['document/layers', 'document/artboards'] } } } },
      },
    ];
    const text = indexText(pageFromSurfaces([page(IDS, other)], new Map()));
    expect(text).toContain('- studio_send_level: Sends. (item: row of state/lists/studio.track.mute)');
    expect(text).toContain('- studio_align: Aligns. (ids: rows of document/layers|document/artboards)');
    expect(text).toContain('- studio_track_solo: Does studio.track.solo. (item: row)');
  });

  it('says nothing once where one line would not repay the heading', () => {
    const surfaces = pageFromSurfaces([page(['studio.track.mute'])], new Map());
    expect(ownListStart(surfaces[0])).toBe('');
    expect(indexText(surfaces)).toContain('(item: row of state/lists/studio.track.mute)');
  });

  it('reads the own list through a surface’s folded id start', () => {
    const room: OUISurface = {
      id: 'room:storyboard',
      name: 'Storyboard',
      description: 'The Storyboard',
      actions: ['overlay.anchor', 'shot.camera.target', 'shot.points.add-region', 'line.language', 'line.text', 'shot.kind'].map((c) => ({
        id: `storyboard_editor_storyboard_${c.replace(/[.-]/g, '_')}`,
        description: `Sets ${c}.`,
        input: {
          type: 'object' as const,
          required: ['item'],
          properties: { item: { type: 'string' as const, 'x-row-of': `state/lists/editor.storyboard.${c}` } },
        },
      })),
    };
    const surfaces = pageFromSurfaces([room], new Map());
    const text = indexText(surfaces);
    expect(text).toContain(sharedPrefixNote('storyboard_editor_storyboard_'));
    expect(text).toContain(ownRowNote('state/lists/editor.storyboard.'));
    expect(text).toContain('- shot_points_add_region: Sets shot.points.add-region. (item: row)');
  });
});

describe('a choice whose options have titles, said on its line', () => {
  // Music Studio's Section choice, whose options the page gives at run time.
  const studio: OUISurface = {
    id: 'page:MusicStudioWindow',
    name: 'Music Studio Window',
    description: 'A song',
    actions: [
      {
        id: 'daw_generate_section',
        description: 'Put the range over one of the clip’s sections.',
        input: {
          type: 'object',
          required: ['value'],
          properties: {
            value: {
              type: 'string',
              enum: ['a0', 'a1', 'a2', 'a3', 'a4'],
              'x-enum-titles': ['Verse · 0:00–0:19', 'Chorus · 0:19–0:38', 'Verse 2 · 0:38–0:57', 'Chorus 2 · 0:57–1:16', 'Outro · 1:16–1:30'],
            },
            keep: { type: 'boolean' },
          },
        },
      },
    ],
  };
  const entry = surfaceIndex(studio).index[0];

  it('says the choice by its options in place of its values, the rest of the line as it was', () => {
    expect(entry.input).toBe('value: a0|a1|a2|a3|…(5), keep?: boolean');
    expect(indexLine(entry)).toBe(
      '- daw_generate_section: Put the range over one of the clip’s sections. (value: a0 = Verse · 0:00–0:19 | a1 = Chorus · 0:19–0:38 | ' +
        'a2 = Verse 2 · 0:38–0:57 | a3 = Chorus 2 · 0:57–1:16 | a4 = Outro · 1:16–1:30, keep?: boolean)',
    );
    // An optional choice is found by its name; a property the line left out stays out.
    expect(withChoices('value?: a|b, +2 more', { value: 'a = A | b = B', other: 'x = X' })).toBe('value?: a = A | b = B, +2 more');
    expect(withChoices('none', { value: 'a = A' })).toBe('none');
    expect(indexLine(entry, '', '', '', true, false)).toBe(
      '- daw_generate_section: Put the range over one of the clip’s sections. (value: a0|a1|a2|a3|…(5), keep?: boolean)',
    );
  });

  it('refuses an index whose choices are not lines of text', () => {
    const index = surfaceIndex(studio);
    expect(isSurfaceIndex(index)).toBe(true);
    expect(isSurfaceIndex({ ...index, index: [{ ...entry, choices: { value: 3 } }] })).toBe(false);
  });

  it('says choices by their values alone to fit, before any surface is listed by id', () => {
    const many: PageSurface = {
      ...pageFromIndex([surfaceIndex(studio)])[0],
      index: Array.from({ length: 40 }, (_, i) => ({ ...entry, id: `choice_${i}` })),
    };
    const whole = indexText([many], Infinity);
    expect(whole).toContain('a1 = Chorus · 0:19–0:38');
    const compactOnly = indexText([many], whole.length - 1);
    expect(compactOnly).toContain(COMPACT_LINES_NOTE);
    expect(compactOnly).toContain('a1 = Chorus · 0:19–0:38');
    const plain = indexText([many], compactOnly.length - 1);
    expect(plain).not.toContain('Chorus');
    expect(plain).toContain(' (value: a0|a1|a2|a3|…(5), keep?: boolean)\n');
    expect(plain).not.toContain('listed by id only');
    expect(indexText([many], plain.length - 1)).toContain('listed by id only');
  });
});

describe('what an action takes said whole, on its line', () => {
  // Vector Studio's generate-picture, as studio-ui's build declares it (studio-api #814's page).
  const vector: OUISurface = {
    id: 'room:vector-studio',
    name: 'Vector Studio',
    description: 'A graphic',
    actions: [
      {
        id: 'vector_studio_generate_picture',
        description: 'Makes a picture from a prompt.',
        input: {
          type: 'object',
          required: ['prompt'],
          properties: {
            prompt: { type: 'string' },
            artboard_id: { type: 'string', 'x-ref': ['document/artboards'] },
            place: { type: 'boolean' },
            references: {
              type: 'array',
              maxItems: 10,
              items: {
                type: 'object',
                required: ['from'],
                properties: {
                  from: { type: 'string', enum: ['selection', 'artboard', 'library', 'character'] },
                  artboard_id: { type: 'string', 'x-ref': ['document/artboards'] },
                },
              },
            },
            seed: { type: 'integer', minimum: 0 },
            shape: { type: 'string', enum: ['artboard', 'square', 'landscape', 'portrait'] },
          },
        },
      },
    ],
  };
  const entry = surfaceIndex(vector).index[0];

  it('gives the whole in place of the outline, and the outline when the index must be shorter', () => {
    expect(indexLine(entry)).toBe(
      '- vector_studio_generate_picture: Makes a picture from a prompt. (prompt, artboard_id?: row of document/artboards, place?: boolean, ' +
        'references?: [{from: selection|artboard|library|character; artboard_id?: row of document/artboards}]×≤10, seed?: integer ≥0, ' +
        'shape?: artboard|square|landscape|portrait)',
    );
    expect(indexLine(entry, '', '', '', true, false)).toBe(
      '- vector_studio_generate_picture: Makes a picture from a prompt. (prompt, artboard_id?: row of document/artboards, place?: boolean, references?: list, +2 more)',
    );
    // A list named inside an object's braces is still a list the line names.
    expect(rowListsOf(entry.inputWhole!)).toEqual(['document/artboards']);
  });

  it('refuses an index whose whole input is not text', () => {
    expect(isSurfaceIndex({ ...surfaceIndex(vector), index: [{ ...entry, inputWhole: 3 }] })).toBe(false);
  });

  it('is said in outline first to fit, the lines that save most first, before any description is left out', () => {
    const many: PageSurface = {
      ...pageFromIndex([surfaceIndex(vector)])[0],
      index: Array.from({ length: 30 }, (_, i) => ({ ...entry, id: `picture_${i}` })),
    };
    const whole = indexFit([many], Infinity);
    expect(whole.step).toBe('whole');
    expect(whole.text).toContain('[{from:');
    // Just over: one line in outline, every description kept.
    const one = indexFit([many], whole.text.length - 1);
    expect(one.step).toBe('inputs');
    expect(one.text.split('[{from:').length - 1).toBe(29);
    expect(one.text).not.toContain(COMPACT_LINES_NOTE);
    // The least before a description goes: every line in outline, as `whole: false` gives it.
    const floor = indexText([many], Infinity, { whole: false });
    expect(floor).not.toContain('[{from:');
    expect(floor).toContain('references?: list, +2 more)');
    // (A surface is counted with the blank line that parts it from the next.)
    expect(indexFit([many], floor.length + 2)).toEqual({ text: floor, step: 'inputs' });
    const compact = indexFit([many], floor.length + 1);
    expect(compact.step).toBe('compact');
    expect(compact.text).toContain(COMPACT_LINES_NOTE);
    expect(indexFit([many], 100).step).toBe('ids');
  });

  it('calls only the line’s own list "row", and names any other list its whole names', () => {
    const own: OUISurface = {
      id: 'page:Clips',
      name: 'Clips',
      description: 'Clips',
      actions: Array.from({ length: 12 }, (_, i) => ({
        id: `clips_row_${i}`,
        description: 'Does it.',
        input: {
          type: 'object',
          required: ['item'],
          properties: {
            item: { type: 'string', 'x-row-of': `state/lists/clips.row.${i}` },
            targets: { type: 'array', items: { type: 'object', properties: { clip: { type: 'string', 'x-ref': ['document/clips'] } } } },
          },
        },
      })),
    };
    const text = indexText(pageFromIndex([surfaceIndex(own)]), Infinity);
    expect(text).toContain(ownRowNote('state/lists/clips.row.'));
    expect(text).toContain('(item: row, targets?: [{clip?: row of document/clips}])');
  });
});
