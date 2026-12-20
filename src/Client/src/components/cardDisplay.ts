import type { CardCatalog, CardPoolClass } from '../api/catalog'
import type { CardRarity, CardType } from './Card'
import { rarityCodeFromNumber } from './rarity'

export type CardDisplay = {
  name: string
  cost: number | string
  type: CardType
  rarity: CardRarity
  poolClass: CardPoolClass | null
  description: string
  upgradedDescription: string | null
}

const TYPE_MAP: Record<string, CardType> = {
  attack: 'attack',
  skill: 'skill',
  power: 'power',
  curse: 'curse',
  status: 'status',
  unit: 'unit',
}

/** デッキのカード個体の説明文（刻印されたカードだけサーバーが付ける）。 */
export type CardInstanceText = {
  description?: string | null
  upgradedDescription?: string | null
}

// 戦闘外のカタログと旧形式の説明には、個体の「消耗」がまだ含まれていない。
// 伏策や乗勢など、キーワードから始まる本文は見出しに含めない。
export function withConsumableKeyword(text: string): string {
  return withItemKeyword(text, 'consumable')
}

export function withItemKeyword(text: string, keyword: 'consumable' | 'brewed'): string {
  const marker = `[K:${keyword}]`
  if (text.includes(marker)) return text
  const lines = text ? text.split(/\r?\n|\\n/) : []
  const index = /^(?:ターン中|1ターンに)\d+度だけ使用可能/.test(lines[0] ?? '') ? 1 : 0
  if (/^\[K:[^\]]+\](?:\/\[K:[^\]]+\])*$/.test(lines[index] ?? '')) lines[index] += '/' + marker
  else lines.splice(index, 0, marker)
  return lines.join('\n')
}

/** 削除したカード（2026-12-02）。昔の履歴・図鑑に ID が残っていても、名前で出す。 */
const RETIRED_CARD_NAMES: Readonly<Record<string, string>> = { strike: 'ストライク', defend: '防御' }

export function cardDisplay(
  id: string,
  catalog: CardCatalog | null,
  nameFallback?: string,
  instance?: CardInstanceText,
): CardDisplay {
  const entry = catalog?.[id]
  if (!entry) {
    return {
      name: nameFallback ?? RETIRED_CARD_NAMES[id] ?? id,
      cost: 1,
      type: 'skill',
      rarity: 'c',
      poolClass: null,
      description: '',
      upgradedDescription: null,
    }
  }
  return {
    name: entry.displayName ?? entry.name,
    // コストの無いカード（使用できないカースなど）は X と表示する（戦闘中の表示と同じ）。
    cost: entry.cost ?? 'X',
    type: TYPE_MAP[entry.cardType.toLowerCase()] ?? 'skill',
    rarity: rarityCodeFromNumber(entry.rarity),
    poolClass: entry.poolClass ?? null,
    // 刻印されたカードは、刻印込みの説明文を使う。
    description: instance?.description ?? entry.description ?? '',
    upgradedDescription: instance?.upgradedDescription ?? entry.upgradedDescription ?? null,
  }
}
