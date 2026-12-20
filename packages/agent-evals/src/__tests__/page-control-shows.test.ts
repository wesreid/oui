/**
 * A control whose shown value follows several of the address's query
 * parameters (`controls[].shows`): a date range's period shows `custom` while
 * the address holds `from` and `to` and no `period`. Its rules are read in
 * order, before the control's own parameter (`query`) and its `value`, each
 * time the page goes to an address; the fixture schema and the page refuse a
 * rule that cannot be read.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { messageText, type ChatRequest, type ScriptedReply } from '@ouispec/agent-worker/testing';
import { defineQuery, deriveInputSchema, generatedNavigationSurface, toolName, type OuiManifest } from '@ouispec/bindings';
import { OUI_READ_ACTION, OUI_RUNTIME_SURFACE, type OUIActionResult } from 'oui-spec/spec';
import type { AgentEvalPageControl, AgentEvalSuite } from '@ouispec/contract';
import { contractProblems } from '@ouispec/contract/validate';
import { createFixturePage, EvalPageError, type EvalPage } from '../page.js';
import { runEvals } from '../run.js';
import { checkSuite, EvalSuiteError } from '../suite.js';
import { configFor, recordWith, scratch } from './support.js';

const dirs: Array<() => void> = [];
afterAll(() => dirs.forEach((cleanup) => cleanup()));
const tempDir = () => {
  const s = scratch();
  dirs.push(s.cleanup);
  return s.dir;
};

// ─── The product: a report page whose period is a preset or a date range ─────

const REPORT_QUERY = defineQuery({
  period: { values: ['today', 'week', 'month', 'custom'], default: 'today', description: 'Which period the report covers' },
  from: { type: 'string', description: 'The first day of a custom range' },
  to: { type: 'string', description: 'The last day of a custom range' },
  view: { values: ['table', 'chart'], default: 'table', description: 'How the report is laid out' },
});

const control = (id: string, kind: 'choice' | 'text', title: string, options?: string[]) => ({
  name: toolName(id),
  id,
  source: 'control' as const,
  control: kind,
  title,
  description: title,
  effect: 'view' as const,
  input: deriveInputSchema(kind, options ? { options: options.map((value) => ({ value, title: value })) } : {}),
  reach: [],
  declaredIn: 'report.tsx',
});

const MANIFEST: OuiManifest = {
  version: 1,
  buildId: 'eval',
  surfaces: [
    generatedNavigationSurface([
      { path: '/home', title: 'Home' },
      { path: '/report', title: 'Report', query: REPORT_QUERY },
    ]),
    {
      id: 'page:report',
      kind: 'page',
      title: 'Report',
      description: 'A report over a period.',
      routes: ['/report'],
      actions: [control('report.period', 'choice', 'Period', ['today', 'week', 'month', 'custom']), control('report.range', 'text', 'Range')],
      observations: [{ id: 'state', description: 'What the page shows.', schema: { type: 'object' } }],
    },
  ],
};

const CUSTOM: AgentEvalPageControl = {
  query: 'period',
  value: 'today',
  shows: [{ when: { present: ['from', 'to'], absent: ['period'] }, value: 'custom' }],
};

// ─── Reading the page as the agent does ──────────────────────────────────────

let requests = 0;
async function execute(page: EvalPage, surfaceId: string, actionId: string, params: Record<string, unknown>): Promise<OUIActionResult> {
  const requestId = `t${++requests}`;
  await page.channel.dispatch('eval-room', { requestId, surfaceId, actionId, params, timestamp: 0 });
  return (await page.channel.awaitResult(requestId, { userId: 'u-1', timeoutMs: 1_000 }))!;
}
const valuesOf = async (page: EvalPage) =>
  ((await execute(page, OUI_RUNTIME_SURFACE, OUI_READ_ACTION, { surface: 'page:report', observation: 'state' })).data as { value: { values?: Record<string, unknown> } }).value.values;
const navigate = (page: EvalPage, params: Record<string, unknown>) => execute(page, 'app:navigation', 'app_navigate', params);
const reportAt = (at: string, controls: Record<string, AgentEvalPageControl>) => createFixturePage({ at, controls }, { manifest: MANIFEST });
const periodAt = async (at: string, spec: AgentEvalPageControl = CUSTOM) => {
  const page = reportAt(at, { 'report.period': spec });
  try {
    return (await valuesOf(page))?.['report.period'];
  } finally {
    page.close();
  }
};

describe('a control whose value follows several query parameters', () => {
  it('shows a rule’s value while the address holds its `when`', async () => {
    expect(await periodAt('/report?from=2026-01-01&to=2026-01-31')).toBe('custom');
  });

  it('falls through to its query parameter when no rule holds, then to the declaration’s default', async () => {
    // `period` is written: the rule's `absent` fails, and the address's value shows.
    expect(await periodAt('/report?from=2026-01-01&to=2026-01-31&period=week')).toBe('week');
    // `to` is left out: the rule's `present` fails.
    expect(await periodAt('/report?from=2026-01-01')).toBe('today');
    expect(await periodAt('/report')).toBe('today');
  });

  it('falls through to its `value`, or the value a run gave it, when it follows no parameter', async () => {
    const range: AgentEvalPageControl = { value: 'Any day', shows: [{ when: { present: ['from', 'to'] }, value: 'Custom dates' }] };
    const page = reportAt('/report?from=2026-01-01&to=2026-01-31', { 'report.range': range });
    expect((await valuesOf(page))?.['report.range']).toBe('Custom dates');
    await navigate(page, { path: '/report' });
    expect((await valuesOf(page))?.['report.range']).toBe('Any day');
    expect((await execute(page, 'page:report', 'report_range', { value: 'Last spring' })).success).toBe(true);
    expect((await valuesOf(page))?.['report.range']).toBe('Last spring');
    await navigate(page, { path: '/report', query: { from: '2026-02-01', to: '2026-02-28' } });
    expect((await valuesOf(page))?.['report.range']).toBe('Custom dates');
    page.close();
  });

  it('reads its rules in order: the first that holds decides', async () => {
    const wide = { when: { present: ['from'] }, value: 'from a day' };
    const narrow = { when: { present: ['from', 'to'] }, value: 'custom' };
    expect(await periodAt('/report?from=2026-01-01&to=2026-01-31', { query: 'period', shows: [narrow, wide] })).toBe('custom');
    expect(await periodAt('/report?from=2026-01-01&to=2026-01-31', { query: 'period', shows: [wide, narrow] })).toBe('from a day');
    expect(await periodAt('/report?from=2026-01-01', { query: 'period', shows: [narrow, wide] })).toBe('from a day');
  });

  describe('its conditions', () => {
    const one = (when: NonNullable<AgentEvalPageControl['shows']>[number]['when']): AgentEvalPageControl => ({ query: 'period', shows: [{ when, value: 'held' }] });

    it('`present`: the address writes each, with a value that is not empty', async () => {
      expect(await periodAt('/report?from=2026-01-01&to=2026-01-31', one({ present: ['from', 'to'] }))).toBe('held');
      expect(await periodAt('/report?from=2026-01-01&to=', one({ present: ['from', 'to'] }))).toBe('today');
      expect(await periodAt('/report?from=2026-01-01', one({ present: ['from', 'to'] }))).toBe('today');
    });

    it('`absent`: the address leaves out each, or writes it empty; a parameter it leaves out is absent even with a default', async () => {
      expect(await periodAt('/report', one({ absent: ['period'] }))).toBe('held');
      expect(await periodAt('/report?period=', one({ absent: ['period'] }))).toBe('held');
      expect(await periodAt('/report?period=month', one({ absent: ['period'] }))).toBe('month');
    });

    it('`equals`: read as the page’s declared query reads it, its default included', async () => {
      expect(await periodAt('/report?view=chart', one({ equals: { view: 'chart' } }))).toBe('held');
      expect(await periodAt('/report', one({ equals: { view: 'chart' } }))).toBe('today');
      // Left out, `view` reads as its default.
      expect(await periodAt('/report', one({ equals: { view: 'table' } }))).toBe('held');
      // A value the declaration does not take reads as the default too.
      expect(await periodAt('/report?view=pie', one({ equals: { view: 'table' } }))).toBe('held');
    });

    it('all of them at once', async () => {
      const all = one({ present: ['from'], absent: ['to'], equals: { view: 'chart' } });
      expect(await periodAt('/report?from=2026-01-01&view=chart', all)).toBe('held');
      expect(await periodAt('/report?from=2026-01-01&to=2026-01-31&view=chart', all)).toBe('today');
      expect(await periodAt('/report?from=2026-01-01', all)).toBe('today');
    });
  });

  it('follows the address when the page goes to another, and when a run writes its parameter', async () => {
    const page = reportAt('/home', { 'report.period': CUSTOM });
    await navigate(page, { path: '/report', query: { from: '2026-01-01', to: '2026-01-31' } });
    expect((await valuesOf(page))?.['report.period']).toBe('custom');
    // A run writes only its own parameter: `period` is then written, and the rule no longer holds.
    expect((await execute(page, 'page:report', 'report_period', { value: 'week' })).success).toBe(true);
    expect(page.location()).toBe('/report?from=2026-01-01&to=2026-01-31&period=week');
    expect((await valuesOf(page))?.['report.period']).toBe('week');
    await navigate(page, { path: '/report' });
    expect((await valuesOf(page))?.['report.period']).toBe('today');
    page.close();
  });

  it('is what the model is shown: the page state a turn carries holds the rule’s value', async () => {
    const suite: AgentEvalSuite = {
      version: 1,
      name: 'custom-period',
      page: { at: '/report?from=2026-01-01&to=2026-01-31', controls: { 'report.period': CUSTOM } },
      scenarios: [{ id: 'reads-the-period', title: 'Says which period the report covers', turns: [{ user: 'Which period is this?', expect: { says: ['custom dates'] } }] }],
    };
    const config = configFor(tempDir(), { suites: [suite], channels: { web_chat: {} }, page: { manifest: MANIFEST } });
    const pageText = (request: ChatRequest) => request.messages.map((m) => messageText(m)).join('\n');
    const script = (request: ChatRequest): ScriptedReply => ({
      text: pageText(request).includes('"report.period":"custom"') ? 'It covers custom dates.' : 'It covers today.',
    });
    const { result, requests: sent } = await recordWith(script, () => runEvals(config, { mode: 'record' }));
    expect(result.cases[0].failures).toEqual([]);
    expect(pageText(sent[0])).toContain('"report.period":"custom"');
  });

  it('leaves every control with no rules as it was', async () => {
    expect(await periodAt('/report?from=2026-01-01&to=2026-01-31', { query: 'period', value: 'today' })).toBe('today');
  });
});

describe('a `shows` rule the page cannot read', () => {
  const problemsOf = (controls: Record<string, AgentEvalPageControl>) => {
    try {
      reportAt('/report', controls).close();
      return [];
    } catch (err) {
      expect(err).toBeInstanceOf(EvalPageError);
      return [...(err as EvalPageError).problems];
    }
  };

  it('is refused on a list’s control', () => {
    expect(problemsOf({ 'report.period': { rows: [{ key: 'a', title: 'A' }], shows: [{ when: { present: ['from'] }, value: 'x' }] } })).toEqual([
      'the control "report.period" is a list’s, one per row, and shows no value from the address (`shows`)',
    ]);
  });

  it('is refused when it names a parameter no page’s query takes', () => {
    expect(problemsOf({ 'report.period': { shows: [{ when: { present: ['from', 'start'], equals: { mode: 'x' } }, value: 'x' }] } })).toEqual([
      'the control "report.period"’s shows[0] reads ?start, ?mode, and no page’s query takes it (the manifest’s app.navigate declares ?period, ?from, ?to, ?view)',
    ]);
  });

  it('is refused when it can never hold: one parameter both present and absent', () => {
    expect(problemsOf({ 'report.period': { shows: [{ when: { present: ['from'] }, value: 'a' }, { when: { present: ['from', 'to'], absent: ['to'] }, value: 'b' }] } })).toEqual([
      'the control "report.period"’s shows[1] can never hold: ?to is both present and absent',
    ]);
  });
});

describe('`shows` in a suite file', () => {
  const suiteWith = (shows: unknown) => ({
    version: 1,
    name: 'shows',
    page: { at: '/report', controls: { 'report.period': { query: 'period', value: 'today', shows } } },
    scenarios: [{ id: 's', title: 'S', turns: [{ user: 'Hello' }] }],
  });
  const problemsOf = (value: unknown) => {
    try {
      checkSuite(value, 'suite.yaml', ['web_chat']);
      return [];
    } catch (err) {
      expect(err).toBeInstanceOf(EvalSuiteError);
      return [...(err as EvalSuiteError).problems];
    }
  };
  const at = '/page/controls/report.period/shows/0';

  it('is read from YAML as the README writes it', () => {
    const suite = parseYaml(`
version: 1
name: shows
page:
  at: /report?from=2026-01-01&to=2026-01-31
  controls:
    report.period:
      query: period
      value: today
      shows:
        - when: { present: [from, to], absent: [period] }
          value: custom
        - when: { equals: { view: chart } }
          value: week
scenarios:
  - id: s
    title: S
    turns: [{ user: Hello }]
`);
    expect(problemsOf(suite)).toEqual([]);
    expect(contractProblems('AgentEvalPageControl', suite.page.controls['report.period'])).toEqual([]);
  });

  it('refuses a rule with no value, or no `when`', () => {
    expect(problemsOf(suiteWith([{ when: { present: ['from'] } }]))).toContain(`${at} must have required property 'value'`);
    expect(problemsOf(suiteWith([{ value: 'custom' }]))).toContain(`${at} must have required property 'when'`);
  });

  it('refuses a `when` that holds no condition, or one it does not define', () => {
    expect(problemsOf(suiteWith([{ when: {}, value: 'custom' }]))).toContain(`${at}/when must NOT have fewer than 1 properties`);
    expect(problemsOf(suiteWith([{ when: { presnt: ['from'] }, value: 'custom' }]))).toContain(`${at}/when has "presnt", which the contract does not define`);
  });

  it('refuses an empty or repeated list of parameters, a parameter not named by a string, and an `equals` value that is not one', () => {
    expect(problemsOf(suiteWith([{ when: { present: [] }, value: 'custom' }]))).toContain(`${at}/when/present must NOT have fewer than 1 items`);
    expect(problemsOf(suiteWith([{ when: { absent: ['period', 'period'] }, value: 'custom' }])).join('\n')).toMatch(/\/when\/absent must NOT have duplicate items/);
    expect(problemsOf(suiteWith([{ when: { present: 'from' }, value: 'custom' }]))).toContain(`${at}/when/present must be array`);
    expect(problemsOf(suiteWith([{ when: { equals: { view: ['chart'] } }, value: 'custom' }])).join('\n')).toMatch(/\/when\/equals\/view must be string/);
  });

  it('refuses an empty list of rules', () => {
    expect(problemsOf(suiteWith([]))).toContain('/page/controls/report.period/shows must NOT have fewer than 1 items');
  });
});
