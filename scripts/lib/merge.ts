/** Түүхэн цувааг түлхүүрээр нэгтгэх: шинэ утга хуучныг дарна, эрэмбэлэгдэнэ */
export function mergeByKey<T>(
  existing: readonly T[],
  incoming: readonly T[],
  key: (item: T) => string,
): T[] {
  const map = new Map<string, T>();
  for (const item of existing) map.set(key(item), item);
  for (const item of incoming) map.set(key(item), item);
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
}
