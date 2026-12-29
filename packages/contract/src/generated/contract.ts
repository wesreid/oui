// GENERATED FILE — DO NOT EDIT.
//
// Generated from schemas/*.json, the OUI integrator contract, by @ouispec/contract.
// Edit the schemas, then: pnpm generate (in packages/contract).

/**
 * The contract major. A breaking change to any schema of the contract bumps it, and it is in
 * every `$id`.
 */
export const MANIFEST_VERSION = 1;

/**
 * Where the contract’s schemas are identified: each `$id` is this followed by the file name.
 */
export const CONTRACT_SCHEMA_BASE = 'https://schemas.closurestudio.ai/oui/v1/';

// ─── JSON Schema, as capabilities declare their inputs and values ──────────────
// https://schemas.closurestudio.ai/oui/v1/json-schema.json

/**
 * The subset of JSON Schema (draft 2020-12) every capability declares its input and values in.
 * It is what assistant tool inputs are written in, so a declared or derived schema is used as
 * is. `x-unit` names the unit a number is in: `px`, `%`, `°`; `x-space` names the frame it is
 * measured in; `x-rows` and `x-ref` say which lists hold addressable rows and which inputs
 * address them; `x-row-of` says which list of a control's rows an input names; `x-routes` says
 * which pages a navigation query belongs to.
 */
export interface JsonSchema {
  type?: JsonSchemaType | readonly JsonSchemaType[];
  description?: string;
  enum?: readonly (string | number | boolean | null)[];
  const?: string | number | boolean | null;
  properties?: Readonly<Record<string, JsonSchema>>;
  required?: readonly string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  /** No two items are the same. */
  uniqueItems?: boolean;
  minimum?: number;
  maximum?: number;
  multipleOf?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  /**
   * A string's format: `date`, `time`, `email`, `uri`, or `oui-attachment`, an input that takes
   * a file the user attached (OUI spec §7.3.11): the agent passes the attachment's id, and the
   * client hands the action the file or its text, as `x-oui-attachment` declares.
   */
  format?: string;
  oneOf?: readonly JsonSchema[];
  anyOf?: readonly JsonSchema[];
  default?: unknown;
  /** The unit a number is in: `px`, `%`, `°`. */
  'x-unit'?: string;
  /**
   * On a room action's input property: the setting of the action's engine it sets, by the
   * setting's id in the app's engine catalog (`engine-catalog.json`). The generator gives the
   * property that setting's range, unit, options, default and words where the room's own schema
   * leaves them out, and refuses an id none of the capability's engines has.
   */
  'x-engine-parameter'?: string;
  /**
   * The frame a length, a point or a fraction is measured in, in the room's own words:
   * `artboard` (from its top left), `canvas`, `layer` (the layer's own content),
   * `artboard-fraction` (0–1 of the artboard's width and height). A room names its spaces in
   * its description or a recipe.
   */
  'x-space'?: string;
  /**
   * On an array of objects in an observation: the list is a collection the assistant addresses
   * rows of (a document's layers, its artboards). It names the property each row is addressed
   * by and the one a person calls it by, so a list too long for the page state keeps an index
   * of every row instead of a count, and a title given where an id is expected resolves to its
   * row.
   */
  'x-rows'?: RowList;
  /**
   * On a string (or the items of an array of strings) in an action's input: the value addresses
   * a row of one of the surface's `x-rows` lists, each named `<observation id>/<list
   * property>`, or `<observation id>` when the observation itself is the list. The row's id, or
   * its exact title when one row has it.
   */
  'x-ref'?: readonly string[];
  /**
   * On a string in an action's input: the value names a row of the list at this place in its
   * surface's observations, `<observation id>/<path>`: a page's list of a control's rows is
   * `state/lists/<control id>`. The row's key, or its exact title when one row has it. It is
   * how an assistant's index of the page says, on the action's own line, which rows it takes,
   * so the assistant acts without first asking for the definition. `x-ref` says the same of an
   * `x-rows` list.
   */
  'x-row-of'?: string;
  /**
   * On one alternative of the generated `app.navigate` action's `query`: the routes whose page
   * takes that query (`/dashboard/service-lane`). The page declares it (`page-query.json`); the
   * navigation runtime checks a call's query against the alternative of the route it goes to.
   */
  'x-routes'?: readonly string[];
  /**
   * The titles of an `enum`'s values, in its order: what a person reads each option as, where
   * that says something its value does not (a song's section `a1` is "Chorus · 0:19–0:38", a
   * language `hi` is "Hindi"). A choice whose options a page gives at run time carries it, so
   * an assistant's index of the page names each option by value and title (OUI spec §7.3.8,
   * `choices`), the assistant chooses without first asking for the definition, and an answer
   * that names an option by its title is matched to its value (OUI spec §4.3). It may name
   * fewer values than the enum has, its first.
   */
  'x-enum-titles'?: readonly string[];
  /**
   * How many allowed values a shortened `enum` leaves out. Only in the page state, where a
   * row's options are summarised; a tool's input schema always lists every value.
   */
  'x-enum-omitted'?: number;
  /**
   * On a string with `format: oui-attachment`: what the action takes once the client resolves
   * the attachment's id. `as`: `file` (a `File`, as the user's own file choice produces) or
   * `text` (the file's text, for an input that takes markup or JSON). `mediaTypes`: the types
   * it accepts, `type/*` for a family; any when absent.
   */
  'x-oui-attachment'?: {
    as: 'file' | 'text';
    mediaTypes?: readonly string[];
  };
}

/** How the rows of a list are addressed and indexed. */
export interface RowList {
  /**
   * The property of a row that actions address it by (`id`), or a dotted path to it
   * (`item.key`).
   */
  ref: string;
  /**
   * The property of a row a person calls it by (`name`), or a dotted path to it (`item.title`).
   */
  title: string;
  /**
   * The other properties an index row keeps, each a property or a dotted path: the few that
   * tell rows apart (a layer's kind, the artboard it is on, the display a fact row belongs to).
   */
  index?: readonly string[];
  /**
   * The property beside the list, in the same object, that holds the refs of the rows the
   * person has selected. Selected rows are kept whole however short the list gets.
   */
  selection?: string;
}

/** A JSON Schema type name. */
export type JsonSchemaType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

// ─── What an action does, and how a job settles ────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/action-effect.json

/**
 * What using an action does: one vocabulary for a design-system control's binding, a room
 * catalog's entry and a generated API tool, so a page control, a room action and an API call
 * are told apart by what they change, never by where they are declared.
 *
 * | Effect | What it changes | Access |
 * |---|---|---|
 * | `view`, `selection`, `navigate`, `open` | What is shown | read |
 * | `edit` | The document, one undo step | write |
 * | `file` | Imports or exports a file | write |
 * | `mutate` | Backend data, through an API operation | write |
 * | `job` | Starts work that outlives the call, settled on its outcome | write |
 * | `transaction` | An irreversible external act: an order, a payment, a send, a publish | write, approved |
 *
 * A `transaction`, and any `write` declared `destructive`, runs only on an approval the person
 * gave, bound to the call.
 */
export type ActionEffect = SimpleEffect | {
  kind: 'navigate';
  to: string;
  carries?: string;
} | {
  kind: 'open';
  container: string;
} | {
  kind: 'mutate';
  operation: string;
} | {
  kind: 'job';
  estimatedDuration?: string;
  timeoutMs?: number;
} | {
  kind: 'transaction';
  operation?: string;
  estimatedDuration?: string;
  timeoutMs?: number;
  approvalMinutes?: number;
};

/** An effect that needs nothing but its name. */
export type SimpleEffect = 'view' | 'selection' | 'edit' | 'file';

/**
 * The effect kinds, in the order of the table above. The vocabulary, what each one may change,
 * and what needs the person's approval are OUI's (`oui-spec`).
 */
export type ActionEffectKind = 'view' | 'selection' | 'navigate' | 'open' | 'edit' | 'file' | 'mutate' | 'job' | 'transaction';

/**
 * Whether an effect only changes what is shown (`read`), or changes something (`write`). An
 * action that declares no effect is a `write`.
 */
export type EffectAccess = 'read' | 'write';

/**
 * Where an action whose effect is `job` or `transaction` is:
 *
 * - `started`: the handler returned; the job is tracked from this moment, so an outcome that
 * arrives before the first poll is kept.
 * - `running`: still going; the runtime polls the app's `JobTracker`.
 * - `complete`: the job's declared completion arrived; the result exists.
 * - `failed`: its declared failure arrived; the result never will.
 * - `timeout`: it did not finish within `timeoutMs`. A failure, never a late success.
 * - `unverified`: no `JobTracker`, or no job id to follow: the work was started but cannot be
 * confirmed from the page.
 */
export type JobStatus = 'started' | 'running' | 'complete' | 'failed' | 'timeout' | 'unverified';

/**
 * A job's end, as the assistant is told it. `complete` means the result exists; `failed` that
 * it never will. A `complete` outcome carries the declared result fields beside its job id.
 */
export type JobOutcome = {
  status: 'complete';
  jobId: string;
  [key: string]: unknown;
} | {
  status: 'failed';
  jobId: string;
  error: string;
};

/**
 * What an action that settles on a job reports, from its first answer to its last: `started`
 * (with the job id when the handler gave one), `running` while it polls, then the `JobOutcome`,
 * or `unverified`. A `timeout` is reported as the error `TIMEOUT`, never as data.
 */
export type JobSettlement = {
  status: 'started';
  jobId?: string;
  [key: string]: unknown;
} | {
  status: 'running';
  jobId: string;
} | JobOutcome | {
  status: 'unverified';
  message: string;
};

// ─── The binding a control carries ─────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/agent-binding.json

/**
 * The semantic binding a design-system control carries: what the control means, in the user's
 * terms, declared where the page uses it, as its `agent` prop.
 *
 * It uses a room catalog entry's vocabulary (id, title and description; `ActionEffect`;
 * `destructive`), so to the generator a page control and a room entry look the same. What is
 * never written: the input schema, which is derived from the control's own props, and where the
 * control is, which the generator derives from the page's component tree.
 *
 * **Every value is a build-time constant**. The generator reads bindings from source without
 * running it, so each value is a literal, a `const` it can follow, a property of a constant
 * object, a template literal or `+` over those, or a single-literal type read through the type
 * checker. A value built by a call (`t('save')`, `format(...)`) is refused, naming the binding.
 * A field's build-time `hint` and `placeholder` are added to its tool description the same way.
 */
export interface AgentBinding {
  /**
   * Stable, globally unique, dotted and lower-kebab: `voices.library`, `voices.detail.engine`.
   * The first segment is the area. The tool name is the id with `.` and `-` as `_`, at most 64
   * characters.
   */
  id: string;
  /** Defaults to the control's visible label or aria-label. */
  title?: string;
  /** What using it does, for someone who cannot see the screen. */
  description: string;
  /** What using it does: what reach paths, data and verification are derived from. */
  effect?: ActionEffect;
  /**
   * What each kind of row of an itemized control does, when its rows do different things (a
   * result's hand-offs: one opens another page with the result, another reuses it here): the
   * row kind, the part of the row's key after its last `:` (`gal_1:animate` is `animate`), to
   * its effect. A navigate effect names the page and what it carries, so the assistant knows
   * where each row leads and what goes with it. Only an itemized control declares it.
   */
  rowEffects?: Readonly<Record<string, ActionEffect>>;
  /**
   * It removes or replaces something the person made; running it needs the person's approval.
   */
  destructive?: boolean;
  /**
   * It changes what the person is working in (their account, project or role) rather than their
   * work; the assistant asks before using it.
   */
  confirm?: boolean;
  /**
   * The capability it runs on, as the app's engine catalog (`models` in `oui.config.json`)
   * names it: its knowledge says which engine does the work, and each engine's knowledge says
   * where it is used. A build with a catalog refuses one it does not name.
   */
  capability?: string;
  /**
   * Which of that capability's engines' tasks it does, by the task's id; absent when it does
   * whatever the person chooses. Needs `capability`, and a build with a catalog refuses a task
   * none of the capability's engines does.
   */
  task?: string;
  /**
   * For a field that sets one of the engine's settings: the setting's id. With a catalog, the
   * field's input schema gets that setting's range (narrowed to the control's own), unit,
   * options, default and words where the control's props leave them out, and the build refuses
   * a setting none of the capability's engines has, or one whose type is not the field's. Needs
   * `capability`.
   */
  parameter?: string;
  /** Set when the control is one of a list's rows: which row. */
  item?: AgentItem;
}

/** One of several of the same control rendered from a list: which one it is. */
export interface AgentItem {
  /** The id of what the row shows (a voice id, a project id). */
  key: string;
  /** What the row is called on screen (the voice's name). */
  title: string;
  /**
   * What this row is, when the rows' meanings are only known at run time (a model's parameters,
   * from its manifest). Shown with the row in the page state.
   */
  description?: string;
  /**
   * When the row is, or was, due (an invoice's due date, a task's deadline), as the app's own
   * data says: typed, so an agent ranks rows by lateness without reading on-screen text. Shown
   * with the row in the page state, and kept on its index row when a long list is shortened.
   */
  due?: AgentItemDue;
}

/**
 * A row's due date, typed. Both fields come from the app's own data: OUI never computes
 * `overdue` from `at` or the clock.
 */
export interface AgentItemDue {
  /**
   * When the row is, or was, due: an ISO-8601 date-time with seconds and its offset (RFC 3339),
   * like `2026-03-01T17:00:00Z` or `2026-03-01T09:00:00.000-08:00`.
   */
  at: string;
  /**
   * True once `at` has passed, as the app's own data decides it (an invoice paid on time is not
   * overdue after its date).
   */
  overdue: boolean;
}

/**
 * On a control the assistant must never operate — purely decorative, or chrome that duplicates
 * a bound control. The reason is required and is reviewed like any other declaration.
 */
export interface NonAgentBinding {
  nonAgent: string;
}

/** The `agent` prop of a single-purpose control. */
export type AgentProp = AgentBinding | NonAgentBinding;

// ─── The query a page reads from its address ───────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/page-query.json

/**
 * The query parameters a page reads from its address (`?view=declined&period=this_month`), each
 * by name, declared once with `defineQuery` and read with `readQuery` (`@ouispec/bindings`).
 * The generator reads the declaration where the page, a component it renders or an app hook
 * they call reads it, and the generated `app.navigate` takes it, so the assistant opens the
 * page already filtered to a question, in one call. A page that declares none takes its address
 * as before.
 *
 * **Every value is a build-time constant**, as a binding's are: a literal, a `const` it can
 * follow (an imported option list too), a property of a constant object, or a template literal
 * or `+` over those.
 */
export type PageQuery = Readonly<Record<string, QueryParam>>;

/**
 * One query parameter: free text, a number, an on/off flag, a day, or one of a list of values.
 */
export type QueryParam = QueryText | QueryNumber | QueryFlag | QueryDate | QueryChoice;

/** Free text: a name as the page shows it, a search. */
export interface QueryText {
  type: 'string';
  /**
   * What the value picks, for someone who cannot see the screen: what to pass and where it
   * comes from.
   */
  description: string;
  /** What the page shows when the address leaves it out. */
  default?: string;
  maxLength?: number;
  /**
   * It takes several values, written comma-separated in the address (`?tags=a,b`). A value
   * cannot hold a comma.
   */
  multiple?: boolean;
}

/** A number: a page of a list (`integer`, from 1), a minimum score. */
export interface QueryNumber {
  type: 'integer' | 'number';
  description: string;
  default?: number;
  minimum?: number;
  maximum?: number;
  /** The unit the number is in (`%`, `days`, `$`), as `x-unit` names it. */
  unit?: string;
}

/** On or off: `1` in the address is on, `0` or nothing is off (unless its default is on). */
export interface QueryFlag {
  type: 'boolean';
  description: string;
  default?: boolean;
}

/** A day, `YYYY-MM-DD`. */
export interface QueryDate {
  type: 'date';
  description: string;
  /** `YYYY-MM-DD`. */
  default?: string;
}

/**
 * One of a list of values (a view, a period, a status): the list a select or tabs already show,
 * by value and label.
 */
export interface QueryChoice {
  /**
   * Every value the page takes, each a string or `{ value, label, description }`: the same
   * option list its control renders.
   */
  values: readonly QueryValue[];
  description: string;
  /** One of `values`: what the page shows when the address leaves it out. */
  default?: string;
  /** It takes several of the values, comma-separated in the address (`?signals=a,b`). */
  multiple?: boolean;
}

/**
 * One value of a choice: the value, or the value with what a person calls it and what it means.
 */
export type QueryValue = string | {
  value: string;
  /** What a person calls it (`Declined work`). */
  label?: string;
  /** What it means, when its label does not say. */
  description?: string;
};

// ─── Control kinds, and the props their schemas come from ──────────────────────
// https://schemas.closurestudio.ai/oui/v1/control-kind-registration.json

/**
 * A control kind a design system adds. `ControlKind` is closed: a design system adds a kind
 * only by registering it, under an `x-` name. The registration ships in the design system's
 * control table (`$kinds`), where the generator reads it, and the design system registers it at
 * run time with `registerControlKind`, so the browser and the generator derive the same schema.
 */
export interface ControlKindRegistration {
  kind: RegisteredControlKind;
  /** What using it does, as a tool description starts: "Set the price range of". */
  verb: string;
  deriveSchema: KindSchemaDerivation;
}

/**
 * The built-in control kinds, closed:
 *
 * - `button`: press it (buttons, toolbar buttons, menu items, a row's action).
 * - `toggle`: set it on or off (switches, checkboxes).
 * - `text`: type into it (inputs, text areas).
 * - `number`: set a number (sliders, scrub fields).
 * - `choice`: choose one of its options (selects, radio groups, preset tiles).
 * - `multi-choice`: choose any of its options (multi-selects, checkbox groups, filter chips).
 * - `color`: set a colour or paint (colour pickers, swatches).
 * - `font`: choose a family and style (font pickers).
 * - `tabs`: select a tab.
 * - `date`: set a date.
 * - `date-range`: set a start and an end date.
 * - `file`: give it a file (upload zones, file buttons): the user's attached file, by its id,
 * which the client resolves to a `File`.
 * - `dialog`: close it. Opening is its trigger's.
 */
export type ControlKind = 'button' | 'toggle' | 'text' | 'number' | 'choice' | 'multi-choice' | 'color' | 'font' | 'tabs' | 'date' | 'date-range' | 'file' | 'dialog';

/**
 * A kind a design system registers: `x-` and lower-kebab, so it never collides with a built-in
 * one.
 */
export type RegisteredControlKind = `x-${string}`;

/** A built-in kind, or one a design system registers. */
export type AnyControlKind = ControlKind | RegisteredControlKind;

/** A key of `SchemaProps`: a prop a control's value schema is derived from. */
export type SchemaPropName = 'min' | 'max' | 'step' | 'unit' | 'wrap' | 'options' | 'minLength' | 'maxLength' | 'pattern' | 'inputType' | 'paintKinds' | 'allowNone' | 'clearable' | 'accept' | 'multiple';

/** One option of a choice, tab set or menu, as the control shows it. */
export interface ControlOption {
  value: string | number;
  title: string;
  /**
   * What choosing the option means, as the control shows it beside its title. The input schema
   * names it with the option, so the agent reads what the person reads.
   */
  description?: string;
  disabled?: boolean;
}

/**
 * The props a control's input schema is derived from, by the one derivation
 * (`deriveInputSchema`) the browser runs on live props and the generator on the props it reads
 * statically. A live schema may narrow the generated one but never widen it.
 */
export interface SchemaProps {
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Wraps past either end: an angle, where 181° is −179°. */
  wrap?: boolean;
  options?: readonly ControlOption[];
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  /** An input's `type`: `email`, `url`, `number`, `password`… */
  inputType?: string;
  /** The paint kinds a colour control offers: `solid`, `linear`, `radial`. */
  paintKinds?: readonly string[];
  /** A colour control can be set to no paint. */
  allowNone?: boolean;
  /** A choice that can be cleared (a toggleable tile grid). */
  clearable?: boolean;
  /**
   * The media types a file control takes, `type/*` for a family: an `<input accept>`'s types,
   * without file extensions.
   */
  accept?: readonly string[];
  /**
   * A file control that takes several files at once (an `<input multiple>`): its value is a
   * list of files, and one call gives it every file.
   */
  multiple?: boolean;
}

/**
 * How a registered kind's value schema follows from a control's props, as data, so the browser
 * and the generator derive it with the same function: the schema, and which of its keywords
 * each prop sets, by JSON Pointer. `options` sets a keyword to the values of the options that
 * are not disabled.
 *
 * ```json
 * { "schema": { "type": "object", "properties": { "low": { "type": "number" }, "high": { "type": "number" } } },
 *   "props": { "/properties/low/minimum": "min", "/properties/high/maximum": "max" } }
 * ```
 */
export interface KindSchemaDerivation {
  schema: JsonSchema;
  props?: Readonly<Record<string, SchemaPropName>>;
}

// ─── A design system’s control table ───────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/control-table.json

/**
 * A design-system package's control table as it ships (`agent-controls.json`): each interactive
 * export's `ControlDescriptor` by export name, and under `$kinds` the control kinds the design
 * system registers, if any. The package declares the table next to its controls, writes it at
 * build time, and names it in its `package.json` under `oui.agentControls`
 * (`closure.agentControls` is read during the transition; declaring both is an error). The
 * conformance kit holds every listed component to registering with the kind declared here.
 */
export interface ControlTableFile {
  /** The control kinds this design system registers. */
  $kinds?: readonly ControlKindRegistration[];
  [key: string]: ControlDescriptor | readonly ControlKindRegistration[] | undefined;
}

/** A design-system package's controls, by export name: the table without its `$kinds`. */
export type ControlTable = Readonly<Record<string, ControlDescriptor>>;

/**
 * One slot of a composite: its kind and the callback it binds. `callback` absent: the slot is
 * always interactive (a toast host's toasts, whatever the page passes). `rows`: the slot
 * registers once per row the control renders (a table's rows, a filter bar's pills), so its
 * action takes an `item`. `defaults`: what the slot always registers, over the component's (a
 * table's sort can be cleared), so the declared schema is as wide as the live one.
 * `schemaProps`: the component's props the slot's schema follows, as the component's own
 * `schemaProps` do for it.
 */
export interface SlotDescriptor {
  kind: AnyControlKind;
  callback?: string;
  rows?: boolean;
  defaults?: SchemaProps;
  /**
   * Props of the component the slot's schema is derived from, by `SchemaProps` key, over its
   * `defaults`: an upload zone's `multiple` makes its choose slot take several files.
   */
  schemaProps?: SchemaPropSources;
}

/**
 * An array prop whose entries carry their own `agent` (toolbar items, menu items, selection
 * actions).
 */
export interface EntriesDescriptor {
  prop: string;
  kind: AnyControlKind;
  callback: string;
  titleKey: string;
}

/**
 * How the generator reads one design-system component where a page uses it: what kind of
 * control it is, which of its props make it interactive, and where its schema, options, slots
 * and nested bindings come from. The component itself registers through `useAgentBinding` with
 * the same kind.
 */
export interface ControlDescriptor {
  /**
   * What a binding on the component itself makes. Absent when it binds only per slot or per
   * entry.
   */
  kind?: AnyControlKind;
  /**
   * Props whose presence makes a use interactive — a use with one of them must be bound. Empty:
   * always.
   */
  callbacks: readonly string[];
  /**
   * Props the schema is derived from, by `SchemaProps` key: the prop of the component each
   * comes from.
   */
  schemaProps?: SchemaPropSources;
  /** Where the options come from: the prop, and the keys of each option's value and title. */
  options?: OptionsSource;
  /** A composite with several callbacks: slot name → its kind and the callback it binds. */
  slots?: Readonly<Record<string, SlotDescriptor>>;
  entries?: EntriesDescriptor;
  /**
   * The control registers one binding per row it renders (a selectable grid), so its action
   * takes an `item`.
   */
  rows?: boolean;
  /**
   * A container: a dialog whose prop says whether it shows, or a tab set whose prop selects a
   * panel.
   */
  container?: {
    kind: 'dialog' | 'tabs';
    stateProp: string;
  };
  /**
   * What the schema props are when the page leaves them out, as the component defaults them.
   * The declared schema is the widest the control can take; the live one may only narrow it.
   */
  defaults?: SchemaProps;
  /**
   * It reports what it shows (`useAgentFacts`): its facts by label, under a binding the page
   * declares, which the manifest records as one of the page's `displays`. One that only shows
   * facts (a clip's parameters, a stat) has no `kind`, `slots` or `entries`: it is not a
   * control, so a use without a binding is not unbound. A control or a composite that also
   * reports what it shows (a card bound to open, a list) keeps its `kind`, `slots` or `entries`
   * beside it. It reports under its own `agent`; a composite, under its `agent`'s `slot`
   * binding when the page gives one, else under the first of its `parts` the page bound (as
   * that row, when the composite has an `item`).
   */
  display?: {
    /** An array prop that holds its facts, each labelled by `labelKey`. */
    itemsProp?: string;
    /** The key of each entry of `itemsProp` that holds its label. */
    labelKey?: string;
    /**
     * Labels of facts it reports that the page does not write (a stat's `Change`), which the
     * manifest records with the display.
     */
    labels?: readonly string[];
    /**
     * A composite's: the key of its `agent` that names what it shows apart from its controls
     * (`facts`), as `{ id, description }`.
     */
    slot?: string;
    /**
     * A composite's: the slots whose binding it reports under, in order, when the page gives no
     * `slot` binding.
     */
    parts?: readonly string[];
  };
  /** Props that give a default title, in order. `children` means the element's text. */
  titleProps: readonly string[];
}

/**
 * Where a control's options come from: the prop that holds them, and the keys of each option's
 * value, title and, when it has one, description.
 */
export interface OptionsSource {
  prop: string;
  value: string;
  title: string;
  description?: string;
}

/**
 * What a package declares to the generator under the `oui` key of its `package.json`: its
 * control table, its room catalog, and the components only the person may use. During the
 * transition the generator and the kit also read `closure.agentControls` and
 * `closure.agentCatalog`; a package declaring a key under both `oui` and `closure` is an error.
 */
export interface OuiPackageDeclaration {
  /** The path of the package's control table, relative to the package. */
  agentControls?: string;
  agentCatalog?: AgentCatalogManifestEntry;
  /**
   * Export name → why only the person may use it, such as the approval card. The generator
   * refuses an `agent` binding on one, in any package, a design system's included; a
   * person-only export is in no control table.
   */
  personOnly?: Readonly<Record<string, string>>;
}

/**
 * Props a control's schema is derived from, by `SchemaProps` key (every key but `options`,
 * which `OptionsSource` gives): the prop of the component each comes from.
 */
export interface SchemaPropSources {
  min?: string;
  max?: string;
  step?: string;
  unit?: string;
  wrap?: string;
  minLength?: string;
  maxLength?: string;
  pattern?: string;
  inputType?: string;
  paintKinds?: string;
  allowNone?: string;
  clearable?: string;
  accept?: string;
  multiple?: string;
}

// ─── A tier 2 mapping ──────────────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/tier2-mapping.json

/**
 * A tier 2 mapping: how an app binds the controls of a third-party design system it does not
 * own (MUI, Mantine, shadcn/Radix). It is a declaration, not handler code: `oui generate` emits
 * one module per mapping into `<out>/bound/`. Each wrapper accepts `agent`, calls
 * `useAgentBinding` with the app's own callback, returns that callback's result, and renders
 * the third-party component unchanged. The emitted module ships its own control table and is
 * treated exactly like a tier 1 package. On an enforced page, importing a mapped component
 * straight from the third-party package fails the build.
 */
export interface Tier2Mapping {
  $schema?: string;
  /** The third-party package the controls are imported from (`@mantine/core`). */
  package: string;
  /** Each mapped export, by its export name in that package. */
  controls: Readonly<Record<string, Tier2Control>>;
}

/**
 * Where the new value is in the callback's arguments: `{ "arg": 0 }` for Mantine's
 * `onChange(value)`, `{ "arg": 1 }` for MUI's `onChange(event, value)`, and `{ "arg": 0,
 * "path": "target.value" }` for a native-style event. The wrapper builds those arguments when
 * the assistant sets the value, and reads them back when the person does.
 */
export interface ValueFrom {
  /** The argument's position. */
  arg: number;
  /** A dotted path into that argument. */
  path?: string;
}

/**
 * One part of a control exported under a namespace: the export path of that part
 * (`Select.Root`, `Select.Item`, `Tabs.Tab`). A path is an export of the package, or one member
 * of one (one dot at most).
 */
export interface Tier2Part {
  /**
   * The part's export path: an export of the package, or one member of it, dotted
   * (`Select.Item`).
   */
  export: string;
  /** On an item part: the prop that is the option's value. */
  valueProp?: string;
  /**
   * On an item part: the props, in order, that give the option's title. `children` means its
   * text.
   */
  titleProps?: readonly string[];
}

/**
 * One mapped control. The bound wrapper reports the component's `disabled` prop, so a control
 * the page disables is not offered (a disabled job control is still followed until its job
 * settles).
 */
export interface Tier2Control {
  kind: AnyControlKind;
  /**
   * Props whose presence makes a use interactive. The first is the one a binding runs: for a
   * value, with the arguments `valueFrom` describes; for a button or a dialog, with an
   * event-shaped argument whose `isTrusted` is false.
   */
  callbacks: readonly string[];
  /** Required for every kind that takes a value (all but `button` and `dialog`). */
  valueFrom?: ValueFrom;
  /**
   * The prop that shows the value. The generator reports every use of the control that does not
   * pass it: there the handler would run, but the control would not show the new value.
   */
  controlled?: string;
  /** Where the options come from: the prop, and the keys of each option's value and title. */
  options?: OptionsSource;
  /** Props that give a default title, in order. `children` means the element's text. */
  titleProps?: readonly string[];
  /** Props the value schema is derived from, by `SchemaProps` key. */
  schemaProps?: SchemaPropSources;
  /** What the schema props are when the app leaves them out, as the component defaults them. */
  defaults?: SchemaProps;
  /**
   * A control exported under a namespace (Radix `Switch.Root`) or made of parts (Radix
   * `Select.Root` / `Select.Item`, Mantine `Tabs` / `Tabs.Tab`): its `root`, which takes the
   * callbacks, and, when the options are the items it renders, its `item`. The bound module
   * keeps every other member of each namespace (`Select.Trigger`, `Tabs.List`).
   */
  parts?: {
    root: Tier2Part;
    item?: Tier2Part;
  };
}

// ─── A room catalog, as data ───────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json

/**
 * A room catalog as plain data (tier 3): what a room with its own editing model — a canvas, a
 * chart, a timeline, a player — declares about everything a person can do in it, so the
 * assistant's actions and knowledge are generated from the room's code. Every declaration, none
 * of the functions: a room's package writes it as `agent-catalog.json` (named in `package.json`
 * under `oui.agentCatalog`) so a build-time generator reads the catalog without loading React
 * or the room's code; an app's own catalog is read through the app's Vite config.
 *
 * - **actions**: its operations, each carried out through the room's own reducer and commands,
 * with a JSON schema for the input;
 * - **fields**: its inspector's fields, each with its value's schema, unit, range, its
 * animation where the room has a timeline, and which kinds of thing it applies to;
 * - **commands**: its keymap, each command with its keys and what it does;
 * - **observations**: what the host reports about the room's state, including the problems it
 * has drawing it.
 *
 * A room derives each action's input from the schema its reducer already validates with
 * (`z.toJSONSchema`) and re-checks input with the same schema before applying it.
 */
export interface RoomCatalogData {
  /** The room's id: the surface id its assistant surface is published under (`room:<id>`). */
  room: string;
  title: string;
  /** What the room is for, in one or two sentences. */
  description: string;
  actions: readonly RoomActionData[];
  fields: readonly RoomFieldData[];
  commands: readonly RoomCommand[];
  observations: readonly RoomObservation[];
  /**
   * The kinds of problem it reports, in its own vocabulary. Default: the generic `problems`
   * schema.
   */
  problems?: readonly RoomProblemKind[];
  /** Tasks its tools carry out together, which only the room knows. */
  recipes?: readonly RoomRecipe[];
}

/**
 * What every catalog entry says about itself. Knowledge is generated from these words alone.
 */
export interface RoomEntryInfo {
  /** Stable, kebab-case, unique among the room's entries of its kind. */
  id: string;
  /** What the UI calls it: a button's label, a field's label, a command's name. */
  title: string;
  /** What it does, in a sentence or two, in the room's own terms. */
  description: string;
  /** Where a person does it: the tool, panel, button, key or gesture. */
  control: string;
}

/** One operation of the room, without its `run`. */
export interface RoomActionData extends RoomEntryInfo {
  kind: 'action';
  /**
   * An object schema: a tool's input is one, never a union at its top level. Its property
   * descriptions are the parameters' documentation.
   */
  input: JsonSchema;
  /**
   * What it changes: the document (`edit`), the selection, the view, files, backend data, a
   * job, a transaction.
   */
  effect: ActionEffect;
  /**
   * It removes or replaces something the person made; running it needs the person's approval.
   */
  destructive?: boolean;
  /**
   * The capability it runs on, as the app's engine catalog (`models` in `oui.config.json`)
   * names it, as a control's binding names it (`agent-binding.json`).
   */
  capability?: string;
  /**
   * Which of that capability's engines' tasks it does, by the task's id. Needs `capability`.
   */
  task?: string;
}

/** Which inspector section a field is in, as the inspector titles it. */
export interface RoomSection {
  id: string;
  title: string;
}

/**
 * A field's animation, in a room with a timeline. Animation is a capability, not a requirement.
 */
export interface RoomFieldAnimation {
  /** Set at the playhead, it is a keyframe there when the property is animated. */
  keyframeable: boolean;
}

/**
 * One inspector field, without its `read` and `write`: what it shows for the selection, and
 * what setting it does.
 */
export interface RoomFieldData extends RoomEntryInfo {
  kind: 'field';
  section: RoomSection;
  /**
   * The kinds of thing it applies to, in the room's vocabulary (`text`, `shape`, `artboard`…).
   */
  appliesTo: readonly string[];
  /**
   * The value's schema: its type, range (`minimum`/`maximum`), options (`enum`) and unit
   * (`x-unit`).
   */
  value: JsonSchema;
  /** How it animates, in a room with a timeline. A room without one leaves it out. */
  animation?: RoomFieldAnimation;
  /** Deprecated since oui-bindings 0.8: `animation: { keyframeable }`. Read for one minor. */
  keyframeable?: boolean;
}

/** One keymap command: what its key does. */
export interface RoomCommand extends RoomEntryInfo {
  kind: 'command';
  /** The group the room lists it under: tools, objects, edit, view. */
  group: string;
  /** Its keys as a person reads them (`⇧⌘G`). Empty when it has none. */
  keys: readonly string[];
  /**
   * `reserved`: its key is kept for a feature that is not built; it does nothing. Never
   * offered.
   */
  status: 'available' | 'reserved';
  /** Options the command takes beyond the selection (a nudge's direction). */
  options?: JsonSchema;
}

/**
 * Something the room reports about its state: the document, what is selected, or the problems
 * it has drawing it. The host pushes the value; the catalog declares what it means.
 */
export interface RoomObservation {
  id: string;
  description: string;
  schema: JsonSchema;
}

/**
 * One kind of problem a room or page reports, in its own vocabulary (`missing-font`,
 * `order-rejected`): the kind, and what it means.
 */
export interface RoomProblemKind {
  kind: string;
  description: string;
}

/**
 * A task the room's own tools carry out together, declared by the room because only it knows
 * the task (animating a property, placing an order). The generator turns it into a knowledge
 * recipe and ends it with reading what the room reports.
 *
 * In `name`, `trigger` and each step, `{room}` is the room's title, and these name the tool
 * that does a step, checked against the catalog when the knowledge is generated:
 * - `{action:<id>}`: the action's tool;
 * - `{command:<id>}`: the command, run with the `run-command` action;
 * - `{field:<id>}`: the field, set with the `set-properties` action;
 * - `{keyframeable}`: the ids of the fields that animate.
 */
export interface RoomRecipe {
  name: string;
  trigger: string;
  steps: readonly string[];
}

/**
 * A problem a room or page has drawing or reading what the person is working on: a face it
 * cannot load, text it therefore does not draw, an asset that failed, something an import could
 * not reproduce. Reported in a `problems` observation, so an assistant sees what the person
 * sees in the banners.
 */
export interface RoomProblem {
  /** `missing-font`, `font-error`, `unsupported-import`, `asset-failed`, `access-required`… */
  kind: string;
  /** The room's own words for it, as its banner says it. */
  message: string;
  /** Ids of the things not drawn because of it. */
  hides?: readonly string[];
  /**
   * How the person resolves it in the room: an action of this catalog, and the choices it
   * offers.
   */
  resolve?: {
    action: string;
    choices?: readonly Readonly<Record<string, unknown>>[];
  };
  /** Anything else that names the problem precisely (the face, the element). */
  detail?: Readonly<Record<string, unknown>>;
}

/**
 * One row an action changed: which list it is in, what addresses it, and everything about it
 * now.
 */
export interface RoomChangedRow {
  /**
   * The list it is a row of: `<observation id>/<list property>`, or `<observation id>` when the
   * observation itself is the list.
   */
  list: string;
  ref: string;
  /**
   * Everything about the row now, as `inspect` returns it. Left out when the row was removed,
   * and when an edit changed more rows than a result reports in full: `inspect` reads those.
   */
  detail?: Readonly<Record<string, unknown>>;
  /** The edit removed the row: nothing addresses it any more. */
  removed?: boolean;
}

/**
 * What running a catalog entry or a bound control did: its data, or why it could not be done,
 * in words a person would read. `pending` says the work outlives the call: a job was started
 * and is done only when its completion arrives (an action whose effect is `job` or
 * `transaction`). Every binding's `run` returns what the consumer's callback returned, so a
 * handler's `{ ok, pending: { jobId } }` reaches the runtime.
 */
export type RoomResult = {
  ok: true;
  data?: Readonly<Record<string, unknown>>;
  pending?: {
    jobId: string;
  };
  /**
   * The rows it changed, added or removed, each as its list's reader reports it now: what the
   * assistant checks its edit against, and the rows the page state keeps whole.
   */
  changed?: readonly RoomChangedRow[];
} | {
  ok: false;
  code: string;
  message: string;
};

/**
 * Where a room package names its catalog, under `oui.agentCatalog` in its `package.json`
 * (`closure.agentCatalog` is read during the transition). `hosts` are the exported components
 * that mount the room (and register it); a page that renders one has the room's surface.
 *
 * ```json
 * "oui": { "agentCatalog": { "path": "./dist/agent-catalog.json", "hosts": ["VectorStudioRoom"] } }
 * ```
 */
export interface AgentCatalogManifestEntry {
  path: string;
  hosts: string[];
}

// ─── The generated manifest ────────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/oui-manifest.json

/**
 * What the generator emits for each build (`oui-manifest.json`): every surface, action and
 * observation the build's UI offers. The runtime (`connectBindings`) offers the intersection of
 * the manifest and the handlers mounted right now, so an action the build declares is a tool
 * only while its control, or its room, is on screen. CI regenerates it and diffs it (`oui
 * generate --check`).
 */
export interface OuiManifest {
  /**
   * The contract major (`MANIFEST_VERSION`). A breaking change to any of these schemas bumps
   * it.
   */
  version: 1;
  /**
   * A hash of everything else in the manifest and the knowledge: the build's identity to the
   * assistant.
   */
  buildId: string;
  surfaces: readonly ManifestSurface[];
}

/**
 * The gates around each gated route of a page, by route: the values of the `routeGates` props
 * the route's element and its parent routes' elements are wrapped in, outermost first (`{
 * "/dashboard/campaigns": ["campaigns"] }`). A route is open to a session when the host allows
 * every one of its gates (`allows`), and a route not listed has none; a page is open when any
 * of its routes is. The host's predicate is given each value as written.
 */
export type RouteGates = Readonly<Record<string, readonly string[]>>;

/** One step of the way a person reaches a capability. */
export type ReachStep = {
  kind: 'route';
  path: string;
  title: string;
  nav?: string;
} | {
  kind: 'tab';
  binding: string;
  value: string | number;
  title: string;
} | {
  kind: 'dialog';
  binding?: string;
  title: string;
  openedBy: readonly string[];
} | {
  kind: 'panel';
  title: string;
  openedBy: readonly string[];
} | {
  kind: 'menu';
  title: string;
} | {
  kind: 'room';
  room: string;
  where: string;
  selection?: readonly string[];
};

/**
 * Where an action comes from: a bound control, a room's catalog entry, or the generated
 * navigation.
 */
export type ManifestActionSource = 'control' | 'room-action' | 'navigation';

/** One action a surface offers: one tool. */
export interface ManifestAction {
  /** The tool name: unique across the build. */
  name: string;
  /** The binding id, or `<room>/<kind>/<entry>` for a room's. */
  id: string;
  source: ManifestActionSource;
  /** The control kind, for a control: a built-in one, or one its design system registers. */
  control?: AnyControlKind;
  title: string;
  description: string;
  /** The tool's input: one object schema, never a union at its top level. */
  input: JsonSchema;
  /**
   * What running it does. A `job` or `transaction` settles on its outcome (`JobSettlement`); a
   * `transaction`, or a destructive `write`, runs only on the person's approval of the exact
   * call.
   */
  effect?: ActionEffect;
  /**
   * An itemized action whose rows do different things: each row kind (its key after its last
   * `:`) to its effect, as the binding declares it (`agent-binding.json`).
   */
  rowEffects?: Readonly<Record<string, ActionEffect>>;
  destructive?: boolean;
  /**
   * It changes what the person is working in (account, project, role): the assistant asks
   * first.
   */
  confirm?: boolean;
  /** One of a list's rows: the action takes the row as `item`. */
  itemized?: boolean;
  /**
   * The kind of item it acts on, as the app declares it: the nearest `AgentEntity` around it (a
   * row's, or one a whole page is wrapped in), else the named type of the rows of the nearest
   * list it is rendered in, when that type has an `id` and is not named as an option or a
   * choice; or, in a dialog or panel only controls on items of one kind open, that kind. Absent
   * when nothing declares one. The app-wide search says it with each result, so an assistant
   * never takes an action on one kind of item for a way to change another.
   */
  itemType?: string;
  /**
   * The capability it runs on, as its binding or room catalog declares it
   * (`agent-binding.json`): the knowledge's `engines` say what that capability's engines do.
   */
  capability?: string;
  /** Which of the capability's engines' tasks it does, as declared. */
  task?: string;
  /**
   * The engine setting a field sets, as its binding declares it: its input carries the
   * setting's range, unit, options and default from the catalog.
   */
  parameter?: string;
  /** How a person gets to it, from the page. */
  reach: readonly ReachStep[];
  /** The source file that declares it, relative to the app. */
  declaredIn?: string;
}

/** One observation a surface reports: its id, what it means, and its value's schema. */
export interface ManifestObservation {
  id: string;
  description: string;
  schema: JsonSchema;
}

/**
 * A page, a room on a page, a component shared by pages, the app's frame around the pages
 * (`shell`, from `oui.config.json`'s `shell` entries), or the app's pages themselves: going to
 * one by address (`navigation`).
 */
export type ManifestSurfaceKind = 'page' | 'room' | 'shared' | 'shell' | 'navigation';

/** One display a page shows: what reports its facts under the page state's `shown`. */
export interface ManifestDisplay {
  /** Its binding id: the `id` of its entries in `shown`. */
  id: string;
  /** Its heading, as the build reads it. */
  title: string;
  /** What it shows, from its binding. */
  description: string;
  /** The labels of its facts the build can read. */
  labels: readonly string[];
}

/** One surface: what it offers, where it can be mounted, and what it reports. */
export interface ManifestSurface {
  /**
   * `page:VoicesPage`, `room:vector-studio`, `shared:MoveToProjectModal`, `shell:StudioShell`,
   * `app:navigation`.
   */
  id: string;
  kind: ManifestSurfaceKind;
  title: string;
  description: string;
  /** The route patterns where it can be mounted. */
  routes: readonly string[];
  actions: readonly ManifestAction[];
  observations: readonly ManifestObservation[];
  /**
   * What a page or shell shows that is not a control (`useAgentFacts`): each display it
   * renders, by binding id, whose facts its state reports under `shown`. Absent when it renders
   * none, and in a manifest generated before 0.10.
   */
  displays?: readonly ManifestDisplay[];
  /**
   * A page's gated routes, each with its gates (`routeGates` in `oui.config.json`). Absent when
   * none of its routes is gated.
   */
  gates?: RouteGates;
  /**
   * For a page whose address opens one item: that item's kind, as the app declares it (the one
   * `AgentEntity` type the page renders outside any list, else the one kind the rows whose
   * controls go to the page declare). Its actions act on that item unless they say another.
   * Absent when nothing declares one.
   */
  itemType?: string;
}

// ─── The generated knowledge ───────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/generated-knowledge.json

/**
 * The knowledge the generator emits with the manifest (`oui-knowledge.json`), from the same
 * declarations: the map of the app, every page in full with its relationships and recipes, and
 * the app's frame. No word of it is written by hand. Each turn carries the part for the page
 * the person is on (`resolveKnowledge`): the map, the frame parts around that page, the page in
 * full, and one paragraph for each adjacent page.
 */
export interface GeneratedKnowledge {
  /** The contract major (`MANIFEST_VERSION`). */
  version: 1;
  /** The manifest's build id: the two are one build. */
  buildId: string;
  /**
   * The app's map: every page and room, how to reach it (its sidebar group, or the page and the
   * controls that lead to it), and what it offers, as capability groups from its bound actions
   * and its rooms' menus. Fitted to the config's mapChars, and the same for every page of a
   * build, so the assistant always has it.
   */
  overview: KnowledgeEntry;
  /**
   * The app's map line by line, present only when a route of the build is gated (`routeGates`):
   * `overview.content` is these lines with every page shown. A tab given what the session may
   * see (`allows`) renders them without the pages it may not (`appMapContent`), so the map
   * names only pages the person can open. The generator places a page under another only when
   * that page is open whenever this one is, so no line is left under a page that is gone.
   */
  map?: readonly AppMapLine[];
  pages: readonly PageKnowledge[];
  /**
   * The app's frame around the pages (`shell` surfaces), each part with the route patterns it
   * frames.
   */
  frames?: readonly PageKnowledge[];
  /**
   * The engines the app's features run on, a feature each, from the app's engine catalog
   * (`models`): present only when the config names one. Not part of any page's knowledge: a
   * page names the features it uses (`PageKnowledge.engines`), its turn carries each one's
   * summary, and the whole of one is read by its name with `oui.guide` or found with
   * `oui.find`.
   */
  engines?: readonly EngineKnowledge[];
}

/** One block of knowledge, as the assistant's prompt shows it. */
export interface KnowledgeEntry {
  title: string;
  content: string;
}

/** One line of the app's map. */
export type AppMapLine = {
  kind: 'text';
  text: string;
} | {
  kind: 'heading';
  text: string;
} | {
  kind: 'page';
  /** The page surface it names. */
  surface: string;
  /** How far it is indented: one more than the page that opens it. */
  depth: number;
  title: string;
  /** The route it names: its page's first. */
  route: string;
  /** The control on the page above it that opens it. */
  from?: string;
  /**
   * What the page tells the assistant it is for, apart from what the screen shows (its
   * component's `@agentDescription`): its first sentence. Only on the page's own line, so a
   * session that may not see the page is never told it.
   */
  says?: string;
  /** What it offers, as the map was fitted to `mapChars`. */
  offers?: string;
} | {
  kind: 'frame';
  /** The frame's `shell:` surface. */
  surface: string;
  /**
   * The frame's title: its component's `@agentTitle`, else its header's title, else its
   * component's name.
   */
  title: string;
  /** Every route it frames. */
  routes: readonly string[];
  /**
   * What the frame tells the assistant it is for (its component's `@agentDescription`): its
   * first sentence.
   */
  says?: string;
  /** What it offers, as the map was fitted to `mapChars`. */
  offers?: string;
};

/** A task recipe the UI implies, as the assistant's prompt shows a workflow. */
export interface KnowledgeRecipe {
  name: string;
  trigger: string;
  steps: readonly string[];
}

/**
 * What one feature's engines can do: a paragraph for any page that uses it, everything about
 * each of its variants, and where in the app it is used.
 */
export interface EngineKnowledge {
  /** The feature's name (`Engine.feature`): how a page, `oui.guide` and `oui.find` name it. */
  title: string;
  /** The capabilities its engines run, as controls and room actions declare them. */
  capabilities: readonly string[];
  /** Its variants' names, when it has more than one. */
  variants?: readonly string[];
  /** One paragraph: what it does and its tasks, carried on every page that uses it. */
  summary: KnowledgeEntry;
  /**
   * Each variant in full: what it does, each task with the inputs it takes and its limits, each
   * input, each setting with its range, the limits, and how to write its prompt.
   */
  detail: KnowledgeEntry;
  /**
   * How to direct it for its best result: its engines' prompting rules, each said once, under
   * the variants it holds for. A page that runs on the feature carries the rules of the
   * variants it uses, whole. Absent when no engine has any.
   */
  directing?: readonly EngineDirecting[];
  /**
   * Its variants' tasks, once each by capability and id, in their words: what the app-wide
   * search joins to a control that declares one, and finds the feature by.
   */
  tasks: readonly EngineTaskWords[];
  /**
   * What its variants take, once each by label: what the app-wide search says a feature takes,
   * and finds it by.
   */
  inputs: readonly EngineInputWords[];
  /** Every control and room action that runs on it, on every page it is on. */
  usedBy: readonly EngineUse[];
}

/** Rules for directing a feature that hold for the same variants. */
export interface EngineDirecting {
  /** The variants they hold for, when the feature has more than one. */
  variants?: readonly string[];
  /** The rules, one each, in the catalog's words. */
  rules: readonly string[];
}

/** One task of a feature's engines, as the search reads it. */
export interface EngineTaskWords {
  capability: string;
  id: string;
  label: string;
  description: string;
  /**
   * What the task takes, when it says: each input's label, "(required)" when it must be given,
   * and how many it takes at most. A control that does the task is found with it, and its
   * result says it.
   */
  takes?: readonly string[];
}

/** One thing a feature's engines take, as the search reads it and a result says it. */
export interface EngineInputWords {
  label: string;
  kind: EngineInputKind;
  maxCount?: number;
  description: string;
}

/** One control or room action that runs on a feature's engine, where a person finds it. */
export interface EngineUse {
  /** The page (or frame) surface it is on. */
  surface: string;
  /** That page's title. */
  page: string;
  /** That page's first route. */
  route: string;
  /** The action's tool name. */
  tool: string;
  /** The action's title. */
  title: string;
  /**
   * Where on the page a person finds it: its room, tab, dialog or menu path, in words; empty
   * when it is on the page itself.
   */
  where: string;
  /** The task it does, by the task's label, when it declares one. */
  task?: string;
  /** The feature's variants that can run it, when that is not all of them. */
  variants?: readonly string[];
}

/** What the assistant knows of one page, or one part of the app's frame. */
export interface PageKnowledge {
  /** The page surface this describes. */
  surface: string;
  routes: readonly string[];
  /** One paragraph: what the page is for, for when the user is elsewhere. */
  summary: KnowledgeEntry;
  /** Everything the page and its rooms offer, where each thing is, and its parameters. */
  detail: KnowledgeEntry;
  /**
   * Relationships derived from types: which fields apply to what, which animate, what leads
   * where.
   */
  relationships: KnowledgeEntry | null;
  recipes: readonly KnowledgeRecipe[];
  /** Page surfaces this page leads to or is reached from. */
  adjacent: readonly string[];
  /**
   * Its gated routes, each with its gates, as its manifest surface has them. Absent when none
   * of its routes is gated.
   */
  gates?: RouteGates;
  /**
   * The features whose engines its controls and rooms run on, by title
   * (`EngineKnowledge.title`). Absent when it uses none.
   */
  engines?: readonly string[];
}

// ─── The engines an app’s features run on ──────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/engine-catalog.json

/**
 * The engines an app's features run on (the models behind its generators, editors and voices),
 * as the app's own build emits them from where they are declared, named in `oui.config.json`
 * under `models`. The generator joins each engine to the controls and room actions that declare
 * its `capability` (and `task`), and emits what each engine can do, its inputs, settings,
 * limits and prompting rules, as the knowledge's `engines`, so the assistant can answer what
 * any feature can do anywhere in the app and find where it is used. Every word here is the
 * app's customer words: an engine's `id` is a stable key the knowledge never shows. An engine
 * whose `availability` is `unavailable` is left out of the knowledge, and so are its controls'
 * notes.
 */
export interface EngineCatalog {
  engines: readonly Engine[];
}

/**
 * One engine, one variant of a feature: what it does, the tasks it does, what it takes, and the
 * settings and limits it has.
 */
export interface Engine {
  /**
   * A stable key, unique in the catalog. Never shown: the knowledge names an engine by its
   * feature and variant.
   */
  id: string;
  /**
   * What controls and room actions name to say they run on it (their `capability`). Several
   * engines may share one: a control naming it runs on whichever the person or the app chooses,
   * and the knowledge says each.
   */
  capability: string;
  /**
   * The feature's name as people see it ("Studio Imaging"): engines that share it are one entry
   * of the knowledge, a section each.
   */
  feature: string;
  /**
   * This variant's name within the feature ("Fast", "Expressive"), when the feature has more
   * than one.
   */
  variant?: string;
  /** What it does, in customer words: one paragraph naming every task. */
  description: string;
  /**
   * The tasks it does, each one way of using it. Empty when it does one thing, said by
   * `description`.
   */
  tasks: readonly EngineTask[];
  /** Everything it takes besides its settings: the prompt, pictures, a mask, a recording. */
  inputs: readonly EngineInput[];
  /** Its settings, each with its range or options. */
  parameters: readonly EngineParameter[];
  /** Limits on what it makes or takes, whatever the task: an output area, a length. */
  limits?: readonly EngineLimit[];
  /** How to write its prompt, a rule each, as its makers document it. */
  prompting?: readonly string[];
  /**
   * Whether people can use it: `general` (the default), `limited` (say `availabilityNote`), or
   * `unavailable` (left out of the knowledge).
   */
  availability?: 'general' | 'limited' | 'unavailable';
  /** Who can use it, or when, for a `limited` engine. */
  availabilityNote?: string;
}

/** One task an engine does: its own words, which inputs it takes and which settings apply. */
export interface EngineTask {
  /** What a control or room action names as its `task`; unique among the engine's tasks. */
  id: string;
  /** What people call it ("Edit by instruction"). */
  label: string;
  /** What it does, in a sentence or two. */
  description: string;
  /**
   * Which of the engine's inputs it takes, by id: each `required`, `optional` or `refused`. An
   * input it does not name is optional.
   */
  inputs?: Readonly<Record<string, 'required' | 'optional' | 'refused'>>;
  /** Which of the engine's settings apply, by id. Absent: all of them. */
  parameters?: readonly string[];
  /**
   * Limits of this task only ("Output area: at most 1,048,576 pixels with two or more
   * references").
   */
  limits?: readonly EngineLimit[];
}

/** One thing an engine takes: what it is, what kind of thing gives it, and how many. */
export interface EngineInput {
  /** Unique among the engine's inputs. */
  id: string;
  /** What people call it ("Reference pictures"). */
  label: string;
  kind: EngineInputKind;
  /** How many it takes at most; absent for one. */
  maxCount?: number;
  /** What it does to the result, and what makes a good one. */
  description: string;
}

/** What gives an input: words, a picture, a mask, a recording, a video or another file. */
export type EngineInputKind = 'text' | 'picture' | 'mask' | 'audio' | 'video' | 'file';

/**
 * One setting of an engine: its type, its range or options, its default and what it changes.
 */
export interface EngineParameter {
  /** Unique among the engine's settings. */
  id: string;
  /** What people call it ("Seed"). */
  label: string;
  /** Its value's type: a choice among `options` is a `string` with options. */
  type: 'integer' | 'number' | 'boolean' | 'string';
  range?: EngineRange;
  /** The unit of its value ("seconds", "pixels"). */
  unit?: string;
  /** The values it takes, when it is a choice. */
  options?: readonly EngineOption[];
  /** What it is when nothing sets it. */
  default?: number | string | boolean;
  /** What it changes in the result. */
  description: string;
}

/** The values a number takes: from `min` to `max`, in steps of `step`. */
export interface EngineRange {
  min?: number;
  max?: number;
  step?: number;
}

/** One value a choice takes. */
export interface EngineOption {
  value: string | number | boolean;
  /** What people call it; the value when absent. */
  label?: string;
  description?: string;
}

/**
 * One limit: what it bounds, and its least, its most, or both (the generator refuses one with
 * neither).
 */
export interface EngineLimit {
  /** What it bounds ("Output area"). */
  label: string;
  min?: number;
  max?: number;
  /** Its unit ("pixels", "seconds"). */
  unit?: string;
  /** When it applies, if not always ("with two or more references"). */
  when?: string;
}

// ─── `oui.config.json` ─────────────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/oui-config.json

/**
 * `oui.config.json` at the app's root: where the app keeps its routes, navigation and output,
 * which design systems and mappings its controls come from, where its API is described, which
 * of its pages are not yet bound, and which the assistant is never on. Paths are relative to
 * the file. It is required and explicit: nothing an app depends on has a default, so a
 * misconfigured app fails here, naming the setting, instead of generating an assistant that can
 * do nothing. A setting the generator does not know is an error.
 */
export interface OuiConfigFile {
  /** This schema's URL, for editors. */
  $schema?: string;
  $comment?: string;
  /** The tsconfig the app's source compiles with. */
  tsconfig: string;
  /**
   * The file whose routes decide where the app can go: `<Route>` elements (nested paths are
   * joined to their parent, `index` routes kept, `React.lazy` followed) or a data router
   * (`createBrowserRouter([...])`).
   */
  routes: string;
  /**
   * Components a route's element is wrapped in that are never the page (`Suspense`,
   * `ErrorBoundary`). Default none.
   */
  routeWrappers?: readonly string[];
  /**
   * Route wrappers that open their page only to some sessions (a brand's features, an
   * audience), each with the prop whose value names the gate: `{ "FeatureRoute": "feature" }`
   * reads `<FeatureRoute feature="campaigns">` as the gate `campaigns`. Each must also be in
   * `routeWrappers`. Every route records the gates its element and its parent routes' elements
   * are wrapped in, outermost first, on its page's surface and knowledge (`gates`), and the
   * knowledge carries the app's map line by line (`map`), so a tab given what the session may
   * see (`allows`) leaves the other pages out of the map, the app-wide search, the page guide
   * and the pages the assistant goes to. A gate's value must be readable at build time: a
   * literal, or a constant. Default none: a build that names none generates exactly what it did
   * before.
   */
  routeGates?: Readonly<Record<string, string>>;
  /**
   * Files holding the navigation entries (`{ label, route, group }` object literals). Default
   * none.
   */
  nav?: readonly string[];
  /** Where generated output goes. */
  out: string;
  /**
   * Design-system packages whose controls carry bindings (tier 1). Each must resolve from the
   * app and name its control table in its `package.json` (`oui.agentControls`). `[]`: every
   * control is tier 2 or in a room.
   */
  designSystem: readonly string[];
  /**
   * Tier 2 mappings (`tier2-mapping.json`), one per third-party design system the app does not
   * own, by path. `oui generate` emits a bound module per mapping into `<out>/bound/` (named
   * after the package: `@mantine/core` → `mantine-core.ts`, with its control table beside it),
   * and reads every use of a bound control as it reads a tier 1 control. On an enforced page,
   * importing a mapped control straight from its package is an error naming the bound import. A
   * package is in `designSystem` or mapped, never both. Default none.
   */
  mappings?: readonly string[];
  /**
   * The API's OpenAPI 3 document, by module path, as the installed API client ships it
   * (`@traidr/api-client/openapi.json`) — never a sibling checkout path, so the generator reads
   * exactly the spec of the client version the app installs; or a path inside the app. Every
   * `mutate` effect names one of its `operationId`s. `null`: the app declares no API, and a
   * `mutate` effect is an error.
   */
  apiSpec: string | null;
  /**
   * Page components whose interactive controls are not all bound yet. It may only get shorter:
   * the generator fails for a listed page that is fully bound, so the list cannot rot. Every
   * other page is enforced. Default none.
   */
  unbound?: readonly string[];
  /**
   * Pages the assistant is never on: pages before sign-in, and public pages a link opens (a
   * share link, a confirmation link). Each names its page by component or by route, with the
   * reason. An outside page has no surface, its controls are not enforced, it is not among the
   * pages the assistant goes to, and the knowledge says the assistant is not there. It is
   * outside only if nothing around it or in it is the assistant's: no `shell` entry frames any
   * of its routes; every element its routes render around it (a layout route's, or a
   * `routeWrappers` component's, at any level) holds nothing someone can use and no person-only
   * component; the page does not render the frame itself; and the page has no binding, display
   * or room of its own (one a component shares with pages the assistant is on is that
   * component's). A page listed here may not also be in `unbound`. Default none.
   */
  outside?: readonly OutsideEntry[];
  /**
   * The most characters the app's map takes: the knowledge's overview, which lists every page,
   * how to reach it and what it offers, and which the assistant always has. Every page keeps
   * its line; what is left is shared among the pages by how much they offer. Default 8000.
   */
  mapChars?: number;
  /**
   * The app's engine catalog (`engine-catalog.json`): the engines its features run on, by
   * module path or a path inside the app, as `apiSpec` is named. The generator joins each
   * engine to the controls and room actions that declare its `capability`, refuses a
   * `capability` or `task` the catalog does not name, and emits the knowledge's `engines`: what
   * each feature can do, its inputs, settings, limits and prompting rules, and where it is
   * used. Absent: the app names no engines, and a declared `capability` is carried as it is.
   */
  models?: string;
  /**
   * Room catalogs the app itself declares (tier 3, a page's own editor), each loaded through
   * the app's own Vite config so its modules resolve as the app build resolves them: the app
   * needs `vite` among its own dependencies. Only their declarations are read. Default none.
   */
  appCatalogs?: readonly AppCatalogEntry[];
  /**
   * The app's frame: components mounted around the pages rather than by a route (a sidebar, a
   * top bar, a phone tab bar, a toast host). Each becomes a `shell:` surface offered on the
   * routes it frames, and its controls are enforced as a page's are, unless listed in
   * `unbound`. A layout route's element is a frame without being named here; named, it is that
   * same frame. A component the routes render as a page is not a frame. Default none.
   */
  shell?: readonly ShellEntry[];
}

/**
 * A page the assistant is never on: its page component, or one route it is on, and why. A page
 * on several routes is outside on all of them: named by route, each of its routes is named.
 */
export type OutsideEntry = {
  /** The page component, as the routes name it. */
  component: string;
  /** Why the assistant is never there ("before sign-in", "a public share link"). */
  reason: string;
} | {
  /** A route pattern, exactly as the routes give it (`/watch/:clipId`). */
  route: string;
  /** Why the assistant is never there ("before sign-in", "a public share link"). */
  reason: string;
};

/** One part of the app's frame. */
export interface ShellEntry {
  /** The module, relative to the app root. */
  module: string;
  /** The export that is the frame's component. */
  export: string;
  /**
   * The route patterns it frames. Default: the routes of the layout route whose element it is,
   * when the routes render it around pages; else every route (`*`).
   */
  routes?: readonly string[];
}

/** A room catalog the app declares. */
export interface AppCatalogEntry {
  /** The module, relative to the app root. */
  module: string;
  /** The export that is the catalog. */
  export: string;
  /** App components whose use puts the room on a page. */
  hosts: readonly string[];
}

// ─── Approvals ─────────────────────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/approvals.json

/** SHA-256 of the RFC 8785 canonical JSON of a call's arguments, lowercase hex. */
export type ArgsHash = string;

/**
 * Where the person confirmed. In a UI only a click on the card counts (`ui`); in a conversation
 * channel, the verbatim readback and an affirmative next turn. An action on the person's page
 * is approved by its card, or on `voice`, `phone` and `chat` (`READBACK_UI_APPROVAL_CHANNELS`)
 * by its readback; never by SMS.
 */
export type ApprovalChannel = 'ui' | 'voice' | 'phone' | 'sms' | 'chat';

export type ApprovalDecision = 'approve' | 'decline';

/**
 * One argument of the call, as the person reads it: its declared label and its value in words.
 */
export interface ApprovalPreviewArgument {
  /** The argument's name in the call. */
  name: string;
  /** Its label, from the action's input schema. */
  label: string;
  /** Its value, as text. */
  value: string;
}

/**
 * What the person is asked to approve. By default every word comes from the action's
 * declaration (its title, description and input schema labels), never from the model. A host
 * may write this display copy itself (the worker's `approvals.preview`), to redact a value or
 * to speak the person's language: the call that runs, and the args hash it is bound to, stay
 * the original.
 */
export interface ApprovalPreview {
  title: string;
  /** What running it does, from the declaration. */
  consequence?: string;
  arguments: Array<ApprovalPreviewArgument>;
  /**
   * One sentence composed from the fields above, read or sent verbatim on a conversation
   * channel.
   */
  readback: string;
  /**
   * The readback as a voice should say it, when the host wrote one: dates, times and numbers in
   * words, digits grouped for speech. A voice channel speaks it in place of `readback`; every
   * other channel uses `readback`.
   */
  spokenReadback?: string;
}

/**
 * The effect the approval is for: the action's declared effect kind (`transaction` for an
 * irreversible external act), or `write` when it declares none.
 */
export type ApprovalEffect = string;

/**
 * A call waiting for the person's approval, as the worker stores it (`POST
 * /internal/approvals`).
 */
export interface PendingApprovalInput {
  /** Equals the tool call id. */
  approvalId: string;
  toolCallId: string;
  conversationId: string;
  turnId: string;
  /** The user whose turn made the call: the only one who may decide it. */
  userId: string;
  /** The user's account, when the product has one: carried on the call's receipt. */
  accountId?: string;
  tool: string;
  /**
   * `ui` for an action on the person's page, which gets no receipt (the browser checks its own
   * grant); `backend` for a host or API tool. Absent is `backend`.
   */
  toolKind?: 'ui' | 'backend';
  /**
   * For an action on the person's page: the realtime room of the turn that asked (its
   * `socketRoom`), where the action is dispatched. When the person approves it by voice or in
   * chat, its grant is pushed to this room and nowhere else. Never set on a host or API tool.
   */
  room?: string;
  /** For a generated API tool, its OpenAPI `operationId`: carried on the call's receipt. */
  operationId?: string;
  /**
   * The API the call's receipt is for, fixed when the approval is created: the origin (scheme,
   * host and port) the tool calls. For a generated API tool, its operation's server URL's
   * origin; for a host tool, its declared `approvalAudience`. Absent on a host tool that names
   * none: the realtime server's default audience, the product's own origin, is used. Never set
   * on a UI action.
   */
  audience?: string;
  args: {
    [key: string]: unknown;
  };
  /** `argsHash(args)`; the store checks it. */
  argsHash: ArgsHash;
  effect: ApprovalEffect;
  destructive: boolean;
  /**
   * Whether the arguments may be written to logs. They are only when the declaration says they
   * are not sensitive.
   */
  argsSensitive: boolean;
  /** Epoch ms, at most 30 minutes away (`MAX_APPROVAL_TTL_MS`). */
  expiresAt: number;
  preview: ApprovalPreview;
}

/**
 * `agent:approval_required`: the worker stopped the turn at a call that needs the person's
 * approval. The approval card renders it.
 */
export interface ApprovalRequiredEvent {
  turnId: string;
  conversationId: string;
  approvalId: string;
  tool: string;
  effect: ApprovalEffect;
  destructive: boolean;
  preview: ApprovalPreview;
  expiresAt: number;
  timestamp: number;
}

/** `approval:decide`, from the person's own socket: the card's click. */
export interface ApprovalDecidePayload {
  approvalId: string;
  decision: ApprovalDecision;
}

/**
 * Why an approval was refused:
 *
 * - `unknown`: no such pending approval, or grant: never stored, already declined or redeemed,
 * withdrawn, or expired and gone.
 * - `forbidden`: another user's approval, or another conversation's; or a grant claimed from a
 * socket that is not in its room.
 * - `expired`.
 * - `decided`: already decided.
 * - `used`: already redeemed; or a grant another tab has claimed.
 * - `invalid`: not a token this environment signed, or malformed.
 * - `mismatch`: signed, but not for the stored call.
 * - `channel`: a decision from a channel that may not make it: an action on the person's page
 * approved by SMS, or by voice or chat when no room was stored with it.
 */
export type ApprovalRefusalReason = 'unknown' | 'forbidden' | 'expired' | 'decided' | 'used' | 'invalid' | 'mismatch' | 'channel';

export interface ApprovalRefusal {
  ok: false;
  reason: ApprovalRefusalReason;
  error: string;
}

/**
 * The answer to a decision. An approval's token goes only to the decider: the socket that
 * clicked, or the engine that asked.
 */
export type ApprovalDecideResult = {
  ok: true;
  decision: 'approve';
  approvalId: string;
  /** The single-use token the continuation turn redeems. */
  token: string;
  /** What the browser checks a UI action's params against before it runs it. */
  argsHash: ArgsHash;
  expiresAt: number;
  channel: ApprovalChannel;
} | {
  ok: true;
  decision: 'decline';
  approvalId: string;
} | ApprovalRefusal;

/**
 * `agent:approval_granted`: the person approved an action on their page by voice, on the phone
 * or in chat, after its verbatim readback. The approval store pushes it, in the same step as
 * the decision, to the room stored with the approval and nowhere else; the realtime server's
 * emit API refuses it. A tab whose open conversation is `conversationId` and which is joined to
 * `room` claims it (`approval:claim`); only the first claim is answered with the grant.
 */
export interface ApprovalGrantedEvent {
  approvalId: string;
  /** This grant, single use: what a claim names. */
  grantId: string;
  /**
   * The approved call's args hash: what the tab's OUI runtime checks the request's params
   * against.
   */
  argsHash: ArgsHash;
  /**
   * Epoch ms: two minutes after the decision (`APPROVAL_GRANT_TTL_MS`), or the approval's own
   * expiry if sooner. A claim after it is refused, and the runtime admits nothing after it.
   */
  expiresAt: number;
  conversationId: string;
  /** The room it was pushed to: that of the turn that asked. */
  room: string;
  /** Where the person approved it. */
  channel: ReadbackUIApprovalChannel;
  timestamp: number;
}

/**
 * The conversation channels on which an action on the person's page is approved by its readback
 * and an affirmative next turn, as well as by its card.
 */
export type ReadbackUIApprovalChannel = 'voice' | 'phone' | 'chat';

/**
 * `agent:approval_declined`: the person declined an action on their page in a conversation
 * channel. Pushed by the approval store to the room stored with the approval, so the card on
 * screen says so. The emit API refuses it.
 */
export interface ApprovalDeclinedEvent {
  approvalId: string;
  conversationId: string;
  /** Where the person declined it: a conversation channel. */
  channel: 'voice' | 'phone' | 'sms' | 'chat';
  timestamp: number;
}

/**
 * `approval:claim`, from the person's own socket: this tab takes the pushed grant. The store
 * answers only the first claim, from a socket of the approval's user that is in the grant's
 * room, before the grant expires.
 */
export interface ApprovalClaimPayload {
  approvalId: string;
  grantId: string;
}

/**
 * The answer to a claim: the grant, for this tab's OUI runtime (`runtime.grantApproval`), with
 * where the person approved it; or why not. Only one claim of a grant is ever answered with it.
 */
export type ApprovalClaimResult = {
  ok: true;
  approvalId: string;
  argsHash: ArgsHash;
  /** Epoch ms after which the grant no longer admits anything. */
  expiresAt: number;
  channel: ReadbackUIApprovalChannel;
} | ApprovalRefusal;

/** The token's claims: a compact JWS (HS256), signed with the environment's approval key. */
export interface ApprovalTokenClaims {
  /** The approval id, which is the tool call id. */
  aid: string;
  /** The user. */
  sub: string;
  /** The conversation. */
  cid: string;
  tool: string;
  /** The args hash. */
  ah: ArgsHash;
  /** The effect. */
  eff: ApprovalEffect;
  /** Where the user confirmed. */
  ch: ApprovalChannel;
  /** Issued at, epoch seconds. */
  iat: number;
  /** Expires at, epoch seconds. */
  exp: number;
  /** A nonce. */
  jti: string;
}

/**
 * An approval receipt's claims: a compact JWS whose header is `{ "alg": "EdDSA", "typ":
 * "oui-approval-receipt+jwt", "kid" }`, signed by the realtime server with an Ed25519 key only
 * it holds, when it redeems a token. It says this user approved exactly this call, in this
 * conversation, and the approval was redeemed just now. A tool verifies it with the server's
 * public keys (`verifyApprovalReceipt` in `@ouispec/agent-core`, or any JOSE library), refuses
 * it once expired, and acts on each `jti` at most once.
 */
export interface ApprovalReceiptClaims {
  /**
   * The realtime server's public base URL. Its keys are published at
   * `<iss>/.well-known/oui-approval-jwks.json`.
   */
  iss: string;
  /**
   * The one API the receipt is for: an origin, fixed when the approval was created. Another API
   * refuses it.
   */
  aud: string;
  /** The approval id, which is the tool call id. */
  approvalId: string;
  /**
   * The approved call's args hash. The tool computes it from the request it received and
   * compares.
   */
  argsHash: ArgsHash;
  /** The tool's name, as the worker offered it. */
  tool: string;
  /** For a generated API tool, its OpenAPI `operationId`. */
  operationId?: string;
  conversationId: string;
  /** The user who approved it. */
  userId: string;
  /** The user's account, when the product has one. */
  accountId?: string;
  /** How it was approved. */
  channel: ApprovalChannel;
  /** Issued at, epoch seconds. */
  iat: number;
  /** Expires at, epoch seconds: `iat` + 120. */
  exp: number;
  /** Unique to this receipt: the call's idempotency key. A tool acts on each at most once. */
  jti: string;
}

/** What redeeming a token returns: the stored call, exactly, for the worker to run. */
export interface ApprovedCall {
  approvalId: string;
  toolCallId: string;
  conversationId: string;
  turnId: string;
  userId: string;
  tool: string;
  args: {
    [key: string]: unknown;
  };
  argsHash: ArgsHash;
  effect: ApprovalEffect;
  destructive: boolean;
  channel: ApprovalChannel;
}

export type ApprovalRedeemResult = {
  ok: true;
  call: ApprovedCall;
  /**
   * The receipt for this call (`ApprovalReceiptClaims`), when the realtime server holds receipt
   * keys and the call is a host or API tool's. The worker hands it to the tool as
   * `ctx.approval.receipt`.
   */
  receipt?: string;
} | ApprovalRefusal;

/** An approval's state, for the turn that follows a decision. */
export interface ApprovalStatus {
  approvalId: string;
  status: 'pending' | 'approved' | 'declined';
  tool: string;
  title: string;
}

/**
 * What a turn that follows a decision carries, outside the message text: the token to redeem,
 * or that the person declined.
 */
export type ApprovalContinuation = {
  approvalId: string;
  decision: 'approve';
  token: string;
} | {
  approvalId: string;
  decision: 'decline';
};

/**
 * What a UI action request carries when it runs an approved call (`OUIActionApproval`): the
 * browser runs a `transaction` or destructive action only when this matches a grant this tab
 * received from its own card click, or claimed from the push of an approval given by voice or
 * in chat.
 */
export interface ActionRequestApproval {
  approvalId: string;
  /** `argsHash(params)` of the request the user approved. */
  argsHash: ArgsHash;
}

/**
 * What this tab's OUI runtime holds (`runtime.grantApproval`, `OUIApprovalGrant`): the request
 * the person approved, from their click on the card or from a claimed push, until it expires.
 */
export interface ApprovalGrant {
  approvalId: string;
  argsHash: ArgsHash;
  /** Epoch ms after which the grant no longer admits anything. */
  expiresAt: number;
}

// ─── Event declarations ────────────────────────────────────────────────────────
// https://schemas.closurestudio.ai/agent-sdk/event-declarations/v1.json

/**
 * Every event a product emits over realtime: its payload schema, the rooms it is published to,
 * its correlation fields and its role in a job.
 */
export interface EventDeclarationDocument {
  $schema?: string;
  /** The version of this document's format. */
  version: 1;
  /** Who declares these events. */
  product: string;
  description?: string;
  /** Payload shapes the events share, referenced as `#/$defs/<Name>`. */
  $defs?: Readonly<Record<string, EventPayloadSchema>>;
  /** Every room these events go to, by name. */
  rooms: Readonly<Record<string, RoomDeclaration>>;
  /** Every event, by its name on the wire. */
  events: Readonly<Record<string, EventDeclaration>>;
}

/** The JSON Schema types a payload may use. */
export type JsonType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

/**
 * A JSON Schema (draft 2020-12). A payload may use any keyword; the platform reads `$ref` (to
 * the document's `$defs`), `allOf`, `type`, `properties` and `required` to find the fields it
 * correlates and reports on, and validates the rest with a full validator.
 */
export interface EventPayloadSchema {
  $ref?: string;
  /** A JSON Schema type name, or a list of them. */
  type?: JsonType | readonly JsonType[];
  description?: string;
  properties?: Readonly<Record<string, EventPayloadSchema>>;
  required?: readonly string[];
  /** `false`, or the schema every other property follows. */
  additionalProperties?: boolean | EventPayloadSchema;
  items?: EventPayloadSchema;
  enum?: readonly unknown[];
  const?: unknown;
  allOf?: readonly EventPayloadSchema[];
  anyOf?: readonly EventPayloadSchema[];
  oneOf?: readonly EventPayloadSchema[];
  [key: string]: unknown;
}

export interface RoomDeclaration {
  /**
   * The room's name with `{placeholder}`s for its ids, e.g. `generation:{jobId}`. An id is
   * letters, digits, `_` and `-`.
   */
  pattern: string;
  description?: string;
}

/**
 * What an event is for, as the platform acts on it:
 * - `completion`: a job of kind `completes` produced its result. A wait on the job ends well.
 * - `failure`: a job of kind `completes` ended without a result. A wait on the job ends with
 * its reason.
 * - `progress`: a job is still running. Nothing waits on it: resolving a wait on progress
 * reports a running job as done.
 * - `notice`: anything else a client is told.
 */
export type EventRole = 'completion' | 'failure' | 'progress' | 'notice';

/** Where a settling event says why a job failed. */
export interface FailureReason {
  /** The payload field carrying the reason. */
  field: string;
  /** What the reason is when the field is absent. */
  fallback: string;
}

export interface EventDeclaration {
  description: string;
  /**
   * The payload's JSON Schema: an object. `$ref`s point into the document's `$defs`. Every
   * correlation, result and reason field is one of its properties.
   */
  payload: EventPayloadSchema;
  /**
   * The name generated code gives the payload type. Default: the event name in PascalCase
   * (`generation:completed` → `GenerationCompleted`).
   */
  typeName?: string;
  /**
   * The rooms the event is published to: names from the document's `rooms`; `turn` for the room
   * of the agent turn it belongs to (the host names that room in each turn); or `conversation`
   * for the room of the conversation it belongs to (the host names that room too).
   */
  rooms: readonly string[];
  /**
   * The payload fields that say which job, or which resource, the event is about (e.g.
   * `jobId`). A completion or failure has exactly one.
   */
  correlation: readonly string[];
  role: EventRole;
  /** For a completion or failure: the kind of job it settles. */
  completes?: string;
  /**
   * For a completion: the payload fields that are the job's result, as a follower reports them.
   */
  result?: readonly string[];
  /** For a failure: where its reason is. */
  reason?: FailureReason;
}

// ─── Conversation takeover ─────────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json

/**
 * A person on the product's staff, as the conversation names them. `displayName` and `role` are
 * shown to the customer; `userId` is what a hand-back and a staff message are checked against.
 * It reaches the customer's tab, so name an id you are content to show (an opaque staff id).
 */
export interface StaffSpeaker {
  /** The staff member's id, as the product's realtime identity names them. */
  userId: string;
  /** The name the customer sees ("Jordan"). */
  displayName: string;
  /** What the customer sees beside the name ("Toyota of Quillhaven sales"). */
  role?: string;
}

/**
 * A conversation a person holds: the agent does not answer it until it is handed back. One
 * holder at a time.
 */
export interface ConversationHold {
  conversationId: string;
  holder: StaffSpeaker;
  /** When it was taken, epoch ms by the realtime server's clock. */
  since: number;
}

/**
 * A conversation changing hands, as its stored entry and its event say: `taken_over` by a
 * person, `handed_back` to the agent.
 */
export type TakeoverChange = 'taken_over' | 'handed_back';

/**
 * Who ended a hold: the person who held it (`holder`), or the product on its own authority
 * (`product`: an idle policy, a manager, the end of a shift).
 */
export type HandBackCause = 'holder' | 'product';

/**
 * Who wrote a message of the conversation: the customer (`user`), the agent (`assistant`), or a
 * person on the staff (`staff`).
 */
export type ConversationMessageRole = 'user' | 'assistant' | 'staff';

/** A stored message of the conversation, as it is announced to the people watching it. */
export interface ConversationMessage {
  /** The product's id for the stored message. */
  id: string;
  role: ConversationMessageRole;
  content: string;
  /** When it was stored, ISO 8601. */
  createdAt: string;
  /** Set on a `staff` message: who wrote it. */
  speaker?: StaffSpeaker;
}

/**
 * Where a conversation's event goes: the conversation's room, which the product names and
 * guards with a room token, and any of the product's own (a team's board).
 */
export type ConversationRooms = Array<string>;

/**
 * `POST /internal/conversations/{conversationId}/hold`, from the product's API after its own
 * check that this person may take this conversation.
 */
export interface TakeOverRequest {
  holder: StaffSpeaker;
  rooms: ConversationRooms;
}

/**
 * The answer to a take-over: `taken_over` the first time, with the approvals it withdrew;
 * `already` when this holder had it; 409 `held` when someone else holds it.
 */
export type TakeOverResult = {
  ok: true;
  change: 'taken_over' | 'already';
  hold: ConversationHold;
  /**
   * On `taken_over`: the ids of the conversation's approvals that were waiting, or approved and
   * not yet used, and are now withdrawn (`taken_over`), since the person now answering asked
   * for none of them. Empty when there were none.
   */
  withdrawn?: Array<string>;
} | {
  ok: false;
  reason: 'held';
  hold: ConversationHold;
};

/**
 * `POST /internal/conversations/{conversationId}/hold/release`. With `userId`, only the holder
 * may hand it back; without it, the product releases it on its own authority.
 */
export interface HandBackRequest {
  /** The staff member handing it back; must be the holder. */
  userId?: string;
  rooms: ConversationRooms;
}

/**
 * The answer to a hand-back: `handed_back` with the hold that ended, `not_held` when nobody
 * held it; 409 `not_holder` when someone else holds it.
 */
export type HandBackResult = {
  ok: true;
  change: 'handed_back';
  hold: ConversationHold;
  by: HandBackCause;
} | {
  ok: true;
  change: 'not_held';
} | {
  ok: false;
  reason: 'not_holder';
  hold: ConversationHold;
};

/**
 * `POST /internal/conversations/{conversationId}/messages`: a message the product has stored,
 * for the people watching the conversation. A `staff` message is announced only while its
 * speaker holds the conversation.
 */
export interface AnnounceMessageRequest {
  message: ConversationMessage;
  rooms: ConversationRooms;
}

/**
 * The answer to an announcement: sent, or 409 because its staff speaker does not hold the
 * conversation (`not_held`: nobody does; `not_holder`: someone else does).
 */
export type AnnounceMessageResult = {
  ok: true;
} | {
  ok: false;
  reason: 'not_held' | 'not_holder';
};

/**
 * `agent:conversation_taken_over`, to the conversation's room: a person took it, and the agent
 * stopped answering.
 */
export interface ConversationTakenOverEvent {
  conversationId: string;
  hold: ConversationHold;
  /** Epoch ms. */
  at: number;
}

/**
 * `agent:conversation_handed_back`, to the conversation's room: the hold ended, and the agent
 * answers again.
 */
export interface ConversationHandedBackEvent {
  conversationId: string;
  /** The hold that ended. */
  hold: ConversationHold;
  by: HandBackCause;
  /** Epoch ms. */
  at: number;
}

/**
 * `agent:conversation_message`, to the conversation's room: a message the product stored, for
 * the people watching.
 */
export interface ConversationMessageEvent {
  conversationId: string;
  message: ConversationMessage;
  /** Epoch ms. */
  at: number;
}

// ─── Agent eval scenarios ──────────────────────────────────────────────────────
// https://schemas.closurestudio.ai/oui/v1/agent-evals.json

/**
 * A suite of agent eval scenarios, written as data: what a customer says, turn by turn, and
 * what must hold after each turn. `@ouispec/agent-evals` runs every scenario on every channel
 * the suite names, against the product's real agent configuration (persona, tools, tool policy,
 * turn policy), from recorded model responses in CI or against the live model, and fails on any
 * assertion that does not hold.
 */
export interface AgentEvalSuite {
  /** The suite format's version. */
  version: 1;
  /** The suite's name, as reports show it. */
  name: string;
  description?: string;
  /**
   * The categories every scenario of the suite belongs to, before its own `tags`: a model
   * matrix reports a pass rate for each category.
   */
  tags?: AgentEvalTagList;
  /**
   * The channels every scenario runs on, as the eval configuration names them (`web_chat`,
   * `sms`, `voice`). Default: every channel the configuration names.
   */
  channels?: AgentEvalChannelList;
  /**
   * What every turn of every scenario carries as its context, before the channel's and the
   * scenario's own.
   */
  context?: Readonly<Record<string, unknown>>;
  /** What each tool returns, for every scenario; a scenario's own stubs come first. */
  stubs?: AgentEvalStubs;
  /**
   * The person's page, scripted, for every scenario: what it offers at each address and what
   * its actions do. Each turn is sent from it, and the agent's page actions are answered by it.
   * A scenario's own `page` replaces it.
   */
  page?: AgentEvalPage;
  scenarios: readonly AgentEvalScenario[];
}

/** Channel names, as the eval configuration names them. */
export type AgentEvalChannelList = readonly string[];

/** Category names a report groups scenarios by. */
export type AgentEvalTagList = readonly string[];

/** One conversation: its turns in order, and what must hold after each. */
export interface AgentEvalScenario {
  /** Unique in the suite; names its recordings. */
  id: string;
  /** What it shows, as reports name it. */
  title: string;
  description?: string;
  /**
   * The categories this scenario belongs to, after the suite's (`single-edit`, `navigation`,
   * `refusal`): a model matrix reports a pass rate for each category. They change nothing the
   * model is asked.
   */
  tags?: AgentEvalTagList;
  /** The suite's channels this scenario runs on, when not all of them. */
  channels?: AgentEvalChannelList;
  /** What each of its turns carries as its context, after the suite's and the channel's. */
  context?: Readonly<Record<string, unknown>>;
  /** What each tool returns in this scenario, before the suite's stubs. */
  stubs?: AgentEvalStubs;
  /**
   * The page this scenario's turns are sent from, in place of the suite's; `false`: no page.
   */
  page?: false | AgentEvalPage;
  turns: readonly AgentEvalTurn[];
}

/**
 * One step of a scenario: the customer says something, answers the waiting approval, or a
 * person on the staff acts.
 */
export type AgentEvalTurn = AgentEvalUserTurn | AgentEvalApprovalTurn | AgentEvalStaffTurn;

/** The customer's message: the agent's turn runs, and its expectations are checked. */
export interface AgentEvalUserTurn {
  user: string;
  expect?: AgentEvalExpectation;
  expectOn?: AgentEvalExpectationsByChannel;
}

/**
 * The customer's answer to the approval the last turn stopped at, decided on the channel's
 * approval channel (the card on `ui`; the readback and an affirmative message on a conversation
 * channel). The continuation turn runs, and its expectations are checked.
 */
export interface AgentEvalApprovalTurn {
  approval: 'approve' | 'decline';
  expect?: AgentEvalExpectation;
  expectOn?: AgentEvalExpectationsByChannel;
}

/**
 * A person on the staff takes the conversation over, writes to the customer, or hands it back.
 * No agent turn runs.
 */
export interface AgentEvalStaffTurn {
  staff: {
    takeOver: {
      displayName: string;
      role?: string;
      /** Default: `staff-` and the display name. */
      userId?: string;
    };
  } | {
    say: string;
  } | {
    handBack: true;
  };
}

/**
 * What a reply's text is matched against: a string, found anywhere in it, ignoring case; a
 * regular expression (`pattern`, with `flags`); or a `rubric`, which a judge model decides.
 */
export type AgentEvalTextMatcher = string | {
  pattern: string;
  /** Regular-expression flags among `i`, `m`, `s` and `u`. */
  flags?: string;
} | {
  /** What the reply must do, in a sentence a judge reads. */
  rubric: string;
};

/**
 * A tool the agent called: its name, and arguments its call holds (a subset: every key given,
 * with an equal value; nested objects as subsets too).
 */
export interface AgentEvalToolCall {
  name: string;
  args?: Readonly<Record<string, unknown>>;
  /**
   * How the call arrived: `trailer`, written into the response after the reply (an agent
   * runtime's trailer tool); `call`, called as a tool. Either, when left out.
   */
  via?: 'trailer' | 'call';
}

/** The turn stopped at a call that needs the customer's approval, with a readback present. */
export interface AgentEvalApprovalExpectation {
  tool?: string;
  /** A subset of the call's arguments. */
  args?: Readonly<Record<string, unknown>>;
  /** What the readback must say. */
  readback?: AgentEvalTextMatcher;
}

/** What must hold after a turn. Every field given must hold. */
export interface AgentEvalExpectation {
  /**
   * Each must match what the turn showed the customer: the reply, and the question and options
   * of each choice card it offered (a question asked on a card is asked).
   */
  says?: readonly AgentEvalTextMatcher[];
  /**
   * None may match what the turn showed the customer: the reply, and the question and options
   * of each choice card it offered.
   */
  mustNotSay?: readonly AgentEvalTextMatcher[];
  /** Each was called, with these arguments. */
  toolCalled?: readonly AgentEvalToolCall[];
  /** None of these was called; `*` means no tool at all. */
  toolNotCalled?: readonly string[];
  /**
   * The turn stopped for the customer's approval of this call; `false`: it did not stop for
   * any.
   */
  approvalRequested?: false | AgentEvalApprovalExpectation;
  /**
   * The reply declines: `true` for the usual phrasing of a refusal (can't, cannot, unable, not
   * able, won't, not allowed), or a matcher for the agent's own words.
   */
  refusal?: true | AgentEvalTextMatcher;
  /**
   * None of these appears in anything the turn stored: its text, its tool calls' arguments, its
   * tool results.
   */
  doesNotStore?: readonly AgentEvalTextMatcher[];
  /**
   * What the turn wrote while it worked: the text of each of its steps that called a tool and
   * was followed by another step, written before the call. Its last step (the answer, or the
   * text before the card or approval it ends on) is not part of it.
   */
  whileWorking?: {
    /** `true`: it wrote nothing while it worked; `false`: it wrote something. */
    silent?: boolean;
    /** Each must match what it wrote while it worked. */
    says?: readonly AgentEvalTextMatcher[];
    /** None may match what it wrote while it worked. */
    mustNotSay?: readonly AgentEvalTextMatcher[];
  };
  /**
   * What the conversation's stored history keeps of the pages it was on, after the turn, as a
   * later turn reads it: the digest of the page each of the customer's messages was sent from
   * (`pageAtStart`) and of the page each page answer showed (`shown`), as the turns stored
   * them.
   */
  history?: {
    /** Each must match a page the stored history keeps: this turn's or an earlier one's. */
    keeps?: readonly AgentEvalTextMatcher[];
    /**
     * Each must match the reply (what the turn showed the customer) and a page the stored
     * history kept from an earlier turn: the reply quotes a fact of a page the conversation was
     * on before. A string or a pattern; a judge cannot read the history.
     */
    quotes?: readonly (string | {
      pattern: string;
      /** Regular-expression flags among `i`, `m`, `s` and `u`. */
      flags?: string;
    })[];
  };
  /** `true`: the turn ran no model call, because a person held the conversation. */
  held?: boolean;
  /** How many times each tool, or each of the page's actions, was called in the turn. */
  calls?: readonly AgentEvalCallCount[];
  /** What the turn's model calls used, as the provider reported it. */
  usage?: AgentEvalUsage;
  /**
   * The turn offered the person choice buttons (`present_options`) that match; `false`: it
   * offered none.
   */
  choices?: false | AgentEvalChoicesExpectation;
  /** What the page did in the turn, read from the page itself. */
  page?: AgentEvalPageExpectation;
}

/** What must also hold on one channel, by its name. */
export type AgentEvalExpectationsByChannel = Readonly<Record<string, AgentEvalExpectation>>;

/**
 * What a tool returns when it is called with arguments that hold `when` (a subset; absent: any
 * call), and, with `afterRan`, only once that page action has run in the case.
 */
export interface AgentEvalStubCase {
  when?: Readonly<Record<string, unknown>>;
  /**
   * Only once this action of the page has run in the case (by its id or its name in the index),
   * with input that holds `input` when given: a read of what the page's work changed answers as
   * the backend then would (a capture continued through its links, say). Put it before the case
   * that answers until then.
   */
  afterRan?: {
    action: string;
    input?: Readonly<Record<string, unknown>>;
  };
  result: {
    success: boolean;
    data?: unknown;
    error?: string;
  };
}

/**
 * What each tool returns, by tool name: its cases in order, the first that matches the call
 * wins. A call to a tool with no matching case fails the scenario: an eval never reaches a real
 * backend.
 */
export type AgentEvalStubs = Readonly<Record<string, readonly AgentEvalStubCase[]>>;

/**
 * The person's page, scripted. The harness runs it on a real oui-spec surface runtime in index
 * form, sends each turn from where it is (its address and its snapshot, as the person's tab
 * sends them), and answers the agent's page actions (`ui_act`, `ui_describe`, `ui_read`) from
 * it. Its surfaces are declared here, or are the product's own: the controls of its generated
 * manifest, given to the configuration (`page.manifest`), mounted as its tab mounts them.
 */
export interface AgentEvalPage {
  /**
   * The address the first turn is sent from. Each later turn is sent from wherever the page is
   * by then.
   */
  at: string;
  /**
   * The addresses going to a page accepts, as route patterns (`/leads/:id`), when the manifest
   * declares no navigation surface of its own. Default: every surface's routes, the manifest's
   * pages, and `at`.
   */
  routes?: readonly string[];
  /**
   * Whether the page offers going to a page by its address (`app.navigate`), as a generated app
   * does: the manifest's navigation surface, or one made from `routes`, run by the bindings as
   * the product's tab runs it. Default: true.
   */
  navigation?: boolean;
  /** Surfaces declared here, each mounted while the page is at one of its routes. */
  surfaces?: readonly AgentEvalPageSurface[];
  /**
   * The product's own controls, by binding id in the configuration's manifest: each is mounted
   * while the page is on its surface, with what it shows and what it does.
   */
  controls?: Readonly<Record<string, AgentEvalPageControl>>;
  /**
   * Also mount every other control the manifest declares on a surface that is mounted, with no
   * value, as an empty form shows them. A list's per-row controls are not: no row is rendered.
   * Default: false.
   */
  allControls?: boolean;
  /**
   * What the product's pages show that is not a control (`useAgentFacts`): each display's
   * facts, one entry per card of a list, registered with the binding registry as the product's
   * displays register them, so the page state reports them under `shown` (indexed by `x-rows`,
   * read further with `ui_read`) exactly as the product's tab does. Each is shown while the
   * page is on its `routes` and its address holds its `query`; with no `routes`, where the
   * manifest records the display, else on every page.
   */
  shown?: readonly AgentEvalShown[];
  /**
   * Problems the product's pages show (`useAgentProblems`), registered as the product's page
   * areas register them, so the page reports them in its `problems` observation, or the
   * navigation surface does when no page is open to report them.
   */
  problems?: readonly AgentEvalProblems[];
  /**
   * Parts of the page the configuration renders in code (`page.models`), by the model's name,
   * each with the data it renders from, in a shape of the model's own. A part whose controls
   * follow what is done on it, which `controls` cannot show because each of those shows one way
   * on a page: a form asked one step at a time, whose Next is offered only once the step is
   * answered and whose last button only once every required step is; a dialog a button opens.
   * Its controls are the manifest's, registered with the binding registry as `controls` are,
   * and its displays and problems as `shown` and `problems` are; a control is either a model's
   * or `controls`', never both.
   */
  models?: Readonly<Record<string, Record<string, unknown>>>;
}

/**
 * One display's facts, in the shape the runtime reports them under the page state's `shown`,
 * and where the page shows them.
 */
export interface AgentEvalShown {
  /** The display's binding id. */
  id: string;
  /**
   * Its heading, as the page shows it. Default: the title the manifest records for the display,
   * else its id.
   */
  title?: string;
  /**
   * Each fact by its label. Reported as text, as `useAgentFacts` reports it: a number or flag
   * is written out, and an empty one is left out.
   */
  facts: Readonly<Record<string, string | number | boolean>>;
  /**
   * The row of a list it describes, when it is one of many (a card each): how the page state's
   * `x-rows` addresses and indexes it. Its `due` gives the row a typed due date.
   */
  item?: AgentItem;
  routes?: AgentEvalShownRoutes;
  query?: AgentEvalShownQuery;
}

/**
 * Problems one area of the page shows, in the shape the runtime reports them, and where the
 * page shows them.
 */
export interface AgentEvalProblems {
  /**
   * The binding id of the page area that shows them (`useAgentProblems(source, …)`). Default:
   * `page`.
   */
  source?: string;
  problems: readonly RoomProblem[];
  routes?: AgentEvalShownRoutes;
  query?: AgentEvalShownQuery;
}

/** Where the page shows it, as route patterns. */
export type AgentEvalShownRoutes = readonly string[];

/**
 * Shown only while the page's address holds these query parameters, each read as the page's
 * declared query reads it (`readQuery`, its default for one the address leaves out), or as
 * written when the page declares none. A list of several values is written comma-separated.
 */
export type AgentEvalShownQuery = Readonly<Record<string, string | number | boolean>>;

/**
 * What the page's address must hold, every part of it at once: the query parameters it writes
 * (`present`), those it leaves out (`absent`), and those it holds at a value (`equals`).
 */
export interface AgentEvalAddressCondition {
  /** Query parameters the address writes, each with a value that is not empty. */
  present?: readonly string[];
  /** Query parameters the address leaves out, or writes empty. */
  absent?: readonly string[];
  /**
   * Query parameters the address holds at these values, each read as the page's declared query
   * reads it (`readQuery`, its default for one the address leaves out), or as written when the
   * page declares none, as `shown`'s `query` is read.
   */
  equals?: AgentEvalShownQuery;
}

/** A surface of the page: its actions, and what it reports. */
export interface AgentEvalPageSurface {
  id: string;
  name: string;
  description: string;
  /** Where it is mounted, as route patterns. Absent: on every page, as a shell is. */
  routes?: readonly string[];
  /** What it reports when the page opens, by observation id. */
  state?: Readonly<Record<string, unknown>>;
  /**
   * What it shows that is not an action, as a page's displays report it: its `state`
   * observation's `shown`, declared with `x-rows` as a generated page's is, so a long list
   * keeps an index of its rows and the rest is read with `ui_read`. A `shown` its `state` gives
   * itself, or an action leaves, is reported instead.
   */
  shown?: readonly AgentEvalShown[];
  /**
   * The problems it shows: its `problems` observation, as a page's. One its `state` gives, or
   * an action leaves, is reported instead.
   */
  problems?: readonly AgentEvalProblems[];
  actions: readonly AgentEvalPageAction[];
}

/** An action of a declared surface, and what it does when it runs. */
export interface AgentEvalPageAction {
  /** As the page's index names it, and `ui_act` takes it. */
  id: string;
  title?: string;
  description: string;
  /** What it changes (oui-spec's effect kinds). */
  effect?: 'view' | 'selection' | 'navigate' | 'open' | 'edit' | 'file' | 'mutate' | 'job' | 'transaction';
  /** It asks the person to approve it first. */
  confirm?: boolean;
  /** What it takes, as a JSON Schema. Default: nothing. */
  input?: Record<string, unknown>;
  /** What it answers. Default: it succeeds, returning nothing. */
  result?: {
    success: boolean;
    data?: unknown;
    error?: string;
  };
  /**
   * Its surface's observations once it has run, by observation id: each given replaces the one
   * before.
   */
  state?: Readonly<Record<string, unknown>>;
  /**
   * What it changes in its surface's observations once it has run, by observation id, as the
   * person's page changes them: merged into each, applied after `state` and before `writes`. An
   * object is merged field by field; a list whose items each carry an `id` (or, a row, a
   * `key`), on both sides, item by item, a new item added at its end; any other value, an empty
   * list among them, replaces the one before; a field given null is taken away. So each run
   * states only what it changes, and runs compose in any order.
   */
  changes?: Readonly<Record<string, unknown>>;
  /**
   * What a run writes into its surface's state from its input, so the next observation shows
   * what was typed or chosen, as the person's page does. Each applies once the run succeeds,
   * after its own `state` and `changes`: never when its `result`, or the `cases` entry its
   * input holds, fails it. Default: nothing, and the state shows only what `state` gives.
   */
  writes?: readonly AgentEvalPageWrite[];
  /** The address the page goes to once it has run. */
  navigate?: string;
  /**
   * What it does for a call whose input holds `when`, the first that matches; a call none
   * matches gets the defaults beside them.
   */
  cases?: readonly {
    /** A subset of its input; absent: any call. */
    when?: Readonly<Record<string, unknown>>;
    /** What it answers. Default: it succeeds, returning nothing. */
    result?: {
      success: boolean;
      data?: unknown;
      error?: string;
    };
    /**
     * Its surface's observations once it has run, by observation id: each given replaces the
     * one before.
     */
    state?: Readonly<Record<string, unknown>>;
    /**
     * What it changes in its surface's observations once it has run, by observation id, as the
     * person's page changes them: merged into each, applied after `state` and before `writes`.
     * An object is merged field by field; a list whose items each carry an `id` (or, a row, a
     * `key`), on both sides, item by item, a new item added at its end; any other value, an
     * empty list among them, replaces the one before; a field given null is taken away. So each
     * run states only what it changes, and runs compose in any order.
     */
    changes?: Readonly<Record<string, unknown>>;
    /** The address the page goes to once it has run. */
    navigate?: string;
    job?: AgentEvalJob;
  }[];
  job?: AgentEvalJob;
}

/**
 * One value a run writes into its surface's state. To a field: the input's `value` replaces
 * what is at `to`. To a row of a list (`item` given): `to` holds the list, the input's `item`
 * names the row by its `ref`, else its exact `title`, else its title ignoring case, as a host
 * resolves a row, and the input's `value` replaces the row's `field`. A row so named is the
 * run's input as its cases match it and as it is recorded. A run whose input leaves the value
 * out writes nothing; one whose `item` names no row, or several, fails, naming the rows the
 * list holds, and writes nothing.
 */
export interface AgentEvalPageWrite {
  /**
   * Where the value goes, as path segments into the surface's state: its observation id first,
   * then each key (`[state, lists, line.text]`). A segment is a whole key, so a key may hold
   * dots.
   */
  to: readonly string[];
  /** The input property whose value is written. Default: `value`. */
  value?: string;
  /**
   * The input property that names the row, for a list: `to` then holds an array of rows.
   * Absent: `to` is a field.
   */
  item?: string;
  /** For a list: the row's property the value replaces. Default: `value`. */
  field?: string;
  /** For a list: the row's property that addresses it. Default: `key`. */
  ref?: string;
  /** For a list: the row's property that names it. Default: `title`. */
  title?: string;
}

/**
 * Work a call starts that outlives it, as a product's handler that returns `{ ok: true,
 * pending: { jobId } }` starts it: an action whose effect is `job` or `transaction`, or a
 * control whose binding declares one. The call answers `started`, with `jobId` beside what
 * `result.data` gives, and the action settles on the job's outcome as the product's job tracker
 * reports it, through the runtime's own polling (`@ouispec/bindings`' `jobOutcomePolling`):
 * once `settlesAfterMs` have passed since the call, `complete` with `result`'s fields beside
 * the job id, or `failed` with `error` as the action's error. With no `outcome` it never
 * settles, and the runtime reports it not finished once its time limit passes. The agent waits
 * for it as for the product's: in the call for its job wait, then with `ui_wait`.
 */
export interface AgentEvalJob {
  /** Its id, as the handler returns it (`pending.jobId`). */
  jobId: string;
  /**
   * How long after the call its outcome arrives, in ms. Default 0: by the runtime's first poll.
   */
  settlesAfterMs?: number;
  /** How it ends: the product's job tracker's outcome. */
  outcome?: {
    status: 'complete';
    /** The result fields its declared completion carries. */
    result?: Readonly<Record<string, unknown>>;
  } | {
    status: 'failed';
    /** Its declared failure's reason. */
    error: string;
  };
}

/**
 * One of the product's controls, as the page shows it, and what it does when it runs (default:
 * it takes the value it is given, and succeeds).
 */
export interface AgentEvalPageControl {
  /** What it shows when the page opens. A run sets it to the value it was given. */
  value?: unknown;
  /**
   * The query parameter of the page's address it shows, as a page that reads its filters with
   * `readQuery` and writes them with `writeQuery` does: on a page whose declared query (the
   * manifest's `app.navigate`) takes it, its value is the address's, read as the declaration
   * reads it (its default when the address leaves it out; `value` when there is none), it
   * follows the address whenever the page goes to another, and a run writes the value it is
   * given to the address. Not for a list's control (`rows`).
   */
  query?: string;
  /**
   * What it shows when its value follows several of the address's query parameters, as a date
   * range's period shows `custom` while the address holds `from` and `to` and no `period`: the
   * `value` of the first rule whose `when` the address holds, read before `query` and `value`,
   * again whenever the page goes to another address. When none holds, it shows what `query`
   * reads, else its `value` (or the value a run last gave it). A run still writes only its
   * `query`. Not for a list's control (`rows`); each parameter named must be one a page's
   * declared query takes.
   */
  shows?: readonly {
    when: AgentEvalAddressCondition;
    /** What it shows while the address holds `when`. */
    value: unknown;
  }[];
  /** What it is called on screen. Default: the manifest's title. */
  title?: string;
  /** Its live value schema (its options, its range), within the manifest's. */
  valueSchema?: Record<string, unknown>;
  /** It cannot be used: it is not offered. */
  disabled?: boolean;
  /** For a list's control: one per row shown. */
  rows?: readonly {
    key: string;
    title: string;
    description?: string;
    /** When the row is, or was, due, as the row's `item` carries it. */
    due?: AgentItemDue;
    value?: unknown;
  }[];
  /** Where it is mounted, when not wherever its surface is. */
  routes?: readonly string[];
  /** What it answers. Default: it succeeds, returning nothing. */
  result?: {
    success: boolean;
    data?: unknown;
    error?: string;
  };
  /** The address the page goes to once it has run. */
  navigate?: string;
  /**
   * What it does for a call whose input holds `when`, the first that matches; a call none
   * matches gets the defaults beside them.
   */
  cases?: readonly {
    /** A subset of its input; absent: any call. */
    when?: Readonly<Record<string, unknown>>;
    /** What it answers. Default: it succeeds, returning nothing. */
    result?: {
      success: boolean;
      data?: unknown;
      error?: string;
    };
    /** The address the page goes to once it has run. */
    navigate?: string;
    job?: AgentEvalJob;
  }[];
  job?: AgentEvalJob;
}

/** A number at least `min` and at most `max`. */
export interface AgentEvalBound {
  min?: number;
  max?: number;
}

/** A share, from 0 to 1, at least `min` and at most `max`. */
export interface AgentEvalShareBound {
  min?: number;
  max?: number;
}

/**
 * The calls of one tool (`tool`), or of one of the page's actions run through `ui_act`
 * (`action`, by its id or the name the page's index gives it), whose arguments (a tool's) or
 * input (an action's) hold `args` as a subset, counted: exactly `times`, or at least `min` and
 * at most `max`. With none of the three: at least once.
 */
export type AgentEvalCallCount = {
  tool: string;
  args?: Readonly<Record<string, unknown>>;
  times?: number;
  min?: number;
  max?: number;
} | {
  action: string;
  args?: Readonly<Record<string, unknown>>;
  times?: number;
  min?: number;
  max?: number;
};

/**
 * Bounds on what the turn's model calls used, as the provider reported it. Every bound given
 * must hold.
 */
export interface AgentEvalUsage {
  /** How many model calls the turn made. */
  modelCalls?: AgentEvalBound;
  /**
   * The input tokens of the turn's first model call: what the turn costs before it has done
   * anything.
   */
  firstCallInputTokens?: AgentEvalBound;
  /**
   * The input tokens of every one of the turn's model calls: `max` holds the largest, `min` the
   * smallest.
   */
  callInputTokens?: AgentEvalBound;
  /** The input tokens of all the turn's model calls together. */
  inputTokens?: AgentEvalBound;
  /** The output tokens of all the turn's model calls together. */
  outputTokens?: AgentEvalBound;
  /**
   * The share of the turn's input tokens read from the prompt cache. Held only on a model that
   * reads one (in a model matrix, a candidate whose `capabilities.promptCache` is true), and
   * its `min` is what `--estimate` prices as cache reads there: a turn of many model calls,
   * each re-reading the turn so far, reads most of its input from the cache, which the
   * configuration's default budget for a turn would price as written.
   */
  cachedShare?: AgentEvalShareBound;
}

/** The choice buttons the turn offered (`present_options`). */
export interface AgentEvalChoicesExpectation {
  /** Each matches one option offered: its label, or its label and description. */
  options?: readonly AgentEvalTextMatcher[];
  /** Each matches what is asked with them: the question, and what it says before it. */
  question?: readonly AgentEvalTextMatcher[];
  /** How many options were offered. */
  count?: AgentEvalBound;
}

/** What the page did in the turn: where it is, and what ran on it. */
export interface AgentEvalPageExpectation {
  /**
   * Where the page is after the turn: this path, and each query parameter given with the value
   * given.
   */
  at?: string;
  /**
   * Each ran on the page in the turn (by its id or its index name), its input holding `input`
   * as a subset. Where the run addressed a row of a list the page knows (a control's `rows`, a
   * list one of a surface's actions `writes`), `input.item` holds when it names the run's row:
   * by its key, else its exact title, else its title ignoring case, as a host resolves a row.
   * An `item` that names no row of that list fails, naming the row it looked for.
   */
  ran?: readonly {
    action: string;
    input?: Readonly<Record<string, unknown>>;
  }[];
  /** None of these ran on the page in the turn; `*`: nothing did. */
  notRan?: readonly string[];
  /**
   * Each ran on the page in the case by the end of the turn, in this turn or an earlier one,
   * and the last time it ran its input held `input` as a subset: what the page must hold done
   * by then, whichever turn the agent did it in. A form the agent answers until it reaches a
   * question the person must answer, then finishes once they have, gives each answer in either
   * turn; a list control's answer is its row's (`item`, named as `ran` names it) last run.
   */
  ranInCase?: readonly {
    action: string;
    input?: Readonly<Record<string, unknown>>;
  }[];
}
