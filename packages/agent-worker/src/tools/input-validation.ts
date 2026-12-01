/**
 * Validate a tool call's input against the tool's declared input schema before it runs.
 *
 * The orchestrator hands tools to the model as raw JSON Schema (`jsonSchema(rawSchema)`),
 * which carries no validator, and a tool call's arguments are whatever the model
 * produced. Without this check a host's tool receives undeclared and mistyped fields:
 * a generated entity update tool passed every key the model supplied straight to a
 * database write.
 *
 * Validation is by the schema as declared. A tool that must refuse undeclared
 * properties says so with `additionalProperties: false`, as the schema loader and the
 * entity tool generator now do.
 */
import { ATTACHMENT_ID_PATTERN, OUI_ATTACHMENT_FORMAT, ambiguousChoiceText, choiceValues, matchChoice, type JSONSchema } from 'oui-spec/spec';
import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv';
import formatsPlugin from 'ajv-formats';

type FormatsPlugin = (ajv: Ajv) => Ajv;
// ajv-formats is CommonJS; under ESM interop its function is on `default`.
const addFormats: FormatsPlugin =
  (formatsPlugin as unknown as { default?: FormatsPlugin }).default ??
  (formatsPlugin as unknown as FormatsPlugin);

/**
 * Top-level keys removed before compiling:
 * - `sideEffects`: the SDK's own flag, stored on the input schema; not JSON Schema.
 * - `$schema`: hosts emit different drafts (e.g. 2020-12 from zod); the keywords tools
 *   use are the same across them, and an unknown draft must not stop a tool working.
 * - `$id`: two tools declaring the same id would collide in the compiler.
 */
const NON_VALIDATION_KEYS = ['sideEffects', '$schema', '$id'] as const;

export type ToolInputValidation =
  | {
      ok: true;
      value: Record<string, unknown>;
      /**
       * What arrived as JSON text and was read as the list or object the text
       * holds, because the schema takes one there: property names, or
       * `INPUT_AS_TEXT` for the whole input. The caller tells the model, so it
       * sends the value itself next time, and counts it (`coercedJsonString`).
       */
      coerced?: string[];
      /**
       * Of `coerced`, the numbers and true/false read from text, where the schema takes a number
       * or a boolean and no string (`scalarsFromText`): each by its path, `boxLeft` or
       * `points/0/x`. Said to the model in their own words.
       */
      scalars?: string[];
    }
  | { ok: false; errors: string[] };

export type ToolInputValidator = (input: unknown) => ToolInputValidation;

/** `coerced` names this when the whole input arrived as JSON text. */
export const INPUT_AS_TEXT = '(input)';

/**
 * The object a string of JSON spells, or null. A tool's input is always an
 * object, so only a string that is one, written as JSON, is read: `ui_act`
 * given `"input": "{\"item\":\"lyrics\",…}"` (Haiku 5.5, 2026-11-25: refused,
 * then the same call again with the object) is the object it spells.
 */
function objectFromText(input: string): Record<string, unknown> | null {
  const text = input.trim();
  if (!text.startsWith('{')) return null;
  try {
    const read: unknown = JSON.parse(text);
    return isRecord(read) ? read : null;
  } catch {
    return null;
  }
}

const ajv = new Ajv({ allErrors: true, strict: false, useDefaults: false, coerceTypes: false });
addFormats(ajv);
// An input that takes a file the person attached is given the file's id (OUI spec §7.3.11).
ajv.addFormat(OUI_ATTACHMENT_FORMAT, ATTACHMENT_ID_PATTERN);

function describeError(error: ErrorObject): string {
  const at = error.instancePath || '(input)';
  const params = error.params as Record<string, unknown>;
  if (error.keyword === 'additionalProperties') {
    return `${at} has a property this tool does not accept: "${String(params.additionalProperty)}"`;
  }
  if (error.keyword === 'required') {
    return `${at} is missing required property "${String(params.missingProperty)}"`;
  }
  return `${at} ${error.message ?? 'is invalid'}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Whether a property's schema takes a list or an object, and so never a string that only spells one. */
function takesStructure(schema: unknown): boolean {
  if (!isRecord(schema)) return false;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.includes('string')) return false;
  if (types.includes('array') || types.includes('object')) return true;
  if (isRecord(schema.items) || isRecord(schema.properties)) return true;
  const members = (schema.oneOf ?? schema.anyOf) as unknown;
  return Array.isArray(members) && members.length > 0 && members.every(takesStructure);
}

/**
 * `value` with each property that the schema takes as a list or an object, and
 * that arrived as a string of JSON spelling one, replaced by what the string
 * holds. Models do this under load: `"ids": "[\"a\",\"b\"]"` for `"ids": ["a","b"]`
 * (three calls of one session, each refused and retried). Only such a property
 * is read this way: a string where the schema takes a string is left alone.
 */
function structuresFromText(
  value: Record<string, unknown>,
  properties: Record<string, unknown>,
): { value: Record<string, unknown>; coerced: string[] } {
  const out: Record<string, unknown> = { ...value };
  const coerced: string[] = [];
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string' || !takesStructure(properties[key])) continue;
    const text = entry.trim();
    if (!text.startsWith('[') && !text.startsWith('{')) continue;
    try {
      const read: unknown = JSON.parse(text);
      if (read && typeof read === 'object') {
        out[key] = read;
        coerced.push(key);
      }
    } catch {
      // Not JSON: the validator says what is wrong with it as it is.
    }
  }
  return { value: out, coerced };
}

/** Text that is a JSON number, as a whole: never "12px", "1,5", "0x10", " " or "". */
const NUMBER_TEXT = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/** The types a property's schema takes, its members' included. */
function typesTaken(schema: Record<string, unknown>): Set<string> {
  const types = new Set<string>();
  const own = Array.isArray(schema.type) ? schema.type : schema.type === undefined ? [] : [schema.type];
  for (const t of own) if (typeof t === 'string') types.add(t);
  const members = (schema.anyOf ?? schema.oneOf) as unknown;
  if (Array.isArray(members)) for (const m of members) if (isRecord(m)) for (const t of typesTaken(m)) types.add(t);
  if (Array.isArray(schema.enum) || schema.const !== undefined) types.add('string'); // a choice is matched, never read
  return types;
}

/**
 * `value` with each string that spells a number where the schema takes a number (or a whole
 * number, an integer) and takes no string, read as that number; and each "true" or "false"
 * where it takes a boolean and no string, read as that boolean. Nested objects and lists are
 * walked by their own schemas. A model that calls a page action by its own name, as a tool it
 * was not given, writes every value as text: Opus 5.5 sent `"boxLeft": "0.25"` (studio-api
 * #892, 2026-12-01), was refused, and made the same call again with numbers.
 */
export function scalarsFromText(schema: unknown, value: unknown, at = ''): { value: unknown; coerced: string[] } {
  const coerced: string[] = [];
  const walk = (s: unknown, v: unknown, path: string): unknown => {
    if (!isRecord(s)) return v;
    if (typeof v === 'string') {
      const types = typesTaken(s);
      if (types.has('string')) return v;
      const text = v.trim();
      if ((types.has('number') || types.has('integer')) && NUMBER_TEXT.test(text)) {
        const n = Number(text);
        if (Number.isFinite(n) && (types.has('number') || Number.isInteger(n))) {
          coerced.push(path);
          return n;
        }
      }
      if (types.has('boolean') && (text === 'true' || text === 'false')) {
        coerced.push(path);
        return text === 'true';
      }
      return v;
    }
    if (Array.isArray(v) && isRecord(s.items)) return v.map((item, i) => walk(s.items, item, `${path}/${i}`));
    if (isRecord(v) && isRecord(s.properties)) {
      const properties = s.properties as Record<string, unknown>;
      const out: Record<string, unknown> = { ...v };
      for (const key of Object.keys(v)) {
        if (key in properties) out[key] = walk(properties[key], v[key], path ? `${path}/${key}` : key);
      }
      return out;
    }
    return v;
  };
  return { value: walk(schema, value, at), coerced };
}

/**
 * `value` with each answer to a choice that names an option other than by its exact value
 * replaced by that option's value (`matchChoice`): its value or its title, ignoring case. A model
 * writes the name it read ("Hindi" for `hi`, "liftoff" for "Liftoff"), and was refused for it.
 * An answer several options share, ignoring case, is not guessed: `ambiguous` says which they are.
 */
export function namedChoices(
  schema: unknown,
  value: unknown,
  at = '',
): { value: unknown; named: string[]; ambiguous: string[] } {
  const named: string[] = [];
  const ambiguous: string[] = [];
  const walk = (s: unknown, v: unknown, path: string): unknown => {
    if (!isRecord(s) || v === undefined) return v;
    const options = choiceValues(s as JSONSchema);
    if (options && options.length > 0) {
      const match = matchChoice(options, v);
      if (match && 'value' in match) {
        if (!Object.is(match.value, v)) named.push(path || '(input)');
        return match.value;
      }
      if (match) ambiguous.push(`${path || '(input)'} ${JSON.stringify(v)} names ${match.ambiguous.length} options (${ambiguousChoiceText(match.ambiguous)}): give one's value`);
      return v;
    }
    if (Array.isArray(v) && isRecord(s.items)) return v.map((item, i) => walk(s.items, item, `${path}/${i}`));
    if (isRecord(v) && isRecord(s.properties)) {
      const properties = s.properties as Record<string, unknown>;
      const out: Record<string, unknown> = { ...v };
      for (const key of Object.keys(v)) if (key in properties) out[key] = walk(properties[key], v[key], `${path}/${key}`);
      return out;
    }
    const members = (s.anyOf ?? s.oneOf) as unknown;
    if (Array.isArray(members) && typeof v === 'string') {
      // A choice that may also be something else (left empty, a free value): its options are matched first.
      for (const member of members) {
        const memberOptions = isRecord(member) ? choiceValues(member as JSONSchema) : null;
        const match = memberOptions ? matchChoice(memberOptions, v) : null;
        if (match && 'value' in match) {
          if (!Object.is(match.value, v)) named.push(path || '(input)');
          return match.value;
        }
      }
    }
    return v;
  };
  return { value: walk(schema, value, at), named, ambiguous };
}

/**
 * Compile a validator for a tool's input schema.
 *
 * A schema that cannot be compiled yields a validator that rejects every call: a tool
 * whose input cannot be checked does not run.
 */
export function createToolInputValidator(
  inputSchema: Record<string, unknown> | undefined,
): ToolInputValidator {
  const schema: Record<string, unknown> = { ...(inputSchema ?? { type: 'object', properties: {} }) };
  for (const key of NON_VALIDATION_KEYS) delete schema[key];

  let validate: ValidateFunction;
  try {
    validate = ajv.compile(schema);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return () => ({ ok: false, errors: [`this tool's input schema is invalid (${reason})`] });
  }

  const required = new Set(
    Array.isArray(schema.required) ? (schema.required as unknown[]).map(String) : [],
  );

  const check = (input: unknown): ToolInputValidation => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, errors: ['(input) must be an object'] };
    }
    // Models often send null for an optional argument they mean to leave out.
    const value: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(input as Record<string, unknown>)) {
      if (entry === null && !required.has(key)) continue;
      value[key] = entry;
    }
    if (validate(value)) return { ok: true, value };
    // A choice answered by an option's name, or by its value in another case: the option's value.
    const choices = namedChoices(schema, value);
    if (choices.ambiguous.length > 0) return { ok: false, errors: choices.ambiguous };
    const named = choices.value as Record<string, unknown>;
    if (choices.named.length > 0 && validate(named)) return { ok: true, value: named };
    const errors = (validate.errors ?? []).map(describeError);
    // A list or an object sent as JSON text is read as what it spells, when that makes the input valid.
    const read = structuresFromText(named, isRecord(schema.properties) ? schema.properties : {});
    if (read.coerced.length > 0 && validate(read.value)) return { ok: true, value: read.value, coerced: read.coerced };
    // A number or a true/false sent as text is read as itself, when that makes the input valid.
    const scalars = scalarsFromText(schema, read.value);
    if (scalars.coerced.length > 0 && validate(scalars.value)) {
      return {
        ok: true,
        value: scalars.value as Record<string, unknown>,
        coerced: [...read.coerced, ...scalars.coerced],
        scalars: scalars.coerced,
      };
    }
    return { ok: false, errors };
  };

  return (input) => {
    if (typeof input !== 'string') return check(input);
    // The whole input as JSON text: read as the object it spells, when that object is valid input. Anything
    // else is refused as it arrived, so a string that only looks like JSON is never run.
    const read = objectFromText(input);
    const result = read ? check(read) : null;
    if (result?.ok) return { ...result, coerced: [INPUT_AS_TEXT, ...(result.coerced ?? [])] };
    return check(input);
  };
}
