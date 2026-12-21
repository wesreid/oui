/**
 * A row's typed due date (`AgentItem.due`) in what the model reads.
 *
 * The page state is JSON, so a row's `due` reaches the model as the app set it: `{ at, overdue }`, beside the
 * row's key and title, for a list's rows (`lists`) and a display's rows (`shown`). Over budget, a row cut to
 * its index keeps its due date, so the rows can still be ranked by lateness. The page digest a stored answer
 * keeps writes it after the row's title in brackets: `[overdue since 2026-03-01]`, `[due 2026-04-01]`. A page
 * whose rows have no due date reads exactly as before.
 */
import { describe, expect, it } from 'vitest';
import { SHOWN_ROWS } from '@ouispec/bindings';

import { boundObservations, observationSchemas, observationsText } from '../ui/observations.js';
import { pageDigest } from '../ui/state-digest.js';

const PAGE = 'page:InvoicesPage';
const LATE = { at: '2026-03-01T17:00:00Z', overdue: true };
const SOON = { at: '2026-04-01T09:00:00.000-08:00', overdue: false };

/** Invoice cards, the first two with a due date. */
const card = (i: number) => ({
  id: 'invoices.card',
  title: `Invoice ${1000 + i}`,
  facts: { Customer: `Customer ${i}`, Amount: `$${100 + i}.00`, Terms: 'Net 30', Status: 'Open', Notes: 'Sent by email, reminder scheduled' },
  item: { key: `inv-${1000 + i}`, title: `Invoice ${1000 + i}`, ...(i % 3 === 0 ? { due: LATE } : i % 3 === 1 ? { due: SOON } : {}) },
});
/** Task rows of a list control, as oui-bindings' `pageState` reports them. */
const task = (i: number) => ({ key: `task-${i}`, title: `Task ${i}`, ...(i % 2 === 0 ? { due: LATE } : {}) });

const observations = (shown: unknown[], tasks: unknown[]) => ({ [PAGE]: { state: { values: {}, lists: { 'tasks.open': tasks }, unavailable: [], shown } } });
const schemas = observationSchemas([
  { id: PAGE, observations: [{ id: 'state', schema: { type: 'object', properties: { shown: { type: 'array', 'x-rows': SHOWN_ROWS } } } }] },
]);

type Bounded = { values: Record<string, { state: { shown: unknown[]; lists: Record<string, unknown[]> } }> };

describe('a row’s due date in the page state', () => {
  it('reaches the model as the app set it, when the page state fits', () => {
    const text = observationsText(observations([card(0), card(2)], [task(0), task(1)]), 12_000, { schemas });
    expect(text).toContain('"item":{"key":"inv-1000","title":"Invoice 1000","due":{"at":"2026-03-01T17:00:00Z","overdue":true}}');
    expect(text).toContain('"item":{"key":"inv-1002","title":"Invoice 1002"}}');
    expect(text).toContain('{"key":"task-0","title":"Task 0","due":{"at":"2026-03-01T17:00:00Z","overdue":true}},{"key":"task-1","title":"Task 1"}');
  });

  it('stays on a display’s rows cut to their index, and is absent where a row has none', () => {
    const shown = (boundObservations(observations(Array.from({ length: 60 }, (_, i) => card(i)), []), 6_000, PAGE, { schemas }) as Bounded).values[PAGE].state.shown;
    const indexed = shown.filter((r) => typeof r === 'object' && !(r as { facts?: unknown }).facts) as Array<{ id: string; item: Record<string, unknown> }>;
    expect(indexed.length).toBeGreaterThan(0);
    for (const row of indexed) {
      const i = Number(String(row.item.key).slice(4)) - 1000;
      expect(row).toEqual({ id: 'invoices.card', item: card(i).item });
    }
    expect(indexed.some((r) => !('due' in r.item))).toBe(true);
  });

  it('stays on a list’s rows cut to their index', () => {
    const tasks = Array.from({ length: 300 }, (_, i) => task(i));
    const lists = (boundObservations(observations([], tasks), 6_000, PAGE, { schemas }) as Bounded).values[PAGE].state.lists['tasks.open'];
    const rows = lists.filter((r) => typeof r === 'object') as Array<{ key: string }>;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(tasks.length);
    for (const row of rows) expect(row).toEqual(task(Number(row.key.slice(5))));
  });

  it('is never invented: an index row of a row without one, or with a malformed one, has none', () => {
    const malformed = Array.from({ length: 60 }, (_, i) => ({ ...card(i), item: { key: `inv-${i}`, title: `Invoice ${i}`, due: { at: 'soon', overdue: true } } }));
    const shown = (boundObservations(observations(malformed, []), 4_000, PAGE, { schemas }) as Bounded).values[PAGE].state.shown;
    const indexed = shown.filter((r) => typeof r === 'object' && !(r as { facts?: unknown }).facts) as Array<{ item: Record<string, unknown> }>;
    expect(indexed.length).toBeGreaterThan(0);
    expect(indexed.every((r) => !('due' in r.item))).toBe(true);
  });
});

describe('a row’s due date in the page digest', () => {
  it('follows the row’s title in brackets: overdue since its day, or due on it', () => {
    expect(pageDigest(observations([card(0), card(1), card(2)], [task(0), task(1)]), { surfaceId: PAGE, schemas })).toBe(
      `${PAGE} — Invoice 1000: 3 (Invoice 1000 [overdue since 2026-03-01], Invoice 1001 [due 2026-04-01], Invoice 1002); ` +
        'tasks.open: 2 (Task 0 [overdue since 2026-03-01], Task 1)',
    );
  });

  it('reads as before for rows without one', () => {
    const plain = (i: number) => ({ ...card(i), item: { key: `inv-${i}`, title: `Invoice ${i}` } });
    expect(pageDigest(observations([plain(1), plain(2)], [{ key: 'task-1', title: 'Task 1' }]), { surfaceId: PAGE, schemas })).toBe(
      `${PAGE} — Invoice 1001: 2 (Invoice 1, Invoice 2); tasks.open: 1 (Task 1)`,
    );
  });
});
