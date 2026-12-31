/**
 * The approval args hash: SHA-256 over the RFC 8785 (JCS) canonical JSON of a
 * request's params. The agent runtime, the approval store and this runtime
 * compute it identically, and the published vectors hold every implementation
 * to it. The vectors were computed independently of this code (`provenance`).
 */
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { argsHash, canonicalJson, provideSha256 } from '../../src/spec/approval.js';

interface VectorFile {
  vectors: Array<{ name: string; json: string; canonical: string; sha256: string }>;
  invalid: Array<{ name: string; json: string }>;
}
const file = JSON.parse(readFileSync(new URL('../../spec/approval-vectors.json', import.meta.url), 'utf8')) as VectorFile;

describe('the published vectors', () => {
  it('cover key order, Unicode, numbers, nested arrays and empty objects', () => {
    const names = file.vectors.map(v => v.name).join(' | ');
    for (const topic of ['key order', 'Unicode', 'numbers', 'nested arrays', 'empty object']) expect(names).toContain(topic);
  });

  it.each(file.vectors.map(v => [v.name, v] as const))('%s', async (_name, v) => {
    expect(canonicalJson(JSON.parse(v.json))).toBe(v.canonical);
    expect(await argsHash(JSON.parse(v.json))).toBe(v.sha256);
  });

  it.each(file.invalid.map(v => [v.name, v.json] as const))('refuses %s', async (_name, json) => {
    expect(() => canonicalJson(JSON.parse(json))).toThrow(/not I-JSON/);
    await expect(argsHash(JSON.parse(json))).rejects.toThrow();
  });

  it('refuses what JSON cannot carry, and leaves out undefined members as the wire does', () => {
    for (const bad of [NaN, Infinity, 10n, () => 1, new Date(0), [undefined]]) expect(() => canonicalJson({ v: bad })).toThrow();
    expect(canonicalJson({ b: 1, a: undefined })).toBe('{"b":1}');
  });
});

describe('a runtime without WebCrypto', () => {
  const nodeSha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest();
  afterEach(() => {
    provideSha256(null);
    vi.unstubAllGlobals();
  });

  it.each([
    ['a Uint8Array', (bytes: Uint8Array) => new Uint8Array(nodeSha256(bytes))],
    ['an ArrayBuffer, later', async (bytes: Uint8Array) => new Uint8Array(nodeSha256(bytes)).buffer],
  ] as const)('hashes every vector with a provided SHA-256 that answers with %s', async (_name, digest) => {
    vi.stubGlobal('crypto', undefined);
    const asked = vi.fn(digest);
    provideSha256(asked);
    for (const v of file.vectors) expect(await argsHash(JSON.parse(v.json))).toBe(v.sha256);
    expect(asked).toHaveBeenCalledTimes(file.vectors.length);
  });

  it('refuses a digest that is not 32 bytes', async () => {
    vi.stubGlobal('crypto', undefined);
    provideSha256(() => new Uint8Array(20));
    await expect(argsHash({})).rejects.toThrow(/20 bytes, not 32/);
  });

  it('is not asked where WebCrypto exists', async () => {
    vi.stubGlobal('crypto', webcrypto); // Node 18 has it only on node:crypto
    const asked = vi.fn(() => new Uint8Array(32));
    provideSha256(asked);
    expect(await argsHash({})).toBe(nodeSha256(new TextEncoder().encode('{}')).toString('hex'));
    expect(asked).not.toHaveBeenCalled();
  });
});
