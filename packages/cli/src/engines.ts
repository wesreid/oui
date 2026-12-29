/**
 * The engines an app's features run on: the app's engine catalog (`models`
 * in `oui.config.json`, `engine-catalog.json`) as knowledge.
 *
 * Each feature (an engine's `feature`, its variants together) becomes one
 * entry of the knowledge's `engines`: a summary any page that uses it carries,
 * its detail (every task, input, setting, limit and prompting rule), and where
 * in the app it is used, joined by the `capability` and `task` its controls
 * and room actions declare. Every word comes from the catalog or the
 * declarations; the templates below name no feature, and an engine's `id`, a
 * key the app may keep from people, is never written.
 */

import type {
  Engine,
  EngineCatalog,
  EngineDirecting,
  EngineInput,
  EngineKnowledge,
  EngineLimit,
  EngineParameter,
  EngineTask,
  EngineUse,
  JsonSchema,
  ManifestAction,
  ManifestSurface,
} from '@ouispec/bindings';

/** A control's or room action's declaration, as the join reads it. */
type Declared = Pick<ManifestAction, 'capability' | 'task'>;

/** What a declaration runs on: a feature, the label of the task it does there, and the variants that can run it when not all can. */
export interface EngineRun {
  feature: string;
  task?: string;
  variants?: string[];
}

/** The catalog as the generator joins it: every engine by capability, and the features people can use. */
export interface EngineIndex {
  /** Every engine of a capability, available or not: what declarations are checked against. */
  byCapability: ReadonlyMap<string, readonly Engine[]>;
  /** The features people can use, in the catalog's order, each with its available engines. */
  features: ReadonlyMap<string, readonly Engine[]>;
}

const available = (e: Engine) => e.availability !== 'unavailable';

export function engineIndex(catalog: EngineCatalog): EngineIndex {
  const byCapability = new Map<string, Engine[]>();
  const features = new Map<string, Engine[]>();
  for (const engine of catalog.engines) {
    byCapability.set(engine.capability, [...(byCapability.get(engine.capability) ?? []), engine]);
    if (available(engine)) features.set(engine.feature, [...(features.get(engine.feature) ?? []), engine]);
  }
  return { byCapability, features };
}

/**
 * What the contract's schema cannot say is wrong with a catalog: an id, a
 * task, an input or a setting named twice; a task naming an input or setting
 * its engine does not have; a limit with neither end; a range backwards; and
 * a feature whose variants cannot be told apart.
 */
export function engineCatalogProblems(catalog: EngineCatalog): string[] {
  const out: string[] = [];
  const twice = (what: string, ids: readonly string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) out.push(`${what} ${id} is named twice`);
      seen.add(id);
    }
  };
  twice('engine', catalog.engines.map(e => e.id));
  const limitProblems = (where: string, limits: readonly EngineLimit[] | undefined) => {
    for (const l of limits ?? []) {
      if (l.min === undefined && l.max === undefined) out.push(`${where}: its limit "${l.label}" has neither a min nor a max`);
      if (l.min !== undefined && l.max !== undefined && l.min > l.max) out.push(`${where}: its limit "${l.label}" has a min above its max`);
    }
  };
  for (const e of catalog.engines) {
    const at = `engine ${e.id}`;
    twice(`${at}'s task`, e.tasks.map(t => t.id));
    twice(`${at}'s input`, e.inputs.map(i => i.id));
    twice(`${at}'s setting`, e.parameters.map(p => p.id));
    const inputs = new Set(e.inputs.map(i => i.id));
    const settings = new Set(e.parameters.map(p => p.id));
    for (const t of e.tasks) {
      for (const id of Object.keys(t.inputs ?? {}))
        if (!inputs.has(id)) out.push(`${at}'s task ${t.id} names the input ${id}, which the engine does not take`);
      for (const id of t.parameters ?? [])
        if (!settings.has(id)) out.push(`${at}'s task ${t.id} names the setting ${id}, which the engine does not have`);
      limitProblems(`${at}'s task ${t.id}`, t.limits);
    }
    for (const p of e.parameters) {
      if (p.range?.min !== undefined && p.range.max !== undefined && p.range.min > p.range.max)
        out.push(`${at}'s setting ${p.id} has a range whose min is above its max`);
    }
    limitProblems(at, e.limits);
    if (e.availability === 'limited' && !e.availabilityNote) out.push(`${at} is limited: say who can use it, or when, in availabilityNote`);
  }
  // A feature's variants are told apart by their names: each needs one, and no two alike.
  const byFeature = new Map<string, Engine[]>();
  for (const e of catalog.engines.filter(available)) byFeature.set(e.feature, [...(byFeature.get(e.feature) ?? []), e]);
  for (const [feature, engines] of byFeature) {
    if (engines.length < 2) continue;
    const unnamed = engines.filter(e => !e.variant).map(e => e.id);
    if (unnamed.length) out.push(`${feature} has ${engines.length} engines, so each needs a variant: ${unnamed.join(', ')} has none`);
    twice(`${feature}'s variant`, engines.flatMap(e => (e.variant ? [e.variant] : [])));
  }
  return out;
}

/**
 * What is wrong with a declaration against the catalog: a capability no
 * engine runs, or a task none of its engines does. Null when it is right, or
 * declares neither.
 */
export function declarationProblem(index: EngineIndex, declared: Declared): string | null {
  if (!declared.capability) return null;
  const engines = index.byCapability.get(declared.capability);
  if (!engines) {
    return `runs on the capability "${declared.capability}", which the engine catalog does not name: it names ${[...index.byCapability.keys()].sort().map(c => `"${c}"`).join(', ')}`;
  }
  if (declared.task && !engines.some(e => e.tasks.some(t => t.id === declared.task))) {
    const tasks = [...new Set(engines.flatMap(e => e.tasks.map(t => t.id)))].sort();
    return `does the task "${declared.task}", which no engine of "${declared.capability}" does${tasks.length ? `: they do ${tasks.map(t => `"${t}"`).join(', ')}` : ''}`;
  }
  return null;
}

/** The features a declaration runs on, each with its task's label: none when it declares no capability or none of its engines is available. */
export function enginesOf(index: EngineIndex, declared: Declared): EngineRun[] {
  if (!declared.capability) return [];
  const out = new Map<string, { run: EngineRun; engines: Engine[] }>();
  for (const engine of (index.byCapability.get(declared.capability) ?? []).filter(available)) {
    const task = declared.task ? engine.tasks.find(t => t.id === declared.task) : undefined;
    // A task this variant does not do: another variant of the feature may.
    if (declared.task && !task) continue;
    const held = out.get(engine.feature) ?? { run: { feature: engine.feature, ...(task ? { task: task.label } : {}) }, engines: [] };
    held.engines.push(engine);
    out.set(engine.feature, held);
  }
  return [...out.values()].map(({ run, engines }) => {
    const all = index.features.get(run.feature) ?? [];
    return engines.length < all.length ? { ...run, variants: engines.map(e => e.variant!) } : run;
  });
}

// ─── Settings in action schemas ─────────────────────────────────────────────

/** The room action input property extension naming the engine setting it sets. */
export const ENGINE_PARAMETER_KEY = 'x-engine-parameter';

const sameKind = (setting: EngineParameter['type'], value: JsonSchema): boolean => {
  const type = Array.isArray(value.type) ? undefined : value.type;
  if (setting === 'integer' || setting === 'number') return type === 'integer' || type === 'number';
  return type === setting;
};

/**
 * A value's schema with an engine setting's facts where the schema leaves them
 * out: its range (narrowed to what the schema already allows, the widest of
 * the capability's engines when they differ), unit, options, default and
 * words. A setting whose type is not the value's is a problem, not a guess.
 */
function settingSchema(
  value: JsonSchema,
  found: readonly { engine: Engine; setting: EngineParameter }[],
  /** Whether the value's words are the generator's own (a control's, from its props), not written by the room. */
  derived: boolean,
): JsonSchema | string {
  const setting = found[0].setting;
  if (found.some(f => f.setting.type !== setting.type)) return `sets "${setting.id}", which its engines give different types`;
  if (!sameKind(setting.type, value)) return `sets "${setting.id}", ${setting.type === 'integer' ? 'an' : 'a'} ${setting.type}, but its value is ${value.type ?? 'untyped'}`;
  const out: JsonSchema = { ...value };
  const all = <T,>(pick: (p: EngineParameter) => T | undefined): T[] | null => {
    const values = found.map(f => pick(f.setting));
    return values.every(v => v !== undefined) ? (values as T[]) : null;
  };
  const mins = all(p => p.range?.min);
  const maxes = all(p => p.range?.max);
  if (mins) out.minimum = value.minimum !== undefined ? Math.max(value.minimum, Math.min(...mins)) : Math.min(...mins);
  if (maxes) out.maximum = value.maximum !== undefined ? Math.min(value.maximum, Math.max(...maxes)) : Math.max(...maxes);
  const units = all(p => p.unit);
  if (!value['x-unit'] && units && new Set(units).size === 1) out['x-unit'] = units[0];
  const options = all(p => p.options);
  if (!value.enum && options) out.enum = [...new Set(options.flat().map(o => o.value))];
  const defaults = all(p => p.default);
  if (value.default === undefined && defaults && new Set(defaults).size === 1) out.default = defaults[0];
  // A control's words are derived from its props, and say its old range: the setting's words, and the range now, say it.
  // A room's own words are kept, with the range it now has when that changed.
  const ranges = found.map(f => (f.setting.range ? `${f.engine.variant ?? f.engine.feature} ${number(f.setting.range.min ?? -Infinity)} to ${number(f.setting.range.max ?? Infinity)}` : ''));
  const differ = found.length > 1 && new Set(ranges).size > 1 && ranges.every(Boolean);
  const bounds =
    out.minimum !== undefined || out.maximum !== undefined
      ? ` From ${out.minimum !== undefined ? number(out.minimum) : 'any'} to ${out.maximum !== undefined ? number(out.maximum) : 'any'}${out['x-unit'] ? ` ${out['x-unit']}` : ''}.`
      : '';
  const variants = differ ? ` Its range depends on the variant: ${ranges.join('; ')}.` : '';
  if (derived || !value.description) out.description = `${setting.label}: ${sentence(setting.description)}${bounds}${variants}`;
  else if (out.minimum !== value.minimum || out.maximum !== value.maximum) out.description = `${sentence(value.description)}${bounds}${variants}`;
  return out;
}

/**
 * The surfaces with every engine setting a field or room action input sets
 * (a binding's `parameter`, a room property's `x-engine-parameter`) carried
 * into its input schema from the catalog, and what is wrong with each such
 * declaration: no capability, a setting none of its engines has, a type that
 * is not the value's.
 */
export function withEngineSettings(
  surfaces: readonly ManifestSurface[],
  index: EngineIndex,
): { surfaces: ManifestSurface[]; problems: { action: ManifestAction; message: string }[] } {
  const problems: { action: ManifestAction; message: string }[] = [];
  const enrich = (action: ManifestAction): ManifestAction => {
    const properties = action.input.properties ?? {};
    const targets: [string, string][] =
      action.source === 'room-action'
        ? Object.entries(properties).flatMap(([name, schema]) => {
            const id = (schema as Record<string, unknown>)[ENGINE_PARAMETER_KEY];
            return typeof id === 'string' ? [[name, id] as [string, string]] : [];
          })
        : action.parameter
          ? [['value', action.parameter]]
          : [];
    if (!targets.length) return action;
    if (!action.capability) {
      problems.push({ action, message: `sets the engine setting "${targets[0][1]}" but runs on no capability: declare its \`capability\`` });
      return action;
    }
    const engines = index.byCapability.get(action.capability);
    // A capability the catalog does not name is said once, by `declarationProblem`.
    if (!engines) return action;
    const usable = engines.filter(available).length ? engines.filter(available) : engines;
    const next: Record<string, JsonSchema> = { ...properties };
    for (const [name, id] of targets) {
      const value = properties[name];
      if (!value) {
        problems.push({ action, message: `sets the engine setting "${id}", but its input has no ${name} to carry it` });
        continue;
      }
      const found = usable.flatMap(engine => {
        const setting = engine.parameters.find(p => p.id === id);
        return setting ? [{ engine, setting }] : [];
      });
      if (!found.length) {
        const ids = [...new Set(engines.flatMap(e => e.parameters.map(p => p.id)))].sort();
        problems.push({ action, message: `sets the setting "${id}", which no engine of "${action.capability}" has${ids.length ? `: they have ${ids.map(i => `"${i}"`).join(', ')}` : ''}` });
        continue;
      }
      const schema = settingSchema(value, found, action.source === 'control');
      if (typeof schema === 'string') problems.push({ action, message: schema });
      else next[name] = schema;
    }
    return { ...action, input: { ...action.input, properties: next } };
  };
  return { surfaces: surfaces.map(s => ({ ...s, actions: s.actions.map(enrich) })), problems };
}

/** What a control or room action runs on, as its knowledge line ends: " Runs on Imaging (Remove)." */
export function engineNote(runs: readonly EngineRun[]): string {
  if (!runs.length) return '';
  return ` Runs on ${runs.map(r => `${r.feature}${r.task ? ` (${r.task})` : ''}`).join(' or ')}.`;
}

// ─── Words ───────────────────────────────────────────────────────────────────

const number = (n: number) => n.toLocaleString('en-US');

function limitText(l: EngineLimit): string {
  const bound =
    l.min !== undefined && l.max !== undefined
      ? `${number(l.min)} to ${number(l.max)}`
      : l.max !== undefined
        ? `at most ${number(l.max)}`
        : `at least ${number(l.min!)}`;
  return `${l.label}: ${bound}${l.unit ? ` ${l.unit}` : ''}${l.when ? `, ${l.when}` : ''}`;
}

function inputText(i: EngineInput): string {
  const how = [i.kind, i.maxCount && i.maxCount > 1 ? `up to ${number(i.maxCount)}` : ''].filter(Boolean).join(', ');
  return `- ${i.label} (${how}): ${i.description}`;
}

function settingValues(p: EngineParameter): string {
  const parts: string[] = [p.type];
  if (p.range && (p.range.min !== undefined || p.range.max !== undefined)) {
    parts.push(
      p.range.min !== undefined && p.range.max !== undefined
        ? `${number(p.range.min)} to ${number(p.range.max)}`
        : p.range.max !== undefined
          ? `at most ${number(p.range.max)}`
          : `at least ${number(p.range.min!)}`,
    );
  }
  if (p.range?.step !== undefined) parts.push(`in steps of ${number(p.range.step)}`);
  if (p.unit) parts.push(p.unit);
  if (p.options)
    parts.push(
      `one of ${p.options
        .map(o => {
          const value = JSON.stringify(o.value);
          const named = o.label && o.label !== String(o.value) ? `${value} (${o.label}${o.description ? `: ${o.description}` : ''})` : o.description ? `${value} (${o.description})` : value;
          return named;
        })
        .join(', ')}`,
    );
  if (p.default !== undefined) parts.push(`default ${JSON.stringify(p.default)}`);
  return parts.join(', ');
}

function settingText(p: EngineParameter): string {
  return `- ${p.label} (${settingValues(p)}): ${p.description}`;
}

/** What a task takes, when it says: each input it does not refuse, whether it must be given, and how many. */
function takenBy(t: EngineTask, engine: Engine): string[] | null {
  if (!t.inputs) return null;
  const named = new Map(Object.entries(t.inputs));
  return engine.inputs
    .filter(i => named.get(i.id) !== 'refused')
    .map(i => `${i.label}${named.get(i.id) === 'required' ? ' (required)' : ''}${i.maxCount && i.maxCount > 1 ? `, up to ${number(i.maxCount)}` : ''}`);
}

/** A task, with what it takes when it says so, the settings that apply and its own limits. */
function taskText(t: EngineTask, engine: Engine): string {
  const parts = [`- ${t.label}: ${sentence(t.description)}`];
  const taken = takenBy(t, engine);
  if (taken) {
    const refused = engine.inputs.filter(i => t.inputs![i.id] === 'refused').map(i => i.label);
    if (taken.length) parts.push(`Takes ${taken.join('; ')}.`);
    if (refused.length) parts.push(`Not ${refused.join(' or ')}.`);
  }
  if (t.parameters) {
    const labels = t.parameters.map(id => engine.parameters.find(p => p.id === id)?.label ?? id);
    parts.push(labels.length ? `Settings: ${labels.join(', ')}.` : 'No settings.');
  }
  if (t.limits?.length) parts.push(`${t.limits.map(limitText).join('; ')}.`);
  return parts.join(' ');
}

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/** One variant whole: what it does, each task, input and setting, its limits and its prompting rules. */
function variantText(engine: Engine, heading: boolean): string {
  const lines: string[] = [];
  if (heading) lines.push(`${engine.variant}:`);
  if (engine.availability === 'limited') lines.push(`Availability: ${engine.availabilityNote}`);
  lines.push(engine.description);
  if (engine.tasks.length) lines.push('Tasks:', ...engine.tasks.map(t => taskText(t, engine)));
  if (engine.inputs.length) lines.push('What it takes:', ...engine.inputs.map(inputText));
  if (engine.parameters.length) lines.push('Settings:', ...engine.parameters.map(settingText));
  if (engine.limits?.length) lines.push('Limits:', ...engine.limits.map(l => `- ${limitText(l)}`));
  if (engine.prompting?.length) lines.push('How to write its prompt:', ...engine.prompting.map(r => `- ${r}`));
  return lines.join('\n');
}

/** The first sentence of a text, or all of it. */
function firstSentence(text: string): string {
  const m = /^(.+?[.!?])(\s|$)/.exec(text.trim());
  return m ? m[1] : text.trim();
}

/** The task labels a feature's variants do, once each, in their order. */
function taskLabels(engines: readonly Engine[]): string[] {
  return [...new Set(engines.flatMap(e => e.tasks.map(t => t.label)))];
}

/** The words the summary closes with: how the rest is read. Its directing rules come with the page that uses it. */
const READ_WHOLE = (feature: string) =>
  `Its inputs, settings and limits: read "${feature}" whole by its name, as a page is read.`;

/**
 * A feature's prompting rules, each said once under the variants it holds
 * for: variants that share a rule word for word are named together. In the
 * catalog's order.
 */
export function directingOf(engines: readonly Engine[]): EngineDirecting[] {
  const named = engines.length > 1;
  const holds = new Map<string, Engine[]>();
  for (const e of engines) for (const rule of new Set(e.prompting ?? [])) holds.set(rule, [...(holds.get(rule) ?? []), e]);
  const groups = new Map<string, { by: Engine[]; rules: string[] }>();
  for (const [rule, by] of holds) {
    const key = by.map(e => e.id).join('\u0000');
    const group = groups.get(key) ?? { by, rules: [] };
    group.rules.push(rule);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ by, rules }) => ({ ...(named ? { variants: by.map(e => e.variant!) } : {}), rules }));
}

/**
 * The knowledge's `engines`: a feature each, in the catalog's order, with
 * its uses (`usedBy`) in the order the pages are.
 */
export function engineKnowledge(index: EngineIndex, uses: ReadonlyMap<string, readonly EngineUse[]>): EngineKnowledge[] {
  return [...index.features].map(([feature, engines]) => {
    const named = engines.length > 1;
    const tasks = taskLabels(engines);
    const what = named
      ? engines.map(e => `${e.variant}: ${firstSentence(e.description)}`).join(' ')
      : firstSentence(engines[0].description);
    const limited = engines.filter(e => e.availability === 'limited');
    const summary = [
      `${feature}, an engine the app's features run on: ${what}`,
      tasks.length ? `It does: ${tasks.join(', ')}.` : '',
      limited.length ? limited.map(e => `${named ? `${e.variant}: ` : ''}${sentence(e.availabilityNote!)}`).join(' ') : '',
      READ_WHOLE(feature),
    ]
      .filter(Boolean)
      .join(' ');
    const directing = directingOf(engines);
    return {
      title: feature,
      capabilities: [...new Set(engines.map(e => e.capability))],
      ...(named ? { variants: engines.map(e => e.variant!) } : {}),
      summary: { title: `${feature}: what it can do`, content: summary },
      detail: { title: `${feature}: everything it can do`, content: engines.map(e => variantText(e, named)).join('\n\n') },
      ...(directing.length ? { directing } : {}),
      tasks: uniqueBy(
        engines.flatMap(e =>
          e.tasks.map(t => {
            const takes = takenBy(t, e);
            return { capability: e.capability, id: t.id, label: t.label, description: t.description, ...(takes ? { takes } : {}) };
          }),
        ),
        t => `${t.capability}\u0000${t.id}`,
      ),
      inputs: uniqueBy(
        engines.flatMap(e =>
          e.inputs.map(i => ({ label: i.label, kind: i.kind, ...(i.maxCount !== undefined ? { maxCount: i.maxCount } : {}), description: i.description })),
        ),
        i => i.label,
      ),
      usedBy: [...(uses.get(feature) ?? [])],
    };
  });
}

/** The first of each by `key`, in order. */
function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The map's line for the features: every one by name, and how one is read. */
export function enginesMapLine(engines: readonly EngineKnowledge[]): string | null {
  if (!engines.length) return null;
  return `What the app's features run on, each read whole by its name as a page is (what it does, what it takes, its settings and limits): ${engines.map(e => e.title).join(', ')}.`;
}
