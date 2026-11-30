/**
 * A choice whose options the page gives at run time, said in the page's index by value and title.
 *
 * Music Studio's Generate panel has a Section choice whose options are the clip's sections as the
 * analysis found them: `a1` is "Chorus · 0:19–0:38". The generated manifest declares only a string
 * (the options exist at run time), so the index said `value: a0|a1|a2|a3` (or, for a schema written
 * as a union of titled constants, `value: one of 4`), and every model described the action before
 * choosing: one more call, each re-sending the whole page (about 26.7k input tokens; studio-api's
 * "repaint the chorus with these words" took 4–5 calls where 3 do). Now the index line names each
 * option by value and title, bounded, so the model chooses from the line.
 *
 * The page is the Music Studio fixture of studio-api's PA suite (`music-repaint-chorus-words`), on
 * the product's bindings: the section choice as the product's Select registers it (its live schema
 * from its options, `deriveValueSchema`), and as the suite writes it (a union of titled constants).
 */
import { afterAll, describe, expect, it } from 'vitest';
import { conversationOf, messageText, type ChatRequest, type ScriptedReply } from '@ouispec/agent-worker/testing';
import { indexText, pageFromIndex } from '@ouispec/agent-worker';
import { deriveInputSchema, deriveValueSchema, toolName, type OuiManifest } from '@ouispec/bindings';
import type { AgentEvalPage, AgentEvalSuite } from '@ouispec/contract';
import { INDEX_CHOICE_OPTIONS, type OUISurfaceIndex } from 'oui-spec/spec';
import { createFixturePage } from '../page.js';
import { runEvals } from '../run.js';
import { agent, configFor, recordWith, scratch } from './support.js';

const dirs: Array<() => void> = [];
afterAll(() => dirs.forEach((cleanup) => cleanup()));
const tempDir = () => {
  const s = scratch();
  dirs.push(s.cleanup);
  return s.dir;
};

/** The Generate panel's tasks, as the product's Select declares them in its build. */
const TASKS = [
  { value: 'song', title: 'Write a song' },
  { value: 'cover', title: 'Restyle' },
  { value: 'repaint', title: 'Redraw a section' },
  { value: 'extend', title: 'Extend' },
  { value: 'layer', title: 'Add a part' },
  { value: 'extract', title: 'Pull out a part' },
  { value: 'accompany', title: 'Write music to a vocal' },
];
/** The clip's sections as the analysis found them: the options the Section choice is given at run time. */
const SECTIONS = [
  { value: 'a0', title: 'Verse · 0:00–0:19' },
  { value: 'a1', title: 'Chorus · 0:19–0:38' },
  { value: 'a2', title: 'Bridge · 0:38–0:57' },
  { value: 'a3', title: 'Outro · 0:57–1:10' },
];

type Kind = 'button' | 'text' | 'choice';
const control = (id: string, kind: Kind, title: string, description: string, input = deriveInputSchema(kind, {})) => ({
  name: toolName(id),
  id,
  source: 'control' as const,
  control: kind,
  title,
  description,
  effect: 'edit' as const,
  input,
  reach: [],
  declaredIn: 'src/editor/audio/daw/ui/ClipSections.tsx',
});

/** Music Studio's window as the product's generated manifest declares it: the section choice is a string, its options known only at run time. */
const MUSIC_STUDIO: OuiManifest = {
  version: 1,
  buildId: 'eval',
  surfaces: [
    {
      id: 'page:MusicStudioWindow',
      kind: 'page',
      title: 'Music Studio Window',
      description: 'A song: its tracks, its clips, and the Generate panel.',
      routes: ['/audio/:songId'],
      actions: [
        control(
          'daw.generate.task',
          'choice',
          'Task',
          'What to do on the song: write a new song, or work on the chosen clip.',
          deriveInputSchema('choice', { options: TASKS }),
        ),
        control('daw.generate.section', 'choice', 'Section', 'Put the range over one of the clip’s sections (Chorus 2 is the second chorus).'),
        control('daw.generate.section-words', 'text', 'Section words', 'The words sung in the chosen section.'),
        control('daw.generate.start', 'button', 'Start', 'Start the task: its result lands on new tracks.'),
      ],
      observations: [{ id: 'state', description: 'What the page shows.', schema: { type: 'object' } }],
    },
  ],
};

/** The fixture page, its section choice's live schema given (`deriveValueSchema` from its options, else the suite's union of titled constants). */
const musicPage = (sectionSchema: Record<string, unknown>): AgentEvalPage => ({
  at: '/audio/song-harbour-lights',
  controls: {
    'daw.generate.task': { value: 'song' },
    'daw.generate.section': { value: '', valueSchema: sectionSchema },
    'daw.generate.section-words': { value: '' },
    'daw.generate.start': {},
  },
});
/** As the product's Select registers its options. */
const BOUND = deriveValueSchema('choice', { options: SECTIONS }) as Record<string, unknown>;
/** As studio-api's suite writes the same choice. */
const TITLED_CONSTANTS = { type: 'string', oneOf: SECTIONS.map((s) => ({ const: s.value, title: s.title })) };

const SECTION_LINE =
  '- daw_generate_section: Put the range over one of the clip’s sections (Chorus 2 is the second chorus). ' +
  '(value: a0 = Verse · 0:00–0:19 | a1 = Chorus · 0:19–0:38 | a2 = Bridge · 0:38–0:57 | a3 = Outro · 0:57–1:10)';
const TASK_LINE =
  '- daw_generate_task: What to do on the song: write a new song, or work on the chosen clip. ' +
  '(value: song = Write a song | cover = Restyle | repaint = Redraw a section | extend = Extend | layer = Add a part | ' +
  'extract = Pull out a part | accompany = Write music to a vocal)';

/** The Music Studio window's entries in a page's index. */
const studioWindow = (index: readonly OUISurfaceIndex[]) => index.find((s) => s.id === 'page:MusicStudioWindow')!.index;

/** The page's index as the worker gives it to the model, from what a turn sent from the page carries. */
async function modelIndex(fixture: AgentEvalPage): Promise<{ text: string; index: OUISurfaceIndex[] }> {
  const page = createFixturePage(fixture, { manifest: MUSIC_STUDIO });
  try {
    const index = ((await page.context()).oui as { index: OUISurfaceIndex[] }).index;
    return { text: indexText(pageFromIndex(index)), index };
  } finally {
    page.close();
  }
}

describe('a choice whose options the page gives at run time', () => {
  it.each([
    ['registered from its options, as the product’s Select is', BOUND],
    ['written as a union of titled constants, as studio-api’s suite writes it', TITLED_CONSTANTS],
  ])('is said in the index by each option’s value and title: %s', async (_, schema) => {
    const { text, index } = await modelIndex(musicPage(schema));
    const entry = studioWindow(index).find((a) => a.id === 'daw_generate_section')!;
    expect(entry.choices).toEqual({ value: 'a0 = Verse · 0:00–0:19 | a1 = Chorus · 0:19–0:38 | a2 = Bridge · 0:38–0:57 | a3 = Outro · 0:57–1:10' });
    const lines = text.split('\n');
    expect(lines).toContain(SECTION_LINE);
    // A choice its build declares is said the same way, and one with no titles that say more keeps its values.
    expect(lines).toContain(TASK_LINE);
    expect(lines).toContain('- daw_generate_section_words: The words sung in the chosen section. (value)');
  });

  it('names at most the first options, each title cut to its limit, and says how many more there are', async () => {
    const many = Array.from({ length: 11 }, (_, i) => ({
      value: `s${i}`,
      title: i === 0 ? 'Intro, the long instrumental opening before the first verse' : `Chorus ${i}`,
    }));
    const { index, text } = await modelIndex(musicPage(deriveValueSchema('choice', { options: many }) as Record<string, unknown>));
    const line = studioWindow(index).find((a) => a.id === 'daw_generate_section')!.choices!.value;
    const said = line.split(' | ');
    expect(said).toHaveLength(INDEX_CHOICE_OPTIONS + 1);
    expect(said[0]).toBe('s0 = Intro, the long instrumental op…');
    expect(said.at(-1)).toBe(`+${11 - INDEX_CHOICE_OPTIONS} more`);
    // "+N more" is what the model is told to describe past (LINE_SAYS_ALL).
    expect(text).toContain('| s7 = Chorus 7 | +3 more)');
  });

  it('changes the index only when its options change, so the page’s block is read from the cache', async () => {
    const once = await modelIndex(musicPage(BOUND));
    const again = await modelIndex({ ...musicPage(BOUND), controls: { ...musicPage(BOUND).controls, 'daw.generate.task': { value: 'repaint' } } });
    // The task's value is the page state's, not the index's.
    expect(again.text).toBe(once.text);
    const renamed = await modelIndex(
      musicPage(deriveValueSchema('choice', { options: SECTIONS.map((s) => (s.value === 'a1' ? { ...s, title: 'Chorus · 0:20–0:38' } : s)) }) as Record<string, unknown>),
    );
    expect(renamed.text).not.toBe(once.text);
    expect(renamed.text).toContain('a1 = Chorus · 0:20–0:38');
  });
});

// ─── Through a turn: "repaint the chorus with these words" in three calls ────

const pageIndexOf = (request: ChatRequest): string => {
  const block = request.messages.map((m) => (m.role === 'system' ? String(m.content) : '')).find((c) => c.includes('<page_index>'));
  return block ? block.slice(block.indexOf('<page_index>'), block.indexOf('</page_index>')) : '';
};
const act = (id: string, action: string, input?: Record<string, unknown>) => ({ id, name: 'ui_act', args: { action, ...(input ? { input } : {}) } });

describe('repainting the chorus with the words given', () => {
  const suite: AgentEvalSuite = {
    version: 1,
    name: 'music studio',
    page: musicPage(BOUND),
    scenarios: [
      {
        id: 'music-repaint-chorus-words',
        title: 'Redraws the chorus with the words given, through the Generate panel',
        turns: [
          {
            user: 'Repaint the chorus with these words: "Lanterns glowing on the harbour"',
            expect: {
              page: {
                ran: [
                  { action: 'daw.generate.task', input: { value: 'repaint' } },
                  { action: 'daw.generate.section', input: { value: 'a1' } },
                  { action: 'daw.generate.section-words', input: { value: 'Lanterns glowing on the harbour' } },
                  { action: 'daw.generate.start' },
                ],
              },
              calls: [{ tool: 'ui_describe', times: 0 }],
            },
          },
        ],
      },
    ],
  };
  /**
   * A model that acts only on what the index line says: it finds the chorus's value in the
   * section line, sets every field at once, then starts. Without the titles it has no value to
   * give, and describes first, as every model measured did.
   */
  const model = (request: ChatRequest): ScriptedReply | undefined => {
    const tools = conversationOf(request).filter((m) => m.role === 'tool').length;
    if (tools === 0) {
      const chorus = /daw_generate_section: [^\n]*\bvalue: [^\n]*?\b(\w+) = Chorus\b/.exec(pageIndexOf(request))?.[1];
      if (!chorus) return { toolCalls: [{ id: 'call_describe', name: 'ui_describe', args: { actions: ['daw_generate_section'] } }] };
      return {
        toolCalls: [
          act('call_task', 'daw_generate_task', { value: 'repaint' }),
          act('call_section', 'daw_generate_section', { value: chorus }),
          act('call_words', 'daw_generate_section_words', { value: 'Lanterns glowing on the harbour' }),
        ],
      };
    }
    if (tools === 3) return { toolCalls: [act('call_start', 'daw_generate_start')] };
    const last = conversationOf(request).at(-1);
    return { text: `Redrawing the chorus with your words. (${last ? messageText(last).slice(0, 40) : ''})` };
  };

  it('chooses the chorus from the index line, describing nothing, and every step reads the same page index', async () => {
    const config = configFor(tempDir(), {
      suites: [suite],
      channels: { web_chat: {} },
      page: { manifest: MUSIC_STUDIO },
      agent: () => agent([]),
    });
    const { result, requests } = await recordWith(model, () => runEvals(config, { mode: 'record' }));
    expect(result.cases[0].failures).toEqual([]);
    // Three model calls that act, and the answer: no describe.
    const steps = requests.filter((r) => pageIndexOf(r) !== '');
    expect(steps).toHaveLength(3);
    expect(pageIndexOf(steps[0])).toContain(SECTION_LINE);
    // The page's block is the same on every step: what changed is the page state's, after the conversation.
    expect(new Set(steps.map(pageIndexOf)).size).toBe(1);
  });
});
