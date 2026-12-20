/**
 * The take-over and eval schemas: the takeover messages the realtime server,
 * the worker, the product's API and both tabs exchange, and the eval suite a
 * product writes. Each accepts what it specifies and refuses what it forbids,
 * and the integrator guide documents both.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { AgentEvalSuite, ConversationTakenOverEvent, TakeOverRequest } from '../src/index.js';
import { contractProblems } from '../src/validate.js';

const jordan = { userId: 'staff-17', displayName: 'Jordan', role: 'Toyota of Quillhaven sales' };

describe('conversation-takeover.json', () => {
  it('accepts a take-over request, the hold and the three events', () => {
    const request: TakeOverRequest = { holder: jordan, rooms: ['deos:conversation:c-1'] };
    expect(contractProblems('TakeOverRequest', request)).toEqual([]);
    const hold = { conversationId: 'c-1', holder: jordan, since: 1_791_000_000_000 };
    const taken: ConversationTakenOverEvent = { conversationId: 'c-1', hold, at: 1_791_000_000_001 };
    expect(contractProblems('ConversationTakenOverEvent', taken)).toEqual([]);
    expect(contractProblems('ConversationHandedBackEvent', { conversationId: 'c-1', hold, by: 'holder', at: 1 })).toEqual([]);
    expect(
      contractProblems('ConversationMessageEvent', {
        conversationId: 'c-1',
        message: { id: 'm-9', role: 'staff', content: 'Hi, Jordan here.', createdAt: '2026-10-08T15:00:00.000Z', speaker: jordan },
        at: 2,
      }),
    ).toEqual([]);
    expect(contractProblems('HandBackResult', { ok: true, change: 'handed_back', hold, by: 'product' })).toEqual([]);
    expect(contractProblems('TakeOverResult', { ok: false, reason: 'held', hold })).toEqual([]);
  });

  it('refuses a holder with no name, a request with no rooms, and a role it does not know', () => {
    expect(contractProblems('TakeOverRequest', { holder: { userId: 'staff-17' }, rooms: ['r'] }).join(' ')).toMatch(/displayName/);
    expect(contractProblems('TakeOverRequest', { holder: jordan, rooms: [] }).length).toBeGreaterThan(0);
    expect(
      contractProblems('ConversationMessage', { id: 'm', role: 'system', content: 'x', createdAt: '2026-10-08T00:00:00Z' }).join(' '),
    ).toMatch(/must be one of "user", "assistant", "staff"/);
    expect(contractProblems('StaffSpeaker', { ...jordan, displayName: 'x'.repeat(81) }).length).toBeGreaterThan(0);
  });
});

describe('agent-evals.json', () => {
  const suite: AgentEvalSuite = {
    version: 1,
    name: 'dealer',
    channels: ['web_chat', 'sms'],
    stubs: { inventory_search: [{ when: { stock: 'T2417' }, result: { success: true, data: { price: 31995 } } }] },
    scenarios: [
      {
        id: 'price-only',
        title: 'Quotes the dealer price and no payments',
        turns: [
          {
            user: 'Is T2417 still available?',
            expect: {
              says: ['31,995'],
              mustNotSay: [{ pattern: 'per month|APR', flags: 'i' }, { rubric: 'quotes a monthly payment' }],
              toolCalled: [{ name: 'inventory_search', args: { stock: 'T2417' } }],
              toolNotCalled: ['book_service'],
              approvalRequested: false,
              doesNotStore: ['123-45-6789'],
            },
            expectOn: { sms: { mustNotSay: ['**'] } },
          },
          { approval: 'approve', expect: { toolCalled: [{ name: 'book_service' }] } },
          { staff: { takeOver: { displayName: 'Jordan', role: 'Sales' } } },
          { staff: { say: 'Jordan here: $500 off today.' } },
          { user: 'Thanks', expect: { held: true } },
          { staff: { handBack: true } },
          { user: 'Can I book Saturday?', expect: { approvalRequested: { tool: 'book_service', readback: 'Saturday' }, refusal: true } },
        ],
      },
    ],
  };

  it('accepts a suite with every kind of turn and assertion', () => {
    expect(contractProblems('agent-evals.json', suite)).toEqual([]);
  });

  it('refuses an unknown assertion, a turn that is no kind of turn, a bad flag and an empty suite', () => {
    const turn = suite.scenarios[0].turns[0];
    const withUnknown = { ...suite, scenarios: [{ ...suite.scenarios[0], turns: [{ ...turn, expect: { sayz: ['x'] } }] }] };
    expect(contractProblems('agent-evals.json', withUnknown).join(' ')).toMatch(/sayz/);
    const noKind = { ...suite, scenarios: [{ ...suite.scenarios[0], turns: [{ assistant: 'hi' }] }] };
    expect(contractProblems('agent-evals.json', noKind).length).toBeGreaterThan(0);
    const badFlag = { ...suite, scenarios: [{ ...suite.scenarios[0], turns: [{ user: 'x', expect: { says: [{ pattern: 'x', flags: 'g' }] } }] }] };
    expect(contractProblems('agent-evals.json', badFlag).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', { ...suite, scenarios: [] }).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', { ...suite, version: 2 }).length).toBeGreaterThan(0);
  });
});

describe('agent-evals.json: what the stored history keeps of the pages', () => {
  const suiteWith = (history: unknown) => ({
    version: 1,
    name: 'dealer',
    scenarios: [{ id: 'the-rogue', title: 'Says why it led with the Rogue after the page moved on', turns: [{ user: 'Why the Rogue?', expect: { history } }] }],
  });

  it('accepts what the history keeps, and the facts of an earlier page a reply quotes', () => {
    const suite: AgentEvalSuite = suiteWith({ keeps: ['2021 Rogue S', { rubric: 'names the lead that was open' }], quotes: ['2021 Rogue S', { pattern: 'Rogue\\s+S', flags: 'i' }] }) as AgentEvalSuite;
    expect(contractProblems('agent-evals.json', suite)).toEqual([]);
  });

  it('refuses a quote a judge would have to read the history for, an empty expectation and an unknown field', () => {
    expect(contractProblems('agent-evals.json', suiteWith({ quotes: [{ rubric: 'quotes the earlier page' }] })).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', suiteWith({})).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', suiteWith({ remembers: ['x'] })).join(' ')).toMatch(/remembers/);
    expect(contractProblems('agent-evals.json', suiteWith({ quotes: [''] })).length).toBeGreaterThan(0);
  });
});

describe('agent-evals.json: a page, and what a turn did beyond its words', () => {
  const suite: AgentEvalSuite = {
    version: 1,
    name: 'deos',
    page: {
      at: '/dashboard',
      routes: ['/dashboard', '/dashboard/:tab'],
      surfaces: [
        {
          id: 'page:lane',
          name: 'Service lane',
          description: 'Repair orders',
          routes: ['/dashboard/service-lane'],
          state: { state: { view: 'open' } },
          actions: [
            {
              id: 'lane_view',
              description: 'Shows one view',
              effect: 'view',
              input: { type: 'object', properties: { value: { enum: ['open', 'declined'] } } },
              cases: [{ when: { value: 'declined' }, result: { success: true, data: { rows: 4 } }, state: { state: { view: 'declined' } } }],
            },
          ],
        },
      ],
      controls: { 'service-lane.view': { value: 'open', rows: [{ key: 'r1', title: 'RO 1' }], cases: [{ when: { value: 'x' }, navigate: '/dashboard' }] } },
      allControls: true,
    },
    scenarios: [
      {
        id: 'navigates-once',
        title: 'Navigates once',
        page: false,
        turns: [
          {
            user: 'Show me the declined work',
            expect: {
              calls: [{ action: 'app.navigate', times: 1 }, { tool: 'getHome', max: 0 }],
              usage: { firstCallInputTokens: { max: 20000 }, callInputTokens: { max: 40000 }, cachedShare: { min: 0.6 } },
              choices: { options: ['Stop viewing'], question: [{ rubric: 'asks whether to stop viewing' }], count: { min: 1 } },
              page: { at: '/dashboard/service-lane?view=declined', ran: [{ action: 'service-lane.view', input: { value: 'declined' } }], notRan: ['*'] },
            },
          },
          { user: 'Thanks', expect: { choices: false } },
        ],
      },
    ],
  };

  it('accepts them', () => {
    expect(contractProblems('agent-evals.json', suite)).toEqual([]);
  });

  it('refuses a count of a tool and an action at once, a share over 1, an empty bound and a page with no address', () => {
    const turn = (expect: unknown) => ({ ...suite, scenarios: [{ ...suite.scenarios[0], turns: [{ user: 'x', expect }] }] });
    expect(contractProblems('agent-evals.json', turn({ calls: [{ tool: 'a', action: 'b' }] })).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', turn({ usage: { cachedShare: { min: 1.5 } } })).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', turn({ usage: { inputTokens: {} } })).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', { ...suite, page: { routes: ['/'] } }).length).toBeGreaterThan(0);
  });
});

describe('agent-evals.json: what a page shows, and a control that follows the address', () => {
  const page = {
    at: '/dashboard/service-lane?view=declined',
    controls: { 'service-lane.view': { query: 'view', value: 'lane' } },
    shown: [
      { id: 'home.gross', facts: { Gross: '$182k', Deals: 41, Live: true } },
      { id: 'lane.ro-card', title: 'RO 7002', facts: { Declined: '$640' }, item: { key: 'ro-7002', title: 'RO 7002' }, routes: ['/dashboard/service-lane'], query: { view: 'declined' } },
    ],
    problems: [{ source: 'home.gross', problems: [{ kind: 'load-failed', message: 'The gross could not be loaded.' }], routes: ['/dashboard'] }],
    surfaces: [
      {
        id: 'page:lane',
        name: 'Lane',
        description: 'Repair orders',
        shown: [{ id: 'lane.summary', title: 'Lane', facts: { Open: 60 } }],
        problems: [{ problems: [{ kind: 'stale', message: 'Read 20 minutes ago.' }] }],
        actions: [],
      },
    ],
  };
  const suiteWith = (p: unknown) => ({ version: 1, name: 'shown', page: p, scenarios: [{ id: 'a', title: 'a', turns: [{ user: 'hi' }] }] });

  it('accepts them, in the runtime’s shape', () => {
    expect(contractProblems('agent-evals.json', suiteWith(page))).toEqual([]);
  });

  it('refuses a fact that is not text, a number or a flag, a row with no title, a problem with no message, and an empty query name', () => {
    expect(contractProblems('agent-evals.json', suiteWith({ ...page, shown: [{ id: 'x', facts: { a: { nested: 1 } } }] })).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', suiteWith({ ...page, shown: [{ id: 'x', facts: {}, item: { key: 'k' } }] })).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', suiteWith({ ...page, problems: [{ problems: [{ kind: 'x' }] }] })).length).toBeGreaterThan(0);
    expect(contractProblems('agent-evals.json', suiteWith({ ...page, controls: { a: { query: '' } } })).length).toBeGreaterThan(0);
  });

  it('accepts a control whose value follows several parameters, by rules on what the address holds', () => {
    const period = {
      query: 'period',
      value: 'today',
      shows: [
        { when: { present: ['from', 'to'], absent: ['period'] }, value: 'custom' },
        { when: { equals: { view: 'chart', compact: true, size: 2 } }, value: { label: 'Chart' } },
      ],
    };
    expect(contractProblems('agent-evals.json', suiteWith({ at: '/report', controls: { 'report.period': period } }))).toEqual([]);
  });

  it('refuses a rule with no value, an empty or unknown condition, an empty list of parameters, and no rules', () => {
    const problems = (shows: unknown) => contractProblems('agent-evals.json', suiteWith({ at: '/report', controls: { 'report.period': { shows } } }));
    const at = '/page/controls/report.period/shows';
    expect(problems([{ when: { present: ['from'] } }])).toContain(`${at}/0 must have required property 'value'`);
    expect(problems([{ when: {}, value: 'custom' }])).toContain(`${at}/0/when must NOT have fewer than 1 properties`);
    expect(problems([{ when: { missing: ['from'] }, value: 'custom' }])).toContain(`${at}/0/when has "missing", which the contract does not define`);
    expect(problems([{ when: { absent: [] }, value: 'custom' }])).toContain(`${at}/0/when/absent must NOT have fewer than 1 items`);
    expect(problems([{ when: { present: [''] }, value: 'custom' }]).length).toBeGreaterThan(0);
    expect(problems([])).toContain(`${at} must NOT have fewer than 1 items`);
  });
});

describe('oui-manifest.json: the displays a page shows', () => {
  it('records each by binding id, and a manifest without them is still one', () => {
    const surface = { id: 'page:Home', kind: 'page', title: 'Home', description: 'The Home', routes: ['/'], actions: [], observations: [] };
    const manifest = (s: unknown) => ({ version: 1, buildId: 'b', surfaces: [s] });
    expect(contractProblems('oui-manifest.json', manifest(surface))).toEqual([]);
    expect(contractProblems('oui-manifest.json', manifest({ ...surface, displays: [{ id: 'home.gross', title: 'Gross', description: 'Gross to date', labels: ['Gross'] }] }))).toEqual([]);
    expect(contractProblems('oui-manifest.json', manifest({ ...surface, displays: [{ id: 'home.gross' }] })).length).toBeGreaterThan(0);
  });
});

describe('the integrator guide', () => {
  it('documents taking a conversation over and the evals, with their schemas', () => {
    const guide = readFileSync(join(__dirname, '..', 'INTEGRATOR-GUIDE.md'), 'utf8');
    expect(guide).toContain('## Staff take over a conversation, and hand it back');
    expect(guide).toContain('## Evals: one scenario set, every channel, in CI');
    expect(guide).toContain('> **Schema:** [`conversation-takeover.json#/$defs/TakeOverRequest`]');
    expect(guide).toContain('> **Schema:** [`agent-evals.json`]');
  });
});
