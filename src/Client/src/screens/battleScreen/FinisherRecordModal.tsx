import { usePresentationSettings } from '../../presentation/PresentationContext'
import type { ArtTheme } from '../../presentation/presentationSettings'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getBattleReplay } from '../../api/battle'
import { actorMetrics, actorSheet, cardArt, cardBack, heroUi, potionIcon } from '../../presentation/assets'
import { UpgradeBadge } from '../../components/UpgradeBadge'
import type { BattleReplayEntryDto, FinisherRecordCardDto, FinisherRecordDto } from '../../api/types'
import { Card } from '../../components/Card'
import { CardArtHeroProvider, CardArtOwnerProvider, useCardArtOwner } from '../../components/CardArtOwner'
import { FitText } from '../../components/FitText'
import { useTooltipTarget } from '../../components/Tooltip'
import { toReplayCardDemo } from './dtoAdapter'
import './FinisherRecordModal.css'

export function RecordButtons({ record, afterimage, onOpen }: {
  record?: FinisherRecordDto | null
  afterimage: number
  onOpen: () => void
}) {
  const count = planCount(record, afterimage)
  return (
    <button type="button" className="finisher-record-button battle-log" onClick={onOpen}
      aria-haspopup="dialog" aria-label={count ? `LOG（保存されたアクション${count}枚）` : 'LOG'}>
      LOG{count > 0 && <b>{count}</b>}
    </button>
  )
}

function planCount(record: FinisherRecordDto | null | undefined, afterimage: number) {
  return record?.savedByFinisher || (record?.afterimageStacks ?? afterimage) > 0
    ? record?.cards.length ?? 0 : 0
}

function RecordDialog({ title, onClose, children, navigation, onBack }: {
  title: string
  navigation?: ReactNode
  onBack?: () => void
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    // 捕捉段階で処理し、マップ画面の「ESC でメニュー」に伝わらないようにする。
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (onBack) onBack()
      else onClose()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [onBack, onClose])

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
          {navigation}
          <button type="button" onClick={onClose} aria-label="閉じる">×</button>
        </header>
        {children}
      </section>
    </div>
  )
}

type Action = {
  sequence: number
  kind: 'カード' | 'ポーション' | '戦技' | '奥義'
  name: string
  image: string
  card?: BattleReplayEntryDto['card']
  ability?: BattleReplayEntryDto['ability']
}

function cardAction({ playSequence, card }: FinisherRecordCardDto, theme: ArtTheme, heroId?: string, ownerId?: string): Action {
  return {
    sequence: playSequence, kind: 'カード', name: card.displayName,
    image: cardArt(card.definitionId, heroId, theme, ownerId) ?? cardBack(), card,
  }
}

function logAction(entry: BattleReplayEntryDto, theme: ArtTheme, heroId?: string, ownerId?: string): Action | null {
  const { kind, card, sequence, ability, source } = entry
  if (kind === 'playCard' && card) return cardAction({ playSequence: sequence, card }, theme, heroId, ownerId)
  const id = ability?.definitionId ?? source?.actionDefinitionId ?? entry.note
  const name = ability?.displayName ?? source?.actionDisplayName
  if (kind === 'usePotion') {
    return { sequence, kind: 'ポーション', name: name ?? 'ポーション', image: potionIcon(id ?? 'unknown'), ability }
  }
  if (kind === 'useCharacterSkill') {
    const ultimate = id === 'ultimate'
    const label = ultimate ? '奥義' : '戦技'
    return { sequence, kind: label, name: name ?? label, image: heroUi(heroId, ultimate ? 'ultimate' : 'tactical', theme), ability }
  }
  return null
}

function LogItem({ action, order, heroId, actorImage }: {
  action: Action
  order: number
  heroId?: string
  actorImage?: string
}) {
  const { kind, name, image, card, ability } = action
  const skill = kind === '戦技' || kind === '奥義'
  const owner = useCardArtOwner()
  // 説明はモーダルの外に出るため、行動者のカード絵と使用時点の情報を引き継ぐ。
  const tip = useTooltipTarget(useMemo(() => {
    const costs = [
      ability?.energyCost && `エナジー${ability.energyCost}`,
      ability?.comboGaugeCost && `ゲージ${ability.comboGaugeCost}`,
    ].filter(Boolean).join(' / ')
    return {
      name: skill && name !== kind ? `${kind}：${name}` : name,
      statusLine: card ? (
        <div className="battle-log-card tip__card">
          <CardArtOwnerProvider owner={owner}>
            <CardArtHeroProvider heroId={heroId}>
              <Card {...toReplayCardDemo(card)} detailsDisabled />
            </CardArtHeroProvider>
          </CardArtOwnerProvider>
        </div>
      ) : costs && `${costs}消費`,
      desc: card?.description ?? ability?.description ?? 'この記録には効果の詳細がありません。',
    }
  }, [ability, card, heroId, kind, name, owner, skill]))

  return (
    <li tabIndex={0} {...tip}>
      <span className="battle-log-art">
        <img src={image} alt="" draggable={false} />
        {skill && actorImage && <img className="battle-log-actor" src={actorImage} alt="" draggable={false} />}
        <b>{order}</b>
      </span>
      <FitText>{name}{card?.isUpgraded && <UpgradeBadge />}</FitText>
    </li>
  )
}

export function BattleLogModal({ accountId, participantId, actorInstanceId, turn, history, subject, heroId, actorImage,
  record, afterimage = 0, plannedIntent, onClose }: {
  accountId: string
  participantId?: string
  actorInstanceId?: string
  turn: number
  history: readonly FinisherRecordCardDto[]
  subject?: string
  actorImage?: string
  heroId?: string
  record?: FinisherRecordDto | null
  afterimage?: number
  plannedIntent?: ReactNode
  onClose: () => void
}) {
  const { settings: { artTheme } } = usePresentationSettings()
  const ownerId = useCardArtOwner()?.imageId
  const [log, setLog] = useState<Map<number, Action[]> | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [plan, setPlan] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    if (!participantId && !actorInstanceId) return
    getBattleReplay(accountId, { participantId, actorInstanceId }).then(({ entries }) => {
      if (cancelled) return
      const turns = new Map<number, Action[]>()
      for (const entry of entries) {
        // 本人の決定だけを確定順に残す。被効果、解決、残光の再実行は混ぜない。
        if (entry.viewKind !== 'action') continue
        if (participantId && entry.participantId !== participantId) continue
        if (actorInstanceId && entry.actorInstanceId !== actorInstanceId) continue
        const action = logAction(entry, artTheme, heroId, ownerId)
        if (!action) continue
        const actions = turns.get(entry.turn) ?? []
        actions.push(action)
        turns.set(entry.turn, actions)
      }
      setLog(turns)
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [accountId, participantId, actorInstanceId, heroId, attempt, artTheme, ownerId])

  // 初回と非同期取得後だけ末尾へ。閲覧中に過去のターンから引き戻さない。
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [log, plan])

  if (plan) return (
    <ReplayPlanModal record={record ?? null} afterimage={afterimage} plannedIntent={plannedIntent}
      onBack={() => setPlan(false)} onClose={onClose} />
  )

  const unavailable = failed || (!participantId && !actorInstanceId)
  const groups = new Map(log)
  // 記録取得前や通信失敗時は、取得できていないターンを空扱いしない。
  if (log) {
    for (let number = 1; number <= turn; number++) {
      if (!groups.has(number)) groups.set(number, [])
    }
  }
  const current = groups.get(turn) ?? []
  const recorded = current.filter(action => action.card).length
  if (history.length > recorded) {
    groups.set(turn, [...current, ...history.slice(recorded).map(item => cardAction(item, artTheme, heroId, ownerId))])
  }
  const count = planCount(record, afterimage)
  const stand = actorImage ?? (heroId && actorMetrics('heroes', heroId) ? actorSheet('heroes', heroId) : undefined)
  return (
    <RecordDialog title="LOG" onClose={onClose} navigation={
      <button type="button" className="record-nav" onClick={() => setPlan(true)}>
        保存されたアクション · {count}
      </button>
    }>
      <p className="finisher-record__note">
        {subject && `${subject}\u3000·\u3000`}
        {unavailable ? '全ターンの記録を取得できません。現在のターンのカードのみ表示します。'
          : log ? 'カード、ポーション、戦技、奥義を使用順に表示します。' : '記録を読み込み中…'}
        {failed && <button type="button" onClick={() => { setFailed(false); retry(n => n + 1) }}>RETRY</button>}
      </p>
      <div className="battle-log-list" ref={list}>
        {[...groups].sort(([a], [b]) => a - b).map(([number, actions]) => (
          <section key={number} className="battle-log-turn">
            <h3>TURN {number}</h3>
            {actions.length ? <ol aria-label={`ターン${number}の行動`} tabIndex={0}>
              {actions.map((action, index) => (
                <LogItem key={`${action.sequence}:${index}`} action={action} order={index + 1}
                  heroId={heroId} actorImage={stand} />
              ))}
            </ol> : <p>—</p>}
          </section>
        ))}
        {!groups.size && (log || unavailable) && <p className="finisher-record__empty">まだ行動していません。</p>}
      </div>
    </RecordDialog>
  )
}

export function ReplayPlanModal({ record, afterimage, onClose, onBack, plannedIntent }: {
  onBack?: () => void
  record: FinisherRecordDto | null
  afterimage: number
  onClose: () => void
  plannedIntent?: ReactNode
}) {
  const stacks = record?.afterimageStacks ?? afterimage
  const cards = stacks > 0 || record?.savedByFinisher ? record?.cards ?? [] : []
  return (
    <RecordDialog title="保存されたアクション" onClose={onClose} onBack={onBack} navigation={
      onBack && <button type="button" className="record-nav" onClick={onBack}>‹ LOG</button>
    }>
      {cards.length > 0 ? (
        <p className="finisher-record__note">
          {record?.savedByFinisher && '終撃で保存　·　'}
          {stacks > 0
            ? `残光${stacks}\u3000攻撃終了時に、${cards.length}枚を番号順に${stacks}回ずつ再実行します。`
            : '残光を得ると、攻撃終了時に番号順に再実行します。'}
        </p>
      ) : <p className="finisher-record__empty">保存されたアクションはありません。</p>}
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
      <RecordCards entries={cards} />
    </RecordDialog>
  )
}

function RecordCards({ entries }: {
  entries: readonly FinisherRecordCardDto[]
}) {
  return (
    <ol className="finisher-record__cards">
      {entries.map((entry, index) => {
        const card = entry.card
        const order = index + 1
        return (
          <li
            key={`${entry.playSequence}:${card.cardInstanceId}`}
            className="is-afterimage-saved"
            data-afterimage-order={order}
          >
            <span className="finisher-record__order" aria-label={`残光の再実行順 ${order}`}>
              {order}
            </span>
            <Card {...toReplayCardDemo(card)} />
          </li>
        )
      })}
    </ol>
  )
}
