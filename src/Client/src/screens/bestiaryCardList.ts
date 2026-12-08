import type { CardCatalog, CardCatalogEntry } from '../api/catalog'

/**
 * 図鑑のカード一覧に並べるカードの決まり（2026-12-05）。
 *
 * - 敵専用のカードは並べない（モンスターの画面の「カードを確認」で見られる）。
 * - 「攻撃の基本」「防御の基本」は全クラス共通のユニバーサルのカード（2026-12-05 に、クラスごとの 4 枚を 1 枚ずつにまとめた）。
 *   絵は遊ぶキャラごとに違うので、図鑑では歌言つかさ版で出す。古い記録に残った前の ID（striker_basic_attack など）も同じ 1 枚にまとめる。
 * - 基本カード（初期デッキ用）は、チェックを入れた時だけ並べる。
 * - 通常のランの報酬に出ないカード（イベント限定・入手方法の無いカード・カース）は「プール外」。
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

/** プール外（通常のランの報酬に出ず、初期デッキ用でもない）か。イベント限定・入手方法の無いカード・カースが入る。
 *  レジェンダリー（Legend。ボス報酬に低い確率で出る）はプール外にせず、所属のクラスの中に並べる。 */
export function isUnpooledCard(entry: CardCatalogEntry | undefined): boolean {
  if (!entry) return true
  const kinds = entry.poolKinds ?? []
  return !kinds.includes('Reward') && !kinds.includes('Basic') && !kinds.includes('Legend')
}

// ---- キャラクターごとのカードプール（2026-12-06〜） ----
// そのキャラで遊ぶ時に報酬・商人に出るクラスのカード = 汎用 + 登場済みの同じクラスのキャラの共有 + 自分の専用。
// 決まりは docs/current-card-code-spec.md §2（管理番号の 3 文字目: W 汎用 / K 共有 / P 専用 / D 初期デッキ）。

const CHARACTER_CLASSES = ['Striker', 'Guardian', 'Tactician', 'Enhancer'] as const
type PoolCharacterClass = (typeof CHARACTER_CLASSES)[number]

/**
 * クラスの絞り込みが「クラス 1 つだけ」または「クラス 1 つ + ユニバーサル」の時、そのクラスを返す。
 * それ以外（全て・2 クラス以上・プール外を含む・クラス無し）は null。
 */
export function singlePoolClass(selected: ReadonlySet<string>): PoolCharacterClass | null {
  const classes = CHARACTER_CLASSES.filter(value => selected.has(value))
  if (classes.length !== 1) return null
  for (const value of selected) {
    if (value !== classes[0] && value !== 'Universal') return null
  }
  return classes[0]
}

/**
 * 管理番号の頭 2 文字（クラス + キャラ番号。例 S3）→ そのキャラの ID。
 * 共有のカードは誰の物かを自分では持っていないので、同じ頭 2 文字の専用・初期デッキのカード（取得できるキャラが 1 人）から読む。
 */
export function cardCodeOwners(catalog: CardCatalog | null | undefined): Map<string, string> {
  const owners = new Map<string, string>()
  for (const entry of Object.values(catalog ?? {})) {
    const code = entry.code
    const eligible = entry.eligibleCharacterIds ?? []
    if (!code || code.length < 3 || eligible.length !== 1) continue
    if (code[2] !== 'P' && code[2] !== 'D') continue
    if (!owners.has(code.slice(0, 2))) owners.set(code.slice(0, 2), eligible[0])
  }
  return owners
}

/**
 * そのキャラで遊ぶ時のプールに入るカードか（クラスの絞り込みを通った後に掛ける）。
 *  - ほかのキャラの専用・初期デッキ（取得できるキャラが決まっていて、そのキャラが入っていない）は外す。
 *  - 共有は、持ち主のキャラが登場済み（releasedCharacterIds）の時だけ入れる。持ち主が分からない共有も外す。
 *  - ユニバーサルと、クラスの汎用はそのまま入る。
 */
export function isInCharacterPool(
  entry: Pick<CardCatalogEntry, 'code' | 'poolClass' | 'eligibleCharacterIds'> | undefined,
  characterId: string,
  owners: ReadonlyMap<string, string>,
  releasedCharacterIds: ReadonlySet<string>,
): boolean {
  if (!entry || entry.poolClass === 'Universal') return true
  const eligible = entry.eligibleCharacterIds ?? []
  if (eligible.length > 0) return eligible.includes(characterId)
  const code = entry.code
  if (code && code.length >= 3 && code[2] === 'K') {
    const owner = owners.get(code.slice(0, 2))
    return owner !== undefined && releasedCharacterIds.has(owner)
  }
  return true
}
