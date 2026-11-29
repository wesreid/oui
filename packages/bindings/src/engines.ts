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

export type {
  Engine,
  EngineCatalog,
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
