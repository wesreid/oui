<!-- GENERATED FILE — DO NOT EDIT. Generated from guide/*.md and schemas/*.json by @ouispec/contract (contract major 1).
     Edit the sections or the schemas, then: pnpm generate (in packages/contract). -->

# OUI integrator guide

**For:** engineers plugging a React product into the OUI agent platform, so its assistant can do everything the product's UI lets a person do, through the same code paths the person uses.
**Specified by:** the schemas in `schemas/`, which this guide renders.

## How it fits together

The assistant never gets a hand-written list of what it can do. A build step, `oui generate`, reads the app's own code — its routes, the controls each page renders, the room catalogs of its editors and its API's OpenAPI document — and writes two files: a **manifest** of every action and observation the UI offers, and **knowledge** describing them. At run time each control registers its real handler while it is mounted, and the tab offers the assistant exactly the actions the manifest declares *and* the page has on screen. The assistant and the person go through one code path.

A product plugs its UI in through one or more of three tiers, combinable in one app:

| Tier | When | The product provides | Section |
|---|---|---|---|
| 1. Native design system | It owns its design system | `agent` props, `useAgentBinding` calls, a control table | [Tier 1](#tier-1-a-design-system-you-own) |
| 2. Third-party design system | It uses one it does not own (MUI, Mantine, shadcn/Radix) | A mapping file; the generator emits bound wrappers | [Tier 2](#tier-2-a-design-system-you-do-not-own) |
| 3. Rooms | Custom editors: canvases, charts, timelines, players | A room catalog of actions, fields, commands and observations | [Tier 3](#tier-3-rooms) |

## The packages

| Package | What it is |
|---|---|
| `@ouispec/contract` | The JSON Schemas below, the TypeScript types generated from them, a validator (`/validate`), and this guide. |
| `@ouispec/bindings` | The binding (`useAgentBinding`, `useRoomRegistration` from `/react`), the registry, and `connectBindings` (from `/oui`), which turns what is mounted into the tab's OUI surfaces. |
| `@ouispec/cli` | The `oui generate [--check]` CLI (also installed as `closure-oui`). |
| `@ouispec/testing` | The conformance kit. |
| `oui-spec` | The OUI surface runtime, protocol and approval rules every package above builds on. |

They are published to the public npm registry from the open [`oui` repository](https://github.com/wesreid/oui), by its CI, with provenance. The schema URLs below are the same as before the packages were public.

## Versions

Every schema of the contract is versioned together by `MANIFEST_VERSION`, and that major is in each schema's `$id` (`…/oui/v1/…`). A breaking change to any schema bumps it. Pin the contract major, and run the conformance kit in CI: it is the compatibility gate. The packages stay below 1.0 until the first outside product is live.

## The schemas

| Schema | TypeScript | `$id` |
|---|---|---|
| [`json-schema.json`](schemas/json-schema.json) | `JsonSchema` | `https://schemas.closurestudio.ai/oui/v1/json-schema.json` |
| [`action-effect.json`](schemas/action-effect.json) | `ActionEffect` | `https://schemas.closurestudio.ai/oui/v1/action-effect.json` |
| [`agent-binding.json`](schemas/agent-binding.json) | `AgentBinding` | `https://schemas.closurestudio.ai/oui/v1/agent-binding.json` |
| [`page-query.json`](schemas/page-query.json) | `PageQuery` | `https://schemas.closurestudio.ai/oui/v1/page-query.json` |
| [`control-kind-registration.json`](schemas/control-kind-registration.json) | `ControlKindRegistration` | `https://schemas.closurestudio.ai/oui/v1/control-kind-registration.json` |
| [`control-table.json`](schemas/control-table.json) | `ControlTableFile` | `https://schemas.closurestudio.ai/oui/v1/control-table.json` |
| [`tier2-mapping.json`](schemas/tier2-mapping.json) | `Tier2Mapping` | `https://schemas.closurestudio.ai/oui/v1/tier2-mapping.json` |
| [`room-catalog-data.json`](schemas/room-catalog-data.json) | `RoomCatalogData` | `https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json` |
| [`oui-manifest.json`](schemas/oui-manifest.json) | `OuiManifest` | `https://schemas.closurestudio.ai/oui/v1/oui-manifest.json` |
| [`generated-knowledge.json`](schemas/generated-knowledge.json) | `GeneratedKnowledge` | `https://schemas.closurestudio.ai/oui/v1/generated-knowledge.json` |
| [`engine-catalog.json`](schemas/engine-catalog.json) | `EngineCatalog` | `https://schemas.closurestudio.ai/oui/v1/engine-catalog.json` |
| [`oui-config.json`](schemas/oui-config.json) | `OuiConfigFile` | `https://schemas.closurestudio.ai/oui/v1/oui-config.json` |
| [`approvals.json`](schemas/approvals.json) | its 25 `$defs`, one type each | `https://schemas.closurestudio.ai/oui/v1/approvals.json` |
| [`event-declarations.json`](schemas/event-declarations.json) | `EventDeclarationDocument` | `https://schemas.closurestudio.ai/agent-sdk/event-declarations/v1.json` |
| [`conversation-takeover.json`](schemas/conversation-takeover.json) | its 16 `$defs`, one type each | `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json` |
| [`agent-evals.json`](schemas/agent-evals.json) | `AgentEvalSuite` | `https://schemas.closurestudio.ai/oui/v1/agent-evals.json` |

Validate any of these files in a build step with `contractProblems(ref, value)` from `@ouispec/contract/validate`, where `ref` is a file name (`control-table.json`) or a generated type's name (`ControlDescriptor`). The generator already validates every control table, room catalog, `oui.config.json`, manifest and knowledge it reads or writes, and fails the build on any problem.

## Tier 1: a design system you own

A tier 1 design system is conformant when all of these hold, and the conformance kit checks each:

1. **Every interactive export accepts `agent?: AgentProp`**, or `AgentSlots<…>` for a composite with several controls. `AgentProp` is an `AgentBinding`, or `{ nonAgent: "<reason>" }` for a control the assistant must never operate; the reason is required.
2. **Every interactive export calls `useAgentBinding` (or `useAgentBindings`)** with the kind its table entry declares, and with the handler the person's gesture fires.
3. **Every binding's `run` returns what the consumer's callback returned.** A handler that starts a job returns `{ ok: true, pending: { jobId } }`; if the control drops it, the job action can never settle.
4. **The control table is generated at build time** from the package's own declaration, shipped in the package, and named in its `package.json` under `oui.agentControls`. `closure.agentControls` is read during the transition; declaring both is an error.
5. **The input schema is derived from props**, by the same function in the browser and in the generator. A live schema may narrow the generated one but never widen it.

### Worked example

A button and a select, bound:

```tsx
import { useAgentBinding, type BindingRunResult } from '@ouispec/bindings/react';
import type { AgentProp } from '@ouispec/bindings';

export function Button({ children, disabled, onClick, agent }: ButtonProps & { agent?: AgentProp }) {
  useAgentBinding({
    agent,
    kind: 'button',
    title: String(children ?? ''),
    disabled,
    // Rule 3: hand back what the app's handler returned.
    run: () => onClick?.() as BindingRunResult,
  });
  return <button disabled={disabled} onClick={onClick}>{children}</button>;
}

export function Select({ label, value, options, onChange, agent }: SelectProps & { agent?: AgentProp }) {
  useAgentBinding({
    agent,
    kind: 'choice',
    title: label,
    value,
    // The schema is derived from the live options; never written by hand.
    schemaProps: { options: options.map(o => ({ value: o.value, title: o.label })) },
    run: ({ value: next }) => onChange?.(next as string) as BindingRunResult,
  });
  return /* … */;
}
```

The table the generator reads, declared next to the controls and written to `dist/agent-controls.json` by the build (`stableStringify` from `@ouispec/bindings` keeps it byte-stable):

```ts
import type { ControlTableFile } from '@ouispec/bindings';

export const AGENT_CONTROLS: ControlTableFile = {
  Button: { kind: 'button', callbacks: ['onClick'], titleProps: ['aria-label', 'children'] },
  Select: { kind: 'choice', callbacks: ['onChange'], options: { prop: 'options', value: 'value', title: 'label' }, titleProps: ['label'] },
};
```

```json
{ "name": "@acme/ui", "oui": { "agentControls": "./dist/agent-controls.json" } }
```

A page then declares what each use means, with values the generator can read without running the code:

```tsx
<Button
  agent={{ id: 'orders.place', description: 'Send the order to the exchange', effect: { kind: 'transaction', operation: 'placeOrder' } }}
  onClick={placeOrder}
>
  Place order
</Button>
```

> **Schema:** [`agent-binding.json`](schemas/agent-binding.json) · `https://schemas.closurestudio.ai/oui/v1/agent-binding.json` · TypeScript: `AgentBinding` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | Stable, globally unique, dotted and lower-kebab: `voices.library`, `voices.detail.engine`. |
> | `title` | string |  | Defaults to the control's visible label or aria-label. |
> | `description` | string | yes | What using it does, for someone who cannot see the screen. |
> | `effect` | ActionEffect |  | What using it does: what reach paths, data and verification are derived from. |
> | `rowEffects` | map of ActionEffect |  | What each kind of row of an itemized control does, when its rows do different things (a result's hand-offs: one opens another page with the result, another reuses it here): the row kind, the part of the row's key after its last `:` (`gal_1:animate` is `animate`), to its effect. |
> | `destructive` | boolean |  | It removes or replaces something the person made; running it needs the person's approval. |
> | `confirm` | boolean |  | It changes what the person is working in (their account, project or role) rather than their work; the assistant asks before using it. |
> | `capability` | string |  | The capability it runs on, as the app's engine catalog (`models` in `oui.config.json`) names it: its knowledge says which engine does the work, and each engine's knowledge says where it is used. |
> | `task` | string |  | Which of that capability's engines' tasks it does, by the task's id; absent when it does whatever the person chooses. |
> | `parameter` | string |  | For a field that sets one of the engine's settings: the setting's id. |
> | `item` | AgentItem |  | Set when the control is one of a list's rows: which row. |

**Binding values are build-time constants.** The generator reads them from source: a literal, a `const` it can follow, a property of a constant object, a template literal or `+` over those, or a single-literal type read through the type checker. A value built by a call (`t('save')`) fails the build, naming the binding. A field's `hint` and `placeholder` join its tool description the same way.

**Rows.** A control rendered once per row of a list carries `item: { key, title, description?, due? }`. `description` says what the row is when only the running app knows (a model's parameters). The action then takes the row as `item`.

**A row's due date.** A row that is due at a time (an invoice, a task, a ticket) carries it typed, as `due: { at, overdue }`, so an agent ranks rows by lateness from data instead of reading on-screen text. `at` is when the row is, or was, due, as an ISO-8601 date-time with seconds and its offset (`2026-03-01T17:00:00Z`); `overdue` is true once that time has passed, as the app's own data decides it. OUI never computes either: both come from the running app's data, as the row's key and title do.

```tsx
<InvoiceRow
  agent={{
    id: 'invoices.open',
    description: 'Open the invoice',
    item: { key: invoice.id, title: invoice.number, due: { at: invoice.dueAt, overdue: invoice.isOverdue } },
  }}
/>
```

The page state carries `due` with the row: a list's row (`lists`) and a display's row (`shown`, `useAgentFacts` with a binding whose `item` has one). A long list cut to index rows keeps each row's `due`, and the page digest stored history keeps writes it after the row's title, `Invoice 1042 [overdue since 2026-03-01]` or `Invoice 1043 [due 2026-04-01]` (the day as `at` writes it). A `due` the contract does not take is refused where it is checked (`@ouispec/contract/validate`, an eval suite or fixture, naming the field); at run time the page state reports the row without it, and `connectBindings` reports an `invalid-item-due` defect naming the row. `itemDueProblem`, `isItemDateTime`, `itemDue` and `itemDueText` (`@ouispec/bindings`) check and write one. A row without `due` is reported exactly as before.

> **Schema:** [`agent-binding.json#/$defs/AgentItem`](schemas/agent-binding.json) · `https://schemas.closurestudio.ai/oui/v1/agent-binding.json#/$defs/AgentItem` · TypeScript: `AgentItem` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `key` | string | yes | The id of what the row shows (a voice id, a project id). |
> | `title` | string | yes | What the row is called on screen (the voice's name). |
> | `description` | string |  | What this row is, when the rows' meanings are only known at run time (a model's parameters, from its manifest). |
> | `due` | AgentItemDue |  | When the row is, or was, due (an invoice's due date, a task's deadline), as the app's own data says: typed, so an agent ranks rows by lateness without reading on-screen text. |

> **Schema:** [`agent-binding.json#/$defs/AgentItemDue`](schemas/agent-binding.json) · `https://schemas.closurestudio.ai/oui/v1/agent-binding.json#/$defs/AgentItemDue` · TypeScript: `AgentItemDue` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `at` | string | yes | When the row is, or was, due: an ISO-8601 date-time with seconds and its offset (RFC 3339), like `2026-03-01T17:00:00Z` or `2026-03-01T09:00:00.000-08:00`. |
> | `overdue` | boolean | yes | True once `at` has passed, as the app's own data decides it (an invoice paid on time is not overdue after its date). |

**Pages.** A page is described by its header's subtitle, or, declaring none, by what it offers. Where that visible copy does not say what the assistant needs (a subtitle written for the person), the page's component says it for the assistant only, in its doc comment's `@agentDescription` tag: `/** @agentDescription Make a song with sung lyrics, or an instrumental; every take is saved to Music. */`. It is then the page's description in the manifest and the knowledge, and the app's map says its first sentence on the page's line (`says`). Under route gates it goes only where its page goes, so a session that may not see the page is never told it. It changes nothing on screen, and a page without it is described as before. A page or a frame declares what it is called the same way, with `@agentTitle`: `/** @agentTitle Ready to send */`. It is then its title in the manifest, the knowledge, the app's map and `app.navigate`, in place of its menu label, its header's title or its component's name. A frame is never titled by the menu label of a page it frames.

### The control table

> **Schema:** [`control-table.json#/$defs/ControlDescriptor`](schemas/control-table.json) · `https://schemas.closurestudio.ai/oui/v1/control-table.json#/$defs/ControlDescriptor` · TypeScript: `ControlDescriptor` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `kind` | AnyControlKind |  | What a binding on the component itself makes. |
> | `callbacks` | string[] | yes | Props whose presence makes a use interactive — a use with one of them must be bound. |
> | `schemaProps` | SchemaPropSources |  | Props the schema is derived from, by `SchemaProps` key: the prop of the component each comes from. |
> | `options` | OptionsSource |  | Where the options come from: the prop, and the keys of each option's value and title. |
> | `slots` | map of SlotDescriptor |  | A composite with several callbacks: slot name → its kind and the callback it binds. |
> | `entries` | EntriesDescriptor |  |  |
> | `rows` | boolean |  | The control registers one binding per row it renders (a selectable grid), so its action takes an `item`. |
> | `container` | { kind: "dialog" \| "tabs", stateProp: string } |  | A container: a dialog whose prop says whether it shows, or a tab set whose prop selects a panel. |
> | `defaults` | SchemaProps |  | What the schema props are when the page leaves them out, as the component defaults them. |
> | `display` | { itemsProp?: string, labelKey?: string, labels?: string[], slot?: string, parts?: string[] } |  | It reports what it shows (`useAgentFacts`): its facts by label, under a binding the page declares, which the manifest records as one of the page's `displays`. |
> | `titleProps` | string[] | yes | Props that give a default title, in order. |

A composite with several callbacks names each in `slots`; an array prop whose entries carry their own `agent` (menu items, toolbar items) is `entries`; a dialog or tab set that shows a panel is a `container`; a component that reports what it shows (`useAgentFacts`) is a `display`.

**Displays.** Everything that reports facts is declared, so the manifest records every display a page shows. A component that only shows facts (a stat, a description list) is a `display` and nothing else: a use without a binding is not unbound. A control or composite that also reports what it shows keeps its `kind`, `slots` or `entries` beside `display`: a card bound to open reports under the same binding, as the same row; a composite reports under its `slot` binding (`agent={{ facts: { id, description } }}`) when the page gives one, else under the first of its `parts` the page bound. A display that reports for the displays inside it (a scope a dashboard's tiles report as rows of) is a `display` too. The app's own `useAgentFacts` calls need no declaration: the generator reads each where the page reaches it, in a component or an app hook, and follows its binding through the props that pass it down to where it is written. A display's id may be its control's (the rows it acts on) or its own shown from several places, described the same way everywhere.

> **Schema:** [`control-table.json#/$defs/SlotDescriptor`](schemas/control-table.json) · `https://schemas.closurestudio.ai/oui/v1/control-table.json#/$defs/SlotDescriptor` · TypeScript: `SlotDescriptor` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `kind` | AnyControlKind | yes |  |
> | `callback` | string |  |  |
> | `rows` | boolean |  |  |
> | `defaults` | SchemaProps |  |  |
> | `schemaProps` | SchemaPropSources |  | Props of the component the slot's schema is derived from, by `SchemaProps` key, over its `defaults`: an upload zone's `multiple` makes its choose slot take several files. |

### Adding a control kind

`ControlKind` is closed. A design system adds a kind only by registering it under an `x-` name, with the verb its tools start with and how its value schema follows from props, as data. The registration ships under `$kinds` in the control table, where the generator reads it, and the package calls `registerControlKind` with the same object at run time.

```ts
export const PRICE_RANGE: ControlKindRegistration = {
  kind: 'x-price-range',
  verb: 'Set the price band of',
  deriveSchema: {
    schema: { type: 'object', properties: { low: { type: 'number' }, high: { type: 'number' } }, required: ['low', 'high'] },
    props: { '/properties/low/minimum': 'min', '/properties/high/maximum': 'max' },
  },
};
```

> **Schema:** [`control-kind-registration.json`](schemas/control-kind-registration.json) · `https://schemas.closurestudio.ai/oui/v1/control-kind-registration.json` · TypeScript: `ControlKindRegistration` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `kind` | RegisteredControlKind | yes |  |
> | `verb` | string | yes | What using it does, as a tool description starts: "Set the price range of". |
> | `deriveSchema` | KindSchemaDerivation | yes |  |

## Tier 2: a design system you do not own

An app on MUI, Mantine or shadcn/Radix binds that design system's controls with a mapping, one file per third-party package. It is a declaration, not handler code. List each mapping under `mappings` in `oui.config.json`, and `oui generate` emits one module per mapping into `<out>/bound/`, named after the package (`@mantine/core` → `mantine-core.ts`), with its control table beside it (`mantine-core.agent-controls.json`):

- each wrapper accepts `agent`, calls `useAgentBinding` with the app's own callback, and returns that callback's result, so a job control's `pending.jobId` reaches the runtime;
- it reports the component's `disabled` prop, so a control the page disables is not offered, and a job control the page disables while its job runs is still followed until the job settles;
- it renders the third-party component unchanged, with its ref and its static members (`Button.Group`).

The app imports every mapped control from the bound module instead of the package. The generator reads each use of a bound control exactly as it reads a tier 1 control: its binding, its title, its options, and the schema its props give. `--check` fails when the bound module or its control table is stale, so the module is committed with the rest of the generated output.

### Worked example

```json
{
  "$schema": "https://schemas.closurestudio.ai/oui/v1/tier2-mapping.json",
  "package": "@mantine/core",
  "controls": {
    "Button": { "kind": "button", "callbacks": ["onClick"], "titleProps": ["aria-label", "children"] },
    "Select": {
      "kind": "choice",
      "callbacks": ["onChange"],
      "valueFrom": { "arg": 0 },
      "controlled": "value",
      "options": { "prop": "data", "value": "value", "title": "label" },
      "titleProps": ["label", "placeholder"]
    },
    "Switch": {
      "kind": "toggle",
      "callbacks": ["onChange"],
      "valueFrom": { "arg": 0, "path": "currentTarget.checked" },
      "controlled": "checked",
      "titleProps": ["label"]
    }
  }
}
```

```tsx
import { Button, Select } from '../agent/generated/bound/mantine-core';

<Select label="Market" data={MARKETS} value={market} onChange={setMarket}
  agent={{ id: 'screener.market', description: 'The market the screen searches' }} />
```

- **`valueFrom` is explicit.** It says where the new value is in the callback's arguments: `{ "arg": 0 }` for Mantine's `onChange(value)`, `{ "arg": 1 }` for MUI's `onChange(event, value)`, `{ "arg": 0, "path": "currentTarget.value" }` for a native-style event. Every kind that takes a value needs it. When the assistant sets the value, the wrapper builds those arguments: the value at its position (inside an event-shaped object at `path`), and an event-shaped object, whose `isTrusted` is false, at each position before it.
- **`controlled` names the prop that shows the value.** The generator reports every use that does not pass it, as a warning that does not fail the build: there the handler would run, but the control would not show what the assistant set. A use that passes its props through a spread is reported too, since the build cannot see what the spread carries.
- **Options** come from the prop `options` names, and an entry may be an object with the named keys, a string or a number (both value and title), or a group: an object with an `items` array of entries.
- **A control under a namespace** (Radix `Switch.Root`) is declared with `parts.root` alone. **A compound control** (Radix `Select.Root` / `Select.Item`, Mantine `Tabs` / `Tabs.Tab`) adds `parts.item`, and its options are the items it renders: each item's `valueProp`, titled by its `titleProps` (`children` is its text, nested elements included). The bound module keeps every other member of each namespace, so `Select.Trigger` and `Tabs.List` are imported from it too.
- **A dialog's `controlled`** is the prop that shows it (Mantine `Modal`'s `opened`): the dialog's own controls are reached through it, and the controls that set that state open it.
- **The mapping is checked against the package's types.** A callback, `controlled` prop or option prop the component does not take, or an export the package does not have, is an error naming the mapping, the control and what TypeScript says.

### What fails the build

- On an enforced page, importing a mapped control straight from its package. The error names the bound import to use instead. A page listed in `unbound` may still do it, and it stays listed until it does not.
- A mapping that does not match the schema, names a package the app cannot resolve, maps a package also listed in `designSystem`, maps one package twice, or does not fit the package's types.

> **Schema:** [`tier2-mapping.json`](schemas/tier2-mapping.json) · `https://schemas.closurestudio.ai/oui/v1/tier2-mapping.json` · TypeScript: `Tier2Mapping` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `$schema` | string |  |  |
> | `package` | string | yes | The third-party package the controls are imported from (`@mantine/core`). |
> | `controls` | map of Tier2Control | yes | Each mapped export, by its export name in that package. |

> **Schema:** [`tier2-mapping.json#/$defs/Tier2Control`](schemas/tier2-mapping.json) · `https://schemas.closurestudio.ai/oui/v1/tier2-mapping.json#/$defs/Tier2Control` · TypeScript: `Tier2Control` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `kind` | AnyControlKind | yes |  |
> | `callbacks` | string[] | yes | Props whose presence makes a use interactive. |
> | `valueFrom` | ValueFrom |  | Required for every kind that takes a value (all but `button` and `dialog`). |
> | `controlled` | string |  | The prop that shows the value. |
> | `options` | OptionsSource |  | Where the options come from: the prop, and the keys of each option's value and title. |
> | `titleProps` | string[] |  | Props that give a default title, in order. |
> | `schemaProps` | SchemaPropSources |  | Props the value schema is derived from, by `SchemaProps` key. |
> | `defaults` | SchemaProps |  | What the schema props are when the app leaves them out, as the component defaults them. |
> | `parts` | { root: Tier2Part, item?: Tier2Part } |  | A control exported under a namespace (Radix `Switch.Root`) or made of parts (Radix `Select.Root` / `Select.Item`, Mantine `Tabs` / `Tabs.Tab`): its `root`, which takes the callbacks, and, when the options are the items it renders, its `item`. |

## Tier 3: rooms

A room is an editor with its own editing model — a canvas, a chart, a timeline, a player — whose operations are not one control each. It publishes a typed catalog of everything a person can do in it, declared where the room implements it:

- **actions**: its operations, each run through the room's own reducer and commands, with a JSON Schema for the input (one object schema, never a union at the top);
- **fields**: its inspector's fields, from the same definitions the inspector renders, each with its value's schema, its unit and range, what it applies to, and — only in a room with a timeline — its `animation`;
- **commands**: its keymap;
- **observations**: what the host reports about the room's state, including a `problems` list in the room's own vocabulary;
- **recipes**: tasks only the room knows, built from its own tools.

Derive each action's input from the schema the reducer already validates with (`z.toJSONSchema`), and check the input with the same schema before applying it. A room with fields also declares a `set-properties` action and a room with available commands a `run-command` action; the generator builds their inputs from the rest of the catalog.

### Worked example

```ts
import type { RoomCatalog } from '@ouispec/bindings';

export const ledgerCatalog: RoomCatalog<LedgerRuntime> = {
  room: 'ledger',
  title: 'Ledger',
  description: 'The account’s positions and orders.',
  actions: [
    {
      kind: 'action',
      id: 'close-position',
      title: 'Close position',
      description: 'Sells the whole position at market.',
      control: 'The Close button on a position',
      input: { type: 'object', properties: { id: { type: 'string', description: 'The position' } }, required: ['id'] },
      effect: { kind: 'transaction', operation: 'closePosition' },
      run: (ctx, { id }) => ctx.close(id),
    },
  ],
  fields: [],
  commands: [],
  observations: [{ id: 'positions', description: 'The open positions', schema: { type: 'array' } }],
  problems: [{ kind: 'order-rejected', description: 'The broker refused the order' }],
  recipes: [{ name: 'Flatten the book', trigger: 'When asked to close everything', steps: ['Close each position with {action:close-position}.'] }],
};
```

The room registers itself while it is mounted, and pushes its observations and problems as they change:

```tsx
useRoomRegistration(catalogData(ledgerCatalog), {
  run: (id, input) => controller.run(id, input),
  observations: { positions },
  problems,
});
```

A room package ships `catalogData(catalog)` as `agent-catalog.json` and names it, with the components that mount the room:

```json
{ "oui": { "agentCatalog": { "path": "./dist/agent-catalog.json", "hosts": ["Ledger"] } } }
```

A catalog in the app itself is listed in `oui.config.json` under `appCatalogs`; the generator loads it through the app's own Vite config, so the app needs `vite` among its own dependencies.

> **Schema:** [`room-catalog-data.json`](schemas/room-catalog-data.json) · `https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json` · TypeScript: `RoomCatalogData` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `room` | string | yes | The room's id: the surface id its assistant surface is published under (`room:<id>`). |
> | `title` | string | yes |  |
> | `description` | string | yes | What the room is for, in one or two sentences. |
> | `actions` | RoomActionData[] | yes |  |
> | `fields` | RoomFieldData[] | yes |  |
> | `commands` | RoomCommand[] | yes |  |
> | `observations` | RoomObservation[] | yes |  |
> | `problems` | RoomProblemKind[] |  | The kinds of problem it reports, in its own vocabulary. |
> | `recipes` | RoomRecipe[] |  | Tasks its tools carry out together, which only the room knows. |

> **Schema:** [`room-catalog-data.json#/$defs/RoomActionData`](schemas/room-catalog-data.json) · `https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json#/$defs/RoomActionData` · TypeScript: `RoomActionData` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | Stable, kebab-case, unique among the room's entries of its kind. |
> | `title` | string | yes | What the UI calls it: a button's label, a field's label, a command's name. |
> | `description` | string | yes | What it does, in a sentence or two, in the room's own terms. |
> | `control` | string | yes | Where a person does it: the tool, panel, button, key or gesture. |
> | `kind` | "action" | yes |  |
> | `input` | JsonSchema | yes | An object schema: a tool's input is one, never a union at its top level. |
> | `effect` | ActionEffect | yes | What it changes: the document (`edit`), the selection, the view, files, backend data, a job, a transaction. |
> | `destructive` | boolean |  | It removes or replaces something the person made; running it needs the person's approval. |
> | `capability` | string |  | The capability it runs on, as the app's engine catalog (`models` in `oui.config.json`) names it, as a control's binding names it (`agent-binding.json`). |
> | `task` | string |  | Which of that capability's engines' tasks it does, by the task's id. |

> **Schema:** [`room-catalog-data.json#/$defs/RoomFieldData`](schemas/room-catalog-data.json) · `https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json#/$defs/RoomFieldData` · TypeScript: `RoomFieldData` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | Stable, kebab-case, unique among the room's entries of its kind. |
> | `title` | string | yes | What the UI calls it: a button's label, a field's label, a command's name. |
> | `description` | string | yes | What it does, in a sentence or two, in the room's own terms. |
> | `control` | string | yes | Where a person does it: the tool, panel, button, key or gesture. |
> | `kind` | "field" | yes |  |
> | `section` | RoomSection | yes |  |
> | `appliesTo` | string[] | yes | The kinds of thing it applies to, in the room's vocabulary (`text`, `shape`, `artboard`…). |
> | `value` | JsonSchema | yes | The value's schema: its type, range (`minimum`/`maximum`), options (`enum`) and unit (`x-unit`). |
> | `animation` | RoomFieldAnimation |  | How it animates, in a room with a timeline. |
> | `keyframeable` | boolean |  | Deprecated since oui-bindings 0.8: `animation: { keyframeable }`. |

> **Schema:** [`room-catalog-data.json#/$defs/RoomRecipe`](schemas/room-catalog-data.json) · `https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json#/$defs/RoomRecipe` · TypeScript: `RoomRecipe` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `name` | string | yes |  |
> | `trigger` | string | yes |  |
> | `steps` | string[] | yes |  |

### Lists, and reading them

A room that holds things its actions address — a document's layers, a ledger's positions — declares each list once, and everything that reads it is built from that declaration:

```ts
const POSITIONS: RoomList<LedgerContext> = {
  id: 'ledger/positions',                              // <observation id>/<list property>
  title: 'Positions',
  rows: { ref: 'id', title: 'symbol', index: ['side'], selection: 'selection' },
  list: ctx => ctx.positions().map(row),               // each row as the observation reports it
  detail: (ctx, id) => everythingAbout(ctx, id),       // all its panels show
};

const catalog: RoomCatalog<LedgerContext> = {
  …,
  actions: [...actions, ...roomReaders({ title: 'Ledger' }, [POSITIONS])],
  observations: [{ id: 'ledger', description: '…', schema: { type: 'object', properties: {
    selection: { type: 'array', items: { type: 'string' } },
    positions: { type: 'array', 'x-rows': POSITIONS.rows, items: { type: 'object', properties: { id: …, symbol: …, side: … } } },
  } } }],
};
```

- **`x-rows`** on the list in the observation's schema says how a row is addressed (`ref`), what a person calls it (`title`), and what an index row keeps, each a property of the row or a dotted path into it (`item.key`). A list too long for the page state is cut to index rows, never to a count; the selected rows, and the rows an action just changed, stay whole.
- **`roomReaders`** makes the room's `inspect` (everything about the rows named) and `query` (a list's rows, narrowed by an indexed property or by name, a page at a time). Both only read.
- **`x-ref`** on an input that takes a row (`{ type: 'string', ...refTo(POSITIONS) }`) names the list it addresses. The runtime then takes a row's exact name where its id is expected, when one row has it, and refuses an ambiguous one with the ids it could mean.
- **`changed`** on an action's result reports the rows it changed, added or removed, each as `inspect` would return it now (`changedRows(lists, ctx, refs)`), so the assistant checks an edit against what the room holds, not against what it meant to do.

- **`x-row-of`** on an input that takes one of a control's rows names where the room reports them: `state/lists/<control id>`, for a room that reports its controls as a page does (`pageState`). `rowsOfControl(id)` of `@ouispec/bindings` gives it. A page's own controls carry it without being asked. An assistant's index then says on the action's line which rows it takes (`item: row of state/lists/<control id>`), so it acts without describing the action first.

The generator refuses a catalog whose observation lists things with an `id` and no `x-rows`, a list without its readers, an `x-ref` to a list the room does not declare, and an `x-row-of` in an observation the room does not report.

> **Schema:** [`json-schema.json#/$defs/RowList`](schemas/json-schema.json) · `https://schemas.closurestudio.ai/oui/v1/json-schema.json#/$defs/RowList` · TypeScript: `RowList` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `ref` | string | yes | The property of a row that actions address it by (`id`), or a dotted path to it (`item.key`). |
> | `title` | string | yes | The property of a row a person calls it by (`name`), or a dotted path to it (`item.title`). |
> | `index` | string[] |  | The other properties an index row keeps, each a property or a dotted path: the few that tell rows apart (a layer's kind, the artboard it is on, the display a fact row belongs to). |
> | `selection` | string |  | The property beside the list, in the same object, that holds the refs of the rows the person has selected. |

> **Schema:** [`room-catalog-data.json#/$defs/RoomChangedRow`](schemas/room-catalog-data.json) · `https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json#/$defs/RoomChangedRow` · TypeScript: `RoomChangedRow` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `list` | string | yes | The list it is a row of: `<observation id>/<list property>`, or `<observation id>` when the observation itself is the list. |
> | `ref` | string | yes |  |
> | `detail` | object |  | Everything about the row now, as `inspect` returns it. |
> | `removed` | boolean |  | The edit removed the row: nothing addresses it any more. |

### What a number is measured in

`x-unit` names a number's unit (`px`, `%`, `°`, `s`); `x-space` names the frame a length, a point or a fraction is measured in, in the room's own words (`artboard`, `canvas`, `artboard-fraction`). A value that moves something else when it changes says so in its description: an assistant sets a value it has not seen explained by guessing, and a guess about a frame of reference is how a layer leaves the page.

Every input, value and observation schema, here and in tier 1, is written in the same subset of JSON Schema, which is what assistant tool inputs are written in; `x-unit` names a number's unit, `x-space` the frame it is measured in, `x-rows` and `x-ref` the lists of addressable rows and the inputs that address them, and `x-row-of` the list of a control's rows an input names.

> **Schema:** [`json-schema.json`](schemas/json-schema.json) · `https://schemas.closurestudio.ai/oui/v1/json-schema.json` · TypeScript: `JsonSchema` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `type` | JsonSchemaType \| JsonSchemaType[] |  |  |
> | `description` | string |  |  |
> | `enum` | string \| number \| boolean \| null[] |  |  |
> | `const` | string \| number \| boolean \| null |  |  |
> | `properties` | map of JsonSchema |  |  |
> | `required` | string[] |  |  |
> | `additionalProperties` | boolean \| JsonSchema |  |  |
> | `items` | JsonSchema |  |  |
> | `minItems` | number |  |  |
> | `maxItems` | number |  |  |
> | `uniqueItems` | boolean |  | No two items are the same. |
> | `minimum` | number |  |  |
> | `maximum` | number |  |  |
> | `multipleOf` | number |  |  |
> | `minLength` | number |  |  |
> | `maxLength` | number |  |  |
> | `pattern` | string |  |  |
> | `format` | string |  | A string's format: `date`, `time`, `email`, `uri`, or `oui-attachment`, an input that takes a file the user attached (OUI spec §7.3.11): the agent passes the attachment's id, and the client hands the action the file or its text, as `x-oui-attachment` declares. |
> | `oneOf` | JsonSchema[] |  |  |
> | `anyOf` | JsonSchema[] |  |  |
> | `default` | unknown |  |  |
> | `x-unit` | string |  | The unit a number is in: `px`, `%`, `°`. |
> | `x-engine-parameter` | string |  | On a room action's input property: the setting of the action's engine it sets, by the setting's id in the app's engine catalog (`engine-catalog.json`). |
> | `x-space` | string |  | The frame a length, a point or a fraction is measured in, in the room's own words: `artboard` (from its top left), `canvas`, `layer` (the layer's own content), `artboard-fraction` (0–1 of the artboard's width and height). |
> | `x-rows` | RowList |  | On an array of objects in an observation: the list is a collection the assistant addresses rows of (a document's layers, its artboards). |
> | `x-ref` | string[] |  | On a string (or the items of an array of strings) in an action's input: the value addresses a row of one of the surface's `x-rows` lists, each named `<observation id>/<list property>`, or `<observation id>` when the observation itself is the list. |
> | `x-row-of` | string |  | On a string in an action's input: the value names a row of the list at this place in its surface's observations, `<observation id>/<path>`: a page's list of a control's rows is `state/lists/<control id>`. |
> | `x-routes` | string[] |  | On one alternative of the generated `app.navigate` action's `query`: the routes whose page takes that query (`/dashboard/service-lane`). |
> | `x-enum-titles` | string[] |  | The titles of an `enum`'s values, in its order: what a person reads each option as, where that says something its value does not (a song's section `a1` is "Chorus · 0:19–0:38", a language `hi` is "Hindi"). |
> | `x-enum-omitted` | number |  | How many allowed values a shortened `enum` leaves out. |
> | `x-oui-attachment` | { as: "file" \| "text", mediaTypes?: string[] } |  | On a string with `format: oui-attachment`: what the action takes once the client resolves the attachment's id. |

## `oui.config.json`

The generator reads every setting from `oui.config.json` at the app's root; paths are relative to it. Nothing an app depends on has a default: a missing `tsconfig`, `routes`, `designSystem`, `apiSpec` or `out` is an error naming the setting, and so is a setting the generator does not know. `designSystem: []` says every control is tier 2 or in a room; `apiSpec: null` says the app has no API, and then a `mutate` effect fails.

```json
{
  "$schema": "https://schemas.closurestudio.ai/oui/v1/oui-config.json",
  "tsconfig": "tsconfig.json",
  "routes": "src/routes.tsx",
  "routeWrappers": ["Suspense", "ErrorBoundary", "FeatureRoute"],
  "routeGates": { "FeatureRoute": "feature" },
  "nav": ["src/nav.ts"],
  "shell": [{ "module": "src/app/AppFrame.tsx", "export": "AppFrame" }],
  "designSystem": ["@acme/ui"],
  "mappings": ["oui/mantine-core.mapping.json"],
  "apiSpec": "@acme/api-client/openapi.json",
  "models": "src/agent/engines.json",
  "appCatalogs": [{ "module": "src/strategy/catalog.ts", "export": "strategyCanvasCatalog", "hosts": ["StrategyCanvas"] }],
  "unbound": [],
  "outside": [
    { "component": "SignInPage", "reason": "before sign-in" },
    { "route": "/share/:token", "reason": "a public share link, opened signed out" }
  ],
  "out": "src/agent/generated"
}
```

`shell` names the app's frame where no route renders it (a layout route's element is one without being named), each part on the routes it is given (`routes`, default every page). A layout route's element may be named too: it is the same frame, on the layout's routes unless its entry gives `routes`. A component is either a page or a frame: one the routes also render as a page, or a second frame of the same name, fails the generation with both places named. A frame, and a component the pages share, says where it is in its description: on every page, or on every page under one path (`/dashboard`) when it is on all of them and on more than three, else the routes themselves. The manifest's `routes` list them all either way.

`apiSpec` names the OpenAPI 3 document inside the installed API client package, never a sibling checkout, so the generator reads exactly the spec of the client version the app installs. Every `mutate` effect names one of its `operationId`s.

`outside` names the pages the assistant is never on: pages before sign-in, and public pages a link opens. Each names its page by component or by route, with the reason. An outside page has no surface, its controls are not enforced, the assistant is not offered it as a page to go to, and the knowledge says the assistant is not there. A page is outside only when nothing around it or in it is the assistant's, so the list cannot hide a page of the app:

- no `shell` entry frames any of its routes;
- every element its routes render around it, a layout route's or a `routeWrappers` component's at any level, holds nothing someone can use (no control, bound or not, no display, no room) and no person-only component, which is how the assistant's own UI is declared;
- the page does not render the app's frame itself;
- the page has no binding, display or room of its own, on no page the assistant is on. One a component shares with pages the assistant is on is that component's, offered there.

A page in the app's frame fails the first three, and a page that binds anything only for itself fails the last. `unbound` is for pages the assistant is on that are not bound yet; a page is never in both lists.

`routeGates` is for one build that serves several brands or audiences, each opening some pages to its people and not others. It names the route wrappers that gate their page, each with the prop whose value names the gate, and each must also be in `routeWrappers`:

```json
{
  "routeWrappers": ["Suspense", "FeatureRoute"],
  "routeGates": { "FeatureRoute": "feature" }
}
```

- Every route records the gates its element and its parent routes' elements are wrapped in, outermost first: `<FeatureRoute feature={FEATURE_KEYS.campaigns}>` around `/campaigns` gives its page surface and its knowledge `gates: { "/campaigns": ["campaigns"] }`. A gate's value must be readable at build time, a literal or a constant; one the build cannot read, or a gating wrapper that names none, fails the build as an unreadable path does.
- The knowledge then carries the app's map line by line too (`map`), and a page is placed under another on the map only when that page is open whenever it is.
- In the tab, `allows` (a predicate: true for each gate the session's person has) scopes everything the assistant is told of the app: pass it to `resolveKnowledge(knowledge, path, { allows })` for the map and page knowledge the turn carries, and to `connectBindings({ knowledge, allows, … })` for the pages `app.navigate` goes to, `ui_find` and `ui_guide { page }` (see [In the tab](#in-the-tab-connecting-the-bindings)). A route is open when every one of its gates is allowed, and a page when any of its routes is.
- A build whose config names no gates generates exactly what it did before, byte for byte, and a tab that passes no `allows` sees every page.

`models` names the app's engine catalog: the engines its features run on, joined to the controls and room actions that declare a `capability` (see [Engines](#engines-what-the-apps-features-run-on)).

`mappings` lists the app's tier 2 mappings; each emits a bound module into `<out>/bound/` (see [Tier 2](#tier-2-a-design-system-you-do-not-own)).

> **Schema:** [`oui-config.json`](schemas/oui-config.json) · `https://schemas.closurestudio.ai/oui/v1/oui-config.json` · TypeScript: `OuiConfigFile` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `$schema` | string |  | This schema's URL, for editors. |
> | `$comment` | string |  |  |
> | `tsconfig` | string | yes | The tsconfig the app's source compiles with. |
> | `routes` | string | yes | The file whose routes decide where the app can go: `<Route>` elements (nested paths are joined to their parent, `index` routes kept, `React.lazy` followed) or a data router (`createBrowserRouter([...])`). |
> | `routeWrappers` | string[] |  | Components a route's element is wrapped in that are never the page (`Suspense`, `ErrorBoundary`). |
> | `routeGates` | map of string |  | Route wrappers that open their page only to some sessions (a brand's features, an audience), each with the prop whose value names the gate: `{ "FeatureRoute": "feature" }` reads `<FeatureRoute feature="campaigns">` as the gate `campaigns`. |
> | `nav` | string[] |  | Files holding the navigation entries (`{ label, route, group }` object literals). |
> | `out` | string | yes | Where generated output goes. |
> | `designSystem` | string[] | yes | Design-system packages whose controls carry bindings (tier 1). |
> | `mappings` | string[] |  | Tier 2 mappings (`tier2-mapping.json`), one per third-party design system the app does not own, by path. |
> | `apiSpec` | string \| null | yes | The API's OpenAPI 3 document, by module path, as the installed API client ships it (`@traidr/api-client/openapi.json`) — never a sibling checkout path, so the generator reads exactly the spec of the client version the app installs; or a path inside the app. |
> | `unbound` | string[] |  | Page components whose interactive controls are not all bound yet. |
> | `outside` | OutsideEntry[] |  | Pages the assistant is never on: pages before sign-in, and public pages a link opens (a share link, a confirmation link). |
> | `mapChars` | integer |  | The most characters the app's map takes: the knowledge's overview, which lists every page, how to reach it and what it offers, and which the assistant always has. |
> | `models` | string |  | The app's engine catalog (`engine-catalog.json`): the engines its features run on, by module path or a path inside the app, as `apiSpec` is named. |
> | `appCatalogs` | AppCatalogEntry[] |  | Room catalogs the app itself declares (tier 3, a page's own editor), each loaded through the app's own Vite config so its modules resolve as the app build resolves them: the app needs `vite` among its own dependencies. |
> | `shell` | ShellEntry[] |  | The app's frame: components mounted around the pages rather than by a route (a sidebar, a top bar, a phone tab bar, a toast host). |

## Engines: what the app's features run on

An app whose features run on engines (the models behind a picture generator, an editor's generative tools, a voice) names its engine catalog in `oui.config.json`:

```json
{
  "models": "src/agent/engines.json"
}
```

The catalog is an input the app's own build emits from wherever its engines are declared, never written by hand for the assistant: each engine's customer name (`feature`, and `variant` when a feature has several), what it does, its tasks, what it takes, its settings with their ranges and options, its limits and how to write its prompt. An engine's `id` is a stable key the knowledge never shows, so an app that keeps its engines' own names out of what people see keeps them out of the assistant's knowledge too. An `unavailable` engine is left out.

A control or room action says which engine it runs on with `capability`, and which of its tasks with `task`:

```tsx
<Button agent={{ id: 'images.create.generate', description: 'Make pictures from the prompt.', capability: 'image', task: 'generate' }} onClick={generate}>Generate</Button>
```

A room action declares the same two in its catalog entry. A field that sets one of the engine's settings names it with `parameter` (a room action's input property with `x-engine-parameter`), and its input schema gets the setting's range, narrowed to the control's own, its unit, options, default and words. With a catalog, the build refuses a `capability` it does not name, a `task` none of that capability's engines does, and a setting none of them has or of another type than the field's; without one, every declaration is carried into the manifest as written.

What the generator emits from it, in the knowledge's `engines`, a feature each:

- **summary**: one paragraph, what the feature does and its tasks. A page whose controls or rooms run on it lists it (`PageKnowledge.engines`), and `resolveKnowledge` carries the summary with that page's knowledge.
- **detail**: each variant in full, a section each: each task with the inputs it takes and its limits, each input with its kind and how many, each setting with its range, unit, options and default, the limits, and the prompting rules.
- **directing**: the prompting rules again, each said once under the variants it holds for: a rule several variants share word for word names them all.
- **usedBy**: every control and room action that runs on it, with its page and where on the page it is.

A page's knowledge names the feature beside each control that runs on it, and the app's map lists every feature by name. How to direct a feature is read where the work is done, without asking: `resolveKnowledge` gives a page one entry for each feature it runs on (`kind: 'directing'`), with the rules of the variants the page's own controls and rooms run on and no others. The agent worker shows those entries whole, in a section of their own, whatever else of the page's knowledge it cuts. They may take 24,000 characters a page (`PAGE_DIRECTING_CHARS`): a build whose page needs more fails, naming what each feature takes, so rules are kept short and never dropped. `oui.find` gives the rules its words ask about beside its results (`directing`, up to three).

No engine is stuffed into every page: the whole of one is read by its name with `oui.guide` (`page` set to the feature's name, as for a page), which adds where it is used, scoped to the pages the session may see; and `oui.find` ranks engines with the actions, a control that runs on one found by its engine's words too ("does the picture generator take a reference picture?").

> **Schema:** [`engine-catalog.json`](schemas/engine-catalog.json) · `https://schemas.closurestudio.ai/oui/v1/engine-catalog.json` · TypeScript: `EngineCatalog` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `engines` | Engine[] | yes |  |

> **Schema:** [`engine-catalog.json#/$defs/Engine`](schemas/engine-catalog.json) · `https://schemas.closurestudio.ai/oui/v1/engine-catalog.json#/$defs/Engine` · TypeScript: `Engine` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | A stable key, unique in the catalog. |
> | `capability` | string | yes | What controls and room actions name to say they run on it (their `capability`). |
> | `feature` | string | yes | The feature's name as people see it ("Studio Imaging"): engines that share it are one entry of the knowledge, a section each. |
> | `variant` | string |  | This variant's name within the feature ("Fast", "Expressive"), when the feature has more than one. |
> | `description` | string | yes | What it does, in customer words: one paragraph naming every task. |
> | `tasks` | EngineTask[] | yes | The tasks it does, each one way of using it. |
> | `inputs` | EngineInput[] | yes | Everything it takes besides its settings: the prompt, pictures, a mask, a recording. |
> | `parameters` | EngineParameter[] | yes | Its settings, each with its range or options. |
> | `limits` | EngineLimit[] |  | Limits on what it makes or takes, whatever the task: an output area, a length. |
> | `prompting` | string[] |  | How to write its prompt, a rule each, as its makers document it. |
> | `availability` | "general" \| "limited" \| "unavailable" |  | Whether people can use it: `general` (the default), `limited` (say `availabilityNote`), or `unavailable` (left out of the knowledge). |
> | `availabilityNote` | string |  | Who can use it, or when, for a `limited` engine. |

> **Schema:** [`engine-catalog.json#/$defs/EngineTask`](schemas/engine-catalog.json) · `https://schemas.closurestudio.ai/oui/v1/engine-catalog.json#/$defs/EngineTask` · TypeScript: `EngineTask` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | What a control or room action names as its `task`; unique among the engine's tasks. |
> | `label` | string | yes | What people call it ("Edit by instruction"). |
> | `description` | string | yes | What it does, in a sentence or two. |
> | `inputs` | map of "required" \| "optional" \| "refused" |  | Which of the engine's inputs it takes, by id: each `required`, `optional` or `refused`. |
> | `parameters` | string[] |  | Which of the engine's settings apply, by id. |
> | `limits` | EngineLimit[] |  | Limits of this task only ("Output area: at most 1,048,576 pixels with two or more references"). |

> **Schema:** [`engine-catalog.json#/$defs/EngineInput`](schemas/engine-catalog.json) · `https://schemas.closurestudio.ai/oui/v1/engine-catalog.json#/$defs/EngineInput` · TypeScript: `EngineInput` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | Unique among the engine's inputs. |
> | `label` | string | yes | What people call it ("Reference pictures"). |
> | `kind` | EngineInputKind | yes |  |
> | `maxCount` | integer |  | How many it takes at most; absent for one. |
> | `description` | string | yes | What it does to the result, and what makes a good one. |

> **Schema:** [`engine-catalog.json#/$defs/EngineParameter`](schemas/engine-catalog.json) · `https://schemas.closurestudio.ai/oui/v1/engine-catalog.json#/$defs/EngineParameter` · TypeScript: `EngineParameter` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | Unique among the engine's settings. |
> | `label` | string | yes | What people call it ("Seed"). |
> | `type` | "integer" \| "number" \| "boolean" \| "string" | yes | Its value's type: a choice among `options` is a `string` with options. |
> | `range` | EngineRange |  |  |
> | `unit` | string |  | The unit of its value ("seconds", "pixels"). |
> | `options` | EngineOption[] |  | The values it takes, when it is a choice. |
> | `default` | number \| string \| boolean |  | What it is when nothing sets it. |
> | `description` | string | yes | What it changes in the result. |

> **Schema:** [`generated-knowledge.json#/$defs/EngineKnowledge`](schemas/generated-knowledge.json) · `https://schemas.closurestudio.ai/oui/v1/generated-knowledge.json#/$defs/EngineKnowledge` · TypeScript: `EngineKnowledge` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `title` | string | yes | The feature's name (`Engine.feature`): how a page, `oui.guide` and `oui.find` name it. |
> | `capabilities` | string[] | yes | The capabilities its engines run, as controls and room actions declare them. |
> | `variants` | string[] |  | Its variants' names, when it has more than one. |
> | `summary` | KnowledgeEntry | yes | One paragraph: what it does and its tasks, carried on every page that uses it. |
> | `detail` | KnowledgeEntry | yes | Each variant in full: what it does, each task with the inputs it takes and its limits, each input, each setting with its range, the limits, and how to write its prompt. |
> | `directing` | EngineDirecting[] |  | How to direct it for its best result: its engines' prompting rules, each said once, under the variants it holds for. |
> | `tasks` | EngineTaskWords[] | yes | Its variants' tasks, once each by capability and id, in their words: what the app-wide search joins to a control that declares one, and finds the feature by. |
> | `inputs` | EngineInputWords[] | yes | What its variants take, once each by label: what the app-wide search says a feature takes, and finds it by. |
> | `usedBy` | EngineUse[] | yes | Every control and room action that runs on it, on every page it is on. |

> **Schema:** [`generated-knowledge.json#/$defs/EngineDirecting`](schemas/generated-knowledge.json) · `https://schemas.closurestudio.ai/oui/v1/generated-knowledge.json#/$defs/EngineDirecting` · TypeScript: `EngineDirecting` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `variants` | string[] |  | The variants they hold for, when the feature has more than one. |
> | `rules` | string[] | yes | The rules, one each, in the catalog's words. |

## `generate --check` in CI

```sh
npx oui generate           # writes <out>/oui-manifest.json and <out>/oui-knowledge.json
npx oui generate --check   # CI: fails when either is stale, or any declaration is invalid
```

Commit both files, and run `--check` in CI on every change. The build fails, naming the file and line, when:

| Condition |
|---|
| A listed design-system package cannot be resolved, or declares no control table, or its table breaks `control-table.json` |
| A component that is not the app's own takes a callback and is neither a design-system control, a mapped control nor a room host, unless it carries `data-non-agent="<reason>"` |
| An element takes `onPointerDown`, `onMouseDown` or `onKeyDown` (or any other interactive handler) without a binding, on an enforced page |
| A route is nested, `index`, in a data router or behind `React.lazy`, and its page is not bound |
| `apiSpec` cannot be read, or a `mutate` names an unknown `operationId` |
| A room catalog breaks `room-catalog-data.json`, or a recipe names an entry the room does not have |
| A page listed in `unbound` is fully bound (the list may only get shorter) |
| A page listed in `outside` has the assistant around it or in it: a `shell` entry frames one of its routes, an element its routes render around it holds something someone can use or a person-only component, the page renders the frame itself, or it has a binding, display or room on no page the assistant is on |
| A binding's value is built by a call, so it cannot be read without running the app |
| A `useAgentFacts` binding, followed through the props that pass it down, cannot be read without running the app: the page would report facts its manifest does not record |
| A display shares a binding id with a control or another display but describes it differently |

The two outputs are part of the contract too: the runtime offers the intersection of the manifest and what is mounted, and each turn carries the knowledge for the page the person is on.

> **Schema:** [`oui-manifest.json`](schemas/oui-manifest.json) · `https://schemas.closurestudio.ai/oui/v1/oui-manifest.json` · TypeScript: `OuiManifest` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `version` | 1 | yes | The contract major (`MANIFEST_VERSION`). |
> | `buildId` | string | yes | A hash of everything else in the manifest and the knowledge: the build's identity to the assistant. |
> | `surfaces` | ManifestSurface[] | yes |  |

> **Schema:** [`oui-manifest.json#/$defs/ManifestAction`](schemas/oui-manifest.json) · `https://schemas.closurestudio.ai/oui/v1/oui-manifest.json#/$defs/ManifestAction` · TypeScript: `ManifestAction` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `name` | string | yes | The tool name: unique across the build. |
> | `id` | string | yes | The binding id, or `<room>/<kind>/<entry>` for a room's. |
> | `source` | ManifestActionSource | yes |  |
> | `control` | AnyControlKind |  | The control kind, for a control: a built-in one, or one its design system registers. |
> | `title` | string | yes |  |
> | `description` | string | yes |  |
> | `input` | JsonSchema | yes | The tool's input: one object schema, never a union at its top level. |
> | `effect` | ActionEffect |  | What running it does. |
> | `rowEffects` | map of ActionEffect |  | An itemized action whose rows do different things: each row kind (its key after its last `:`) to its effect, as the binding declares it (`agent-binding.json`). |
> | `destructive` | boolean |  |  |
> | `confirm` | boolean |  | It changes what the person is working in (account, project, role): the assistant asks first. |
> | `itemized` | boolean |  | One of a list's rows: the action takes the row as `item`. |
> | `itemType` | string |  | The kind of item it acts on, as the app declares it: the nearest `AgentEntity` around it (a row's, or one a whole page is wrapped in), else the named type of the rows of the nearest list it is rendered in, when that type has an `id` and is not named as an option or a choice; or, in a dialog or panel only controls on items of one kind open, that kind. |
> | `capability` | string |  | The capability it runs on, as its binding or room catalog declares it (`agent-binding.json`): the knowledge's `engines` say what that capability's engines do. |
> | `task` | string |  | Which of the capability's engines' tasks it does, as declared. |
> | `parameter` | string |  | The engine setting a field sets, as its binding declares it: its input carries the setting's range, unit, options and default from the catalog. |
> | `reach` | ReachStep[] | yes | How a person gets to it, from the page. |
> | `declaredIn` | string |  | The source file that declares it, relative to the app. |

> **Schema:** [`generated-knowledge.json`](schemas/generated-knowledge.json) · `https://schemas.closurestudio.ai/oui/v1/generated-knowledge.json` · TypeScript: `GeneratedKnowledge` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `version` | 1 | yes | The contract major (`MANIFEST_VERSION`). |
> | `buildId` | string | yes | The manifest's build id: the two are one build. |
> | `overview` | KnowledgeEntry | yes | The app's map: every page and room, how to reach it (its sidebar group, or the page and the controls that lead to it), and what it offers, as capability groups from its bound actions and its rooms' menus. |
> | `map` | AppMapLine[] |  | The app's map line by line, present only when a route of the build is gated (`routeGates`): `overview.content` is these lines with every page shown. |
> | `pages` | PageKnowledge[] | yes |  |
> | `frames` | PageKnowledge[] |  | The app's frame around the pages (`shell` surfaces), each part with the route patterns it frames. |
> | `engines` | EngineKnowledge[] |  | The engines the app's features run on, a feature each, from the app's engine catalog (`models`): present only when the config names one. |

## In the tab: connecting the bindings

One OUI surface runtime per tab holds everything the assistant may do there. `connectBindings` keeps it equal to what the build's manifest declares and the page has mounted, and answers every action the assistant takes with its real result and what the page offers afterwards. There is no server-side registry of surfaces and no dispatch marker in tool results: the tab sends its snapshot with each message, and the agent runtime dispatches each UI tool call to the tab and waits for the answer.

```ts
import { createSurfaceRuntime } from 'oui-spec/core';
import { createBindingRegistry } from '@ouispec/bindings';
import { connectBindings } from '@ouispec/bindings/oui';
import manifest from './agent/generated/oui-manifest.json';

export const runtime = createSurfaceRuntime({ form: 'index', announce: false, accept: () => assistantTurnInProgress() });
export const registry = createBindingRegistry();

connectBindings({
  registry,
  runtime,
  manifest,
  jobs: jobTracker,               // below: how a job action settles
  navigation: appNavigation,      // { navigate, location, subscribe }: going to a page by its address
  onDefect: defect => log.error('OUI binding defect', defect),
});
```

Wrap the app in `<AgentBindingProvider registry={registry}>` (from `@ouispec/bindings/react`) so every bound control registers into it. Send `runtime.snapshot()` as the message context with every turn, pass `runtime.grantApproval` to the agent client as `grantApproval` (see approvals), and `{ subscribe: (listener) => runtime.onSettled(listener) }` as `settledWork` (see resuming after work, below).

- `form: 'index'` sends the page's actions as an index and not as definitions (below). It needs an agent worker that reads the index (`agent-sdk-worker` 9 or later). Leave it out for an older worker.
- `accept` refuses any action request that arrives while the assistant has no turn in progress in this tab.
- A disabled control is not offered, except while a job it started is still running, or for a moment after its own press disabled it (it is reported busy, not gone).
- A control the build does not declare, or a live schema wider than the declared one, is reported through `onDefect`; the conformance kit keeps both from shipping. So is a row's `due` the contract does not take (`invalid-item-due`): the page state reports that row without it.
- One record drawn twice on a page (the same row key in two places) is one row: its key is in a row action's `item` enum once, it is counted once, and the page state lists it once, as first drawn.
- `knowledge` (the build's `oui-knowledge.json`) lets the tab answer the assistant's app-wide search and page guide (`ui_find`, `ui_guide { page }`). Send `resolveKnowledge(knowledge, path)` as the turn's `uiKnowledge`.
- `allows`, in a build with `routeGates`, says which gates the session may see (`(gate) => brandFeatures.has(gate)`). The navigation surface then lists only the pages open to the session, the search and the guide answer only of those, and no surface, action or observation description names another: a sentence that names a page the session may not see by its route is left out, a list of routes loses it, and a control that only goes to such a page is not offered. Give `resolveKnowledge` the same predicate (`{ allows }`) so the map and the page's knowledge the turn carries name only those pages too. It is read at each rebuild and each lookup, so a change shows on the next. Without it, every page.

### What travels, and what does not

A page's action definitions weigh what its whole catalogue weighs. On a studio page that is several hundred kilobytes: more than one socket frame carries, and far more than a model should read on every call. So definitions do not travel unless they are asked for:

- **The snapshot and every answer carry an index of the page's actions.** Each entry has the action's id, title, the first sentence of its description, its effect, and one line saying what it takes ("none", "value: number 0–100 px", "one of 60 shapes by effect"). The line is derived from the action's input schema by rule.
- **The assistant fetches a definition when it needs one.** The surface runtime answers `oui.describe` itself, with the action's live definition, including options the page loaded at run time.
- **The assistant has four UI tools, whatever the page offers:**
  - `ui_act` runs one action by its id.
  - `ui_describe` says what actions take. A large input comes back as an outline, and one part of it is opened by path.
  - `ui_read` reads part of the page's state.
  - `ui_wait` waits for work an action started (a job, an export) that was still running when the action's call answered. A call waits for its work's outcome only briefly (20 s by default, `jobWaitMs`), so a turn is never held by a job queued for minutes. Work still going then is reported running, never done. When the rest of the request needs the outcome (to check what was made, or to act on it), the assistant calls `ui_wait`: it waits until the work ends, its own `timeoutMs` passes, or the turn must answer, whichever is first, and answers as the action's call would have, with the outcome and the page after it. A stop ends the wait; the time spent in it does not count as a step's length when the turn decides whether to hand back. Work that ends after the turn is reported by a resumed turn (below).

  When the client sends knowledge, a fifth: `ui_guide` reads what the prompt leaves out of it. The knowledge is bounded in the prompt (12,000 characters): small entries whole, a large one cut at a line with how much is left, and workflows by name; `ui_guide` reads the rest of an entry a page at a time, or one workflow with its steps. A worker with `ui.knowledgePlacement: 'index'` keeps the page's knowledge out of the system prompt, so the prompt is the same on every page and stays cached: it lists the page's entries and workflows by title after the conversation, beside the page's state, and the assistant reads each with `ui_guide`.
- **The page's index is in the page state the model reads,** with its own budget, so the assistant's context stays about the same size however many actions the app has.
- **Only the newest answer carries the page's state to the model.** Every earlier answer of the turn keeps what its action did (its result, the rows it changed, what the page offers since) and says where the state is, so a turn of many actions costs about what one does, plus what each did.
- **History keeps a digest of every page** (agent SDK 0.38). Each answer keeps `shown`, a short digest of the page it showed (the surface acted on first, each display's facts by label, each list's count and its first rows' titles, a row's due date after its title in brackets, `[overdue since 2026-03-01]`, at most 600 characters), and each turn keeps one of the page its message was sent from as `pageAtStart`, which the product stores with the message and hands back in history. Both are made once and never change, so a later turn can say what an earlier page showed after the page has moved on, and every stored message still reads the same. The product chooses the digest's content, or turns it off (`uiActions.stateDigest`).
- **UI actions are not counted against a per-tool quota:** they run as the person, bounded by the turn's steps and deadline. What is refused is a loop: the same call with the same input, once it has changed nothing three times in a row. Undo five times is five undos.
- **Every answer is fitted to a byte budget before it is sent** (480 KB by default, 256 KB for a snapshot). The action's own result is kept whole. Long lists in the page's state are cut first, and the answer says where, so the assistant can read the rest with `ui_read` or a room's `query`.
- **What a page shows keeps an index too.** A page reports its displays' facts under `shown` in its state, and a display that describes one row of a list (a card each) carries the row as `item`. The page state declares `x-rows` on `shown` (`ref: item.key`, `title: item.title`, `index: [id]`), and the bindings report each display's rows together. The manifest records each display a page or shell shows (`displays`: its binding id, title, description and the labels the build can read), so a test can name it as the build does. A page reports what it shows while its surface is mounted: while one of its controls is, or, with none mounted (a page of figures, a Home whose cards gave way to a conversation), while a display its manifest entry records reports its facts; where several pages record that display, the page at the address. Over budget, the page's own facts stay whole, and a long list of cards keeps its first rows whole and the rest as index rows (the display, the row's key and title, and its `due` when it has one), the rows an action just changed whole. A list's rows (`lists`) keep their `due` on their index rows the same way, so rows cut to the index can still be ranked by lateness. When even the index does not fit, the list says how many rows are left out and the `ui_read` call (`path: /shown`, `offset`, `limit`) that returns exactly them, one display at a time.
- **The assistant never changes a page it cannot see.** After an answer that arrived without the page's state, or no answer, the worker runs only reads until one succeeds. After two refused changes in a row, the assistant stops and tells the person what it could not confirm.

Nothing here is written per feature: the index, the outlines and the fitting are computed from the declarations.

### Resuming after work that outlived its turn

When work the assistant started (a job, an export) finishes after the turn that started it has ended, the assistant comes back by itself and reports the outcome in the same chat, as long as the person's window is open. Nobody writes anything; the tab starts the turn.

1. **The tab's runtime says the work ended.** `runtime.onSettled(listener)` is called once for each request that was first answered `interim: true`, when its final answer (done, failed, timed out, or abandoned because its surface left the page) has been sent and the realtime server has acknowledged it, so the outcome is in the server's result store (kept 35 minutes). The event names the request, the turn that sent it, the surface and action, and whether the work succeeded (`OUISettledWork`).
2. **The agent provider decides** (`config.settledWork`, agent-react). It resumes only for a turn of the open conversation that this tab ran and that has ended by itself: answered, handed back for time, failed, or out of time. It never resumes for a turn the person stopped (a stop means stop), one their newer message superseded (the newer turn read the page), one a person on the staff took over, or one that ended waiting for an approval. It does not resume while a turn runs or starts (that turn's page state, or its `ui_wait`, carries the outcome), while a conversation loads, while an approval card or a choice waits on the person, or while a person on the staff holds the conversation. Switching conversations or starting a new one forgets the turns before. Work that ends within 1.5 s of the last goes in one turn (`RESUME_GATHER_MS`, up to 8 requests), and at most 3 turns are started this way in a row before the person writes again (`RESUME_MAX_IN_A_ROW`): a resumed turn may start more work, bounded. Every decision is in the provider's debug log.
3. **The turn goes through `sendMessage`**, like the turn after an approval: `content` is empty, no message of the person's is shown, the context is what a message carries (so the host attaches the fresh snapshot), and `resume: { requestIds }` (`ResumeContinuation`) names the requests. The platform passes it unchanged to the worker as the turn payload's `resume`, and stores no user message for the empty content. A payload with `resume` takes 1 to 8 non-empty request ids of at most 200 characters, and never also `approval` (`resumeRefusal`).
4. **The worker reports it.** A request is taken only when this conversation's history holds the tool call with its id (a UI action's request id is its call's id) and that call's latest result still says it is running; any other is left out and logged, so a client never reads another conversation's results, and an outcome is never reported twice. Each one's final answer is read from the realtime server and becomes that call's result, in the words `ui_wait` gives once work ends, in place of "still running": the model reads one call with one result, and the result is stored under the call's own id, so every later turn reads the outcome. In place of a message the model is told that nobody wrote anything, that the turn started because work it started in an earlier turn finished after that turn ended (each named by its declared title), that the outcome is now the call's result, and to tell the person briefly what came of it, checking the page before claiming anything, and to go on with their earlier request if it needed this outcome. A final answer that can no longer be read is said so, with the advice to check the page, and nothing is stored for it. When nothing is left to report, the turn ends at once without calling the model. The turn is marked `resumed` in the worker's logs, its usage line, its result and `recordTurnComplete`.

Without `settledWork`, or with the window closed, the outcome reaches the assistant in the page state of the person's next message.

## Going to a page, already filtered

The generator gives every build one navigation surface, `app:navigation`, with one action, `app.navigate` (tool `app_navigate`): go to a page by its address, as following a link does. Its `path` lists every page's route with its title. `connectBindings({ navigation })` runs it with the app's router.

A list page that keeps its filters in its address (`/dashboard/service-lane?view=declined&period=this_month`) can be opened by the assistant exactly as the person asked, in one call, when the page declares the query it reads. The page declares it once, where it reads it:

```ts
import { defineQuery, readQuery, writeQuery } from '@ouispec/bindings';

export const LANE_QUERY = defineQuery({
  view: { values: LANE_VIEWS, default: 'lane', description: 'The open lane, or closed repair orders with declined work' },
  period: { values: DECLINED_PERIODS, default: 'this_month', description: 'The declined list’s period' },
  advisor: { type: 'string', description: 'A service advisor, by name as the lane shows it' },
  page: { type: 'integer', minimum: 1, default: 1, description: 'The page of the list' },
});

function ServiceLanePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = readQuery(LANE_QUERY, searchParams); // { view: 'lane' | 'declined', period, advisor?: string, page: number }
  const setView = (view: string) => setSearchParams(writeQuery(LANE_QUERY, searchParams, { view, page: undefined }));
  // …
}
```

- `values` is the option list the page's select or tabs already render: strings, or `{ value, label, description }`. Other kinds are `type: 'string'` (free text), `'integer'` or `'number'` (with `minimum`, `maximum`, `unit`), `'boolean'` (`1` on, `0` off) and `'date'` (`YYYY-MM-DD`). `multiple: true` takes several, comma-separated.
- `readQuery` reads the address as the declaration says: a value the page does not take falls back to its `default` (or is left out), so a hand-edited address never breaks the page. `writeQuery` writes changes back and leaves out a default or empty value, so the plain address stays plain.
- The generator finds `readQuery(<a defineQuery constant>, …)` in the page, in a component it renders, or in an app hook they call, and fails the build when the declaration is not a build-time constant or does not match the schema below, or when two declarations on one page give the same parameter different meanings.

What the build then offers:

- `app.navigate` takes `query` beside `path`: one alternative per page that declares one, each with `x-routes` naming its routes and a property per parameter (`enum` and meanings, range, default). `path` names the parameters beside each such page (`/dashboard/service-lane (Service lane; ?view, ?period, ?advisor, ?page)`), and the page's knowledge lists them.
- `params` fills a route's `:parameters` when `path` is written as its route (`{ "path": "/dashboard/inventory/:unitId", "params": { "unitId": "u 7" } }` goes to `/dashboard/inventory/u%207`).
- The runtime builds the address from the path, `params` and `query`, encoding each part. It refuses a path that is not one of the build's routes, one that could leave the app (`//host`, a backslash, a scheme, `.` or `..` segments), a query parameter a declaring page does not take, and a value it does not accept, naming what the page takes. A query in `path` itself (`?view=declined`) is read the same way. A page that declares no query takes its address as before.
- Going to the address the person is already on does nothing, and says so (`alreadyThere`).
- A page known only by its manifest reads its address the same way: `pageQueryOf` reads a page's alternative of `query` back into the declaration `readQuery` and `writeQuery` take (its values, ranges and defaults; a choice's labels are not in it), so a test page shows the filters the address holds (an eval's `controls` bound by `query`). `generatedNavigationSurface` is the navigation surface the generator emits, for a page made without a manifest.

> **Schema:** [`page-query.json`](schemas/page-query.json) · `https://schemas.closurestudio.ai/oui/v1/page-query.json` · TypeScript: `PageQuery` from `@ouispec/contract`

> **Schema:** [`page-query.json#/$defs/QueryChoice`](schemas/page-query.json) · `https://schemas.closurestudio.ai/oui/v1/page-query.json#/$defs/QueryChoice` · TypeScript: `QueryChoice` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `values` | QueryValue[] | yes | Every value the page takes, each a string or `{ value, label, description }`: the same option list its control renders. |
> | `description` | string | yes |  |
> | `default` | string |  | One of `values`: what the page shows when the address leaves it out. |
> | `multiple` | boolean |  | It takes several of the values, comma-separated in the address (`?signals=a,b`). |

## Work that outlives the call: the job effect

A binding or room action whose work finishes later — a render, an export, an order that fills — declares `effect: { kind: 'job', estimatedDuration?, timeoutMs? }`, and its handler returns `{ ok: true, pending: { jobId } }`. The action is reported `started` at once, then settles on the job's outcome: `complete` when its completion arrives, `failed` when its failure does, and after `timeoutMs` (default five minutes) a `timeout` failure, never a late success. With no tracker, or no job id, it is `unverified`: started, but not confirmable from the page. Three rules make this hold, and the kit checks the first: every `run` returns its callback's result; a job is tracked at dispatch, not at the first poll; a disabled job control is still followed.

`transaction` settles the same way.

> **Schema:** [`action-effect.json`](schemas/action-effect.json) · `https://schemas.closurestudio.ai/oui/v1/action-effect.json` · TypeScript: `ActionEffect` from `@ouispec/contract`
>
> One of: SimpleEffect \| { kind: "navigate", to: string, carries?: string } \| { kind: "open", container: string } \| { kind: "mutate", operation: string } \| { kind: "job", estimatedDuration?: string, timeoutMs?: number } \| { kind: "transaction", operation?: string, estimatedDuration?: string, timeoutMs?: number, approvalMinutes?: integer }.

> **Schema:** [`action-effect.json#/$defs/JobSettlement`](schemas/action-effect.json) · `https://schemas.closurestudio.ai/oui/v1/action-effect.json#/$defs/JobSettlement` · TypeScript: `JobSettlement` from `@ouispec/contract`
>
> One of: { status: "started", jobId?: string } \| { status: "running", jobId: string } \| JobOutcome \| { status: "unverified", message: string }.

### A job tracker from the product's declared events

The tracker is the seam between the product's events and its actions. Build it from the product's event declarations rather than by hand: each event's payload schema, the rooms it goes to, the field that names the job, and whether it completes or fails a kind of job.

```ts
import { createEventCatalog } from '@ouispec/agent-events';
import { createDeclaredJobTracker } from '@ouispec/bindings/oui';
import declarations from './events.json';

export const jobTracker = createDeclaredJobTracker({
  events: createEventCatalog(declarations),
  source: socket,       // { subscribe(rooms), unsubscribe(rooms), on(event, handler) }
  kind: 'report',       // the declared job kind a job id names
});
```

It joins the room the completion declares for one job (`report:{jobId}`), and settles on the declared completion with its declared result fields, or on the declared failure with its declared reason. Work no declared kind describes (work the tab does itself) plugs in as a `JobTrackerExtension`, which may read declared events only. An event name the declarations do not hold fails where it is used: the realtime server refuses it, the worker refuses the tool, the tracker refuses to start.

> **Schema:** [`event-declarations.json`](schemas/event-declarations.json) · `https://schemas.closurestudio.ai/agent-sdk/event-declarations/v1.json` · TypeScript: `EventDeclarationDocument` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `$schema` | string |  |  |
> | `version` | 1 | yes | The version of this document's format. |
> | `product` | string | yes | Who declares these events. |
> | `description` | string |  |  |
> | `$defs` | map of EventPayloadSchema |  | Payload shapes the events share, referenced as `#/$defs/<Name>`. |
> | `rooms` | map of RoomDeclaration | yes | Every room these events go to, by name. |
> | `events` | map of EventDeclaration | yes | Every event, by its name on the wire. |

> **Schema:** [`event-declarations.json#/$defs/EventDeclaration`](schemas/event-declarations.json) · `https://schemas.closurestudio.ai/agent-sdk/event-declarations/v1.json#/$defs/EventDeclaration` · TypeScript: `EventDeclaration` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `description` | string | yes |  |
> | `payload` | EventPayloadSchema | yes | The payload's JSON Schema: an object. |
> | `typeName` | string |  | The name generated code gives the payload type. |
> | `rooms` | string[] | yes | The rooms the event is published to: names from the document's `rooms`; `turn` for the room of the agent turn it belongs to (the host names that room in each turn); or `conversation` for the room of the conversation it belongs to (the host names that room too). |
> | `correlation` | string[] | yes | The payload fields that say which job, or which resource, the event is about (e.g. |
> | `role` | EventRole | yes |  |
> | `completes` | string |  | For a completion or failure: the kind of job it settles. |
> | `result` | string[] |  | For a completion: the payload fields that are the job's result, as a follower reports them. |
> | `reason` | FailureReason |  | For a failure: where its reason is. |

## Irreversible actions: the approval card

A `transaction` — an order, a payment, a send, a publish — and any `write` declared `destructive` run only on an approval the person gave, bound to the exact call. No policy waives it.

1. The agent worker stops the turn at the call, stores it with its args hash, and the person's tab receives `agent:approval_required` with a preview whose every word comes from the action's declaration, never from the model. A host may write that display copy itself (the worker's `approvals.preview`): to redact a value, or to say it in the person's language, with `spokenReadback` for a voice. The stored call and the args hash it is bound to stay the model's.
2. The tab renders the approval card. In a UI only a click on the card counts: a "yes" typed in chat is a message. On voice, phone, SMS and chat, the verbatim readback (on a voice, its `spokenReadback` when the host wrote one) and an affirmative next turn. The turn says which: its payload's `channel` (`ui` by default; a live call's turns are `voice`, or `phone` when your `resolveTurn` says so), and the worker tells the model about approvals in that channel's terms. On a conversation channel the readback is sent as the turn's last words, its pieces marked `readback: true`, and stored as the agent's; your classifier of the next message decides as the user (`POST /internal/approvals/{id}/decide` with that channel). An action on the person's page is approved by its card, and on `voice`, `phone` and `chat` by its readback too: it is read back like any other call, and its card is on the person's screen as well. On SMS, which has no page beside it, it stays card-only: the model is told the card is on their screen, nothing is read back, and an SMS approve of it is refused (`channel`). A spoken or texted "no" always declines it.
3. The click goes to the approval store on the person's own socket (`approval:decide`). The store answers the decider only, with a single-use token and the call's args hash, and the tab's OUI runtime receives a grant (`grantApproval`). When a page's action is approved by its readback on `voice`, `phone` or `chat`, the engine gets the token and the store pushes a single-use grant (`agent:approval_granted`) to the room the worker stored with the call: the turn's own. A tab whose open conversation it is, and which is in that room, claims it on its own socket (`approval:claim`); only the first claim gets the grant, which lasts two minutes at most, and that tab's runtime takes it. A decline is pushed too (`agent:approval_declined`), and the card says how the person decided. Only the store sends these: the emit API and a client's relay refuse them.
4. The next turn carries the token, outside the message text. The worker redeems it for the stored call, exactly, and runs it. A UI action then reaches the tab carrying `approval: { approvalId, argsHash }`, and the tab runs it only when that matches its grant. A tab that was never given that approval refuses the request on its receipt and neither runs nor answers it, so with the conversation open in two tabs only the one holding the grant runs it; a replayed grant is refused.

Render the card with `ApprovalCard` from `@ouispec/agent-react`, drawn with your design system's parts:

```tsx
<ApprovalCard components={{ Card: MyCard, Button: MyButton }} labels={{ approve: 'Place order' }} />
```

5. When the realtime server holds receipt keys, redemption also returns a signed **receipt**, and a host or API tool's approved call carries it to the tool's own API: a generated API tool as the `OUI-Approval-Receipt` header, a host tool on `ctx.approval.receipt`. The API verifies it offline with `verifyApprovalReceipt` from `@ouispec/agent-core` (or any JOSE library) against the server's keys at `/.well-known/oui-approval-jwks.json`, and acts on each receipt's `jti` once. The receipt names the one API it is for, fixed when the approval was stored, and lasts 120 seconds. A UI action gets none.

The card takes no `agent` prop, and a package that ships its own card declares it under `oui.personOnly` (`{ "ApprovalCard": "the person's own approval" }`), so the generator refuses to bind it: the assistant can never operate its own approval. The args hash is SHA-256 over the RFC 8785 canonical JSON of the arguments, lowercase hex; `oui-spec/approval-vectors.json` holds every implementation to it, in any language.

> **Schema:** [`approvals.json#/$defs/ApprovalRequiredEvent`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalRequiredEvent` · TypeScript: `ApprovalRequiredEvent` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `turnId` | string | yes |  |
> | `conversationId` | string | yes |  |
> | `approvalId` | string | yes |  |
> | `tool` | string | yes |  |
> | `effect` | ApprovalEffect | yes |  |
> | `destructive` | boolean | yes |  |
> | `preview` | ApprovalPreview | yes |  |
> | `expiresAt` | number | yes |  |
> | `timestamp` | number | yes |  |

> **Schema:** [`approvals.json#/$defs/ApprovalDecideResult`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalDecideResult` · TypeScript: `ApprovalDecideResult` from `@ouispec/contract`
>
> One of: { ok: true, decision: "approve", approvalId: string, token: string, argsHash: ArgsHash, expiresAt: number, channel: ApprovalChannel } \| { ok: true, decision: "decline", approvalId: string } \| ApprovalRefusal.

> **Schema:** [`approvals.json#/$defs/ApprovalGrantedEvent`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalGrantedEvent` · TypeScript: `ApprovalGrantedEvent` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `approvalId` | string | yes |  |
> | `grantId` | string | yes | This grant, single use: what a claim names. |
> | `argsHash` | ArgsHash | yes | The approved call's args hash: what the tab's OUI runtime checks the request's params against. |
> | `expiresAt` | number | yes | Epoch ms: two minutes after the decision (`APPROVAL_GRANT_TTL_MS`), or the approval's own expiry if sooner. |
> | `conversationId` | string | yes |  |
> | `room` | string | yes | The room it was pushed to: that of the turn that asked. |
> | `channel` | ReadbackUIApprovalChannel | yes | Where the person approved it. |
> | `timestamp` | number | yes |  |

> **Schema:** [`approvals.json#/$defs/ApprovalClaimPayload`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalClaimPayload` · TypeScript: `ApprovalClaimPayload` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `approvalId` | string | yes |  |
> | `grantId` | string | yes |  |

> **Schema:** [`approvals.json#/$defs/ApprovalClaimResult`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalClaimResult` · TypeScript: `ApprovalClaimResult` from `@ouispec/contract`
>
> One of: { ok: true, approvalId: string, argsHash: ArgsHash, expiresAt: number, channel: ReadbackUIApprovalChannel } \| ApprovalRefusal.

> **Schema:** [`approvals.json#/$defs/ApprovalDeclinedEvent`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalDeclinedEvent` · TypeScript: `ApprovalDeclinedEvent` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `approvalId` | string | yes |  |
> | `conversationId` | string | yes |  |
> | `channel` | "voice" \| "phone" \| "sms" \| "chat" | yes | Where the person declined it: a conversation channel. |
> | `timestamp` | number | yes |  |

> **Schema:** [`approvals.json#/$defs/ApprovalContinuation`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalContinuation` · TypeScript: `ApprovalContinuation` from `@ouispec/contract`
>
> One of: { approvalId: string, decision: "approve", token: string } \| { approvalId: string, decision: "decline" }.

> **Schema:** [`approvals.json#/$defs/ActionRequestApproval`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ActionRequestApproval` · TypeScript: `ActionRequestApproval` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `approvalId` | string | yes |  |
> | `argsHash` | ArgsHash | yes | `argsHash(params)` of the request the user approved. |

> **Schema:** [`approvals.json#/$defs/ApprovalTokenClaims`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalTokenClaims` · TypeScript: `ApprovalTokenClaims` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `aid` | string | yes | The approval id, which is the tool call id. |
> | `sub` | string | yes | The user. |
> | `cid` | string | yes | The conversation. |
> | `tool` | string | yes |  |
> | `ah` | ArgsHash | yes | The args hash. |
> | `eff` | ApprovalEffect | yes | The effect. |
> | `ch` | ApprovalChannel | yes | Where the user confirmed. |
> | `iat` | integer | yes | Issued at, epoch seconds. |
> | `exp` | integer | yes | Expires at, epoch seconds. |
> | `jti` | string | yes | A nonce. |

> **Schema:** [`approvals.json#/$defs/ApprovalReceiptClaims`](schemas/approvals.json) · `https://schemas.closurestudio.ai/oui/v1/approvals.json#/$defs/ApprovalReceiptClaims` · TypeScript: `ApprovalReceiptClaims` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `iss` | string | yes | The realtime server's public base URL. |
> | `aud` | string | yes | The one API the receipt is for: an origin, fixed when the approval was created. |
> | `approvalId` | string | yes | The approval id, which is the tool call id. |
> | `argsHash` | ArgsHash | yes | The approved call's args hash. |
> | `tool` | string | yes | The tool's name, as the worker offered it. |
> | `operationId` | string |  | For a generated API tool, its OpenAPI `operationId`. |
> | `conversationId` | string | yes |  |
> | `userId` | string | yes | The user who approved it. |
> | `accountId` | string |  | The user's account, when the product has one. |
> | `channel` | ApprovalChannel | yes | How it was approved. |
> | `iat` | integer | yes | Issued at, epoch seconds. |
> | `exp` | integer | yes | Expires at, epoch seconds: `iat` + 120. |
> | `jti` | string | yes | Unique to this receipt: the call's idempotency key. |

## The conformance kit

`@ouispec/testing` runs in your own test runner, in any DOM environment (jsdom, happy-dom, a browser), and reports against these schemas. Each check returns a report; `assertConformant(report)` throws with every violation listed, under its rule.

| Rule | What it holds |
|---|---|
| `matches-contract` | What the package ships and declares matches the schemas: its control table and `$kinds`, its `oui.agentControls` declaration, a manifest, a mapping. |
| `registers-declared-kind` | Every table entry registers at runtime with the kind it declares. |
| `callbacks-accounted` | Every export that takes a callback is in the table, or excluded with a reason. |
| `run-returns-result` | Every binding's `run` returns its callback's result, and a job control reports `pending.jobId`. |
| `actions-mounted` | Every generated manifest action has a mounted handler on the page that offers it. |
| `lists-readable` | Every list a room reports is declared with how its rows are addressed, and its `query` and `inspect` return what the room holds. |
| `within-budgets` | Every action's index entry and definition, and every surface's index, is within the size the assistant's transport carries. |
| `tier2-forwards-value` | Every tier 2 wrapper forwards `valueFrom` correctly. |
| `tier2-reports-uncontrolled` | Every use of a mapped control that does not pass its `controlled` prop is reported. |

### A design system

```tsx
import { assertConformant, checkDesignSystem, readShippedPackage } from '@ouispec/testing';
import * as ui from '../src';

it('passes the OUI conformance kit', async () => {
  assertConformant(
    await checkDesignSystem({
      ...readShippedPackage(packageDir),           // package.json and the table it declares, as built
      exports: ui,
      source: { tsconfig: 'tsconfig.json', entry: 'src/index.ts' }, // finds every export that takes a callback
      excluded: { Avatar: 'display' },             // exports that are not controls, each with why
      wrapper: ThemeProvider,
      examples: {
        Button: ({ agent, on }) => <Button agent={agent()} onClick={on('onClick')}>Save</Button>,
        Card: ({ slots, agent, on }) => (
          <Card agent={slots()} onOpen={on('onOpen')} menuItems={[{ label: 'Rename', onClick: on('onClick'), agent: agent('entries') }]} />
        ),
      },
    }),
  );
});
```

Each example renders a control the way a page uses it, with the kit's bindings (`agent()`, `agent('<slot>')`, `agent('entries')`, `slots()`) and callbacks (`on('<callback as the table names it>')`). Return several elements when parts only show in some state (a dialog open, a row present). The kit runs every part with a value its live schema accepts, and requires the named callback to be called and its result — and, in a second run, `{ ok: true, pending: { jobId } }` — to come back from `run` unchanged.

### An app

`checkApp({ name, manifest, pages })` mounts each surface's page (several states if needed) and requires a handler for every action the generated manifest declares on it.

### A room

```ts
it('lets the assistant read what the room holds', async () => {
  const room = mountLedgerWithPositions();
  assertConformant(
    await checkRoom({
      name: '@acme/ledger',
      catalog: catalogData(ledgerCatalog),
      run: (id, input) => room.controller.run(id, input),
      observations: { ledger: room.observation() },
    }),
  );
});
```

The room is checked holding something to read: the kit queries every declared list, compares it row for row with what the room reports, and inspects a row of each.

### Sizes

`oui generate` fails a build that offers the assistant more than its transport carries, naming the action or surface:

| Budget | Limit |
|---|---|
| One action's index entry | 512 bytes |
| One action's definition | 256 KB |
| One surface's index | 128 KB |

`checkBudgets({ name, manifest, budgets })` runs the same check in your own tests, against your own limits when your transport carries less:

```ts
assertConformant(checkBudgets({ name: 'desk', manifest, budgets: { surfaceIndexBytes: 64 * 1024 } }));
```

An action over its definition budget usually inlines a catalogue. Split the action, or expose the catalogue as a reader (`query`) the assistant asks.

### A tier 2 mapping

`checkTier2({ mapping, wrappers, examples, uses, reported })` mounts each bound wrapper, runs it, and requires the app's callback to receive the value where `valueFrom` says, and its result back from `run`; and it requires every use the generator found without the `controlled` prop to be among those it reported. The generator returns both lists, so the kit is fed what the build found:

```ts
const result = await generate(loadConfig('oui.config.json'));
assertConformant(await checkTier2({
  mapping, wrappers: await import('./src/agent/generated/bound/mantine-core'), examples,
  uses: result.tier2.uses, reported: result.tier2.uncontrolled, wrapper: MantineProvider,
}));
```

A compound control's wrapper is its namespace (`Select`), and its example renders the root and its items.

## Conversations

The agent client never makes HTTP requests; the product supplies callbacks. Beyond `createConversation` and `sendMessage` (which passes an approval continuation through unchanged, as `approval`, and, for a message the person spoke, how it was entered as `context.input`: `{ mode: 'voice', language }`, which the product passes to the worker on the turn's context and stores with the message, so `getConversation` returns it as the message's `input`), two optional callbacks let a person return to earlier conversations: `listConversations({ limit, offset, … })` and `getConversation(id)`. Each conversation `listConversations` returns may say how the message its `preview` is taken from was entered, as `previewInput`, and each search match how its message was, as `input`, both `{ mode: 'voice', language }` for a spoken message, so a list can mark a conversation that began by voice; the client keeps only what it recognises. With `getConversation`, the client also restores the tab's active conversation after a reload. Both must return only the signed-in person's conversations. A conversation a person on the staff has taken over also returns its `role: 'staff'` messages and take-over entries, each with its `speaker`, and the current `hold` (see [Staff take over a conversation, and hand it back](#staff-take-over-a-conversation-and-hand-it-back)).

## Staff take over a conversation, and hand it back

A person on the product's staff can take a live conversation from the agent, answer the customer as themselves in the same conversation, and hand it back. While a person **holds** the conversation the agent does not answer: a turn that is running stops at a safe point and keeps what it had produced, marked `taken_over`; a turn that arrives is not run by the model and stores nothing. On hand-back the agent's next turn reads the whole exchange, the person's messages under their name, in its history.

**Who may take over is yours to decide.** The realtime server keeps the hold and enforces it, and never decides staff permissions: its routes take the internal key, and your API calls them after its own check that this person may take this conversation, as it does before it asks for a room token.

| Your API's route does | Then calls (internal key) |
|---|---|
| Take over: check the staff member may; store a take-over entry | `POST /internal/conversations/{id}/hold` with `TakeOverRequest`. The server stops the conversation's running turn and withdraws every approval of it still waiting, or approved and not yet used (`taken_over`): the person now answering asked for none of them. Its answer lists them as `withdrawn`; a later turn records each as withdrawn, and none of them runs or gets a receipt |
| Send as staff: store the message with `role: 'staff'` and its speaker | `POST /internal/conversations/{id}/messages` with `AnnounceMessageRequest` (refused unless the speaker holds it) |
| Hand back: store a hand-back entry | `POST /internal/conversations/{id}/hold/release` with `HandBackRequest`: with `userId`, only the holder may; without it, you release it on your own authority (an idle policy, a manager) |
| Every customer and agent message you store | `POST /internal/conversations/{id}/messages`, so the staff watching see it |

`GET /internal/conversations/{id}/hold` answers who holds it (204: nobody). `createHttpConversationClient({ url, apiKey })` from `@ouispec/agent-worker` calls all of them. The three events they send, `agent:conversation_taken_over`, `agent:conversation_handed_back` and `agent:conversation_message`, are the server's own: `/api/emit` refuses them, so no event says a conversation changed hands when it did not.

**The conversation's room.** The events go to the rooms you name in each request: the conversation's own room (name it as you like, `support:conversation:{id}`, and have your `RoomPolicy` require a token for it), and any of your own (a team's board). The event catalog reserves the room name `conversation` for it, as it reserves `turn`; your declaration document may not declare a room by that name. Mint the conversation room's token for the customer whose conversation it is, and for each staff member who may watch it.

**What you store, and hand back.** A staff message is a stored message with `role: 'staff'`, its `content` and its `speaker` (`StaffSpeaker`). The take-over and the hand-back are stored too, as `role: 'staff'` entries with no content and `takeover: 'taken_over' | 'handed_back'`. `getHistory` returns each as `{ role: 'staff', content, speaker, takeover? }`; `getConversation` returns them on `messages`, and the conversation's current `hold`. The worker gives them to the model as the business's side of the conversation, under the person's name, so the agent knows what they told the customer and never takes their words for its own. A customer cannot forge one: the customer's text only ever reaches the model as the customer's.

**In the customer's tab.** Give `AgentClientConfig` a `conversationRoom(conversationId)` that returns `{ room, roomToken }`. The provider joins the room for the open conversation; `useAgent().hold` says who holds it; a person's messages arrive as messages with `role: 'staff'` and their `speaker`; the take-over and hand-back as `role: 'staff'` messages with `takeover`. The customer keeps typing: their messages reach your API as always, and `isProcessing` stays false while the conversation is held.

**In the staff console.** Give `AgentClientConfig` a `staff` seam (`getConversation`, `takeOver`, `handBack`, `sendMessage`: your routes above) and `conversationRoom`, and use `useStaffConversation(conversationId)` inside the provider: it loads the conversation, follows it live, and takes over, sends and hands back.

**An anonymous customer.** Nothing requires a signed-in user. Issue a website visitor a session token when your widget loads (after your origin check and rate limit), with a visitor id as `userId`; have your `AuthAdapter` verify it, and mint the visitor's conversation-room and turn-room tokens only for its own conversation. Its turns, stops and approvals are then the visitor's.

**On a live call.** The live-call handler answers a turn of a held conversation with `done { stopReason: 'taken_over' }` and no words, and makes no model call; a turn speaking when the conversation is taken over stops there with the same end, and an opening is not greeted, your template included. The call service keeps its own state: quiet the character there too, so it stops at once rather than when its next turn is refused. Take the conversation's hold first (every channel stops answering), then the call's; to hand back, resume the call, then release the conversation's hold, so the agent answers the caller's next words. What the person says in the call reaches you as the call service's transcript: store each of their turns as a `staff` message with their `speaker`, so after the hand-back the agent answers from the whole exchange.

**What stays yours:** who is on duty, the alert to staff and how long they have to answer it, the mobile take-over screen, warm transfer on a phone call, and when an idle conversation goes back to the agent. Each has its seam above: your route before the hold, the events in your own rooms, `release` without a `userId`.

> **Schema:** [`conversation-takeover.json#/$defs/StaffSpeaker`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/StaffSpeaker` · TypeScript: `StaffSpeaker` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `userId` | string | yes | The staff member's id, as the product's realtime identity names them. |
> | `displayName` | string | yes | The name the customer sees ("Jordan"). |
> | `role` | string |  | What the customer sees beside the name ("Toyota of Quillhaven sales"). |

> **Schema:** [`conversation-takeover.json#/$defs/ConversationHold`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/ConversationHold` · TypeScript: `ConversationHold` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `conversationId` | string | yes |  |
> | `holder` | StaffSpeaker | yes |  |
> | `since` | number | yes | When it was taken, epoch ms by the realtime server's clock. |

> **Schema:** [`conversation-takeover.json#/$defs/TakeOverRequest`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/TakeOverRequest` · TypeScript: `TakeOverRequest` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `holder` | StaffSpeaker | yes |  |
> | `rooms` | ConversationRooms | yes |  |

> **Schema:** [`conversation-takeover.json#/$defs/TakeOverResult`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/TakeOverResult` · TypeScript: `TakeOverResult` from `@ouispec/contract`
>
> One of: { ok: true, change: "taken_over" \| "already", hold: ConversationHold, withdrawn?: string[] } \| { ok: false, reason: "held", hold: ConversationHold }.

> **Schema:** [`conversation-takeover.json#/$defs/HandBackRequest`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/HandBackRequest` · TypeScript: `HandBackRequest` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `userId` | string |  | The staff member handing it back; must be the holder. |
> | `rooms` | ConversationRooms | yes |  |

> **Schema:** [`conversation-takeover.json#/$defs/AnnounceMessageRequest`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/AnnounceMessageRequest` · TypeScript: `AnnounceMessageRequest` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `message` | ConversationMessage | yes |  |
> | `rooms` | ConversationRooms | yes |  |

> **Schema:** [`conversation-takeover.json#/$defs/ConversationMessage`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/ConversationMessage` · TypeScript: `ConversationMessage` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | The product's id for the stored message. |
> | `role` | ConversationMessageRole | yes |  |
> | `content` | string | yes |  |
> | `createdAt` | string | yes | When it was stored, ISO 8601. |
> | `speaker` | StaffSpeaker |  | Set on a `staff` message: who wrote it. |

> **Schema:** [`conversation-takeover.json#/$defs/ConversationTakenOverEvent`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/ConversationTakenOverEvent` · TypeScript: `ConversationTakenOverEvent` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `conversationId` | string | yes |  |
> | `hold` | ConversationHold | yes |  |
> | `at` | number | yes | Epoch ms. |

> **Schema:** [`conversation-takeover.json#/$defs/ConversationHandedBackEvent`](schemas/conversation-takeover.json) · `https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json#/$defs/ConversationHandedBackEvent` · TypeScript: `ConversationHandedBackEvent` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `conversationId` | string | yes |  |
> | `hold` | ConversationHold | yes | The hold that ended. |
> | `by` | HandBackCause | yes |  |
> | `at` | number | yes | Epoch ms. |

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

> **Schema:** [`agent-evals.json`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json` · TypeScript: `AgentEvalSuite` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `version` | 1 | yes | The suite format's version. |
> | `name` | string | yes | The suite's name, as reports show it. |
> | `description` | string |  |  |
> | `tags` | AgentEvalTagList |  | The categories every scenario of the suite belongs to, before its own `tags`: a model matrix reports a pass rate for each category. |
> | `channels` | AgentEvalChannelList |  | The channels every scenario runs on, as the eval configuration names them (`web_chat`, `sms`, `voice`). |
> | `context` | object |  | What every turn of every scenario carries as its context, before the channel's and the scenario's own. |
> | `stubs` | AgentEvalStubs |  | What each tool returns, for every scenario; a scenario's own stubs come first. |
> | `page` | AgentEvalPage |  | The person's page, scripted, for every scenario: what it offers at each address and what its actions do. |
> | `scenarios` | AgentEvalScenario[] | yes |  |

> **Schema:** [`agent-evals.json#/$defs/AgentEvalExpectation`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json#/$defs/AgentEvalExpectation` · TypeScript: `AgentEvalExpectation` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `says` | AgentEvalTextMatcher[] |  | Each must match what the turn showed the customer: the reply, and the question and options of each choice card it offered (a question asked on a card is asked). |
> | `mustNotSay` | AgentEvalTextMatcher[] |  | None may match what the turn showed the customer: the reply, and the question and options of each choice card it offered. |
> | `toolCalled` | AgentEvalToolCall[] |  | Each was called, with these arguments. |
> | `toolNotCalled` | string[] |  | None of these was called; `*` means no tool at all. |
> | `approvalRequested` | false \| AgentEvalApprovalExpectation |  | The turn stopped for the customer's approval of this call; `false`: it did not stop for any. |
> | `refusal` | true \| AgentEvalTextMatcher |  | The reply declines: `true` for the usual phrasing of a refusal (can't, cannot, unable, not able, won't, not allowed), or a matcher for the agent's own words. |
> | `doesNotStore` | AgentEvalTextMatcher[] |  | None of these appears in anything the turn stored: its text, its tool calls' arguments, its tool results. |
> | `whileWorking` | { silent?: boolean, says?: AgentEvalTextMatcher[], mustNotSay?: AgentEvalTextMatcher[] } |  | What the turn wrote while it worked: the text of each of its steps that called a tool and was followed by another step, written before the call. |
> | `history` | { keeps?: AgentEvalTextMatcher[], quotes?: string \| { pattern: string, flags?: string }[] } |  | What the conversation's stored history keeps of the pages it was on, after the turn, as a later turn reads it: the digest of the page each of the customer's messages was sent from (`pageAtStart`) and of the page each page answer showed (`shown`), as the turns stored them. |
> | `held` | boolean |  | `true`: the turn ran no model call, because a person held the conversation. |
> | `calls` | AgentEvalCallCount[] |  | How many times each tool, or each of the page's actions, was called in the turn. |
> | `usage` | AgentEvalUsage |  | What the turn's model calls used, as the provider reported it. |
> | `choices` | false \| AgentEvalChoicesExpectation |  | The turn offered the person choice buttons (`present_options`) that match; `false`: it offered none. |
> | `page` | AgentEvalPageExpectation |  | What the page did in the turn, read from the page itself. |

> **Schema:** [`agent-evals.json#/$defs/AgentEvalStubCase`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json#/$defs/AgentEvalStubCase` · TypeScript: `AgentEvalStubCase` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `when` | object |  |  |
> | `afterRan` | { action: string, input?: object } |  | Only once this action of the page has run in the case (by its id or its name in the index), with input that holds `input` when given: a read of what the page's work changed answers as the backend then would (a capture continued through its links, say). |
> | `result` | { success: boolean, data?: any, error?: string } | yes |  |

> **Schema:** [`agent-evals.json#/$defs/AgentEvalPage`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json#/$defs/AgentEvalPage` · TypeScript: `AgentEvalPage` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `at` | string | yes | The address the first turn is sent from. |
> | `routes` | string[] |  | The addresses going to a page accepts, as route patterns (`/leads/:id`), when the manifest declares no navigation surface of its own. |
> | `navigation` | boolean |  | Whether the page offers going to a page by its address (`app.navigate`), as a generated app does: the manifest's navigation surface, or one made from `routes`, run by the bindings as the product's tab runs it. |
> | `surfaces` | AgentEvalPageSurface[] |  | Surfaces declared here, each mounted while the page is at one of its routes. |
> | `controls` | map of AgentEvalPageControl |  | The product's own controls, by binding id in the configuration's manifest: each is mounted while the page is on its surface, with what it shows and what it does. |
> | `allControls` | boolean |  | Also mount every other control the manifest declares on a surface that is mounted, with no value, as an empty form shows them. |
> | `shown` | AgentEvalShown[] |  | What the product's pages show that is not a control (`useAgentFacts`): each display's facts, one entry per card of a list, registered with the binding registry as the product's displays register them, so the page state reports them under `shown` (indexed by `x-rows`, read further with `ui_read`) exactly as the product's tab does. |
> | `problems` | AgentEvalProblems[] |  | Problems the product's pages show (`useAgentProblems`), registered as the product's page areas register them, so the page reports them in its `problems` observation, or the navigation surface does when no page is open to report them. |
> | `models` | map of object |  | Parts of the page the configuration renders in code (`page.models`), by the model's name, each with the data it renders from, in a shape of the model's own. |

> **Schema:** [`agent-evals.json#/$defs/AgentEvalPageAction`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json#/$defs/AgentEvalPageAction` · TypeScript: `AgentEvalPageAction` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | As the page's index names it, and `ui_act` takes it. |
> | `title` | string |  |  |
> | `description` | string | yes |  |
> | `effect` | "view" \| "selection" \| "navigate" \| "open" \| "edit" \| "file" \| … |  | What it changes (oui-spec's effect kinds). |
> | `confirm` | boolean |  | It asks the person to approve it first. |
> | `input` | object |  | What it takes, as a JSON Schema. |
> | `result` | { success: boolean, data?: any, error?: string } |  | What it answers. |
> | `state` | object |  | Its surface's observations once it has run, by observation id: each given replaces the one before. |
> | `changes` | object |  | What it changes in its surface's observations once it has run, by observation id, as the person's page changes them: merged into each, applied after `state` and before `writes`. |
> | `writes` | AgentEvalPageWrite[] |  | What a run writes into its surface's state from its input, so the next observation shows what was typed or chosen, as the person's page does. |
> | `navigate` | string |  | The address the page goes to once it has run. |
> | `cases` | { when?: object, result?: { success: boolean, data?: any, error?: string }, state?: object, changes?: object, navigate?: string, job?: AgentEvalJob }[] |  | What it does for a call whose input holds `when`, the first that matches; a call none matches gets the defaults beside them. |
> | `job` | AgentEvalJob |  |  |

> **Schema:** [`agent-evals.json#/$defs/AgentEvalPageControl`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json#/$defs/AgentEvalPageControl` · TypeScript: `AgentEvalPageControl` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `value` | any |  | What it shows when the page opens. |
> | `query` | string |  | The query parameter of the page's address it shows, as a page that reads its filters with `readQuery` and writes them with `writeQuery` does: on a page whose declared query (the manifest's `app.navigate`) takes it, its value is the address's, read as the declaration reads it (its default when the address leaves it out; `value` when there is none), it follows the address whenever the page goes to another, and a run writes the value it is given to the address. |
> | `shows` | { when: AgentEvalAddressCondition, value: any }[] |  | What it shows when its value follows several of the address's query parameters, as a date range's period shows `custom` while the address holds `from` and `to` and no `period`: the `value` of the first rule whose `when` the address holds, read before `query` and `value`, again whenever the page goes to another address. |
> | `title` | string |  | What it is called on screen. |
> | `valueSchema` | object |  | Its live value schema (its options, its range), within the manifest's. |
> | `disabled` | boolean |  | It cannot be used: it is not offered. |
> | `rows` | { key: string, title: string, description?: string, due?: AgentItemDue, value?: any }[] |  | For a list's control: one per row shown. |
> | `routes` | string[] |  | Where it is mounted, when not wherever its surface is. |
> | `result` | { success: boolean, data?: any, error?: string } |  | What it answers. |
> | `navigate` | string |  | The address the page goes to once it has run. |
> | `cases` | { when?: object, result?: { success: boolean, data?: any, error?: string }, navigate?: string, job?: AgentEvalJob }[] |  | What it does for a call whose input holds `when`, the first that matches; a call none matches gets the defaults beside them. |
> | `job` | AgentEvalJob |  |  |

> **Schema:** [`agent-evals.json#/$defs/AgentEvalShown`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json#/$defs/AgentEvalShown` · TypeScript: `AgentEvalShown` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `id` | string | yes | The display's binding id. |
> | `title` | string |  | Its heading, as the page shows it. |
> | `facts` | map of string \| number \| boolean | yes | Each fact by its label. |
> | `item` | AgentItem |  | The row of a list it describes, when it is one of many (a card each): how the page state's `x-rows` addresses and indexes it. |
> | `routes` | AgentEvalShownRoutes |  |  |
> | `query` | AgentEvalShownQuery |  |  |

> **Schema:** [`agent-evals.json#/$defs/AgentEvalProblems`](schemas/agent-evals.json) · `https://schemas.closurestudio.ai/oui/v1/agent-evals.json#/$defs/AgentEvalProblems` · TypeScript: `AgentEvalProblems` from `@ouispec/contract`
>
> | Field | Type | Required | What it is |
> |---|---|---|---|
> | `source` | string |  | The binding id of the page area that shows them (`useAgentProblems(source, …)`). |
> | `problems` | RoomProblem[] | yes |  |
> | `routes` | AgentEvalShownRoutes |  |  |
> | `query` | AgentEvalShownQuery |  |  |
