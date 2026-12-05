import type { CardCatalog, CardCatalogEntry } from '../api/catalog'

/**
 * 図鑑のカード一覧に並べるカードの決まり（2026-12-05）。
 *
 * - 敵専用のカードは並べない（モンスターの画面の「カードを確認」で見られる）。
 * - 「攻撃の基本」「防御の基本」は全クラス共通のユニバーサルのカード（2026-12-05 に、クラスごとの 4 枚を 1 枚ずつにまとめた）。
 *   絵は遊ぶキャラごとに違うので、図鑑では歌言つかさ版で出す。古い記録に残った前の ID（striker_basic_attack など）も同じ 1 枚にまとめる。
 * - 基本カード（初期デッキ用）は、チェックを入れた時だけ並べる。
 * - 通常のランの報酬に出ないカード（イベント限定・入手方法の無いカード・呪い）は「プール外」。
 */

/** まとめて出す基本カードの絵に使うキャラ（チュートリアルの案内役）。 */
export const SHARED_BASIC_ART_HERO = 'tutorial_tsukasa'

const SHARED_BASIC_PATTERN = /^[a-z]+_basic_(attack|defense)$/
/** まとめた 1 枚として出すカード（今のカードの ID）。 */
const sharedBasicRepresentative = (kind: string) => `universal_basic_${kind}`

/** 全クラス共通の基本カード（攻撃の基本・防御の基本）なら種類を返す。 */
export function sharedBasicKind(cardId: string): 'attack' | 'defense' | null {
  const match = SHARED_BASIC_PATTERN.exec(cardId)
  return match ? (match[1] as 'attack' | 'defense') : null
}

export type BestiaryCardEntry = {
  /** 一覧に出すカードの ID。 */
  id: string
  /** この 1 枚にまとめたカードの ID（まとめていなければ自分だけ）。どれかを発見していれば発見済み。 */
  memberIds: string[]
  /** 全クラス共通の基本カードをまとめた 1 枚か。 */
  sharedBasic: boolean
}

/**
 * 図鑑に並べるカード。敵専用を除き、全クラス共通の基本カードを 1 枚にまとめる。
 * カタログがまだ無い時（null）は、敵専用かどうかを ID の頭（enemy_）だけで見る。
 */
export function bestiaryCardEntries(allIds: readonly string[], catalog: CardCatalog | null): BestiaryCardEntry[] {
  const entries: BestiaryCardEntry[] = []
  const shared = new Map<string, BestiaryCardEntry>()
  for (const id of allIds) {
    if (id.startsWith('enemy_') || catalog?.[id]?.poolClass === 'Enemy') continue
    const kind = sharedBasicKind(id)
    if (kind === null) {
      entries.push({ id, memberIds: [id], sharedBasic: false })
      continue
    }
    const existing = shared.get(kind)
    if (existing) {
      existing.memberIds.push(id)
      if (id === sharedBasicRepresentative(kind)) existing.id = id
      continue
    }
    const entry: BestiaryCardEntry = { id, memberIds: [id], sharedBasic: true }
    shared.set(kind, entry)
    entries.push(entry)
  }
  return entries
}

/** 基本カード（初期デッキ用）か。 */
export function isBasicCard(entry: CardCatalogEntry | undefined): boolean {
  return entry?.poolKinds?.includes('Basic') ?? false
}

/** プール外（通常のランの報酬に出ず、初期デッキ用でもない）か。イベント限定・入手方法の無いカード・呪いが入る。 */
export function isUnpooledCard(entry: CardCatalogEntry | undefined): boolean {
  if (!entry) return true
  const kinds = entry.poolKinds ?? []
  return !kinds.includes('Reward') && !kinds.includes('Basic')
}
