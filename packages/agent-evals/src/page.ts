/**
 * The person's page, scripted: a fixture surface runtime that answers the
 * agent's page actions as the person's tab would.
 *
 * It is a real oui-spec surface runtime in index form, the tab's own, run in
 * the process. Its surfaces are the suite's (`page.surfaces`), or the
 * product's own: the controls of its generated manifest, registered with a
 * real binding registry and connected with `connectBindings`, as the product's
 * tab does, so the agent is offered exactly the actions, inputs and page state
 * the product's build declares. A router in memory holds where the page is.
 * Going to a page (`app.navigate`) is the bindings' own navigation surface,
 * the manifest's or, with none, one made from the fixture's routes, so an
 * address is checked as the product's runtime checks it; it mounts what is
 * there and unmounts what is not, and each turn is sent from wherever the
 * page then is.
 *
 * What the page shows and what its actions do is the fixture's. Nothing it
 * runs reaches the product: an action records that it ran, answers as the
 * fixture says, and changes what the fixture says it changes. A declared
 * action that `writes` puts what its input gives into its surface's state
 * once it succeeds, a list's row named as the product's page names it (by
 * key, else title), so the next observation shows what was typed or chosen.
 *
 * What a page shows that is not a control (its displays' facts, `shown`) and
 * the problems it shows are the fixture's too, registered with the binding
 * registry as the product's displays and page areas register them, so the
 * page state carries them in the runtime's own shape. A control bound to a
 * query parameter (`query`) shows the address's value, read with the page's
 * declared query (`readQuery`), and writes the value it is given back to the
 * address (`writeQuery`), as a page that keeps its filters in its address does.
 * A control whose value follows several parameters shows the value of the
 * first of its `shows` rules the address holds (a period shown `custom` while
 * the address holds `from` and `to` and no `period`), before its parameter's.
 *
 * Work an action starts that outlives its call (`job`) is the product's too:
 * the call answers started, with the job's id, and the action settles on the
 * job's outcome through the runtime's own polling of a job tracker
 * (`jobOutcomePolling`), which the fixture scripts. Requests arrive, and both
 * answers leave, on the tab's socket, in memory, as the product's tab sends
 * them, so the agent waits for the outcome as it does for the product's: in
 * the call, then with `ui_wait`.
 */
import { createSurfaceRuntime, defineSurface, type ActionHandlerResult, type MountedSurface } from 'oui-spec/core';
import type { JSONSchema, OUIActionRequest, OUIActionResult, OUIApprovalGrant } from 'oui-spec/spec';
import { createWebSocketTransport, type SocketLike } from 'oui-spec/transport';
import {
  createBindingRegistry,
  generatedNavigationSurface,
  isRoutePath,
  NAVIGATE_ACTION_ID,
  NAVIGATION_SURFACE_ID,
  navigationQueries,
  pageQueryOf,
  PROBLEMS_OBSERVATION_ID,
  PROBLEMS_SCHEMA,
  readQuery,
  createKnowledgeLookup,
  resolveKnowledge,
  rowValue,
  itemDueProblem,
  SHOWN_ROWS,
  toolName,
  writeQuery,
  type ControlHandle,
  type FactsHandle,
  type GeneratedKnowledge,
  type JsonSchema,
  type ManifestAction,
  type ManifestSurface,
  type OuiManifest,
  type PageQuery,
  type ProblemHandle,
  type RoomProblem,
  type RoomResult,
  type AgentItem,
  type ShownFacts,
} from '@ouispec/bindings';
import {
  connectBindings,
  DEFAULT_JOB_TIMEOUT_MS,
  jobOutcomePolling,
  PAGE_STATE_OBSERVATION_ID,
  startedAnswer,
  type AppNavigation,
  type JobOutcome,
  type JobTracker,
} from '@ouispec/bindings/oui';
import { CLIENT_KNOWLEDGE_KEY, CLIENT_SNAPSHOT_KEY, type UIActionChannel } from '@ouispec/agent-worker';
import type {
  AgentEvalAddressCondition,
  AgentEvalJob,
  AgentEvalPage,
  AgentEvalPageAction,
  AgentEvalPageControl,
  AgentEvalPageSurface,
  AgentEvalPageWrite,
  AgentEvalProblems,
  AgentEvalShown,
  AgentEvalShownQuery,
} from '@ouispec/contract';
import { holdsSubset } from './matchers.js';
import { describeRows, resolveRow, type EvalPageRow } from './rows.js';

/** One action that ran on the page. */
export interface EvalPageRun {
  /** Its name in the page's index: what `ui_act` names it. */
  action: string;
  /** Its id: the binding id of a product's control, the declared id of a fixture's action. */
  id: string;
  surface: string;
  input: Record<string, unknown>;
  /** Where the page was when it ran. */
  at: string;
}

/** The page a scenario's turns are sent from. */
export interface EvalPage {
  /** What answers the worker's page actions: the runtime, in the process. */
  readonly channel: UIActionChannel;
  /** Where the page is: its path, with any query string. */
  location(): string;
  /**
   * What a turn sent from the page now carries, as the person's tab sends it:
   * `currentPath`, the runtime's snapshot (`oui`) and, given the app's
   * knowledge, the knowledge for that page (`uiKnowledge`).
   */
  context(): Promise<Record<string, unknown>>;
  /** Every action that ran on the page, in order. */
  readonly ran: readonly EvalPageRun[];
  /**
   * The rows of the list a run addressed with its `item`, as the page showed
   * them when it ran: a list control's (`controls[].rows`, a model's), or the
   * list a declared action `writes` to. Undefined for any other run.
   */
  rowsOf(run: EvalPageRun): readonly EvalPageRow[] | undefined;
  /** Every request the worker sent it, the runtime's own (`oui.describe`, `oui.read`) included. */
  readonly requests: readonly OUIActionRequest[];
  /** The person approved a request on its card: the page will run it (oui-spec §7.3.12). */
  grant(grant: OUIApprovalGrant): void;
  close(): void;
}

/**
 * One of the product's controls as a page model shows it now: its value,
 * its live schema, whether it can be used, its rows. What it does when it
 * runs is the model's (`EvalPageModel.run`).
 */
export type EvalPageModelControl = Pick<AgentEvalPageControl, 'value' | 'title' | 'valueSchema' | 'disabled' | 'rows'>;

/** What a page model shows with the page where it is: the product's controls by binding id, its displays and its problems. */
export interface EvalPageModelView {
  controls?: Readonly<Record<string, EvalPageModelControl>>;
  /** Displays' facts, shown while the model shows them (their `routes` and `query` are not read). */
  shown?: readonly Omit<AgentEvalShown, 'routes' | 'query'>[];
  /** Problems its areas show, shown while the model shows them (their `routes` and `query` are not read). */
  problems?: readonly Omit<AgentEvalProblems, 'routes' | 'query'>[];
}

/** One of a model's controls ran: its binding id, its input (a list's names its row as `item`), and where the page was. */
export interface EvalPageModelRun {
  control: string;
  input: Readonly<Record<string, unknown>>;
  at: string;
}

/** What the run answers (default: it succeeds, returning nothing), and the address the page goes to once it has run. */
export interface EvalPageModelOutcome {
  result?: { success: boolean; data?: unknown; error?: string };
  navigate?: string;
}

/**
 * A part of the page rendered in code, from its own state, as the product's
 * component renders it: what it shows where the page is (`render`, read
 * again after each of its controls runs and whenever the page goes to
 * another address), and what each of its controls does (`run`). A form asked
 * one step at a time is one: only the step's own field is shown, its Next
 * is offered once the step is answered, and its last button once every
 * required step is.
 */
export interface EvalPageModel {
  /**
   * Every control it renders, shown now or not (a form's Send before its last
   * step): `allControls` leaves them to it, and a fixture may not name them in
   * `controls`. Default: only what it shows now is its own.
   */
  readonly owns?: readonly string[];
  /** What it shows with the page at `at` (its path and query string); null where it shows nothing. */
  render(at: string): EvalPageModelView | null;
  /** One of its controls ran: change its state, and say what the run answers and where the page goes. */
  run(run: EvalPageModelRun): EvalPageModelOutcome | void;
}

/**
 * Makes a page's model from the data a fixture gives it (`page.models[name]`):
 * one per page, so each case starts afresh.
 */
export interface EvalPageModelFactory {
  (data: Readonly<Record<string, unknown>>): EvalPageModel;
  /**
   * What the model renders from beyond the fixture's data (the product's own
   * declarations it reads: a form's questions, a list's options), as JSON.
   * It goes into each recording's fingerprint with the model's name, so a
   * recording made before those declarations changed replays as stale
   * instead of answering a page no longer shown.
   */
  identity?: unknown;
}

/** The product's generated files a page can be built from. */
export interface EvalPageSource {
  /** The product's generated manifest (`oui-manifest.json`): what a fixture's `controls` name. */
  manifest?: OuiManifest;
  /** The product's generated knowledge (`oui-knowledge.json`): each turn carries it for the page it is sent from. */
  knowledge?: GeneratedKnowledge;
  /**
   * The surfaces the app-wide search reads (`oui.find`), when `manifest` is kept to the pages a
   * suite mounts: every surface of the build, its actions with or without their inputs. With
   * `knowledge`, the page answers the search and the page guide as the product's tab does, over
   * this, or over `manifest` when it is not given.
   */
  search?: OuiManifest;
  /** The page models a fixture may name (`page.models`), by name. */
  models?: Readonly<Record<string, EvalPageModelFactory>>;
}

/** A fixture that cannot be built, with every reason. */
export class EvalPageError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`the page cannot be built:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'EvalPageError';
  }
}

const NOTHING: JSONSchema = { type: 'object', properties: {}, additionalProperties: false };
const pathOf = (address: string) => address.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
/** An address's query string, without its `?`. */
const searchOf = (address: string) => {
  const beforeHash = address.split('#')[0];
  const at = beforeHash.indexOf('?');
  return at === -1 ? '' : beforeHash.slice(at + 1);
};
/** The address with this query string in place of its own, its path and fragment kept. */
const withSearch = (address: string, search: string) => {
  const hashAt = address.indexOf('#');
  const hash = hashAt === -1 ? '' : address.slice(hashAt);
  return `${address.split(/[?#]/)[0]}${search ? `?${search}` : ''}${hash}`;
};

/** The schema of a declared surface's `state` when it shows facts: `shown`, indexed as a generated page's is. */
const SHOWN_STATE_SCHEMA = {
  type: 'object',
  properties: {
    shown: {
      type: 'array',
      description: 'What the page shows that is not an action, by display: its id, heading and facts, each as text by its label',
      items: { type: 'object' },
      'x-rows': { ...SHOWN_ROWS, index: [...SHOWN_ROWS.index] },
    },
  },
} as unknown as JSONSchema;

/** A display's entry as the page state reports it (`useAgentFacts`): each fact as text, an empty one left out. */
function shownFacts(entry: AgentEvalShown, title: string): ShownFacts {
  const facts: Record<string, string> = {};
  for (const [label, value] of Object.entries(entry.facts)) {
    const text = String(value);
    if (text !== '') facts[label] = text;
  }
  return { id: entry.id, title, facts, ...(entry.item ? { item: { ...entry.item } } : {}) };
}

/** A list control's row as the product's control registers it: its `item`, its due date included. */
function rowItem(row: NonNullable<AgentEvalPageControl['rows']>[number]): AgentItem {
  return {
    key: row.key,
    title: row.title,
    ...(row.description ? { description: row.description } : {}),
    ...(row.due ? { due: { at: row.due.at, overdue: row.due.overdue } } : {}),
  };
}

/**
 * Every row due date (`item.due` of a display, `due` of a list control's row) the contract does not take, each
 * named where it is (`shown[2].item.due.at`). A suite read from a file is held to the schema first; a fixture
 * built in code, and what a page model renders, are held here.
 */
function dueProblems(shown: readonly Pick<AgentEvalShown, 'item'>[] | undefined, controls: Readonly<Record<string, Pick<AgentEvalPageControl, 'rows'>>> | undefined, at: string): string[] {
  const problems: string[] = [];
  (shown ?? []).forEach((entry, i) => {
    if (entry.item?.due === undefined) return;
    const problem = itemDueProblem(entry.item.due, `${at}shown[${i}].item.due`);
    if (problem) problems.push(problem);
  });
  for (const [id, control] of Object.entries(controls ?? {})) {
    (control.rows ?? []).forEach((row, i) => {
      if (row.due === undefined) return;
      const problem = itemDueProblem(row.due, `${at}controls["${id}"].rows[${i}].due`);
      if (problem) problems.push(problem);
    });
  }
  return problems;
}

type Outcome = Pick<AgentEvalPageAction, 'result' | 'state' | 'changes' | 'navigate' | 'job'>;

/** What a call does: the first case whose `when` its input holds, else the action's own defaults. */
function outcomeOf(declared: Outcome & { cases?: ReadonlyArray<Outcome & { when?: Readonly<Record<string, unknown>> }> }, input: Record<string, unknown>): Outcome {
  const hit = declared.cases?.find((c) => c.when === undefined || holdsSubset(input, c.when));
  return hit ?? declared;
}

/** Whether a fixture's action or control starts a job: itself, or one of its cases. */
const startsJobs = (declared: { job?: AgentEvalJob; cases?: ReadonlyArray<{ job?: AgentEvalJob }> }): boolean =>
  !!declared.job || !!declared.cases?.some((c) => c.job);

/** What a call's data is beside a started job's status and id: an object's fields. */
const startedData = (data: unknown): Readonly<Record<string, unknown>> | undefined =>
  data !== null && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : undefined;

/** Whether an effect settles on a job's outcome (`job`, `transaction`), as the bindings decide it. */
const settles = (effect: unknown): boolean => {
  const kind = typeof effect === 'string' ? effect : (effect as { kind?: unknown } | null | undefined)?.kind;
  return kind === 'job' || kind === 'transaction';
};

/**
 * The product's job tracker, scripted: each job the page's actions started,
 * and its outcome once its `settlesAfterMs` have passed. A job started again
 * under the same id (a capture continued) starts over.
 */
function createFixtureJobs(): JobTracker & { start(job: AgentEvalJob): void } {
  const started = new Map<string, { at: number; job: AgentEvalJob }>();
  return {
    start(job) {
      started.set(job.jobId, { at: Date.now(), job });
    },
    track() {},
    outcome(jobId): JobOutcome | null {
      const run = started.get(jobId);
      if (!run?.job.outcome || Date.now() - run.at < (run.job.settlesAfterMs ?? 0)) return null;
      const { outcome } = run.job;
      // As the product's declared tracker reports it: the completion's result fields beside the job id.
      return outcome.status === 'complete'
        ? { status: 'complete', jobId, ...(outcome.result ?? {}) }
        : { status: 'failed', jobId, error: outcome.error };
    },
    forget(jobId) {
      started.delete(jobId);
    },
  };
}

/**
 * The tab's socket and the relay's end of it, in memory: what one emits, the
 * other's handlers receive, with its acknowledgment callback. The relay
 * acknowledges what the tab sends it as received, as the realtime service
 * acknowledges a tab's answer.
 */
function memorySocketPair(): { tab: SocketLike; relay: SocketLike } {
  type Handler = (...args: unknown[]) => void;
  const end = (deliver: (event: string, args: unknown[]) => void, acknowledges: boolean) => {
    const handlers = new Map<string, Set<Handler>>();
    const socket: SocketLike = {
      connected: true,
      emit: (event: string, ...args: unknown[]) => deliver(event, args),
      on: (event: string, handler: Handler) => {
        if (!handlers.has(event)) handlers.set(event, new Set());
        handlers.get(event)!.add(handler);
      },
      off: (event: string, handler: Handler) => void handlers.get(event)?.delete(handler),
      once: (event: string, handler: Handler) => {
        const once: Handler = (...args) => {
          handlers.get(event)?.delete(once);
          handler(...args);
        };
        socket.on(event, once);
      },
    };
    const receive = (event: string, args: unknown[]) => {
      for (const handler of [...(handlers.get(event) ?? [])]) handler(...args);
      const ack = args.at(-1);
      if (acknowledges && typeof ack === 'function') ack({ ok: true });
    };
    return { socket, receive };
  };
  // Each end delivers to the other, read when a message is sent.
  const tab = end((event, args) => relay.receive(event, args), false);
  const relay = end((event, args) => tab.receive(event, args), true);
  return { tab: tab.socket, relay: relay.socket };
}

const handlerResult = (result: Outcome['result']): ActionHandlerResult =>
  !result || result.success
    ? { success: true, ...(result?.data !== undefined ? { data: result.data } : {}) }
    : { success: false, error: { code: 'FAILED', message: result.error ?? 'It failed.' }, ...(result.data !== undefined ? { data: result.data } : {}) };

// ─── What a declared action changes in its surface's state (`changes`) ──────

const isPlainRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** What an item of a list is merged by: its `id`, else a row's `key`; none, and the list is replaced whole. */
function identityOf(item: unknown): string | undefined {
  if (!isPlainRecord(item)) return undefined;
  if (typeof item.id === 'string') return `id:${item.id}`;
  if (typeof item.key === 'string') return `key:${item.key}`;
  return undefined;
}

/**
 * `change` merged into `before`, as the person's page changes its state: an object field by field (a field given null
 * taken away); a list whose items all carry an identity, on both sides, item by item, a new item added at its end; any
 * other value, an empty list among them, replaces the one before. Copied along the way: the fixture's objects never
 * change.
 */
function mergeStateChanges(before: unknown, change: unknown): unknown {
  if (isPlainRecord(before) && isPlainRecord(change)) {
    const out: Record<string, unknown> = { ...before };
    for (const [key, value] of Object.entries(change)) {
      if (value === null) delete out[key];
      else out[key] = key in out ? mergeStateChanges(out[key], value) : value;
    }
    return out;
  }
  if (Array.isArray(before) && Array.isArray(change) && before.length > 0 && change.length > 0) {
    const ids = before.map(identityOf);
    const changed = change.map(identityOf);
    if (ids.every((id) => id !== undefined) && changed.every((id) => id !== undefined)) {
      const out = [...before];
      changed.forEach((id, i) => {
        const at = ids.indexOf(id);
        if (at >= 0) out[at] = mergeStateChanges(out[at], change[i]);
        else {
          out.push(change[i]);
          ids.push(id);
        }
      });
      return out;
    }
  }
  return change;
}

/** A surface's state once a run has left its `state` and made its `changes`. */
function leftBy(before: Readonly<Record<string, unknown>> | undefined, outcome: Outcome): Record<string, unknown> {
  const replaced = { ...before, ...(outcome.state ?? {}) };
  return outcome.changes ? (mergeStateChanges(replaced, outcome.changes) as Record<string, unknown>) : replaced;
}

// ─── What a declared action writes into its surface's state (`writes`) ───────

/** What is at `path` in a surface's state: each segment a whole key. */
function readAt(node: unknown, path: readonly string[]): unknown {
  let at = node;
  for (const key of path) {
    if (at === null || typeof at !== 'object' || Array.isArray(at)) return undefined;
    at = (at as Record<string, unknown>)[key];
  }
  return at;
}

/** The state with what is at `path` replaced by `update`'s answer, copied along the path: the fixture's own objects never change. */
function writeAt(node: unknown, path: readonly string[], update: (at: unknown) => unknown): unknown {
  if (path.length === 0) return update(node);
  const record = node !== null && typeof node === 'object' && !Array.isArray(node) ? (node as Record<string, unknown>) : {};
  return { ...record, [path[0]]: writeAt(record[path[0]], path.slice(1), update) };
}

/** A path as a message names it: `state › lists › line.text`. */
const pathText = (path: readonly string[]) => path.join(' › ');

/** A write's defaults filled in. */
const writeOf = (write: AgentEvalPageWrite) => ({
  to: write.to,
  value: write.value ?? 'value',
  item: write.item,
  field: write.field ?? 'value',
  ref: write.ref ?? 'key',
  title: write.title ?? 'title',
});

/** The rows a list write addresses, as the state holds them now: each one's key and title. */
function rowsAt(state: Readonly<Record<string, unknown>>, write: ReturnType<typeof writeOf>): EvalPageRow[] {
  const list = readAt(state, write.to);
  if (!Array.isArray(list)) return [];
  return list
    .filter((row): row is Record<string, unknown> => row !== null && typeof row === 'object')
    .map((row) => ({ key: String(rowValue(row, write.ref)), title: String(rowValue(row, write.title) ?? '') }));
}

const failed = (code: string, message: string): ActionHandlerResult => ({ success: false, error: { code, message } });

/**
 * A declared action's input with each row its writes name given by its key, as
 * a host resolves a name it is given for a row before the action runs, and the
 * rows `item` addresses. A name several rows share fails, listing them; one no
 * row has is left as given, for the write to refuse.
 */
function resolveWrittenRows(
  action: AgentEvalPageAction,
  state: Readonly<Record<string, unknown>>,
  input: Record<string, unknown>,
): { input: Record<string, unknown>; rows?: readonly EvalPageRow[] } | { error: ActionHandlerResult } {
  let resolved = input;
  let rows: readonly EvalPageRow[] | undefined;
  for (const write of (action.writes ?? []).map(writeOf)) {
    if (write.item === undefined) continue;
    const listed = rowsAt(state, write);
    if (write.item === 'item') rows ??= listed;
    const given = resolved[write.item];
    if (typeof given !== 'string') continue;
    const found = resolveRow(listed, given);
    if ('ambiguous' in found) return { error: failed('AMBIGUOUS_ITEM', `Several rows are called "${given}"; give the id instead: ${describeRows(found.ambiguous)}`) };
    if ('row' in found && found.row.key !== given) resolved = { ...resolved, [write.item]: found.row.key };
  }
  return { input: resolved, ...(rows ? { rows } : {}) };
}

/**
 * The surface's state once a run's writes are applied, or why they cannot be:
 * a row its input names that the list does not hold. A value the input leaves
 * out is not written.
 */
function applyWrites(
  action: AgentEvalPageAction,
  state: Record<string, unknown>,
  input: Readonly<Record<string, unknown>>,
): { state: Record<string, unknown> } | { error: ActionHandlerResult } {
  let next = state;
  for (const write of (action.writes ?? []).map(writeOf)) {
    if (!(write.value in input)) continue;
    const value = input[write.value];
    if (write.item === undefined) {
      next = writeAt(next, write.to, () => value) as Record<string, unknown>;
      continue;
    }
    const listed = rowsAt(next, write);
    const key = input[write.item];
    if (typeof key !== 'string' || !listed.some((r) => r.key === key)) {
      return { error: failed('ITEM_NOT_FOUND', `No row "${String(key)}" is on screen for ${action.title ?? action.id}. On screen: ${describeRows(listed)}`) };
    }
    next = writeAt(next, write.to, (list) =>
      (list as unknown[]).map((row) =>
        row !== null && typeof row === 'object' && String(rowValue(row, write.ref)) === key ? { ...(row as Record<string, unknown>), [write.field]: value } : row,
      ),
    ) as Record<string, unknown>;
  }
  return { state: next };
}

/** The manifest's surfaces mounted at `path`: every one whose routes match (a shell's, with none, everywhere), and of the pages only the router's pick. */
function manifestSurfacesAt(manifest: OuiManifest, path: string): ManifestSurface[] {
  const matching = manifest.surfaces.filter(
    (s) => s.kind !== 'navigation' && (s.routes.length === 0 ? s.kind !== 'page' : isRoutePath(s.routes, path)),
  );
  const pages = matching.filter((s) => s.kind === 'page');
  // A page whose route is the address itself wins over one whose route only matches it (`/dashboard/:tab`).
  const exact = pages.filter((s) => s.routes.some((r) => pathOf(r) === pathOf(path)));
  const page = exact.length > 0 ? exact : pages.slice(0, 1);
  return matching.filter((s) => s.kind !== 'page' || page.includes(s));
}

/** The query each page declares, as the manifest's `app.navigate` records it: the routes it is on, and the declaration `readQuery` takes. */
interface DeclaredQuery {
  routes: readonly string[];
  declaration: PageQuery;
}

/** The query the page at `address` declares: its own route's, an exact route before one that only matches it. */
function queryAt(queries: readonly DeclaredQuery[], address: string): PageQuery | null {
  const path = pathOf(address);
  const exact = queries.find((q) => q.routes.some((r) => pathOf(r) === path));
  return (exact ?? queries.find((q) => isRoutePath(q.routes, path)))?.declaration ?? null;
}

/** Whether the address holds each parameter: as the page's declaration reads it (its default included), else as written. */
function holdsQuery(want: AgentEvalShownQuery | undefined, address: string, declaration: PageQuery | null): boolean {
  if (!want) return true;
  const search = searchOf(address);
  const read = declaration ? (readQuery(declaration, search) as Record<string, unknown>) : null;
  const written = new URLSearchParams(search);
  return Object.entries(want).every(([name, expected]) => {
    const got = read && name in declaration! ? read[name] : (written.get(name) ?? undefined);
    const text = Array.isArray(got) ? got.join(',') : got === undefined || got === null ? undefined : String(got);
    return text === String(expected);
  });
}

/**
 * Whether the address holds a control's `shows` rule: it writes each of
 * `present` with a value, leaves out (or writes empty) each of `absent`, and
 * holds `equals` as a display's `query` is held.
 */
function holdsAddress(when: AgentEvalAddressCondition, address: string, declaration: PageQuery | null): boolean {
  const written = new URLSearchParams(searchOf(address));
  const writes = (name: string) => (written.get(name) ?? '') !== '';
  return (when.present ?? []).every(writes) && !(when.absent ?? []).some(writes) && holdsQuery(when.equals, address, declaration);
}

/** Every query parameter a `shows` rule names. */
const namedBy = (when: AgentEvalAddressCondition): string[] => [...new Set([...(when.present ?? []), ...(when.absent ?? []), ...Object.keys(when.equals ?? {})])];

/**
 * Build the page a fixture declares, on a real oui-spec runtime in index form.
 * Throws an `EvalPageError` naming every problem: a control the manifest does
 * not declare, `controls` with no manifest, two surfaces with one id, a
 * display the manifest does not record, a control bound to a query parameter
 * no page declares, a `shows` rule that reads one or can never hold.
 */
export function createFixturePage(fixture: AgentEvalPage, source: EvalPageSource = {}): EvalPage {
  const { manifest, knowledge } = source;
  const problems: string[] = [];
  if (fixture.controls && !manifest) problems.push('`controls` names the product’s controls, and the configuration gives no manifest (`page.manifest`)');
  // Each model the fixture names, made from its data: one per page, so a case starts with it fresh.
  const models: { name: string; model: EvalPageModel }[] = [];
  if (fixture.models && Object.keys(fixture.models).length > 0 && !manifest) {
    problems.push('`models` renders the product’s controls, and the configuration gives no manifest (`page.manifest`)');
  }
  for (const [name, data] of Object.entries(fixture.models ?? {})) {
    const factory = source.models?.[name];
    if (!factory) {
      const known = Object.keys(source.models ?? {});
      problems.push(`the configuration gives no page model "${name}" (\`page.models\`${known.length ? `: it gives ${known.join(', ')}` : ''})`);
      continue;
    }
    try {
      models.push({ name, model: factory(data) });
    } catch (err) {
      problems.push(`the page model "${name}" cannot be made from its data: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  problems.push(...dueProblems(fixture.shown, fixture.controls, ''));
  (fixture.surfaces ?? []).forEach((surface, i) => problems.push(...dueProblems(surface.shown, undefined, `surfaces[${i}] (${surface.id}).`)));
  if (fixture.shown && !manifest) problems.push('`shown` is what the product’s pages show, and the configuration gives no manifest (`page.manifest`): a declared surface shows its own (`surfaces[].shown`)');
  const controlActions = new Map<string, { surface: ManifestSurface; action: ManifestAction }>();
  for (const surface of manifest?.surfaces ?? []) {
    for (const action of surface.actions) if (action.source === 'control') controlActions.set(action.id, { surface, action });
  }
  if (manifest) {
    for (const [id, spec] of Object.entries(fixture.controls ?? {})) {
      const declared = controlActions.get(id);
      if (!declared) problems.push(`the manifest declares no control "${id}"`);
      // Only a binding that declares a job settles on one; any other reports its run done at once.
      else if (startsJobs(spec) && !settles(declared.action.effect)) {
        problems.push(`the control "${id}" starts a job, and its binding’s effect is not \`job\` or \`transaction\``);
      }
    }
  }
  for (const surface of fixture.surfaces ?? []) {
    for (const action of surface.actions) {
      if (startsJobs(action) && !settles(action.effect)) {
        problems.push(`the action "${action.id}" of "${surface.id}" starts a job, and its effect is not \`job\` or \`transaction\``);
      }
      // A list's rows are written where the page shows them when it opens.
      for (const write of action.writes ?? []) {
        if (write.item !== undefined && !Array.isArray(readAt(surface.state ?? {}, write.to))) {
          problems.push(`the action "${action.id}" of "${surface.id}" writes rows of ${pathText(write.to)}, and its surface’s \`state\` holds no list there`);
        }
      }
    }
  }
  const surfaceIds = new Set<string>();
  for (const s of fixture.surfaces ?? []) {
    if (surfaceIds.has(s.id)) problems.push(`two surfaces are "${s.id}"`);
    surfaceIds.add(s.id);
    if (manifest?.surfaces.some((m) => m.id === s.id)) problems.push(`the surface "${s.id}" is also one of the manifest’s`);
  }

  // The displays the manifest records (a manifest generated before 0.10 records none, and is not held to it).
  const displays = new Map<string, { title: string; surfaces: Set<string> }>();
  for (const surface of manifest?.surfaces ?? []) {
    for (const display of surface.displays ?? []) {
      const known = displays.get(display.id) ?? { title: display.title, surfaces: new Set<string>() };
      known.surfaces.add(surface.id);
      displays.set(display.id, known);
    }
  }
  if (displays.size > 0) {
    for (const id of new Set((fixture.shown ?? []).map((e) => e.id))) {
      if (!displays.has(id)) problems.push(`the manifest records no display "${id}"`);
    }
  }
  const titleOf = (entry: AgentEvalShown) => entry.title ?? displays.get(entry.id)?.title ?? entry.id;

  // ─── Where the page can go ─────────────────────────────────────────────────
  const manifestNavigation = manifest?.surfaces.find((s) => s.id === NAVIGATION_SURFACE_ID && s.kind === 'navigation');
  const routes = [
    ...new Set([
      ...(fixture.routes ?? []),
      ...(fixture.surfaces ?? []).flatMap((s) => s.routes ?? []),
      ...(manifestNavigation?.routes ?? []),
      ...(manifest?.surfaces ?? []).filter((s) => s.kind === 'page').flatMap((s) => s.routes),
      pathOf(fixture.at),
    ]),
  ];
  const offersNavigation = fixture.navigation !== false;
  // With no manifest, or one that declares no navigation, going to a page is
  // the surface the generator would make from these routes.
  const routeTitle = (route: string) =>
    manifest?.surfaces.find((s) => s.kind === 'page' && s.routes.includes(route))?.title ??
    fixture.surfaces?.find((s) => s.routes?.includes(route))?.name ??
    route;
  const navigationSurface: ManifestSurface | null =
    manifestNavigation ?? (offersNavigation ? generatedNavigationSurface(routes.map((path) => ({ path, title: routeTitle(path) }))) : null);

  // The query each page declares, where the generator records it.
  const navigateInput = navigationSurface?.actions.find((a) => a.id === NAVIGATE_ACTION_ID)?.input;
  const queries: DeclaredQuery[] = navigationQueries(navigateInput).map((q) => ({ routes: q.routes, declaration: pageQueryOf(q.schema) }));
  const declaredParams = `the manifest’s ${NAVIGATE_ACTION_ID} declares ${queries.length ? [...new Set(queries.flatMap((q) => Object.keys(q.declaration)))].map((n) => `?${n}`).join(', ') : 'none'}`;
  const declares = (name: string) => queries.some((q) => name in q.declaration);
  for (const [id, spec] of Object.entries(fixture.controls ?? {})) {
    if (spec.query) {
      if (spec.rows) problems.push(`the control "${id}" is a list’s, one per row, and follows no query parameter (?${spec.query})`);
      else if (!declares(spec.query)) problems.push(`the control "${id}" follows ?${spec.query}, and no page’s query takes it (${declaredParams})`);
    }
    if (!spec.shows) continue;
    if (spec.rows) {
      problems.push(`the control "${id}" is a list’s, one per row, and shows no value from the address (\`shows\`)`);
      continue;
    }
    for (const [i, rule] of spec.shows.entries()) {
      const both = (rule.when.present ?? []).filter((name) => rule.when.absent?.includes(name));
      if (both.length) problems.push(`the control "${id}"’s shows[${i}] can never hold: ${both.map((n) => `?${n}`).join(', ')} is both present and absent`);
      const unknown = namedBy(rule.when).filter((name) => !declares(name));
      if (unknown.length) problems.push(`the control "${id}"’s shows[${i}] reads ${unknown.map((n) => `?${n}`).join(', ')}, and no page’s query takes it (${declaredParams})`);
    }
  }
  if (problems.length > 0) throw new EvalPageError(problems);

  const runtime = createSurfaceRuntime({ form: 'index', announce: false, settle: { quietMs: 5, timeoutMs: 500 } });
  /** The jobs the page's actions and controls started. */
  const jobs = createFixtureJobs();
  const ran: EvalPageRun[] = [];
  /** The rows of the list each run addressed with its `item`, as the page showed them then. */
  const runRows = new WeakMap<EvalPageRun, readonly EvalPageRow[]>();
  const requests: OUIActionRequest[] = [];
  let location = fixture.at;
  const listeners = new Set<() => void>();

  const go = (path: string) => {
    location = path;
    remount();
    for (const listener of [...listeners]) listener();
  };
  const navigation: AppNavigation = {
    navigate: (path) => {
      ran.push({ action: toolName(NAVIGATE_ACTION_ID), id: NAVIGATE_ACTION_ID, surface: NAVIGATION_SURFACE_ID, input: { path }, at: location });
      go(path);
    },
    location: () => location,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  // ─── The product's controls, and going to a page, as its tab connects them ──
  const connected: OuiManifest = {
    ...(manifest ?? { version: 1, buildId: 'agent-evals' }),
    surfaces: [...(manifest?.surfaces ?? []), ...(navigationSurface && !manifestNavigation ? [navigationSurface] : [])],
  };
  const registry = createBindingRegistry();
  const disconnect = connectBindings({ registry, runtime, manifest: connected, jobs, ...(offersNavigation ? { navigation } : {}) });
  // The build's knowledge searched in the tab, as the product's tab does (oui.find, oui.guide), the
  // way to each result starting at the page the eval is on.
  const searched = source.search ?? manifest;
  if (knowledge && searched) runtime.setLookup(createKnowledgeLookup({ knowledge, manifest: searched, location: () => location }));
  /** A control's value as the page last showed it, kept while the page is elsewhere, as an app's state is. */
  const values = new Map<string, unknown>();
  const registered = new Map<string, { spec: AgentEvalPageControl; handles: ControlHandle[] }>();

  /**
   * A control bound to a query parameter the page here declares: its value
   * as the address holds it, read as the declaration reads it (`value` when
   * the address leaves it out and the declaration has no default). Null when
   * the control follows no parameter of this page's.
   */
  const fromAddress = (spec: AgentEvalPageControl): { declaration: PageQuery; value: unknown } | null => {
    if (!spec.query || spec.rows) return null;
    const declaration = queryAt(queries, location);
    if (!declaration || !(spec.query in declaration)) return null;
    const read = (readQuery(declaration, searchOf(location)) as Record<string, unknown>)[spec.query];
    return { declaration, value: read === undefined ? spec.value : read };
  };

  /** Whether what a control (not a list's) shows follows the address: by its `shows` rules or its query parameter. */
  const followsAddress = (spec: AgentEvalPageControl) => !spec.rows && (!!spec.shows || fromAddress(spec) !== null);

  /**
   * What a control that is not a list's shows with the page where it is: the
   * value of the first of its `shows` rules the address holds, else its query
   * parameter's value, else the value a run last gave it, else its `value`.
   */
  const shownValue = (id: string, spec: AgentEvalPageControl): unknown => {
    const declaration = queryAt(queries, location);
    const rule = spec.shows?.find((r) => holdsAddress(r.when, location, declaration));
    if (rule) return rule.value;
    const bound = fromAddress(spec);
    if (bound) return bound.value;
    return values.has(id) ? values.get(id) : spec.value;
  };

  const registerControl = (id: string, spec: AgentEvalPageControl) => {
    const { surface, action } = controlActions.get(id)!;
    const declaredValue = (action.input as { properties?: { value?: JsonSchema } }).properties?.value ?? null;
    const handles: ControlHandle[] = [];
    const register = (row?: NonNullable<AgentEvalPageControl['rows']>[number]) => {
      const key = row ? `${id}#${row.key}` : id;
      const value = !row ? shownValue(id, spec) : values.has(key) ? values.get(key) : row.value;
      const handle = registry.registerControl({
        id,
        kind: action.control!,
        title: spec.title ?? action.title,
        valueSchema: (spec.valueSchema as JsonSchema | undefined) ?? declaredValue,
        ...(value !== undefined ? { value } : {}),
        ...(spec.disabled ? { disabled: true } : {}),
        ...(row ? { item: rowItem(row) } : {}),
        run: (input) => {
          const given = (input ?? {}) as Record<string, unknown>;
          // A list's control runs for one row: its call names the row as `item`, which its cases match.
          const called = row ? { ...given, item: row.key } : given;
          const record: EvalPageRun = { action: action.name, id, surface: surface.id, input: called, at: location };
          ran.push(record);
          if (spec.rows) runRows.set(record, spec.rows.map((r) => ({ key: r.key, title: r.title })));
          const outcome = outcomeOf(spec, called);
          if (outcome.result && !outcome.result.success) return { ok: false, code: 'FAILED', message: outcome.result.error ?? 'It failed.' };
          // A field takes the value it is given, as the person's typing would.
          if ('value' in given) {
            values.set(key, given.value);
            handle.update({ value: given.value });
            // A filter kept in the address is written to it, as the page's `writeQuery` does.
            const writes = row ? null : fromAddress(spec);
            if (writes && !outcome.navigate) {
              const next = withSearch(location, writeQuery(writes.declaration, searchOf(location), { [spec.query!]: given.value as never }).toString());
              if (next !== location) queueMicrotask(() => go(next));
            }
          }
          if (outcome.navigate) queueMicrotask(() => go(outcome.navigate!));
          // Work that outlives the call: its job's id, which the bindings follow through the tracker.
          if (outcome.job) jobs.start(outcome.job);
          return {
            ok: true,
            ...(outcome.result?.data !== undefined ? { data: outcome.result.data as Record<string, unknown> } : {}),
            ...(outcome.job ? { pending: { jobId: outcome.job.jobId } } : {}),
          };
        },
      });
      handles.push(handle);
    };
    if (spec.rows) for (const row of spec.rows) register(row);
    else register();
    registered.set(id, { spec, handles });
  };

  /** The controls the page shows at `path`, beside those its models show there (`modelled`). */
  const controlsAt = (path: string, modelled: ReadonlySet<string>): Map<string, AgentEvalPageControl> => {
    const wanted = new Map<string, AgentEvalPageControl>();
    if (!manifest) return wanted;
    const mounted = new Set(manifestSurfacesAt(manifest, path).map((s) => s.id));
    for (const [id, spec] of Object.entries(fixture.controls ?? {})) {
      const { surface } = controlActions.get(id)!;
      if (spec.routes ? isRoutePath(spec.routes, path) : mounted.has(surface.id)) wanted.set(id, spec);
    }
    if (fixture.allControls) {
      for (const surface of manifest.surfaces) {
        if (!mounted.has(surface.id)) continue;
        for (const action of surface.actions) {
          // A list's control is one per row, and no row is rendered here; a model's shows as its model renders it.
          if (action.source !== 'control' || action.itemized || !action.control || wanted.has(action.id) || modelled.has(action.id)) continue;
          wanted.set(action.id, {});
        }
      }
    }
    return wanted;
  };

  // ─── What the product's pages show, and the problems they show ─────────────
  /** Whether the page at `address` shows it: on its routes, else where the manifest records it, else anywhere; and its address holds its query. */
  const showsHere = (entry: AgentEvalShown | AgentEvalProblems, address: string, mounted: ReadonlySet<string>, display?: string): boolean => {
    const path = pathOf(address);
    const where = entry.routes
      ? isRoutePath(entry.routes, path)
      : display !== undefined && displays.has(display)
        ? [...displays.get(display)!.surfaces].some((id) => mounted.has(id))
        : true;
    return where && holdsQuery(entry.query, address, queryAt(queries, address));
  };
  let factsShown: { at: number[]; handles: FactsHandle[] } = { at: [], handles: [] };
  let problemsShown: { key: string; handles: ProblemHandle[] } = { key: '', handles: [] };
  const showFacts = (address: string, mounted: ReadonlySet<string>) => {
    const at = (fixture.shown ?? []).flatMap((entry, i) => (showsHere(entry, address, mounted, entry.id) ? [i] : []));
    if (at.join() === factsShown.at.join()) return;
    // Registered again in the order declared, so the page state lists them so (`factsByDisplay`).
    for (const handle of factsShown.handles) handle.unregister();
    factsShown = {
      at,
      handles: at.map((i) => {
        const entry = fixture.shown![i];
        const handle = registry.registerFacts();
        handle.set(shownFacts(entry, titleOf(entry)));
        return handle;
      }),
    };
  };
  const showProblems = (address: string, mounted: ReadonlySet<string>) => {
    // One area's problems are one registration, as `useAgentProblems` makes them.
    const bySource = new Map<string, RoomProblem[]>();
    for (const entry of fixture.problems ?? []) {
      if (!showsHere(entry, address, mounted)) continue;
      const source = entry.source ?? 'page';
      bySource.set(source, [...(bySource.get(source) ?? []), ...entry.problems]);
    }
    const key = JSON.stringify([...bySource]);
    if (key === problemsShown.key) return;
    for (const handle of problemsShown.handles) handle.unregister();
    problemsShown = {
      key,
      handles: [...bySource].map(([source, list]) => {
        const handle = registry.registerProblems(source);
        handle.set(list);
        return handle;
      }),
    };
  };

  // ─── The page's models: parts rendered in code, from their own state ───────
  /** Each model's control, row by row (`id#key`), as registered now: its handle and what it showed. */
  const modelHandles = new Map<string, { handle: ControlHandle; shown: string }>();
  /** Each model's list control's rows, as last rendered. */
  const modelRows = new Map<string, readonly EvalPageRow[]>();
  let modelFacts: { key: string; handles: FactsHandle[] } = { key: '', handles: [] };
  let modelProblems: { key: string; handles: ProblemHandle[] } = { key: '', handles: [] };
  /** Why a model could not be rendered or run after the page was built: the next turn fails with it, never quietly. */
  let modelFailure: Error | null = null;
  const fixtureControlIds = new Set(Object.keys(fixture.controls ?? {}));

  /** Every model's view with the page at `address`, each control checked against the manifest and shown by one owner only. */
  const modelViews = (address: string): { name: string; model: EvalPageModel; view: EvalPageModelView }[] => {
    const owner = new Map<string, string>();
    const wrong: string[] = [];
    const views = models.map(({ name, model }) => {
      const view = model.render(address) ?? {};
      for (const id of new Set([...(model.owns ?? []), ...Object.keys(view.controls ?? {})])) {
        if (!controlActions.has(id)) wrong.push(`the page model "${name}" shows "${id}", and the manifest declares no such control`);
        else if (fixtureControlIds.has(id)) wrong.push(`the control "${id}" is the page model "${name}"’s and the fixture’s (\`controls\`)`);
        else if (owner.has(id)) wrong.push(`the control "${id}" is shown by the page models "${owner.get(id)}" and "${name}"`);
        owner.set(id, name);
      }
      wrong.push(...dueProblems(view.shown, view.controls, `the page model "${name}"’s `));
      return { name, model, view };
    });
    if (wrong.length > 0) throw new EvalPageError(wrong);
    return views;
  };

  /** A model's control ran: the model decides what it does, and the page shows what the model then renders. */
  const runModelControl = (model: EvalPageModel, id: string, row: { key: string } | undefined, input: Record<string, unknown>): RoomResult => {
    const { surface, action } = controlActions.get(id)!;
    const called = row ? { ...input, item: row.key } : input;
    const record: EvalPageRun = { action: action.name, id, surface: surface.id, input: called, at: location };
    ran.push(record);
    const shownRows = modelRows.get(id);
    if (row && shownRows) runRows.set(record, shownRows);
    if (modelFailure) return { ok: false, code: 'FAILED', message: modelFailure.message };
    let outcome: EvalPageModelOutcome;
    try {
      outcome = model.run({ control: id, input: called, at: location }) ?? {};
    } catch (err) {
      modelFailure = err instanceof Error ? err : new Error(String(err));
      return { ok: false, code: 'FAILED', message: modelFailure.message };
    }
    // What it changed shows once the call returns, as a component renders after its handler: the runtime settles on it.
    const next = outcome.navigate;
    queueMicrotask(() => (next ? go(next) : rerenderModels()));
    if (outcome.result && !outcome.result.success) return { ok: false, code: 'FAILED', message: outcome.result.error ?? 'It failed.' };
    const data = startedData(outcome.result?.data);
    return { ok: true, ...(data ? { data: data as Record<string, unknown> } : {}) };
  };

  /** Register what the models show now: a row or control gone is unregistered, a new one registered, a changed one updated. */
  const showModels = (views: ReturnType<typeof modelViews>) => {
    const wanted = new Map<string, { id: string; model: EvalPageModel; spec: EvalPageModelControl; row?: NonNullable<EvalPageModelControl['rows']>[number] }>();
    modelRows.clear();
    for (const { model, view } of views) {
      for (const [id, spec] of Object.entries(view.controls ?? {})) {
        if (spec.rows) {
          modelRows.set(id, spec.rows.map((r) => ({ key: r.key, title: r.title })));
          for (const row of spec.rows) wanted.set(`${id}#${row.key}`, { id, model, spec, row });
        } else wanted.set(id, { id, model, spec });
      }
    }
    for (const [key, { handle }] of [...modelHandles]) {
      if (wanted.has(key)) continue;
      handle.unregister();
      modelHandles.delete(key);
    }
    for (const [key, { id, model, spec, row }] of wanted) {
      const { action } = controlActions.get(id)!;
      const declaredValue = (action.input as { properties?: { value?: JsonSchema } }).properties?.value ?? null;
      const value = row ? row.value : spec.value;
      const live = {
        title: spec.title ?? action.title,
        valueSchema: (spec.valueSchema as JsonSchema | undefined) ?? declaredValue,
        value,
        disabled: !!spec.disabled,
        ...(row ? { item: rowItem(row) } : {}),
      };
      const shown = JSON.stringify(live);
      const had = modelHandles.get(key);
      if (had) {
        if (had.shown !== shown) {
          had.handle.update(live);
          had.shown = shown;
        }
        continue;
      }
      const handle = registry.registerControl({
        id,
        kind: action.control!,
        title: live.title,
        valueSchema: live.valueSchema,
        ...(value !== undefined ? { value } : {}),
        ...(live.disabled ? { disabled: true } : {}),
        ...(live.item ? { item: live.item } : {}),
        // A button's run carries no value: what the call gave, without what it left out.
        run: (input) => runModelControl(model, id, row, Object.fromEntries(Object.entries(input ?? {}).filter(([, v]) => v !== undefined))),
      });
      modelHandles.set(key, { handle, shown });
    }
    // Their displays and problems, registered again only when what they show changed.
    const facts = views.flatMap(({ view }) => view.shown ?? []);
    const factsKey = JSON.stringify(facts);
    if (factsKey !== modelFacts.key) {
      for (const handle of modelFacts.handles) handle.unregister();
      modelFacts = {
        key: factsKey,
        handles: facts.map((entry) => {
          const handle = registry.registerFacts();
          handle.set(shownFacts(entry, titleOf(entry)));
          return handle;
        }),
      };
    }
    const bySource = new Map<string, RoomProblem[]>();
    for (const entry of views.flatMap(({ view }) => view.problems ?? [])) {
      const source = entry.source ?? 'page';
      bySource.set(source, [...(bySource.get(source) ?? []), ...entry.problems]);
    }
    const problemsKey = JSON.stringify([...bySource]);
    if (problemsKey !== modelProblems.key) {
      for (const handle of modelProblems.handles) handle.unregister();
      modelProblems = {
        key: problemsKey,
        handles: [...bySource].map(([source, list]) => {
          const handle = registry.registerProblems(source);
          handle.set(list);
          return handle;
        }),
      };
    }
  };

  /** The models rendered again where the page is, after one of their controls ran; a failure is kept for the next turn. */
  const rerenderModels = () => {
    if (modelFailure) return;
    try {
      showModels(modelViews(location));
    } catch (err) {
      modelFailure = err instanceof Error ? err : new Error(String(err));
    }
  };

  // ─── The fixture's own surfaces ─────────────────────────────────────────────
  /** Each surface's observations as they are now, kept while it is not mounted. */
  const states = new Map<string, Record<string, unknown>>((fixture.surfaces ?? []).map((s) => [s.id, { ...(s.state ?? {}) }]));
  const mountedSurfaces = new Map<string, MountedSurface>();
  /** A surface's observations: its state, with what it shows and its problems where neither its state nor an action gave them. */
  const observed = (surface: AgentEvalPageSurface): Record<string, unknown> => {
    const state = { ...states.get(surface.id) };
    const declaration = queryAt(queries, location);
    const own = state[PAGE_STATE_OBSERVATION_ID];
    if (surface.shown && !(own && typeof own === 'object' && 'shown' in own)) {
      const shown = surface.shown.filter((e) => holdsQuery(e.query, location, declaration) && (!e.routes || isRoutePath(e.routes, pathOf(location))));
      state[PAGE_STATE_OBSERVATION_ID] = { ...(own && typeof own === 'object' ? own : {}), shown: shown.map((e) => shownFacts(e, titleOf(e))) };
    }
    if (surface.problems && !(PROBLEMS_OBSERVATION_ID in state)) {
      state[PROBLEMS_OBSERVATION_ID] = surface.problems
        .filter((e) => holdsQuery(e.query, location, declaration) && (!e.routes || isRoutePath(e.routes, pathOf(location))))
        .flatMap((e) => e.problems);
    }
    return state;
  };
  const push = (surface: AgentEvalPageSurface) => {
    const mounted = mountedSurfaces.get(surface.id);
    if (!mounted) return;
    for (const [id, value] of Object.entries(observed(surface))) mounted.pushObservation(id, value);
  };
  const observationIds = (surface: AgentEvalPageSurface) => [
    ...new Set([
      ...Object.keys(surface.state ?? {}),
      ...(surface.shown ? [PAGE_STATE_OBSERVATION_ID] : []),
      ...(surface.problems ? [PROBLEMS_OBSERVATION_ID] : []),
      ...surface.actions.flatMap((a) => [a, ...(a.cases ?? [])].flatMap((o) => Object.keys(o.state ?? {}))),
      ...surface.actions.flatMap((a) => (a.writes ?? []).map((w) => w.to[0])),
    ]),
  ];
  /** An observation's schema: what a page's is, for its state when it shows facts and for its problems. */
  const observationSchema = (surface: AgentEvalPageSurface, id: string): JSONSchema =>
    id === PAGE_STATE_OBSERVATION_ID && surface.shown
      ? SHOWN_STATE_SCHEMA
      : id === PROBLEMS_OBSERVATION_ID && surface.problems
        ? (PROBLEMS_SCHEMA as unknown as JSONSchema)
        : {};
  const defined = new Map(
    (fixture.surfaces ?? []).map((surface) => [
      surface.id,
      defineSurface<null>({
        id: surface.id,
        name: surface.name,
        description: surface.description,
        observations: observationIds(surface).map((id) => ({ id, description: id, schema: observationSchema(surface, id) })),
        actions: surface.actions.map((action) => ({
          id: action.id,
          description: action.description,
          ...(action.title ? { title: action.title } : {}),
          ...(action.effect ? { effect: action.effect } : {}),
          ...(action.confirm ? { confirm: true } : {}),
          input: (action.input as JSONSchema | undefined) ?? NOTHING,
          // An action that starts a job settles on its outcome, polled as the bindings poll a bound one.
          ...(startsJobs(action) ? { async: true, polling: jobOutcomePolling(jobs, DEFAULT_JOB_TIMEOUT_MS) } : {}),
          handler: async (params: Record<string, unknown>) => {
            // A row its writes name is given by its key, as the product's page resolves it before the action runs.
            const resolved = action.writes ? resolveWrittenRows(action, states.get(surface.id) ?? {}, params) : { input: params };
            const input = 'input' in resolved ? resolved.input : params;
            const record: EvalPageRun = { action: action.id, id: action.id, surface: surface.id, input, at: location };
            ran.push(record);
            if ('rows' in resolved && resolved.rows) runRows.set(record, resolved.rows);
            if ('error' in resolved) return resolved.error;
            const outcome = outcomeOf(action, input);
            if (!outcome.result || outcome.result.success) {
              if (action.writes) {
                // What it leaves (`state`) and changes (`changes`), then what its input wrote: all of it, or, with a row it
                // cannot find, none.
                const written = applyWrites(action, leftBy(states.get(surface.id), outcome), input);
                if ('error' in written) return written.error;
                states.set(surface.id, written.state);
              } else if (outcome.state || outcome.changes) states.set(surface.id, leftBy(states.get(surface.id), outcome));
              push(surface);
              if (outcome.navigate) queueMicrotask(() => go(outcome.navigate!));
              if (outcome.job) {
                jobs.start(outcome.job);
                const data = startedData(outcome.result?.data);
                return startedAnswer({ ok: true, ...(data ? { data } : {}), pending: { jobId: outcome.job.jobId } });
              }
            }
            return handlerResult(outcome.result);
          },
        })),
      }),
    ]),
  );

  /** Mount what the page shows where it is now, and unmount what it does not. */
  function remount() {
    const path = location;
    for (const surface of fixture.surfaces ?? []) {
      const shown = !surface.routes || isRoutePath(surface.routes, path);
      const mounted = mountedSurfaces.get(surface.id);
      if (shown && !mounted) {
        mountedSurfaces.set(surface.id, runtime.mount(defined.get(surface.id)!, () => null));
        push(surface);
      } else if (shown && (surface.shown || surface.problems)) {
        // Still here: what it shows may follow the address's query.
        push(surface);
      } else if (mounted) {
        mounted.unmount();
        mountedSurfaces.delete(surface.id);
      }
    }
    // What the models show here first: the controls they own are not the fixture's to mount.
    let views: ReturnType<typeof modelViews> = [];
    if (!modelFailure) {
      try {
        views = modelViews(path);
      } catch (err) {
        // Building the page, this is the fixture's problem, thrown; after, the next turn's.
        if (!built) throw err;
        modelFailure = err instanceof Error ? err : new Error(String(err));
      }
    }
    const modelled = new Set(views.flatMap(({ model, view }) => [...(model.owns ?? []), ...Object.keys(view.controls ?? {})]));
    const wanted = controlsAt(path, modelled);
    for (const [id, { handles }] of [...registered]) {
      if (wanted.has(id)) continue;
      for (const handle of handles) handle.unregister();
      registered.delete(id);
    }
    for (const [id, spec] of wanted) if (!registered.has(id)) registerControl(id, spec);
    // A control whose value follows the address shows it again, as the page re-reads its query.
    for (const [id, { spec, handles }] of registered) {
      if (followsAddress(spec)) for (const handle of handles) handle.update({ value: shownValue(id, spec) });
    }
    const mounted = new Set(manifest ? manifestSurfacesAt(manifest, path).map((s) => s.id) : []);
    showFacts(path, mounted);
    showProblems(path, mounted);
    if (!modelFailure) showModels(views);
  }
  /** Whether the page is built: a model that cannot render then fails the next turn, not the build. */
  let built = false;
  remount();
  built = true;

  /** The registry tells the connection what mounted once the current task ends; the runtime then settles. */
  const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

  // Each request's answers as the tab sent them: its first, and its final (the same one, unless it
  // started work that outlived the call), and who is waiting for either.
  const answers = new Map<string, { first?: OUIActionResult; final?: OUIActionResult; waiting: Set<() => void> }>();
  const answersOf = (requestId: string) => {
    let entry = answers.get(requestId);
    if (!entry) answers.set(requestId, (entry = { waiting: new Set() }));
    return entry;
  };
  // The tab's socket: requests arrive on it, and its answers leave on it, first and final, through
  // OUI's own transport, whose event names are OUI's.
  const sockets = memorySocketPair();
  runtime.attach(sockets.tab);
  const wire = createWebSocketTransport(sockets.relay);
  wire.onResult((result) => {
    const entry = answersOf(result.requestId);
    entry.first ??= result;
    if (!result.interim) entry.final ??= result;
    for (const wake of [...entry.waiting]) wake();
  });
  const channel: UIActionChannel = {
    async dispatch(_room, request) {
      requests.push(request);
      await settled();
      wire.dispatch(request);
      return { acknowledged: 1, accepted: 1 };
    },
    awaitResult(requestId, { timeoutMs, signal, final }) {
      const pick = () => (final ? answers.get(requestId)?.final : answers.get(requestId)?.first) ?? null;
      const now = pick();
      if (now || signal?.aborted) return Promise.resolve(now);
      return new Promise<OUIActionResult | null>((resolve) => {
        const entry = answersOf(requestId);
        const done = (result: OUIActionResult | null) => {
          clearTimeout(timer);
          entry.waiting.delete(wake);
          signal?.removeEventListener('abort', aborted);
          resolve(result);
        };
        const wake = () => {
          const got = pick();
          if (got) done(got);
        };
        const aborted = () => done(null);
        const timer = setTimeout(() => done(null), Math.max(0, timeoutMs));
        entry.waiting.add(wake);
        signal?.addEventListener('abort', aborted, { once: true });
      });
    },
  };

  return {
    channel,
    location: () => location,
    async context() {
      await settled();
      if (modelFailure) throw new EvalPageError([`a page model failed: ${modelFailure.message}`]);
      return {
        currentPath: location,
        [CLIENT_SNAPSHOT_KEY]: runtime.snapshot(),
        ...(knowledge ? { [CLIENT_KNOWLEDGE_KEY]: resolveKnowledge(knowledge, location) } : {}),
      };
    },
    ran,
    rowsOf: (run) => runRows.get(run),
    requests,
    grant(grant) {
      runtime.grantApproval(grant);
    },
    close() {
      disconnect();
      for (const { handles } of registered.values()) for (const handle of handles) handle.unregister();
      registered.clear();
      for (const handle of factsShown.handles) handle.unregister();
      for (const handle of problemsShown.handles) handle.unregister();
      for (const { handle } of modelHandles.values()) handle.unregister();
      modelHandles.clear();
      for (const handle of modelFacts.handles) handle.unregister();
      for (const handle of modelProblems.handles) handle.unregister();
      wire.dispose();
      runtime.dispose();
    },
  };
}
