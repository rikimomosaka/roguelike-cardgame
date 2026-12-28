// src/Client/src/v2/screens/codex/HistoryPage.tsx
// 図鑑・旅の記録と、持ち帰ったサモンカード。
import { useMemo } from 'react'
import type { RunResultDto } from '../../../api/types'
import { useCharacterCatalog } from '../../../hooks/useCharacterCatalog'
import { CardFace } from '../../ui/CardFace'
import { Portrait } from '../../ui/kv'
import { VERDICT, formatPlayTime } from '../../ui/labels'
import { useShelfScale } from '../../ui/useStageSize'
import { heroTallies } from '../recap'
import { endedAt } from './codexModel'

export function HistoryPage({ runs, onOpen }: { runs: readonly RunResultDto[]; onOpen: (run: RunResultDto) => void }) {
  const { names } = useCharacterCatalog()
  const tallies = useMemo(() => heroTallies(runs), [runs])
  if (runs.length === 0) return <p className="kv-win kv-codex__empty">まだ旅の記録はありません。旅を終えると、ここに残ります。</p>
  return (
    <section className="kv-win kv-wholepage kv-pastbook" aria-label="旅の記録の一覧">
      {/* キャラクターごとの通算（screens/recap.ts）。旅の記録を数えるだけで、点数は出さない。 */}
      <ul className="kv-tallies kv-scroll" aria-label="キャラクターごとの通算">
        {tallies.map((tally) => {
          const name = names[tally.characterId] ?? tally.characterId
          return (
            <li key={tally.characterId} className="kv-tally" aria-label={`${name}の通算`}>
              <Portrait characterId={tally.characterId} className="kv-tally__face" />
              <b className="kv-tally__name">{name}</b>
              <span className="kv-tally__fact"><small>旅</small><b>{tally.runs}</b><small>回</small></span>
              <span className="kv-tally__fact" data-outcome="Cleared"><small>踏破</small><b>{tally.cleared}</b></span>
              <span className="kv-tally__fact" data-outcome="Returned"><small>帰還</small><b>{tally.returned}</b></span>
              <span className="kv-tally__fact"><small>最高</small><b>第{tally.bestAct}層</b></span>
            </li>
          )
        })}
      </ul>
      <ul className="kv-pastruns kv-scroll">
        {runs.map((run) => {
          const verdict = VERDICT[run.outcome] ?? VERDICT.Abandoned
          const name = names[run.characterId] ?? run.characterId
          return (
            <li key={`${run.runId}:${run.endedAtUtc}`}>
              <button type="button" className="kv-pastrun" aria-label={`${name}の旅（${verdict.title}）を見る`} onClick={() => onOpen(run)}>
                <Portrait characterId={run.characterId} className="kv-pastrun__face" />
                <span className="kv-pastrun__who"><b>{name}</b><small>{endedAt(run.endedAtUtc)}</small></span>
                <b className="kv-pastrun__verdict" data-outcome={run.outcome}>{verdict.title}</b>
                <span className="kv-pastrun__fact"><small>到達</small><b>第{run.actReached}層</b></span>
                <span className="kv-pastrun__fact"><small>踏んだマス</small><b>{run.nodesVisited}</b></span>
                <span className="kv-pastrun__fact"><small>時間</small><b>{formatPlayTime(run.playSeconds)}</b></span>
                <span className="kv-pastrun__fact"><small>デッキ</small><b>{run.finalDeck.length}枚</b></span>
                <span className="kv-pastrun__fact"><small>レリック</small><b>{run.finalRelics.length}個</b></span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function CollectionPage({ cardIds }: { cardIds: readonly string[] }) {
  const scale = useShelfScale(1.2, 1.7)
  if (cardIds.length === 0) {
    return (
      <p className="kv-win kv-codex__empty">
        まだ持ち帰ったサモンカードはありません。
        層のボスを倒して帰還するか、最後の層まで越えると、旅で手に入れたサモンカードがここに並びます。
      </p>
    )
  }
  return (
    <section className="kv-win kv-wholepage" aria-label="持ち帰ったサモンカード">
      <div className="kv-deckgrid kv-scroll">
        {cardIds.map((id, index) => <CardFace key={`${id}:${index}`} cardId={id} scale={scale} />)}
      </div>
    </section>
  )
}
