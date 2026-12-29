/**
 * The engines an app's features run on, as the knowledge carries them
 * (`GeneratedKnowledge.engines`, generated from the app's engine catalog):
 * how a tab names one, reads one whole, and says where it is used.
 *
 * The generator writes each feature's summary and detail; where it is used is
 * kept as data (`usedBy`), so a tab that may not show a page (`allows`) leaves
 * that page's uses out, and says the rest here, in one way, for `oui.guide`
 * and `oui.find` alike. Nothing here names a feature.
 */
import type { EngineKnowledge, EngineUse, GeneratedKnowledge, PageKnowledge } from '@ouispec/contract';

import { routeMatcher, type ResolvedEntry } from './manifest.js';

export type {
  Engine,
  EngineCatalog,
  EngineDirecting,
  EngineInput,
  EngineKnowledge,
  EngineLimit,
  EngineOption,
  EngineParameter,
  EngineRange,
  EngineTask,
  EngineUse,
} from '@ouispec/contract';

/** A use's page, in words: its title and route, or the frame on every page. */
function usePage(use: EngineUse): string {
  return `${use.route === '*' ? `${use.page}, on every page` : `${use.page} (${use.route})`}${use.where ? `, ${use.where}` : ''}`;
}

/**
 * Where a feature is used, in words: a line per control or room action (its
 * title, tool and the task it does), with every page it is on, or that nothing
 * in the app runs on it.
 */
export function engineUsesText(engine: EngineKnowledge): string {
  if (!engine.usedBy.length) return 'Nothing in the app runs on it yet.';
  const lines = new Map<string, { head: string; pages: string[] }>();
  for (const use of engine.usedBy) {
    const key = `${use.tool}\u0000${use.task ?? ''}`;
    const line = lines.get(key) ?? { head: `- ${use.title} [${use.tool}]${use.task ? ` (${use.task})` : ''}`, pages: [] };
    const page = usePage(use);
    if (!line.pages.includes(page)) line.pages.push(page);
    lines.set(key, line);
  }
  return `Where it is used in the app:\n${[...lines.values()].map(l => `${l.head}: ${l.pages.join('; ')}`).join('\n')}`;
}

/** A feature whole, as `oui.guide` gives it: everything its variants do, then where it is used. */
export function engineGuideText(engine: EngineKnowledge): string {
  return `${engine.detail.title}\n${engine.detail.content}\n\n${engineUsesText(engine)}`;
}

/** The feature a name means: its title in any case, or the one title the name starts. */
export function namedEngine(engines: readonly EngineKnowledge[], name: string): EngineKnowledge | null {
  const lower = name.trim().toLowerCase();
  if (!lower) return null;
  const exact = engines.filter(e => e.title.toLowerCase() === lower);
  if (exact.length === 1) return exact[0];
  const starting = engines.filter(e => e.title.toLowerCase().startsWith(lower));
  return starting.length === 1 ? starting[0] : null;
}

/** The features a page's controls and rooms run on, as the knowledge holds them, in the page's order. */
export function pageEngines(knowledge: GeneratedKnowledge, page: Pick<PageKnowledge, 'engines'>): EngineKnowledge[] {
  const byTitle = new Map((knowledge.engines ?? []).map(e => [e.title, e]));
  return (page.engines ?? []).flatMap(title => {
    const engine = byTitle.get(title);
    return engine ? [engine] : [];
  });
}

/** The features with only the uses on pages the session may see (`open`, by surface). */
export function scopeEngines(engines: readonly EngineKnowledge[], open: ReadonlySet<string>): EngineKnowledge[] {
  return engines.map(e => ({ ...e, usedBy: e.usedBy.filter(u => open.has(u.surface)) }));
}

/**
 * The most characters the directing rules of one page (with the frame around
 * it) may take: an agent runtime shows them whole on every turn from that
 * page, so a build whose page outgrows them fails (`directingBudgetProblems`).
 */
export const PAGE_DIRECTING_CHARS = 24_000;

/**
 * How to direct a feature on a page, whole: each rule once, under the
 * variants it holds for, of the variants the page's own controls and rooms
 * run on (`surfaces`: the page and the frame around it). Null when it has no
 * rule for them.
 */
export function directingEntry(engine: EngineKnowledge, surfaces: ReadonlySet<string>): ResolvedEntry | null {
  const uses = engine.usedBy.filter(u => surfaces.has(u.surface));
  // A use that names no variants runs on every one of them.
  const used = uses.length > 0 && uses.every(u => u.variants) ? new Set(uses.flatMap(u => u.variants!)) : null;
  // Groups that differ only by a variant this page does not use are one here.
  const groups = new Map<string, string[]>();
  for (const { variants, rules } of engine.directing ?? []) {
    const held = variants?.filter(v => !used || used.has(v));
    if (held && !held.length) continue;
    const heading = held ? `${held.join(', ')}:` : '';
    groups.set(heading, [...(groups.get(heading) ?? []), ...rules]);
  }
  if (!groups.size) return null;
  const lines = [...groups].flatMap(([heading, rules]) => [...(heading ? [heading] : []), ...rules.map(rule => `- ${rule}`)]);
  return { kind: 'directing', title: `How to direct ${engine.title}`, content: lines.join('\n') };
}

/** A page whose directing rules take more than an agent runtime shows whole. */
export interface DirectingBudgetProblem {
  surface: string;
  chars: number;
  limit: number;
  message: string;
}

/** Every page whose directing rules, with those of the frames around it, are over `limit`, naming what each feature takes. */
export function directingBudgetProblems(
  knowledge: Pick<GeneratedKnowledge, 'pages' | 'frames' | 'engines'>,
  limit = PAGE_DIRECTING_CHARS,
): DirectingBudgetProblem[] {
  const byTitle = new Map((knowledge.engines ?? []).map(e => [e.title, e]));
  return knowledge.pages.flatMap(page => {
    const frames = (knowledge.frames ?? []).filter(f => f.routes.some(r => page.routes.some(at => routeMatcher(r).test(at))));
    const parts = [...frames, page];
    const surfaces = new Set(parts.map(p => p.surface));
    const entries = [...new Set(parts.flatMap(p => p.engines ?? []))].flatMap(title => {
      const engine = byTitle.get(title);
      const entry = engine && directingEntry(engine, surfaces);
      return entry ? [{ title, chars: entry.title.length + entry.content.length }] : [];
    });
    const chars = entries.reduce((n, e) => n + e.chars, 0);
    if (chars <= limit) return [];
    return [
      {
        surface: page.surface,
        chars,
        limit,
        message:
          `${page.surface}: how to direct what it runs on takes ${chars} characters, over ${limit} ` +
          `(${entries.map(e => `${e.title} ${e.chars}`).join(', ')}). Say each rule in fewer words in the engine catalog, and a rule several variants share in the same words.`,
      },
    ];
  });
}
