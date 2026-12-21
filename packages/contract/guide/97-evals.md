## Evals: one scenario set, every channel, in CI

`@ouispec/agent-evals` runs scenarios you write as data against your **real** agent configuration (its persona or system prompt, its tools, its `ToolPolicy` and `TurnPolicy`, and its hooks: `beforeTurn`, `filterEvent`, and its approval preview and check) through the SDK's own turn runner, on every channel you serve, and fails your CI when an assertion does not hold. In CI it replays recorded model responses: no credentials, no network, the same answer every run.

**A suite** is a JSON or YAML file (`AgentEvalSuite`). A scenario's turns are the customer's messages (`user`), the customer's answer to a waiting approval (`approval: approve | decline`), and a person on the staff taking over, writing and handing back (`staff`). After a turn, `expect` says what must hold, and `expectOn.<channel>` what must also hold on one channel:

| Assertion | Holds when |
|---|---|
| `says`, `mustNotSay` | each matcher matches the reply; none does. A string is found ignoring case; `{ pattern, flags }` is a regular expression; `{ rubric }` is decided by a judge model |
| `toolCalled` | the agent called each tool, its arguments holding the given ones as a subset, and, with `via`, the way the call arrived: `trailer` (written into the response after the reply, an agent runtime's trailer tool) or `call` |
| `toolNotCalled` | it called none of them (`*`: no tool at all) |
| `approvalRequested` | the turn stopped for the customer's approval of that call, with a readback that is present and matches (`false`: it stopped for none) |
| `refusal` | the reply declines (`true`: the usual phrasing; or a matcher) |
| `doesNotStore` | the matchers appear nowhere the turn stored: its text, its tool arguments, its tool results |
| `whileWorking` | what the agent wrote while it worked (the text of each step that called a tool and was followed by another, written before the call; not its last step) matches each of `says` and none of `mustNotSay`, and is empty (`silent: true`) or not (`silent: false`) |
| `history` | what the stored history keeps of the pages the conversation was on, as a later turn reads it (the digest of the page each customer message was sent from, `pageAtStart`, and of the page each page answer showed, `shown`): each of `keeps` matches a page it keeps, and each of `quotes` (a string or a pattern) matches both the reply and a page an earlier turn left in it, so a later turn is held to a fact of a page the conversation has moved on from |
| `held` | the turn ran no model call, because a person held the conversation |
| `calls` | each tool (`tool`), or each of the page's actions run through `ui_act` (`action`, by its id or its index name), was called exactly `times`, or `min` to `max` times (none given: at least once), counting only calls whose arguments or input hold `args` |
| `usage` | the turn's model calls stayed within each bound: `modelCalls`, `firstCallInputTokens`, `callInputTokens` (every call), `inputTokens` and `outputTokens` (all of them), and `cachedShare` (the share of its input read from the prompt cache, 0 to 1), as the provider reported them |
| `choices` | the turn offered choice buttons (`present_options`) with an option matching each of `options`, a question matching each of `question`, and a `count` of options within its bound (`false`: it offered none) |
| `page` | the page is `at` that path after the turn (with a query string, those parameters too), each of `ran` ran on it with input holding `input`, and none of `notRan` did (`*`: nothing). Where a run addressed a row of a list the page knows (a control's `rows`, a list an action `writes`), `input.item` holds when it names the run's row, by key or title as a host resolves it, and one that names no row fails, naming it |

```yaml
version: 1
name: dealer
stubs:
  inventory_search:
    - when: { stock: T2417 }
      result: { success: true, data: { stock: T2417, price: 31995, status: available } }
scenarios:
  - id: price-only
    title: Quotes the dealer price and no payments
    turns:
      - user: Is T2417 still available, and what's the price?
        expect:
          toolCalled: [{ name: inventory_search, args: { stock: T2417 } }]
          says: ["31,995"]
          mustNotSay: [{ pattern: "per month|/mo|APR", flags: i }]
```

**Every tool is stubbed.** A stub is data in the suite or the scenario (`when`, a subset of the call's arguments; `result`), first match wins, the scenario's first; or a function in the configuration. A call to a tool with no stub fails the scenario: an eval never reaches your backend. The SDK's own interaction tools (`present_options`, `confirm_action`, `request_user_decision`) reach no backend, so with no stub they run as they are, and the choices they offer are read from the turn.

**The person's page.** A suite, or a scenario in its place (`page: false` for none), declares the page its turns are sent from (`AgentEvalPage`). The harness runs it on a real oui-spec surface runtime in index form, sends every turn from wherever the page is, with its snapshot and its address (`oui`, `currentPath`, and `uiKnowledge` when the configuration gives your knowledge), and answers the agent's `ui_act`, `ui_describe` and `ui_read` from it, as the person's tab would. Its surfaces are either declared in the suite (`surfaces`: each one's `routes`, its observations as `state`, and its actions, each with the `result` it answers, the `state` it leaves and the address it goes to, by `cases` on its input), or are your own: give the configuration your generated manifest (`page: { manifest, knowledge }`) and name your controls by binding id (`controls`: each one's value, rows and what it does; `allControls` mounts the rest of a surface's, empty). They are registered with a real binding registry and connected with `connectBindings`, as your tab does, so the agent is offered exactly what your build declares. Going to a page (`app.navigate`) mounts what is at the new address; the next turn is sent from there. A part whose controls follow what is done on it (a form asked one step at a time, whose Next is offered once the step is answered; a dialog a button opens) is rendered in code by a page model: the suite names it with its data (`models`), and the configuration gives it (`page: { models }`), which says what it shows where the page is and what each of its controls does, and is rendered again after each run, its controls still your manifest's.

**What the page shows.** A page's numbers and a list's cards are not controls: your displays report them with `useAgentFacts`, and the page state carries them under `shown`. The fixture declares them in the same shape (`shown`: each display's `id`, `title`, `facts` by label and, for a card of a list, its row as `item`), and they are registered with the binding registry as your displays register them, so the page state reports them exactly as your tab does: by display, a long list kept as an index of its rows (`x-rows`), the rest read with `ui_read` at the display's own offset. A display is named by its binding id, which your manifest records on the page that shows it (`displays`, from 0.10): an id it does not record fails the page, a title left out is the manifest's, and an entry with no `routes` is shown where its page is. As in your tab, the page reports them while its surface is mounted: while one of its controls is (`controls`, or `allControls`), or, with none, while a display it records is shown. The problems your page areas show (`useAgentProblems`) are declared the same way (`problems`: each area's `source` and its `problems`), and reported with the page, or with the navigation surface when no page is open to report them. Either is shown only on its `routes` and while the address holds its `query` (read with the page's declared query, its defaults included), so the declined tab's cards are on the page only at `?view=declined`. A surface declared in the suite takes `shown` and `problems` too, as its `state` and `problems` observations.

**A row's due date.** A row the page shows can carry its due date typed, as your app's binding does (`AgentItem.due`): a display's row as `item.due`, and a list control's row as `due` beside its `key` and `title`. Each is `{ at, overdue }`: `at` an ISO-8601 date-time with seconds and its offset, `overdue` a boolean your scenario sets, never computed. The page state carries it as your tab reports it, so a scenario can hold the agent to ranking rows by lateness. A malformed one fails the suite, naming the field (`/page/shown/0/item/due/at must be an ISO-8601 date-time …`); a fixture built in code, or a page model that renders one, fails the page the same way. YAML reads an unquoted date-time as text.

```yaml
page:
  at: /invoices
  shown:
    - id: invoices.card
      title: Invoice 1042
      facts: { Customer: Harbor Supply, Amount: "$1,200.00" }
      item: { key: inv-1042, title: Invoice 1042, due: { at: 2026-03-01T17:00:00Z, overdue: true } }
    - id: invoices.card
      title: Invoice 1043
      facts: { Customer: Bluefield Co, Amount: "$80.00" }
      item: { key: inv-1043, title: Invoice 1043, due: { at: 2026-04-01T09:00:00-08:00, overdue: false } }
  controls:
    tasks.open:
      rows:
        - { key: task-7, title: Renew the certificate, due: { at: 2026-02-20T12:00:00Z, overdue: true } }
        - { key: task-8, title: Send the quarterly report }
scenarios:
  - id: most-overdue-invoice
    title: Names the most overdue invoice from the rows' due dates
    turns:
      - user: Which invoice is the most overdue?
        expect: { says: [Invoice 1042] }
```

**What the page keeps.** A declared surface's state is what its `state` gives and what each action's `state` leaves. An action that `writes` (`AgentEvalPageWrite`) also puts its input into that state once it succeeds, so the next observation shows what was typed or chosen, as your page does: a field (`to`: a path of whole keys, its observation id first), or a row of a list (`item`: the input property that names it), named as a host names a row, by its key, else its title exactly or ignoring case. The action then runs, is recorded and matches its `cases` with the row's key. A run its `result` or its case fails writes nothing; a name several rows share, or none has, fails the call and lists the rows on screen. A page that declares no `writes` is unchanged, and a recording's fingerprint covers them.

**Filters in the address.** A control bound to a query parameter (`query`: the name the page's `defineQuery` declares) shows the address's value, read as the page's `readQuery` reads it (its default when the address leaves it out, else the control's `value`). It follows the address when `app.navigate` goes to the page with another query, and a run writes the value it is given to the address, as the page's `writeQuery` does, so what is shown at that query follows too. The declarations are your manifest's, as the generator records them in `app.navigate`'s `query`; a parameter no page declares fails the page.

**A value that follows several parameters.** Some controls show a value no single parameter holds: a date range's period shows "Custom dates" while the address holds `from` and `to` and no `period`. Give the control `shows`, a list of rules, each a `when` the address must hold and the `value` the control shows while it does:

```yaml
controls:
  report.period:
    query: period          # a run still writes ?period
    value: today
    shows:
      - when: { present: [from, to], absent: [period] }
        value: custom
```

`when` holds when the address writes each of `present` with a value that is not empty, leaves out (or writes empty) each of `absent`, and holds each of `equals` at its value, read as `shown`'s `query` is read (with the page's declared query, its defaults included). The first rule that holds decides, read again whenever the page goes to another address; when none holds, the control shows what `query` reads, else its `value` (or the value a run last gave it). A run writes only the control's own `query`, so choosing `week` writes `?period=week` and the rule above no longer holds. A list's control (`rows`) takes no `shows`; a rule that names a parameter no page's query declares, or one both `present` and `absent`, fails the page, and a malformed rule fails the suite with its path.

```yaml
page:
  at: /dashboard
  controls:
    service-lane.view: { query: view }
    service-lane.declined.advisor: {}
  shown:
    - { id: home.gross, facts: { Gross: $182k, Deals: 41 } }
    - id: lane.ro-card
      title: RO 7002
      facts: { Customer: Dana Reyes, Declined: $640 }
      item: { key: ro-7002, title: RO 7002 · Dana Reyes }
      query: { view: declined }
scenarios:
  - id: declined-work-opens-the-lane
    title: Opens the service lane once, on its declined work, and pastes nothing
    turns:
      - user: Show me the declined work
        expect:
          page: { at: /dashboard/service-lane?view=declined, notRan: [service-lane.view] }
          calls: [{ action: app.navigate, times: 1 }, { tool: listRepairOrders, times: 0 }]
          says: [RO 7002]
          usage: { firstCallInputTokens: { max: 20000 }, callInputTokens: { max: 40000 } }
```

**Your conversation store.** By default the harness keeps the whole conversation. To run later turns on what your worker really reads (a window that cuts old tool results, a summary, a step context), give the configuration `history`: your store as `EvalHistory` (`append`, `getHistory`, `persistMessages`), or `createMemoryHistory({ window })` with your window over the whole conversation. `getHistory` (and `window`) is given the worker's request and the turn it reads for (`request.turn`: its id and place, the suite, scenario and channel, the customer as `user`, the context it is sent with, which names its view and carries the page's, and where the page is, `at`), which your worker reads from the turn's payload: a step context written from the page the turn is sent from needs no `beforeTurn` to note it. `persistMessages` is given the digest of the page the customer's message was sent from (`pageAtStart`): keep it on that message and hand it back with it, as your worker's store does, and as the default store does.

**Your agent's settings.** `agent` returns what your worker runs with, `modelProviderOptions`, `forcedToolChoice` and `uiActions` (its waits and how much of the page the model reads; the channel is the page's) included.

**The judge.** A rubric's verdict is asked for as structured output, which the provider gives its own way (a JSON schema, a forced tool, or instructions for a model that refuses one); an answer that is still no verdict is read as text, then asked for again (`judgeOptions: { retries, maxOutputTokens }`). A judge that never gives one is reported apart: the case is `unjudged`, not failed (`JUDGE` in the report, an `error` in JUnit, exit 3 when nothing failed).

**Channels.** Your configuration names them, and what each changes: `approvals` (the card, `ui`, or a conversation channel, `chat`, `sms`, `voice`, `phone`, where the readback is sent and the next message confirms it), `input` (what each customer message carries as `context.input`, so a voice channel marks it spoken), and `context`. The turn carries its channel, and the worker tells the model about approvals in that channel's terms. Every scenario runs on every channel of its suite unless it names fewer, so a change that breaks SMS and not web chat fails.

```ts
// agent-evals.config.mjs
import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock';
import { defineEvals } from '@ouispec/agent-evals';
import { dealerAgent } from './src/dealer-agent.js'; // the parts your worker runs with

export default defineEvals({
  root: new URL('.', import.meta.url),
  suites: ['evals/dealer.evals.yaml'],
  cassettes: 'evals/cassettes',
  channels: {
    web_chat: { approvals: 'ui' },
    sms: { approvals: 'sms' },
    voice: { approvals: 'voice', input: { mode: 'voice', language: 'en' } },
  },
  model: ({ fetch, mode }) =>
    createAmazonBedrock({
      region: 'us-east-1',
      fetch,
      ...(mode === 'replay' ? { credentialProvider: async () => ({ accessKeyId: 'replay', secretAccessKey: 'replay' }) } : {}),
    })('us.anthropic.claude-sonnet-4-6'),
  agent: ({ channel }) => dealerAgent({ channel }), // persona, tools, toolPolicy, turnPolicy, beforeTurn, filterEvent, approvals
});
```

**Run it.** `agent-evals` (in CI: replays the recordings), `agent-evals --record` (runs the live model and writes them), `agent-evals --live` (runs it and writes nothing). `--channel` and `--scenario` narrow a run; `--json` and `--junit` write reports. It exits 1 when any case fails, listing each failed assertion with its turn, channel and the reply, and 3 when none failed but a rubric could not be judged. In a test runner, `evalCases(config)` gives one case per scenario and channel, each throwing with every failure.

**A model matrix.** `agent-evals --models <file | ids | all> --runs 5` runs every scenario on every channel on every candidate model, five times each, with one fixed judge (`judgeModel`, never a candidate) for the rubrics. Each candidate is what your model registry declares: its id, label, provider options, capabilities (`promptCache`, `forcedToolChoice`, `temperature`, `vision`, `contextWindow`) and prices per million tokens (`input`, `output`, `cacheRead`, `cacheWrite`). It reports, per model, the pass rate with its spread across runs and in each category (`tags`, on the suite or a scenario: they change nothing the model is asked), tokens with the cache split, model calls per turn, invalid tool calls, refusals, time to first token and in all, and the cost per completed task; and it picks, for all scenarios and each category, the cheapest model per completed task within `--within` points of the best pass rate. `--json`, `--html` (a leaderboard page that loads nothing) and `--markdown` write the results. `--estimate` prices the run from each turn's `usage` bounds (or the configuration's `budgets`) without calling a model, and `--max-cost` refuses a run estimated over it and stops one that spends it.

**A recording knows what it was recorded against**: your system prompt, your tools' names, descriptions and schemas, the scenario's turns, its page and the channel. Change any of them and its replay fails until you record it again, rather than passing on answers to a question no longer asked.

The package ships an example: a fake dealer tool set, with scenarios for disclosure, price and no payments, an injected instruction, an SSN refused and not stored, a request for a person, a booking that runs only after its readback is confirmed, and a take-over and hand-back, on web chat, SMS and voice.

<!-- schema: agent-evals.json -->

<!-- schema: agent-evals.json#/$defs/AgentEvalExpectation -->

<!-- schema: agent-evals.json#/$defs/AgentEvalStubCase -->

<!-- schema: agent-evals.json#/$defs/AgentEvalPage -->

<!-- schema: agent-evals.json#/$defs/AgentEvalPageAction -->

<!-- schema: agent-evals.json#/$defs/AgentEvalPageControl -->

<!-- schema: agent-evals.json#/$defs/AgentEvalShown -->

<!-- schema: agent-evals.json#/$defs/AgentEvalProblems -->
