import type { CardCatalog, CardCatalogEntry } from './catalog'

/**
 * サモンカード: 中身（誰を呼ぶか・レアリティ・コスト・残り HP・追加効果）をカードの ID に持つカード。
 * 形: summon.{誰}.r{レアリティ}.c{コスト}.h{残りHP または f}[.{追加効果+追加効果}]
 * サーバーのカード一覧（/catalog/cards）には載らないので、ID と /catalog/summon-cards の材料から画面で 1 枚にする。
 * 決まりは Core の SummonCardId・SummonCards と同じ（文はサーバーが作ったひな形を使う）。
 */
export const SUMMON_CARD_PREFIX = 'summon.'

/** サモンカードで呼べる相手（敵または召喚キャラ）。 */
export type SummonSource = {
  id: string
  name: string
  imageId: string
  hp: number
  isEnemy: boolean
  /** カードの文のひな形。{hp} に今の HP を入れる。 */
  descriptionTemplate: string
  /** 敵の強さの段階（Normal / Elite / Boss）。召喚キャラは null。ドロップの演出に使う。 */
  tier?: string | null
  /** その段階の基本コスト。これより安ければ運がよい。 */
  baseCost?: number
  /** その相手が落とせる一番低いレアリティ（1 = コモン）。 */
  role?: string | null
  allyDifference?: string | null
  minRarity?: number
}

export type SummonCardCatalog = {
  sources: Record<string, SummonSource>
  /** 追加効果の ID → 文。 */
  bonuses: Record<string, string>
  /** 追加効果の ID → それが付く一番低いレアリティ。 */
  bonusMinRarity?: Record<string, number>
  /** レアリティ → 追加効果の最大数。 */
  maxBonusCountByRarity?: Record<string, number>
}

export const EMPTY_SUMMON_CATALOG: SummonCardCatalog = { sources: {}, bonuses: {} }

export type SummonCardSpec = {
  sourceId: string
  rarity: number
  cost: number
  /** null は満タン。 */
  currentHp: number | null
  bonusIds: string[]
}

/** カードに付ける、呼ぶ相手の情報（絵と HP の表示に使う）。 */
export type SummonCardInfo = {
  sourceId: string
  imageId: string
  isEnemy: boolean
  hp: number
  maxHp: number
}

export function isSummonCardId(id: string | null | undefined): id is string {
  return typeof id === 'string' && id.startsWith(SUMMON_CARD_PREFIX)
}

function readNumber(part: string, head: string): number | null {
  if (part.length < 2 || !part.startsWith(head)) return null
  const digits = part.slice(1)
  for (const ch of digits) {
    if (ch < '0' || ch > '9') return null
  }
  return Number(digits)
}

export function parseSummonCardId(id: string | null | undefined): SummonCardSpec | null {
  if (!isSummonCardId(id)) return null
  const parts = id.split('.')
  if (parts.length < 5 || parts.length > 6) return null
  const sourceId = parts[1]
  if (!sourceId) return null
  const rarity = readNumber(parts[2], 'r')
  const cost = readNumber(parts[3], 'c')
  if (rarity === null || cost === null || rarity > 5) return null
  let currentHp: number | null
  if (parts[4] === 'hf') currentHp = null
  else {
    currentHp = readNumber(parts[4], 'h')
    if (currentHp === null) return null
  }
  const bonusIds = parts.length === 6 ? parts[5].split('+').filter(Boolean) : []
  return { sourceId, rarity, cost, currentHp, bonusIds }
}

/** サモンカード 1 枚のカタログ項目。呼ぶ相手が分からなければ null。 */
export function buildSummonCardEntry(id: string, meta: SummonCardCatalog): CardCatalogEntry | null {
  const spec = parseSummonCardId(id)
  if (!spec) return null
  const source = meta.sources[spec.sourceId]
  if (!source) return null
  const maxHp = source.hp
  const hp = Math.min(Math.max(spec.currentHp ?? maxHp, 1), Math.max(1, maxHp))
  let description = source.descriptionTemplate.replace('{hp}', String(hp))
  for (const bonusId of spec.bonusIds) {
    // 設定から消えた追加効果は、無かった物として読む（サーバーと同じ）。
    const text = meta.bonuses[bonusId]
    if (text) description += `\n${text}`
  }
  return {
    id,
    name: source.name,
    displayName: null,
    rarity: spec.rarity,
    cardType: 'Unit',
    cost: Math.max(0, spec.cost),
    upgradedCost: null,
    upgradable: false,
    description,
    upgradedDescription: null,
    poolKinds: [],
    poolClass: 'Universal',
    eligibleCharacterIds: [],
    permanent: true,
    code: null,
    summon: { sourceId: source.id, imageId: source.imageId, isEnemy: source.isEnemy, hp, maxHp },
  }
}

/**
 * カード一覧に、サモンカードを「ID で引いた時だけ」返す仕組みを足す。
 * 並べる時（Object.keys / entries）はサーバーのカードだけが出る（図鑑などにサモンカードが混ざらない）。
 */
export function withSummonCards(cards: CardCatalog, meta: SummonCardCatalog): CardCatalog {
  const built = new Map<string, CardCatalogEntry | null>()
  const lookup = (id: string): CardCatalogEntry | null => {
    if (!built.has(id)) built.set(id, buildSummonCardEntry(id, meta))
    return built.get(id) ?? null
  }
  return new Proxy(cards, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && !(prop in target) && isSummonCardId(prop)) {
        return lookup(prop) ?? undefined
      }
      return Reflect.get(target, prop, receiver)
    },
    has(target, prop) {
      if (typeof prop === 'string' && !(prop in target) && isSummonCardId(prop)) {
        return lookup(prop) !== null
      }
      return Reflect.has(target, prop)
    },
  })
}

/**
 * 一覧ごとの、名前の表の控え。useCardCatalog を使う部品が描き直すたびに、全部のカードを数え直していたので、
 * 同じ一覧には同じ表を返す（一覧を取り直すと別の物になるので、その時は作り直す。表は書き換えない前提）。
 */
const NAMES = new WeakMap<CardCatalog, Record<string, string>>()

/** カード ID → 表示名。サモンカードも ID で引ける（並べる時はサーバーのカードだけ）。 */
export function cardNamesOf(catalog: CardCatalog | null): Record<string, string> {
  if (!catalog) return {}
  const kept = NAMES.get(catalog)
  if (kept) return kept
  const made = buildCardNames(catalog)
  NAMES.set(catalog, made)
  return made
}

function buildCardNames(catalog: CardCatalog): Record<string, string> {
  const names: Record<string, string> = {}
  for (const [id, entry] of Object.entries(catalog)) {
    names[id] = entry.displayName ?? entry.name
  }
  return new Proxy(names, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && !(prop in target) && isSummonCardId(prop)) {
        const entry = catalog[prop]
        return entry ? entry.displayName ?? entry.name : undefined
      }
      return Reflect.get(target, prop, receiver)
    },
  })
}
