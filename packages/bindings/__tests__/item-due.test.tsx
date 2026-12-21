/**
 * A row's typed due date (`AgentItem.due`), from the app's binding to the page state.
 *
 * An app sets `due` on a row's `item` (a control's `agent` prop, a display's `useAgentFacts`), and the page
 * state carries it with the row: a list's row (`lists`) and a display's row (`shown`). OUI never computes
 * it. A due the contract does not take is never reported as a date: the row is reported without it, and the
 * defect is reported once, naming the row and the field. A row without one is reported exactly as before.
 */
import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createSurfaceRuntime } from 'oui-spec/core';
import { afterEach, describe, expect, it } from 'vitest';
import { contractProblems } from '@ouispec/contract/validate';

import {
  createBindingRegistry,
  deriveInputSchema,
  isItemDateTime,
  itemDue,
  itemDueProblem,
  itemDueText,
  rowDue,
  slotBinding,
  type AgentItem,
  type ControlRegistration,
  type OuiManifest,
  type RegistryChange,
} from '../src/index.js';
import { connectBindings, pageState, type BindingDefect } from '../src/oui.js';
import { AgentBindingProvider, useAgentBinding, useAgentFacts } from '../src/react.js';

const LATE = { at: '2026-03-01T17:00:00Z', overdue: true };
const SOON = { at: '2026-04-01T09:00:00.000-08:00', overdue: false };

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

describe('a due date the contract takes', () => {
  // Every value the bindings take, the contract's schema takes, and the other way round.
  const CORPUS = [
    '2026-03-01T17:00:00Z',
    '2026-03-01T09:00:00.000-08:00',
    '2026-12-31T23:59:59.5+05:30',
    '2024-02-29T00:00:00Z',
    '2000-02-29T00:00:00Z',
    '1900-02-29T00:00:00Z',
    '2025-02-29T00:00:00Z',
    '2026-04-30T00:00:00Z',
    '2026-04-31T00:00:00Z',
    '2026-03-01',
    '2026-03-01T17:00:00',
    '2026-03-01 17:00:00Z',
    '2026-03-01t17:00:00z',
    '2026-03-01T17:00Z',
    '2026-03-01T24:00:00Z',
    '2026-03-01T17:00:60Z',
    '2026-03-01T17:00:00+0100',
    '2026-03-01T17:00:00+24:00',
    'next Tuesday',
    '',
  ];

  it('is the one the contract’s schema takes', () => {
    for (const at of CORPUS) {
      const schemaTakes = contractProblems('AgentItemDue', { at, overdue: true }).length === 0;
      expect(isItemDateTime(at), at).toBe(schemaTakes);
    }
    expect(isItemDateTime(1767225600000)).toBe(false);
    expect(isItemDateTime(undefined)).toBe(false);
  });

  it('says what is wrong with one, naming the field', () => {
    expect(itemDueProblem(LATE)).toBeNull();
    expect(itemDueProblem({ at: 'tomorrow', overdue: false })).toBe(
      'item.due.at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "tomorrow"',
    );
    expect(itemDueProblem({ overdue: false }, 'rows[2].due')).toBe(
      'rows[2].due.at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not missing',
    );
    expect(itemDueProblem({ at: LATE.at, overdue: 'yes' })).toBe('item.due.overdue must be true or false, not "yes"');
    expect(itemDueProblem({ at: LATE.at })).toBe('item.due.overdue must be true or false, not missing');
    expect(itemDueProblem({ ...LATE, daysLate: 3 })).toBe('item.due has "daysLate", which a due date does not define (only at and overdue)');
    expect(itemDueProblem('2026-03-01T17:00:00Z')).toBe('item.due must be { at, overdue }, not string');
    expect(itemDueProblem(null)).toBe('item.due must be { at, overdue }, not null');
  });

  it('is read from a row only when the contract takes it, and written compactly for text', () => {
    expect(itemDue({ due: LATE })).toEqual(LATE);
    expect(itemDue({ due: { at: 'soon', overdue: true } })).toBeUndefined();
    expect(itemDue({})).toBeUndefined();
    expect(itemDue(undefined)).toBeUndefined();
    expect(rowDue({ key: 'inv-1', title: 'Invoice 1', due: SOON })).toEqual(SOON);
    expect(rowDue({ id: 'invoices.card', item: { key: 'inv-1', title: 'Invoice 1', due: LATE } })).toEqual(LATE);
    expect(rowDue({ key: 'inv-1', title: 'Invoice 1' })).toBeUndefined();
    expect(rowDue('3 more rows')).toBeUndefined();
    expect(itemDueText(LATE)).toBe('overdue since 2026-03-01');
    expect(itemDueText(SOON)).toBe('due 2026-04-01');
  });
});

describe('a list’s row with a due date, in the page state', () => {
  const row = (key: string, due?: unknown): ControlRegistration => ({
    id: 'invoices.open',
    kind: 'button',
    title: 'Open',
    valueSchema: null,
    item: { key, title: `Invoice ${key}`, ...(due !== undefined ? { due: due as AgentItem['due'] } : {}) },
    run: () => ({ ok: true }),
  });

  it('carries it with the row, and leaves a row without one as it was', () => {
    expect(pageState([row('1042', LATE), row('1043', SOON), row('1044')]).lists['invoices.open']).toEqual([
      { key: '1042', title: 'Invoice 1042', due: LATE },
      { key: '1043', title: 'Invoice 1043', due: SOON },
      { key: '1044', title: 'Invoice 1044' },
    ]);
  });

  it('never reports one the contract does not take', () => {
    expect(pageState([row('1042', { at: 'last week', overdue: true })]).lists['invoices.open']).toEqual([{ key: '1042', title: 'Invoice 1042' }]);
  });

  it('is a change of what the page shows when it changes, and none when it stays', async () => {
    const registry = createBindingRegistry();
    const heard: RegistryChange[] = [];
    registry.subscribe(change => heard.push(change));
    const handle = registry.registerControl(row('1042', SOON));
    await flush();
    heard.length = 0;

    handle.update({ item: { key: '1042', title: 'Invoice 1042', due: SOON } });
    await flush();
    expect(heard).toEqual([]);

    handle.update({ item: { key: '1042', title: 'Invoice 1042', due: { ...SOON, overdue: true } } });
    await flush();
    expect(heard).toEqual(['values']);
    expect(pageState(registry.controls()).lists['invoices.open']).toEqual([{ key: '1042', title: 'Invoice 1042', due: { ...SOON, overdue: true } }]);

    handle.update({ item: { key: '1042', title: 'Invoice 1042' } });
    await flush();
    expect(heard).toEqual(['values', 'values']);
    expect(pageState(registry.controls()).lists['invoices.open']).toEqual([{ key: '1042', title: 'Invoice 1042' }]);
  });
});

describe('an app sets it through its bindings', () => {
  const manifest: OuiManifest = {
    version: 1,
    buildId: 'test',
    surfaces: [
      {
        id: 'page:InvoicesPage',
        kind: 'page',
        title: 'Invoices',
        description: 'Open invoices',
        routes: ['/invoices'],
        actions: [
          {
            name: 'invoices_open',
            id: 'invoices.open',
            source: 'control',
            control: 'button',
            title: 'Open',
            description: 'Open the invoice',
            input: deriveInputSchema('button', {}, { itemized: true }),
            itemized: true,
            reach: [],
          },
        ],
        observations: [{ id: 'state', description: 'What the page shows', schema: { type: 'object' } }],
      },
    ],
  };

  let disconnect: (() => void) | null = null;
  afterEach(() => {
    disconnect?.();
    disconnect = null;
  });

  function InvoiceRow({ invoice }: { invoice: AgentItem }) {
    useAgentBinding({ agent: { id: 'invoices.open', description: 'Open the invoice', item: invoice }, kind: 'button', title: 'Open', run: () => undefined });
    return null;
  }

  function InvoiceCard({ invoice, amount }: { invoice: AgentItem; amount: string }) {
    // A composite's slots carry the row they belong to, its due date included.
    const agent = slotBinding({ item: invoice, card: { id: 'invoices.card', description: 'One invoice' } }, 'card');
    useAgentFacts(agent, invoice.title, { Amount: amount });
    return null;
  }

  async function mount(children: ReactNode) {
    const registry = createBindingRegistry();
    const runtime = createSurfaceRuntime({ announce: false, settle: { quietMs: 0, timeoutMs: 50 } });
    const defects: BindingDefect[] = [];
    disconnect = connectBindings({ registry, runtime, manifest, onDefect: d => defects.push(d) });
    render(<AgentBindingProvider registry={registry}>{children}</AgentBindingProvider>);
    await act(async () => new Promise(r => setTimeout(r, 0)));
    const state = () => runtime.snapshot().observations['page:InvoicesPage'].state as { lists: Record<string, unknown[]>; shown?: unknown[] };
    return { registry, state, defects };
  }

  it('reports a control’s row and a display’s row with their due dates', async () => {
    const { state, defects } = await mount(
      <>
        <InvoiceRow invoice={{ key: 'inv-1042', title: 'Invoice 1042', due: LATE }} />
        <InvoiceRow invoice={{ key: 'inv-1043', title: 'Invoice 1043' }} />
        <InvoiceCard invoice={{ key: 'inv-1042', title: 'Invoice 1042', due: LATE }} amount="$1,200" />
        <InvoiceCard invoice={{ key: 'inv-1043', title: 'Invoice 1043' }} amount="$80" />
      </>,
    );
    expect(state().lists['invoices.open']).toEqual([
      { key: 'inv-1042', title: 'Invoice 1042', due: LATE },
      { key: 'inv-1043', title: 'Invoice 1043' },
    ]);
    expect(state().shown).toEqual([
      { id: 'invoices.card', title: 'Invoice 1042', facts: { Amount: '$1,200' }, item: { key: 'inv-1042', title: 'Invoice 1042', due: LATE } },
      { id: 'invoices.card', title: 'Invoice 1043', facts: { Amount: '$80' }, item: { key: 'inv-1043', title: 'Invoice 1043' } },
    ]);
    expect(defects).toEqual([]);
  });

  it('reports a malformed due as a defect, once, and the row without it', async () => {
    const bad = { at: '2026-03-01', overdue: true };
    const { state, defects } = await mount(
      <>
        <InvoiceRow invoice={{ key: 'inv-1042', title: 'Invoice 1042', due: bad }} />
        <InvoiceCard invoice={{ key: 'inv-1042', title: 'Invoice 1042', due: bad }} amount="$1,200" />
      </>,
    );
    expect(state().lists['invoices.open']).toEqual([{ key: 'inv-1042', title: 'Invoice 1042' }]);
    expect(state().shown).toEqual([{ id: 'invoices.card', title: 'Invoice 1042', facts: { Amount: '$1,200' }, item: { key: 'inv-1042', title: 'Invoice 1042' } }]);
    const why = (id: string) =>
      `${id}: the row "inv-1042"'s item.due.at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "2026-03-01"`;
    expect(defects).toEqual([
      { kind: 'invalid-item-due', id: 'invoices.open', key: 'inv-1042', problem: why('invoices.open') },
      { kind: 'invalid-item-due', id: 'invoices.card', key: 'inv-1042', problem: why('invoices.card') },
    ]);
  });
});
