/**
 * The generator: reads the app, emits each build's manifest
 * and knowledge, and validates both. Deterministic: no LLM, no network, no
 * clock; the same source always gives the same bytes.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

import {
  directingBudgetProblems,
  MANIFEST_VERSION,
  stableStringify,
  type GeneratedKnowledge,
  type OuiManifest,
} from '@ouispec/bindings';

import { PageAnalyzer, type Finding, type PageAnalysis, type Tier2Found } from './analyze.js';
import { assemble, type PageInput } from './assemble.js';
import { CONFIG_FILE, type GeneratorConfig } from './config.js';
import { contractFindings } from './contract.js';
import {
  loadApiOperations,
  loadAppCatalogs,
  loadCatalogs,
  loadControls,
  loadModels,
  loadNav,
  loadRoutes,
  frameConflict,
  layoutOrigin,
  loadShell,
  personOnlyLookup,
} from './inputs.js';
import { declarationProblem, engineIndex, withEngineSettings } from './engines.js';
import { generateKnowledge } from './knowledge.js';
import { allowListContent, allowListPath, knownNames, nonAgentFindings, nonAgentOnlyEntries, readAllowList, type NonAgentOnly } from './non-agent.js';
import { foldedNameCollisions } from './index-names.js';
import { holdsAnything, resolveOutside } from './outside.js';
import { loadSource } from './program.js';
import { BOUND_DIR, boundModuleSource, boundTableSource, checkMappingTypes, loadMappings } from './tier2.js';

export const MANIFEST_FILE = 'oui-manifest.json';
export const KNOWLEDGE_FILE = 'oui-knowledge.json';

/** One use of a mapped control, as the conformance kit's `checkTier2` takes it (`Tier2Use`). */
export interface Tier2Use {
  /** The mapped control's name in its mapping. */
  component: string;
  /** The file, relative to the app root. */
  file: string;
  line: number;
  /** The props the use passes. */
  props: string[];
}

export interface GenerateResult {
  manifest: OuiManifest;
  knowledge: GeneratedKnowledge;
  errors: Finding[];
  /** What the build reports without failing: each uncontrolled use of a mapped control. */
  warnings: Finding[];
  /** Tier 2: every use of a mapped control's root, and those that do not pass the prop that shows its value. */
  tier2: { uses: Tier2Use[]; uncontrolled: Tier2Use[] };
  files: { path: string; content: string }[];
  /** Files in `<out>/bound/` no mapping emits any more: stale, and deleted on write. */
  obsolete: string[];
  /** The `nonAgent` controls that are the only way into what they do (`non-agent.ts`). */
  nonAgentOnly: NonAgentOnly[];
  stats: {
    pages: number;
    actions: number;
    rooms: number;
    unboundPages: number;
    boundModules: number;
    /** Pages the assistant is never on (`outside`). */
    outsidePages: number;
  };
}

export interface GenerateOptions {
  /**
   * Write `oui-non-agent.allow.json` from what this build finds: every
   * `nonAgent` control that is the only way into what it does is listed on
   * purpose (`oui generate --allow-non-agent`). Otherwise the committed list is
   * read, and a control it does not list, or a listing nothing matches, fails.
   */
  allowNonAgent?: boolean;
}

export async function generate(config: GeneratorConfig, options: GenerateOptions = {}): Promise<GenerateResult> {
  // The design systems' tables first: a mapping may use a kind one of them registers.
  const controls = loadControls(config);
  const mappings = loadMappings(config);
  // Each bound module as this run emits it, read by the program in place of what is on disk.
  const bound = mappings.mappings.flatMap(m => [
    { path: m.module, content: boundModuleSource(m) },
    { path: m.table, content: boundTableSource(m) },
  ]);
  // Only what the routes, navigation and frame reach: every page is imported from the routes file.
  const source = loadSource(
    config.root,
    config.tsconfig,
    [config.routes, ...config.nav, ...config.shell.map(s => s.module)],
    new Map(bound.map(f => [f.path, f.content])),
  );
  const packageCatalogs = loadCatalogs(config);
  const catalogs = [...packageCatalogs.catalogs, ...(await loadAppCatalogs(config))];
  const api = loadApiOperations(config);
  const models = loadModels(config);
  const engines = models.catalog ? engineIndex(models.catalog) : null;
  const nav = loadNav(source, config.nav);
  const routes = loadRoutes(source, config);
  if (routes.pages.length === 0) throw new Error(`No routes found in ${source.rel(config.routes)}`);

  const analyzer = new PageAnalyzer(
    source,
    controls.controls,
    catalogs,
    config.designSystem,
    controls.loaded,
    personOnlyLookup(config),
    mappings.mappings,
  );
  const analyses = new Map<ts.Node, PageAnalysis>();
  const analyze = (decl: ts.Node) => {
    const analysis = analyses.get(decl) ?? analyzer.analyze(decl);
    analyses.set(decl, analysis);
    return analysis;
  };
  const pages = new Map<string, PageInput>();
  for (const route of routes.pages) {
    let page = pages.get(route.component);
    if (!page) {
      page = { component: route.component, routes: [], analysis: route.declaration ? analyze(route.declaration) : null };
      pages.set(route.component, page);
    }
    page.routes.push(route);
  }

  // The frame around the pages: analysed as a page is, offered wherever it frames. A component is a
  // page or a frame, never both, and one frame of a name: its surface is named after it.
  const frameOrigins = new Map<string, string>();
  const frame = (component: string, paths: readonly string[], declaration: ts.Node | null, origin: string) => {
    const before = pages.get(component);
    if (before) throw new Error(frameConflict(component, origin, before, frameOrigins.get(component)));
    frameOrigins.set(component, origin);
    pages.set(component, {
      component,
      routes: paths.map(path => ({ path, component, declaration })),
      analysis: declaration ? analyze(declaration) : null,
      frame: true,
    });
  };
  const shell = loadShell(source, config, routes.layouts);
  for (const s of shell) frame(s.component, s.routes, s.declaration, s.origin);
  // A layout route's element frames the pages under it, when it has anything of its own; one the
  // `shell` names is that frame already.
  const named = new Set(shell.flatMap(s => (s.layout ? [s.layout] : [])));
  for (const layout of routes.layouts) {
    if (named.has(layout) || !source.isAppFile(layout.declaration.getSourceFile())) continue;
    if (holdsAnything(analyze(layout.declaration)))
      frame(layout.component, layout.routes, layout.declaration, layoutOrigin(layout, source));
  }

  // Pages the assistant is never on: no surface, nothing enforced, and only where nothing of the assistant's is.
  const outside = resolveOutside(config.outside, pages, shell, analyze, source, new Set(config.unbound));
  const outsideNames = new Set(outside.outside.map(o => o.component));
  const outsideAnalyses = new Set([...pages.values()].filter(p => outsideNames.has(p.component)).map(p => p.analysis));

  // Every catalog must be what the contract says a room catalog is (`room-catalog-data.json`).
  const catalogFindings = catalogs.flatMap(c =>
    contractFindings('room-catalog-data.json', c.catalog, CONFIG_FILE, `the room catalog of "${c.package}"`),
  );
  const unknownUnbound = config.unbound.filter(name => !pages.has(name));
  const assembled = assemble(
    [...pages.values()].filter(p => !outsideNames.has(p.component)),
    nav,
    api,
    routes.pages,
    new Set(config.unbound),
  );
  const errors = [
    ...controls.errors,
    ...mappings.errors,
    ...checkMappingTypes(source, mappings.mappings),
    ...packageCatalogs.errors,
    ...catalogFindings,
    ...api.errors,
    ...models.errors,
    ...routes.errors,
    ...assembled.errors,
    ...outside.errors,
    // What is wrong wherever it is written is wrong on an outside page too.
    ...[...outsideAnalyses].flatMap(a => a?.errors ?? []),
    ...unknownUnbound.map(name => ({
      file: 'oui.config.json',
      line: 0,
      message: `"unbound" lists ${name}, which no route renders`,
    })),
  ];

  // Every engine setting a field or room input sets carries the catalog's range, unit, options and default.
  if (engines) {
    const settled = withEngineSettings(assembled.surfaces, engines);
    assembled.surfaces = settled.surfaces;
    for (const { action, message } of settled.problems) {
      const room = action.source === 'room-action' ? catalogs.find(c => action.id.startsWith(`${c.catalog.room}/action/`)) : undefined;
      errors.push({ file: action.declaredIn ?? room?.package ?? CONFIG_FILE, line: 0, message: `"${action.id}" ${message}` });
    }
  }
  // Every capability and task a control or room action declares is one the catalog has.
  if (engines) {
    const seen = new Set<string>();
    for (const action of assembled.surfaces.flatMap(s => s.actions)) {
      const problem = action.source === 'room-action' ? null : declarationProblem(engines, action);
      if (!problem || seen.has(action.id)) continue;
      seen.add(action.id);
      errors.push({ file: action.declaredIn ?? CONFIG_FILE, line: 0, message: `"${action.id}" ${problem}` });
    }
    for (const { package: pkg, catalog } of catalogs) {
      for (const action of catalog.actions) {
        const problem = declarationProblem(engines, action);
        if (problem) errors.push({ file: pkg, line: 0, message: `${catalog.room} action ${action.id} ${problem}` });
      }
    }
  }

  const knowledgeBody = generateKnowledge(
    assembled.surfaces,
    assembled.pages,
    assembled.frames,
    catalogs.map(c => c.catalog),
    nav,
    api.operations,
    outside.outside,
    config.mapChars,
    engines,
  );
  const buildId = createHash('sha256')
    .update(stableStringify({ surfaces: assembled.surfaces, knowledge: knowledgeBody }, 0))
    .digest('hex')
    .slice(0, 16);

  const manifest: OuiManifest = { version: MANIFEST_VERSION, buildId, surfaces: assembled.surfaces };
  const knowledge: GeneratedKnowledge = { version: MANIFEST_VERSION, buildId, ...knowledgeBody };

  // What the generator emits is held to the contract too: a manifest or knowledge
  // the schemas refuse is a defect here, never something to ship.
  errors.push(
    ...contractFindings('oui-manifest.json', manifest, MANIFEST_FILE, 'the generated manifest'),
    ...contractFindings('generated-knowledge.json', knowledge, KNOWLEDGE_FILE, 'the generated knowledge'),
  );

  // How to direct what a page runs on is shown whole on every turn from it: a page whose rules outgrow that fails here.
  for (const problem of directingBudgetProblems(knowledge)) errors.push({ file: config.models ?? CONFIG_FILE, line: 0, message: problem.message });

  // Every use of a mapped control, once each however many pages render it.
  const found = new Map<string, Tier2Found>();
  for (const analysis of analyses.values()) {
    if (outsideAnalyses.has(analysis)) continue;
    for (const use of analysis.tier2Uses) found.set(`${use.file}:${use.line}:${use.tag}`, use);
  }
  const uses = [...found.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  const asUse = (u: Tier2Found): Tier2Use => ({ component: u.component, file: u.file, line: u.line, props: u.props });
  const uncontrolled = uses.filter(u => u.uncontrolled);
  const warnings: Finding[] = uncontrolled.map(u => ({
    file: u.file,
    line: u.line,
    message:
      `<${u.tag}> does not pass ${u.controlled}, the prop that shows its value: the assistant can set it, ` +
      `but the control will not show what it set. Pass ${u.controlled}, kept in state.` +
      (u.spread ? ' (A spread may carry it, but the build cannot see what a spread holds: write it out.)' : ''),
  }));
  // A surface an agent runtime cannot fold on a route, since a name it would give is another action's id there.
  warnings.push(...foldedNameCollisions(assembled.surfaces, MANIFEST_FILE));

  // A capability only a person can reach: listed on purpose, or a failure.
  const nonAgentOnly = nonAgentOnlyEntries(
    [...analyses.values()].filter(a => !outsideAnalyses.has(a)),
    knownNames(assembled.surfaces, catalogs.flatMap(c => c.catalog.commands.map(command => command.id))),
  );
  if (!options.allowNonAgent) {
    errors.push(...nonAgentFindings(nonAgentOnly, readAllowList(allowListPath(config.out)), config.root, config.out));
  }

  const files = [
    { path: join(config.out, MANIFEST_FILE), content: `${stableStringify(manifest)}\n` },
    { path: join(config.out, KNOWLEDGE_FILE), content: `${stableStringify(knowledge)}\n` },
    ...bound,
    ...(options.allowNonAgent ? [{ path: allowListPath(config.out), content: allowListContent(nonAgentOnly) }] : []),
  ];
  // A bound module whose mapping is gone is stale: listed, and removed on write.
  const boundDir = join(config.out, BOUND_DIR);
  const emitted = new Set(files.map(f => f.path));
  const obsolete = existsSync(boundDir)
    ? readdirSync(boundDir)
        .map(f => join(boundDir, f))
        .filter(f => !emitted.has(f))
        .sort()
    : [];

  return {
    manifest,
    knowledge,
    // Once each: a component on an outside page and on another reports what is wrong in it once.
    errors: [...new Map(errors.map(e => [`${e.file}:${e.line}:${e.message}`, e])).values()].sort(
      (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.message.localeCompare(b.message),
    ),
    warnings,
    tier2: { uses: uses.map(asUse), uncontrolled: uncontrolled.map(asUse) },
    files,
    obsolete,
    nonAgentOnly,
    stats: {
      pages: assembled.pages.length,
      actions: assembled.surfaces.reduce((n, s) => n + s.actions.length, 0),
      rooms: assembled.surfaces.filter(s => s.kind === 'room').length,
      unboundPages: config.unbound.length,
      boundModules: mappings.mappings.length,
      outsidePages: outside.outside.length,
    },
  };
}

/** Write the files, or (with `check`) list those whose committed content differs. */
export function writeOrCheck(result: GenerateResult, config: GeneratorConfig, check: boolean): string[] {
  const stale: string[] = [];
  for (const file of result.files) {
    const current = existsSync(file.path) ? readFileSync(file.path, 'utf8') : null;
    if (current === file.content) continue;
    if (check) {
      stale.push(relative(config.root, file.path));
    } else {
      mkdirSync(join(file.path, '..'), { recursive: true });
      writeFileSync(file.path, file.content);
    }
  }
  for (const path of result.obsolete) {
    if (check) stale.push(`${relative(config.root, path)} (no mapping emits it)`);
    else rmSync(path);
  }
  return stale;
}
