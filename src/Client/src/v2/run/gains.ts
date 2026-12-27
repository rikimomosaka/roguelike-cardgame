// src/Client/src/v2/run/gains.ts
// イベントで、レリックやポーションが増えた・減った事を、前後のランを比べて見つける（サーバーの返事には、何が起きたかの一覧が無い）。
import type { PackItem, RunStateDto } from '../../api/types'

export type Gain = { kind: 'relic' | 'potion'; id: string; lost: boolean }

/** 同じ物が何個あっても、1 個ずつ数えて比べる。 */
function compare(before: readonly string[], after: readonly string[]) {
  const lost = [...before]
  const gained = after.filter(id => {
    const at = lost.indexOf(id)
    if (at < 0) return true
    lost.splice(at, 1)
    return false
  })
  return { gained, lost }
}

/** 廃棄欄に届いたイベント品はまだ見送れる。既存品は整理で外に出していても数える。 */
const bottles = (items: readonly PackItem[]) => items.filter(item => !item.card && item.origin === 'Stored').map(item => item.definitionId)

/** 見せる順: 失ったレリック → 手に入れたレリック → 手に入れたポーション → 失ったポーション。 */
export function inferGains(before: RunStateDto, after: RunStateDto): Gain[] {
  const relics = compare(before.relics, after.relics)
  const potions = compare(bottles(before.backpack.items), bottles(after.backpack.items))
  const list = (kind: Gain['kind'], ids: readonly string[], lost: boolean): Gain[] => ids.map(id => ({ kind, id, lost }))
  return [
    ...list('relic', relics.lost, true),
    ...list('relic', relics.gained, false),
    ...list('potion', potions.gained, false),
    // ポーションが別の物に替わった（強化された）時は、替わった後の物だけを見せる。
    ...(potions.gained.length ? [] : list('potion', potions.lost, true)),
  ]
}
