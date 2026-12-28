// src/Client/src/v2/screens/codex/codexModel.ts
// 図鑑の並べ方と絞り込み（純粋関数）。カードのまとめ方の決まりは v1 の図鑑（bestiaryCardList.ts）と同じ。
import type { CSSProperties } from 'react'
import type { CardCatalog } from '../../../api/catalog'
import type { BestiaryCharacterDto, BestiaryDto, EnemyCatalogEntryDto, EnemyTier, UnitDeckEntryDto } from '../../../api/types'
import type { CardRarity, CardType } from '../../../components/Card'
import { cardDescPlainText } from '../../../components/CardDesc'
import { cardDisplay } from '../../../components/cardDisplay'
import type { ActorMetrics } from '../../../presentation/assets'
import { bestiaryCardEntries, cardCodeOwners, isBasicCard, isInCharacterPool, isUnpooledCard } from '../../../screens/bestiaryCardList'
import { foeLayers, layerOrder, type FoeLayer } from './foeLayers'

export type CodexTab = 'people' | 'cards' | 'relics' | 'potions' | 'enemies' | 'terms' | 'collection' | 'history'

/** 内側の ID（people・enemies）は、そのまま。表示の名前だけ「ユニット」（2026-12-27 に「人物」から変更）・「エネミー」（2026-12-29 に「モンスター」から変更）。 */
export const CODEX_TABS: readonly { id: CodexTab; label: string }[] = [
  { id: 'people', label: 'ユニット' },
  { id: 'cards', label: 'カード' },
  { id: 'relics', label: 'レリック' },
  { id: 'potions', label: '消耗品' },
  { id: 'enemies', label: 'エネミー' },
  // 用語（2026-12-28〜）: 出会う・出会わないが無いので、数は全部の数だけ（中身は codex/terms.ts）。
  { id: 'terms', label: '用語' },
  { id: 'collection', label: 'コレクション' },
  { id: 'history', label: '旅の記録' },
]

export const RARITIES: readonly { id: CardRarity; label: string }[] = [
  { id: 'c', label: 'コモン' }, { id: 'r', label: 'レア' }, { id: 'e', label: 'エピック' }, { id: 'l', label: 'レジェンダリー' },
  { id: 't', label: 'レアリティなし' },
]

export type Tally = { known: number; total: number }

/**
 * そのユニットに、もう出会っているか。図鑑の中で「出会ったか」を見分ける入口は、ここだけ（一覧の顔・真ん中の姿・右の頁・数・カードの頁の顔が、全部ここを通る）。
 * 出会っていないユニットは、黒い影で出し、名前・クラス・説明・能力値・特性・技を「？？？」に伏せる（codex/PeoplePage.tsx）。
 * 今は、サーバーが主人公を全員「出会った」で返すので（BestiaryController の IsDiscovered: true）、全員がそのまま見える（2026-12-27 決定: 現状は全員初期解放）。
 * あとで隠す時は、サーバーの返す isDiscovered を本当の記録にするか、ここの判定を差し替える。画面の側は、変えなくてよい。
 */
export const isUnitMet = (unit: Pick<BestiaryCharacterDto, 'isDiscovered'>): boolean => unit.isDiscovered

/** 種類ごとの「出会った数 ／ 全部の数」。コレクションと旅の記録は、増えていくだけなので全部の数が無い。用語は、初めから全部読める。 */
export function tallyOf(bestiary: BestiaryDto, cards: readonly CodexCard[]): Partial<Record<CodexTab, Tally>> {
  const count = (all: readonly string[], known: readonly string[]): Tally => {
    const seen = new Set(known)
    return { known: all.filter(id => seen.has(id)).length, total: all.length }
  }
  return {
    people: { known: bestiary.playerCharacters.filter(isUnitMet).length, total: bestiary.playerCharacters.length },
    cards: { known: cards.filter(card => card.known).length, total: cards.length },
    relics: count(bestiary.allKnownRelicIds, bestiary.discoveredRelicIds),
    potions: count(bestiary.allKnownPotionIds, bestiary.discoveredPotionIds),
    enemies: count(bestiary.allKnownEnemyIds, bestiary.encounteredEnemyIds),
  }
}

// ---------------------------------------------------------------- 探す・絞る

/** 出会った物だけ（met）か、まだの物だけ（unmet）か。 */
export type Met = 'met' | 'unmet'
export type Find = { query: string; met: Met | null }
export const NO_FIND: Find = { query: '', met: null }

/** 検索に使う字（名前と、面に見えている文。英字は小文字にそろえる）。 */
const searchable = (parts: readonly (string | null | undefined)[], names: Readonly<Record<string, string>>): string =>
  parts.filter(part => !!part).map(part => cardDescPlainText(part!, names)).join(' ').toLocaleLowerCase('ja')

/** 名前や文での検索と、出会ったかでの絞り込み。まだ出会っていない物は、検索には出さない（中身を漏らさない）。 */
export function matches(item: { known: boolean; search: string }, { query, met }: Find): boolean {
  const words = query.trim().toLocaleLowerCase('ja')
  return (met === null || item.known === (met === 'met')) && (!words || (item.known && item.search.includes(words)))
}

/** 選んだ物の中に入れる・外す。 */
export const toggled = <T,>(chosen: readonly T[], value: T): T[] =>
  chosen.includes(value) ? chosen.filter(entry => entry !== value) : [...chosen, value]

/** レリック・消耗品の、検索に使う字。 */
export const goodsWords = (name: string, text: string, names: Readonly<Record<string, string>>): string => searchable([name, text], names)

/** ユニットの、検索に使う字（説明・特性・戦技・奥義の文でも探せる）。 */
export const personWords = (person: BestiaryCharacterDto, names: Readonly<Record<string, string>>): string => searchable([
  person.name, person.description, person.traitName, person.traitEffects?.trim() || person.traitDescription, person.classTraitName, person.classTraitEffects,
  ...person.actions.flatMap(action => [action.name, action.description]),
], names)

/** エネミーの、検索に使う字（使うカードの名前と効果でも探せる）。 */
export const foeWords = (enemy: EnemyCatalogEntryDto, cards: CardCatalog | null, names: Readonly<Record<string, string>>): string => searchable([
  enemy.name, enemy.description,
  ...[...new Set([...deckIds(enemy.deck), ...enemy.openingActions ?? []])].flatMap(id => [names[id], cards?.[id]?.description]),
], names)

// ---------------------------------------------------------------- カード

export type CodexCard = {
  id: string
  known: boolean
  /** 所属（クラス・ユニバーサル）。初期デッキのカードは basic、報酬に出ないカードは other。 */
  shelf: 'Striker' | 'Guardian' | 'Tactician' | 'Enhancer' | 'Universal' | 'basic' | 'other'
  type: CardType
  rarity: CardRarity | undefined
  /** 管理番号（例 SXWCA01）。カードの相談をする時の、呼び名。 */
  code: string | null
  /** 旅の間に、報酬や商人に出る主人公。 */
  heroes: readonly string[]
  /** 全クラス共通の基本カード（絵は歌言つかさの版で出す）。 */
  sharedBasic: boolean
  /** 検索に使う字（名前と、面に見えている説明）。 */
  search: string
}

export const CARD_SHELVES: readonly { id: CodexCard['shelf']; label: string }[] = [
  { id: 'Striker', label: 'ストライカー' }, { id: 'Guardian', label: 'ガーディアン' }, { id: 'Tactician', label: 'タクティシャン' },
  { id: 'Enhancer', label: 'エンハンサー' }, { id: 'Universal', label: 'ユニバーサル' }, { id: 'basic', label: '初期デッキ' }, { id: 'other', label: 'プール外' },
]

export const CARD_TYPES: readonly { id: CardType; label: string }[] = [
  { id: 'attack', label: 'アタック' }, { id: 'skill', label: 'スキル' }, { id: 'power', label: 'アーツ' }, { id: 'unit', label: 'サモン' }, { id: 'curse', label: 'カース' },
]

const shelfOrder = (shelf: CodexCard['shelf']) => CARD_SHELVES.findIndex(entry => entry.id === shelf)

export function codexCards(
  allIds: readonly string[], discovered: readonly string[], catalog: CardCatalog | null, names: Readonly<Record<string, string>>,
  people: readonly BestiaryCharacterDto[] = [],
): CodexCard[] {
  const known = new Set(discovered)
  const owners = cardCodeOwners(catalog)
  // 準備中の人の共有カードは、まだ誰の旅にも出ない。
  const released = new Set(people.filter(person => person.playable !== false).map(person => person.id))
  return bestiaryCardEntries(allIds, catalog)
    .map((entry): CodexCard => {
      const found = catalog?.[entry.id]
      const display = cardDisplay(entry.id, catalog)
      const poolClass = found?.poolClass
      return {
        id: entry.id,
        known: entry.memberIds.some(id => known.has(id)),
        shelf: isBasicCard(found) ? 'basic' : isUnpooledCard(found) || !poolClass || poolClass === 'Enemy' ? 'other' : poolClass,
        type: display.type,
        rarity: display.rarity,
        code: found?.code ?? null,
        heroes: people
          .filter(person => (poolClass === 'Universal' || poolClass === person.characterClass) && isInCharacterPool(found, person.id, owners, released))
          .map(person => person.id),
        sharedBasic: entry.sharedBasic,
        search: searchable([display.name, display.description], names),
      }
    })
    .sort((a, b) => shelfOrder(a.shelf) - shelfOrder(b.shelf))
}

/** 所属・種類・レアリティは、いくつでも選べる（空なら、絞らない）。 */
export type CardFilter = Find & {
  shelves: readonly CodexCard['shelf'][]
  types: readonly CardType[]
  rarities: readonly CardRarity[]
  /** この主人公の旅で、報酬や商人に出るカードだけ。 */
  hero: string | null
}

export const NO_FILTER: CardFilter = { ...NO_FIND, shelves: [], types: [], rarities: [], hero: null }

const among = <T,>(chosen: readonly T[], value: T | undefined): boolean => chosen.length === 0 || (value !== undefined && chosen.includes(value))

export function filterCards(cards: readonly CodexCard[], filter: CardFilter): CodexCard[] {
  return cards.filter(card =>
    among(filter.shelves, card.shelf) && among(filter.types, card.type) && among(filter.rarities, card.rarity)
    && (!filter.hero || card.heroes.includes(filter.hero)) && matches(card, filter))
}

export type RarityShelf<T> = { id: CardRarity; label: string; items: T[]; /** 前の段までの数（少しずつ描く時に使う）。 */ start: number }

/** レアリティの段に分ける（空の段は出さない）。 */
export function byRarity<T>(items: readonly T[], rarityOf: (item: T) => CardRarity | undefined): RarityShelf<T>[] {
  const shelves: RarityShelf<T>[] = []
  let start = 0
  for (const { id, label } of RARITIES) {
    const mine = items.filter(item => (rarityOf(item) ?? 'c') === id)
    if (mine.length === 0) continue
    shelves.push({ id, label, items: mine, start })
    start += mine.length
  }
  return shelves
}

// ---------------------------------------------------------------- 敵

export const TIER_NAME: Readonly<Record<EnemyTier, string>> = { Weak: '通常（弱）', Strong: '通常（強）', Elite: '強敵', Boss: 'ボス' }
export const TIER_ORDER: readonly EnemyTier[] = ['Weak', 'Strong', 'Elite', 'Boss']

/** 敵タイプの分からない相手（カタログに無い）の棚の名前。 */
export const UNKNOWN_TIER = '分類の分からないもの'

export type Foe = { id: string; known: boolean; enemy: EnemyCatalogEntryDto | null; /** 出る層（複数あり得る。分からなければ空）。 */ layers: FoeLayer[] }
export type FoeShelf = { tier: EnemyTier | null; foes: Foe[] }

/**
 * 敵タイプ（通常の弱・通常の強・強敵・ボス）ごとの棚。棚の中は、層の順（codex/foeLayers.ts）・ID の順。
 * 層は棚にしない（2026-12-29〜。層は、絞り込みで選ぶ）。タイプの分からない相手は、最後の棚。
 */
export function foeShelves(allIds: readonly string[], encountered: readonly string[], catalog: Readonly<Record<string, EnemyCatalogEntryDto>> | null): FoeShelf[] {
  const known = new Set(encountered)
  const foes = allIds.map((id): Foe => {
    const enemy = catalog?.[id] ?? null
    return { id, known: known.has(id), enemy, layers: foeLayers(enemy) }
  })
  return [...TIER_ORDER, null]
    .map((tier): FoeShelf => ({
      tier,
      foes: foes.filter(foe => (foe.enemy?.tier ?? null) === tier).sort((a, b) => layerOrder(a.layers) - layerOrder(b.layers) || a.id.localeCompare(b.id)),
    }))
    .filter(shelf => shelf.foes.length > 0)
}

/** 行動デッキの中身を、枚数ぶん並べた ID。 */
export const deckIds = (deck: readonly UnitDeckEntryDto[] | null | undefined): string[] =>
  (deck ?? []).flatMap(entry => Array.from({ length: entry.count }, () => entry.cardId))

/** 同じカードを 1 枚にまとめる（枚数つき。並びは初めて出た順）。 */
export function countCards(ids: readonly string[]): { id: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return [...counts].map(([id, count]) => ({ id, count }))
}

const SHEET = 128
/** 棚のますの内のり（いちばん小さい時。スマホの並びでは 76）。絵をくっきり出すか、なめらかに縮めるかを決めるのに使う。 */
const NICHE_INNER = 56
/** 棚のますの内のりのうち、体の長い辺が占める割合。 */
export const NICHE_FILL = 0.88

const percent = (ratio: number): string => `${Math.round(ratio * 10000) / 100}%`

/**
 * 棚のますに置くドット絵（128 四方の共通の紙）。体（透明な余白を除いた所）の長い辺が、ますの内のりの fill 倍になる大きさにして、
 * 体の真ん中を、ますの真ん中に置く。縦横比は変えない（contain）。ますからは、はみ出さない。
 * 大きさと位置は、ますに対する割合で出す: ますの大きさが違っても（スマホの並びでは大きい）、同じ見え方になる
 * （前は 56px のます用の px で置いていたので、スマホの大きなますでは、左上に小さく出ていた。2026-12-29〜）。
 * 出会っていない相手の影も、同じ絵を黒くするだけなので、同じ位置・同じ大きさ。
 */
export function nicheSprite(metrics: ActorMetrics | undefined, fill = NICHE_FILL): CSSProperties {
  const width = Math.max(1, metrics?.footprint ?? 70)
  const top = metrics?.top ?? 30
  const bottom = metrics?.bottom ?? 122
  const height = Math.max(1, bottom - top + 1)
  const left = metrics?.left ?? Math.round((SHEET - width) / 2)
  // 紙 1 枚の大きさ（ますの内のりを 1 として）。
  const sheet = (SHEET / Math.max(width, height)) * fill
  return {
    position: 'absolute',
    width: percent(sheet),
    height: percent(sheet),
    maxWidth: 'none',
    left: percent(0.5 - ((left + width / 2) / SHEET) * sheet),
    top: percent(0.5 - ((top + bottom + 1) / 2 / SHEET) * sheet),
    imageRendering: sheet * NICHE_INNER >= SHEET ? 'pixelated' : 'auto',
  }
}

// ---------------------------------------------------------------- 旅の記録

/** 旅を終えた日と時刻（その端末の時計）。読めない時はそのまま出す。 */
export function endedAt(utc: string): string {
  const date = new Date(utc)
  if (Number.isNaN(date.getTime())) return utc
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${date.getHours()}:${two(date.getMinutes())}`
}
