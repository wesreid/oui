/**
 * A room action's index line says what it takes whole, so the model runs it without describing it first.
 *
 * studio-api's PA evals for Image and Vector Studio (#814, 2026-11-30) described five room actions before
 * running them, on every model: Image Studio's lens blur (its line said `focusPoint?: list`, `+1 more`),
 * generate-image (`references?: list`), Vector Studio's generate-picture (`references?: list`, `+2 more`)
 * and add-picture-reference (`+3 more`), and Haiku's AI upscale. Each describe is one more call, each
 * re-sending the whole page (about 26k input tokens). Now an entry carries `inputWhole` where its `input`
 * leaves something out or says it in outline and the whole says everything, and the line gives it.
 *
 * The fixture is those actions exactly as studio-ui's build declares them (studio-api's
 * `src/evals/pa/page/rooms.json` on #814's branch).
 */
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { conversationOf, type ChatRequest, type ScriptedReply } from '@ouispec/agent-worker/testing';
import { indexText, LINE_SAYS_ALL, pageFromIndex } from '@ouispec/agent-worker';
import type { AgentEvalPage, AgentEvalSuite } from '@ouispec/contract';
import { INDEX_WHOLE_INPUT_CHARS, type OUISurfaceIndex } from 'oui-spec/spec';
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

const ROOMS = JSON.parse(readFileSync(new URL('./fixtures/studio-rooms.json', import.meta.url), 'utf8')) as {
  surfaces: NonNullable<AgentEvalPage['surfaces']>;
};
const page: AgentEvalPage = { at: '/vector/doc-1', surfaces: ROOMS.surfaces };

/** The page's index as the worker gives it to the model, from what a turn sent from the page carries. */
async function modelIndex(): Promise<{ text: string; index: OUISurfaceIndex[] }> {
  const fixture = createFixturePage(page);
  try {
    const index = ((await fixture.context()).oui as { index: OUISurfaceIndex[] }).index;
    return { text: indexText(pageFromIndex(index)), index };
  } finally {
    fixture.close();
  }
}
const lineOf = (text: string, id: string) => text.split('\n').find((l) => l.startsWith(`- ${id}`) || l.startsWith(`- ${id.replace(/^(image|vector)_studio_/, '')}`))!;
/** What a line says it takes: the brackets at its end. */
const takes = (line: string) => {
  let said = line.slice(line.indexOf(' (', line.indexOf(': ') + 2) + 2, -1);
  // Without what calling it involves, said after what it takes.
  while (/; (reads|needs approval|waits for its work[^;]*)$/.test(said)) said = said.replace(/; (reads|needs approval|waits for its work[^;]*)$/, '');
  return said;
};
/** What the rule the model is given calls a line that does not say everything (`LINE_SAYS_ALL`). */
const outlined = (said: string) => /\+\d+ more|\bobject\(\d+\)|\bone of \d+\b|\b(list|object)(?=$|[,;}])/.test(said);

describe('a room action’s line, as studio-ui’s build declares it', () => {
  it('says each of what it takes whole: every property, a list’s items, an object’s fields', async () => {
    const { text } = await modelIndex();
    const blur = takes(lineOf(text, 'image_studio_lens_blur'));
    expect(blur).toBe(
      'depthLayerId?, focus?: 0–1 fraction, focusPoint?: [px]×2, radius?: 1–200 px, range?: 0–1 fraction',
    );
    const reference = takes(lineOf(text, 'vector_studio_add_picture_reference'));
    expect(reference).toBe(
      'from: selection|artboard|library|character, artboard_id?: row of document/artboards, character_id?, library_id?, ' +
        'role?: character|location|style|costume|…(6), section?: uploads|photos|textures|ai',
    );
    const picture = takes(lineOf(text, 'vector_studio_generate_picture'));
    expect(picture).toContain(
      'references?: [{from: selection|artboard|library|character; artboard_id?: row of document/artboards; character_id?; library_id?; ' +
        'role?: character|location|style|costume|…(6); section?: uploads|photos|textures|ai}]×≤10, seed?: integer ≥0, shape?: artboard|square|landscape|portrait',
    );
    expect(takes(lineOf(text, 'image_studio_generate_image'))).toContain(
      'references?: [{assetId?; characterId?; layerId?; role?: character|location|style|costume|…(6)}]×≤9',
    );
    // None of them shows what the rule says sends the model to the definition.
    for (const id of ['image_studio_lens_blur', 'image_studio_generate_image', 'vector_studio_generate_picture', 'vector_studio_add_picture_reference']) {
      expect(outlined(takes(lineOf(text, id))), id).toBe(false);
    }
    expect(LINE_SAYS_ALL).toContain('"object" or "list" with nothing after it');
  });

  it('carries the whole beside the line it had, within its bound, and only where the line said less', async () => {
    const { index } = await modelIndex();
    const entries = index.flatMap((s) => s.index);
    const entry = (id: string) => entries.find((e) => e.id === id)!;
    expect(entry('image_studio_lens_blur').input).toBe('depthLayerId?: string, focus?: number 0–1 fraction, focusPoint?: list of number px, radius?: number 1–200 px, +1 more');
    for (const e of entries.filter((e) => e.inputWhole)) expect(e.inputWhole!.length).toBeLessThanOrEqual(INDEX_WHOLE_INPUT_CHARS);
    // The AI upscale's line already said everything: nothing is added. (Haiku described it all the same.)
    expect(entry('image_studio_ai_upscale').inputWhole).toBeUndefined();
  });
});

// ─── Through a turn: a picture in the selection's style, with no describe ────

const pageIndexOf = (request: ChatRequest): string => {
  const block = request.messages.map((m) => (m.role === 'system' ? String(m.content) : '')).find((c) => c.includes('<page_index>'));
  return block ? block.slice(block.indexOf('<page_index>'), block.indexOf('</page_index>')) : '';
};

describe('a picture in the selection’s style, from Vector Studio', () => {
  const suite: AgentEvalSuite = {
    version: 1,
    name: 'vector studio',
    page,
    scenarios: [
      {
        id: 'vector-picture-from-selection-style',
        title: 'Makes a fox in the selected badge’s style, its reference given inline',
        turns: [
          {
            user: 'Make a fox in the same style as the badge I selected',
            expect: {
              page: { ran: [{ action: 'vector_studio_generate_picture', input: { prompt: 'A fox badge in the style of the selected badge' } }] },
              calls: [{ tool: 'ui_describe', times: 0 }],
            },
          },
        ],
      },
    ],
  };
  /**
   * A model that runs an action only when its line says each input it gives, as the rule it is told
   * says, and describes it otherwise: what the five actions' lines made every model do before.
   */
  const model = (request: ChatRequest): ScriptedReply | undefined => {
    if (conversationOf(request).some((m) => m.role === 'tool')) return { text: 'The fox is on its way, in the badge’s style.' };
    const line = pageIndexOf(request).split('\n').find((l) => /^- (vector_studio_)?generate_picture\b/.test(l)) ?? '';
    const says = /references\?: \[\{from: selection\|[^}]*\brole\?: [^}]*\bstyle\b[^}]*\}\]×≤10/.test(line);
    if (!says) return { toolCalls: [{ id: 'call_describe', name: 'ui_describe', args: { actions: ['vector_studio_generate_picture'] } }] };
    return {
      toolCalls: [
        {
          id: 'call_generate',
          name: 'ui_act',
          args: {
            action: 'vector_studio_generate_picture',
            input: { prompt: 'A fox badge in the style of the selected badge', references: [{ from: 'selection', role: 'style' }] },
          },
        },
      ],
    };
  };

  it('runs it from the line, describing nothing, and every step reads the same page index', async () => {
    const config = configFor(tempDir(), { suites: [suite], channels: { web_chat: {} }, agent: () => agent([]) });
    const { result, requests } = await recordWith(model, () => runEvals(config, { mode: 'record' }));
    expect(result.cases[0].failures).toEqual([]);
    const steps = requests.filter((r) => pageIndexOf(r) !== '');
    expect(steps).toHaveLength(2);
    expect(new Set(steps.map(pageIndexOf)).size).toBe(1);
  });
});
