/**
 * The semantic binding a design-system control carries: what
 * the control means, in the user's terms, declared where the page uses it.
 *
 * It uses a room catalog entry's vocabulary (`RoomEntryInfo`'s id, title and
 * description; `ActionEffect`; `destructive`), so to the generator a page
 * control and a room entry look the same. What is never written: the input
 * schema, which is derived from the control's own props, and where the control
 * is, which the generator derives from the page's component tree.
 */

import type { ActionEffect } from './effect.js';
import type { AgentBinding, AgentItem, AgentItemDue, AgentProp, NonAgentBinding } from '@ouispec/contract';

// The binding's shapes are the contract's (`agent-binding.json`), generated from its schema.
export type { AgentBinding, AgentItem, AgentItemDue, AgentProp, NonAgentBinding };

/**
 * A date-time as the contract takes one (`AgentItemDue.at`): ISO-8601 in its RFC 3339 form, with seconds and
 * an offset, its day held to its month and leap years. The schema's `pattern`, word for word (a test holds the
 * two to one corpus): this entry reads no schema, so a browser bundle carries none.
 */
const DATE_TIME =
  /^(\d{4}-(0[13578]|1[02])-(0[1-9]|[12]\d|3[01])|\d{4}-(0[469]|11)-(0[1-9]|[12]\d|30)|\d{4}-02-(0[1-9]|1\d|2[0-8])|(\d{2}(0[48]|[2468][048]|[13579][26])|([02468][048]|[13579][26])00)-02-29)T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

/** Whether `value` is a date-time the contract takes: `2026-03-01T17:00:00Z`, `2026-03-01T09:00:00.000-08:00`. */
export function isItemDateTime(value: unknown): value is string {
  return typeof value === 'string' && DATE_TIME.test(value);
}

/**
 * Why a row's `due` is not one the contract takes (`AgentItemDue`), naming the field at `where` (`item.due`),
 * or null when it is. A due the page state cannot trust is never reported: a malformed one is refused here,
 * where it is declared or reported, rather than read as a date.
 */
export function itemDueProblem(due: unknown, where = 'item.due'): string | null {
  if (due === null || typeof due !== 'object' || Array.isArray(due)) {
    return `${where} must be { at, overdue }, not ${due === null ? 'null' : Array.isArray(due) ? 'an array' : typeof due}`;
  }
  const extra = Object.keys(due).filter(k => k !== 'at' && k !== 'overdue');
  if (extra.length) return `${where} has ${extra.map(k => `"${k}"`).join(', ')}, which a due date does not define (only at and overdue)`;
  const { at, overdue } = due as Record<string, unknown>;
  if (!isItemDateTime(at)) {
    return `${where}.at must be an ISO-8601 date-time with seconds and its offset, like "2026-03-01T17:00:00Z", not ${at === undefined ? 'missing' : JSON.stringify(at)}`;
  }
  if (typeof overdue !== 'boolean') {
    return `${where}.overdue must be true or false, not ${overdue === undefined ? 'missing' : JSON.stringify(overdue)}`;
  }
  return null;
}

/** A row's due date when it is one the contract takes, else undefined: what the page state reports of it. */
export function itemDue(item: Pick<AgentItem, 'due'> | undefined | null): AgentItemDue | undefined {
  const due = item?.due;
  if (due === undefined || itemDueProblem(due) !== null) return undefined;
  return { at: due.at, overdue: due.overdue };
}

/**
 * The due date a row of the page state carries, when the contract takes it: a list's row its own
 * (`PageStateRow.due`), a display's row (`shown`) its item's. Undefined for any other row.
 */
export function rowDue(row: unknown): AgentItemDue | undefined {
  if (row === null || typeof row !== 'object') return undefined;
  const own = row as { due?: unknown; item?: unknown };
  if (own.due !== undefined) return itemDue(own as Pick<AgentItem, 'due'>);
  if (own.item !== null && typeof own.item === 'object') return itemDue(own.item as Pick<AgentItem, 'due'>);
  return undefined;
}

/**
 * A due date as text the model reads (the page digest a stored answer keeps): `overdue since 2026-03-01`, or
 * `due 2026-04-01`. The day is the one `at` writes, in its own offset; the page state carries `at` whole.
 */
export function itemDueText(due: AgentItemDue): string {
  return `${due.overdue ? 'overdue since' : 'due'} ${due.at.slice(0, 10)}`;
}

/**
 * What using the control does.
 * @deprecated Since 0.8: the one vocabulary is `ActionEffect`. Kept for one minor.
 */
export type BindingEffect = ActionEffect;

/**
 * The `agent` prop of a composite with several callbacks (a card with open,
 * duplicate and delete): one binding per slot, and the row they all belong to.
 */
export type AgentSlots<Slot extends string> = { item?: AgentItem } & { [K in Slot]?: AgentProp };

/**
 * One slot's binding of a composite's `agent` prop, with the row the whole
 * composite is (a card's voice, a missing font's replacements) carried into
 * it. A composite registers each slot with this, never with `agent?.slot`:
 * the generator reads `item` beside the slots, so a slot registered without
 * it is a row-keyed action whose rows the page never reports.
 */
export function slotBinding<Slot extends string>(
  slots: AgentSlots<Slot> | undefined | null,
  slot: Slot,
): AgentProp | undefined {
  const prop = slots?.[slot] as AgentProp | undefined;
  if (!prop || isNonAgent(prop) || !slots?.item || prop.item) return prop;
  return { ...prop, item: slots.item };
}

export function isNonAgent(prop: AgentProp | undefined | null): prop is NonAgentBinding {
  return !!prop && typeof (prop as NonAgentBinding).nonAgent === 'string';
}

export function isAgentBinding(prop: unknown): prop is AgentBinding {
  return (
    !!prop &&
    typeof prop === 'object' &&
    typeof (prop as AgentBinding).id === 'string' &&
    typeof (prop as AgentBinding).description === 'string'
  );
}

/** Dotted lower-kebab segments, at least two: `area.control`. */
export const BINDING_ID_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;

/** Longest tool name assistant runtimes accept. */
export const MAX_TOOL_NAME_LENGTH = 64;

/** The tool name for a binding or room entry id: `voices.detail.engine` → `voices_detail_engine`. */
export function toolName(id: string): string {
  return id.replace(/[.\-/]/g, '_');
}

/** Why an id is not a valid binding id, or null. */
export function bindingIdProblem(id: string): string | null {
  if (!BINDING_ID_PATTERN.test(id)) {
    return `"${id}" must be dotted lower-kebab with at least two segments, like "voices.library"`;
  }
  if (toolName(id).length > MAX_TOOL_NAME_LENGTH) {
    return `"${id}" makes a tool name longer than ${MAX_TOOL_NAME_LENGTH} characters`;
  }
  return null;
}
