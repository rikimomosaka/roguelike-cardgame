import { useEffect, useState, type ReactNode } from 'react'
import { getBattleReplay } from '../../api/battle'
import type { FinisherRecordCardDto, FinisherRecordDto } from '../../api/types'
import { Card } from '../../components/Card'
import type { CardType } from '../../components/Card'
import { rarityCodeFromName } from '../../components/rarity'
import './FinisherRecordModal.css'

export function RecordButtons({ record, afterimage, onOpen }: {
  record?: FinisherRecordDto | null
  afterimage: number
  onOpen: (view: 'log' | 'plan') => void
}) {
  const count = record?.cards.length ?? 0
  return (
    <>
      <button type="button" className="finisher-record-button battle-log" onClick={() => onOpen('log')}
        aria-haspopup="dialog">ログ</button>
      {((record?.afterimageStacks ?? afterimage) > 0 || record?.savedByFinisher) && (
        <button type="button" className="finisher-record-button battle-plan" onClick={() => onOpen('plan')}
          aria-haspopup="dialog" aria-label={`再生予定（${count}枚）`}>
          再生予定 <b>{count}</b>
        </button>
      )}
    </>
  )
}

function RecordDialog({ title, onClose, children }: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    // 捕捉段階で処理し、マップ画面の「ESC でメニュー」に伝わらないようにする。
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [onClose])

  return (
    <div className="finisher-record__backdrop" role="presentation" onClick={onClose}>
      <section
        className="finisher-record__modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="finisher-record-title"
        onClick={event => event.stopPropagation()}
      >
        <header className="finisher-record__header">
          <div>
            <h2 id="finisher-record-title">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="閉じる">×</button>
        </header>
        {children}
      </section>
    </div>
  )
}

type TurnLog = { turn: number; cards: FinisherRecordCardDto[] }

export function BattleLogModal({ accountId, participantId, actorInstanceId, turn, history, subject, onClose }: {
  accountId: string
  participantId?: string
  actorInstanceId?: string
  turn: number
  history: readonly FinisherRecordCardDto[]
  subject?: string
  onClose: () => void
}) {
  const [log, setLog] = useState<TurnLog[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let cancelled = false
    // 開いた時とターン更新時に全ターンを取得。対象者が受けた効果や残光の再実行は使用履歴に混ぜない。
    if (!participantId && !actorInstanceId) return
    getBattleReplay(accountId, { participantId, actorInstanceId }).then(({ entries }) => {
      if (cancelled) return
      const turns = new Map<number, FinisherRecordCardDto[]>()
      for (const entry of entries) {
        if (entry.kind !== 'playCard' || !entry.card || entry.viewKind !== 'action') continue
        if (participantId && entry.participantId !== participantId) continue
        if (actorInstanceId && entry.actorInstanceId !== actorInstanceId) continue
        const cards = turns.get(entry.turn) ?? []
        cards.push({ playSequence: entry.sequence, card: entry.card })
        turns.set(entry.turn, cards)
      }
      setLog(Array.from(turns, ([turn, cards]) => ({ turn, cards })).reverse())
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [accountId, participantId, actorInstanceId, attempt])

  const unavailable = failed || (!participantId && !actorInstanceId)
  const groups = log ?? []
  // 記録にまだ届いていない現在ターンは表示中の状態で補う。同一カードの複数使用も残す。
  const current = groups.find(group => group.turn === turn)
  const visible = history.length > (current?.cards.length ?? 0)
    ? [{ turn, cards: history }, ...groups.filter(group => group.turn !== turn)]
    : groups
  return (
    <RecordDialog title="ログ" onClose={onClose}>
      <p className="finisher-record__note">
        {subject && `${subject}　·　`}
        {unavailable ? '全ターンの記録を取得できません。現在のターンのみ表示します。'
          : log ? '戦闘開始から使用したカードを、ターンごとに使用順で表示します。' : '記録を読み込み中…'}
        {failed && <button type="button" onClick={() => { setFailed(false); retry(n => n + 1) }}>再読み込み</button>}
      </p>
      {visible.map(group => (
        <section key={group.turn} className="battle-log-turn">
          <h3>ターン {group.turn} <small>{group.cards.length}枚</small></h3>
          <RecordCards entries={group.cards} />
        </section>
      ))}
      {!visible.length && (log || unavailable) && <p className="finisher-record__empty">まだカードを使っていません。</p>}
    </RecordDialog>
  )
}

export function ReplayPlanModal({ record, afterimage, onClose, plannedIntent }: {
  record: FinisherRecordDto | null
  afterimage: number
  onClose: () => void
  plannedIntent?: ReactNode
}) {
  const stacks = record?.afterimageStacks ?? afterimage
  const cards = stacks > 0 || record?.savedByFinisher ? record?.cards ?? [] : []
  return (
    <RecordDialog title="再生予定" onClose={onClose}>
      {cards.length > 0 ? (
        <p className="finisher-record__note">
          {record?.savedByFinisher && '終撃で保存　·　'}
          {stacks > 0
            ? `残光${stacks}　攻撃終了時に、${cards.length}枚を番号順に${stacks}回ずつ再実行します。`
            : '残光を得ると、攻撃終了時に番号順に再実行します。'}
        </p>
      ) : <p className="finisher-record__empty">現在、再生予定のカードはありません。</p>}
      {plannedIntent ? (
        <section className="finisher-record__planned" aria-label="残光の予定アタック値">
          <h3>残光の予定アタック値</h3>
          {plannedIntent}
        </section>
      ) : record?.isPlannedAfterimageIntentAvailable === false ? (
        <section className="finisher-record__planned" aria-label="残光の予定アタック値">
          <h3>残光の予定アタック値</h3>
          <p>後続効果により予定値を算出できません。</p>
        </section>
      ) : record?.isPlannedAfterimageIntentAvailable === true
        && record.plannedAfterimageIntent === null ? (
        <section className="finisher-record__planned" aria-label="残光の予定アタック値">
          <h3>残光の予定アタック値</h3>
          <p>現在の状態では予定アタックはありません。</p>
        </section>
      ) : null}
      <RecordCards entries={cards} planned />
    </RecordDialog>
  )
}

function RecordCards({ entries, planned = false }: {
  entries: readonly FinisherRecordCardDto[]
  planned?: boolean
}) {
  return (
    <ol className="finisher-record__cards">
      {entries.map((entry, index) => {
        const card = entry.card
        const order = planned ? index + 1 : undefined
        return (
          <li
            key={`${entry.playSequence}:${card.cardInstanceId}`}
            className={order ? 'is-afterimage-saved' : undefined}
            data-afterimage-order={order}
          >
            {order ? (
              <span className="finisher-record__order" aria-label={`残光の再実行順 ${order}`}>
                {order}
              </span>
            ) : null}
            <Card
              cardId={card.definitionId}
              name={card.displayName}
              cost={card.currentCost}
              costOrig={card.currentCost !== card.originalCost
                ? card.originalCost
                : null}
              costOriginal={card.originalCost}
              costChanges={card.costChanges.map(change => ({
                kind: isCostChangeKind(change.kind) ? change.kind : 'unknown',
                value: change.value,
                sourceId: change.sourceId,
                sourceName: change.sourceName,
              }))}
              type={cardType(card.cardType)}
              rarity={rarityCodeFromName(card.rarity) ?? 'c'}
              poolClass={card.poolClass ?? null}
              upgraded={card.isUpgraded}
              description={card.description}
            />
          </li>
        )
      })}
    </ol>
  )
}

function cardType(value: string): CardType {
  switch (value.toLowerCase()) {
    case 'attack': return 'attack'
    case 'power': return 'power'
    case 'unit': return 'unit'
    case 'curse': return 'curse'
    case 'status': return 'status'
    default: return 'skill'
  }
}

function isCostChangeKind(
  value: string,
): value is 'fixed' | 'modifier' | 'status' | 'combo' | 'trait' | 'unknown' {
  return value === 'fixed'
    || value === 'modifier'
    || value === 'status'
    || value === 'combo'
    || value === 'trait'
    || value === 'unknown'
}
