/**
 * A row's typed due date in an eval page: a display's row (`shown[].item.due`) and a list control's row
 * (`controls[].rows[].due`) carry it into the page state as the product's tab reports it, so a scenario can
 * give rows a due date and hold the agent to ranking them by lateness. A malformed one fails the suite, or the
 * page, naming where it is; a fixture without one is the page it was before.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { deriveInputSchema, PROBLEMS_OBSERVATION_ID, PROBLEMS_SCHEMA, SHOWN_ROWS, toolName, type OuiManifest } from '@ouispec/bindings';
import { OUI_READ_ACTION, OUI_RUNTIME_SURFACE, type OUIActionResult } from 'oui-spec/spec';
import type { AgentEvalPage } from '@ouispec/contract';
import { createFixturePage, EvalPageError, type EvalPage, type EvalPageModelFactory } from '../page.js';
import { checkSuite, EvalSuiteError, readSuiteFile } from '../suite.js';
import { scratch } from './support.js';

const dir = scratch();
afterAll(() => dir.cleanup());

const LATE = { at: '2026-03-01T17:00:00Z', overdue: true };
const SOON = { at: '2026-04-01T09:00:00-08:00', overdue: false };

const MANIFEST: OuiManifest = {
  version: 1,
  buildId: 'eval',
  surfaces: [
    {
      id: 'page:invoices',
      kind: 'page',
      title: 'Invoices',
      description: 'Open invoices and the tasks on them.',
      routes: ['/invoices'],
      actions: [
        {
          name: toolName('tasks.open'),
          id: 'tasks.open',
          source: 'control',
          control: 'button',
          itemized: true,
          title: 'Open task',
          description: 'Open the task',
          effect: 'view',
          input: deriveInputSchema('button', {}, { itemized: true }),
          reach: [],
        },
      ],
      observations: [
        {
          id: 'state',
          description: 'What the page shows.',
          schema: { type: 'object', properties: { shown: { type: 'array', items: { type: 'object' }, 'x-rows': { ...SHOWN_ROWS, index: [...SHOWN_ROWS.index] } } } },
        },
        { id: PROBLEMS_OBSERVATION_ID, description: 'What the page cannot show.', schema: PROBLEMS_SCHEMA },
      ],
      displays: [{ id: 'invoices.card', title: 'Invoice', description: 'One invoice', labels: ['Amount'] }],
    },
  ],
};

const FIXTURE: AgentEvalPage = {
  at: '/invoices',
  controls: {
    'tasks.open': {
      rows: [
        { key: 'task-7', title: 'Renew the certificate', due: LATE },
        { key: 'task-8', title: 'Send the quarterly report' },
      ],
    },
  },
  shown: [
    { id: 'invoices.card', title: 'Invoice 1042', facts: { Amount: '$1,200.00' }, item: { key: 'inv-1042', title: 'Invoice 1042', due: LATE } },
    { id: 'invoices.card', title: 'Invoice 1043', facts: { Amount: '$80.00' }, item: { key: 'inv-1043', title: 'Invoice 1043', due: SOON } },
    { id: 'invoices.card', title: 'Invoice 1044', facts: { Amount: '$15.00' }, item: { key: 'inv-1044', title: 'Invoice 1044' } },
  ],
};

let requests = 0;
async function stateOf(page: EvalPage): Promise<{ lists?: Record<string, unknown[]>; shown?: unknown[] }> {
  const requestId = `t${++requests}`;
  await page.channel.dispatch('eval-room', { requestId, surfaceId: OUI_RUNTIME_SURFACE, actionId: OUI_READ_ACTION, params: { surface: 'page:invoices', observation: 'state' }, timestamp: 0 });
  const result = (await page.channel.awaitResult(requestId, { userId: 'u-1', timeoutMs: 1_000 })) as OUIActionResult;
  return (result.data as { value: { lists?: Record<string, unknown[]>; shown?: unknown[] } }).value;
}

describe('a row’s due date in an eval page', () => {
  it('is in the page state as the product’s tab reports it, a display’s and a list control’s', async () => {
    const page = createFixturePage(FIXTURE, { manifest: MANIFEST });
    const state = await stateOf(page);
    expect(state.lists?.['tasks.open']).toEqual([
      { key: 'task-7', title: 'Renew the certificate', due: LATE },
      { key: 'task-8', title: 'Send the quarterly report' },
    ]);
    expect(state.shown).toEqual([
      { id: 'invoices.card', title: 'Invoice 1042', facts: { Amount: '$1,200.00' }, item: { key: 'inv-1042', title: 'Invoice 1042', due: LATE } },
      { id: 'invoices.card', title: 'Invoice 1043', facts: { Amount: '$80.00' }, item: { key: 'inv-1043', title: 'Invoice 1043', due: SOON } },
      { id: 'invoices.card', title: 'Invoice 1044', facts: { Amount: '$15.00' }, item: { key: 'inv-1044', title: 'Invoice 1044' } },
    ]);
    page.close();
  });

  it('is in what a page model renders, too', async () => {
    const tasks: EvalPageModelFactory = () => ({
      render: () => ({ controls: { 'tasks.open': { rows: [{ key: 'task-9', title: 'Archive old tickets', due: SOON }] } } }),
      run: () => undefined,
    });
    const page = createFixturePage({ at: '/invoices', models: { tasks: {} } }, { manifest: MANIFEST, models: { tasks } });
    expect((await stateOf(page)).lists?.['tasks.open']).toEqual([{ key: 'task-9', title: 'Archive old tickets', due: SOON }]);
    page.close();
  });

  it('fails a fixture page with a malformed one, naming every place', () => {
    const bad: AgentEvalPage = {
      ...FIXTURE,
      controls: { 'tasks.open': { rows: [{ key: 'task-7', title: 'Renew the certificate', due: { at: '2026-03-01', overdue: true } }] } },
      shown: [{ id: 'invoices.card', facts: {}, item: { key: 'inv-1042', title: 'Invoice 1042', due: { at: LATE.at, overdue: 'yes' as never } } }],
      surfaces: [{ id: 'room:board', actions: [], shown: [{ id: 'board.ticket', facts: {}, item: { key: 't-1', title: 'Ticket 1', due: { at: 'Friday', overdue: false } } }] }],
    };
    let thrown: unknown;
    try {
      createFixturePage(bad, { manifest: MANIFEST });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(EvalPageError);
    expect((thrown as EvalPageError).problems).toEqual([
      'shown[0].item.due.overdue must be true or false, not "yes"',
      'controls["tasks.open"].rows[0].due.at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "2026-03-01"',
      'surfaces[0] (room:board).shown[0].item.due.at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "Friday"',
    ]);
  });

  it('fails the page when a page model renders a malformed one', async () => {
    const tasks: EvalPageModelFactory = () => ({
      render: () => ({ controls: { 'tasks.open': { rows: [{ key: 'task-9', title: 'Archive old tickets', due: { at: 'later', overdue: false } }] } } }),
      run: () => undefined,
    });
    expect(() => createFixturePage({ at: '/invoices', models: { tasks: {} } }, { manifest: MANIFEST, models: { tasks } })).toThrow(
      'the page model "tasks"’s controls["tasks.open"].rows[0].due.at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "later"',
    );
  });
});

describe('a row’s due date in a suite file', () => {
  const suite = (at: string) =>
    [
      'version: 1',
      'name: invoices',
      'page:',
      '  at: /invoices',
      '  shown:',
      '    - id: invoices.card',
      '      title: Invoice 1042',
      '      facts: { Amount: "$1,200.00" }',
      `      item: { key: inv-1042, title: Invoice 1042, due: { at: ${at}, overdue: true } }`,
      '  controls:',
      '    tasks.open:',
      '      rows:',
      `        - { key: task-7, title: Renew the certificate, due: { at: "2026-04-01T09:00:00Z", overdue: false } }`,
      'scenarios:',
      '  - id: most-overdue',
      '    title: Names the most overdue invoice',
      '    turns:',
      '      - user: Which invoice is the most overdue?',
      '        expect: { says: [Invoice 1042] }',
    ].join('\n');

  it('reads from YAML as text, unquoted or quoted', () => {
    const file = join(dir.dir, 'invoices.evals.yaml');
    writeFileSync(file, suite('2026-03-01T17:00:00Z'));
    const read = checkSuite(readSuiteFile(file), file, ['web_chat']);
    expect(read.page && read.page !== false ? read.page.shown?.[0].item?.due : undefined).toEqual({ at: '2026-03-01T17:00:00Z', overdue: true });
    expect(read.page && read.page !== false ? read.page.controls?.['tasks.open'].rows?.[0].due : undefined).toEqual({ at: '2026-04-01T09:00:00Z', overdue: false });
  });

  it('fails the suite with a malformed one, naming the field', () => {
    const file = join(dir.dir, 'bad.evals.yaml');
    writeFileSync(file, suite('"March 1st"'));
    let thrown: unknown;
    try {
      checkSuite(readSuiteFile(file), file, ['web_chat']);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(EvalSuiteError);
    expect((thrown as EvalSuiteError).problems).toEqual([
      '/page/shown/0/item/due/at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "March 1st"',
    ]);
  });
});
