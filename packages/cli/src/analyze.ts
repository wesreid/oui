/**
 * What a page offers, read from its component tree.
 *
 * From the route's page component, through the app's own components, every
 * design-system control is recorded with its binding, the props its schema
 * comes from, and the containers a person goes through to reach it: the tab
 * that shows it, the dialog that holds it (and the controls that open that
 * dialog), the menu it is an entry of. Rooms are recorded where a page
 * registers one or renders one of its hosts.
 */

import { dirname, relative } from 'node:path';
import ts from 'typescript';

import {
  CALLBACK_PROP,
  effectKind,
  INTERACTIVE_HANDLERS,
  INTERACTIVE_TAGS,
  isAgentBinding,
  mappedOptions,
  type ActionEffect,
  type AgentBinding,
  type AnyControlKind,
  type ControlDescriptor,
  type ControlOption,
  type ReachStep,
  type SchemaPropSources,
  type SchemaProps,
} from '@ouispec/bindings';

import { componentDeclaration, type Controls, type LoadedCatalog } from './inputs.js';
import {
  evaluate,
  hasJsxAttribute,
  humanizeId,
  isComparison,
  jsxAttribute,
  jsxText,
  objectProperty,
  propertyName,
  resolveSymbol,
  UNKNOWN,
  unwrap,
  wholeLiterals,
  type JsxOpening,
  type Scope,
  type Source,
} from './program.js';
import { listedPackage } from './specifier.js';
import type { LoadedMapping, Tier2PartInfo } from './tier2.js';

/** A dialog on the page, whose openers are found once the whole page is read. */
export interface DialogStep {
  kind: 'dialog' | 'panel';
  binding?: string;
  title: string;
  openedBy: string[];
  /** Resolution inputs, dropped before output. */
  owner?: ts.Node;
  setters?: string[];
  site?: string;
}

export interface FoundControl {
  /** Where the binding is declared: file, position and slot or entry. */
  site: string;
  binding: AgentBinding;
  kind: AnyControlKind;
  title: string;
  itemized: boolean;
  /**
   * The kind of item it is on, as the app declares it: the type of the nearest
   * `AgentEntity` around it, or of the rows the nearest list it is rendered in
   * maps (`entityTypeName`). Absent when nothing declares one.
   */
  itemType?: string;
  schemaProps: SchemaProps;
  reach: (ReachStep | DialogStep)[];
  declaredIn: string;
  line: number;
  /** The component whose JSX declares it. */
  component: string;
  /**
   * The components that render it on this page, from the page's own component down to `component`:
   * what decides the surface of a control shared between pages (the outermost one shared as it is).
   */
  components: readonly string[];
  /** The navigate target its callback calls with a literal, when it declares no effect. */
  inferredNavigate?: string;
  /**
   * What the field itself tells the person, when it is known at build time:
   * its hint (under any control) and its placeholder (in a text field). The PA
   * reads what the person reads.
   */
  hint?: string;
  placeholder?: string;
  /** Resolution inputs for dialog openers: each callback where it is written, and the component it is in. */
  owner: ts.Node;
  callbacks: { expr: ts.Expression; owner: ts.Node }[];
}

/** A display that shows facts (a clip's parameters): not a control, reported in the page state. */
export interface FoundDisplay {
  site: string;
  binding: AgentBinding;
  title: string;
  /** Its facts' labels, when they are known at build time. */
  labels: string[];
  reach: (ReachStep | DialogStep)[];
  declaredIn: string;
  line: number;
}

export interface Finding {
  file: string;
  line: number;
  message: string;
}

/** One use of a mapped control's root, and whether it shows its value. */
export interface Tier2Found {
  /** The mapped control's name in its mapping (`Select`). */
  component: string;
  /** The tag as written (`Select`, `Select.Root`). */
  tag: string;
  file: string;
  line: number;
  /** The props the use passes, as written. */
  props: string[];
  /** The prop that shows its value, when its mapping names one. */
  controlled?: string;
  /** It does not pass `controlled`. */
  uncontrolled: boolean;
  /** It passes props through a spread, which the build cannot read. */
  spread: boolean;
}

/**
 * A query the page reads from its address: `readQuery(<declaration>, …)` in
 * the page, a component it renders or an app hook they call, with the
 * declaration (`defineQuery({ … })`) as the build reads it.
 */
export interface FoundQuery {
  /** The declaration's constant (`LANE_QUERY`), or `readQuery` for one written in the call. */
  name: string;
  /** Where the declaration is written. */
  file: string;
  line: number;
  /** Its value as the build reads it: a `PageQuery` when every value is a build-time constant. */
  declaration: unknown;
}

/** A doc-comment tag a page's component declares (`@agentDescription`, `@agentTitle`): its text, null when empty, and where it is written. */
export interface DeclaredTag {
  text: string | null;
  file: string;
  line: number;
}

export interface PageAnalysis {
  controls: FoundControl[];
  /** The queries the page reads from its address, each declaration once. */
  queries: FoundQuery[];
  rooms: Set<LoadedCatalog>;
  dialogs: DialogStep[];
  /** The page's own PageHeader: its title and every description it can show. */
  header: { title: string | null; subtitles: string[] };
  /**
   * The first paragraph of the doc comment on the page's component: what the
   * page is for, declared where it is implemented. The description of last
   * resort, for a page that has no subtitle and offers and shows nothing.
   */
  doc: string | null;
  /**
   * What the page is for, told to the assistant only: the `@agentDescription`
   * tag of its component's doc comment, with where it is written (`text` is
   * null when the tag says nothing). When it describes the page, it is the
   * page's description in place of its visible copy (its header's subtitle),
   * wherever the build describes the page: its surface, its knowledge and the
   * app's map. Null when the component declares none.
   */
  agentDescription: DeclaredTag | null;
  /**
   * What the page or frame is called, declared for the assistant: the
   * `@agentTitle` tag of its component's doc comment, with where it is written
   * (`text` is null when the tag says nothing). When it names the page, it is
   * the page's title in place of its menu label, its header's title or its
   * component's name, wherever the build names the page: its surface, its
   * knowledge, the app's map, its address and every reach step through it.
   * Null when the component declares none.
   */
  agentTitle: DeclaredTag | null;
  /** Displays of facts, each with its binding. */
  displays: FoundDisplay[];
  /** Interactive design-system controls with no binding. */
  unbound: Finding[];
  /** Declarations that are wrong wherever they are. */
  errors: Finding[];
  /** Every use of a mapped control's root. */
  tier2Uses: Tier2Found[];
  /**
   * The reasons controls give for not being the assistant's (`data-non-agent`,
   * `nonAgent`), each where it is written: a reason that names another action
   * is checked against the actions there are.
   */
  nonAgent: Finding[];
  /**
   * Each design-system control marked `nonAgent`, with the app functions its
   * handlers call: a capability it is the only way into is one no bound control
   * also calls (the generator's guard, `nonAgentOnlyEntries`).
   */
  nonAgentControls: { file: string; line: number; reason: string; callees: string[] }[];
  /** The app functions the bound controls' handlers call, each by where it is declared. */
  boundCallees: Set<string>;
  /** Where a person-only component (`oui.personOnly`) is rendered, each naming it: the person's own UI, such as the assistant's. */
  personOnly: Finding[];
  /** Every one of the app's components the page renders, itself included. */
  components: Set<ts.Node>;
  /**
   * Each `AgentEntity` type the page renders outside any list: the item the
   * whole page, or a part of it, stands for. One alone is the kind of item the
   * page's address opens (`ManifestSurface.itemType`).
   */
  pageEntities: Set<string>;
}

interface PropSource {
  expr: ts.Expression;
  owner: ts.Node;
  ctx: WalkContext;
}

interface WalkContext {
  reach: (ReachStep | DialogStep)[];
  itemized: boolean;
  /** The kind of item the element is on (`FoundControl.itemType`); null when nothing declares one. */
  entity: string | null;
  props: ReadonlyMap<string, PropSource>;
  depth: number;
  /** The element that rendered this component, in its parent. */
  element?: JsxOpening;
  /**
   * The elements that rendered it, from the page down: one component used
   * twice by the same parent is read once per use, as its props (a display's
   * id among them) can differ.
   */
  trail?: string;
  /** The components that rendered it, from the page's own component down to this one, by name. */
  components: readonly string[];
}

const ITERATORS = new Set(['map', 'flatMap']);

/** The packages whose `AgentEntity` declares what an element stands for. */
const AGENT_ENTITY_PACKAGES: ReadonlySet<string> = new Set(['@ouispec/agent-react']);

/** Names a type has that say nothing of what kind of item it is. */
const UNNAMED_TYPES: ReadonlySet<string> = new Set(['Object', 'Array', 'ReadonlyArray', 'Record', 'Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'NonNullable', 'Map', 'Set']);

/**
 * The kind of item a list's row is, by its type: a named interface, class or
 * alias that has an `id`, which is what makes a row an item of the app's own
 * rather than an option or a string, and that is not named as an option or a
 * choice. The same name through `| null`, and a union of one name, count;
 * anything else (an object written inline, a mapped or generic type, a union
 * of kinds) is no kind.
 */
export function entityTypeName(checker: ts.TypeChecker, type: ts.Type): string | null {
  const t = checker.getNonNullableType(type);
  if (t.isUnion()) {
    const names = new Set(t.types.map(member => entityTypeName(checker, member)));
    return names.size === 1 ? [...names][0] : null;
  }
  if (!(t.flags & ts.TypeFlags.Object) || !checker.getPropertyOfType(t, 'id')) return null;
  const alias = t.aliasSymbol && !t.aliasTypeArguments?.length ? t.aliasSymbol.name : undefined;
  const name = alias ?? t.getSymbol()?.name;
  if (!name || name.startsWith('__') || UNNAMED_TYPES.has(name) || !/^[A-Za-z_$][\w$]*$/.test(name)) return null;
  if (/(?:Option|Choice)s?$/.test(name)) return null;
  return name;
}

export class PageAnalyzer {
  /** Entry objects made once per row, by a `map` or `flatMap`. */
  private readonly rowEntries = new Set<ts.ObjectLiteralExpression>();
  /** Every control the pages can use: the design systems' and the bound modules'. */
  private readonly controls: Controls;
  /** The design systems, and each bound module under its key. */
  private readonly designSystem: readonly string[];
  /** Every package an import is read against: the design systems, the mapped packages and the room packages. */
  private readonly packages: readonly string[];
  /** The packages whose tables were read, and each bound module. */
  private readonly tablesRead: ReadonlySet<string>;
  /** Each bound module, by its file and by its key; each mapping, by the package it maps. */
  private readonly boundByModule: ReadonlyMap<string, LoadedMapping>;
  private readonly boundByKey: ReadonlyMap<string, LoadedMapping>;
  private readonly mappedByPackage: ReadonlyMap<string, LoadedMapping>;
  /** A bound control's descriptor → its mapping and part. */
  private readonly tier2Of = new Map<ControlDescriptor, { mapping: LoadedMapping; info: Tier2PartInfo; path: string }>();
  /** The files whose imports this page's analysis has checked. */
  private importsChecked = new Set<string>();

  constructor(
    private readonly source: Source,
    controls: Controls,
    private readonly catalogs: readonly LoadedCatalog[],
    designSystem: readonly string[],
    /** The design-system packages whose tables were read. */
    tablesRead: ReadonlySet<string> = new Set(designSystem),
    /** The person-only components (`oui.personOnly`) of the package an import names, by export name, with why. */
    private readonly personOnly: (specifier: string) => ReadonlyMap<string, string> = () => new Map(),
    /** The app's tier 2 mappings, each with its bound module. */
    mappings: readonly LoadedMapping[] = [],
  ) {
    const all = new Map(controls);
    for (const mapping of mappings) {
      for (const [path, descriptor] of mapping.descriptors) {
        all.set(`${mapping.key}#${path}`, descriptor);
        this.tier2Of.set(descriptor, { mapping, info: mapping.parts.get(path)!, path });
      }
    }
    this.controls = all;
    this.designSystem = [...designSystem, ...mappings.map(m => m.key)];
    this.packages = [
      ...new Set([...designSystem, ...mappings.map(m => m.package), ...catalogs.filter(c => !c.appModule).map(c => c.package)]),
    ];
    this.tablesRead = new Set([...tablesRead, ...mappings.map(m => m.key)]);
    this.boundByModule = new Map(mappings.map(m => [m.module, m]));
    this.boundByKey = new Map(mappings.map(m => [m.key, m]));
    this.mappedByPackage = new Map(mappings.map(m => [m.package, m]));
  }

  analyze(pageDecl: ts.Node): PageAnalysis {
    const result: PageAnalysis = {
      controls: [],
      queries: [],
      rooms: new Set(),
      dialogs: [],
      header: { title: null, subtitles: [] },
      doc: componentDoc(pageDecl),
      agentDescription: null,
      agentTitle: null,
      displays: [],
      unbound: [],
      errors: [],
      tier2Uses: [],
      nonAgent: [],
      nonAgentControls: [],
      boundCallees: new Set(),
      personOnly: [],
      components: new Set(),
      pageEntities: new Set(),
    };
    this.nonAgentReasons = result.nonAgent;
    this.importsChecked = new Set();
    const declared = (name: string): DeclaredTag | null => {
      const found = componentDocTag(pageDecl, name);
      if (!found) return null;
      const sf = found.tag.getSourceFile();
      return { text: found.text, file: this.source.rel(sf), line: sf.getLineAndCharacterOfPosition(found.tag.getStart()).line + 1 };
    };
    result.agentDescription = declared(AGENT_DESCRIPTION_TAG);
    result.agentTitle = declared(AGENT_TITLE_TAG);
    const seen = new Set<string>();
    this.walk(
      pageDecl,
      { reach: [], itemized: false, entity: null, props: new Map(), depth: 0, components: [this.componentName(pageDecl)] },
      result,
      seen,
      true,
    );
    this.resolveOpeners(result);
    this.checkApprovedOnce(result);
    return result;
  }

  // ─── Components ────────────────────────────────────────────────────────────

  private body(decl: ts.Node): ts.Node | null {
    if (ts.isFunctionDeclaration(decl) || ts.isFunctionExpression(decl) || ts.isArrowFunction(decl)) {
      return decl.body ?? null;
    }
    if (ts.isVariableDeclaration(decl) && decl.initializer) {
      const init = unwrap(decl.initializer);
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init.body;
      if (ts.isCallExpression(init)) {
        // forwardRef(...), memo(...), memo(forwardRef(...))
        for (const arg of init.arguments) {
          const inner = unwrap(arg);
          if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) return inner.body;
          if (ts.isCallExpression(inner)) {
            const f = inner.arguments
              .map(unwrap)
              .find(a => ts.isArrowFunction(a) || ts.isFunctionExpression(a));
            if (f && (ts.isArrowFunction(f) || ts.isFunctionExpression(f))) return f.body;
          }
        }
      }
    }
    return null;
  }

  private componentFunction(decl: ts.Node): ts.SignatureDeclaration | null {
    if (ts.isFunctionDeclaration(decl) || ts.isFunctionExpression(decl) || ts.isArrowFunction(decl))
      return decl;
    if (ts.isVariableDeclaration(decl) && decl.initializer) {
      const init = unwrap(decl.initializer);
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
      if (ts.isCallExpression(init)) {
        for (const arg of init.arguments) {
          const inner = unwrap(arg);
          if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) return inner;
        }
      }
    }
    return null;
  }

  private componentName(decl: ts.Node): string {
    if (
      (ts.isFunctionDeclaration(decl) || ts.isVariableDeclaration(decl)) &&
      decl.name &&
      ts.isIdentifier(decl.name)
    ) {
      return decl.name.text;
    }
    return '(anonymous)';
  }

  /** The props a component destructures: local name → prop name. */
  private destructuredProps(decl: ts.Node): Map<string, string> {
    return new Map([...this.propElements(decl)].map(([el, prop]) => [(el.name as ts.Identifier).text, prop]));
  }

  /**
   * Where a component destructures its props, each name with the prop it is:
   * in its parameter (`({ agent })`), or from it in its body
   * (`const { tableAgent } = props as TableProps`).
   */
  private propElements(decl: ts.Node): Map<ts.BindingElement, string> {
    const fn = this.componentFunction(decl);
    const out = new Map<ts.BindingElement, string>();
    const param = fn?.parameters[0];
    const take = (pattern: ts.ObjectBindingPattern) => {
      for (const el of pattern.elements) {
        if (ts.isIdentifier(el.name) && !el.dotDotDotToken) {
          out.set(el, el.propertyName ? el.propertyName.getText() : el.name.text);
        }
      }
    };
    if (param && ts.isObjectBindingPattern(param.name)) take(param.name);
    const body = this.body(decl);
    if (param && ts.isIdentifier(param.name) && body) {
      const props = param.name.text;
      // Anywhere in its body (a branch for one layout's props), but not in a function of its own.
      const visit = (n: ts.Node) => {
        if (ts.isVariableDeclaration(n) && ts.isObjectBindingPattern(n.name) && n.initializer) {
          const init = unwrap(n.initializer);
          if (ts.isIdentifier(init) && init.text === props) take(n.name);
        }
        if (!ts.isFunctionLike(n)) ts.forEachChild(n, visit);
      };
      ts.forEachChild(body, visit);
    }
    return out;
  }

  private walk(decl: ts.Node, ctx: WalkContext, out: PageAnalysis, seen: Set<string>, isPage: boolean): void {
    const body = this.body(decl);
    if (!body) return;
    const sf = decl.getSourceFile();
    if (!this.source.isAppFile(sf)) return;
    out.components.add(decl);
    const key = `${sf.fileName}:${decl.pos}:${ctx.trail ?? ''}:${ctx.reach.map(r => JSON.stringify({ ...r, owner: undefined, setters: undefined })).join('>')}:${ctx.itemized}:${ctx.entity ?? ''}`;
    if (seen.has(key) || ctx.depth > 40) return;
    seen.add(key);

    const component = this.componentName(decl);
    const tabs = this.boundTabs(body);
    this.checkMappedImports(sf, out);

    // Rooms this component registers, itself or through the app's own hooks.
    this.findRegistrations(body, out, new Set());
    // What it reports it shows (`useAgentFacts`), itself or through the app's own hooks.
    this.findFacts(body, decl, ctx, out, new Set());

    const visit = (n: ts.Node) => {
      if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n))
        this.element(n, decl, component, body, ctx, tabs, out, seen, isPage);
      ts.forEachChild(n, visit);
    };
    visit(body);
  }

  /**
   * `useRoomRegistration(catalog, …)` and `readQuery(declaration, …)` in a
   * body, or in an app hook it calls (`useVectorBoardSurface()`,
   * `useLaneQuery()`), followed hook by hook.
   */
  private findRegistrations(
    node: ts.Node,
    out: PageAnalysis,
    seen: Set<string>,
    args: ReadonlyMap<string, ts.Expression> = new Map(),
  ): void {
    // An argument named by one of the hook's own parameters is what its caller passed.
    const passed = (expr: ts.Expression): ts.Expression => {
      const e = unwrap(expr);
      return ts.isIdentifier(e) && args.has(e.text) ? args.get(e.text)! : expr;
    };
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const callee = n.expression;
        if (callee.getText() === 'useRoomRegistration' && n.arguments[0]) {
          const catalog = this.catalogFor(passed(n.arguments[0]));
          if (catalog) out.rooms.add(catalog);
        } else if (this.isBindingsExport(callee, 'readQuery')) {
          this.recordQuery(n, n.arguments[0] ? passed(n.arguments[0]) : undefined, out);
        } else if (ts.isIdentifier(callee) && /^use[A-Z]/.test(callee.text)) {
          const symbol = resolveSymbol(this.source.checker, callee);
          const decl = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
          if (decl && this.source.isAppFile(decl.getSourceFile())) {
            // A hook that registers the catalog it is given is followed once per catalog it is given.
            const callArgs = n.arguments.map(passed);
            const key = `${decl.getSourceFile().fileName}:${decl.pos}:${callArgs.map(a => a.getText()).join(',')}`;
            if (!seen.has(key)) {
              seen.add(key);
              const body = this.body(decl);
              const params = this.componentFunction(decl)?.parameters ?? [];
              const inner = new Map<string, ts.Expression>();
              params.forEach((param, i) => {
                if (ts.isIdentifier(param.name) && callArgs[i]) inner.set(param.name.text, callArgs[i]);
              });
              if (body) this.findRegistrations(body, out, seen, inner);
            }
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
  }

  /**
   * `useAgentFacts(agent, title, facts)` in a component's body, or in an app
   * hook it calls: a display the page shows. Its binding is followed through
   * the hook's arguments and the component's props to where it is written (a
   * page's `<ReportFacts agent={{ … }} … />`), and read as a control's is. A
   * binding the build cannot read is an error: the page would report facts
   * the manifest does not record.
   */
  private findFacts(
    node: ts.Node,
    decl: ts.Node,
    ctx: WalkContext,
    out: PageAnalysis,
    seen: Set<string>,
    args: ReadonlyMap<string, ts.Expression> = new Map(),
  ): void {
    const passed = (expr: ts.Expression): ts.Expression => {
      const e = unwrap(expr);
      return ts.isIdentifier(e) && args.has(e.text) ? args.get(e.text)! : expr;
    };
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const callee = n.expression;
        if (this.isBindingsExport(callee, 'useAgentFacts')) {
          const [agent, title, facts] = n.arguments.map(passed);
          this.recordFacts(agent, title, facts, decl, ctx, out);
        } else if (ts.isIdentifier(callee) && /^use[A-Z]/.test(callee.text)) {
          const symbol = resolveSymbol(this.source.checker, callee);
          const hook = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
          if (hook && this.source.isAppFile(hook.getSourceFile())) {
            const callArgs = n.arguments.map(passed);
            const key = `${hook.getSourceFile().fileName}:${hook.pos}:${callArgs.map(a => a.getText()).join(',')}`;
            if (!seen.has(key)) {
              seen.add(key);
              const body = this.body(hook);
              const params = this.componentFunction(hook)?.parameters ?? [];
              const inner = new Map<string, ts.Expression>();
              params.forEach((param, i) => {
                if (ts.isIdentifier(param.name) && callArgs[i]) inner.set(param.name.text, callArgs[i]);
              });
              if (body) this.findFacts(body, decl, ctx, out, seen, inner);
            }
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
  }

  /**
   * The props of a component as the element that rendered it passed them,
   * for reading a value built from them (a display's id from a prop, its
   * description from a constant record by a prop): each read where it is
   * written, in its own component's scope.
   */
  private scopeOf(owner: ts.Node, ctx: WalkContext): Scope {
    return id => {
      const declared = this.source.checker.getSymbolAtLocation(id)?.valueDeclaration;
      // Only the component's own destructured prop, not a local of the same name.
      const prop = declared && ts.isBindingElement(declared) ? this.propElements(owner).get(declared) : undefined;
      const from = prop !== undefined ? ctx.props.get(prop) : undefined;
      return from ? { expr: from.expr, scope: this.scopeOf(from.owner, from.ctx) } : undefined;
    };
  }

  /** One `useAgentFacts` call: each binding it can report under, read where it is written. */
  private recordFacts(
    agentArg: ts.Expression | undefined,
    titleArg: ts.Expression | undefined,
    factsArg: ts.Expression | undefined,
    decl: ts.Node,
    ctx: WalkContext,
    out: PageAnalysis,
  ): void {
    if (!agentArg) return;
    // The title and the facts, where they are written.
    const title = titleArg ? evaluate(this.source.checker, titleArg, 0, this.scopeOf(decl, ctx)) : UNKNOWN;
    const labels = factsArg ? this.factLabels(this.throughProps(factsArg, decl, ctx).expr) : [];
    for (const candidate of bindingCandidates(agentArg)) {
      const forwarded = this.forwardedPropAgent(candidate, decl, ctx);
      // Given no binding where it is used, it reports nothing.
      if (!forwarded) continue;
      const { expr, scope } = forwarded;
      for (const branch of bindingCandidates(expr)) {
        const value = evaluate(this.source.checker, branch, 0, scope);
        if (value === undefined || value === null) continue;
        // Where the binding is written: the call itself, or the element that passed it down.
        const asf = branch.getSourceFile();
        const at = { file: this.source.rel(asf), line: asf.getLineAndCharacterOfPosition(branch.getStart()).line + 1 };
        if (value === UNKNOWN || typeof value !== 'object') {
          out.errors.push({
            ...at,
            message: `useAgentFacts(…)'s binding must be readable at build time (\`${branch.getText().slice(0, 60)}\`): an object literal or a constant, so the manifest records the display`,
          });
          continue;
        }
        const agentObj = value as Record<string, unknown>;
        if ('nonAgent' in agentObj) {
          this.noteNonAgent(agentObj.nonAgent, branch);
          continue;
        }
        const binding = this.binding(agentObj, at, 'useAgentFacts', out);
        if (!binding) continue;
        out.displays.push({
          site: `${at.file}:${branch.pos}`,
          binding,
          title: binding.title ?? (typeof title === 'string' ? title : ''),
          labels,
          reach: ctx.reach,
          declaredIn: at.file,
          line: at.line,
        });
      }
    }
  }

  /**
   * A display's `agent`, followed through the props of the components that
   * pass it down to where it is written, with the scope it is written in.
   * Null when an element on the way passes none: it then reports nothing.
   */
  private forwardedPropAgent(
    expr: ts.Expression,
    owner: ts.Node,
    ctx: WalkContext,
  ): { expr: ts.Expression; scope: Scope } | null {
    const e = unwrap(expr);
    let prop: string | undefined;
    if (ts.isIdentifier(e)) prop = this.destructuredProps(owner).get(e.text);
    else if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) {
      const param = this.componentFunction(owner)?.parameters[0];
      if (param && ts.isIdentifier(param.name) && param.name.text === e.expression.text) prop = e.name.text;
    }
    if (prop === undefined) return { expr, scope: this.scopeOf(owner, ctx) };
    const from = ctx.props.get(prop);
    if (!from) return ctx.element ? null : { expr, scope: this.scopeOf(owner, ctx) };
    return this.forwardedPropAgent(from.expr, from.owner, from.ctx);
  }

  /**
   * The labels of a display's facts the build can read: the keys of the
   * object the page passes, through constants, conditionals, spreads and the
   * app's own functions that return one (`topicFacts(topic)`).
   */
  private factLabels(expr: ts.Expression, depth = 0): string[] {
    if (depth > 6) return [];
    const e = unwrap(expr);
    if (ts.isObjectLiteralExpression(e)) {
      return [
        ...new Set(
          e.properties.flatMap(p => {
            if (ts.isPropertyAssignment(p)) {
              if (ts.isComputedPropertyName(p.name)) {
                const key = evaluate(this.source.checker, p.name.expression);
                return typeof key === 'string' ? [key] : [];
              }
              const name = propertyName(p.name);
              return name !== null ? [name] : [];
            }
            if (ts.isShorthandPropertyAssignment(p)) return [p.name.text];
            if (ts.isSpreadAssignment(p)) return this.factLabels(p.expression, depth + 1);
            return [];
          }),
        ),
      ];
    }
    if (ts.isConditionalExpression(e))
      return [...new Set([...this.factLabels(e.whenTrue, depth + 1), ...this.factLabels(e.whenFalse, depth + 1)])];
    if (ts.isIdentifier(e)) {
      const symbol = resolveSymbol(this.source.checker, e);
      const d = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
      return d && ts.isVariableDeclaration(d) && d.initializer ? this.factLabels(d.initializer, depth + 1) : [];
    }
    if (ts.isCallExpression(e)) {
      const symbol = resolveSymbol(this.source.checker, e.expression);
      const fn = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
      if (!fn || !this.source.isAppFile(fn.getSourceFile())) return [];
      const body = this.body(fn);
      if (!body) return [];
      if (!ts.isBlock(body)) return this.factLabels(body as ts.Expression, depth + 1);
      const returned: string[] = [];
      const visit = (n: ts.Node) => {
        if (ts.isReturnStatement(n) && n.expression) returned.push(...this.factLabels(n.expression, depth + 1));
        // A nested function's returns are its own.
        if (!ts.isFunctionLike(n)) ts.forEachChild(n, visit);
      };
      ts.forEachChild(body, visit);
      return [...new Set(returned)];
    }
    return [];
  }

  /** The catalog an expression names: a package's, by import, or the app's own, by module and export. */
  private catalogFor(expr: ts.Expression): LoadedCatalog | undefined {
    const pkg = this.importSource(expr);
    const byPackage = pkg ? this.catalogs.find(c => c.package === pkg) : undefined;
    if (byPackage) return byPackage;
    const id = unwrap(expr);
    if (!ts.isIdentifier(id)) return undefined;
    const symbol = resolveSymbol(this.source.checker, id);
    const decl = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
    if (!decl || !symbol) return undefined;
    const file = decl.getSourceFile().fileName;
    return this.catalogs.find(c => c.appModule?.file === file && c.appModule.export === symbol.name);
  }

  /**
   * Whether a callee is `@ouispec/bindings`'s export of this name: imported
   * from the package or a subpath of it (`@ouispec/bindings/react`), renamed
   * or through a namespace import, or re-exported
   * by the app's own module and resolved to the package's declaration.
   */
  private isBindingsExport(callee: ts.Expression, name: string): boolean {
    const BINDINGS = '@ouispec/bindings';
    const e = unwrap(callee);
    const id = ts.isPropertyAccessExpression(e) ? e.expression : e;
    if (!ts.isIdentifier(id)) return false;
    const decl = this.source.checker.getSymbolAtLocation(id)?.declarations?.[0];
    if (decl) {
      let n: ts.Node | undefined = decl;
      while (n && !ts.isImportDeclaration(n)) n = n.parent;
      if (
        n &&
        ts.isImportDeclaration(n) &&
        ts.isStringLiteral(n.moduleSpecifier) &&
        (n.moduleSpecifier.text === BINDINGS || n.moduleSpecifier.text.startsWith(`${BINDINGS}/`))
      ) {
        if (ts.isNamespaceImport(decl)) return ts.isPropertyAccessExpression(e) && e.name.text === name;
        return ts.isImportSpecifier(decl) && !ts.isPropertyAccessExpression(e) && (decl.propertyName ?? decl.name).text === name;
      }
    }
    const target = resolveSymbol(this.source.checker, ts.isPropertyAccessExpression(e) ? e.name : id);
    const declared = target?.valueDeclaration ?? target?.declarations?.[0];
    return (
      !!declared &&
      target!.name === name &&
      /[\\/]@ouispec[\\/]bindings[\\/]/.test(declared.getSourceFile().fileName)
    );
  }

  /**
   * A `readQuery(declaration, …)` call: its declaration, followed to the
   * `defineQuery({ … })` constant it names, read as the build reads a
   * binding. Each declaration once, however many components read it.
   */
  private recordQuery(call: ts.CallExpression, arg: ts.Expression | undefined, out: PageAnalysis): void {
    const at = (node: ts.Node) => {
      const sf = node.getSourceFile();
      return { file: this.source.rel(sf), line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1 };
    };
    let expr = arg ? unwrap(arg) : undefined;
    let name = 'readQuery';
    let where: ts.Node = call;
    if (expr && ts.isIdentifier(expr)) {
      const symbol = resolveSymbol(this.source.checker, expr);
      const decl = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
      if (decl && ts.isVariableDeclaration(decl) && decl.initializer && decl.parent.flags & ts.NodeFlags.Const) {
        name = expr.text;
        where = decl;
        expr = unwrap(decl.initializer);
      } else {
        out.errors.push({
          ...at(call),
          message: `readQuery(${expr.text}, …): its declaration must be a constant the build can read, \`const ${expr.text} = defineQuery({ … })\``,
        });
        return;
      }
    }
    if (expr && ts.isCallExpression(expr) && this.isBindingsExport(expr.expression, 'defineQuery')) expr = expr.arguments[0];
    if (!expr || !ts.isObjectLiteralExpression(unwrap(expr))) {
      out.errors.push({
        ...at(call),
        message: `readQuery(…): its declaration must be \`defineQuery({ … })\`, written as an object the build can read`,
      });
      return;
    }
    const place = at(where);
    if (out.queries.some(q => q.file === place.file && q.line === place.line && q.name === name)) return;
    const declaration = evaluate(this.source.checker, expr);
    const unknown = unknownPaths(declaration);
    if (unknown.length) {
      out.errors.push({
        ...place,
        message: `The query ${name} has values the build cannot read without running the app (${unknown.join(', ')}): each must be a literal, a constant or an option list it can follow`,
      });
      return;
    }
    out.queries.push({ name, ...place, declaration });
  }

  /**
   * The package a JSX tag or identifier is imported from: a bound module's key
   * (`bound:<package>`) when it comes from a tier 2 bound module, however the
   * app imports that module; else the import's specifier, read as the
   * package it names (`packageOf`).
   */
  private importSource(node: ts.Node): string | null {
    const bound = this.boundModuleOf(node);
    if (bound) return bound.key;
    const id = ts.isPropertyAccessExpression(node) ? node.expression : node;
    if (!ts.isIdentifier(id)) return null;
    const symbol = this.source.checker.getSymbolAtLocation(id);
    const decl = symbol?.declarations?.[0];
    if (!decl) return null;
    let n: ts.Node | undefined = decl;
    while (n && !ts.isImportDeclaration(n)) n = n.parent;
    if (!n || !ts.isImportDeclaration(n) || !ts.isStringLiteral(n.moduleSpecifier)) return null;
    return this.packageOf(n.moduleSpecifier.text);
  }

  /**
   * The design system, mapped package or room package an import specifier
   * names: the package itself, or a subpath export of it (`@acme/kit/react`
   * is `@acme/kit`'s), the longest listed name winning. Any other specifier
   * is returned as written.
   */
  private packageOf(specifier: string): string {
    return listedPackage(specifier, this.packages) ?? specifier;
  }

  /** The bound module a tag or identifier comes from, through any alias or namespace import of it. */
  private boundModuleOf(node: ts.Node): LoadedMapping | undefined {
    if (!this.boundByModule.size) return undefined;
    let id: ts.Node = node;
    while (ts.isPropertyAccessExpression(id)) id = id.expression;
    if (!ts.isIdentifier(id)) return undefined;
    const target = resolveSymbol(this.source.checker, id);
    const decl = target?.valueDeclaration ?? target?.declarations?.[0];
    return decl ? this.boundByModule.get(decl.getSourceFile().fileName) : undefined;
  }

  /** A bound tag's export path in its package (`Select.Root`), through `as` renames and namespace imports. */
  private boundExportPath(tag: ts.JsxTagNameExpression): string {
    const chain: string[] = [];
    let node: ts.Node = tag;
    while (ts.isPropertyAccessExpression(node)) {
      chain.unshift(node.name.text);
      node = node.expression;
    }
    const decl = this.source.checker.getSymbolAtLocation(node)?.declarations?.[0];
    if (decl && ts.isNamespaceImport(decl)) return chain.join('.');
    const head = decl && ts.isImportSpecifier(decl) ? (decl.propertyName ?? decl.name).text : node.getText();
    return [head, ...chain].join('.');
  }

  /** The name a control is looked up by in its package's table: a bound tag's export path, or the imported name. */
  private controlName(pkg: string, tag: ts.JsxTagNameExpression): string {
    return this.boundByKey.has(pkg) ? this.boundExportPath(tag) : this.importedName(tag);
  }

  /**
   * On an enforced page, a mapped control is imported from its bound module,
   * never straight from its package: the
   * package's own control carries no binding. Each import that does is
   * unbound, naming the import to use instead.
   */
  private checkMappedImports(sf: ts.SourceFile, out: PageAnalysis): void {
    if (!this.mappedByPackage.size || this.importsChecked.has(sf.fileName)) return;
    this.importsChecked.add(sf.fileName);
    for (const statement of sf.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const mapping = this.mappedByPackage.get(this.packageOf(statement.moduleSpecifier.text));
      const bindings = statement.importClause?.namedBindings;
      if (!mapping || !bindings || statement.importClause?.isTypeOnly) continue;
      const names: { name: string; node: ts.Node }[] = [];
      if (ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          const name = (element.propertyName ?? element.name).text;
          if (!element.isTypeOnly && mapping.exports.has(name)) names.push({ name, node: element });
        }
      } else {
        // `import * as M from '<package>'`: each mapped export the file reads through it.
        const local = bindings.name.text;
        const used = new Set<string>();
        const visit = (n: ts.Node) => {
          if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === local && mapping.exports.has(n.name.text))
            used.add(n.name.text);
          ts.forEachChild(n, visit);
        };
        visit(sf);
        for (const name of [...used].sort()) names.push({ name, node: bindings });
      }
      let spec = relative(dirname(sf.fileName), mapping.module).replace(/\.ts$/, '');
      if (!spec.startsWith('.')) spec = `./${spec}`;
      for (const { name, node } of names) {
        out.unbound.push({
          file: this.source.rel(sf),
          line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
          message: `${name} is imported straight from ${mapping.package}, which ${mapping.file} maps: import it from "${spec}", whose ${name} carries the assistant’s binding`,
        });
      }
    }
  }

  /** A use of a mapped control's root: what it passes, and whether that includes the prop that shows its value. */
  private recordTier2Use(el: JsxOpening, tag: string, info: Tier2PartInfo, out: PageAnalysis): void {
    const sf = el.getSourceFile();
    const props = el.attributes.properties.flatMap(a => (ts.isJsxAttribute(a) ? [a.name.getText()] : []));
    const spread = el.attributes.properties.some(a => ts.isJsxSpreadAttribute(a));
    const controlled = info.mapping.controlled;
    out.tier2Uses.push({
      component: info.control,
      tag,
      file: this.source.rel(sf),
      line: sf.getLineAndCharacterOfPosition(el.getStart()).line + 1,
      props,
      ...(controlled ? { controlled } : {}),
      uncontrolled: !!controlled && !props.includes(controlled),
      spread,
    });
  }

  /**
   * A mapped control's options: the items a compound control renders under
   * it, or the entries of the prop its mapping names. Empty when any of them
   * cannot be read at build time, so the schema is never narrower than the
   * control.
   */
  private tier2Options(el: JsxOpening, descriptor: ControlDescriptor, mapping: LoadedMapping, info: Tier2PartInfo) {
    const item = info.mapping.parts?.item;
    if (!item) {
      if (!descriptor.options) return [];
      const value = evaluate(this.source.checker, asExpr(jsxAttribute(el, descriptor.options.prop)));
      return value === UNKNOWN ? [] : (mappedOptions(descriptor.options, value) ?? []);
    }
    if (!ts.isJsxOpeningElement(el)) return [];
    const valueProp = item.valueProp ?? 'value';
    const titleProps = item.titleProps ?? ['children'];
    const options: { value: string | number; title: string; disabled?: boolean }[] = [];
    let unreadable = false;
    const visit = (n: ts.Node) => {
      if (unreadable) return;
      if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && this.importSource(n.tagName) === mapping.key && this.boundExportPath(n.tagName) === item.export) {
        const value = evaluate(this.source.checker, asExpr(jsxAttribute(n, valueProp)));
        if (typeof value !== 'string' && typeof value !== 'number') {
          unreadable = true;
          return;
        }
        let title = '';
        for (const prop of titleProps) {
          if (prop === 'children') title = ts.isJsxOpeningElement(n) ? deepText(this.source.checker, n.parent) : '';
          else {
            const v = evaluate(this.source.checker, asExpr(jsxAttribute(n, prop)));
            title = typeof v === 'string' ? v.trim() : '';
          }
          if (title) break;
        }
        options.push({ value, title: title || String(value), ...(jsxAttribute(n, 'disabled') === true ? { disabled: true } : {}) });
      }
      ts.forEachChild(n, visit);
    };
    el.parent.children.forEach(visit);
    return unreadable ? [] : options;
  }

  /** The exported name a JSX tag imports from a package (through `as` renames). */
  private importedName(tag: ts.JsxTagNameExpression): string {
    const id = ts.isPropertyAccessExpression(tag) ? tag.expression : tag;
    const symbol = this.source.checker.getSymbolAtLocation(id);
    const decl = symbol?.declarations?.[0];
    if (decl && ts.isImportSpecifier(decl)) return (decl.propertyName ?? decl.name).text;
    return tag.getText();
  }

  // ─── One JSX element ───────────────────────────────────────────────────────

  private element(
    el: JsxOpening,
    decl: ts.Node,
    component: string,
    body: ts.Node,
    ctx: WalkContext,
    tabs: Map<string, { binding: string; options: Map<string, string> }>,
    out: PageAnalysis,
    seen: Set<string>,
    isPage: boolean,
  ): void {
    const tagText = el.tagName.getText();
    if (!/^[A-Z]/.test(tagText.split('.').pop() ?? '')) {
      this.intrinsic(el, tagText, out);
      return;
    }
    const pkg = this.importSource(el.tagName);
    const local = this.localReach(el, body, tabs, out, decl, ctx);
    const reach = [...ctx.reach, ...local.reach];
    const itemized = local.itemized ?? ctx.itemized;
    const entity = local.entity !== undefined ? local.entity : ctx.entity;

    // An entity the page stands for (`AgentEntity`): what its controls act on is
    // read by `localReach`; one outside every list is the item the page is about.
    const declared = this.agentEntityType(el);
    if (declared && !itemized) out.pageEntities.add(declared);

    // A person-only component, a design system's as much as any other package's.
    const personOnly = pkg ? this.personOnly(pkg).get(this.importedName(el.tagName)) : undefined;
    if (pkg && personOnly) {
      this.personOnlyElement(el, tagText, pkg, personOnly, out);
      return;
    }

    if (pkg && this.designSystem.includes(pkg)) {
      const name = this.controlName(pkg, el.tagName);
      if (isPage && name === 'PageHeader' && out.header.title === null) {
        const title = evaluate(this.source.checker, asExpr(jsxAttribute(el, 'title')));
        out.header.title = typeof title === 'string' ? title : null;
        out.header.subtitles = wholeLiterals(asExpr(jsxAttribute(el, 'subtitle')));
      }
      const descriptor = this.controls.get(`${pkg}#${name}`);
      const bound = this.boundByKey.get(pkg);
      if (descriptor) this.control(el, descriptor, decl, component, ctx, reach, itemized, entity, out);
      else if (bound)
        this.foreign(el, tagText, `the bound ${bound.package}`, out, `is not mapped in ${bound.file}: map it there`);
      else if (this.tablesRead.has(pkg))
        this.foreign(el, tagText, pkg, out, `is not in ${pkg}'s control table: bind it there`);
      return;
    }

    // A mapped control imported straight from its package: its import is reported (checkMappedImports).
    if (pkg && this.mappedByPackage.get(pkg)?.exports.has(this.importedName(el.tagName))) return;

    // A host may draw several rooms (a studio with an editor room and a script room): every catalog that names it.
    const rooms = pkg ? this.catalogs.filter(c => c.package === pkg && c.hosts.includes(this.importedName(el.tagName))) : [];
    if (rooms.length) {
      for (const room of rooms) out.rooms.add(room);
      return;
    }

    // One of the app's own components: read it with what this element passes it.
    const target = this.appComponent(el.tagName);
    if (!target) {
      this.foreign(el, tagText, pkg, out, 'is neither a design-system control nor a room host: use a bound control that does the same');
      return;
    }
    for (const appRoom of this.catalogs.filter(c => c.appModule && c.hosts.includes(tagText))) out.rooms.add(appRoom);
    const props = new Map<string, PropSource>();
    for (const attr of el.attributes.properties) {
      if (!ts.isJsxAttribute(attr) || !attr.initializer) continue;
      // `title="Texts"` as much as `title={heading}`: a display's heading is often a literal.
      if (ts.isStringLiteral(attr.initializer)) {
        props.set(attr.name.getText(), { expr: attr.initializer, owner: decl, ctx });
      } else if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
        props.set(attr.name.getText(), { expr: attr.initializer.expression, owner: decl, ctx });
      }
    }
    const trail = `${ctx.trail ?? ''}>${el.getSourceFile().fileName}@${el.pos}`;
    const components = [...ctx.components, this.componentName(target)];
    this.walk(target, { reach, itemized, entity, props, depth: ctx.depth + 1, element: el, trail, components }, out, seen, false);
  }

  /** The app's own component a tag names, through `lazy` and `React.lazy`; null for anything else. */
  private appComponent(tag: ts.JsxTagNameExpression): ts.Node | null {
    const decl = componentDeclaration(this.source, tag);
    return decl && this.source.isAppFile(decl.getSourceFile()) ? decl : null;
  }

  /**
   * A component with no control table entry — a third-party library's, or a
   * design-system export the table leaves out — cannot carry a binding, so a
   * callback passed to it is something someone can use that the assistant
   * never can. On an enforced page it must be bound, or say why the assistant
   * never needs it with `data-non-agent="<reason>"`. `fix` says which.
   */
  private foreign(el: JsxOpening, tag: string, pkg: string | null, out: PageAnalysis, fix: string): void {
    const callbacks = el.attributes.properties.flatMap(attr =>
      ts.isJsxAttribute(attr) && CALLBACK_PROP.test(attr.name.getText()) && this.takesFunction(attr)
        ? [attr.name.getText()]
        : [],
    );
    if (!callbacks.length || this.nonAgentReason(el)) return;
    const sf = el.getSourceFile();
    out.unbound.push({
      file: this.source.rel(sf),
      line: sf.getLineAndCharacterOfPosition(el.getStart()).line + 1,
      message:
        `<${tag}> from ${pkg ?? 'outside the app'} takes ${callbacks.join(', ')}, but ${fix}, or data-non-agent="<reason>"`,
    });
  }

  /**
   * A component only the person may use: it takes no `agent`
   * binding, not even `nonAgent`, and no spread, which could carry one the
   * build cannot read. What it renders is the package's own and never bound,
   * so its callbacks are not something the assistant is missing.
   */
  private personOnlyElement(el: JsxOpening, tag: string, pkg: string, why: string, out: PageAnalysis): void {
    const sf = el.getSourceFile();
    const at = { file: this.source.rel(sf), line: sf.getLineAndCharacterOfPosition(el.getStart()).line + 1 };
    out.personOnly.push({ ...at, message: `<${tag}> from ${pkg}` });
    if (this.controls.has(`${pkg}#${this.importedName(el.tagName)}`)) {
      out.errors.push({
        ...at,
        message: `<${tag}> is in ${pkg}'s control table and also person-only (oui.personOnly: ${why}): ${pkg} must say one or the other`,
      });
    }
    if (hasJsxAttribute(el, 'agent')) {
      out.errors.push({ ...at, message: `<${tag}> from ${pkg} is the person's own and takes no agent binding: ${why}` });
    }
    if (el.attributes.properties.some(attr => ts.isJsxSpreadAttribute(attr))) {
      out.errors.push({
        ...at,
        message: `<${tag}> from ${pkg} is the person's own: write its props out, not as a spread, so the build can see none is an agent binding`,
      });
    }
  }

  /** Whether an attribute's value is a function: written as one, or typed as one. */
  private takesFunction(attr: ts.JsxAttribute): boolean {
    const init = attr.initializer;
    if (!init || !ts.isJsxExpression(init) || !init.expression) return false;
    const e = unwrap(init.expression);
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return true;
    const type = this.source.checker.getNonNullableType(this.source.checker.getTypeAtLocation(e));
    return type.getCallSignatures().length > 0;
  }

  /**
   * The app's own functions a handler calls, each named by where it is
   * declared: the handler's body when it is written inline, or the body of the
   * function it names, one level deep. Calls into the platform or a package
   * (a DOM method, a library) are not the app's, and a callback's own
   * parameters are not functions of the app.
   */
  private appCallees(expr: ts.Expression): string[] {
    const checker = this.source.checker;
    const out = new Set<string>();
    const declOf = (node: ts.Node): ts.Declaration | undefined => {
      const symbol = resolveSymbol(checker, node);
      return symbol?.valueDeclaration ?? symbol?.declarations?.[0];
    };
    const key = (d: ts.Declaration) => {
      const sf = d.getSourceFile();
      return `${this.source.rel(sf)}:${sf.getLineAndCharacterOfPosition(d.getStart()).line + 1}:${(ts.getNameOfDeclaration(d)?.getText() ?? '')}`;
    };
    const isApp = (d: ts.Declaration | undefined): d is ts.Declaration =>
      !!d && !ts.isParameter(d) && this.source.isAppFile(d.getSourceFile());
    const bodyOf = (node: ts.Node): ts.Node | undefined => {
      const e = unwrap(node as ts.Expression);
      if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return e.body;
      const d = declOf(e);
      if (!isApp(d)) return undefined;
      if (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d)) return d.body;
      if (ts.isVariableDeclaration(d) && d.initializer) {
        const init = unwrap(d.initializer);
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init.body;
        // `useCallback(() => …, deps)`
        if (ts.isCallExpression(init) && init.arguments[0]) {
          const inner = unwrap(init.arguments[0]);
          if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) return inner.body;
        }
      }
      return undefined;
    };
    const named = unwrap(expr);
    if (!ts.isArrowFunction(named) && !ts.isFunctionExpression(named)) {
      const d = declOf(named);
      if (isApp(d)) out.add(key(d));
    }
    const body = bodyOf(expr);
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const d = declOf(n.expression);
        if (isApp(d)) out.add(key(d));
      }
      ts.forEachChild(n, visit);
    };
    if (body) visit(body);
    return [...out];
  }

  /** Where the page being analysed keeps its non-agent reasons. */
  private nonAgentReasons: Finding[] = [];

  /** Keeps a non-agent reason with where it is written, once. */
  private noteNonAgent(reason: unknown, node: ts.Node): void {
    if (typeof reason !== 'string' || !reason.trim()) return;
    const sf = node.getSourceFile();
    const found = {
      file: this.source.rel(sf),
      line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      message: reason.trim(),
    };
    if (!this.nonAgentReasons.some(r => r.file === found.file && r.line === found.line && r.message === found.message)) {
      this.nonAgentReasons.push(found);
    }
  }

  /** `data-non-agent="<reason>"`, when it gives a reason. */
  private nonAgentReason(el: JsxOpening): boolean {
    const reason = jsxAttribute(el, 'data-non-agent');
    if (reason === undefined || reason === true) return false;
    const text = evaluate(this.source.checker, reason);
    if (typeof text !== 'string' || !text.trim()) return false;
    this.noteNonAgent(text, el);
    return true;
  }

  /**
   * A raw element someone can use — a `<button>`, an `<input>`, a clickable
   * `<div>` — can carry no binding, so the assistant can never use it. On an
   * enforced page it must be a design-system control instead, or say why the
   * assistant never needs it with `data-non-agent="<reason>"`.
   */
  private intrinsic(el: JsxOpening, tag: string, out: PageAnalysis): void {
    const interactive = INTERACTIVE_TAGS.has(tag) || INTERACTIVE_HANDLERS.some(h => hasJsxAttribute(el, h));
    if (!interactive) return;
    if (
      tag === 'input' &&
      ['hidden', 'file'].includes(String(evaluate(this.source.checker, asExpr(jsxAttribute(el, 'type')))))
    ) {
      if (!INTERACTIVE_HANDLERS.some(h => hasJsxAttribute(el, h))) return;
    }
    if (this.nonAgentReason(el)) return;
    const sf = el.getSourceFile();
    out.unbound.push({
      file: this.source.rel(sf),
      line: sf.getLineAndCharacterOfPosition(el.getStart()).line + 1,
      message: `A raw <${tag}> someone can use cannot carry a binding: use the design system's control, or data-non-agent="<reason>"`,
    });
  }

  // ─── Where an element sits in its component ────────────────────────────────

  /** SimpleTabs-like containers bound in this component, by the expression their state prop reads. */
  private boundTabs(body: ts.Node) {
    const out = new Map<string, { binding: string; options: Map<string, string> }>();
    const visit = (n: ts.Node) => {
      if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) {
        const pkg = this.importSource(n.tagName);
        const descriptor = pkg ? this.controls.get(`${pkg}#${this.controlName(pkg, n.tagName)}`) : undefined;
        if (descriptor?.container?.kind === 'tabs') {
          const state = asExpr(jsxAttribute(n, descriptor.container.stateProp));
          const agent = evaluate(this.source.checker, asExpr(jsxAttribute(n, 'agent')));
          if (state && isAgentBinding(agent)) {
            const options = new Map<string, string>();
            for (const o of this.options(n, descriptor)) options.set(String(o.value), o.title);
            out.set(state.getText(), { binding: agent.id, options });
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(body);
    return out;
  }

  /** The containers between an element and its component's root, and whether it is rendered per row. */
  private localReach(
    el: JsxOpening,
    body: ts.Node,
    tabs: Map<string, { binding: string; options: Map<string, string> }>,
    out: PageAnalysis,
    decl: ts.Node,
    ctx: WalkContext,
  ): { reach: (ReachStep | DialogStep)[]; itemized: boolean | null; entity: string | null | undefined } {
    const steps: (ReachStep | DialogStep)[] = [];
    // Whether the element is one of a list's rows. A dialog between it and a
    // list resets that: a dialog rendered per row is open for one row at a
    // time. `null` means nothing here decides, so the parent's answer stands.
    let itemized: boolean | null = null;
    // The kind of item it is on: the nearest `AgentEntity` around it, or the
    // nearest list's rows, decide; a list whose rows declare no kind (strings,
    // options) decides there is none, so a chip of a row's tags is never taken
    // for the row. `undefined` means nothing here decides.
    let entity: string | null | undefined;
    let child: ts.Node = ts.isJsxOpeningElement(el) ? el.parent : el;
    let node: ts.Node | undefined = child.parent;
    while (node && node !== body) {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ITERATORS.has(node.expression.name.text)
      ) {
        if (node.arguments.includes(child as ts.Expression)) {
          if (itemized === null) itemized = true;
          if (entity === undefined) entity = this.rowEntityType(child as ts.Expression);
        }
      }
      if (entity === undefined && ts.isJsxElement(node) && node.openingElement !== el) {
        const declared = this.agentEntityType(node.openingElement);
        if (declared !== undefined) entity = declared;
      }
      const tab = this.tabCondition(node, child, tabs);
      if (tab) steps.unshift(tab);
      const panel = tab ? null : this.panelCondition(node, child, out, decl, ctx);
      if (panel) steps.unshift(panel);
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        const opening = ts.isJsxElement(node) ? node.openingElement : node;
        const dialog = this.dialogStep(opening, out, decl, ctx);
        if (dialog && opening !== el) {
          steps.unshift(dialog);
          if (itemized === null) itemized = false;
        }
      }
      child = node;
      node = node.parent;
    }
    return { reach: steps, itemized, entity };
  }

  /**
   * The type an `AgentEntity` element declares (`type="GalleryItem"`): `undefined`
   * for any other element, null for one whose type the build cannot read.
   */
  private agentEntityType(el: JsxOpening): string | null | undefined {
    if (this.importedName(el.tagName) !== 'AgentEntity') return undefined;
    const pkg = this.importSource(el.tagName);
    if (!pkg || !AGENT_ENTITY_PACKAGES.has(pkg)) return undefined;
    const type = evaluate(this.source.checker, asExpr(jsxAttribute(el, 'type')));
    return typeof type === 'string' && type.trim() ? type.trim() : null;
  }

  /** The kind of item a list's rows are: the named type its callback's row is (`entityTypeName`), else null. */
  private rowEntityType(callback: ts.Expression): string | null {
    const fn = unwrap(callback);
    if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) return null;
    const row = fn.parameters[0];
    return row ? entityTypeName(this.source.checker, this.source.checker.getTypeAtLocation(row)) : null;
  }

  /**
   * `selectedId && <Panel/>` or `open ? <Panel/> : …`: a part of the page shown
   * once some state is set. Its openers are the bound controls whose callback
   * sets that state (found with the dialogs' openers).
   */
  private panelCondition(
    node: ts.Node,
    child: ts.Node,
    out: PageAnalysis,
    decl: ts.Node,
    ctx: WalkContext,
  ): DialogStep | null {
    let condition: ts.Expression | null = null;
    let branch: ts.Node | null = null;
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      child === node.right
    ) {
      condition = node.left;
      branch = node.right;
    } else if (ts.isConditionalExpression(node) && child === node.whenTrue) {
      condition = node.condition;
      branch = node.whenTrue;
    }
    if (!condition || !branch) return null;
    const gates = gateIdentifiers(condition);
    if (!gates.length) return null;
    const site = `${node.getSourceFile().fileName}:${node.pos}:panel`;
    const existing = out.dialogs.find(d => d.site === site);
    if (existing) return existing;
    const resolved = gates.map(g => this.throughProps(g, decl, ctx));
    const tag = firstComponentTag(branch);
    const step: DialogStep = {
      kind: 'panel',
      title: tag ? words(tag) : humanizeId(gates[0].getText()),
      openedBy: [],
      site,
      owner: resolved[0].owner,
      setters: resolved.flatMap(r => identifiers(r.expr)).map(n => `set${n[0].toUpperCase()}${n.slice(1)}`),
    };
    out.dialogs.push(step);
    return step;
  }

  /** `tab === 'x' ? <A/> : …` or `tab === 'x' && <A/>`, where `tab` is a bound tab set's state. */
  private tabCondition(
    node: ts.Node,
    child: ts.Node,
    tabs: Map<string, { binding: string; options: Map<string, string> }>,
  ): ReachStep | null {
    let condition: ts.Expression | null = null;
    let whenTrue = true;
    if (ts.isConditionalExpression(node) && (child === node.whenTrue || child === node.whenFalse)) {
      condition = node.condition;
      whenTrue = child === node.whenTrue;
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      child === node.right
    ) {
      condition = node.left;
    }
    if (!condition) return null;
    const c = unwrap(condition);
    if (!ts.isBinaryExpression(c) || !isComparison(c.operatorToken.kind)) return null;
    const negated =
      c.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
      c.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken;
    if (negated === whenTrue) return null;
    const [stateSide, literalSide] = ts.isStringLiteral(unwrap(c.right))
      ? [c.left, c.right]
      : [c.right, c.left];
    const value = evaluate(this.source.checker, literalSide);
    const tab = tabs.get(unwrap(stateSide).getText());
    if (!tab || typeof value !== 'string') return null;
    return { kind: 'tab', binding: tab.binding, value, title: tab.options.get(value) ?? value };
  }

  private dialogStep(
    opening: JsxOpening,
    out: PageAnalysis,
    decl: ts.Node,
    ctx: WalkContext,
  ): DialogStep | null {
    const pkg = this.importSource(opening.tagName);
    if (!pkg || !this.designSystem.includes(pkg)) return null;
    const descriptor = this.controls.get(`${pkg}#${this.controlName(pkg, opening.tagName)}`);
    if (descriptor?.container?.kind !== 'dialog') return null;
    const site = `${opening.getSourceFile().fileName}:${opening.pos}`;
    const existing = out.dialogs.find(d => d.site === site);
    if (existing) return existing;
    const titleProp = descriptor.titleProps[0];
    const title = titleProp
      ? evaluate(this.source.checker, asExpr(jsxAttribute(opening, titleProp)))
      : UNKNOWN;
    const agent = evaluate(this.source.checker, asExpr(jsxAttribute(opening, 'agent')));
    const bound = isAgentBinding(agent) ? agent : null;
    const step: DialogStep = {
      kind: 'dialog',
      title:
        bound?.title ??
        (typeof title === 'string' && title.trim()
          ? title
          : bound
            ? humanizeId(bound.id)
            : words(this.componentName(decl))),
      openedBy: [],
      site,
      ...(isAgentBinding(agent) ? { binding: agent.id } : {}),
    };
    const state = asExpr(jsxAttribute(opening, descriptor.container.stateProp));
    if (state) {
      const resolved = this.throughProps(state, decl, ctx);
      step.owner = resolved.owner;
      step.setters = identifiers(resolved.expr).map(n => `set${n[0].toUpperCase()}${n.slice(1)}`);
    }
    out.dialogs.push(step);
    return step;
  }

  /**
   * An expression followed up through the props it was passed down as: a
   * dialog's `open={open}` in a child is the parent's `open={createOpen}`,
   * and a button's `onClick={onCreate}` is the parent's `onCreate={() => …}`.
   * Returns the expression where it is written and the component it is in.
   */
  private throughProps(
    expr: ts.Expression,
    owner: ts.Node,
    ctx: WalkContext,
  ): { expr: ts.Expression; owner: ts.Node } {
    const e = unwrap(expr);
    if (ts.isIdentifier(e)) {
      const prop = this.destructuredProps(owner).get(e.text);
      const from = prop !== undefined ? ctx.props.get(prop) : undefined;
      if (from) return this.throughProps(from.expr, from.owner, from.ctx);
    }
    if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) {
      const fn = this.componentFunction(owner);
      const param = fn?.parameters[0];
      if (param && ts.isIdentifier(param.name) && param.name.text === e.expression.text) {
        const from = ctx.props.get(e.name.text);
        if (from) return this.throughProps(from.expr, from.owner, from.ctx);
      }
    }
    return { expr, owner };
  }

  /**
   * The `agent` a control is given, followed through the props of the
   * wrappers that forward it. `missing` is the wrapper element that forwards
   * nothing because its own user gave it no binding.
   */
  private forwardedAgent(
    expr: ts.Expression | undefined,
    owner: ts.Node,
    ctx: WalkContext,
  ): { expr?: ts.Expression; missing?: JsxOpening; scope?: Scope } {
    if (!expr) return {};
    const e = unwrap(expr);
    let prop: string | undefined;
    if (ts.isIdentifier(e)) prop = this.destructuredProps(owner).get(e.text);
    else if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) {
      const param = this.componentFunction(owner)?.parameters[0];
      if (param && ts.isIdentifier(param.name) && param.name.text === e.expression.text) prop = e.name.text;
    }
    if (prop === undefined) return { expr, scope: this.scopeOf(owner, ctx) };
    const from = ctx.props.get(prop);
    if (!from) return ctx.element ? { missing: ctx.element } : { expr, scope: this.scopeOf(owner, ctx) };
    return this.forwardedAgent(from.expr, from.owner, from.ctx);
  }

  // ─── One design-system control ─────────────────────────────────────────────

  private control(
    el: JsxOpening,
    descriptor: ControlDescriptor,
    decl: ts.Node,
    component: string,
    ctx: WalkContext,
    reachIn: (ReachStep | DialogStep)[],
    itemized: boolean,
    entity: string | null,
    out: PageAnalysis,
  ): void {
    let reach = reachIn;
    const sf = el.getSourceFile();
    const resolved = (e: ts.Expression | undefined) => (e ? [this.throughProps(e, decl, ctx)] : []);
    const at = { file: this.source.rel(sf), line: sf.getLineAndCharacterOfPosition(el.getStart()).line + 1 };
    const tier2 = this.tier2Of.get(descriptor);
    const tag = tier2 ? tier2.path : this.importedName(el.tagName);
    if (tier2?.info.part === 'root') this.recordTier2Use(el, tag, tier2.info, out);
    // A wrapper may forward its own `agent` prop to the control it renders:
    // the binding is then declared where the wrapper is used.
    const forwarded = this.forwardedAgent(asExpr(jsxAttribute(el, 'agent')), decl, ctx);
    // One that only shows facts: given no binding where it is used, it reports nothing, and is no gap.
    const onlyDisplay = !!descriptor.display && !descriptor.kind && !descriptor.slots && !descriptor.entries;
    if (forwarded.missing && onlyDisplay) return;
    if (forwarded.missing) {
      const parent = forwarded.missing;
      const psf = parent.getSourceFile();
      out.unbound.push({
        file: this.source.rel(psf),
        line: psf.getLineAndCharacterOfPosition(parent.getStart()).line + 1,
        message: `<${parent.tagName.getText()}> passes no agent to the <${tag}> it renders`,
      });
      return;
    }
    const agentExpr = forwarded.expr;
    // A binding forwarded through a wrapper is declared where the wrapper is used,
    // so each use is its own site, even when the uses sit in the wrapper's own file.
    const isForwarded = !!agentExpr && agentExpr !== asExpr(jsxAttribute(el, 'agent'));
    // A display's binding may be built from the props it is given (`id: \`replai-${product}.sequences\``).
    const agent = agentExpr
      ? evaluate(this.source.checker, agentExpr, 0, onlyDisplay ? forwarded.scope : undefined)
      : undefined;
    if (agentExpr && (agent === UNKNOWN || typeof agent !== 'object' || agent === null)) {
      out.errors.push({
        ...at,
        message: `<${tag} agent={…}> must be readable at build time: an object literal or a constant`,
      });
      return;
    }
    if (agentExpr && isForwarded) {
      const asf = agentExpr.getSourceFile();
      at.file = this.source.rel(asf);
      at.line = asf.getLineAndCharacterOfPosition(agentExpr.getStart()).line + 1;
    }
    const siteOf = (suffix = '') =>
      `${at.file}:${agentExpr && isForwarded ? agentExpr.pos : el.pos}${suffix}`;
    const agentObj = (agent ?? null) as Record<string, unknown> | null;

    const base = {
      declaredIn: at.file,
      line: at.line,
      component,
      components: ctx.components,
      owner: decl,
      schemaProps: this.schemaProps(el, descriptor),
      ...(entity ? { itemType: entity } : {}),
    };
    const slotItem = agentObj && 'item' in agentObj;
    // A dialog's own buttons (confirm, cancel, close) are in the dialog.
    if (descriptor.container?.kind === 'dialog') {
      const own = this.dialogStep(el, out, decl, ctx);
      if (own) reach = [...reach, own];
    }

    // What it shows: bound, it names what the page reports. One that only
    // shows facts is not a control; a control or a composite that also reports
    // what it shows (a card bound to open, a list) goes on to its controls.
    if (descriptor.display) {
      this.display(el, descriptor, agentObj, at, tag, siteOf, reach, out, this.scopeOf(decl, ctx));
      if (onlyDisplay) return;
    }

    // The control itself.
    if (descriptor.kind) {
      const interactive =
        descriptor.callbacks.length === 0 || descriptor.callbacks.some(cb => hasJsxAttribute(el, cb));
      if (!agentObj) {
        if (interactive) out.unbound.push({ ...at, message: `<${tag}> has no agent binding` });
      } else if (!('nonAgent' in agentObj)) {
        const binding = this.binding(agentObj, at, tag, out);
        if (binding) {
          for (const cb of descriptor.callbacks) {
            for (const r of resolved(asExpr(jsxAttribute(el, cb)))) for (const c of this.appCallees(r.expr)) out.boundCallees.add(c);
          }
          out.controls.push({
            ...base,
            ...this.fieldGuidance(el, descriptor.kind),
            site: siteOf(),
            binding,
            kind: descriptor.kind,
            title: binding.title ?? this.title(el, descriptor),
            itemized: 'item' in agentObj || !!descriptor.rows,
            reach,
            callbacks: descriptor.callbacks.flatMap(cb => resolved(asExpr(jsxAttribute(el, cb)))),
          });
          this.checkRow(itemized, 'item' in agentObj || !!descriptor.rows, at, binding.id, out);
        }
      } else if (typeof agentObj.nonAgent !== 'string' || !agentObj.nonAgent.trim()) {
        out.errors.push({
          ...at,
          message: `<${tag} agent={{ nonAgent }}> needs the reason it is not for the assistant`,
        });
      } else {
        this.noteNonAgent(agentObj.nonAgent, el);
        if (interactive) {
          out.nonAgentControls.push({
            ...at,
            reason: agentObj.nonAgent.trim(),
            callees: [
              ...new Set(
                descriptor.callbacks.flatMap(cb => resolved(asExpr(jsxAttribute(el, cb))).flatMap(r => this.appCallees(r.expr))),
              ),
            ].sort(),
          });
        }
      }
    }

    // A composite's slots.
    for (const [slot, { kind, callback, rows, defaults, schemaProps: slotSources }] of Object.entries(descriptor.slots ?? {})) {
      // The prop that makes the slot interactive: a callback, or a flag (a table's bare `sortable`).
      // A slot with no such prop is always interactive.
      const attr = callback ? jsxAttribute(el, callback) : true;
      if (attr === undefined) continue;
      const cbExpr = asExpr(attr);
      const slotValue = agentObj?.[slot];
      // An EmptyState's `action` is an object whose own `agent` binds it.
      // It may differ by state (`cond ? { label, onClick } : undefined`): each object is bound.
      const objects = cbExpr ? objectsOf(cbExpr).filter(o => objectProperty(o, 'onClick')) : [];
      if (objects.length) {
        for (const o of objects)
          this.entry(o, kind, 'onClick', 'label', decl, component, reach, itemized, tag, base, out);
        continue;
      }
      if (slotValue === undefined) {
        out.unbound.push({
          ...at,
          message: callback
            ? `<${tag}> has ${callback} but no agent binding for "${slot}"`
            : `<${tag}> has no agent binding for "${slot}"`,
        });
        continue;
      }
      if (slotValue && typeof slotValue === 'object' && 'nonAgent' in slotValue) {
        this.noteNonAgent((slotValue as { nonAgent?: unknown }).nonAgent, el);
        continue;
      }
      const binding = this.binding(slotValue as Record<string, unknown>, at, `${tag} ${slot}`, out);
      if (!binding) continue;
      const titleFromEl = this.title(el, descriptor);
      out.controls.push({
        ...base,
        ...(defaults || slotSources ? { schemaProps: this.schemaProps(el, descriptor, defaults, slotSources) } : {}),
        site: siteOf(`:${slot}`),
        binding,
        kind,
        title: binding.title ?? `${humanizeId(slot)}${titleFromEl ? ` (${titleFromEl})` : ''}`,
        itemized: !!slotItem || !!rows,
        reach,
        callbacks: cbExpr ? resolved(cbExpr) : [],
      });
      this.checkRow(itemized, !!slotItem || !!rows, at, binding.id, out);
    }

    // Entries of a toolbar, menu or selection bar.
    if (descriptor.entries) {
      const entriesExpr = asExpr(jsxAttribute(el, descriptor.entries.prop));
      const blind: ts.Node[] = [];
      const arr = this.arrayOf(entriesExpr, blind);
      for (const node of blind) {
        const nsf = node.getSourceFile();
        out.unbound.push({
          file: this.source.rel(nsf),
          line: nsf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
          message:
            `Entries of <${tag}>'s \`${descriptor.entries.prop}\` are built where the generator cannot read them ` +
            `(\`${node.getText().slice(0, 60)}\`): build them as an array literal, a .map, or pushes of object literals`,
        });
      }
      const menuStep: ReachStep | null =
        descriptor.entries.prop === 'items' && descriptor.kind === undefined && tag !== 'Toolbar'
          ? { kind: 'menu', title: this.title(el, descriptor) || tag }
          : null;
      for (const obj of arr) {
        this.entry(
          obj,
          descriptor.entries.kind,
          descriptor.entries.callback,
          descriptor.entries.titleKey,
          decl,
          component,
          menuStep ? [...reach, menuStep] : reach,
          itemized,
          tag,
          base,
          out,
        );
      }
    }
  }

  /**
   * A design-system display where a page uses it: the binding it reports
   * what it shows under, its own `agent`, or a composite's `slot` binding,
   * else the first of its `parts` the page bound; and its facts' labels, the
   * ones it always reports and those of its `itemsProp`.
   */
  private display(
    el: JsxOpening,
    descriptor: ControlDescriptor,
    agentObj: Record<string, unknown> | null,
    at: { file: string; line: number },
    tag: string,
    siteOf: (suffix?: string) => string,
    reach: (ReachStep | DialogStep)[],
    out: PageAnalysis,
    /** The props of the component it is used in, for a heading it is given (`label={title}`). */
    scope?: Scope,
  ): void {
    const display = descriptor.display!;
    if (!agentObj || 'nonAgent' in agentObj) return;
    let value: Record<string, unknown> | null = agentObj;
    let part: string | undefined;
    if (display.slot !== undefined || display.parts?.length) {
      value = null;
      for (const key of [display.slot, ...(display.parts ?? [])]) {
        if (key === undefined) continue;
        const v = agentObj[key];
        if (!v || typeof v !== 'object') continue;
        // A `nonAgent` slot keeps what it shows out on purpose; a `nonAgent` part is passed over.
        if ('nonAgent' in v) {
          if (key === display.slot) return;
          continue;
        }
        value = v as Record<string, unknown>;
        part = key;
        break;
      }
      if (!value) return;
    }
    const binding = this.binding(value, at, part ? `${tag} ${part}` : tag, out);
    if (!binding) return;
    // Its facts' labels, read as a menu's entries are: literals, spreads, conditionals, a .map.
    const { itemsProp, labelKey } = display;
    const listed =
      itemsProp && labelKey
        ? this.arrayOf(asExpr(jsxAttribute(el, itemsProp)), []).flatMap(o => {
            const label = evaluate(this.source.checker, objectProperty(o, labelKey));
            return typeof label === 'string' ? [label] : [];
          })
        : [];
    out.displays.push({
      // A part's facts are under the part's own binding: the same site.
      site: siteOf(part ? `:${part}` : ''),
      binding,
      title: binding.title ?? this.title(el, descriptor, scope),
      labels: [...new Set([...(display.labels ?? []), ...listed])],
      reach,
      declaredIn: at.file,
      line: at.line,
    });
  }

  private entry(
    obj: ts.ObjectLiteralExpression,
    kind: AnyControlKind,
    callback: string,
    titleKey: string,
    _decl: ts.Node,
    component: string,
    reach: (ReachStep | DialogStep)[],
    itemized: boolean,
    tag: string,
    base: {
      declaredIn: string;
      line: number;
      owner: ts.Node;
      schemaProps: SchemaProps;
      components: readonly string[];
      itemType?: string;
    },
    out: PageAnalysis,
  ): void {
    const cb = objectProperty(obj, callback);
    const agentExpr = objectProperty(obj, 'agent');
    const sf = obj.getSourceFile();
    const here = {
      file: this.source.rel(sf),
      line: sf.getLineAndCharacterOfPosition(obj.getStart()).line + 1,
    };
    if (!agentExpr) {
      if (cb)
        out.unbound.push({ ...here, message: `An entry of <${tag}> has ${callback} but no agent binding` });
      return;
    }
    const agent = evaluate(this.source.checker, agentExpr);
    if (agent === UNKNOWN || !agent || typeof agent !== 'object') {
      out.errors.push({
        ...here,
        message: `An entry's agent binding in <${tag}> must be readable at build time`,
      });
      return;
    }
    if ('nonAgent' in (agent as object)) {
      this.noteNonAgent((agent as { nonAgent?: unknown }).nonAgent, obj);
      return;
    }
    const binding = this.binding(agent as Record<string, unknown>, here, tag, out);
    if (!binding) return;
    const title = evaluate(this.source.checker, objectProperty(obj, titleKey));
    out.controls.push({
      ...base,
      component,
      declaredIn: here.file,
      line: here.line,
      site: `${here.file}:${obj.pos}`,
      binding,
      kind,
      title: binding.title ?? (typeof title === 'string' && title.trim() ? title : humanizeId(binding.id)),
      itemized: 'item' in (agent as object),
      reach,
      callbacks: cb ? [{ expr: cb, owner: base.owner }] : [],
    });
    this.checkRow(itemized || this.rowEntries.has(obj), 'item' in (agent as object), here, binding.id, out);
  }

  private checkRow(
    rendered: boolean,
    hasItem: boolean,
    at: { file: string; line: number },
    id: string,
    out: PageAnalysis,
  ) {
    if (rendered && !hasItem) {
      out.errors.push({
        ...at,
        message: `"${id}" is rendered once per row, so its binding needs \`item\` naming the row`,
      });
    }
  }

  private binding(
    value: Record<string, unknown>,
    at: { file: string; line: number },
    tag: string,
    out: PageAnalysis,
  ): AgentBinding | null {
    const { id, description, title, effect, rowEffects, destructive, confirm, capability, task, parameter } = value;
    if (typeof id !== 'string' || typeof description !== 'string' || !description.trim()) {
      out.errors.push({ ...at, message: `<${tag}>'s binding needs a literal \`id\` and \`description\`` });
      return null;
    }
    if (title !== undefined && typeof title !== 'string') {
      out.errors.push({ ...at, message: `"${id}": \`title\` must be a literal` });
      return null;
    }
    for (const [key, v] of [['capability', capability], ['task', task], ['parameter', parameter]] as const) {
      if (v !== undefined && (typeof v !== 'string' || !v.trim())) {
        out.errors.push({ ...at, message: `"${id}": \`${key}\` must be a literal naming the engine catalog's ${key}` });
        return null;
      }
    }
    for (const [key, v] of [['task', task], ['parameter', parameter]] as const) {
      if (v !== undefined && capability === undefined) {
        out.errors.push({ ...at, message: `"${id}": \`${key}\` names a ${key === 'task' ? 'task' : 'setting'} of a capability: give its \`capability\` too` });
        return null;
      }
    }
    if (
      effect !== undefined &&
      (effect === UNKNOWN || (typeof effect !== 'string' && typeof effect !== 'object'))
    ) {
      out.errors.push({ ...at, message: `"${id}": \`effect\` must be a literal` });
      return null;
    }
    if (
      rowEffects !== undefined &&
      (rowEffects === UNKNOWN ||
        typeof rowEffects !== 'object' ||
        rowEffects === null ||
        Object.values(rowEffects).some(e => e === UNKNOWN || (typeof e !== 'string' && typeof e !== 'object')))
    ) {
      out.errors.push({ ...at, message: `"${id}": \`rowEffects\` must be a literal object of literal effects` });
      return null;
    }
    return {
      id,
      description: description.trim(),
      ...(typeof title === 'string' ? { title } : {}),
      ...(effect !== undefined ? { effect: effect as ActionEffect } : {}),
      ...(rowEffects !== undefined ? { rowEffects: rowEffects as Record<string, ActionEffect> } : {}),
      ...(destructive === true ? { destructive: true } : {}),
      ...(confirm === true ? { confirm: true } : {}),
      ...(typeof capability === 'string' ? { capability } : {}),
      ...(typeof task === 'string' ? { task } : {}),
      ...(typeof parameter === 'string' ? { parameter } : {}),
    };
  }

  private title(el: JsxOpening, descriptor: ControlDescriptor, scope?: Scope): string {
    for (const prop of descriptor.titleProps) {
      if (prop === 'children') {
        const parent = ts.isJsxOpeningElement(el) ? el.parent : null;
        const text = parent ? jsxText(this.source.checker, parent) : '';
        if (text) return text;
        continue;
      }
      const v = evaluate(this.source.checker, asExpr(jsxAttribute(el, prop)), 0, scope);
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  }

  private options(
    el: JsxOpening,
    descriptor: ControlDescriptor,
  ): ControlOption[] {
    const tier2 = this.tier2Of.get(descriptor);
    if (tier2) return this.tier2Options(el, descriptor, tier2.mapping, tier2.info);
    if (!descriptor.options) return [];
    const v = evaluate(this.source.checker, asExpr(jsxAttribute(el, descriptor.options.prop)));
    if (!Array.isArray(v)) return [];
    const source = descriptor.options;
    const out: ControlOption[] = [];
    for (const o of v) {
      if (!o || typeof o !== 'object') return [];
      const rec = o as Record<string, unknown>;
      const value = rec[source.value];
      const title = rec[source.title];
      const description = source.description ? rec[source.description] : undefined;
      if ((typeof value !== 'string' && typeof value !== 'number') || typeof title !== 'string') return [];
      out.push({
        value,
        title,
        ...(typeof description === 'string' && description.trim() ? { description } : {}),
        ...(rec.disabled === true ? { disabled: true } : {}),
      });
    }
    return out;
  }

  /**
   * A control's `hint`, and a text field's `placeholder`, when each is a
   * literal or a constant: the words the person reads beside the field. A
   * value only known at run time (a count, a prop) is left out, so the output
   * is the same on every build.
   */
  private fieldGuidance(el: JsxOpening, kind: AnyControlKind): { hint?: string; placeholder?: string } {
    const text = (prop: string): string | undefined => {
      const attr = jsxAttribute(el, prop);
      if (attr === undefined || attr === true) return undefined;
      const v = evaluate(this.source.checker, attr);
      return typeof v === 'string' && v.trim() ? v.trim() : undefined;
    };
    const hint = text('hint');
    const placeholder = kind === 'text' ? text('placeholder') : undefined;
    return { ...(hint ? { hint } : {}), ...(placeholder ? { placeholder } : {}) };
  }

  /**
   * The props a control's schema is derived from where the page uses it: the descriptor's defaults
   * and a slot's, then each source prop the element sets (the component's, then a slot's own, which
   * win: an upload zone's `multiple` is its choose slot's).
   */
  private schemaProps(
    el: JsxOpening,
    descriptor: ControlDescriptor,
    slotDefaults?: Readonly<SchemaProps>,
    slotSources?: Readonly<SchemaPropSources>,
  ): SchemaProps {
    const props: Record<string, unknown> = { ...(descriptor.defaults ?? {}), ...(slotDefaults ?? {}) };
    for (const [key, prop] of [...Object.entries(descriptor.schemaProps ?? {}), ...Object.entries(slotSources ?? {})]) {
      const attr = jsxAttribute(el, prop as string);
      if (attr === undefined) continue;
      const v = attr === true ? true : evaluate(this.source.checker, attr);
      if (v === UNKNOWN) continue;
      props[key] = v;
    }
    const options = this.options(el, descriptor);
    if (options.length) props.options = options;
    return props as SchemaProps;
  }

  /**
   * The object literals of an array prop: a literal, a constant, a
   * `useMemo(() => [...])`, a `.map`/`.flatMap` per row, or an array built with
   * `push` (in a loop, entries per row). What it cannot read — a prop passed
   * from elsewhere, a call, a push of something unknown — goes in `blind`, so
   * entries the PA would never see are reported rather than silently missing.
   */
  private arrayOf(expr: ts.Expression | undefined, blind: ts.Node[], depth = 0): ts.ObjectLiteralExpression[] {
    if (!expr) return [];
    if (depth > 4) {
      blind.push(expr);
      return [];
    }
    const e = unwrap(expr);
    if (ts.isArrayLiteralExpression(e)) {
      return e.elements.flatMap(el => this.arrayElement(el, blind, depth));
    }
    // `items.map(i => ({ …, agent }))` and `groups.flatMap(g => [...])`: entries made per row.
    if (
      ts.isCallExpression(e) &&
      ts.isPropertyAccessExpression(e.expression) &&
      ITERATORS.has(e.expression.name.text)
    ) {
      const fn = e.arguments[0] && unwrap(e.arguments[0]);
      if (fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) {
        const body = ts.isBlock(fn.body)
          ? fn.body.statements.find(ts.isReturnStatement)?.expression
          : fn.body;
        if (!body) return [];
        const inner = unwrap(body);
        const objects = ts.isObjectLiteralExpression(inner) ? [inner] : this.arrayOf(inner, blind, depth + 1);
        for (const o of objects) this.rowEntries.add(o);
        return objects;
      }
    }
    if (ts.isConditionalExpression(e))
      return [...this.arrayOf(e.whenTrue, blind, depth + 1), ...this.arrayOf(e.whenFalse, blind, depth + 1)];
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
      return this.arrayOf(e.right, blind, depth + 1);
    if (ts.isIdentifier(e)) {
      const symbol = this.source.checker.getSymbolAtLocation(e);
      const decl = symbol?.valueDeclaration;
      if (decl && ts.isVariableDeclaration(decl) && decl.initializer && symbol) {
        return [...this.arrayOf(decl.initializer, blind, depth + 1), ...this.pushed(decl, symbol, blind, depth)];
      }
      blind.push(e);
      return [];
    }
    if (ts.isCallExpression(e) && /^(useMemo|useCallback)$/.test(e.expression.getText())) {
      const fn = e.arguments[0] && unwrap(e.arguments[0]);
      if (fn && ts.isArrowFunction(fn)) {
        if (!ts.isBlock(fn.body)) return this.arrayOf(fn.body, blind, depth + 1);
        const ret = fn.body.statements.find(ts.isReturnStatement);
        return this.arrayOf(ret?.expression, blind, depth + 1);
      }
    }
    blind.push(e);
    return [];
  }

  /** One element of an array literal, or of a `push`: an entry, or entries spread into it. */
  private arrayElement(el: ts.Expression, blind: ts.Node[], depth: number): ts.ObjectLiteralExpression[] {
    const x = unwrap(ts.isSpreadElement(el) ? el.expression : el);
    if (ts.isObjectLiteralExpression(x)) return [x];
    if (ts.isConditionalExpression(x))
      return [...this.arrayOf(x.whenTrue, blind, depth + 1), ...this.arrayOf(x.whenFalse, blind, depth + 1)];
    if (ts.isArrayLiteralExpression(x) || ts.isIdentifier(x) || ts.isCallExpression(x))
      return this.arrayOf(x, blind, depth + 1);
    // A divider or a separator string is not an entry; anything else is unread.
    if (!ts.isStringLiteral(x) && x.kind !== ts.SyntaxKind.NullKeyword && x.kind !== ts.SyntaxKind.FalseKeyword)
      blind.push(x);
    return [];
  }

  /**
   * The entries `push`ed onto an array declared in the same function: each
   * call `name.push(...)` whose receiver is this declaration. A push inside a
   * loop, or inside a callback such as `forEach`, makes entries per row.
   */
  private pushed(
    decl: ts.VariableDeclaration,
    symbol: ts.Symbol,
    blind: ts.Node[],
    depth: number,
  ): ts.ObjectLiteralExpression[] {
    const scope = enclosingScope(decl);
    if (!scope) return [];
    const out: ts.ObjectLiteralExpression[] = [];
    const visit = (n: ts.Node): void => {
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === 'push' &&
        ts.isIdentifier(n.expression.expression) &&
        this.source.checker.getSymbolAtLocation(n.expression.expression) === symbol
      ) {
        const perRow = repeats(n, scope);
        for (const arg of n.arguments) {
          const objects = this.arrayElement(arg, blind, depth + 1);
          if (perRow) for (const o of objects) this.rowEntries.add(o);
          out.push(...objects);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(scope);
    return out;
  }

  // ─── Dialog openers ────────────────────────────────────────────────────────

  /**
   * Each dialog's openers: the bound controls whose callback — directly or
   * through a function of the same component — calls the setter of the state
   * the dialog's `open` reads, with something other than false or null; and
   * any control whose binding declares `effect: { kind: 'open', container }`.
   */
  private resolveOpeners(out: PageAnalysis): void {
    for (const dialog of out.dialogs) {
      const openers = new Set<string>();
      for (const c of out.controls) {
        const effect = c.binding.effect;
        if (
          effect &&
          typeof effect === 'object' &&
          effect.kind === 'open' &&
          dialog.binding &&
          effect.container === dialog.binding
        ) {
          openers.add(c.binding.id);
        }
      }
      if (dialog.setters?.length && dialog.owner) {
        const setters = new Set(dialog.setters);
        const localFns = openerFunctions(dialog.owner, setters);
        for (const c of out.controls) {
          if (c.reach.includes(dialog)) continue;
          if (c.callbacks.some(cb => cb.owner === dialog.owner && callsSetter(cb.expr, setters, localFns))) {
            openers.add(c.binding.id);
          }
        }
      }
      dialog.openedBy = [...openers].sort();
    }
  }

  /**
   * A destructive step runs only on the person's approval of that call
   *, so the control that only opens the dialog where it is
   * confirmed must not be destructive too: the person would approve opening a
   * dialog, then approve the step itself. A control that does something of
   * its own before the dialog shows is approved for that, and is left alone.
   */
  private checkApprovedOnce(out: PageAnalysis): void {
    for (const dialog of out.dialogs) {
      const step = out.controls.find(c => c.binding.destructive && c.reach.includes(dialog));
      if (!step) continue;
      for (const opener of out.controls) {
        if (!opener.binding.destructive || !dialog.openedBy.includes(opener.binding.id) || opener.reach.includes(dialog)) continue;
        // A control that does something itself (rotates a key, then shows the new
        // one in a dialog) is approved for that; only one that just opens is not.
        const effect = opener.binding.effect;
        if (effect !== undefined && effectKind(effect) !== 'open') continue;
        out.errors.push({
          file: opener.declaredIn,
          line: opener.line,
          message:
            `"${opener.binding.id}" opens the "${dialog.title}" dialog, where "${step.binding.id}" is the destructive step: ` +
            `the person approves that one, so "${opener.binding.id}" is not destructive itself. Remove its \`destructive\``,
        });
      }
    }
  }
}

function asExpr(v: ts.Expression | true | undefined): ts.Expression | undefined {
  return v === true ? undefined : v;
}

/**
 * The bindings an `agent` expression can be, each where it is written: both
 * branches of a conditional, the right of `&&`, either side of `??` and `||`
 * (`active ? agent : undefined`, `own ?? scope`).
 */
function bindingCandidates(expr: ts.Expression): ts.Expression[] {
  const e = unwrap(expr);
  if (ts.isConditionalExpression(e)) return [...bindingCandidates(e.whenTrue), ...bindingCandidates(e.whenFalse)];
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return bindingCandidates(e.right);
    if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken)
      return [...bindingCandidates(e.left), ...bindingCandidates(e.right)];
  }
  return [e];
}

/** The object literals an expression can be: through conditionals and `&&`. */
function objectsOf(expr: ts.Expression): ts.ObjectLiteralExpression[] {
  const e = unwrap(expr);
  if (ts.isObjectLiteralExpression(e)) return [e];
  if (ts.isConditionalExpression(e)) return [...objectsOf(e.whenTrue), ...objectsOf(e.whenFalse)];
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
    return objectsOf(e.right);
  return [];
}

/** The state a condition waits for: `x`, `!!x`, `x != null`, joined by `&&`. Comparisons with literals are tabs, not state. */
function gateIdentifiers(condition: ts.Expression): ts.Identifier[] {
  const e = unwrap(condition);
  if (ts.isIdentifier(e)) return [e];
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = unwrap(e.operand);
    if (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.ExclamationToken) {
      return gateIdentifiers(inner.operand);
    }
    return [];
  }
  if (ts.isBinaryExpression(e)) {
    if (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return [...gateIdentifiers(e.left), ...gateIdentifiers(e.right)];
    }
    const notNull =
      (e.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken ||
        e.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken) &&
      (e.right.kind === ts.SyntaxKind.NullKeyword || e.right.getText() === 'undefined');
    const left = unwrap(e.left);
    if (notNull && ts.isIdentifier(left)) return [left];
  }
  return [];
}

/** The first component (capitalized JSX tag) a branch renders. */
function firstComponentTag(node: ts.Node): string | null {
  let found: string | null = null;
  const visit = (n: ts.Node) => {
    if (found) return;
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^[A-Z]/.test(n.tagName.getText())) {
      found = n.tagName.getText();
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

/** An element's text, its nested elements' included (`<Item><ItemText>Cash</ItemText></Item>`). */
function deepText(checker: ts.TypeChecker, node: ts.Node): string {
  const parts = [jsxText(checker, node)];
  if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
    for (const child of node.children) if (ts.isJsxElement(child) || ts.isJsxFragment(child)) parts.push(deepText(checker, child));
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** `VoiceDetailPanel` → `Voice Detail Panel`. */
function words(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
}

function identifiers(expr: ts.Expression): string[] {
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n))
      out.push(n.text);
    ts.forEachChild(n, visit);
  };
  visit(expr);
  return [...new Set(out)];
}

const CLOSING = new Set(['false', 'null', 'undefined']);

function callsSetter(node: ts.Node, setters: ReadonlySet<string>, localFns: ReadonlySet<string>): boolean {
  let found = false;
  const visit = (n: ts.Node) => {
    if (found) return;
    if (ts.isCallExpression(n)) {
      const callee = n.expression.getText();
      const arg = n.arguments[0]?.getText();
      if (setters.has(callee) && arg !== undefined && !CLOSING.has(arg)) found = true;
      if (localFns.has(callee)) found = true;
    }
    if (ts.isIdentifier(n) && localFns.has(n.text)) found = true;
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

/** Functions declared in a component whose body opens the dialog: `const openCreate = () => setOpen(true)`. */
function openerFunctions(owner: ts.Node, setters: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      const init = unwrap(n.initializer);
      const fn =
        ts.isArrowFunction(init) || ts.isFunctionExpression(init)
          ? init
          : ts.isCallExpression(init) && init.expression.getText() === 'useCallback'
            ? init.arguments[0]
            : undefined;
      if (fn && callsSetter(fn, setters, new Set())) out.add(n.name.text);
    }
    if (ts.isFunctionDeclaration(n) && n.name && n.body && callsSetter(n.body, setters, new Set()))
      out.add(n.name.text);
    ts.forEachChild(n, visit);
  };
  visit(owner);
  return out;
}

/** The first paragraph of a component's doc comment, on one line; null without one. */
export function componentDoc(decl: ts.Node): string | null {
  // A component declared as a variable keeps its comment on the statement.
  const holder =
    ts.isVariableDeclaration(decl) && ts.isVariableDeclarationList(decl.parent) && ts.isVariableStatement(decl.parent.parent)
      ? decl.parent.parent
      : decl;
  for (const doc of ts.getJSDocCommentsAndTags(holder)) {
    if (!ts.isJSDoc(doc)) continue;
    const text = ts.getTextOfJSDocComment(doc.comment)?.trim();
    if (!text) continue;
    return text.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
  }
  return null;
}

/** The JSDoc tag a page's component declares its description for the assistant with. */
export const AGENT_DESCRIPTION_TAG = 'agentDescription';

/** The JSDoc tag a page's or a frame's component declares its title with. */
export const AGENT_TITLE_TAG = 'agentTitle';

/**
 * A tag of the doc comment on a page's component (`@agentDescription`,
 * `@agentTitle`): its text, whitespace folded to single spaces, or null when
 * the tag is empty. Null when the component's doc comment has no such tag.
 */
export function componentDocTag(decl: ts.Node, name: string): { text: string | null; tag: ts.JSDocTag } | null {
  // A component declared as a variable keeps its comment on the statement.
  const holder =
    ts.isVariableDeclaration(decl) && ts.isVariableDeclarationList(decl.parent) && ts.isVariableStatement(decl.parent.parent)
      ? decl.parent.parent
      : decl;
  for (const doc of ts.getJSDocCommentsAndTags(holder)) {
    if (!ts.isJSDoc(doc)) continue;
    const tag = doc.tags?.find(t => t.tagName.text === name);
    if (!tag) continue;
    const text = (ts.getTextOfJSDocComment(tag.comment) ?? '').replace(/\s+/g, ' ').trim();
    return { text: text || null, tag };
  }
  return null;
}

/** Literal routes a callback navigates to: `navigate('/voices/create')`. */
export function navigateTargets(nodes: readonly ts.Node[]): string[] {
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && /(^|\.)navigate$/.test(n.expression.getText())) {
      const arg = n.arguments[0];
      if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) out.push(arg.text);
    }
    ts.forEachChild(n, visit);
  };
  nodes.forEach(visit);
  return [...new Set(out)];
}

/** The function or source file a declaration is in: where its pushes are. */
function enclosingScope(node: ts.Node): ts.Node | undefined {
  let n: ts.Node | undefined = node.parent;
  while (n && !ts.isFunctionLike(n) && !ts.isSourceFile(n)) n = n.parent;
  return n;
}

/** Whether a call runs once per row: inside a loop, or a callback, below `scope`. */
function repeats(node: ts.Node, scope: ts.Node): boolean {
  for (let n = node.parent; n && n !== scope; n = n.parent) {
    if (
      ts.isForStatement(n) ||
      ts.isForOfStatement(n) ||
      ts.isForInStatement(n) ||
      ts.isWhileStatement(n) ||
      ts.isDoStatement(n) ||
      ts.isArrowFunction(n) ||
      ts.isFunctionExpression(n)
    )
      return true;
  }
  return false;
}

/** Where a value read from source holds something only running the app would know: `view.values[2].label`. */
function unknownPaths(value: unknown, path = ''): string[] {
  if (value === UNKNOWN) return [path || '(the whole declaration)'];
  if (Array.isArray(value)) return value.flatMap((v, i) => unknownPaths(v, `${path}[${i}]`));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => unknownPaths(v, path ? `${path}.${k}` : k));
  return [];
}
