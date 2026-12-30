// src/Client/src/v2/screens/CodexScreen.tsx
// 図鑑（出会ったユニット・カード・レリック・ポーション・エネミー、持ち帰ったカード、旅の記録）。中身は v1 と同じ記録。
// 古い書庫の、窓から光の差す床に、選んだ物が呼び出される。
import { useEffect, useMemo, useState } from 'react'
import { getBestiary } from '../../api/bestiary'
import { getHistory } from '../../api/history'
import type { BestiaryDto, RunResultDto } from '../../api/types'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { useAccount } from '../../context/AccountContext'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useBackKey } from '../ui/useBackKey'
import { usePlace } from '../world/world'
import { CardsPage } from './codex/CardsPage'
import { withKyoshokuIds, withKyoshokuMet } from '../../presentation/kyoshokuFoes'
import { CODEX_TABS, codexCards, tallyOf, type CodexTab } from './codex/codexModel'
import { FoePage } from './codex/FoePage'
import { GoodsPage } from './codex/GoodsPage'
import { CollectionPage, HistoryPage } from './codex/HistoryPage'
import { PeoplePage } from './codex/PeoplePage'
import { glossary, termCount } from './codex/terms'
import { TermsPage } from './codex/TermsPage'
import { ResultScreen } from './ResultScreen'
import '../styles/codex.css'

type Records = { bestiary: BestiaryDto; history: RunResultDto[] }
/** 用語の数（タブに出す。用語の表は、動いている間に変わらない）。 */
const TERM_COUNT = termCount(glossary())

export function CodexScreen({ onBack }: { onBack: () => void }) {
  const { accountId } = useAccount()
  const { catalog, names } = useCardCatalog()
  const [records, setRecords] = useState<Records | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [tab, setTab] = useState<CodexTab>('people')
  const [past, setPast] = useState<RunResultDto | null>(null)
  // 旅の記録を開いている間は、結果の画面が場所を決める。
  usePlace(past ? null : 'codex')
  useBackKey(past ? null : onBack)

  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    // 旅の記録だけ読めない時は、空として出す（図鑑は見られるように）。
    Promise.all([getBestiary(accountId), getHistory(accountId).catch((): RunResultDto[] => [])])
      .then(([bestiary, history]) => { if (!cancelled) setRecords({ bestiary, history }) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [accountId, attempt])

  const bestiary = records?.bestiary
  const cards = useMemo(
    () => (bestiary ? codexCards(bestiary.allKnownCardBaseIds, bestiary.discoveredCardBaseIds, catalog, names, bestiary.playerCharacters) : []),
    [bestiary, catalog, names])
  const tally = useMemo(() => (bestiary ? tallyOf({
    ...bestiary,
    allKnownEnemyIds: [...withKyoshokuIds(bestiary.allKnownEnemyIds)],
    encounteredEnemyIds: [...withKyoshokuMet(bestiary.encounteredEnemyIds, bestiary.allKnownEnemyIds)],
  }, cards) : {}), [bestiary, cards])
  const whole = Object.values(tally).reduce((sum, entry) => ({ known: sum.known + entry.known, total: sum.total + entry.total }), { known: 0, total: 0 })
  const ratio = whole.total > 0 ? whole.known / whole.total : 0

  if (past) {
    return (
      <CardArtHeroProvider heroId={past.characterId}>
        <ResultScreen result={past} past onBack={() => setPast(null)} />
      </CardArtHeroProvider>
    )
  }

  return (
    <main className="kv-screen kv-codex">
      <h1 className="kv-ribbon kv-codex__title">
        図鑑
        {bestiary && <small role="img" aria-label={`全部で${whole.total}のうち、${whole.known}に出会った`}>{Math.floor(ratio * 100)}%</small>}
      </h1>
      <div className="kv-codex__tabs kv-toggle" role="tablist" aria-label="図鑑の種類">
        {CODEX_TABS.map(({ id, label }) => {
          const count = tally[id]
          const plain = id === 'collection' ? bestiary?.summonCollection?.length ?? 0 : id === 'terms' ? TERM_COUNT : records?.history.length ?? 0
          return (
            <button key={id} type="button" role="tab" className="kv-codex__tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
              {bestiary && <small>{count ? <>{count.known}<i>/{count.total}</i></> : plain}</small>}
            </button>
          )
        })}
      </div>
      <button type="button" className="kv-btn kv-backbtn" onClick={onBack}>戻る</button>
      {failed ? (
        <div className="kv-win kv-codex__empty" role="alert">
          <p>図鑑を読み込めませんでした。サーバーにつながっているか確かめて、もう一度読み込んでください。</p>
          <button type="button" className="kv-btn" onClick={() => { setFailed(false); setAttempt(value => value + 1) }}>もう一度読み込む</button>
        </div>
      ) : !records || !bestiary ? (
        <p className="kv-win kv-codex__empty">読み込んでいます…</p>
      ) : (
        <div className="kv-codex__page" role="tabpanel" aria-label={CODEX_TABS.find(entry => entry.id === tab)?.label} key={tab}>
          {tab === 'people' && <PeoplePage people={bestiary.playerCharacters} />}
          {tab === 'cards' && <CardsPage cards={cards} people={bestiary.playerCharacters} />}
          {tab === 'relics' && <GoodsPage kind="relics" allIds={bestiary.allKnownRelicIds} discovered={bestiary.discoveredRelicIds} />}
          {tab === 'potions' && <GoodsPage kind="potions" allIds={bestiary.allKnownPotionIds} discovered={bestiary.discoveredPotionIds} />}
          {tab === 'enemies' && <FoePage bestiary={bestiary} />}
          {tab === 'terms' && <TermsPage />}
          {tab === 'collection' && <CollectionPage cardIds={bestiary.summonCollection ?? []} />}
          {tab === 'history' && <HistoryPage runs={records.history} onOpen={setPast} />}
        </div>
      )}
    </main>
  )
}
