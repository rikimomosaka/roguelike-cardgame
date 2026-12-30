import { apiRequest } from './client'
import {
  EMPTY_SUMMON_CATALOG, withSummonCards, type SummonCardCatalog, type SummonCardInfo,
} from './summonCards'
import type {
  CharacterCatalogEntryDto,
  EnemyCatalogEntryDto,
  UnitCatalogEntryDto,
} from './types'

export type CardCatalogEntry = {
  id: string
  name: string
  displayName: string | null
  rarity: number
  cardType: string
  cost: number | null
  upgradedCost: number | null
  upgradable: boolean
  description: string
  upgradedDescription: string | null
  comboGaugeCost?: number
  usesPerTurn?: number
  upgradedUsesPerTurn?: number | null
  /** Added by the pool-aware catalog; optional keeps cached/legacy fixtures readable. */
  poolKinds?: CardPoolKind[]
  poolClass?: CardPoolClass | null
  eligibleCharacterIds?: string[]
  /** ランの間デッキから削除・変化されない（キーワード「固着」のカードと、サモンカード）。 */
  permanent?: boolean
  /** 管理番号（例 SXWCA01）。 */
  code?: string | null
  /** サモンカードだけ: 呼ぶ相手（絵と HP の表示に使う）。 */
  summon?: SummonCardInfo
}

export type CharacterClass = 'Striker' | 'Guardian' | 'Tactician' | 'Enhancer'
export type CardPoolClass = 'Universal' | CharacterClass | 'Enemy'
export type CardPoolKind = 'Basic' | 'Reward' | 'Legend'

export type PotionCatalogEntry = {
  id: string
  name: string
  rarity: number
  usableOutsideBattle: boolean
  shape?: string
  isPotion?: boolean
  description: string
  usesPerTurn?: number
  /** 対象を選んで使うポーションの側。対象を取らなければ null。 */
  targetSide?: 'Enemy' | 'Ally' | 'Either' | null
  /** 戦技・奥義の「試薬」として作られる専用薬だけ、その並び（1 から）。それ以外・古いサーバーでは無い（components/reagents.ts）。 */
  reagentOrder?: number | null
}

export type CardCatalog = Record<string, CardCatalogEntry>
export type PotionCatalog = Record<string, PotionCatalogEntry>

let cardCache: Promise<CardCatalog> | null = null
let potionCache: Promise<PotionCatalog> | null = null

let summonCache: Promise<SummonCardCatalog> | null = null

/** サモンカードを組み立てる材料。取れなかった時は空（サモンカードが名前の無いカードになるだけで、ほかは動く）。 */
export function getSummonCardCatalog(): Promise<SummonCardCatalog> {
  if (summonCache === null) {
    const request = apiRequest<SummonCardCatalog>('GET', '/catalog/summon-cards')
      .then(meta => {
        if (meta && meta.sources && meta.bonuses) return meta
        summonCache = null
        return EMPTY_SUMMON_CATALOG
      })
      .catch(() => {
        // 取れなかった時は覚えない（次に引かれた時に取り直す）。
        summonCache = null
        return EMPTY_SUMMON_CATALOG
      })
    summonCache = request
  }
  return summonCache
}

/**
 * カードの一覧。サモンカード（中身を ID に持つカード。api/summonCards.ts）は一覧には並ばないが、
 * ID で引けばその場で 1 枚にして返す。
 */
export function getCardCatalog(): Promise<CardCatalog> {
  if (cardCache === null) {
    cardCache = Promise.all([
      apiRequest<CardCatalog>('GET', '/catalog/cards'),
      getSummonCardCatalog(),
    ]).then(([cards, summons]) => withSummonCards(cards, summons)).catch((err) => {
      cardCache = null
      throw err
    })
  }
  return cardCache
}

export function getPotionCatalog(): Promise<PotionCatalog> {
  if (potionCache === null) {
    potionCache = apiRequest<PotionCatalog>('GET', '/catalog/potions').catch(
      (err) => {
        potionCache = null
        throw err
      },
    )
  }
  return potionCache
}

/** カードカタログを取り直した時に呼ぶ購読者（useCardCatalog が描き直すため）。 */
const cardCatalogListeners = new Set<(catalog: CardCatalog) => void>()

export function subscribeCardCatalog(listener: (catalog: CardCatalog) => void): () => void {
  cardCatalogListeners.add(listener)
  return () => { cardCatalogListeners.delete(listener) }
}

/** カードカタログを取り直す（ページを開いた後にサーバーでカードが増えた時）。 */
export function refreshCardCatalog(): Promise<CardCatalog> {
  cardCache = null
  const next = getCardCatalog()
  next.then(catalog => cardCatalogListeners.forEach(listener => listener(catalog))).catch(() => {})
  return next
}

const refreshedForMissingIds = new Set<string>()

/**
 * カード ID の表示名。カタログの取得を待ち、ID が無ければ一度だけ取り直す。それでも無ければ ID を返す。
 */
export async function resolveCardName(cardId: string): Promise<string> {
  try {
    let catalog = await getCardCatalog()
    if (!catalog[cardId] && !refreshedForMissingIds.has(cardId)) {
      refreshedForMissingIds.add(cardId)
      catalog = await refreshCardCatalog()
    }
    const entry = catalog[cardId]
    return entry?.displayName ?? entry?.name ?? cardId
  } catch {
    return cardId
  }
}

/** 表示するカードのうちカタログに無いものがあれば、一度だけカタログを取り直す（同じ ID では繰り返さない）。 */
export function refreshCardCatalogIfMissing(catalog: CardCatalog | null, cardIds: readonly string[]): void {
  if (!catalog) return
  const missing = cardIds.filter(id => !catalog[id] && !refreshedForMissingIds.has(id))
  if (missing.length === 0) return
  missing.forEach(id => refreshedForMissingIds.add(id))
  void refreshCardCatalog().catch(() => {})
}

export function resetCardCatalogCacheForTests(): void {
  cardCache = null
  refreshedForMissingIds.clear()
}

export function resetPotionCatalogCacheForTests(): void {
  potionCache = null
}

/**
 * Phase 10.5.L1.5: trigger フィールド廃止。発動タイミングは effects[].trigger で
 * per-effect 管理されるため catalog DTO に冗長に含めない。
 *
 * Phase 10.5.M6.3: tooltip 層別レイアウト用に effectText / flavor を分離。
 * description は combined のまま (既存利用箇所の後方互換)。
 */
export type RelicCatalogEntry = {
  id: string
  name: string
  description: string
  effectText: string
  flavor: string
  rarity: string
}

export type EventChoiceCatalogEntry = {
  label: string
  conditionSummary: string | null
  effectSummaries: string[]
}

export type EventCatalogEntry = {
  id: string
  name: string
  description: string
  choices: EventChoiceCatalogEntry[]
}

export type RelicCatalog = Record<string, RelicCatalogEntry>
export type EventCatalog = Record<string, EventCatalogEntry>

let relicCache: Promise<RelicCatalog> | null = null
let eventCache: Promise<EventCatalog> | null = null

export function getRelicCatalog(): Promise<RelicCatalog> {
  if (relicCache === null) {
    relicCache = apiRequest<RelicCatalogEntry[]>('GET', '/catalog/relics')
      .then((list) => Object.fromEntries(list.map((r) => [r.id, r])))
      .catch((err) => {
        relicCache = null
        throw err
      })
  }
  return relicCache
}

export function getEventCatalog(): Promise<EventCatalog> {
  if (eventCache === null) {
    eventCache = apiRequest<EventCatalogEntry[]>('GET', '/catalog/events')
      .then((list) => Object.fromEntries(list.map((e) => [e.id, e])))
      .catch((err) => {
        eventCache = null
        throw err
      })
  }
  return eventCache
}

export function resetRelicCatalogCacheForTests(): void {
  relicCache = null
}

export function resetEventCatalogCacheForTests(): void {
  eventCache = null
}

// ===== Phase 10.3-MVP: Enemy / Unit catalogs =====

export type EnemyCatalog = Record<string, EnemyCatalogEntryDto>
export type UnitCatalog = Record<string, UnitCatalogEntryDto>

export type CharacterCatalog = Record<string, CharacterCatalogEntryDto>

/**
 * 一度取ったカタログを使い回す。カード 1 枚ごと・ツールチップごとにフックが呼ばれるので、
 * キャッシュが無いと戦闘に入るだけで同じ一覧を十数回取りに行ってしまう。
 * 失敗した時は覚えないので、次の呼び出しで取り直す。
 */
type CatalogCache<T> = {
  get: () => Promise<T>
  /** 取得済みならその値（フックが最初の描画から使えるように）。まだなら null。 */
  peek: () => T | null
  reset: () => void
}

function cachedCatalog<T>(path: string): CatalogCache<T> {
  let pending: Promise<T> | null = null
  let resolved: T | null = null
  return {
    get: () => {
      if (pending === null) {
        const request = apiRequest<T>('GET', path, {})
        pending = request
        request.then(
          (value) => {
            if (pending === request) resolved = value
          },
          () => {
            if (pending === request) pending = null
          },
        )
      }
      return pending
    },
    peek: () => resolved,
    reset: () => {
      pending = null
      resolved = null
    },
  }
}

const enemyCatalogCache = cachedCatalog<EnemyCatalog>('/catalog/enemies')
const unitCatalogCache = cachedCatalog<UnitCatalog>('/catalog/units')
const characterCatalogCache = cachedCatalog<CharacterCatalog>('/catalog/characters')

export function fetchEnemyCatalog(): Promise<EnemyCatalog> {
  return enemyCatalogCache.get()
}

export function fetchUnitCatalog(): Promise<UnitCatalog> {
  return unitCatalogCache.get()
}

export function fetchCharacterCatalog(): Promise<CharacterCatalog> {
  return characterCatalogCache.get()
}

export function peekEnemyCatalog(): EnemyCatalog | null {
  return enemyCatalogCache.peek()
}

export function peekUnitCatalog(): UnitCatalog | null {
  return unitCatalogCache.peek()
}

export function peekCharacterCatalog(): CharacterCatalog | null {
  return characterCatalogCache.peek()
}

export const resetActorCatalogCachesForTests = resetActorCatalogCaches
export function resetActorCatalogCaches(): void {
  potionCache = null
  relicCache = null
  eventCache = null
  summonCache = null
  enemyCatalogCache.reset()
  unitCatalogCache.reset()
  characterCatalogCache.reset()
}
