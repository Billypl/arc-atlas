// Mapy z listą pod kluczem.

export function push<K, V>(lists: Map<K, V[]>, key: K, value: V): void {
  const list = lists.get(key);
  if (list) list.push(value);
  else lists.set(key, [value]);
}

/** Wiersze pogrupowane po kluczu, w kolejności pojawiania się. */
export function groupBy<K, V>(rows: readonly V[], keyOf: (row: V) => K): Map<K, V[]> {
  const groups = new Map<K, V[]>();
  for (const row of rows) push(groups, keyOf(row), row);
  return groups;
}
