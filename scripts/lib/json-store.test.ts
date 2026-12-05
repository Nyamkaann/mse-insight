import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { contentHash, readJson, stableStringify, writeJsonIfChanged } from './json-store';
import { mergeByKey } from './merge';

const schema = z.object({ fetchedAt: z.string(), items: z.array(z.number()) });
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mse-store-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('stableStringify / contentHash', () => {
  it('sorts keys and ignores fetchedAt for hashing', () => {
    expect(stableStringify({ b: 1, a: { d: 1, c: 2 } }, 0)).toBe('{"a":{"c":2,"d":1},"b":1}');
    expect(contentHash({ fetchedAt: '1', items: [1] })).toBe(
      contentHash({ items: [1], fetchedAt: '2' }),
    );
    expect(contentHash({ items: [1] })).not.toBe(contentHash({ items: [2] }));
  });
});

describe('writeJsonIfChanged', () => {
  it('writes only when content changes', async () => {
    const p = join(dir, 'nested', 'x.json');
    expect((await writeJsonIfChanged(p, { fetchedAt: 't1', items: [1] }, schema)).changed).toBe(
      true,
    );
    expect((await writeJsonIfChanged(p, { fetchedAt: 't2', items: [1] }, schema)).changed).toBe(
      false,
    );
    expect(JSON.parse(await readFile(p, 'utf8'))).toEqual({ fetchedAt: 't1', items: [1] });
    expect((await writeJsonIfChanged(p, { fetchedAt: 't3', items: [1, 2] }, schema)).changed).toBe(
      true,
    );
    expect(await readJson(p, schema)).toEqual({ fetchedAt: 't3', items: [1, 2] });
  });

  it('keeps the old file when validation fails', async () => {
    const p = join(dir, 'x.json');
    await writeJsonIfChanged(p, { fetchedAt: 't1', items: [1] }, schema);
    await expect(
      writeJsonIfChanged(p, { fetchedAt: 't2', items: ['bad'] } as never, schema),
    ).rejects.toThrow();
    expect(await readJson(p, schema)).toEqual({ fetchedAt: 't1', items: [1] });
  });

  it('returns null for missing files', async () => {
    expect(await readJson(join(dir, 'none.json'))).toBeNull();
  });
});

describe('mergeByKey', () => {
  it('upserts and sorts by key', () => {
    const merged = mergeByKey(
      [
        { d: '2026-01-02', v: 1 },
        { d: '2026-01-01', v: 1 },
      ],
      [
        { d: '2026-01-02', v: 2 },
        { d: '2026-01-03', v: 3 },
      ],
      (x) => x.d,
    );
    expect(merged).toEqual([
      { d: '2026-01-01', v: 1 },
      { d: '2026-01-02', v: 2 },
      { d: '2026-01-03', v: 3 },
    ]);
  });
});
