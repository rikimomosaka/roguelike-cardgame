import type { PotionCatalog } from '../api/catalog'
import type { CardRarity } from './Card'
import { rarityCodeFromNumber } from './rarity'
import { withItemKeyword } from './cardDisplay'
import type { TooltipContent } from './Tooltip'

/**
 * ポーションの説明（ホルダーでカーソルを合わせた時・ドラッグ中に出すもの）。
 * 名前・レア度・効果文。1 ターンの使用回数があれば (使った数/上限) に置き換える。
 */
export function potionTooltipContent(
  potionId: string,
  catalog: PotionCatalog | null | undefined,
  usesThisTurn = 0,
  brewed = false,
  shape = catalog?.[potionId]?.shape,
): TooltipContent | null {
  if (!potionId) return null
  const entry = catalog?.[potionId]
  const usageLimit = entry?.usesPerTurn ?? 0
  const name = entry?.name ?? potionId
  const desc = entry?.description?.replace(
    `(0/${usageLimit})`,
    `(${Math.min(Math.max(0, usesThisTurn), usageLimit)}/${usageLimit})`,
  ) ?? '—'
  const rarity: CardRarity | undefined =
    entry !== undefined ? rarityCodeFromNumber(entry.rarity) : undefined
  return { name, rarity, shape, desc: brewed ? withItemKeyword(desc, 'brewed') : desc }
}
