// 「カードを大きく見て探す」窓の、絞り込み・並び替え・頁分け（純粋関数。画面は CardFinder.tsx）。
// 所属・種類・レアリティ・「その人の旅で出るカード」の決まりは、図鑑と同じ物を使う（v2/screens/codex/codexModel・screens/bestiaryCardList）。
import type { CardCatalog, CardCatalogEntry } from '../api/catalog'
import type { CardRarity, CardType } from '../components/Card'
import { cardDescPlainText } from '../components/CardDesc'
import { cardDisplay, type CardDisplay } from '../components/cardDisplay'
import { cardArtFull } from '../presentation/assets'
import { cardCodeOwners, isBasicCard, isInCharacterPool } from '../screens/bestiaryCardList'
import { key, references, spec, title, type Item, type Preview } from './model'

/** プールの分け方。報酬に出る物は、管理番号の 3 文字目で汎用・共有・専用に分ける（docs/current-card-code-spec.md）。 */
export type Pool = 'whole' | 'kin' | 'personal' | 'legend' | 'basic' | 'enemy' | 'none'
export const POOLS: readonly { id: Pool; label: string }[] = [
  { id: 'whole', label: '報酬（汎用）' }, { id: 'kin', label: '報酬（共有）' }, { id: 'personal', label: '報酬（専用）' },
  { id: 'legend', label: 'ボス報酬（レジェンダリー）' }, { id: 'basic', label: '初期デッキ' }, { id: 'enemy', label: '敵の行動' }, { id: 'none', label: 'プール外' },
]
export const CLASSES: readonly { id: string; label: string }[] = [
  { id: 'Striker', label: 'ストライカー' }, { id: 'Guardian', label: 'ガーディアン' }, { id: 'Tactician', label: 'タクティシャン' },
  { id: 'Enhancer', label: 'エンハンサー' }, { id: 'Universal', label: 'ユニバーサル' }, { id: 'Enemy', label: '敵' }, { id: 'none', label: '所属なし' },
]

export type FinderCard = {
  key: string
  id: string
  face: CardDisplay
  code: string
  klass: string
  pool: Pool
  /** この人の旅で出る・初めから持っている・技で作る、のどれかに当たる主人公。 */
  heroes: ReadonlySet<string>
  /** 「登場・絵」で割り当てた素材（下書きの物も）。無ければ、ゲームの絵の決まりのまま。 */
  art: string | null
  /** 作業中の文書か（下書き）。 */
  draft: boolean
  retired: boolean
  nameWords: string
  textWords: string
}

const lower = (text: string) => text.normalize('NFKC').toLocaleLowerCase('ja')
const strings = (value: unknown) => Array.isArray(value) ? value.map(String) : []

/** 候補（プレビュー）にまだ入っていない文書（未完成の下書きなど）は、文書に書いてある値だけで 1 枚にする。効果の文は、検証が通ってから出る。 */
function entryOf(item: Item, docs: ReadonlyMap<string, Item>): CardCatalogEntry {
  const doc = item.document, now = spec(doc)
  return {
    id: item.id, name: title(item, docs), displayName: null, rarity: Number(now?.rarity ?? 1), cardType: String(now?.cardType ?? 'Skill'),
    cost: typeof now?.cost === 'number' ? now.cost : null, upgradedCost: null, upgradable: false, description: '', upgradedDescription: null,
    poolKinds: strings(doc.poolKinds) as CardCatalogEntry['poolKinds'], poolClass: (doc.poolClass ?? null) as CardCatalogEntry['poolClass'],
    eligibleCharacterIds: strings(doc.eligibleCharacterIds), code: typeof doc.code === 'string' ? doc.code : null,
  }
}

function poolOf(entry: CardCatalogEntry): Pool {
  if (entry.poolClass === 'Enemy' || entry.id.startsWith('enemy_')) return 'enemy'
  if (isBasicCard(entry)) return 'basic'
  if (entry.poolKinds?.includes('Legend')) return 'legend'
  if (!entry.poolKinds?.includes('Reward')) return 'none'
  const mark = entry.code?.[2]
  return mark === 'K' ? 'kin' : mark === 'P' || (entry.eligibleCharacterIds?.length ?? 0) > 0 ? 'personal' : 'whole'
}

/** 今の候補（組込・開発版・下書きを重ねた物）のカードを、探せる形にする。 */
export function finderCards(docs: ReadonlyMap<string, Item>, cards: Preview['cards'] | undefined, drafts: readonly Item[]): FinderCard[] {
  const all = [...docs.values()]
  const working = new Set(drafts.map(key))
  const items = all.filter(item => item.kind === 'cards')
  const catalog: CardCatalog = Object.fromEntries(items.map(item => [item.id, cards?.[item.id] ?? entryOf(item, docs)]))
  const names = Object.fromEntries(Object.values(catalog).map(entry => [entry.id, entry.displayName ?? entry.name]))
  const owners = cardCodeOwners(catalog)
  const people = all.filter(item => item.kind === 'characters' && !item.successor)
  // 管理画面では、準備中の人の共有カードも出る物として数える（遊べるようになる前に見直せるように）。
  const released = new Set(people.map(person => person.id))
  const carried = new Map(people.map(person => [person.id, new Set(references(person, docs).map(ref => ref.target))]))
  return items.map(item => {
    const entry = catalog[item.id], face = cardDisplay(item.id, catalog), pool = poolOf(entry)
    const travels = pool !== 'enemy' && pool !== 'none'
    const png = item.art && !cardArtFull(item.id) ? docs.get('assets/' + item.art)?.document.png : null
    return {
      key: key(item), id: item.id, face, code: entry.code ?? '', klass: pool === 'enemy' ? 'Enemy' : entry.poolClass ?? 'none', pool,
      heroes: new Set(people.filter(person => carried.get(person.id)!.has(key(item))
        || travels && (entry.poolClass === 'Universal' || entry.poolClass === person.document.characterClass) && isInCharacterPool(entry, person.id, owners, released))
        .map(person => person.id)),
      art: typeof png === 'string' && png ? png : null,
      draft: working.has(key(item)),retired: !!item.successor,
      nameWords: lower([face.name, item.id, entry.code ?? ''].join(' ')),
      textWords: lower([face.description, face.upgradedDescription ?? ''].map(text => cardDescPlainText(text, names)).join(' ')),
    }
  })
}

export type SortKey = 'code' | 'name' | 'cost' | 'rarity' | 'id'
export const SORTS: readonly { id: SortKey; label: string }[] = [
  { id: 'code', label: '管理番号' }, { id: 'name', label: '名前' }, { id: 'cost', label: 'コスト' }, { id: 'rarity', label: 'レアリティ' }, { id: 'id', label: 'ID' },
]
/** 窓の状態。編集から戻った時に続きから見られるよう、管理画面を開いている間は覚えておく（空文字 = 絞らない）。 */
export type Finder = {
  name: string
  text: string
  hero: string
  klass: string
  pool: '' | Pool
  rarity: '' | CardRarity
  type: '' | CardType
  /** コストの数を字で。X = コストの無いカード（使えないカースなど）。 */
  cost: string
  sort: SortKey
  down: boolean
  page: number
}
export const NO_FINDER: Finder = { name: '', text: '', hero: '', klass: '', pool: '', rarity: '', type: '', cost: '', sort: 'code', down: false, page: 0 }

const costOf = (card: FinderCard) => String(card.face.cost)
/** 選べるコスト（今あるカードの分だけ。数の順で、コストの無い X は最後）。 */
export const costsOf = (cards: readonly FinderCard[]): string[] =>
  [...new Set(cards.map(costOf))].sort((a, b) => (a === 'X' ? Infinity : Number(a)) - (b === 'X' ? Infinity : Number(b)))

const RARITY_ORDER: readonly CardRarity[] = ['c', 'r', 'e', 'l', 't']
/** 空白で区切った言葉を、全部含むか。 */
const has = (words: string, query: string) => lower(query).split(/\s+/).every(word => words.includes(word))

/** 絞り込んで、並べる。同じ順の物は ID の順。番号・コストの無いカードは、どちらの向きでも最後。 */
export function findCards(cards: readonly FinderCard[], finder: Finder): FinderCard[] {
  const found = cards.filter(card => has(card.nameWords, finder.name) && has(card.textWords, finder.text)
    && (!finder.hero || card.heroes.has(finder.hero)) && (!finder.klass || card.klass === finder.klass) && (!finder.pool || card.pool === finder.pool)
    && (!finder.rarity || card.face.rarity === finder.rarity) && (!finder.type || card.face.type === finder.type) && (!finder.cost || costOf(card) === finder.cost))
  const way = finder.down ? -1 : 1
  const missing = (card: FinderCard) => finder.sort === 'code' ? !card.code : finder.sort === 'cost' ? typeof card.face.cost !== 'number' : false
  const compare = (a: FinderCard, b: FinderCard): number => {
    switch (finder.sort) {
      case 'name': return a.face.name.localeCompare(b.face.name, 'ja')
      case 'cost': return Number(a.face.cost) - Number(b.face.cost)
      case 'rarity': return RARITY_ORDER.indexOf(a.face.rarity) - RARITY_ORDER.indexOf(b.face.rarity)
      case 'code': return a.code.localeCompare(b.code, 'en')
      case 'id': return a.id.localeCompare(b.id, 'en')
    }
  }
  return found.sort((a, b) => {
    const last = Number(missing(a)) - Number(missing(b))
    return last || (missing(a) ? 0 : way * compare(a, b)) || a.id.localeCompare(b.id, 'en')
  })
}

/** 1 頁の枚数。900 枚ほどある絵つきのカードを、一度に描かないための数。 */
export const PAGE = 48
/** 今の頁のカードと、頁の数（絞り込みで減った時は、最後の頁に収める）。 */
export function pageOf<T>(found: readonly T[], page: number): { shown: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(found.length / PAGE))
  const now = Math.max(0, Math.min(pages - 1, page))
  return { shown: found.slice(now * PAGE, (now + 1) * PAGE), page: now, pages }
}
