// src/Client/src/v2/run/steady.ts
// 見せ方だけに使う、いつも同じ答えのくじ。同じ名前からは、何度引いても同じ数が出る（開き直しても、見た目が替わらない）。
// ゲームの乱数とは関係が無い。中身（カード・報酬・順番）を決めるのには使わない。

/** 名前から、0 以上 1 未満の数を引く。 */
export function steady(name: string): number {
  let hash = 2166136261
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619)
  // 1 字違いの名前でも、ばらばらの数になるように混ぜる。
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507)
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909)
  return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32
}

/** 重みの表から 1 つ選ぶ。重みが 0 の物は選ばない。 */
export function steadyPick<T extends string>(name: string, odds: Readonly<Record<T, number>>): T {
  const entries = (Object.entries(odds) as [T, number][]).filter(([, weight]) => weight > 0)
  let left = steady(name) * entries.reduce((sum, [, weight]) => sum + weight, 0)
  for (const [key, weight] of entries) {
    left -= weight
    if (left < 0) return key
  }
  return entries[entries.length - 1][0]
}
