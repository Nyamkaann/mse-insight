/**
 * JSON файлыг тогтвортой (key эрэмбэлсэн) хэлбэрээр, агуулга өөрчлөгдсөн үед л бичнэ.
 * `fetchedAt` зэрэг хувьсах meta талбарыг харьцуулалтаас хасна. Ингэснээр хоосон commit гарахгүй.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { ZodType } from 'zod';

const VOLATILE_KEYS = new Set(['fetchedAt']);

export function stableStringify(value: unknown, space = 2): string {
  return JSON.stringify(
    value,
    (_k, v: unknown) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        return Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        );
      }
      return v;
    },
    space,
  );
}

function stripVolatile(value: unknown): unknown {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter(([k]) => !VOLATILE_KEYS.has(k)),
    );
  }
  return value;
}

export function contentHash(value: unknown): string {
  return createHash('sha256')
    .update(stableStringify(stripVolatile(value), 0))
    .digest('hex');
}

export async function readJson<T>(path: string, schema?: ZodType<T>): Promise<T | null> {
  try {
    const raw = JSON.parse(await readFile(path, 'utf8')) as unknown;
    return schema ? schema.parse(raw) : (raw as T);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export interface WriteResult {
  path: string;
  changed: boolean;
}

/**
 * schema-аар шалгаад, өмнөхөөсөө өөр бол atomically бичнэ.
 * Schema-д таарахгүй бол алдаа шиднэ, хуучин файл хэвээр үлдэнэ.
 */
export async function writeJsonIfChanged<T>(
  path: string,
  data: T,
  schema: ZodType<T>,
): Promise<WriteResult> {
  const parsed = schema.parse(data);
  const previous = await readJson<unknown>(path).catch(() => null);
  if (previous !== null && contentHash(previous) === contentHash(parsed)) {
    return { path, changed: false };
  }
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, `${stableStringify(parsed)}\n`, 'utf8');
  await rename(tmp, path);
  return { path, changed: true };
}
