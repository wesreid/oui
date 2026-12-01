import { describe, expect, it } from 'vitest';
import { createToolInputValidator, INPUT_AS_TEXT } from '../tools/input-validation.js';

const speakSchema = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    voice_id: { type: 'string' },
    seed: { type: 'integer' },
  },
  required: ['text'],
  additionalProperties: false,
};

describe('createToolInputValidator', () => {
  const validate = createToolInputValidator(speakSchema);

  it('accepts input that matches the schema', () => {
    expect(validate({ text: 'hello', seed: 7 })).toEqual({
      ok: true,
      value: { text: 'hello', seed: 7 },
    });
  });

  it('rejects a missing required property', () => {
    expect(validate({ voice_id: 'v1' })).toEqual({
      ok: false,
      errors: ['(input) is missing required property "text"'],
    });
  });

  it('rejects a wrong type', () => {
    expect(validate({ text: 42 })).toEqual({ ok: false, errors: ['/text must be string'] });
  });

  it('rejects a property the schema does not declare', () => {
    expect(validate({ text: 'hello', accountId: 'someone-else' })).toEqual({
      ok: false,
      errors: ['(input) has a property this tool does not accept: "accountId"'],
    });
  });

  it('reports every error, not just the first', () => {
    const result = validate({ seed: 'seven', accountId: 'x' });
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors).toHaveLength(3);
  });

  it('allows undeclared properties when the schema does not forbid them', () => {
    const open = createToolInputValidator({ type: 'object', properties: { a: { type: 'string' } } });
    expect(open({ a: 'x', b: 'y' })).toEqual({ ok: true, value: { a: 'x', b: 'y' } });
  });

  it('drops null on an optional property, as if it were omitted', () => {
    expect(validate({ text: 'hello', voice_id: null })).toEqual({
      ok: true,
      value: { text: 'hello' },
    });
  });

  it('does not accept null for a required property', () => {
    expect(validate({ text: null }).ok).toBe(false);
  });

  it('ignores the SDK sideEffects flag, a foreign $schema draft and $id', () => {
    const withExtras = { ...speakSchema, sideEffects: false, $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'speak' };
    expect(createToolInputValidator(withExtras)({ text: 'hi' }).ok).toBe(true);
    // A second schema with the same $id must not collide.
    expect(createToolInputValidator(withExtras)({ text: 'hi' }).ok).toBe(true);
  });

  it('validates string formats', () => {
    const uri = createToolInputValidator({
      type: 'object',
      properties: { redirectUri: { type: 'string', format: 'uri' } },
    });
    expect(uri({ redirectUri: 'https://app.example.com/callback' }).ok).toBe(true);
    expect(uri({ redirectUri: 'not a uri' })).toEqual({
      ok: false,
      errors: ['/redirectUri must match format "uri"'],
    });
  });

  it('rejects input that is not an object', () => {
    expect(validate('text')).toEqual({ ok: false, errors: ['(input) must be an object'] });
    expect(validate(null)).toEqual({ ok: false, errors: ['(input) must be an object'] });
  });

  // Three calls of one session sent a list or an object as JSON text, and were refused.
  describe('a list or an object sent as JSON text', () => {
    const setProperties = createToolInputValidator({
      type: 'object',
      required: ['ids', 'values'],
      additionalProperties: false,
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
        values: { type: 'object', properties: { x: { type: 'number' } }, additionalProperties: false },
        fill: { oneOf: [{ type: 'object', properties: { kind: { const: 'solid' } } }, { type: 'array', items: { type: 'object' } }] },
        note: { type: 'string' },
        label: { type: ['string', 'array'] },
      },
    });

    it('is read as what it spells, and the validator says which properties were', () => {
      expect(setProperties({ ids: '["layer-1","layer-2"]', values: ' {"x": 120} ', fill: '{"kind":"solid"}' })).toEqual({
        ok: true,
        value: { ids: ['layer-1', 'layer-2'], values: { x: 120 }, fill: { kind: 'solid' } },
        coerced: ['ids', 'values', 'fill'],
      });
    });

    it('is still refused when what it spells is not valid either, with the error of the input as it was sent', () => {
      expect(setProperties({ ids: '[]', values: '{"x":1}' })).toEqual({
        ok: false,
        errors: ['/ids must be array', '/values must be object'],
      });
      expect(setProperties({ ids: '["a"', values: {} })).toEqual({ ok: false, errors: ['/ids must be array'] });
    });

    it('leaves a string alone where the schema takes a string, even one that spells a list', () => {
      expect(setProperties({ ids: ['a'], values: {}, note: '["not","a","list"]', label: '["x"]' })).toEqual({
        ok: true,
        value: { ids: ['a'], values: {}, note: '["not","a","list"]', label: '["x"]' },
      });
    });

    it('reports nothing coerced for input that was valid as sent', () => {
      const result = setProperties({ ids: ['a'], values: { x: 1 } });
      expect(result).toEqual({ ok: true, value: { ids: ['a'], values: { x: 1 } } });
    });
  });

  // Opus 5.5 called a page action by its own name with every value as text (studio-api #892, 2026-12-01).
  describe('a number or a true/false sent as text', () => {
    const share = { type: 'number', minimum: 0, maximum: 1 };
    const matte = createToolInputValidator({
      type: 'object',
      required: ['clipId'],
      additionalProperties: false,
      properties: {
        clipId: { type: 'string' },
        boxLeft: share,
        at: { type: 'number', minimum: 0 },
        frames: { type: 'integer' },
        cutout: { type: 'boolean' },
        points: {
          type: 'array',
          items: { type: 'object', properties: { x: share, y: share, background: { type: 'boolean' } }, required: ['x', 'y'] },
        },
        label: { type: ['string', 'number'] },
        size: { type: 'string', enum: ['2x', '4k'] },
      },
    });

    it('is read as the number or boolean it spells where the schema takes one and no string, and says which by path', () => {
      expect(
        matte({
          clipId: '12',
          boxLeft: ' 0.25 ',
          at: '2',
          frames: '120',
          cutout: 'false',
          points: [{ x: '0.1', y: 0.9, background: 'true' }],
        }),
      ).toEqual({
        ok: true,
        value: { clipId: '12', boxLeft: 0.25, at: 2, frames: 120, cutout: false, points: [{ x: 0.1, y: 0.9, background: true }] },
        coerced: ['boxLeft', 'at', 'frames', 'cutout', 'points/0/x', 'points/0/background'],
        scalars: ['boxLeft', 'at', 'frames', 'cutout', 'points/0/x', 'points/0/background'],
      });
    });

    it('never reads text where the schema takes a string, or text that is not a whole number for an integer', () => {
      expect(matte({ clipId: 'c', label: '3' })).toEqual({ ok: true, value: { clipId: 'c', label: '3' } });
      expect(matte({ clipId: 'c', size: '4k' })).toEqual({ ok: true, value: { clipId: 'c', size: '4k' } });
      expect(matte({ clipId: 'c', frames: '1.5' })).toEqual({ ok: false, errors: ['/frames must be integer'] });
    });

    it('is refused as it was sent when the text spells no number, or the number it spells is not valid', () => {
      for (const text of ['a quarter', '12px', '1,5', '0x10', '', ' ', '.5', 'NaN', 'Infinity']) {
        expect(matte({ clipId: 'c', boxLeft: text })).toEqual({ ok: false, errors: ['/boxLeft must be number'] });
      }
      expect(matte({ clipId: 'c', boxLeft: '1.5' })).toEqual({ ok: false, errors: ['/boxLeft must be number'] });
      expect(matte({ clipId: 'c', cutout: 'yes' })).toEqual({ ok: false, errors: ['/cutout must be boolean'] });
    });

    it('reads the numbers of a whole input sent as JSON text too', () => {
      expect(matte('{"clipId":"c","boxLeft":"0.5"}')).toEqual({
        ok: true,
        value: { clipId: 'c', boxLeft: 0.5 },
        coerced: [INPUT_AS_TEXT, 'boxLeft'],
        scalars: ['boxLeft'],
      });
    });
  });

  // Haiku 5.5 sent a page action's whole input as JSON text through ui_act (api train 6, 2026-11-25), was
  // refused, and made the same call again with the object: one model call of about 25k tokens.
  describe('the whole input sent as JSON text', () => {
    const prompt = createToolInputValidator({
      type: 'object',
      required: ['item', 'value'],
      additionalProperties: false,
      properties: { item: { type: 'string', enum: ['style', 'lyrics'] }, value: { type: 'string' } },
    });

    it('is read as the object it spells when that object is valid input, and says the whole input was', () => {
      expect(prompt(' {"item":"lyrics","value":"[Verse]\\nThe harbour wakes"} ')).toEqual({
        ok: true,
        value: { item: 'lyrics', value: '[Verse]\nThe harbour wakes' },
        coerced: [INPUT_AS_TEXT],
      });
    });

    it('is refused as it was sent when what it spells is not valid input, or is not an object', () => {
      expect(prompt('{"item":"chorus","value":"La"}')).toEqual({ ok: false, errors: ['(input) must be an object'] });
      expect(prompt('{"item":"lyrics"')).toEqual({ ok: false, errors: ['(input) must be an object'] });
      expect(prompt('["lyrics","La"]')).toEqual({ ok: false, errors: ['(input) must be an object'] });
      expect(prompt('lyrics: La')).toEqual({ ok: false, errors: ['(input) must be an object'] });
    });

    it('names its own lists and objects read from text too', () => {
      const nested = createToolInputValidator({
        type: 'object',
        properties: { ids: { type: 'array', items: { type: 'string' } } },
        required: ['ids'],
      });
      expect(nested('{"ids":"[\\"a\\"]"}')).toEqual({ ok: true, value: { ids: ['a'] }, coerced: [INPUT_AS_TEXT, 'ids'] });
    });

    it('never reads a property that takes a string, even when its text spells an object', () => {
      expect(prompt({ item: 'lyrics', value: '{"verse":"La"}' })).toEqual({
        ok: true,
        value: { item: 'lyrics', value: '{"verse":"La"}' },
      });
      expect(prompt(JSON.stringify({ item: 'lyrics', value: '{"verse":"La"}' }))).toEqual({
        ok: true,
        value: { item: 'lyrics', value: '{"verse":"La"}' },
        coerced: [INPUT_AS_TEXT],
      });
    });
  });

  it('fails closed when the schema itself cannot be compiled', () => {
    const broken = createToolInputValidator({ type: 'object', properties: { a: { type: 'not-a-type' } } });
    const result = broken({ a: 'x' });
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.errors[0]).toMatch(/^this tool's input schema is invalid/);
  });
});

describe('a choice answered by name (OUI spec §4.3)', () => {
  const languages = Array.from({ length: 646 }, (_, i) => ({ value: `l${i}`, title: `Language ${i}` }));
  languages[400] = { value: 'hi', title: 'Hindi' };
  const schema = {
    type: 'object',
    properties: {
      value: {
        type: 'string',
        enum: languages.map((l) => l.value),
        'x-enum-titles': languages.map((l) => l.title),
      },
      tags: { type: 'array', items: { type: 'string', enum: ['Draft', 'Final'] } },
    },
    additionalProperties: false,
  };
  const validate = createToolInputValidator(schema);

  it('takes an option past the first twenty by its title, as its value', () => {
    expect(validate({ value: 'Hindi' })).toEqual({ ok: true, value: { value: 'hi' } });
    expect(validate({ value: 'HI' })).toEqual({ ok: true, value: { value: 'hi' } });
  });

  it('takes a value in another case, in a list too', () => {
    expect(validate({ tags: ['draft', 'FINAL'] })).toEqual({ ok: true, value: { tags: ['Draft', 'Final'] } });
  });

  it('refuses a name several options share, naming them, and an answer no option names', () => {
    const shared = createToolInputValidator({
      type: 'object',
      properties: { value: { type: 'string', enum: ['b1', 'b2'], 'x-enum-titles': ['Liftoff', 'LIFTOFF'] } },
    });
    const refused = shared({ value: 'liftoff' });
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.errors.join(' ')).toContain('b1 = Liftoff; b2 = LIFTOFF');
    expect(validate({ value: 'Klingon' }).ok).toBe(false);
  });

  it('leaves an exact value as it is', () => {
    expect(validate({ value: 'l3' })).toEqual({ ok: true, value: { value: 'l3' } });
  });
});
