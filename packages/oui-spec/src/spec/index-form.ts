/**
 * The index form of a surface (§7.3.8): each action as one entry that says what
 * it is and what it takes in outline, in place of its definition.
 *
 * Everything here is derived from the action's own definition, by rule, so two
 * clients with the same definition produce the same entry and the same hash.
 */
import { attachmentInputOf } from "./attachments.js";
import { fnv1a64, sortedJson } from "./surfaces-hash.js";
import type {
  JSONSchema,
  OUIAction,
  OUIActionIndexEntry,
  OUIObservation,
  OUIObservationIndexEntry,
  OUISurface,
  OUISurfaceIndex,
} from "./types.js";

/** The longest description an index entry carries. */
export const INDEX_DESCRIPTION_CHARS = 160;
/** The longest input line an index entry carries. */
export const INDEX_INPUT_CHARS = 120;
/** How many of an input's properties its line names before "+N more". */
export const INDEX_INPUT_PROPERTIES = 6;
/** How many of an enum's values a line shows before it says how many there are. */
const INDEX_ENUM_VALUES = 4;
/**
 * How many of a choice's options an entry's `choices` names by value and title
 * (`indexChoicesLine`) before "+N more": a song's sections, a document's types. The
 * model reads them on every step, so a picker of hundreds is never listed whole.
 */
export const INDEX_CHOICE_OPTIONS = 8;
/** The longest title an option keeps in `choices`: a longer one is cut, ending in "…". */
export const INDEX_CHOICE_TITLE_CHARS = 32;

/** The surface id the runtime itself answers (§7.3.10). No surface may be defined with it. */
export const OUI_RUNTIME_SURFACE = "oui";
/** `oui.describe`: the full definitions of the actions asked for. */
export const OUI_DESCRIBE_ACTION = "describe";
/** `oui.read`: part of an observation's value, by path, a page of a list at a time. */
export const OUI_READ_ACTION = "read";
/**
 * `oui.find`: the actions of the whole app that match words, wherever they are,
 * with the way to each from the page the person is on (§7.3.10). Answered only
 * by a runtime given a lookup.
 */
export const OUI_FIND_ACTION = "find";
/** `oui.guide`: what the app knows about one page, read without going there (§7.3.10). Answered only by a runtime given a lookup. */
export const OUI_GUIDE_ACTION = "guide";
/** The runtime's actions a host's lookup answers, as a snapshot names them (`lookup`). */
export const OUI_LOOKUP_ACTIONS = [OUI_FIND_ACTION, OUI_GUIDE_ACTION] as const;
/** One of the runtime's actions a lookup answers. */
export type OUILookupAction = (typeof OUI_LOOKUP_ACTIONS)[number];

/** The bytes `text` takes as UTF-8, which is what a frame's size limit counts. */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      // A surrogate pair is one code point of four bytes.
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/** The bytes `value` takes as JSON on the wire; 0 for what JSON drops. */
export function jsonBytes(value: unknown): number {
  const json = JSON.stringify(value);
  return json === undefined ? 0 : utf8Length(json);
}

/** `text` cut to `max` characters, ending in "…" when it was cut. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** A description's first sentence, on one line, at most `INDEX_DESCRIPTION_CHARS` characters. */
export function firstSentence(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  // A sentence ends at ". ", "! " or "? ": a full stop inside "0.5" or "e.g." followed by a letter is not one.
  const end = line.search(/[.!?](?= [A-Z0-9"'([])/);
  return clip(
    end >= 0 ? line.slice(0, end + 1) : line,
    INDEX_DESCRIPTION_CHARS,
  );
}

function typeOf(schema: JSONSchema): string {
  const t = schema.type;
  return Array.isArray(t) ? t.join("|") : (t ?? "");
}

function unitOf(schema: JSONSchema): string {
  const unit = schema["x-unit"];
  return typeof unit === "string" && unit ? ` ${unit}` : "";
}

/** The members of a schema's union, when it is one. */
function unionOf(schema: JSONSchema): JSONSchema[] | null {
  const members = schema.oneOf ?? schema.anyOf;
  return members && members.length > 0 ? members : null;
}

/**
 * The property every member of a union fixes to its own constant, which is
 * what tells the members apart: `effect` in `{ effect: "glow", … } | { effect:
 * "blur", … }`. Null when the members share no such property.
 */
export function discriminatorOf(members: readonly JSONSchema[]): string | null {
  const first = members[0]?.properties;
  if (!first) return null;
  for (const name of Object.keys(first)) {
    const constants = members.map((m) => constantOf(m.properties?.[name]));
    if (
      constants.every((c) => c !== undefined) &&
      new Set(constants).size === members.length
    )
      return name;
  }
  return null;
}

/** The one value a schema allows, when it allows one. */
export function constantOf(
  schema: JSONSchema | undefined,
): string | number | boolean | undefined {
  if (!schema) return undefined;
  if (
    typeof schema.const === "string" ||
    typeof schema.const === "number" ||
    typeof schema.const === "boolean"
  ) {
    return schema.const;
  }
  return schema.enum?.length === 1 ? schema.enum[0] : undefined;
}

/** Whether a schema is one constant and nothing else a value must be: a choice's option, its title and words aside. */
function isConstantOnly(schema: JSONSchema): boolean {
  return (
    constantOf(schema) !== undefined &&
    !schema.properties &&
    !schema.items &&
    !unionOf(schema)
  );
}

/**
 * The members of a union of constants, its `null` member aside: a choice written as
 * `oneOf: [{ const: "a1", title: "Chorus" }, …]`. Null when the schema is no such union.
 */
function constantMembers(schema: JSONSchema): JSONSchema[] | null {
  const union = unionOf(schema);
  if (!union) return null;
  const members = union.filter(
    (m) => !(typeOf(m) === "null" && constantOf(m) === undefined),
  );
  if (members.length === 0 || members.length < union.length - 1) return null;
  return members.every(isConstantOnly) ? members : null;
}

/** One option of a choice: its value, and the title a person reads it by when it has one. */
export interface ChoiceOption {
  value: string | number | boolean;
  title?: string;
}

/**
 * A choice's options with their titles, when a title says something its value does not: a
 * union of titled constants (`oneOf: [{ const: "a1", title: "Chorus · 0:19–0:38" }, …]`), or an
 * `enum` with `x-enum-titles` (the titles of its first values, in order), as a choice whose
 * options a page gives at run time declares them. A list of choices gives its items'. Null for
 * any other schema, and for options whose titles are only their values.
 */
export function choiceOptions(schema: JSONSchema): ChoiceOption[] | null {
  const options = declaredOptions(schema);
  return options?.some((o) => titleSaysMore(o)) ? options : null;
}

/** A choice's options as its schema titles them (`choiceOptions`), whatever its titles say; null for no titled choice. */
function declaredOptions(schema: JSONSchema): ChoiceOption[] | null {
  if (
    schema.type === "array" ||
    (!schema.enum && !unionOf(schema) && schema.items)
  )
    return schema.items ? declaredOptions(schema.items) : null;
  let options: ChoiceOption[];
  const constants = constantMembers(schema);
  if (constants) {
    options = constants.map((m) => ({
      value: constantOf(m) as ChoiceOption["value"],
      ...(typeof m.title === "string" ? { title: m.title } : {}),
    }));
  } else if (schema.enum && Array.isArray(schema["x-enum-titles"])) {
    const titles = schema["x-enum-titles"];
    options = schema.enum.flatMap((value, i) => {
      if (value === null) return [];
      const title = titles[i];
      return [{ value, ...(typeof title === "string" ? { title } : {}) }];
    });
  } else return null;
  return options.some(
    (o) => o.title !== undefined && o.title.trim() !== String(o.value),
  )
    ? options
    : null;
}

/** A word as a title and a value are compared: lower case, letters and digits only, a plural's last "s" left off. */
const sameWord = (text: string): string => {
  const plain = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return plain.length > 1 && plain.endsWith("s") ? plain.slice(0, -1) : plain;
};

/**
 * Whether an option's title says something its value does not: not `midi = MIDI`, `gain = Gain`,
 * `instrument = Instruments` or `is_set = is set`, which differ only in case, punctuation, spacing or a
 * plural "s", but `8 = 8ths`, `midnight = Midnight Pure` and `a1 = Chorus · 0:19–0:38`. A title that
 * says nothing more costs every line that names it (studio-ui dev, 2026-11-30: 301 such titles of 560,
 * and 7 of 12 measured pages over their figures) and tells the model nothing it cannot read in the value.
 */
export function titleSaysMore(option: ChoiceOption): boolean {
  const title = option.title?.trim();
  return !!title && sameWord(title) !== sameWord(String(option.value));
}

/**
 * Every option of a choice, its value and its title where it has one: a union of constants, or an
 * `enum` (with `x-enum-titles`, the titles of its values in order, when it has them). Unlike
 * {@link choiceOptions}, options whose titles are only their values are kept: what an answer may
 * name. Null for a schema that is no choice.
 */
export function choiceValues(schema: JSONSchema): ChoiceOption[] | null {
  const constants = constantMembers(schema);
  if (constants)
    return constants.map((m) => ({
      value: constantOf(m) as ChoiceOption["value"],
      ...(typeof m.title === "string" ? { title: m.title } : {}),
    }));
  if (!Array.isArray(schema.enum)) return null;
  const titles = Array.isArray(schema["x-enum-titles"])
    ? schema["x-enum-titles"]
    : [];
  return schema.enum.flatMap((value, i) => {
    if (value === null || (typeof value === "object" && value !== null))
      return [];
    const title = titles[i];
    return [
      {
        value: value as ChoiceOption["value"],
        ...(typeof title === "string" ? { title } : {}),
      },
    ];
  });
}

/** How an answer names one of a choice's options. */
export type ChoiceMatch =
  /** The option it names: its own value, which the answer is to be replaced by. */
  | { value: ChoiceOption["value"] }
  /** It names several, ignoring case: which, so the asker can say one. */
  | { ambiguous: ChoiceOption[] };

/** A name as it is compared: its letters' case, the spaces around and between its words aside. */
const comparable = (text: string): string =>
  text.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");

/**
 * The option of a choice an answer names (OUI spec §4.3, choices answered by name): its value exactly; else, ignoring case
 * and spacing, its value, else its title. An assistant reads a choice by the titles a page shows
 * and writes what it read, so "Hindi" chooses `hi` and "liftoff: end card" chooses "Liftoff: End
 * card". A name several options share, ignoring case, is ambiguous; one no option has is null, and
 * the answer is checked as it was given.
 */
export function matchChoice(
  options: readonly ChoiceOption[],
  answer: unknown,
): ChoiceMatch | null {
  if (options.some((o) => Object.is(o.value, answer)))
    return { value: answer as ChoiceOption["value"] };
  if (typeof answer !== "string" || answer.trim() === "") return null;
  const said = comparable(answer);
  const distinct = (found: readonly ChoiceOption[]): ChoiceOption[] => {
    const seen = new Set<unknown>();
    return found.filter((o) =>
      seen.has(o.value) ? false : (seen.add(o.value), true),
    );
  };
  const byValue = distinct(
    options.filter(
      (o) => typeof o.value === "string" && comparable(o.value) === said,
    ),
  );
  const found =
    byValue.length > 0
      ? byValue
      : distinct(
          options.filter(
            (o) => o.title !== undefined && comparable(o.title) === said,
          ),
        );
  if (found.length === 1) return { value: found[0].value };
  return found.length > 1 ? { ambiguous: found } : null;
}

/** An ambiguous answer's options, as a refusal lists them: `hi = Hindi; HI = Hiligaynon`. */
export function ambiguousChoiceText(options: readonly ChoiceOption[]): string {
  return options
    .map((o) =>
      o.title && o.title !== String(o.value)
        ? `${String(o.value)} = ${o.title}`
        : String(o.value),
    )
    .join("; ");
}

/** Whether a choice may also be left empty: `null` among its values or its types, or a `null` member. */
function allowsNull(schema: JSONSchema): boolean {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  return (
    types.includes("null") ||
    (schema.enum as unknown[] | undefined)?.includes(null) === true ||
    (unionOf(schema)?.some((m) => typeOf(m) === "null") ?? false)
  );
}

/**
 * A choice's options in one line, as an entry's `choices` says them: each by its value and
 * title (`a1 = Chorus · 0:19–0:38`; the value alone where its title says nothing more, `titleSaysMore`), the first
 * `INDEX_CHOICE_OPTIONS`, each title at most `INDEX_CHOICE_TITLE_CHARS` characters, parted by
 * " | ", then "+N more" for the rest; "null | " before them when it may be left empty.
 */
export function indexChoicesLine(
  options: readonly ChoiceOption[],
  nullable = false,
): string {
  const named = (o: ChoiceOption) => {
    const title = o.title?.replace(/\s+/g, " ").trim();
    return !title || !titleSaysMore(o)
      ? String(o.value)
      : `${String(o.value)} = ${clip(title, INDEX_CHOICE_TITLE_CHARS)}`;
  };
  const shown = options.slice(0, INDEX_CHOICE_OPTIONS).map(named);
  const more = options.length - shown.length;
  // No title it shows says more than its value: its values as an enum's are said, the first eight.
  if (!options.slice(0, INDEX_CHOICE_OPTIONS).some((o) => titleSaysMore(o)))
    return `${nullable ? "null|" : ""}${shown.join("|")}${more > 0 ? `|…(${options.length})` : ""}`;
  return [
    ...(nullable ? ["null"] : []),
    ...shown,
    ...(more > 0 ? [`+${more} more`] : []),
  ].join(" | ");
}

/**
 * The titled choices an action's input takes, by property (`choiceOptions`, `indexChoicesLine`): what
 * an index entry carries as `choices`. Null when it takes none.
 */
export function inputChoices(
  schema: JSONSchema | undefined,
): Record<string, string> | null {
  const properties = schema?.properties;
  if (!properties) return null;
  const choices: Record<string, string> = {};
  for (const [name, property] of Object.entries(properties)) {
    const options = declaredOptions(property);
    // Said where a title says more than its value, or, where none does, where the line's enum would name
    // fewer of its values than this does: a choice of 5–8 options titled only by their values keeps its values.
    if (
      options &&
      (options.some((o) => titleSaysMore(o)) ||
        options.length > INDEX_ENUM_VALUES)
    )
      choices[name] = indexChoicesLine(options, allowsNull(property));
  }
  return Object.keys(choices).length > 0 ? choices : null;
}

/**
 * The list whose rows a value names, when its schema says: `x-row-of` (a
 * control's rows, `state/lists/<control id>`), or `x-ref` (an `x-rows` list,
 * `<observation id>/<list property>`; several are joined with "|"). Null when it
 * names none.
 */
export function rowListOf(schema: JSONSchema): string | null {
  const rowOf = schema["x-row-of"];
  if (typeof rowOf === "string" && rowOf) return rowOf;
  const ref = schema["x-ref"];
  if (
    Array.isArray(ref) &&
    ref.length > 0 &&
    ref.every((r) => typeof r === "string" && r)
  )
    return ref.join("|");
  return null;
}

/**
 * A value's type in a few words: "number 0–100 px", "a|b|c|d|…(12)", "list of
 * string", "row of state/lists/line.text". A value that names a row says which
 * list it is a row of, before anything else it could say: the rows' keys and
 * titles are in the page state under that name, so the line is all a model
 * needs to act, and it reads the same however many rows there are now.
 */
function valueSummary(schema: JSONSchema, inline = true): string {
  // `x-ref` on an array addresses its items (as on the items themselves).
  if (schema.type === "array") {
    const itemRows =
      rowListOf(schema) ?? (schema.items ? rowListOf(schema.items) : null);
    if (itemRows) return `rows of ${itemRows}`;
  }
  const rows = rowListOf(schema);
  if (rows) return `row of ${rows}`;
  const constant = constantOf(schema);
  if (constant !== undefined && !schema.enum) return JSON.stringify(constant);
  // A union of constants is a choice, said by its values as an enum is: "one of 7" named none of them.
  const constants = constantMembers(schema);
  if (constants) {
    const values = constants.map((m) => String(constantOf(m)));
    const shown = values.slice(0, INDEX_ENUM_VALUES).join("|");
    const said =
      values.length > INDEX_ENUM_VALUES
        ? `${shown}|…(${values.length})`
        : shown;
    return constants.length < unionOf(schema)!.length ? `null|${said}` : said;
  }
  if (schema.enum) {
    const shown = schema.enum.slice(0, INDEX_ENUM_VALUES).map(String).join("|");
    return schema.enum.length > INDEX_ENUM_VALUES
      ? `${shown}|…(${schema.enum.length})`
      : shown;
  }
  const union = unionOf(schema);
  if (union) {
    // A value that may be left empty is its one other member, said with "null|" before it: "one of 2" names
    // neither, so a model asked what a box takes had to describe it first (measured 2026-11-28).
    const others = union.filter((m) => typeOf(m) !== "null");
    if (inline && others.length === 1 && others.length < union.length) {
      // Only where it then says the value whole: "null|object(16)" or "null|one of 7" still sends a model to the definition.
      const value = valueSummary(others[0], inline);
      if (!/^(object|one of |list)/.test(value)) return `null|${value}`;
    }
    return `one of ${union.length}`;
  }
  const type = typeOf(schema);
  if (type === "number" || type === "integer") {
    const { minimum: min, maximum: max } = schema;
    const range =
      min !== undefined && max !== undefined
        ? ` ${min}–${max}`
        : min !== undefined
          ? ` ≥${min}`
          : max !== undefined
            ? ` ≤${max}`
            : "";
    return `${type}${range}${unitOf(schema)}`;
  }
  if (type === "string") {
    // An attached file's id, which the client turns into the file.
    const file = attachmentInputOf(schema);
    if (file)
      return file.mediaTypes?.length
        ? `file(${file.mediaTypes.join("|")})`
        : "file";
    return schema.format ? `string(${schema.format})` : "string";
  }
  if (type === "array")
    // A list's items are said plainly: the agent runtime says a list is one, whatever its items are.
    return schema.items
      ? `list of ${valueSummary(schema.items, false)}`
      : "list";
  if (type === "object") {
    const n = Object.keys(schema.properties ?? {}).length;
    return (
      (n > 0 && inline && smallObjectSummary(schema)) ||
      (n > 0 ? `object(${n})` : "object")
    );
  }
  return type || "any";
}

/** The most fields an object said in full on a line has, and the most characters that takes. */
const INLINE_OBJECT_FIELDS = 4;
const INLINE_OBJECT_CHARS = 56;

/**
 * A small object of plain fields said in full, so a line that takes one is all a model needs:
 * `{x y w h: 0–1 fraction}` when every field is a number in one unit (the range spans
 * them all), else each field with its type, `{name; size?: number 0–100}`. Fields are parted
 * by spaces and ";", never ", ", which parts an input's properties. Null for an object with
 * more fields, a field that is itself an object, list or union, or one too long for a line:
 * that stays `object(n)`, and its definition says the rest.
 */
function smallObjectSummary(schema: JSONSchema): string | null {
  const properties = schema.properties ?? {};
  const names = Object.keys(properties);
  if (
    names.length > INLINE_OBJECT_FIELDS ||
    schema.additionalProperties === true
  )
    return null;
  const fields = names.map((n) => properties[n]);
  const plain = (f: JSONSchema) =>
    !unionOf(f) &&
    !rowListOf(f) &&
    ["number", "integer", "string", "boolean"].includes(typeOf(f));
  if (!fields.every(plain)) return null;
  const required = new Set(schema.required ?? []);
  const allRequired = names.every((n) => required.has(n));
  const numeric = fields.every(
    (f) => (typeOf(f) === "number" || typeOf(f) === "integer") && !f.enum,
  );
  const units = new Set(fields.map(unitOf));
  const types = new Set(fields.map(typeOf));
  let text: string;
  if (allRequired && numeric && units.size === 1 && types.size === 1) {
    const mins = fields.map((f) => f.minimum);
    const maxes = fields.map((f) => f.maximum);
    const min = mins.every((m) => m !== undefined)
      ? Math.min(...(mins as number[]))
      : undefined;
    const max = maxes.every((m) => m !== undefined)
      ? Math.max(...(maxes as number[]))
      : undefined;
    const range =
      min !== undefined && max !== undefined
        ? ` ${min}–${max}`
        : min !== undefined
          ? ` ≥${min}`
          : max !== undefined
            ? ` ≤${max}`
            : "";
    // A range says the fields are numbers; with none, the type does.
    text = `{${names.join(" ")}: ${range ? range.trim() : typeOf(fields[0])}${unitOf(fields[0])}}`;
  } else {
    text = `{${names
      .map((n) => {
        const summary = valueSummary(properties[n], false);
        const name = `${n}${required.has(n) ? "" : "?"}`;
        return summary === "string" ? name : `${name}: ${summary}`;
      })
      .join("; ")}}`;
  }
  return text.length <= INLINE_OBJECT_CHARS ? text : null;
}

/**
 * What an action takes, in one line of at most `INDEX_INPUT_CHARS` characters:
 * - "none" for an action that takes nothing;
 * - each property with its type, required ones first, optional ones marked
 *   "?", the first `INDEX_INPUT_PROPERTIES` of them, as many whole ones as fit,
 *   then "+N more";
 * - "one of N shapes by <property>" for a union.
 */
export function summarizeInput(schema: JSONSchema | undefined): string {
  if (!schema) return "none";
  const union = unionOf(schema);
  if (union) {
    const by = discriminatorOf(union);
    return clip(
      `one of ${union.length} shapes${by ? ` by ${by}` : ""}`,
      INDEX_INPUT_CHARS,
    );
  }
  const properties = schema.properties ?? {};
  const names = Object.keys(properties);
  if (names.length === 0)
    return typeOf(schema) && typeOf(schema) !== "object"
      ? valueSummary(schema)
      : "none";
  const required = new Set(schema.required ?? []);
  const ordered = [
    ...names.filter((n) => required.has(n)),
    ...names.filter((n) => !required.has(n)),
  ];
  const said = (n: string, inline: boolean) =>
    `${n}${required.has(n) ? "" : "?"}: ${valueSummary(properties[n], inline)}`;
  // Whole properties, never one cut off in the middle: a list's name or a value cut short names
  // nothing. What does not fit is counted, as what is past the first few is.
  const line = (parts: readonly string[], shown: number) => {
    const more = ordered.length - shown;
    return [
      ...parts.slice(0, shown),
      ...(more > 0 ? [`+${more} more`] : []),
    ].join(", ");
  };
  const fit = (parts: readonly string[]) => {
    let shown = parts.length;
    while (shown > 1 && line(parts, shown).length > INDEX_INPUT_CHARS) shown--;
    return shown;
  };
  // Each property said plainly, then each small object or value that may be empty said in full
  // where the line still shows every property it showed: one value's fields never cost another its place.
  let parts = ordered
    .slice(0, INDEX_INPUT_PROPERTIES)
    .map((n) => said(n, false));
  const shown = fit(parts);
  for (let i = 0; i < shown; i++) {
    const full = said(ordered[i], true);
    if (full === parts[i]) continue;
    const trial = parts.map((part, at) => (at === i ? full : part));
    if (fit(trial) >= shown) parts = trial;
  }
  return clip(line(parts, shown), INDEX_INPUT_CHARS);
}

/** The longest an entry's `inputWhole` is, in characters. */
export const INDEX_WHOLE_INPUT_CHARS = 400;
/** The most fields an object said whole in `inputWhole` names before "+N more". */
export const INDEX_WHOLE_OBJECT_FIELDS = 8;

/** How many items a list takes, as `inputWhole` says it after the brackets: `×2`, `×≤10`, `×≥1`, `×1–4`. */
function listCount(schema: JSONSchema): string {
  const min = schema.minItems;
  const max = schema.maxItems;
  if (min !== undefined && max !== undefined)
    return min === max ? `×${min}` : `×${min}–${max}`;
  if (max !== undefined) return `×≤${max}`;
  return min !== undefined && min > 0 ? `×≥${min}` : "";
}

/** The most media types a file input names in `inputWhole` before it says how many there are. */
const WHOLE_FILE_TYPES = 4;

/**
 * A value said whole, as `inputWhole` says it, as tersely as the line: a list as its item in brackets and how
 * many (`[number px]×2`, `[{from; role?}]×≤10`), an object by its fields (one level: an object inside one is
 * counted; a list's items are at its own level), a number with a range or unit by them alone (`0–1 fraction`),
 * a file by its first media types; anything else (a choice by its first values) as the line says it
 * (`valueSummary`). Measured on studio-ui's Image Studio (248 actions, 2026-11-30): saying lists as "list(3) of
 * number", choices by eight values and every media type added 8,313 characters to a page 2,359 under its limit.
 */
function wholeValueSummary(schema: JSONSchema, depth: number): string {
  const rows =
    schema.type === "array"
      ? (rowListOf(schema) ?? (schema.items ? rowListOf(schema.items) : null))
      : rowListOf(schema);
  if (rows) return valueSummary(schema);
  if (schema.enum || constantMembers(schema)) return valueSummary(schema, true);
  if (schema.type === "array" && schema.items)
    return `[${wholeValueSummary(schema.items, depth)}]${listCount(schema)}`;
  const fields = schema.properties ? Object.keys(schema.properties) : [];
  if (typeOf(schema) === "object" && fields.length > 0) {
    if (depth > 0) return `object(${fields.length})`;
    const required = new Set(schema.required ?? []);
    const ordered = [
      ...fields.filter((n) => required.has(n)),
      ...fields.filter((n) => !required.has(n)),
    ];
    const shown = ordered.slice(0, INDEX_WHOLE_OBJECT_FIELDS).map((n) => {
      const value = wholeValueSummary(schema.properties![n], depth + 1);
      const name = `${n}${required.has(n) ? "" : "?"}`;
      return value === "string" ? name : `${name}: ${value}`;
    });
    const more = ordered.length - shown.length;
    return `{${[...shown, ...(more > 0 ? [`+${more} more`] : [])].join("; ")}}`;
  }
  const file = typeOf(schema) === "string" ? attachmentInputOf(schema) : null;
  if (file?.mediaTypes && file.mediaTypes.length > WHOLE_FILE_TYPES)
    return `file(${file.mediaTypes.slice(0, WHOLE_FILE_TYPES).join("|")}|…(${file.mediaTypes.length}))`;
  const said = valueSummary(schema, true);
  // "number 0–1 fraction" is "0–1 fraction": a range or a unit says it is a number.
  return /^number \S/.test(said) ? said.slice("number ".length) : said;
}

/**
 * Whether a line of what an action takes says all of it but a long choice's other values: nothing past it
 * ("+N more"), no object or list it does not open (`object`, `object(N)`, a bare `list`), no union it only
 * counts ("one of N"), and not cut short ("…" at its end).
 */
function saysAll(line: string): boolean {
  return (
    !line.endsWith("…") &&
    !/\+\d+ more|\bobject\(\d+\)|\bone of \d+\b|\b(list|object)(?=$|[,;}])/.test(
      line,
    )
  );
}

/**
 * What an action takes said whole, where its `input` line leaves some of it out or says it in
 * outline (§7.3.8 `inputWhole`): every property, required ones first, a text by its name alone;
 * a list by its length and its items, an object by its fields, a choice by its first
 * `INDEX_CHOICE_OPTIONS` values. At most `INDEX_WHOLE_INPUT_CHARS` characters: a property too
 * long to say whole is said as `input` says it, and what still does not fit is counted ("+N
 * more"). Null where `input` already says it all: an action whose line showed `object`, `list`
 * or "+N more" was described before it was run, by every model measured (2026-11-30, studio-api
 * #814: a lens blur's focus point, a picture's references, a reference's role and section).
 */
export function summarizeInputWhole(
  schema: JSONSchema | undefined,
): string | null {
  if (!schema || unionOf(schema)) return null;
  const properties = schema.properties ?? {};
  const names = Object.keys(properties);
  if (names.length === 0) return null;
  const input = summarizeInput(schema);
  const required = new Set(schema.required ?? []);
  const ordered = [
    ...names.filter((n) => required.has(n)),
    ...names.filter((n) => !required.has(n)),
  ];
  const said = (n: string, whole: boolean) => {
    const value = whole
      ? wholeValueSummary(properties[n], 0)
      : valueSummary(properties[n], true);
    const name = `${n}${required.has(n) ? "" : "?"}`;
    return value === "string" ? name : `${name}: ${value}`;
  };
  const parts = ordered.map((n) => said(n, true));
  const line = (shown: number) =>
    [
      ...parts.slice(0, shown),
      ...(ordered.length > shown ? [`+${ordered.length - shown} more`] : []),
    ].join(", ");
  // The longest property first goes back to how `input` says it, then what does not fit is counted.
  while (line(parts.length).length > INDEX_WHOLE_INPUT_CHARS) {
    let longest = -1;
    parts.forEach((part, i) => {
      if (
        part !== said(ordered[i], false) &&
        (longest < 0 || part.length > parts[longest].length)
      )
        longest = i;
    });
    if (longest < 0) break;
    parts[longest] = said(ordered[longest], false);
  }
  let shown = parts.length;
  while (shown > 1 && line(shown).length > INDEX_WHOLE_INPUT_CHARS) shown--;
  const whole = clip(line(shown), INDEX_WHOLE_INPUT_CHARS);
  // Said whole only where the line leaves something out or in outline (what is past it, a list, an object,
  // a choice's other values), and only where the whole says everything but a long choice's other values: a
  // whole that still counts fields or shapes sends the model to the definition all the same, and on Vector
  // Studio such lines were two thirds of what saying inputs whole added.
  const outlined = /\+\d+ more|\blist\b|\bobject\b|…/.test(input);
  return outlined && whole !== input && saysAll(whole) ? whole : null;
}

/** The longest lead-in before a quoted title that is still a lead-in ("Turn on or off", "Choose the face of"). */
const TITLE_LEAD_IN_CHARS = 32;

/**
 * A description without the opening that only repeats the action's title.
 *
 * An entry carries the title beside the description, and descriptions are
 * commonly written to stand alone: `Add artboard: Adds an artboard…`, or, for
 * a control, `Press "Save": Saves the project`. In an index that names the
 * title twice for every action, and an index is hundreds of actions. So an
 * opening of the title followed by ": ", or of a short lead-in, the title in
 * double quotes and ": ", is left out: what the entry keeps is what the title
 * does not already say. A description that does not open that way is kept as
 * it is, and one that is only its title is kept too.
 */
export function withoutTitleLeadIn(
  description: string,
  title: string | undefined,
): string {
  const line = description.replace(/\s+/g, " ").trim();
  if (!title) return line;
  const name = title.replace(/\s+/g, " ").trim();
  if (!name) return line;
  let rest: string | undefined;
  if (line.startsWith(`${name}: `)) rest = line.slice(name.length + 2);
  else {
    const quoted = `"${name}": `;
    const at = line.indexOf(quoted);
    // A lead-in is a few words with no sentence in them: "Press", "Type into", "Turn on or off".
    if (
      at >= 0 &&
      at <= TITLE_LEAD_IN_CHARS &&
      !/[.:!?"]/.test(line.slice(0, at))
    )
      rest = line.slice(at + quoted.length);
  }
  const kept = rest?.trim();
  return kept ? kept : line;
}

/** The hex digits an entry's `definitionHash` has: 32 bits. */
export const DEFINITION_HASH_HEX = 8;

/**
 * The hash of an action's definition, as an index entry's `definitionHash`
 * carries it: the first 32 bits of the 64-bit FNV-1a of its sorted-key JSON.
 *
 * It answers one question, for one action: has this action's definition
 * changed since it was fetched? It is only ever compared with the same
 * action's earlier hash, so 32 bits are enough (a change goes unseen once in
 * 2^32, and costs one stale definition until the next change), and an index of
 * hundreds of actions carries half the digits. The hash of a whole page
 * (`surfacesHash`) is compared across everything on it, and stays 64 bits.
 */
export function definitionHash(action: OUIAction): string {
  return fnv1a64(sortedJson(action)).slice(0, DEFINITION_HASH_HEX);
}

/** An action's index entry (§7.3.8). */
export function indexEntry(action: OUIAction): OUIActionIndexEntry {
  const choices = inputChoices(action.input);
  const inputWhole = summarizeInputWhole(action.input);
  return {
    id: action.id,
    ...(action.title ? { title: action.title } : {}),
    description: firstSentence(
      withoutTitleLeadIn(action.description, action.title),
    ),
    ...(action.effect !== undefined ? { effect: action.effect } : {}),
    ...(action.confirm ? { confirm: true } : {}),
    ...(action.async ? { async: true } : {}),
    ...(action.estimatedDuration
      ? { estimatedDuration: action.estimatedDuration }
      : {}),
    ...(action.polling?.maxDurationMs !== undefined
      ? { maxDurationMs: action.polling.maxDurationMs }
      : {}),
    input: summarizeInput(action.input),
    ...(inputWhole ? { inputWhole } : {}),
    ...(choices ? { choices } : {}),
    definitionHash: definitionHash(action),
  };
}

/** A schema with only what leads to an `x-rows` declaration; null when it has none. */
function rowDeclarations(schema: JSONSchema | undefined): JSONSchema | null {
  if (!schema) return null;
  const rows = schema["x-rows"];
  const items = rowDeclarations(schema.items);
  const properties = Object.entries(schema.properties ?? {}).flatMap(
    ([name, property]): Array<[string, JSONSchema]> => {
      const declared = rowDeclarations(property);
      return declared ? [[name, declared]] : [];
    },
  );
  if (rows === undefined && !items && properties.length === 0) return null;
  return {
    ...(rows !== undefined ? { "x-rows": rows } : {}),
    ...(items ? { items } : {}),
    ...(properties.length > 0
      ? { properties: Object.fromEntries(properties) }
      : {}),
  };
}

/**
 * An observation as an index carries it (§7.3.8): its id, and where its schema
 * declares a list of rows, which is what an agent runtime reads to shorten that
 * list by rule. The rest of the declaration travelled with every snapshot and
 * nothing read it: a quarter of the index on a studio page.
 */
export function observationIndexEntry(
  observation: OUIObservation,
): OUIObservationIndexEntry {
  const schema = rowDeclarations(observation.schema);
  return { id: observation.id, ...(schema ? { schema } : {}) };
}

/** A surface in index form (§7.3.8). */
export function surfaceIndex(surface: OUISurface): OUISurfaceIndex {
  return {
    id: surface.id,
    name: surface.name,
    description: surface.description,
    ...(surface.version !== undefined ? { version: surface.version } : {}),
    ...(surface.observations
      ? { observations: surface.observations.map(observationIndexEntry) }
      : {}),
    index: surface.actions.map(indexEntry),
    ...(surface.idPrefix !== undefined ? { idPrefix: surface.idPrefix } : {}),
  };
}

/** The fewest action ids a shared start is taken from: below it, a start is a coincidence. */
export const MIN_ID_PREFIX_ACTIONS = 3;

/**
 * The start every id shares, in whole `_`-separated words, leaving each id at
 * least one word of its own: `vector_studio_` for `vector_studio_add_text` and
 * its siblings. Empty for fewer than `MIN_ID_PREFIX_ACTIONS` ids, or when they
 * share no whole word. A client takes it from its whole catalog
 * (`OUISurface.idPrefix`); a generator checks the names it gives against it.
 */
export function sharedIdPrefix(ids: readonly string[]): string {
  if (ids.length < MIN_ID_PREFIX_ACTIONS) return "";
  const words = ids.map((id) => id.split("_"));
  const shortest = Math.min(...words.map((w) => w.length));
  let shared = 0;
  while (
    shared < shortest - 1 &&
    words.every((w) => w[shared] === words[0][shared] && w[shared] !== "")
  )
    shared++;
  return shared === 0 ? "" : `${words[0].slice(0, shared).join("_")}_`;
}
