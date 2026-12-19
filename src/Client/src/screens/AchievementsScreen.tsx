import { UpgradeBadge } from '../components/UpgradeBadge'
import { memo, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { CardArtHeroProvider, CardArtOwnerProvider } from '../components/CardArtOwner'
import { CornerBackButton } from '../components/CornerBackButton'
import { FitText } from '../components/FitText'
import { getBestiary } from '../api/bestiary'
import { getHistory } from '../api/history'
import type { BestiaryCharacterDto, BestiaryDto, EnemyCatalogEntryDto, EnemyTier, RunResultDto } from '../api/types'
import { Card, type CardRarity, type CardType } from '../components/Card'
import { ActorStats, formatActorStats } from '../components/ActorStats'
import { CardDesc, cardDescPlainText, type CardDescCardRef, type CardDescTerm } from '../components/CardDesc'
import { DeckListModal } from '../components/DeckListModal'
import { cardDisplay } from '../components/cardDisplay'
import {
  bestiaryCardEntries, cardCodeOwners, isBasicCard, isInCharacterPool, isUnpooledCard, SHARED_BASIC_ART_HERO, singlePoolClass,
} from './bestiaryCardList'
import '../components/TopBar.css'
import type { CardCatalog, CardPoolClass, CharacterClass } from '../api/catalog'
import { optionalRarityCodeFromNumber, rarityCodeFromName, rarityCodeFromNumber } from '../components/rarity'
import { useTooltipTarget } from '../components/Tooltip'
import type { TooltipContent } from '../components/Tooltip'
import { getRelicTooltipContent } from '../components/relicTooltip'
import { useRelicCatalog } from '../hooks/useRelicCatalog'
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { useEnemyCatalog } from '../hooks/useEnemyCatalog'
import {
  DEFAULT_CHARACTER_PORTRAIT,
  resolveCharacterPortrait,
} from '../presentation/playableCharacterVisuals'
import { actorMetrics, actorSheet, portraitHd, potionIcon, relicIcon } from '../presentation/assets'
import './AchievementsScreen.css'

// Why: Token rarity (Phase 10.5.G) は achievements (図鑑) の通常コレクション
//   対象外なので RARITY_ORDER には含めない。RARITY_LABEL は CardRarity 全
//   バリアントを網羅する Record 型なので 't' エントリを置いておく
//   (ラベル名は他レア同様に大文字スネーク)。
const RARITY_ORDER: CardRarity[] = ['c', 'r', 'e', 'l']
// カードの一覧だけ、レアリティの無いカード（カース）を最後の段に並べる（2026-12-05〜）。
const CARD_RARITY_ORDER: CardRarity[] = [...RARITY_ORDER, 't']
const RARITY_LABEL: Record<CardRarity, string> = {
  c: 'COMMON',
  r: 'RARE',
  e: 'EPIC',
  l: 'LEGENDARY',
  t: 'NO RARITY',
}

// カード一覧の絞り込み（タイプ・所属・レアリティ）は複数選べる（2026-12-05〜）。最初は全部選んだ状態。
// 「全て」は、全部選んでいなければ全部選び、全部選んであれば全部外す。
// 全部選んである時に選択肢を 1 つ押すと、それだけに絞る。それ以外の時は、押した選択肢を入れたり外したりする。
type CardTypeFilter = 'attack' | 'skill' | 'power' | 'unit' | 'curse'
type CardPoolFilter = Exclude<CardPoolClass, 'Enemy'> | 'unpooled'
type CharacterClassFilter = 'all' | CharacterClass
type DiscoveryFilter = 'all' | 'discovered' | 'undiscovered'

const CARD_TYPE_FILTERS: { value: CardTypeFilter; label: string }[] = [
  { value: 'attack', label: 'アタック' },
  { value: 'skill', label: 'スキル' },
  { value: 'power', label: 'アーツ' },
  { value: 'unit', label: 'サモン' },
  { value: 'curse', label: 'カース' },
]

const CARD_POOL_FILTERS: { value: CardPoolFilter; label: string }[] = [
  { value: 'Striker', label: 'ストライカー' },
  { value: 'Guardian', label: 'ガーディアン' },
  { value: 'Tactician', label: 'タクティシャン' },
  { value: 'Enhancer', label: 'エンハンサー' },
  { value: 'Universal', label: 'ユニバーサル' },
  { value: 'unpooled', label: 'プール外' },
]

const CARD_RARITY_FILTERS: { value: CardRarity; label: string }[] = [
  { value: 'c', label: 'コモン' },
  { value: 'r', label: 'レア' },
  { value: 'e', label: 'エピック' },
  { value: 'l', label: 'レジェンダリー' },
  { value: 't', label: 'レアリティなし' },
]

/** 複数選べる絞り込みの 1 行。「全て」+ 選択肢。 */
function MultiFilterRow<T extends string>({ label, ariaLabel, options, selected, onChange, children }: {
  label: string
  ariaLabel: string
  options: readonly { value: T; label: string }[]
  selected: ReadonlySet<T>
  onChange: (next: Set<T>) => void
  children?: ReactNode
}) {
  const allSelected = options.every(option => selected.has(option.value))
  return (
    <div className="achievements__filter-row" role="group" aria-label={ariaLabel}>
      <span className="achievements__filter-label">{label}</span>
      <button
        type="button"
        aria-pressed={allSelected}
        className={'achievements__filter-chip' + (allSelected ? ' achievements__filter-chip--active' : '')}
        onClick={() => onChange(allSelected ? new Set() : new Set(options.map(option => option.value)))}
      >
        全て
      </button>
      {options.map(option => {
        const on = selected.has(option.value)
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            className={'achievements__filter-chip' + (on ? ' achievements__filter-chip--active' : '')}
            onClick={() => {
              // 全部選んである時に 1 つ押したら、それだけに絞る（「ストライカーだけ見たい」が 1 回で済む）。
              // それ以外の時は、押した項目を入れたり外したりする。
              if (allSelected) { onChange(new Set([option.value])); return }
              const next = new Set(selected)
              if (on) next.delete(option.value)
              else next.add(option.value)
              onChange(next)
            }}
          >
            {option.label}
          </button>
        )
      })}
      {children}
    </div>
  )
}

const CHARACTER_CLASS_FILTERS: { value: CharacterClassFilter; label: string }[] = [
  { value: 'all', label: '全て' },
  { value: 'Striker', label: 'ストライカー' },
  { value: 'Guardian', label: 'ガーディアン' },
  { value: 'Tactician', label: 'タクティシャン' },
  { value: 'Enhancer', label: 'エンハンサー' },
]

function groupByRarity<T>(
  items: T[],
  rarityOf: (item: T) => CardRarity | undefined,
): Map<CardRarity | 'unknown', T[]> {
  const groups = new Map<CardRarity | 'unknown', T[]>()
  for (const rarity of CARD_RARITY_ORDER) groups.set(rarity, [])
  groups.set('unknown', [])
  for (const item of items) {
    groups.get(rarityOf(item) ?? 'unknown')!.push(item)
  }
  return groups
}

// 読み込みに失敗した時だけ出す（ふだんは画面右上の「戻る」で戻る。各タブの「メニューへ戻る」は 2026-12-05 に外した）。
function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      className="achievements__back"
      onClick={onBack}
    >
      <span className="achievements__back-mark" aria-hidden="true">◂</span>
      メニューへ戻る
    </button>
  )
}


type Tab = 'characters' | 'cards' | 'relics' | 'potions' | 'enemies' | 'collection' | 'history'

type Props = {
  accountId: string
  onBack: () => void
}

export function AchievementsScreen({ accountId, onBack }: Props) {
  const [tab, setTab] = useState<Tab>('characters')
  const [bestiary, setBestiary] = useState<BestiaryDto | null>(null)
  const [history, setHistory] = useState<RunResultDto[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([getBestiary(accountId), getHistory(accountId)])
      .then(([b, h]) => {
        if (cancelled) return
        setBestiary(b)
        setHistory(h)
      })
      .catch(() => { if (!cancelled) setError('読み込みに失敗しました') })
    return () => { cancelled = true }
  }, [accountId])

  if (error) return (
    <main className="achievements">
      <div className="achievements__pattern" aria-hidden="true" />
      <div className="achievements__placeholder">
        <p>{error}</p>
        <BackButton onBack={onBack} />
      </div>
    </main>
  )
  if (bestiary === null || history === null) return (
    <main className="achievements">
      <div className="achievements__pattern" aria-hidden="true" />
      <div className="achievements__placeholder"><p>読み込み中...</p></div>
    </main>
  )

  // カードの数は、図鑑に並べる物（敵専用を除き、全クラス共通の基本カードを 1 枚にまとめた後）で数える。
  const discoveredCards = new Set(bestiary.discoveredCardBaseIds)
  const cardEntries = bestiaryCardEntries(bestiary.allKnownCardBaseIds, null)
  const cardCounts = {
    found: cardEntries.filter(entry => entry.memberIds.some(id => discoveredCards.has(id))).length,
    total: cardEntries.length,
  }
  const counts = {
    characters: {
      // 数えるのは操作キャラだけ（味方専用のキャラは並べない）。
      found: bestiary.playerCharacters.filter(character => character.isDiscovered).length,
      total: bestiary.playerCharacters.length,
    },
    cards: cardCounts,
    relics: { found: bestiary.discoveredRelicIds.length, total: bestiary.allKnownRelicIds.length },
    potions: { found: bestiary.discoveredPotionIds.length, total: bestiary.allKnownPotionIds.length },
    enemies: { found: bestiary.encounteredEnemyIds.length, total: bestiary.allKnownEnemyIds.length },
    collection: bestiary.summonCollection?.length ?? 0,
    history: history.length,
  }

  return (
    <main className="achievements">
      <div className="achievements__pattern" aria-hidden="true" />
      <CornerBackButton onBack={onBack} />
      <div className="achievements__inner">
        <header className="achievements__header">
          <h1 className="achievements__title">❖ ARCHIVES ❖</h1>
          <div className="achievements__ornament" aria-hidden="true">✦ ✦ ✦</div>
        </header>

        <div className="achievements__tabs" role="tablist">
          <TabButton label="キャラクター" count={`${counts.characters.found} / ${counts.characters.total}`}
            active={tab === 'characters'} onClick={() => setTab('characters')} />
          <TabButton label="カード" count={`${counts.cards.found} / ${counts.cards.total}`}
            active={tab === 'cards'} onClick={() => setTab('cards')} />
          <TabButton label="レリック" count={`${counts.relics.found} / ${counts.relics.total}`}
            active={tab === 'relics'} onClick={() => setTab('relics')} />
          <TabButton label="消耗品" count={`${counts.potions.found} / ${counts.potions.total}`}
            active={tab === 'potions'} onClick={() => setTab('potions')} />
          <TabButton label="モンスター" count={`${counts.enemies.found} / ${counts.enemies.total}`}
            active={tab === 'enemies'} onClick={() => setTab('enemies')} />
          <TabButton label="コレクション" count={`${counts.collection}`}
            active={tab === 'collection'} onClick={() => setTab('collection')} />
          <TabButton label="履歴" count={`${counts.history}`}
            active={tab === 'history'} onClick={() => setTab('history')} />
        </div>

        <section className="achievements__content">
          {tab === 'characters' && (
            <CharactersTab players={bestiary.playerCharacters} />
          )}
          {tab === 'cards' && (
            <CardsTab
              players={bestiary.playerCharacters}
              allIds={bestiary.allKnownCardBaseIds}
              discovered={new Set(bestiary.discoveredCardBaseIds)} />
          )}
          {tab === 'relics' && (
            <TilesTab
              title="レリック"
              kind="relic"
              allIds={bestiary.allKnownRelicIds}
              discovered={new Set(bestiary.discoveredRelicIds)} />
          )}
          {tab === 'potions' && (
            <TilesTab
              title="消耗品"
              kind="potion"
              allIds={bestiary.allKnownPotionIds}
              discovered={new Set(bestiary.discoveredPotionIds)} />
          )}
          {tab === 'enemies' && (
            <MonstersTab
              allIds={bestiary.allKnownEnemyIds}
              discovered={new Set(bestiary.encounteredEnemyIds)} />
          )}
          {tab === 'collection' && <CollectionTab cardIds={bestiary.summonCollection ?? []} />}
          {tab === 'history' && <HistoryList history={history} />}
        </section>
      </div>
    </main>
  )
}

function TabButton({ label, count, active, onClick }: {
  label: string; count?: string; active: boolean; onClick: () => void
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={'achievements__tab' + (active ? ' achievements__tab--active' : '')}
    >
      <span>{label}</span>
      {count !== undefined && <span className="achievements__tab-count">{count}</span>}
    </button>
  )
}

/**
 * 一覧の 1 枚。少しずつ描く間に描き済みのカードを描き直さないよう、カード ID・発見済みか・表示内容が同じなら描き直さない。
 */
const ArchiveCardCell = memo(function ArchiveCardCell({ id, code, disp, isDiscovered, artHero }: {
  id: string
  /** 管理番号（例 SXWCA01）。カードの下に出す。未発見のカードには出さない。 */
  code: string | null
  disp: ReturnType<typeof cardDisplay>
  isDiscovered: boolean
  /** 絵に使うキャラ（全クラス共通の基本カードは歌言つかさ版の絵で出す）。 */
  artHero: string | null
}) {
  return (
    <CardArtHeroProvider heroId={artHero} frameBasics={false}>
    <div
      className={'achievements__card-cell'
        + (isDiscovered ? '' : ' is-undiscovered')}
      role={isDiscovered ? undefined : 'img'}
      aria-label={isDiscovered ? undefined : '未発見カード'}
    >
      <Card
        cardId={id}
        name={disp.name}
        cost={disp.cost}
        type={disp.type}
        rarity={disp.rarity}
        poolClass={disp.poolClass}
        description={disp.description}
        upgradedDescription={disp.upgradedDescription}
        detailsDisabled={!isDiscovered}
        ariaHidden={!isDiscovered}
      />
      <span className="achievements__card-code">{isDiscovered && code ? code : '\u00a0'}</span>
    </div>
    </CardArtHeroProvider>
  )
}, (a, b) => a.id === b.id && a.code === b.code && a.isDiscovered === b.isDiscovered && a.artHero === b.artHero
  && a.disp.name === b.disp.name && a.disp.cost === b.disp.cost && a.disp.type === b.disp.type
  && a.disp.rarity === b.disp.rarity && a.disp.poolClass === b.disp.poolClass
  && a.disp.description === b.disp.description && a.disp.upgradedDescription === b.disp.upgradedDescription)

/**
 * 一覧を少しずつ描く（2026-12-02）。カードは 1 枚ごとに絵の層が多く、200 枚近くを一度に描くとタブを開いた時に
 * 1 秒以上固まるので、最初の first 枚をすぐ描き、残りは step 枚ずつ少し間を空けて足していく。
 * reset が変わったら（絞り込みを変えた時など）最初から描き直す。
 */
function useProgressiveCount(total: number, reset: unknown, first = 24, step = 24): number {
  const [progress, setProgress] = useState({ reset, first, count: first })
  // reset が変わったら、その描画のうちに最初の枚数へ戻す（effect で戻すと、古い枚数で一度描いてしまう）。
  let count = progress.count
  if (progress.reset !== reset || progress.first !== first) {
    count = first
    setProgress({ reset, first, count: first })
  }
  useEffect(() => {
    if (count >= total) return
    // 一度ブラウザに描かせてから次を足す（requestAnimationFrame は裏のタブで止まるので使わない）。
    const timer = window.setTimeout(
      () => setProgress(current => ({ ...current, count: Math.min(total, current.count + step) })),
      16,
    )
    return () => window.clearTimeout(timer)
  }, [count, total, step])
  return Math.min(count, total)
}

// 検索・発見状態・絞り込みの行は、どのタブでもたためる（たたんだかどうかは端末に覚える。全タブ共通）。
const FILTERS_OPEN_KEY = 'achievements.filtersOpen'
function useFiltersOpen(): [boolean, () => void] {
  const [open, setOpen] = useState(() => {
    try { return window.localStorage.getItem(FILTERS_OPEN_KEY) !== '0' } catch { return true }
  })
  const toggle = () => setOpen(current => {
    try { window.localStorage.setItem(FILTERS_OPEN_KEY, current ? '0' : '1') } catch { /* 保存できなくても動かす */ }
    return !current
  })
  return [open, toggle]
}

/** 題の行の右端の「絞り込み」ボタン。絞り込みが効いている間は「設定中」と出す（たたんでいても分かるように）。 */
function FilterToggle({ open, narrowed, onToggle }: { open: boolean; narrowed: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={'achievements__filter-toggle' + (narrowed ? ' is-narrowed' : '')}
      aria-expanded={open}
      onClick={onToggle}
    >
      絞り込み{narrowed ? '（設定中）' : ''} {open ? '▲' : '▼'}
    </button>
  )
}

/** 検索に使う文字（小文字にそろえる。説明文は、印をカードの上の言葉に直す）。 */
function searchTextOf(...parts: (string | null | undefined)[]): string {
  return parts.filter(Boolean).map(part => cardDescPlainText(part!)).join(' ').toLocaleLowerCase('ja')
}

function CardsTab({ allIds, discovered, players = [] }: {
  allIds: string[]
  discovered: Set<string>
  /** 操作キャラ（キャラクターごとのプールを見る行に並べる）。 */
  players?: BestiaryCharacterDto[]
}) {
  const { catalog: cardCatalog } = useCardCatalog()
  const [typeFilter, setTypeFilter] = useState<ReadonlySet<CardTypeFilter>>(() => new Set(CARD_TYPE_FILTERS.map(f => f.value)))
  const [poolFilter, setPoolFilter] = useState<ReadonlySet<CardPoolFilter>>(() => new Set(CARD_POOL_FILTERS.map(f => f.value)))
  const [rarityFilter, setRarityFilter] = useState<ReadonlySet<CardRarity>>(() => new Set(CARD_RARITY_FILTERS.map(f => f.value)))
  const [query, setQuery] = useState('')
  const [discoveryFilter, setDiscoveryFilter] = useState<DiscoveryFilter>('all')
  // 基本カード（初期デッキ用）は、チェックを入れた時だけ並べる。
  const [showBasic, setShowBasic] = useState(false)
  const [filtersOpen, toggleFilters] = useFiltersOpen()
  // キャラクターごとのプール: クラスを 1 つだけ（+ ユニバーサル）選んでいる時、そのクラスのキャラを 1 人選ぶと、
  // そのキャラで遊ぶ時に出るカードだけに絞る（まだ登場していないキャラの共有と、ほかのキャラの専用を外す）。
  const [pickedCharacterId, setPickedCharacterId] = useState<string | null>(null)
  const poolClass = singlePoolClass(poolFilter)
  const classCharacters = useMemo(
    () => (poolClass ? players.filter(player => player.kind === 'player' && player.characterClass === poolClass) : []),
    [players, poolClass])
  // クラスの選び方を変えて行が消えた時は、選んだキャラも効かなくなる（覚えてはおく）。
  const poolCharacterId = classCharacters.some(player => player.id === pickedCharacterId && player.isDiscovered)
    ? pickedCharacterId
    : null
  // たたんでいる間も、絞り込みが効いていることが分かるようにする。
  const narrowed = typeFilter.size !== CARD_TYPE_FILTERS.length
    || poolFilter.size !== CARD_POOL_FILTERS.length
    || rarityFilter.size !== CARD_RARITY_FILTERS.length
    || showBasic
    || discoveryFilter !== 'all'
    || query.trim().length > 0

  const searchCardNames = useMemo(() => Object.fromEntries(
    Object.entries(cardCatalog ?? {}).map(([id, entry]) => [id, entry.displayName ?? entry.name])), [cardCatalog])
  const items = useMemo(() => bestiaryCardEntries(allIds, cardCatalog).map(entry => {
    const catalogEntry = cardCatalog?.[entry.id]
    const disp = cardDisplay(entry.id, cardCatalog)
    return {
      id: entry.id,
      catalogEntry,
      code: catalogEntry?.code ?? null,
      // 全クラス共通の基本カードは、ユニバーサルの枠・歌言つかさ版の絵で 1 枚だけ出す。
      disp: entry.sharedBasic ? { ...disp, poolClass: 'Universal' as const } : disp,
      artHero: entry.sharedBasic ? SHARED_BASIC_ART_HERO : null,
      poolClass: entry.sharedBasic ? 'Universal' as const : (catalogEntry?.poolClass ?? null),
      isBasic: isBasicCard(catalogEntry),
      // カタログを読み込むまでは、どのカードもプール外とは決めない。
      isUnpooled: cardCatalog !== null && isUnpooledCard(catalogEntry),
      isDiscovered: entry.memberIds.some(id => discovered.has(id)),
      // 検索に使う文字: 名前と、一覧のカードに見えている説明文（強化後の文は見えていないので含めない）。
      searchText: (disp.name + ' ' + cardDescPlainText(disp.description, searchCardNames)).toLocaleLowerCase('ja'),
    }
  }), [allIds, cardCatalog, discovered, searchCardNames])

  const codeOwners = useMemo(() => cardCodeOwners(cardCatalog), [cardCatalog])
  // 登場済み = 遊べるキャラ（準備中のキャラの共有は、まだプールに出ない）。
  const releasedCharacterIds = useMemo(
    () => new Set(players.filter(player => player.playable !== false).map(player => player.id)), [players])
  const filtered = useMemo(() => items.filter(item => {
    if (item.isBasic && !showBasic) return false
    if (poolCharacterId !== null
      && !isInCharacterPool(item.catalogEntry, poolCharacterId, codeOwners, releasedCharacterIds)) return false
    // どの行も、全部選んである時は絞り込まない（選択肢に当てはまらないカードも落とさない）。
    const matchesType = typeFilter.size === CARD_TYPE_FILTERS.length
      || typeFilter.has(item.disp.type as CardTypeFilter)
    // プール外（イベント限定・入手方法の無いカード・カース）は、クラスの枠を持っていても「プール外」にだけ入れる。
    const matchesPool = poolFilter.size === CARD_POOL_FILTERS.length
      || (item.isUnpooled
        ? poolFilter.has('unpooled')
        : item.poolClass !== null && poolFilter.has(item.poolClass as CardPoolFilter))
    const matchesRarity = rarityFilter.size === CARD_RARITY_FILTERS.length
      || (item.disp.rarity !== undefined && rarityFilter.has(item.disp.rarity))
    const matchesDiscovery = discoveryFilter === 'all'
      || (discoveryFilter === 'discovered' ? item.isDiscovered : !item.isDiscovered)
    const normalizedQuery = query.trim().toLocaleLowerCase('ja')
    // Locked entries never expose their internal id through search.
    const matchesQuery = normalizedQuery.length === 0
      || (item.isDiscovered && item.searchText.includes(normalizedQuery))
    return matchesType && matchesPool && matchesRarity && matchesDiscovery && matchesQuery
  }), [codeOwners, discoveryFilter, items, poolCharacterId, poolFilter, query, rarityFilter, releasedCharacterIds, showBasic, typeFilter])
  const discoveredCount = filtered.filter(item => item.isDiscovered).length
  const groups = useMemo(
    () => groupByRarity(filtered, item => item.disp.rarity),
    [filtered],
  )
  // 絞り込みを変えた時だけ最初から描き直す（一覧の配列は描くたびに作り直されるので、条件の文字列で見る）。
  const visibleCount = useProgressiveCount(filtered.length, `${[...typeFilter]}|${[...poolFilter]}|${poolCharacterId}|${[...rarityFilter]}|${discoveryFilter}|${showBasic}|${query}|${filtered.length}`)
  // レア度の並び順に、少しずつ描く枚数（visibleCount）を上から割り当てる。
  const sections: { rarity: (typeof RARITY_ORDER)[number]; all: typeof filtered; list: typeof filtered }[] = []
  let drawn = 0
  for (const rarity of CARD_RARITY_ORDER) {
    const all = groups.get(rarity) ?? []
    sections.push({ rarity, all, list: all.slice(0, Math.max(0, visibleCount - drawn)) })
    drawn += all.length
  }

  return (
    <div className="achievements__panel">
      <div className="achievements__panel-title-row">
        <div className="achievements__panel-title">▸ CARDS</div>
        <p className="achievements__count">{discoveredCount} / {filtered.length} 発見</p>
        <FilterToggle open={filtersOpen} narrowed={narrowed} onToggle={toggleFilters} />
      </div>
      {/* 検索・発見状態・絞り込み（上から クラス →（キャラクター）→ タイプ → レアリティ）は、まとめてたためる。たたむと、その分カードを多く並べられる。 */}
      {filtersOpen && (<>
      <ArchiveTools
        label="カード"
        query={query}
        onQuery={setQuery}
        discovery={discoveryFilter}
        onDiscovery={setDiscoveryFilter}
      />
      <MultiFilterRow
        label="クラス" ariaLabel="カードのクラスで絞り込み"
        options={CARD_POOL_FILTERS} selected={poolFilter} onChange={setPoolFilter}
      >
        <label className="achievements__filter-check">
          <input
            type="checkbox"
            checked={showBasic}
            onChange={event => setShowBasic(event.currentTarget.checked)}
          />
          基本カードを表示
        </label>
      </MultiFilterRow>
      {classCharacters.length > 0 && (
        <div className="achievements__filter-row" role="group" aria-label="キャラクターのカードプールで絞り込み">
          <span className="achievements__filter-label">キャラクター</span>
          {classCharacters.map(player => {
            const on = poolCharacterId === player.id
            const name = player.isDiscovered ? player.name : '？？？'
            return (
              <button
                key={player.id}
                type="button"
                aria-pressed={on}
                aria-label={`${name}のカードプール`}
                title={player.isDiscovered ? `${name}で遊ぶ時に出るカードだけを表示` : undefined}
                disabled={!player.isDiscovered}
                className={'achievements__pool-character' + (on ? ' achievements__pool-character--active' : '')}
                onClick={() => setPickedCharacterId(on ? null : player.id)}
              >
                <span className="topbar__hero achievements__pool-character-icon" data-hero={player.id}>
                  {player.isDiscovered ? (
                    <img
                      src={resolveCharacterPortrait(player.id)}
                      alt=""
                      draggable={false}
                      onError={(event) => {
                        event.currentTarget.onerror = null
                        event.currentTarget.src = DEFAULT_CHARACTER_PORTRAIT
                      }}
                    />
                  ) : <span className="achievements__pool-character-unknown">？</span>}
                </span>
                <span className="achievements__pool-character-name">{name}</span>
              </button>
            )
          })}
          {poolCharacterId !== null && (
            <span className="achievements__pool-character-note">このキャラで遊ぶ時に出るカードだけを表示中</span>
          )}
        </div>
      )}
      <MultiFilterRow
        label="タイプ" ariaLabel="カードタイプで絞り込み"
        options={CARD_TYPE_FILTERS} selected={typeFilter} onChange={setTypeFilter}
      />
      <MultiFilterRow
        label="レアリティ" ariaLabel="カードのレアリティで絞り込み"
        options={CARD_RARITY_FILTERS} selected={rarityFilter} onChange={setRarityFilter}
      />
      </>)}
      <div className="achievements__scroll">
        {filtered.length === 0 && <p className="achievements__empty">該当するカードはありません。</p>}
        {sections.map(({ rarity, all, list }) => {
          if (list.length === 0) return null
          return (
            <section key={rarity} className="achievements__rarity-group">
              <h3 className={`achievements__rarity-heading achievements__rarity-heading--${rarity}`}>
                {RARITY_LABEL[rarity]} <span className="achievements__rarity-count">({all.length})</span>
              </h3>
              <div className="achievements__card-grid">
                {list.map(({ id, code, disp, isDiscovered, artHero }) => (
                  <ArchiveCardCell key={id} id={id} code={code} disp={disp} isDiscovered={isDiscovered} artHero={artHero} />
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

// 並べるのは操作キャラだけ（味方専用のキャラは作らない方針。呼び出す相手はモンスターのタブで見る。2026-12-05〜）。
/* ------------------------------------------------------------------
   Collection tab — ランから持ち帰ったサモンカード（手に入れた順。同じ物も 1 枚ずつ）。
   ------------------------------------------------------------------ */
function CollectionTab({ cardIds }: { cardIds: string[] }) {
  const { catalog: cardCatalog } = useCardCatalog()
  return (
    <div className="achievements__panel">
      <div className="achievements__panel-title-row">
        <div className="achievements__panel-title">▸ COLLECTION</div>
        <p className="achievements__count">{cardIds.length} 枚</p>
      </div>
      <div className="achievements__scroll">
        {cardIds.length === 0 ? (
          <p className="achievements__empty">
            まだ持ち帰ったサモンカードはありません。層をクリアして帰還するか、ランをクリアすると、手に入れたサモンカードがここに並びます。
          </p>
        ) : (
          <div className="achievements__card-grid">
            {cardIds.map((id, index) => (
              <ArchiveCardCell
                key={`${id}-${index}`}
                id={id}
                code={null}
                disp={cardDisplay(id, cardCatalog)}
                isDiscovered
                artHero={null}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function CharactersTab({ players }: {
  players: BestiaryCharacterDto[]
}) {
  const [filtersOpen, toggleFilters] = useFiltersOpen()
  const [classFilter, setClassFilter] = useState<CharacterClassFilter>('all')
  const [query, setQuery] = useState('')
  const [discoveryFilter, setDiscoveryFilter] = useState<DiscoveryFilter>('all')
  const { names: cardNames, catalog: cardCatalog } = useCardCatalog()
  const [deckPreview, setDeckPreview] = useState<BestiaryCharacterDto | null>(null)
  const classFiltered = classFilter !== 'all'
    ? players.filter(character => character.characterClass === classFilter)
    : players
  const normalizedQuery = query.trim().toLocaleLowerCase('ja')
  const characters = classFiltered.filter(character => {
    const matchesDiscovery = discoveryFilter === 'all'
      || (discoveryFilter === 'discovered' ? character.isDiscovered : !character.isDiscovered)
    const matchesQuery = normalizedQuery.length === 0
      // 名前のほか、説明・特性・戦技・奥義の文でも探せる。
      || (character.isDiscovered && searchTextOf(
        character.name, character.description, character.traitName,
        character.classTraitName, character.classTraitEffects,
        character.traitEffects?.trim() || character.traitDescription,
        ...character.actions.flatMap(action => [action.name, action.description]),
      ).includes(normalizedQuery))
    return matchesDiscovery && matchesQuery
  })
  const discoveredCount = characters.filter(character => character.isDiscovered).length
  const narrowed = classFilter !== 'all' || discoveryFilter !== 'all' || normalizedQuery.length > 0

  return (
    <div className="achievements__panel">
      <div className="achievements__panel-title-row">
        <div className="achievements__panel-title">▸ CHARACTERS</div>
        <p className="achievements__count">{discoveredCount} / {characters.length} 発見</p>
        <FilterToggle open={filtersOpen} narrowed={narrowed} onToggle={toggleFilters} />
      </div>
      {filtersOpen && (<>
      <ArchiveTools
        label="キャラクター"
        query={query}
        onQuery={setQuery}
        discovery={discoveryFilter}
        onDiscovery={setDiscoveryFilter}
      />
      <div className="achievements__filter-row" role="group" aria-label="キャラクタークラスで絞り込み">
          <span className="achievements__filter-label">クラス</span>
          {CHARACTER_CLASS_FILTERS.map(option => (
            <button
              key={option.value}
              type="button"
              aria-pressed={classFilter === option.value}
              className={'achievements__filter-chip'
                + (classFilter === option.value ? ' achievements__filter-chip--active' : '')}
              onClick={() => setClassFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
      </div>
      </>)}
      <div className="achievements__scroll">
        {characters.length === 0 && <p className="achievements__empty">該当するキャラクターはいません。</p>}
        <div className="achievements__character-grid">
          {characters.map(character => (
            <CharacterTile
              key={character.id}
              character={character}
              cardNames={cardNames}
              onOpenDeck={() => setDeckPreview(character)}
            />
          ))}
        </div>
      </div>
      {deckPreview ? (
        <CardArtHeroProvider heroId={deckPreview.id}>
        <DeckListModal
          title={`${deckPreview.name}の初期デッキ (${deckPreview.deck?.length ?? 0}枚)`}
          cardIds={deckPreview.deck ?? []}
          catalog={cardCatalog}
          onClose={() => setDeckPreview(null)}
        />
        </CardArtHeroProvider>
      ) : null}
    </div>
  )
}

/** キャラクターの枠（立ち絵・名札・能力値・説明・特性・戦技・奥義・初期デッキ）。キャラクター選択画面でも使う。 */
export function CharacterTile({ character, cardNames, onOpenDeck, portraitOverride }: {
  character: BestiaryCharacterDto
  cardNames: Record<string, string>
  onOpenDeck: () => void
  portraitOverride?: ReturnType<typeof portraitHd>
}) {
  const deck = aggregateDeck(character.deck ?? [], cardNames)
  const characterClass = character.characterClass ?? null
  // プレイヤーの顔絵は原画をなめらかに縮めたきれいな版（無ければドット絵の顔絵）。
  const playerPortrait = character.kind === 'player' ? portraitOverride ?? portraitHd(character.id) : null
  const image = playerPortrait
    ? playerPortrait.src
    : character.imageId
      ? actorSheet('units', character.imageId)
      : null

  return (
    <div
      className={'achievements__character-cell'
        + (character.isDiscovered ? '' : ' is-locked')
        + (characterClass ? ` achievements__character-cell--${characterClass.toLowerCase()}` : '')}
    >
      <div className="achievements__character-summary">
        <div className="achievements__character-portrait" data-portrait={character.kind === 'player' ? character.id : undefined}>
          {character.isDiscovered ? (
            image
              ? (
                <img
                  src={image}
                  alt=""
                  draggable={false}
                  data-hd={playerPortrait?.hd ? '' : undefined}
                  onError={event => {
                    const img = event.currentTarget
                    // きれいな版が読めなければドット絵の顔絵、それも読めなければ既定の顔絵。
                    if (character.kind === 'player' && img.hasAttribute('data-hd')) {
                      img.removeAttribute('data-hd')
                      img.src = resolveCharacterPortrait(character.id)
                      return
                    }
                    if (character.kind === 'player'
                      && img.getAttribute('src') !== DEFAULT_CHARACTER_PORTRAIT) {
                      img.src = DEFAULT_CHARACTER_PORTRAIT
                      return
                    }
                    event.currentTarget.hidden = true
                    event.currentTarget.nextElementSibling?.removeAttribute('hidden')
                  }}
                />
              )
              : <span className="achievements__character-glyph" aria-hidden="true">✦</span>
          ) : (
            <span className="achievements__character-glyph" aria-hidden="true">?</span>
          )}
          {character.isDiscovered && image ? (
            <span className="achievements__character-glyph" aria-hidden="true" hidden>✦</span>
          ) : null}
        </div>
        {/* 名札: 立ち絵の枠より広い不透明な枠を、立ち絵の下端に重ねる（立ち絵の下の切れ目を隠す）。クラス名は名前の上に小さく。 */}
        <div className="achievements__nameplate" data-hero={character.kind === 'player' ? character.id : undefined}>
          {character.isDiscovered && character.kind === 'player' && characterClass ? (
            <span className="achievements__nameplate-class">{characterClassLabel(characterClass)}</span>
          ) : null}
          <strong className="achievements__character-name">
            <FitText>{character.isDiscovered ? character.name : '???'}</FitText>
          </strong>
        </div>
        <div className="achievements__character-identity">
          {character.isDiscovered && (
            <ActorStats
              className="achievements__character-stats"
              stats={{
                hp: character.maxHp,
                energyPerTurn: character.energyPerTurn,
                drawPerTurn: character.drawPerTurn,
                attack: character.attack,
                defense: character.defense,
              }}
            />
          )}
        </div>
      </div>
      {character.isDiscovered && character.kind === 'player' && (
        // 配置は固定: 左上に説明、右上に特性、左下に戦技、右下に奥義、最下段に初期デッキ（各枠の大きさも固定で、はみ出す分は枠内でスクロール）。
        <div className="achievements__character-details achievements__character-details--player">
          <CharacterTextSection label="キャラクター説明">
            <p>{character.description}</p>
          </CharacterTextSection>
          <CharacterTextSection label={`特性${character.traitName ? `：${character.traitName}` : ''}`}>
            {/* 戦技・奥義と同じく、キーワード・状態異常の補足を出せる書式付き文面で表示する。 */}
            <CharacterAbilityDescription text={
              character.traitEffects?.trim()
              || character.traitDescription?.trim()
              || '特性は未実装です。'
            } />
            {character.classTraitEffects && <>
              <strong>クラス特性：{character.classTraitName}</strong>
              <CharacterAbilityDescription text={character.classTraitEffects} />
            </>}
          </CharacterTextSection>
          {character.actions.map(action => (
            <CharacterTextSection
              key={`${action.category}:${action.name}`}
              label={`${action.category}：${action.name}`}
            >
              {(action.energyCost > 0 || action.comboGaugeCost > 0) && (
                <p className="achievements__character-cost">
                  {[
                    action.energyCost > 0 ? `エナジー${action.energyCost}` : null,
                    action.comboGaugeCost > 0 ? `ゲージ${action.comboGaugeCost}` : null,
                  ].filter(Boolean).join('／')}消費
                </p>
              )}
              <CharacterAbilityDescription text={action.description} />
            </CharacterTextSection>
          ))}
          {character.playable === false ? (
            // 準備中のキャラ: 初期デッキは非公開（データも届かない）。
            <section className="achievements__character-section achievements__character-deck">
              <h3>初期デッキ</h3>
              <p>準備中のため非公開です。</p>
            </section>
          ) : (
          <section className="achievements__character-section achievements__character-deck">
            <DeckHeading
              label={`初期デッキ ${character.deck?.length ?? 0}枚`}
              ariaLabel={`${character.name}の初期デッキ（${character.deck?.length ?? 0}枚）を表示`}
              disabled={deck.length === 0}
              onOpen={onOpenDeck}
            />
            {deck.length > 0 ? (
              <ul>
                {deck.map(entry => (
                  <li key={entry.id}>
                    <span>{entry.name}</span><strong>×{entry.count}</strong>
                  </li>
                ))}
              </ul>
            ) : <p>初期デッキは空です。</p>}
          </section>
          )}
        </div>
      )}
      {character.isDiscovered && character.kind === 'ally' && (
        <div className="achievements__character-details">
          <CharacterTextSection label="毎ターンの行動内容">
            {character.actions.map(action => (
              <div key={action.name} className="achievements__character-action">
                {character.actions.length > 1 && <strong>{action.name}</strong>}
                <CharacterAbilityDescription text={action.description} />
              </div>
            ))}
          </CharacterTextSection>
          <CharacterTextSection label="召喚方法">
            <div className="achievements__summon-cards">
              {character.summonCards.map(card => (
                <Card
                  cardId={card.id}
                  key={card.id}
                  name={card.name}
                  cost={card.cost ?? 'X'}
                  type={cardTypeCode(card.cardType)}
                  rarity={rarityCodeFromNumber(card.rarity)}
                  poolClass={card.poolClass ?? null}
                  description={card.description}
                  upgradedDescription={card.upgradedDescription}
                />
              ))}
            </div>
          </CharacterTextSection>
        </div>
      )}
    </div>
  )
}

/** デッキ欄の見出し。押すとカード一覧（キャラクター選択と同じモーダル）を開く。 */
function DeckHeading({ label, ariaLabel, disabled, onOpen }: {
  label: string
  ariaLabel: string
  disabled: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      className="achievements__deck-open"
      onClick={onOpen}
      disabled={disabled}
      aria-haspopup="dialog"
      aria-label={ariaLabel}
    >
      <span>{label}</span>
      <span className="achievements__deck-open-hint">カードを確認</span>
    </button>
  )
}

/** 登場時行動として見せるカードは、説明の一行目にキーワード「登場時行動」を付ける（戦闘中の表示と同じ）。 */
function withOpeningKeyword(catalog: CardCatalog | null): CardCatalog | null {
  if (!catalog) return catalog
  const prefix = (text: string) => text ? `[K:opening]
${text}` : '[K:opening]'
  return Object.fromEntries(Object.entries(catalog).map(([id, entry]) => [id, {
    ...entry,
    description: prefix(entry.description),
    upgradedDescription: entry.upgradedDescription === null ? null : prefix(entry.upgradedDescription),
  }]))
}

function aggregateDeck(ids: readonly string[], cardNames: Record<string, string>) {
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return [...counts].map(([id, count]) => ({ id, count, name: cardNames[id] ?? id }))
}

function CharacterTextSection({ label, children }: {
  label: string
  children: ReactNode
}) {
  return (
    <section className="achievements__character-section">
      <h3>{label}</h3>
      <div className="achievements__character-section-body">{children}</div>
    </section>
  )
}

function CharacterAbilityDescription({ text }: { text: string }) {
  // 戦技などが名前で呼ぶカード（例: 手札に「断絶」を加える）を、ID ではなくカード名で出す。
  const { names: cardNames } = useCardCatalog()
  return <CardDesc text={text} cardNames={cardNames} compress={false} renderTerm={renderCharacterTerm} renderCardRef={renderCharacterCardRef} />
}

/** 文の中のカード名（例: 戦技の「断絶」）。カーソルを合わせると、そのカードの絵柄が出る。 */
function CharacterCardRefTooltip({ card, children }: {
  card: CardDescCardRef
  children: ReactNode
}) {
  const content = useMemo(() => ({ name: card.name, desc: '', card: card.id }), [card.id, card.name])
  const tip = useTooltipTarget(content)
  return (
    <span
      className="achievements__character-term"
      tabIndex={0}
      data-card-ref={card.id}
      {...tip}
    >
      {children}
    </span>
  )
}

function renderCharacterCardRef(card: CardDescCardRef, rendered: ReactNode, key: number): ReactNode {
  return (
    <CharacterCardRefTooltip card={card} key={`card:${card.id}:${key}`}>
      {rendered}
    </CharacterCardRefTooltip>
  )
}

function CharacterTermTooltip({ term, children }: {
  term: CardDescTerm
  children: ReactNode
}) {
  const tip = useTooltipTarget({
    name: term.name,
    desc: term.desc,
    selfReference: { kind: term.kind, id: term.id },
  })
  return (
    <span
      className="achievements__character-term"
      tabIndex={0}
      data-term={term.id}
      {...tip}
    >
      {children}
    </span>
  )
}

function renderCharacterTerm(term: CardDescTerm, rendered: ReactNode, key: number): ReactNode {
  return (
    <CharacterTermTooltip term={term} key={`${term.kind}:${term.id}:${key}`}>
      {rendered}
    </CharacterTermTooltip>
  )
}

function cardTypeCode(value: string): CardType {
  switch (value.toLowerCase()) {
    case 'attack': return 'attack'
    case 'power': return 'power'
    case 'unit': return 'unit'
    case 'curse': return 'curse'
    case 'status': return 'status'
    default: return 'skill'
  }
}

function characterClassLabel(value: CharacterClass): string {
  return CHARACTER_CLASS_FILTERS.find(option => option.value === value)?.label ?? value
}

/* ------------------------------------------------------------------
   Tiles tab — relics / potions / enemies.
   Discovered relic/potion tiles render real PNG icons and a hover
   tooltip showing the entry's name + description; enemies still use
   the ☠ glyph since enemy art is pending.
   ------------------------------------------------------------------ */
type TileKind = 'relic' | 'potion' | 'enemy'

function TilesTab({ title, kind, allIds, discovered }: {
  title: string; kind: TileKind; allIds: string[]; discovered: Set<string>
}) {
  const { catalog: relicCatalog, names: relicNames } = useRelicCatalog()
  const { catalog: potionCatalog, names: potionNames } = usePotionCatalog()
  const { catalog: enemyCatalog } = useEnemyCatalog()
  const [query, setQuery] = useState('')
  const [discoveryFilter, setDiscoveryFilter] = useState<DiscoveryFilter>('all')
  const [filtersOpen, toggleFilters] = useFiltersOpen()

  const items = useMemo(() => allIds.map(id => {
    const isDiscovered = discovered.has(id)
    const displayName =
      kind === 'relic' ? (relicNames[id] ?? id)
      : kind === 'potion' ? (potionNames[id] ?? id)
      : (enemyCatalog?.[id]?.name ?? id)
    const description =
      kind === 'relic' ? (relicCatalog?.[id]?.description ?? null)
      : kind === 'potion' ? (potionCatalog?.[id]?.description ?? null)
      : enemyCatalog?.[id]
        ? formatActorStats({
          hp: enemyCatalog[id].hp,
          energyPerTurn: enemyCatalog[id].energyPerTurn,
          drawPerTurn: enemyCatalog[id].drawPerTurn,
          attack: enemyCatalog[id].attack,
          defense: enemyCatalog[id].defense,
        })
        : null
    const imageSrc = kind === 'enemy' && enemyCatalog?.[id]?.imageId
      ? actorSheet('enemies', enemyCatalog[id].imageId)
      : null
    const rarity =
      kind === 'relic' ? rarityCodeFromName(relicCatalog?.[id]?.rarity)
      : kind === 'potion' ? optionalRarityCodeFromNumber(potionCatalog?.[id]?.rarity)
      : undefined
    const relicTooltip = kind === 'relic' && isDiscovered
      ? getRelicTooltipContent(id, relicCatalog, relicNames)
      : null
    return { id, isDiscovered, displayName, description, rarity, relicTooltip, imageSrc }
  }), [allIds, discovered, enemyCatalog, kind, relicCatalog, relicNames, potionCatalog, potionNames])

  const normalizedQuery = query.trim().toLocaleLowerCase('ja')
  const filteredItems = items.filter(item => {
    const matchesDiscovery = discoveryFilter === 'all'
      || (discoveryFilter === 'discovered' ? item.isDiscovered : !item.isDiscovered)
    const matchesQuery = normalizedQuery.length === 0
      // 名前のほか、効果の文でも探せる。
      || (item.isDiscovered && searchTextOf(item.displayName, item.description).includes(normalizedQuery))
    return matchesDiscovery && matchesQuery
  })
  const narrowed = discoveryFilter !== 'all' || normalizedQuery.length > 0

  // Enemies have no rarity — render flat. Relics/potions group by rarity.
  const flat = kind === 'enemy'

  return (
    <div className={`achievements__panel achievements__panel--${kind}`}>
      <div className="achievements__panel-title-row">
        <div className="achievements__panel-title">▸ {title.toUpperCase()}</div>
        <p className="achievements__count">{discovered.size} / {allIds.length} 発見</p>
        <FilterToggle open={filtersOpen} narrowed={narrowed} onToggle={toggleFilters} />
      </div>
      {filtersOpen && (
      <ArchiveTools
        label={title}
        query={query}
        onQuery={setQuery}
        discovery={discoveryFilter}
        onDiscovery={setDiscoveryFilter}
      />
      )}
      <div className="achievements__scroll">
        {filteredItems.length === 0 && <p className="achievements__empty">該当する項目はありません。</p>}
        {flat ? (
          <div className="achievements__tile-grid">
            {filteredItems.map(it => (
              <BestiaryTile
                key={it.id}
                kind={kind}
                id={it.id}
                isDiscovered={it.isDiscovered}
                displayName={it.displayName}
                description={it.description}
                rarity={it.rarity}
                tooltipContent={it.relicTooltip}
                imageSrc={it.imageSrc}
              />
            ))}
          </div>
        ) : (
          RARITY_ORDER.map(rarity => {
            const list = filteredItems.filter(it => it.rarity === rarity)
            if (list.length === 0) return null
            return (
              <section key={rarity} className="achievements__rarity-group">
                <h3 className={`achievements__rarity-heading achievements__rarity-heading--${rarity}`}>
                  {RARITY_LABEL[rarity]} <span className="achievements__rarity-count">({list.length})</span>
                </h3>
                <div className="achievements__tile-grid">
                  {list.map(it => (
                    <BestiaryTile
                      key={it.id}
                      kind={kind}
                      id={it.id}
                      isDiscovered={it.isDiscovered}
                      displayName={it.displayName}
                      description={it.description}
                      rarity={it.rarity}
                      tooltipContent={it.relicTooltip}
                      imageSrc={it.imageSrc}
                    />
                  ))}
                </div>
              </section>
            )
          })
        )}
      </div>
    </div>
  )
}

function BestiaryTile({ kind, id, isDiscovered, displayName, description, rarity, tooltipContent, imageSrc }: {
  kind: TileKind
  id: string
  isDiscovered: boolean
  displayName: string
  description: string | null
  rarity?: CardRarity
  tooltipContent?: TooltipContent | null
  imageSrc?: string | null
}) {
  const fallbackTooltip = useMemo<TooltipContent | null>(() => {
    if (!isDiscovered) return null
    return { name: displayName, rarity, desc: description ?? '—' }
  }, [isDiscovered, displayName, description, rarity])
  const tip = useTooltipTarget(isDiscovered ? (tooltipContent ?? fallbackTooltip) : null)

  const art = (() => {
    if (kind === 'relic') return <img src={relicIcon(id)} alt="" draggable={false} />
    if (kind === 'potion') return <img src={potionIcon(id)} alt="" draggable={false} />
    if (isDiscovered && imageSrc) return (
      <>
        <img
          src={imageSrc}
          alt=""
          draggable={false}
          onError={event => {
            event.currentTarget.hidden = true
            event.currentTarget.nextElementSibling?.removeAttribute('hidden')
          }}
        />
        <span aria-hidden="true" hidden>✦</span>
      </>
    )
    return <span aria-hidden="true">{isDiscovered ? '✦' : '?'}</span>
  })()

  const tileClasses = [
    'achievements__tile',
    `achievements__tile--${kind}`,
    isDiscovered && rarity ? `achievements__tile--rarity-${rarity}` : null,
  ].filter(Boolean).join(' ')

  return (
    <div
      className={'achievements__tile-cell' + (isDiscovered ? '' : ' is-locked')}
      tabIndex={isDiscovered ? 0 : -1}
      role={isDiscovered ? 'button' : 'img'}
      aria-label={isDiscovered ? `${displayName}の詳細` : '未発見'}
      {...tip}
      onClick={event => { if (isDiscovered) event.currentTarget.focus() }}
      onKeyDown={event => {
        if (!isDiscovered || (event.key !== 'Enter' && event.key !== ' ')) return
        event.preventDefault()
        event.currentTarget.focus()
      }}
    >
      <div className={tileClasses}>
        <div className="achievements__tile-bg" aria-hidden="true" />
        <div className="achievements__tile-frame" aria-hidden="true" />
        <div className="achievements__tile-art" aria-hidden="true">
          {art}
        </div>
      </div>
      <div className="achievements__tile-name">
        {isDiscovered ? (
          <span>{displayName}</span>
        ) : (
          <span>???</span>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------
   Monsters tab — プレイヤーキャラと同じ枠で、能力値・生息地・ポジション・
   説明・登場時行動・行動デッキを表示する。
   ------------------------------------------------------------------ */
type EnemyTierFilter = 'all' | EnemyTier

const ENEMY_TIER_LABEL: Record<EnemyTier, string> = {
  Weak: '通常（弱）',
  Strong: '通常（強）',
  Elite: '強敵',
  Boss: 'ボス',
}

const ENEMY_TIER_FILTERS: { value: EnemyTierFilter; label: string }[] = [
  { value: 'all', label: '全て' },
  { value: 'Weak', label: ENEMY_TIER_LABEL.Weak },
  { value: 'Strong', label: ENEMY_TIER_LABEL.Strong },
  { value: 'Elite', label: ENEMY_TIER_LABEL.Elite },
  { value: 'Boss', label: ENEMY_TIER_LABEL.Boss },
]

function expandEnemyDeck(enemy: EnemyCatalogEntryDto): string[] {
  return (enemy.deck ?? []).flatMap(entry => Array.from({ length: entry.count }, () => entry.cardId))
}

function tierOrder(tier: EnemyTier | undefined): number {
  return tier === 'Weak' ? 0 : tier === 'Strong' ? 1 : tier === 'Elite' ? 2 : tier === 'Boss' ? 3 : 9
}

function MonstersTab({ allIds, discovered }: { allIds: string[]; discovered: Set<string> }) {
  const { catalog: enemyCatalog } = useEnemyCatalog()
  const { names: cardNames, catalog: cardCatalog } = useCardCatalog()
  const [query, setQuery] = useState('')
  const [discoveryFilter, setDiscoveryFilter] = useState<DiscoveryFilter>('all')
  const [tierFilter, setTierFilter] = useState<EnemyTierFilter>('all')
  const [filtersOpen, toggleFilters] = useFiltersOpen()
  // 行動デッキ・登場時行動のどちらをカードで一覧するか。
  const [deckPreview, setDeckPreview] = useState<{ enemy: EnemyCatalogEntryDto; kind: 'deck' | 'opening' } | null>(null)

  const normalizedQuery = query.trim().toLocaleLowerCase('ja')
  const monsters = allIds
    .map(id => ({ id, enemy: enemyCatalog?.[id] ?? null, isDiscovered: discovered.has(id) }))
    .sort((a, b) => (a.enemy?.act ?? 99) - (b.enemy?.act ?? 99)
      || tierOrder(a.enemy?.tier) - tierOrder(b.enemy?.tier)
      || a.id.localeCompare(b.id))
    .filter(entry => {
      const matchesDiscovery = discoveryFilter === 'all'
        || (discoveryFilter === 'discovered' ? entry.isDiscovered : !entry.isDiscovered)
      const matchesTier = tierFilter === 'all' || entry.enemy?.tier === tierFilter
      const matchesQuery = normalizedQuery.length === 0
        // 名前のほか、説明と、行動（行動デッキ・登場時行動のカードの名前と効果の文）でも探せる。
        || (entry.isDiscovered && searchTextOf(
          entry.enemy?.name ?? entry.id, entry.enemy?.description,
          ...(entry.enemy ? [...expandEnemyDeck(entry.enemy), ...(entry.enemy.openingActions ?? [])] : [])
            .flatMap(cardId => [cardNames[cardId], cardCatalog?.[cardId]?.description]),
        ).includes(normalizedQuery))
      return matchesDiscovery && matchesTier && matchesQuery
    })
  const discoveredCount = monsters.filter(entry => entry.isDiscovered).length
  const narrowed = tierFilter !== 'all' || discoveryFilter !== 'all' || normalizedQuery.length > 0

  return (
    <div className="achievements__panel achievements__panel--monsters">
      <div className="achievements__panel-title-row">
        <div className="achievements__panel-title">▸ MONSTERS</div>
        <p className="achievements__count">{discoveredCount} / {monsters.length} 発見</p>
        <FilterToggle open={filtersOpen} narrowed={narrowed} onToggle={toggleFilters} />
      </div>
      {filtersOpen && (<>
      <ArchiveTools
        label="モンスター"
        query={query}
        onQuery={setQuery}
        discovery={discoveryFilter}
        onDiscovery={setDiscoveryFilter}
      />
      <div className="achievements__filter-row" role="group" aria-label="ポジションで絞り込み">
        <span className="achievements__filter-label">ポジション</span>
        {ENEMY_TIER_FILTERS.map(option => (
          <button
            key={option.value}
            type="button"
            aria-pressed={tierFilter === option.value}
            className={'achievements__filter-chip'
              + (tierFilter === option.value ? ' achievements__filter-chip--active' : '')}
            onClick={() => setTierFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      </>)}
      <div className="achievements__scroll">
        {monsters.length === 0 && <p className="achievements__empty">該当するモンスターはいません。</p>}
        <div className="achievements__character-grid">
          {monsters.map(entry => (
            <MonsterTile
              key={entry.id}
              id={entry.id}
              enemy={entry.enemy}
              isDiscovered={entry.isDiscovered}
              cardNames={cardNames}
              cardCatalog={cardCatalog}
              onOpenDeck={() => { if (entry.enemy) setDeckPreview({ enemy: entry.enemy, kind: 'deck' }) }}
              onOpenOpening={() => { if (entry.enemy) setDeckPreview({ enemy: entry.enemy, kind: 'opening' }) }}
            />
          ))}
        </div>
      </div>
      {deckPreview ? (
        // 行動デッキのカード（専用イラストの無い敵カード）は、この敵のドット絵で表示する。
        <CardArtOwnerProvider owner={deckPreview.enemy.imageId ? { kind: 'enemies', imageId: deckPreview.enemy.imageId } : null}>
        <DeckListModal
          title={deckPreview.kind === 'opening'
            ? `${deckPreview.enemy.name}の登場時行動 (${deckPreview.enemy.openingActions?.length ?? 0}枚)`
            : `${deckPreview.enemy.name}の行動デッキ (${expandEnemyDeck(deckPreview.enemy).length}枚)`}
          cardIds={deckPreview.kind === 'opening'
            ? deckPreview.enemy.openingActions ?? []
            : expandEnemyDeck(deckPreview.enemy)}
          catalog={deckPreview.kind === 'opening' ? withOpeningKeyword(cardCatalog) : cardCatalog}
          emptyText={deckPreview.kind === 'opening' ? '登場時行動はありません。' : '行動デッキは空です。'}
          onClose={() => setDeckPreview(null)}
        />
        </CardArtOwnerProvider>
      ) : null}
    </div>
  )
}

/** 敵の立ち絵の枠（内側の幅・高さ）。CSS の .achievements__character-portrait（126×168、枠線 1px）。 */
const MONSTER_FRAME = { width: 124, height: 166 }

/**
 * 敵のドット絵（128×128 の共通キャンバス）を、体の範囲（ビルドが記録した寸法）が枠に大きく収まるよう拡大して置く。
 * 体の高さを枠の 74%、または幅を 86% に合わせる（小さい方。最大 4 倍）。体の中心を枠の中心より少し上に置く（下に種別の帯があるため）。
 */
function monsterPortraitStyle(imageId: string | null | undefined): CSSProperties | undefined {
  const metrics = imageId ? actorMetrics('enemies', imageId) : undefined
  if (!metrics) return undefined
  const bodyWidth = Math.max(1, metrics.footprint)
  const bodyHeight = Math.max(1, metrics.bottom - metrics.top + 1)
  const bodyLeft = metrics.left ?? Math.round((128 - bodyWidth) / 2)
  const scale = Math.min(4, (MONSTER_FRAME.height * 0.74) / bodyHeight, (MONSTER_FRAME.width * 0.86) / bodyWidth)
  const centerX = (bodyLeft + bodyWidth / 2) * scale
  const centerY = ((metrics.top + metrics.bottom) / 2) * scale
  return {
    position: 'absolute',
    width: `${128 * scale}px`,
    height: `${128 * scale}px`,
    maxWidth: 'none',
    left: `${MONSTER_FRAME.width / 2 - centerX}px`,
    top: `${MONSTER_FRAME.height * 0.45 - centerY}px`,
    objectFit: 'fill',
  }
}

function MonsterTile({ id, enemy, isDiscovered, cardNames, cardCatalog, onOpenDeck, onOpenOpening }: {
  id: string
  enemy: EnemyCatalogEntryDto | null
  isDiscovered: boolean
  cardNames: Record<string, string>
  cardCatalog: ReturnType<typeof useCardCatalog>['catalog']
  onOpenDeck: () => void
  onOpenOpening: () => void
}) {
  const shown = isDiscovered && enemy !== null ? enemy : null
  const image = shown?.imageId ? actorSheet('enemies', shown.imageId) : null
  const deckIds = shown ? expandEnemyDeck(shown) : []
  const deck = aggregateDeck(deckIds, cardNames)
  const openingActions = shown?.openingActions ?? []
  return (
    <div
      className={'achievements__character-cell achievements__character-cell--monster'
        + (shown ? '' : ' is-locked')}
      data-enemy-id={id}
    >
      <div className="achievements__character-summary">
        <div className="achievements__character-portrait achievements__character-portrait--monster">
          {shown && image ? (
            <img
              src={image}
              alt=""
              draggable={false}
              style={monsterPortraitStyle(shown.imageId)}
              onError={event => {
                event.currentTarget.hidden = true
                event.currentTarget.nextElementSibling?.removeAttribute('hidden')
              }}
            />
          ) : null}
          <span className="achievements__character-glyph" aria-hidden="true" hidden={!!(shown && image)}>
            {shown ? '☠' : '?'}
          </span>
        </div>
        <div className="achievements__nameplate" data-tier={shown?.tier ?? undefined}>
          {shown?.tier ? (
            <span className="achievements__nameplate-class">{ENEMY_TIER_LABEL[shown.tier]}</span>
          ) : null}
          <strong className="achievements__character-name"><FitText>{shown ? shown.name : '???'}</FitText></strong>
        </div>
        <div className="achievements__character-identity">
          {shown && (
            <ActorStats
              className="achievements__character-stats"
              stats={{
                hp: shown.hp,
                energyPerTurn: shown.energyPerTurn,
                drawPerTurn: shown.drawPerTurn,
                attack: shown.attack,
                defense: shown.defense,
              }}
            />
          )}
        </div>
      </div>
      {shown && (
        <div className="achievements__character-details">
          <CharacterTextSection label="生息地・ポジション">
            <p>
              生息地：{shown.act ? `Act ${shown.act}` : '不明'}<br />
              ポジション：{shown.tier ? ENEMY_TIER_LABEL[shown.tier] : '不明'}
            </p>
          </CharacterTextSection>
          <CharacterTextSection label="キャラクター説明">
            <p>{shown.description?.trim() || 'キャラクター説明は未設定です。'}</p>
          </CharacterTextSection>
          {openingActions.length === 0 ? (
            <CharacterTextSection label="登場時行動">
              <p>なし</p>
            </CharacterTextSection>
          ) : (
            // 登場時行動があれば、行動デッキと同じく「カードを確認」でカードの一覧を開ける。
            <section className="achievements__character-section achievements__character-deck">
              <DeckHeading
                label={`登場時行動 ${openingActions.length}枚`}
                ariaLabel={`${shown.name}の登場時行動（${openingActions.length}枚）を表示`}
                disabled={false}
                onOpen={onOpenOpening}
              />
              {openingActions.map((cardId, index) => (
                <div key={`${cardId}-${index}`} className="achievements__character-action">
                  <strong>{cardCatalog?.[cardId]?.displayName ?? cardCatalog?.[cardId]?.name ?? cardId}</strong>
                  <CharacterAbilityDescription text={cardCatalog?.[cardId]?.description ?? ''} />
                </div>
              ))}
            </section>
          )}
          <section className="achievements__character-section achievements__character-deck">
            <DeckHeading
              label={`行動デッキ ${deckIds.length}枚`}
              ariaLabel={`${shown.name}の行動デッキ（${deckIds.length}枚）を表示`}
              disabled={deckIds.length === 0}
              onOpen={onOpenDeck}
            />
            {deck.length > 0 ? (
              <ul>
                {deck.map(item => (
                  <li key={item.id}>
                    <span>{item.name}</span><strong>×{item.count}</strong>
                  </li>
                ))}
              </ul>
            ) : <p>行動デッキは空です。</p>}
          </section>
        </div>
      )}
    </div>
  )
}

function ArchiveTools({ label, query, onQuery, discovery, onDiscovery }: {
  label: string
  query: string
  onQuery: (value: string) => void
  discovery: DiscoveryFilter
  onDiscovery: (value: DiscoveryFilter) => void
}) {
  return (
    <div className="achievements__tools">
      <label className="achievements__search">
        <span aria-hidden="true">⌕</span>
        <input
          type="search"
          value={query}
          onChange={event => onQuery(event.currentTarget.value)}
          placeholder={`${label}を検索`}
          aria-label={`${label}を検索`}
        />
      </label>
      <div className="achievements__tools-end">
      <div className="achievements__discovery-filter" role="group" aria-label="発見状態で絞り込み">
        {([
          ['all', '全て'],
          ['discovered', '発見済み'],
          ['undiscovered', '未発見'],
        ] as const).map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={discovery === value}
            onClick={() => onDiscovery(value)}
          >
            {text}
          </button>
        ))}
      </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------
   History tab — run rows with expand-on-click detail.
   ------------------------------------------------------------------ */
function HistoryList({ history }: { history: RunResultDto[] }) {
  const [expanded, setExpanded] = useState<string | null>(null)
  if (history.length === 0) {
    return (
      <div className="achievements__panel">
        <div className="achievements__panel-title-row">
          <div className="achievements__panel-title">▸ RUN HISTORY</div>
          <p className="achievements__count">0 件</p>
        </div>
        <p className="achievements__history-empty">履歴なし</p>
      </div>
    )
  }
  return (
    <div className="achievements__panel">
      <div className="achievements__panel-title-row">
        <div className="achievements__panel-title">▸ RUN HISTORY</div>
        <p className="achievements__count">{history.length} 件</p>
      </div>
      <div className="achievements__scroll">
        <ul className="achievements__history">
          {history.map(run => {
            const isOpen = expanded === run.runId
            return (
              <li key={run.runId} className="achievements__history-entry">
                <button
                  className={
                    'achievements__history-summary' + (isOpen ? ' is-open' : '')
                  }
                  onClick={() => setExpanded(isOpen ? null : run.runId)}
                >
                  {`[${run.outcome}] Act${run.actReached} / ${formatPlayTime(run.playSeconds)} / ${run.endedAtUtc}`}
                </button>
                {isOpen && <HistoryDetail run={run} />}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function HistoryDetail({ run }: { run: RunResultDto }) {
  const { names } = useCardCatalog()
  return (
    <div className="achievements__history-detail">
      <p>最終 HP: {run.finalHp}/{run.finalMaxHp}</p>
      <p>最終ゴールド: {run.finalGold}</p>
      <p>最終デッキ: {run.finalDeck.length === 0
        ? '（なし）'
        : run.finalDeck.map((c, index) => (
          <span key={index}>{index > 0 && '、'}{names[c.id] ?? c.id}{c.upgraded && <UpgradeBadge />}</span>
        ))}</p>
      <p>最終レリック数: {run.finalRelics.length}</p>
      <p>見たカード: {run.seenCardBaseIds.length === 0 ? '（なし）' : run.seenCardBaseIds.join(', ')}</p>
      <p>入手レリック: {run.acquiredRelicIds.length === 0 ? '（なし）' : run.acquiredRelicIds.join(', ')}</p>
      <p>入手消耗品: {run.acquiredPotionIds.length === 0 ? '（なし）' : run.acquiredPotionIds.join(', ')}</p>
      <p>遭遇敵: {run.encounteredEnemyIds.length === 0 ? '（なし）' : run.encounteredEnemyIds.join(', ')}</p>
    </div>
  )
}

function formatPlayTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}
