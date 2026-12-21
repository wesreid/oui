/**
 * A row's typed due date (`AgentItem.due`): when the row is, or was, due, and whether it is overdue, as the
 * app's own data says. Its `at` is an ISO-8601 date-time with seconds and its offset; anything else is refused
 * with the field named, and a row without one is held to exactly what it was before.
 */
import { describe, expect, it } from 'vitest';

import { CONTRACT_SCHEMAS, CONTRACT_TYPES, type AgentBinding, type AgentEvalShown, type AgentItem, type AgentItemDue } from '../src/index.js';
import { contractProblems } from '../src/validate.js';

const item = (due?: unknown) => ({ key: 'inv-1042', title: 'Invoice 1042', ...(due !== undefined ? { due } : {}) });

describe('AgentItem.due in the contract', () => {
  it('is an optional typed due date: at and overdue', () => {
    const due: AgentItemDue = { at: '2026-03-01T17:00:00Z', overdue: true };
    const typed: AgentItem = { key: 'inv-1042', title: 'Invoice 1042', due };
    const binding: AgentBinding = { id: 'invoices.open', description: 'Open the invoice', item: typed };
    const shown: AgentEvalShown = { id: 'invoices.card', facts: { Amount: '$1,200' }, item: typed };
    expect(binding.item?.due).toEqual(due);
    expect(shown.item?.due?.overdue).toBe(true);
    expect(CONTRACT_TYPES.AgentItemDue).toBe('agent-binding.json#/$defs/AgentItemDue');
    const schema = CONTRACT_SCHEMAS['agent-binding.json'] as unknown as { $defs: Record<string, { required?: string[]; properties: Record<string, unknown> }> };
    expect(schema.$defs.AgentItem.required).toEqual(['key', 'title']);
    expect(schema.$defs.AgentItemDue.required).toEqual(['at', 'overdue']);
  });

  it('takes ISO-8601 date-times with seconds and an offset', () => {
    for (const at of ['2026-03-01T17:00:00Z', '2026-03-01T09:00:00.000-08:00', '2026-12-31T23:59:59.5+05:30', '2024-02-29T00:00:00Z', '2000-02-29T00:00:00Z', '2026-04-30T00:00:00-00:00']) {
      expect(contractProblems('AgentItem', item({ at, overdue: false })), at).toEqual([]);
    }
  });

  it('leaves a row without one exactly as it was', () => {
    expect(contractProblems('AgentItem', item())).toEqual([]);
    expect(contractProblems('AgentItem', { ...item(), description: 'Net 30' })).toEqual([]);
  });

  it('refuses a malformed at, naming the field and the value, once', () => {
    for (const at of ['next Tuesday', '2026-03-01', '2026-03-01T17:00:00', '2026-03-01 17:00:00Z', '2026-03-01t17:00:00z', '2026-03-01T17:00Z', '2026-02-30T00:00:00Z', '2025-02-29T00:00:00Z', '1900-02-29T00:00:00Z', '2026-04-31T00:00:00Z', '2026-13-01T00:00:00Z', '2026-03-01T24:00:00Z', '2026-03-01T17:00:00+0100']) {
      expect(contractProblems('AgentItem', item({ at, overdue: true })), at).toEqual([
        `/due/at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not ${JSON.stringify(at)}`,
      ]);
    }
    expect(contractProblems('AgentItem', item({ at: 1767225600000, overdue: true }))).toEqual(['/due/at must be string']);
  });

  it('refuses a due without both fields, an overdue that is not a boolean, and fields it does not define', () => {
    expect(contractProblems('AgentItem', item({ at: '2026-03-01T17:00:00Z' }))).toEqual(["/due must have required property 'overdue'"]);
    expect(contractProblems('AgentItem', item({ overdue: true }))).toEqual(["/due must have required property 'at'"]);
    expect(contractProblems('AgentItem', item({ at: '2026-03-01T17:00:00Z', overdue: 'yes' }))).toEqual(['/due/overdue must be boolean']);
    expect(contractProblems('AgentItem', item({ at: '2026-03-01T17:00:00Z', overdue: true, daysLate: 3 }))).toEqual([
      '/due has "daysLate", which the contract does not define',
    ]);
    expect(contractProblems('AgentItem', item('2026-03-01T17:00:00Z'))).toEqual(['/due must be object']);
  });

  it('is checked wherever an item is: a binding, an eval display, an eval list control’s rows', () => {
    const bad = { at: '03/01/2026', overdue: true };
    expect(contractProblems('AgentBinding', { id: 'invoices.open', description: 'Open the invoice', item: item(bad) })).toEqual([
      '/item/due/at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "03/01/2026"',
    ]);
    expect(contractProblems('AgentEvalShown', { id: 'invoices.card', facts: {}, item: item(bad) })).toEqual([
      '/item/due/at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "03/01/2026"',
    ]);
    const control = (due: unknown) => ({ rows: [{ key: 'task-7', title: 'Renew the certificate', due }] });
    expect(contractProblems('AgentEvalPageControl', control({ at: '2026-04-01T09:00:00Z', overdue: false }))).toEqual([]);
    expect(contractProblems('AgentEvalPageControl', control(bad))).toEqual([
      '/rows/0/due/at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not "03/01/2026"',
    ]);
  });
});
