/**
 * What each kind of design-system control lets someone do, and the input
 * schema that follows from its props.
 *
 * `deriveInputSchema` is the one derivation. A control runs it in the browser
 * on its live props; the generator runs it at build time on the props it can
 * read statically. So the schema a tool takes is never written by hand: a
 * slider's range is its `min` and `max`, a select's options are its options.
 */

import { ATTACHMENT_LIST_MAX, OUI_ATTACHMENT_FORMAT } from 'oui-spec/spec';
import type {
  AnyControlKind,
  ControlKind,
  ControlKindRegistration,
  ControlOption,
  ControlTable,
  JsonSchema,
  RegisteredControlKind,
  SchemaProps,
} from '@ouispec/contract';

import { stableStringify } from './json-schema.js';

// The kinds, the props a schema is derived from, a registration and a control
// table are the contract's (`control-kind-registration.json`,
// `control-table.json`), generated from its schemas.
export type {
  AnyControlKind,
  ControlDescriptor,
  ControlKind,
  ControlKindRegistration,
  ControlOption,
  ControlTable,
  ControlTableFile,
  EntriesDescriptor,
  KindSchemaDerivation,
  OptionsSource,
  RegisteredControlKind,
  SchemaPropName,
  SchemaPropSources,
  SchemaProps,
  SlotDescriptor,
} from '@ouispec/contract';

/**
 * Every built-in kind (`ControlKind`, documented in the contract). Closed: a
 * design system adds a kind only by registering it (`registerControlKind`),
 * under an `x-` name, in its control table.
 */
export const CONTROL_KINDS: readonly ControlKind[] = [
  'button',
  'toggle',
  'text',
  'number',
  'choice',
  'multi-choice',
  'color',
  'font',
  'tabs',
  'date',
  'date-range',
  'file',
  'dialog',
];

/** What each kind's action does, as knowledge and tool descriptions say it. */
export const CONTROL_VERBS: Readonly<Record<ControlKind, string>> = {
  button: 'Press',
  toggle: 'Turn on or off',
  text: 'Type into',
  number: 'Set',
  choice: 'Choose',
  'multi-choice': 'Choose any of',
  color: 'Set the colour of',
  font: 'Choose the face of',
  tabs: 'Select a tab of',
  date: 'Set the date of',
  'date-range': 'Set the dates of',
  file: 'Give a file to',
  dialog: 'Close',
};

const INPUT_FORMATS: Readonly<Record<string, string>> = {
  email: 'email',
  url: 'uri',
  date: 'date',
  time: 'time',
};

/** The schema of a control's value, from its kind and props. */
/**
 * How many of a choice's options its schema's description names. The enum
 * always lists every value; the description is prose for the assistant, and a
 * control with hundreds of options (a language picker) would otherwise fill
 * the page state the assistant reads with option names and crowd out what the
 * page shows.
 */
export const MAX_DESCRIBED_OPTIONS = 20;

/**
 * One option as an input schema names it: its value and title (`token = Recipient token`, or the
 * title alone when it is the value), then what choosing it means when the control shows that
 * (`token = Recipient token (a field of the recipient, such as {{firstName}})`).
 */
/** The kinds whose value is chosen from options. */
const CHOICE_KINDS: ReadonlySet<string> = new Set(['choice', 'tabs', 'multi-choice']);

/**
 * A choice's options as it is drawn now, for its registration (`options`): those
 * that can be chosen. Undefined for a control that is not a choice, or that
 * gives no options live (it is left to the schema its binding declares).
 */
export function liveOptions(kind: AnyControlKind, props: SchemaProps = {}): readonly ControlOption[] | undefined {
  if (!CHOICE_KINDS.has(kind) || !props.options) return undefined;
  return props.options.filter(o => !o.disabled);
}

/**
 * A control's choices in one line, as the page state names them where its
 * action's declaration lists none: each by its value, and its title where that
 * says something else (`16:9 = Wide`), the first `MAX_DESCRIBED_OPTIONS` and the
 * current value, then how many more. What an option means is left to its
 * action's description: the page state is read on every call, and a
 * Storyboard's every choice described in full outweighed the rest of it.
 */
export function choicesLine(options: readonly ControlOption[], current?: unknown): string {
  const named = (o: ControlOption) => (String(o.value) === o.title ? o.title : `${o.value} = ${o.title}`);
  const shown = options.slice(0, MAX_DESCRIBED_OPTIONS);
  const chosen = options.find(o => Object.is(o.value, current));
  const listed = chosen && !shown.includes(chosen) ? [...shown, chosen] : shown;
  const more = options.length - listed.length;
  return [...listed.map(named), ...(more > 0 ? [`and ${more} more, any chosen by its value or its name`] : [])].join('; ');
}

/**
 * The titles of a choice's options, as its schema carries them (`x-enum-titles`, in its enum's
 * order), when one says something its value does not: a song's sections (`a1` is "Chorus ·
 * 0:19–0:38"), a language's name (`hi` is "Hindi"). Every option's: an assistant may answer with
 * the name it read (OUI spec §4.3, choices answered by name), and find an option past the first ones by its name in the
 * definition. The page state, read on every step, leaves them out (`summarisedSchema`), and the
 * index names a few.
 */
function enumTitles(options: readonly ControlOption[]): { 'x-enum-titles'?: string[] } {
  return options.some(o => o.title !== String(o.value)) ? { 'x-enum-titles': options.map(o => o.title) } : {};
}

export function describeOption(option: ControlOption): string {
  const named = String(option.value) === option.title ? option.title : `${option.value} = ${option.title}`;
  const meaning = option.description?.trim();
  return meaning ? `${named} (${meaning})` : named;
}

/**
 * A choice or tabs control whose live options are all gone (none given, or
 * every one disabled) has nothing to choose, so it cannot be used: it is not
 * offered and the page state lists it as unavailable, as a disabled control is.
 * A clearable choice can still be cleared. A control that gives no options
 * live at all is left to the schema its binding declares.
 *
 * Before: its schema had no enum, so the assistant was offered a free string,
 * and a name it typed was handed to the page as an option's value (an id).
 */
export function hasNothingToChoose(kind: AnyControlKind, props: SchemaProps = {}): boolean {
  if (kind !== 'choice' && kind !== 'tabs') return false;
  if (!props.options || (kind === 'choice' && props.clearable)) return false;
  return props.options.every(o => o.disabled);
}

/**
 * What a field's and a switch's value say when nothing else describes it:
 * how to give one, not what this one is for. Knowledge says the control's own
 * words in their place (`actionWords`).
 */
export const TEXT_VALUE_WORDS = 'The text to put in the field, replacing what is there';
export const TOGGLE_VALUE_WORDS = 'true to turn it on, false to turn it off';

export function deriveValueSchema(kind: AnyControlKind, props: SchemaProps = {}): JsonSchema | null {
  if (isRegisteredKind(kind)) return registeredValueSchema(kind, props);
  switch (kind) {
    case 'button':
    case 'dialog':
      return null;
    case 'toggle':
      return { type: 'boolean', description: TOGGLE_VALUE_WORDS };
    case 'text': {
      if (props.inputType === 'number') return numberSchema(props);
      const format = props.inputType ? INPUT_FORMATS[props.inputType] : undefined;
      return {
        type: 'string',
        description: TEXT_VALUE_WORDS,
        ...(props.minLength !== undefined ? { minLength: props.minLength } : {}),
        ...(props.maxLength !== undefined ? { maxLength: props.maxLength } : {}),
        ...(props.pattern !== undefined ? { pattern: props.pattern } : {}),
        ...(format ? { format } : {}),
      };
    }
    case 'number':
      return numberSchema(props);
    case 'multi-choice': {
      const options = (props.options ?? []).filter(o => !o.disabled);
      const values = options.map(o => o.value);
      const described = options.map(describeOption);
      return {
        type: 'array',
        description:
          'The options to choose, replacing the ones chosen now; [] for none' +
          (described.length ? `: ${described.join('; ')}` : ''),
        items: {
          type: values.every(v => typeof v === 'number') && values.length > 0 ? 'number' : 'string',
          ...(values.length ? { enum: values } : {}),
          ...enumTitles(options),
        },
        uniqueItems: true,
      };
    }
    case 'choice':
    case 'tabs': {
      const options = (props.options ?? []).filter(o => !o.disabled);
      const values = options.map(o => o.value);
      // Named in the description up to a limit; every value stays in the enum.
      const described = options
        .slice(0, MAX_DESCRIBED_OPTIONS)
        .map(describeOption);
      const unnamed = options.length - described.length;
      const schema: JsonSchema = {
        type: values.every(v => typeof v === 'number') && values.length > 0 ? 'number' : 'string',
        description:
          (kind === 'tabs' ? 'The tab to select' : 'The option to choose') +
          (described.length ? `: ${described.join('; ')}` : '') +
          (unnamed > 0
            ? `; and ${unnamed} more, any of which may be chosen by its value or its name (find them by name in this definition)`
            : ''),
        // Options given live are the whole choice, even when none is left: an empty enum, not a free string.
        ...(props.options ? { enum: props.clearable ? [...values, null] : values } : {}),
        ...enumTitles(options),
      };
      if (props.clearable) {
        return { ...schema, type: [schema.type as 'string' | 'number', 'null'] };
      }
      return schema;
    }
    case 'color': {
      const kinds = props.paintKinds ?? ['solid'];
      const gradients = kinds.filter(k => k !== 'solid');
      const css: JsonSchema = {
        type: 'string',
        description: 'A CSS colour, e.g. "#eb0a1e" or "rgba(0,0,0,0.5)"',
      };
      const variants: JsonSchema[] = [css];
      const stopKinds = gradients.filter(k => k !== 'freeform-gradient' && k !== 'pattern' && k !== 'mesh-gradient');
      if (stopKinds.length) {
        variants.push({
          type: 'object',
          description:
            `A gradient paint: kind ${stopKinds.join(' or ')}, its stops from offset 0 to 1, and its angle in degrees ` +
            '(a linear gradient’s direction; an angular gradient’s start, clockwise from the right, -90 the top)',
          properties: {
            kind: { type: 'string', enum: stopKinds },
            angle: { type: 'number', 'x-unit': '°' },
            stops: {
              type: 'array',
              minItems: 2,
              items: {
                type: 'object',
                properties: {
                  offset: { type: 'number', minimum: 0, maximum: 1 },
                  color: css,
                },
                required: ['offset', 'color'],
              },
            },
          },
          required: ['kind', 'stops'],
        });
      }
      if (gradients.includes('freeform-gradient')) {
        variants.push({
          type: 'object',
          description:
            'A freeform gradient: colours at points, blending smoothly between them. Each point is placed as fractions ' +
            'of the painted shape ([0, 0] its top left, [1, 1] its bottom right), with a CSS colour and a spread (how far ' +
            'its colour reaches against the others’; 1 the default). `lines` optionally chains point indices into curves the colour runs along.',
          properties: {
            kind: { type: 'string', enum: ['freeform-gradient'] },
            points: {
              type: 'array',
              minItems: 1,
              items: {
                type: 'object',
                properties: {
                  at: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 2, maxItems: 2 },
                  color: css,
                  spread: { type: 'number', minimum: 0.01 },
                },
                required: ['at', 'color'],
              },
            },
            lines: { type: 'array', items: { type: 'array', items: { type: 'integer', minimum: 0 }, minItems: 2 } },
          },
          required: ['kind', 'points'],
        });
      }
      if (gradients.includes('mesh-gradient')) {
        const place: JsonSchema = { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 };
        const handle = (toward: string): JsonSchema => ({
          ...place,
          description: `The grid line leaving the point ${toward}: an offset from the point to that line’s control point, in the same fractions. Absent: straight to the neighbour.`,
        });
        variants.push({
          type: 'object',
          description:
            'A mesh gradient: a grid of points over the painted shape, a colour at each, the colour blending across every cell. ' +
            '`rows` and `columns` count the cells; `points` holds (rows + 1) × (columns + 1) points, row by row from the top, ' +
            'each row left to right. Each point is placed as fractions of the painted shape ([0, 0] its top left, [1, 1] its ' +
            'bottom right) and may bend the grid lines that leave it with `left`, `right`, `up` and `down`.',
          properties: {
            kind: { type: 'string', enum: ['mesh-gradient'] },
            rows: { type: 'integer', minimum: 1, maximum: 24 },
            columns: { type: 'integer', minimum: 1, maximum: 24 },
            points: {
              type: 'array',
              minItems: 4,
              items: {
                type: 'object',
                properties: {
                  at: place,
                  color: css,
                  opacity: { type: 'number', minimum: 0, maximum: 1 },
                  left: handle('to the left'),
                  right: handle('to the right'),
                  up: handle('upward'),
                  down: handle('downward'),
                },
                required: ['at', 'color'],
              },
            },
          },
          required: ['kind', 'rows', 'columns', 'points'],
        });
      }
      if (gradients.includes('pattern')) {
        // The document's patterns are the control's options: one is named by its id.
        const patterns = (props.options ?? []).filter(o => !o.disabled);
        variants.push({
          type: 'object',
          description:
            'A pattern paint: one of the document’s patterns repeated across what is painted, by its id' +
            (patterns.length ? ` (${patterns.map(o => `${JSON.stringify(o.value)} is ${o.title}`).join('; ')})` : '') +
            ', with its scale as a percentage of the tile, its rotation in degrees clockwise, and where its first tile sits',
          properties: {
            kind: { type: 'string', enum: ['pattern'] },
            pattern: { type: 'string', ...(patterns.length ? { enum: patterns.map(o => String(o.value)) } : {}) },
            scale: { type: 'number', minimum: 1, 'x-unit': '%' },
            rotation: { type: 'number', 'x-unit': '°' },
            offset: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
            opacity: { type: 'number', minimum: 0, maximum: 1 },
          },
          required: ['kind', 'pattern'],
        });
      }
      if (props.allowNone) variants.push({ type: 'null', description: 'No paint' });
      return variants.length === 1 ? css : { anyOf: variants, description: 'The paint to set' };
    }
    case 'font':
      return {
        type: 'object',
        description: 'The face to set: a family by name, and optionally one of its styles and axis values',
        properties: {
          family: {
            type: 'string',
            description: 'The family name as the picker lists it',
            ...(props.options?.length && props.options.length <= MAX_ITEM_ENUM
              ? { enum: props.options.map(o => o.title) }
              : {}),
          },
          style: { type: 'string', description: 'A named style of the family, e.g. "Bold Italic"' },
          variation: {
            type: 'object',
            description: 'Variable-font axis values by tag, e.g. {"wght": 650}',
            additionalProperties: { type: 'number' },
          },
        },
        required: ['family'],
      };
    case 'date':
      return { type: 'string', format: 'date', description: 'A date, YYYY-MM-DD' };
    case 'file': {
      // The file the person attached, by its id: the page resolves it to a File. A control that
      // takes several (`multiple`) takes a list of ids, each resolved, so one call gives it every
      // file, as the person's own choice of several files does.
      const types = props.accept?.length ? `, of type ${props.accept.join(', ')}` : '';
      const attachment = {
        type: 'string',
        format: OUI_ATTACHMENT_FORMAT,
        'x-oui-attachment': { as: 'file', ...(props.accept?.length ? { mediaTypes: [...props.accept] } : {}) },
      } as const;
      if (props.multiple) {
        return {
          type: 'array',
          minItems: 1,
          maxItems: ATTACHMENT_LIST_MAX,
          items: { ...attachment, description: `The id of a file the person attached to the conversation${types}` },
          description:
            `The ids of the files the person attached to the conversation${types}: every one this control should ` +
            `take, in one call (at most ${ATTACHMENT_LIST_MAX}). The page uses them as if the person had chosen them together`,
        };
      }
      return {
        ...attachment,
        description: `The id of a file the person attached to the conversation${types}: the page uses it as if the person had chosen it`,
      };
    }
    case 'date-range':
      return {
        type: 'object',
        description: 'A range of dates, YYYY-MM-DD: its first day and its last, the start on or before the end',
        properties: {
          start: { type: 'string', format: 'date', description: 'The first day' },
          end: { type: 'string', format: 'date', description: 'The last day' },
        },
        required: ['start', 'end'],
        additionalProperties: false,
      };
  }
}

// ─── Registered kinds ────────────────────────────────────────────────────────

const REGISTERED_KIND = /^x-[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

const registeredKinds = new Map<string, ControlKindRegistration>();

export function isRegisteredKind(kind: string): kind is RegisteredControlKind {
  return kind.startsWith('x-');
}

/** Why a registration is not valid, or null. */
export function controlKindRegistrationProblem(registration: unknown): string | null {
  const r = registration as Partial<ControlKindRegistration> | null;
  if (!r || typeof r !== 'object') return 'a control kind registration is an object';
  if (typeof r.kind !== 'string' || !REGISTERED_KIND.test(r.kind))
    return `a registered control kind is named x-<lower-kebab>, not ${JSON.stringify(r.kind)}`;
  if (typeof r.verb !== 'string' || !r.verb.trim()) return `${r.kind} needs the verb its tools start with`;
  const d = r.deriveSchema;
  if (!d || typeof d !== 'object' || !d.schema || typeof d.schema !== 'object')
    return `${r.kind} needs deriveSchema.schema, the value's schema`;
  for (const [pointer, prop] of Object.entries(d.props ?? {})) {
    if (!pointer.startsWith('/')) return `${r.kind}: "${pointer}" is not a JSON Pointer into its schema`;
    if (typeof prop !== 'string') return `${r.kind}: "${pointer}" names no prop`;
  }
  return null;
}

/**
 * Register a design system's control kind, so controls of that kind derive
 * their value schema and verb. Registering the same kind again with the same
 * definition does nothing; with another definition it throws, as does an
 * invalid registration.
 */
export function registerControlKind(registration: ControlKindRegistration): void {
  const problem = controlKindRegistrationProblem(registration);
  if (problem) throw new Error(problem);
  const existing = registeredKinds.get(registration.kind);
  // The same definition, whatever its key order: a shipped table's `$kinds` are written with sorted keys.
  if (existing && stableStringify(existing) !== stableStringify(registration)) {
    throw new Error(`${registration.kind} is already registered with another definition`);
  }
  registeredKinds.set(registration.kind, registration);
}

export function registeredControlKind(kind: string): ControlKindRegistration | undefined {
  return registeredKinds.get(kind);
}

/** What using a control of this kind does, as a tool description starts. */
export function controlVerb(kind: AnyControlKind): string {
  if (!isRegisteredKind(kind)) return CONTROL_VERBS[kind];
  const registration = registeredKinds.get(kind);
  if (!registration) throw new Error(`Control kind ${kind} is not registered`);
  return registration.verb;
}

function registeredValueSchema(kind: RegisteredControlKind, props: SchemaProps): JsonSchema {
  const registration = registeredKinds.get(kind);
  if (!registration) throw new Error(`Control kind ${kind} is not registered`);
  const schema = structuredClone(registration.deriveSchema.schema) as Record<string, unknown>;
  for (const [pointer, prop] of Object.entries(registration.deriveSchema.props ?? {})) {
    const value =
      prop === 'options'
        ? props.options?.filter(o => !o.disabled).map(o => o.value)
        : (props as Record<string, unknown>)[prop];
    if (value !== undefined) setAtPointer(schema, pointer, value);
  }
  return schema as JsonSchema;
}

/** Set `value` at a JSON Pointer, making the objects on its way. */
function setAtPointer(target: Record<string, unknown>, pointer: string, value: unknown): void {
  const keys = pointer
    .slice(1)
    .split('/')
    .map(k => k.replace(/~1/g, '/').replace(/~0/g, '~'));
  let node = target;
  for (const key of keys.slice(0, -1)) {
    if (!node[key] || typeof node[key] !== 'object') node[key] = {};
    node = node[key] as Record<string, unknown>;
  }
  node[keys[keys.length - 1]] = value;
}

function numberSchema(props: SchemaProps): JsonSchema {
  const unit = props.unit ? ` in ${props.unit}` : '';
  const range =
    props.min !== undefined && props.max !== undefined
      ? `, from ${props.min} to ${props.max}${props.wrap ? ' (it wraps past either end)' : ''}`
      : '';
  return {
    type: 'number',
    description: `The value${unit}${range}`,
    ...(props.min !== undefined ? { minimum: props.min } : {}),
    ...(props.max !== undefined ? { maximum: props.max } : {}),
    ...(props.step !== undefined && props.step > 0 ? { multipleOf: props.step } : {}),
    ...(props.unit ? { 'x-unit': props.unit } : {}),
  };
}

/** The item parameter an action takes when its control is one of a list's rows. */
export const ITEM_PROPERTY = 'item';

/** The id of a page or shared surface's observation of what it shows (`pageState`). */
export const PAGE_STATE_OBSERVATION_ID = 'state';

/**
 * Where the rows of a control drawn once per row are reported: in the `state`
 * observation, under `lists`, by the control's id (`pageState`). It is the
 * `x-row-of` of the control's `item`, so an assistant's index says on the
 * action's own line which rows it takes. A room that reports its controls as a
 * page does (`pageState` of its controls under `state`) gives its own
 * `item` inputs this.
 */
export function rowsOfControl(controlId: string): string {
  return `${PAGE_STATE_OBSERVATION_ID}/lists/${controlId}`;
}

/**
 * The `item` input of a control drawn once per row: a row's key or its exact
 * title, as the control's action resolves it. Given the control's id, it says
 * where the page reports its rows (`rowsOfControl`), and takes any string:
 * the action finds the row by key, then by title, and refuses one it cannot
 * find by naming the rows on screen. Without it, the rows' keys while there are
 * few enough.
 *
 * Measured (a live screen on three models): an enum of keys beside a line that
 * says a row is named by its key or title refused every title the model gave,
 * before the action could resolve it, and each refusal cost a call.
 */
export function itemSchema(items?: readonly { key: string; title: string }[], controlId?: string): JsonSchema {
  // A record drawn twice (a vehicle on a lead's card and again in the list) is one row: its key once.
  const rows = items ? uniqueRows(items) : undefined;
  return {
    type: 'string',
    description:
      'Which one: the id or the exact title of a row the page shows' +
      (rows && rows.length ? ` (${rows.length} on screen now)` : ''),
    ...(controlId
      ? { 'x-row-of': rowsOfControl(controlId) }
      : rows && rows.length && rows.length <= MAX_ITEM_ENUM
        ? { enum: rows.map(i => i.key) }
        : {}),
  };
}

/**
 * Rows by key, each once, in the order they are first drawn: the first
 * drawing of a record drawn twice on a page (the same key in two places)
 * stands for it, its title included. An `enum` that repeats a value is not a
 * schema a model provider compiles, and a count of drawings is not how many
 * rows there are.
 */
export function uniqueRows<T extends { key: string }>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.filter(row => (seen.has(row.key) ? false : (seen.add(row.key), true)));
}

/** Beyond this many rows, the item parameter names none of them; the page observation lists them. */
export const MAX_ITEM_ENUM = 100;

/**
 * The input schema of the action a control makes: `{ value }` for a field,
 * nothing for a button or dialog, and an `item` when it is one of a list's rows.
 */
export function deriveInputSchema(
  kind: AnyControlKind,
  props: SchemaProps = {},
  options: {
    itemized?: boolean;
    items?: readonly { key: string; title: string }[];
    /** The control's id, whose rows the page reports under it (`rowsOfControl`): the `item`'s `x-row-of`. */
    list?: string;
  } = {},
): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  const value = deriveValueSchema(kind, props);
  if (value) {
    properties.value = value;
    required.push('value');
  }
  if (options.itemized) {
    properties[ITEM_PROPERTY] = itemSchema(options.items, options.list);
    required.push(ITEM_PROPERTY);
  }
  return {
    type: 'object',
    properties,
    ...(required.length ? { required } : {}),
    additionalProperties: false,
  };
}

// ─── The design system's controls ────────────────────────────────────────────

/** Where a control table file lists the kinds its design system registers. */
export const CONTROL_TABLE_KINDS_KEY = '$kinds';

/** A control table file's controls and the kinds it registers. */
export function readControlTable(file: unknown): { controls: ControlTable; kinds: readonly ControlKindRegistration[] } {
  const { [CONTROL_TABLE_KINDS_KEY]: kinds, ...controls } = (file ?? {}) as Record<string, unknown>;
  return {
    controls: controls as ControlTable,
    kinds: Array.isArray(kinds) ? (kinds as ControlKindRegistration[]) : [],
  };
}
