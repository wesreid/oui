/**
 * The tab's lookup over what its build knows of itself: the
 * answers to `oui.find` (every action, page and feature of the app, searched
 * by words) and `oui.guide` (any page's knowledge, or a feature's engines,
 * read without going there).
 *
 * It reads the build's own generated manifest and knowledge, which the tab
 * already holds, so it answers for exactly the build the person has open. The
 * search is BM25 over each action's title, its own words, where a person finds
 * it, its page, what its input says it takes and the words of the engine task
 * it runs; over each page's title and summary; and over each feature's name,
 * tasks and inputs. Beside the results it gives the rules for directing a
 * feature that the words ask about. It is deterministic: the same words on the same build
 * always give the same results, in the same order. Nothing here names a
 * feature of any app.
 */
import type { EngineKnowledge, GeneratedKnowledge, ManifestAction, ManifestSurface, OuiManifest, PageKnowledge } from '@ouispec/contract';

import {
  actionNeeds,
  actionRank,
  describeStep,
  pageLinks,
  pictureSources,
  routeTakesId,
  takesAttachment,
  takesPicture,
  wayTo,
  wayWords,
  type AppPage,
  type PageLinks,
} from './app.js';
import { engineGuideText, namedEngine } from './engines.js';
import { actionItemType, anItem, itemTypeWords, listedItemTypes } from './items.js';
import type { JsonSchema } from './json-schema.js';
import { ROOM_SET_PROPERTIES_ID } from './room.js';
import { buildGates, openPageForPath, scopeKey, scopeKnowledge, scopeManifest, type GateFilter } from './scope.js';

/** What a lookup answers: data the assistant is given, or why it could not (oui-spec's `OUILookupAnswer`). */
export type KnowledgeLookupAnswer =
  | { success: true; data: unknown }
  | { success: false; error: { code: string; message: string } };

/** The lookup a runtime answers `oui.find` and `oui.guide` with (oui-spec's `OUILookup`). */
export interface KnowledgeLookup {
  find(params: Record<string, unknown>): KnowledgeLookupAnswer;
  guide(params: Record<string, unknown>): KnowledgeLookupAnswer;
}

export interface KnowledgeLookupOptions {
  /** This build's generated knowledge. */
  knowledge: GeneratedKnowledge;
  /** This build's generated manifest. */
  manifest: OuiManifest;
  /** The address of the page the person is on, read at each search: the way to each result starts there. */
  location?: () => string;
  /**
   * Which gates the session may see (`routeGates`), read at each search and
   * each guide: a page it may not see is never a result, never a page on the
   * way to one, and never read. Without it, every page.
   */
  allows?: GateFilter;
}

/** Results one search gives when it names no limit, and the most it gives. */
export const FIND_DEFAULT_RESULTS = 5;
export const FIND_MAX_RESULTS = 10;
/** The most characters of a page's knowledge one `oui.guide` answer gives. */
export const GUIDE_PAGE_CHARS = 12_000;

// ─── Words ───────────────────────────────────────────────────────────────────

/** Words that say nothing about what an action does. */
const STOP_WORDS = new Set(
  'a an and are as at be but by can do does for from has have how i in into is it its it’s me my of on or our so that the their them then there these this those to up us was we what when where which who will with you your'.split(' '),
);

/**
 * A word reduced to the part its forms share: "layers", "layer" → "layer"; "removed", "removing", "remove" →
 * "remov"; and the one who does it or the doing of it with the doing: "generator", "generation", "generate" →
 * "generat"; "editor", "edit" → "edit"; "selection", "select" → "select". An ending comes off only where at least
 * four letters stay, so "layer", "user", "motion" and "action" stay themselves.
 */
export function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  if (w.length > 6 && w.endsWith('ion')) w = w.slice(0, -3);
  else if (w.length > 5 && (w.endsWith('or') || w.endsWith('er')) && !w.endsWith('eer')) w = w.slice(0, -2);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

/**
 * Stems that name the same thing, as one: a person says "photo" where an app's controls say "image" or "picture".
 * Only words that mean the same in every app's controls; a word a product uses in a sense of its own stays itself.
 */
const SAME_THING: ReadonlyMap<string, string> = new Map([
  ['photo', 'imag'],
  ['photograph', 'imag'],
  ['pictur', 'imag'],
  ['pic', 'imag'],
]);

/** The stem a picture is said by, once `SAME_THING` has made its names one. */
const PICTURE = 'imag';
/** The stem of the picture a result starts from or is made to follow: a reference. */
const REFERENCE = 'referenc';
/**
 * Words that, said just before a picture, name the picture a result starts from or follows, as a reference does:
 * "a source image", "the base picture", "my original photo". Alone they keep their own sense ("data source").
 */
const REFERENCE_BEFORE_PICTURE: ReadonlySet<string> = new Set(['sourc', 'bas', 'original', 'start', 'input']);

/**
 * Text as the search's words: lower case, split on anything that is not a letter or digit, stop words out, stemmed,
 * stems that name the same thing made one (`SAME_THING`), and a source, base or original picture said as the
 * reference picture it is (`REFERENCE_BEFORE_PICTURE`).
 */
export function searchWords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(w => w && !STOP_WORDS.has(w))
    .map(stem)
    .map(word => SAME_THING.get(word) ?? word);
  return words.map((word, i) => (REFERENCE_BEFORE_PICTURE.has(word) && words[i + 1] === PICTURE ? REFERENCE : word));
}

// ─── What is searched ────────────────────────────────────────────────────────

/**
 * One thing the search can find: an action, a field a room sets, or a command a room runs; a page; or a
 * feature's engines.
 */
interface Entry {
  kind: 'action' | 'page' | 'engine';
  /** What makes it one thing, however many pages it is on. */
  key: string;
  title: string;
  /** The tool that does it; empty for a page or an engine. */
  tool: string;
  /** For a room's field or command: what to pass the tool. */
  call?: string;
  /** Its own words. */
  what: string;
  /** Where a person finds it on its page, in words. */
  where: string;
  /** For an action, a field or a command: the action and its surface. */
  action?: ManifestAction;
  surface?: ManifestSurface;
  /** For an engine: the feature. */
  engine?: EngineKnowledge;
  /** The features it runs on, with the task it does on each, in words ("Imaging (Remove)"). */
  runsOn: string[];
  /** What it takes there, in words, when it runs on one ("Reference pictures, up to 10"). */
  takes: string[];
  /** The pages it is on; empty when it is on every page (the app's frame). */
  pages: AppPage[];
  /** For an action: the kind of item it acts on (`actionItemType`), when the build declares one. */
  itemType?: string;
  rank: number;
  terms: Map<string, number>;
  length: number;
}

/**
 * Fields of an entry and how much a word in each counts: an action's `engine` is the words of the task it runs (or
 * of what its engine takes, when it names no task), its `inputs` what its own input says it takes. A page counts its
 * title less than an action does, as many actions share a page's words.
 */
const WEIGHTS = { title: 3, where: 1.5, what: 1, page: 1, engine: 1, inputs: 0.5, needs: 0.5, pageTitle: 2, pageWhat: 0.5 } as const;

/** Where a page and a feature's engines rank among actions on a tie: after what makes something. */
const PAGE_RANK = 6;
const ENGINE_RANK = 3;

/**
 * An action's own words, as its binding or its room wrote them: its description without the tool's lead-in, its
 * title, how it is done (`Type into “Director sound”: `) and the sentences that say where it is.
 */
export function actionWords(action: ManifestAction): string {
  return ownWords(action).replace(/^[^“”:]{1,40}“[^”]*”: /, '');
}

/** An action's own words: its description without the tool's lead-in and the sentences that say where it is. */
function ownWords(action: ManifestAction): string {
  let text = action.description;
  const lead = text.indexOf('": ');
  if (action.source === 'control' && lead !== -1 && lead < 120) text = text.slice(lead + 3);
  else if (text.startsWith(`${action.title}: `)) text = text.slice(action.title.length + 2);
  return text
    .split(/ It is (?:in|on|one per row)| It goes to | It saves through | It starts a job/)[0]
    .replace(/\s*\([^()]*›[^()]*\)\s*$/, '')
    .trim();
}

/** The fields a room's set-properties action takes: each field's id, title, section and words. */
function roomFields(action: ManifestAction): { id: string; title: string; where: string; what: string }[] {
  const values = action.input.properties?.values?.properties ?? {};
  return Object.entries(values).map(([id, schema]: [string, JsonSchema]) => {
    const text = schema.description ?? '';
    const colon = text.indexOf(': ');
    const head = colon === -1 ? text : text.slice(0, colon);
    const where = head.includes('›') ? head : '';
    const title = (where ? head.split('›').pop()! : id).trim();
    return { id, title, where, what: colon === -1 ? '' : text.slice(colon + 2) };
  });
}

/**
 * The choices a room action names by one of its properties, each an entry of its own: the commands its
 * run-command takes, or the members of an action family (`roomActionFamily`, its `op`). Such a property
 * is a string enum whose description is a line per value, "id = Title (keys): words", every line of it;
 * each is called as `<property>: <id>`. Empty for an action with none.
 */
export function roomChoices(action: ManifestAction): { property: string; id: string; title: string; what: string }[] {
  for (const [property, schema] of Object.entries(action.input.properties ?? {}) as [string, JsonSchema][]) {
    if (!Array.isArray(schema.enum) || typeof schema.description !== 'string') continue;
    const lines = schema.description.split('\n').map(line => line.trim()).filter(Boolean);
    const parsed = lines.map(line => /^([\w.:-]+) = ([^:]+?)(?::\s*(.*))?$/.exec(line));
    if (parsed.length === 0 || parsed.some(m => !m)) continue;
    const values = new Set(schema.enum.map(String));
    const choices = (parsed as RegExpExecArray[])
      .filter(m => values.has(m[1]))
      .map(m => ({ property, id: m[1], title: m[2].trim(), what: (m[3] ?? '').trim() }));
    if (choices.length > 0) return choices;
  }
  return [];
}

function countTerms(parts: [string, number][]): { terms: Map<string, number>; length: number } {
  const terms = new Map<string, number>();
  let length = 0;
  for (const [text, weight] of parts) {
    for (const word of searchWords(text)) {
      terms.set(word, (terms.get(word) ?? 0) + weight);
      length += weight;
    }
  }
  return { terms, length };
}

/** The pages a surface is on: its own page, or every page whose routes it shares; none for a surface on every page. */
function pagesOfSurface(surface: ManifestSurface, pages: readonly AppPage[]): AppPage[] {
  if (surface.kind === 'page') return pages.filter(p => p.surface === surface.id);
  if (surface.routes.includes('*')) return [];
  return pages.filter(p => p.routes.some(r => surface.routes.includes(r)));
}

/** What an input says it takes, in its properties' words: what the search finds an action by besides its own. */
function inputDescriptions(input: JsonSchema): string {
  return Object.values(input.properties ?? {})
    .map(schema => (typeof (schema as JsonSchema).description === 'string' ? (schema as JsonSchema).description! : ''))
    .filter(Boolean)
    .join(' ');
}

/**
 * What an action runs on, from the features its capability names: the words the search finds it by (its task's
 * label and description, or, when it names no task, what the engines do and take) and how a result says it.
 */
function engineJoin(action: ManifestAction, engines: readonly EngineKnowledge[]): { words: string; runsOn: string[]; takes: string[] } {
  if (!action.capability) return { words: '', runsOn: [], takes: [] };
  const words: string[] = [];
  const runsOn: string[] = [];
  const takes: string[] = [];
  for (const engine of engines) {
    if (!engine.capabilities.includes(action.capability)) continue;
    const task = action.task ? engine.tasks.find(t => t.capability === action.capability && t.id === action.task) : undefined;
    if (action.task && !task) continue;
    runsOn.push(`${engine.title}${task ? ` (${task.label})` : ''}`);
    // A field that sets one of its settings is found by its feature and that setting's words, in its own input.
    if (action.parameter) {
      words.push(engine.title);
      continue;
    }
    // What it takes: its task's, when the task says; else everything the feature takes.
    const taken = task?.takes ?? engine.inputs.map(i => `${i.label}${i.maxCount && i.maxCount > 1 ? `, up to ${i.maxCount}` : ''}`);
    for (const t of taken) if (!takes.includes(t)) takes.push(t);
    words.push(
      engine.title,
      ...(task ? [task.label, task.description] : engine.tasks.filter(t => t.capability === action.capability).map(t => t.label)),
      ...taken,
    );
  }
  return { words: words.join(' '), runsOn, takes };
}

function entriesOf(manifest: OuiManifest, pages: readonly AppPage[], knowledge: GeneratedKnowledge): Entry[] {
  const out: Entry[] = [];
  const engines = knowledge.engines ?? [];
  const pageSurfaces = new Map(manifest.surfaces.filter(s => s.kind === 'page').map(s => [s.id, s]));
  for (const surface of manifest.surfaces) {
    if (surface.kind === 'navigation') continue;
    const on = pagesOfSurface(surface, pages);
    const pageWords = on.map(p => p.title).join(' ');
    const onPages = on.flatMap(p => pageSurfaces.get(p.surface) ?? []);
    for (const action of surface.actions) {
      const itemType = actionItemType(action, onPages);
      const where = action.reach
        .filter(s => s.kind !== 'route')
        .map(describeStep)
        .join(', ');
      const needs = actionNeeds(action, on[0] ?? null, surface.kind === 'room' ? surface : undefined).join(' ');
      const { words: engineWords, runsOn, takes } = engineJoin(action, engines);
      const add = (title: string, what: string, at: string, call?: string, inputs = '') => {
        const { terms, length } = countTerms([
          [title, WEIGHTS.title],
          [at, WEIGHTS.where],
          [what, WEIGHTS.what],
          [pageWords || surface.title, WEIGHTS.page],
          [engineWords, WEIGHTS.engine],
          [inputs, WEIGHTS.inputs],
          [needs, WEIGHTS.needs],
        ]);
        out.push({
          kind: 'action',
          key: `action\u0000${action.name}\u0000${call ?? ''}`,
          title,
          tool: action.name,
          ...(call ? { call } : {}),
          what,
          where: at,
          action,
          surface,
          runsOn,
          takes,
          pages: on,
          ...(itemType ? { itemType } : {}),
          rank: actionRank(action),
          terms,
          length,
        });
      };
      if (action.source === 'room-action' && action.id.endsWith(`/action/${ROOM_SET_PROPERTIES_ID}`)) {
        for (const f of roomFields(action)) add(f.title, f.what, f.where || where, `values.${f.id}`);
        continue;
      }
      // Its commands (run-command) or its family's members, each found by its own words.
      const choices = action.source === 'room-action' ? roomChoices(action) : [];
      if (choices.length > 0) {
        for (const c of choices) add(c.title, c.what, where, `${c.property}: ${c.id}`);
        continue;
      }
      add(action.title, ownWords(action), where, undefined, inputDescriptions(action.input));
    }
  }
  // Each page, by its title and what its summary says it is for: what a person names when they name a place.
  for (const page of knowledge.pages) {
    const at = pages.find(p => p.surface === page.surface);
    if (!at) continue;
    const what = summaryWords(page);
    const { terms, length } = countTerms([
      [page.summary.title, WEIGHTS.pageTitle],
      [what, WEIGHTS.pageWhat],
    ]);
    out.push({ kind: 'page', key: `page\u0000${page.surface}`, title: page.summary.title, tool: '', what, where: '', runsOn: [], takes: [], pages: [at], rank: PAGE_RANK, terms, length });
  }
  // Each feature's engines, by its name, its variants, the tasks it does, what it takes, and the pages that use it.
  for (const engine of engines) {
    const usedOn = [...new Set(engine.usedBy.map(u => u.surface))].flatMap(surface => pages.filter(p => p.surface === surface));
    const { terms, length } = countTerms([
      [engine.title, WEIGHTS.title],
      [(engine.variants ?? []).join(' '), WEIGHTS.where],
      [[...engine.tasks.flatMap(t => [t.label, t.description]), ...engine.inputs.flatMap(i => [i.label, i.description])].join(' '), WEIGHTS.what],
      [usedOn.map(p => p.title).join(' '), WEIGHTS.page],
    ]);
    out.push({
      kind: 'engine',
      key: `engine\u0000${engine.title}`,
      title: engine.title,
      tool: '',
      what: summaryWords(engine),
      where: '',
      engine,
      runsOn: [],
      takes: [],
      pages: usedOn,
      rank: ENGINE_RANK,
      terms,
      length,
    });
  }
  return out;
}

/** A summary's words after the name it starts with ("Images (/images): …" → "…"). */
function summaryWords(item: { summary: { title: string; content: string } }): string {
  const { title, content } = item.summary;
  const colon = content.indexOf(': ');
  return colon !== -1 && colon <= title.length + 80 ? content.slice(colon + 2) : content;
}

// ─── BM25 ────────────────────────────────────────────────────────────────────

const K1 = 1.2;
const B = 0.75;

/** One directing rule of a feature, as the search holds it. */
interface Rule {
  feature: string;
  variants?: readonly string[];
  rule: string;
  /** The words it says itself. */
  own: ReadonlySet<string>;
  /** Those, and the words of what it directs: its feature, the variants it is for and what the feature does. */
  words: ReadonlySet<string>;
}

interface Index {
  entries: Entry[];
  /** How many entries hold each word. */
  holding: Map<string, number>;
  averageLength: number;
}

function buildIndex(entries: Entry[]): Index {
  const holding = new Map<string, number>();
  let total = 0;
  for (const e of entries) {
    total += e.length;
    for (const word of e.terms.keys()) holding.set(word, (holding.get(word) ?? 0) + 1);
  }
  return { entries, holding, averageLength: entries.length ? total / entries.length : 0 };
}

// ─── How to direct a feature ─────────────────────────────────────────────────

/** The most directing rules one search gives, beside its results. */
export const FIND_MAX_RULES = 3;

/** The doing in "create ambience", "add a pause", "make it whisper": stems that say nothing about what to direct. */
const DOING: ReadonlySet<string> = new Set(['add', 'creat', 'get', 'giv', 'hav', 'mak', 'need', 'put', 'set', 'us', 'want', 'writ']);

function rulesOf(knowledge: GeneratedKnowledge): Rule[] {
  return (knowledge.engines ?? []).flatMap(engine => {
    const about = searchWords(`${engine.title} ${engine.summary.content}`);
    return (engine.directing ?? []).flatMap(({ variants, rules }) =>
      rules.map(rule => {
        const own = new Set(searchWords(rule));
        const words = new Set([...own, ...about, ...searchWords((variants ?? []).join(' '))]);
        return { feature: engine.title, ...(variants ? { variants } : {}), rule, own, words };
      }),
    );
  });
}

/**
 * The directing rules a query asks about ("no background noise", "a pause in the speech"), best first: a rule says the
 * query's most telling word itself (the one fewest rules say), and with what it directs at least two of its words, or
 * the one when the query, less its doing (`DOING`), has only one. A word fewer rules say counts more, and one a rule says itself counts double. They come beside the results, whose order they never change.
 */
function rulesFor(rules: readonly Rule[], words: readonly string[]): Pick<Rule, 'feature' | 'variants' | 'rule'>[] {
  const asked = [...new Set(words)].filter(w => !DOING.has(w));
  const saying = new Map(asked.map(w => [w, rules.filter(r => r.own.has(w)).length]));
  const fewest = Math.min(...[...saying.values()].filter(n => n > 0));
  const telling = asked.filter(w => saying.get(w) === fewest);
  const weight = new Map(asked.map(w => [w, Math.log(1 + rules.length / (1 + saying.get(w)!))]));
  return rules
    .map((rule, at) => {
      const said = asked.filter(w => rule.words.has(w));
      const fits = said.length >= Math.min(2, asked.length) && telling.some(w => rule.own.has(w));
      return { rule, at, score: fits ? said.reduce((n, w) => n + weight.get(w)! * (rule.own.has(w) ? 2 : 1), 0) : 0 };
    })
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, FIND_MAX_RULES)
    .map(({ rule: { feature, variants, rule } }) => ({ feature, ...(variants ? { variants } : {}), rule }));
}

/** Words as a name is said: lower case, one space between, nothing but letters and digits. */
function said(text: string): string {
  return ` ${text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `;
}

/**
 * How much more a page or a feature counts when the query says its whole name, as it is written ("what can Studio
 * Imaging do"): its stems alone cannot tell "Studio Imaging" from a page called "Image Studio". An action's title
 * is a verb a query says in any case, so it gets none.
 */
const NAMED_WHOLE = 2;

function score(index: Index, entry: Entry, words: readonly string[], query = ''): number {
  const bm25 = bm25Score(index, entry, words);
  return entry.kind !== 'action' && bm25 > 0 && query.includes(said(entry.title)) ? bm25 * NAMED_WHOLE : bm25;
}

function bm25Score(index: Index, entry: Entry, words: readonly string[]): number {
  const n = index.entries.length;
  let sum = 0;
  for (const word of new Set(words)) {
    const tf = entry.terms.get(word);
    if (!tf) continue;
    const df = index.holding.get(word) ?? 0;
    const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
    sum += (idf * tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * entry.length) / (index.averageLength || 1)));
  }
  return sum;
}

// ─── The lookup ──────────────────────────────────────────────────────────────

/** A page's knowledge as `oui.guide` gives it: its detail, how its parts relate, and its recipes by name. */
function guideText(page: PageKnowledge): string {
  return [
    `${page.detail.title}\n${page.detail.content}`,
    page.relationships ? `${page.relationships.title}\n${page.relationships.content}` : '',
    page.recipes.length
      ? `Recipes on this page (each is in its knowledge once you are there):\n${page.recipes.map(r => `- ${r.name}: ${r.trigger}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** `text` cut at a line end at most `max` characters in, never mid-line when a line end is near. */
function cutAt(text: string, max: number): string {
  if (text.length <= max) return text;
  const end = text.lastIndexOf('\n', max);
  return text.slice(0, end > max / 2 ? end : max);
}

/**
 * The page a name means: a route, an address on one (`pageAt`), a title with
 * its route as the map and a page's entry write it ("Image Studio /image",
 * "Image Studio (/image)"), a title (whatever its case), or (`start`) the one
 * title it starts. A title two pages share is ambiguous, and says which pages.
 */
function namedPage(
  pages: readonly PageKnowledge[],
  pageAt: (path: string) => PageKnowledge | null,
  name: string,
  /** Whether a title it starts is enough: asked only when no page and no feature has the name itself. */
  start = false,
): { page: PageKnowledge } | { ambiguous: PageKnowledge[] } | null {
  const clean = name.trim();
  if (!clean) return null;
  const byRoute = pages.find(p => p.routes.includes(clean));
  if (byRoute) return { page: byRoute };
  if (clean.startsWith('/')) {
    const at = pageAt(clean);
    return at ? { page: at } : null;
  }
  const lower = clean.toLowerCase();
  const withRoute = /^(.+?)\s+\(?(\/[^\s()]*)\)?$/.exec(clean);
  if (withRoute) {
    const route = withRoute[2];
    const at = pages.find(p => p.routes.includes(route)) ?? pageAt(route);
    if (at && at.summary.title.toLowerCase() === withRoute[1].toLowerCase()) return { page: at };
  }
  const one = (matches: PageKnowledge[]) => (matches.length === 1 ? { page: matches[0] } : matches.length > 1 ? { ambiguous: matches } : null);
  return one(pages.filter(p => (start ? p.summary.title.toLowerCase().startsWith(lower) : p.summary.title.toLowerCase() === lower)));
}

/**
 * The lookup over a build: `find` searches every action of the app and gives
 * each match with the way to it from the page the person is on and what it
 * needs first; `guide` gives one page's knowledge. Built once, the first time
 * either is asked, and again when what the session may see (`allows`) changes:
 * both answer for the build as the session sees it.
 */
export function createKnowledgeLookup({ knowledge, manifest, location, allows }: KnowledgeLookupOptions): KnowledgeLookup {
  // The build as each session sees it (`allows`): built once for what it may see, again only when that changes.
  const gates = buildGates(knowledge.pages);
  let built: {
    key: string | null;
    knowledge: GeneratedKnowledge;
    index: Index;
    /** How to direct each feature, a rule each. */
    rules: Rule[];
    pages: AppPage[];
    links: PageLinks;
    /** The kinds of item each page lists, and the one its address opens, by page surface. */
    kinds: Map<string, { lists: string[]; opens?: string }>;
  } | null = null;
  const ready = () => {
    const key = scopeKey(gates, allows);
    if (!built || built.key !== key) {
      const scoped = scopeKnowledge(knowledge, allows);
      const surfaces = scopeManifest(manifest, allows);
      const pages: AppPage[] = scoped.pages.map(p => ({ surface: p.surface, routes: p.routes, title: p.summary.title }));
      built = {
        key,
        knowledge: scoped,
        index: buildIndex(entriesOf(surfaces, pages, scoped)),
        rules: rulesOf(scoped),
        pages,
        links: pageLinks(pages, surfaces.surfaces),
        kinds: pageKinds(surfaces, pages),
      };
    }
    return built;
  };
  /** The page open to the session at an address: matched against every route of the build. */
  const pageAt = (scoped: GeneratedKnowledge, path: string): PageKnowledge | null => {
    const page = openPageForPath(knowledge, path, allows);
    return page ? (scoped.pages.find(p => p.surface === page.surface) ?? null) : null;
  };
  const refuse = (message: string): KnowledgeLookupAnswer => ({ success: false, error: { code: 'INVALID_PARAMS', message } });

  return {
    find(params) {
      const query = typeof params.query === 'string' ? params.query.trim() : '';
      if (!query) return refuse('find takes query: what to find, in words ("remove an object from a picture").');
      const limit = params.limit === undefined ? FIND_DEFAULT_RESULTS : params.limit;
      if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > FIND_MAX_RESULTS) {
        return refuse(`find takes limit: a whole number from 1 to ${FIND_MAX_RESULTS}.`);
      }
      const words = searchWords(query);
      if (!words.length) return refuse(`"${query}" has no word to search for: say what the capability does.`);
      const { index, rules, pages, links, knowledge: scoped, kinds } = ready();
      const path = location?.() ?? '';
      const onPage = path ? pageAt(scoped, path) : null;
      const current = onPage ? (pages.find(p => p.surface === onPage.surface) ?? null) : null;

      const scored = index.entries
        .map(entry => ({ entry, score: score(index, entry, words, said(query)) }))
        .filter(s => s.score > 0)
        .sort(
          (a, b) => b.score - a.score || a.entry.rank - b.entry.rank || a.entry.key.localeCompare(b.entry.key),
        );
      // One result per thing found: a shared action is on many pages, and the nearest one is given.
      const seen = new Set<string>();
      const results: Record<string, unknown>[] = [];
      const given: Entry[] = [];
      for (const { entry } of scored) {
        if (seen.has(entry.key)) continue;
        seen.add(entry.key);
        if (results.length < limit) {
          results.push(resultOf(entry, current, pages, links));
          given.push(entry);
        }
      }
      // What the person is looking at: the kinds of item their page lists, and the one it has open.
      const here = current ? kinds.get(current.surface) : undefined;
      const directing = rulesFor(rules, words);
      const mismatch = current && here ? otherKindNote(current, here, given) : null;
      return {
        success: true,
        data: {
          query,
          ...(current
            ? {
                from: {
                  page: current.title,
                  route: current.routes[0],
                  ...(here?.lists.length ? { lists: here.lists.map(itemTypeWords) } : {}),
                  ...(here?.opens ? { opens: itemTypeWords(here.opens) } : {}),
                },
              }
            : {}),
          results,
          total: seen.size,
          ...(directing.length ? { directing } : {}),
          ...(results.length || directing.length
            ? mismatch
              ? { note: mismatch }
              : {}
            : { note: 'Nothing in the app matches these words. Try the words a person would see on the control, or fewer words.' }),
        },
      };
    },

    guide(params) {
      const name = typeof params.page === 'string' ? params.page : '';
      if (!name.trim()) return refuse('guide takes page: a route ("/image/:imageId"), an address on one, a page’s title, or a feature’s name.');
      const { knowledge: scoped } = ready();
      // A page by its route, address or title; then a feature by its name; then the one page or feature the name starts.
      const exactEngine = (scoped.engines ?? []).find(e => e.title.toLowerCase() === name.trim().toLowerCase());
      const named =
        namedPage(scoped.pages, path => pageAt(scoped, path), name) ?? (exactEngine ? null : namedPage(scoped.pages, path => pageAt(scoped, path), name, true));
      // A name two pages share: which, by route, as the app's map writes them.
      if (named && 'ambiguous' in named) {
        const pages = named.ambiguous;
        return {
          success: false,
          error: {
            code: 'AMBIGUOUS',
            message:
              `${pages.length} pages are called "${pages[0].summary.title}": ${pages.map(p => `"${p.summary.title} ${p.routes[0]}"`).join(', ')}. ` +
              'Name one by its route, or as the map writes it.',
          },
        };
      }
      const from = typeof params.from === 'number' && params.from > 0 ? Math.floor(params.from) : 0;
      const part = (text: string) => {
        const start = Math.min(from, text.length);
        const shown = cutAt(text.slice(start), GUIDE_PAGE_CHARS);
        const next = start + shown.length;
        return { from: start, total: text.length, text: shown, ...(next < text.length ? { next } : {}) };
      };
      if (named) return { success: true, data: { page: named.page.summary.title, routes: named.page.routes, ...part(guideText(named.page)) } };
      // A feature's engines, read whole by its name as a page is.
      const engine = namedEngine(scoped.engines ?? [], name);
      if (engine) return { success: true, data: { engine: engine.title, ...part(engineGuideText(engine)) } };
      const titles = scoped.pages.map(p => p.summary.title).slice(0, 40);
      const engines = (scoped.engines ?? []).map(e => e.title);
      return {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message:
            `No page is named "${name}". Pages: ${titles.map(t => `"${t}"`).join(', ')}${scoped.pages.length > 40 ? ', …' : ''}.` +
            (engines.length ? ` Features the app runs on: ${engines.map(t => `"${t}"`).join(', ')}.` : ''),
        },
      };
    },
  };
}

/** The kinds of item each page lists (`listedItemTypes`) and the one its address opens, by page surface. */
function pageKinds(manifest: OuiManifest, pages: readonly AppPage[]): Map<string, { lists: string[]; opens?: string }> {
  const out = new Map<string, { lists: string[]; opens?: string }>();
  for (const page of pages) {
    const on = manifest.surfaces.filter(s => s.kind !== 'navigation' && pagesOfSurface(s, pages).some(p => p.surface === page.surface));
    const lists = listedItemTypes(on);
    const opens = manifest.surfaces.find(s => s.id === page.surface)?.itemType;
    if (lists.length || opens) out.set(page.surface, { lists, ...(opens ? { opens } : {}) });
  }
  return out;
}

/** A kind's words for more than one ("gallery items", "categories", "boxes"). */
function plural(words: string): string {
  if (/(?:s|x|z|ch|sh)$/.test(words)) return `${words}es`;
  if (/[^aeiou]y$/.test(words)) return `${words.slice(0, -1)}ies`;
  return `${words}s`;
}

/** Kinds in words, joined as a sentence lists them ("gallery item", "asset image and layered image"), or their plurals. */
function kindList(types: readonly string[], many = false): string {
  const words = types.map(itemTypeWords).map(w => (many ? plural(w) : w));
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '');
}

/**
 * What a search says when the person's page shows items of some kinds and none
 * of its results acts on one of them, while some act on items of another kind:
 * an action on another kind of item, whatever its words, is not a way to change
 * the ones the person is looking at. Null otherwise.
 */
function otherKindNote(current: AppPage, here: { lists: string[]; opens?: string }, given: readonly Entry[]): string | null {
  const looking = new Set([...here.lists, ...(here.opens ? [here.opens] : [])]);
  if (looking.size === 0) return null;
  const acted = given.filter(e => e.kind === 'action' && e.itemType).map(e => e.itemType!);
  if (acted.length === 0 || acted.some(t => looking.has(t))) return null;
  const others = [...new Set(acted)].sort();
  const shown = [...looking].sort();
  const lead = here.lists.length
    ? `${current.title} lists ${kindList(here.lists, true)}`
    : `${current.title} has ${anItem(here.opens!)} open`;
  return (
    `${lead}. None of these results acts on ${shown.length > 1 ? 'any of those' : anItem(shown[0])}: ` +
    `those that act on items act on ${others.length > 1 ? 'other kinds' : 'another kind'} (${kindList(others)}), ` +
    'which are not what the person is looking at, whatever their words. If the person means the items on their page, ' +
    'tell them plainly that nothing found does it for those, and ask before changing anything else.'
  );
}

/** The control beside an action, in the same dialog or on the same page, that takes a file the person attached. */
function fileSlotBeside(action: ManifestAction, surface: ManifestSurface): ManifestAction | null {
  const dialog = action.reach.find(s => s.kind === 'dialog');
  const sameDialog = (other: ManifestAction) => {
    const d = other.reach.find(s => s.kind === 'dialog');
    return dialog ? !!d && d.title === dialog.title : !d;
  };
  return surface.actions.find(other => other !== action && sameDialog(other) && takesAttachment(other.input)) ?? null;
}

/** Text within `max` characters, cut at a word with "…". */
function clip(text: string, max = 240): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** The page of several nearest the person: the page they are on, then the shortest way; and the way there. */
function nearest(
  on: readonly AppPage[],
  current: AppPage | null,
  pages: readonly AppPage[],
  links: PageLinks,
): { page: AppPage; way: ReturnType<typeof wayTo> } | null {
  const candidates = on.map(page => ({ page, way: wayTo(current, page, pages, links) }));
  candidates.sort(
    (a, b) =>
      (a.way === null ? 1 : 0) - (b.way === null ? 1 : 0) ||
      (a.way?.length ?? 0) - (b.way?.length ?? 0) ||
      a.page.title.localeCompare(b.page.title),
  );
  return candidates[0] ?? null;
}

/** The way to a page in words: the steps, or that it opens only by its address. */
function wayText(chosen: { page: AppPage; way: ReturnType<typeof wayTo> }): string[] {
  return chosen.way
    ? wayWords(chosen.way)
    : [`Nothing in the app leads to ${chosen.page.title}: it opens by its address (${chosen.page.routes[0]}) with an id.`];
}

/** One result as the assistant reads it: what it is, where, the way there, and what it needs first. */
function resultOf(entry: Entry, current: AppPage | null, pages: readonly AppPage[], links: PageLinks): Record<string, unknown> {
  if (entry.kind === 'engine') return engineResult(entry, entry.engine!, current, pages, links);
  if (entry.kind === 'page') {
    const page = entry.pages[0];
    const chosen = nearest([page], current, pages, links)!;
    const here = current?.surface === page.surface;
    const way = here ? [] : wayText(chosen);
    return {
      kind: 'page',
      capability: entry.title,
      what: clip(entry.what),
      page: page.title,
      route: page.routes[0],
      ...(page.routes.some(routeTakesId) ? { opensAnItem: true } : {}),
      ...(here ? { onThisPage: true } : {}),
      ...(way.length ? { way } : {}),
      guide: { page: `${page.title} ${page.routes[0]}` },
    };
  }
  const action = entry.action!;
  const surface = entry.surface!;
  const chosen = nearest(entry.pages, current, pages, links);
  const everywhere = entry.pages.length === 0;
  const page = chosen?.page ?? null;
  const where = [
    everywhere ? 'Every page (the app’s frame)' : page ? `${page.title} (${page.routes[0]})` : surface.title,
    surface.kind === 'room' ? surface.title : '',
    entry.where,
  ]
    .filter(Boolean)
    .join(' › ');
  const way = everywhere ? [] : chosen ? (chosen.way ? wayWords(chosen.way) : wayText(chosen)) : [];
  const needs = actionNeeds(action, page, surface.kind === 'room' ? surface : undefined).filter(
    // An open item the way already opens is not something more to do.
    n => !(chosen?.way?.length && n.startsWith('an open item')),
  );
  // A file the person attached reaches a picture input through the file slot beside it, when it does not take one itself.
  const slot = takesPicture(action) && !takesAttachment(action.input) ? fileSlotBeside(action, surface) : null;
  return {
    capability: entry.title,
    tool: entry.tool,
    ...(entry.call ? { call: `${entry.tool} with ${entry.call}` } : {}),
    what: clip(entry.what),
    ...(entry.itemType ? { actsOn: anItem(entry.itemType) } : {}),
    where,
    ...(page ? { page: page.title, route: page.routes[0], ...(page.routes.some(routeTakesId) ? { opensAnItem: true } : {}) } : {}),
    ...(current && page && current.surface === page.surface ? { onThisPage: true } : {}),
    ...(way.length ? { way } : {}),
    ...(needs.length ? { needs } : {}),
    ...(entry.runsOn.length ? { runsOn: entry.runsOn } : {}),
    ...(entry.takes.length ? { takes: entry.takes } : {}),
    ...(takesPicture(action)
      ? {
          takesPicture: [
            'any picture you can reach',
            ...pictureSources(action),
            ...(takesAttachment(action.input) ? ['a file the person attached to the conversation, by its id'] : []),
            ...(slot ? [`a file the person attached to the conversation, through ${slot.title} [${slot.name}]`] : []),
          ].join('; '),
        }
      : {}),
  };
}

/** The most uses of a feature one result names: the rest are in its guide. */
const ENGINE_RESULT_USES = 4;

/**
 * A feature's engines as a result: what it does, its tasks, what it takes (how many), the controls that use it
 * nearest the person first with the way to the nearest, and how to read it whole.
 */
function engineResult(entry: Entry, engine: EngineKnowledge, current: AppPage | null, pages: readonly AppPage[], links: PageLinks): Record<string, unknown> {
  const byPage = new Map(pages.map(p => [p.surface, p]));
  // Nearest first: on every page (the frame) or the page the person is on, then the shortest way.
  const uses = engine.usedBy
    .map(use => ({ use, page: byPage.get(use.surface) ?? null }))
    .map(u => ({ ...u, here: u.use.route === '*' || (!!u.page && u.page.surface === current?.surface), way: u.page ? wayTo(current, u.page, pages, links) : null }))
    .sort(
      (a, b) =>
        (a.here ? 0 : 1) - (b.here ? 0 : 1) ||
        (a.way === null ? 1 : 0) - (b.way === null ? 1 : 0) ||
        (a.way?.length ?? 0) - (b.way?.length ?? 0),
    );
  const seen = new Set<string>();
  const usedBy: string[] = [];
  for (const { use } of uses) {
    if (seen.has(use.tool) || usedBy.length >= ENGINE_RESULT_USES) continue;
    seen.add(use.tool);
    usedBy.push(`${use.title} [${use.tool}]${use.task ? ` (${use.task})` : ''}: ${use.route === '*' ? 'every page' : `${use.page} (${use.route})`}${use.where ? `, ${use.where}` : ''}`);
  }
  const first = uses[0];
  const way = first && !first.here && first.page ? wayText({ page: first.page, way: first.way }) : [];
  return {
    kind: 'engine',
    capability: entry.title,
    what: clip(entry.what, 400),
    ...(engine.variants ? { variants: engine.variants } : {}),
    ...(engine.tasks.length ? { does: [...new Set(engine.tasks.map(t => t.label))] } : {}),
    ...(engine.inputs.length
      ? { takes: engine.inputs.map(i => `${i.label} (${i.kind}${i.maxCount && i.maxCount > 1 ? `, up to ${i.maxCount}` : ''})`) }
      : {}),
    ...(usedBy.length ? { usedBy } : { usedBy: ['nothing in the app runs on it yet'] }),
    ...(engine.usedBy.length > usedBy.length ? { moreUses: new Set(engine.usedBy.map(u => u.tool)).size - usedBy.length } : {}),
    ...(way.length ? { way } : {}),
    guide: { page: engine.title },
  };
}
