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
