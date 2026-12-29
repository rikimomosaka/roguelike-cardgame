import { useState, type ReactNode } from 'react'
import { eventIllustration } from '../presentation/assets'
import { dedicatedEventArt } from '../presentation/eventScenery'
import { AmbientScene } from '../components/ambient/AmbientScene'
import type { EventCardSelectionDto, EventInstanceDto } from '../api/types'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { cardDisplay } from '../components/cardDisplay'
import { Popup } from '../components/Popup'
import { useCardCatalog } from '../hooks/useCardCatalog'
import { ActStartRelicScreen } from './ActStartRelicScreen'
import './EventScreen.css'
import './RestScreen.css'

type Props = {
  variant?: string
  bottleSpace?: boolean
  event: EventInstanceDto
  onChoose: (choiceIndex: number) => void | Promise<void>
  onClose: () => void
  /** 複数キャラのランの投票の様子: 選択肢の番号 → 票を入れた人の名前。 */
  votes?: Record<number, string[]>
  /**
   * ルームのラン: 自分が仮に選んでいる選択肢（みんなが選び終えると一斉に確定する。それまでは入れ直せる）。
   */
  myPick?: number | null
  /** ルームのラン: 枠を押した位置（枠の左上からの割合）を知らせる。 */
  onTap?: (x: number, y: number) => void
  /** 枠いっぱいに重ねる物（ほかの人のピン）。 */
  overlay?: ReactNode
  /** 保留中のカード選択に答える（削除・強化・複製・変化）。 */
  onSelectCards?: (deckIndices: number[]) => void | Promise<void>
  /** 保留中のレリック選択に答える。 */
  onChooseRelic?: (relicId: string) => void | Promise<void>
  relicNames?: Record<string, string>
  relicEffectTexts?: Record<string, string>
  relicFlavors?: Record<string, string>
}

export function EventScreen({
  event, variant, bottleSpace = true, onChoose, onClose, votes, myPick, onTap, overlay,
  onSelectCards, onChooseRelic, relicNames, relicEffectTexts, relicFlavors,
}: Props) {
  const resolved = event.chosenIndex !== null
  const [pendingChoice, setPendingChoice] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dedicated = variant ?? dedicatedEventArt.get(event.eventId)
  const art = (import.meta.env.DEV && typeof window !== 'undefined' && window.developmentArt?.['events/'+event.eventId])
    || (dedicated && eventIllustration(dedicated))
  const isShadyMerchant = event.eventId === 'shady_merchant'
  const pendingCards = event.pendingCardSelection ?? null
  const pendingRelic = event.pendingRelicSelection ?? null
  const selectionPending = pendingCards !== null || pendingRelic !== null
  // 結果文はサーバーが決める（確率分岐の結果を含む）。古いサーバーでは選択肢の結果文。
  const chosen = event.chosenIndex === null
    ? undefined
    : event.choices.find((c, i) => (c.index ?? i) === event.chosenIndex)
  const message = resolved
    ? event.resultMessage ?? chosen?.resultMessage ?? event.startMessage
    : event.startMessage

  async function handleChoose(choiceIndex: number) {
    if (pendingChoice !== null || resolved) return
    setError(null)
    setPendingChoice(choiceIndex)
    try {
      await onChoose(choiceIndex)
    } catch {
      setError('選択を確定できませんでした。もう一度お試しください。')
    } finally {
      setPendingChoice(null)
    }
  }

  const phase = selectionPending
    ? 'selecting'
    : resolved ? 'resolved' : pendingChoice !== null ? 'pending' : error ? 'error' : 'choosing'
  return (
    <>
      <Popup
        open
        variant="modal"
        title={event.name}
        width={720}
      >
        <div
          className="ev-frame"
          data-event={event.eventId}
          data-state={phase}
          aria-busy={pendingChoice !== null}
          onPointerDownCapture={onTap ? (pointer) => {
            const rect = pointer.currentTarget.getBoundingClientRect()
            if (rect.width > 0 && rect.height > 0)
              onTap((pointer.clientX - rect.left) / rect.width, (pointer.clientY - rect.top) / rect.height)
          } : undefined}
        >
          {overlay}
          {/* 背景はイベント ID から決める（public/assets/backgrounds/events/<id>.png）。CSS の追加は不要。 */}
          <div
            className="ev-bg"
            aria-hidden="true"
            style={{ backgroundImage: art ? `url('${art}')` : `url('/assets/backgrounds/events/${event.backgroundId ?? event.eventId}.png')` }}
          />
          {/* 背景の控えめな演出（灯りのゆらぎ・漂う粒など）。背景と同じ範囲に重ねる。 */}
          <AmbientScene className="ev-ambient" scene={`event_${dedicated ?? event.backgroundId ?? event.eventId}`} />
          <div className="ev-narrative-wrap">
            <span className="ev-phase" aria-live="polite">
              {phase === 'selecting' ? '選択してください'
                : phase === 'pending' ? '運命を確定中…'
                : phase === 'resolved' ? '選択の結果' : '選択してください'}
            </span>
            <p className="ev-narrative">{message}</p>
            {error && <p className="ev-error" role="alert">{error}</p>}
          </div>
          <div className="ev-actions">
            {!resolved && event.sharedDecision && (
              <p className="ev-vote-note">全員で 1 つの答えにそろえます。全員の票がそろうと決まります（同じ数ならホストの票）。</p>
            )}
            <ul className="ev-choices">
              {event.choices.map((c, i) => {
                const index = c.index ?? i
                const isChosen = event.chosenIndex === index
                const isMyPick = !resolved && myPick === index
                const pending = pendingChoice === index
                const disabled = resolved || pendingChoice !== null || !c.conditionMet
                return (
                  <li key={index}>
                    <button
                      type="button"
                      className={
                        'ev-choice'
                        + (isChosen || isMyPick ? ' ev-choice--chosen' : '')
                        + (pending ? ' ev-choice--pending' : '')
                      }
                      onClick={() => void handleChoose(index)}
                      disabled={disabled}
                    >
                      <span className="ev-choice__label">
                        {c.label}
                        {!resolved && !bottleSpace && event.eventId === 'alchemist_workshop' && index === 0
                          && <strong>{'\u3000'}縦2マスの空きがありません。見送っても返金されません。</strong>}
                        {!isShadyMerchant && c.conditionSummary ? `（${c.conditionSummary}）` : ''}
                      </span>
                      {!resolved && votes?.[index]?.length ? (
                        <span className="ev-choice__votes">票: {votes[index].join('・')}</span>
                      ) : null}
                      {isMyPick && !pending && (
                        <span className="ev-choice__votes">選んだ（みんなを待っています）</span>
                      )}
                      {pending && <span className="ev-choice__pending" role="status">処理中…</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="ev-close-wrap">
              <Button
                onClick={() => onClose()}
                aria-label="Close"
                disabled={pendingChoice !== null || selectionPending}
              >
                閉じる
              </Button>
            </div>
          </div>
        </div>
      </Popup>
      {pendingCards && onSelectCards && (
        <EventCardPicker key={pendingCards.prompt + pendingCards.candidates.length} selection={pendingCards} onConfirm={onSelectCards} />
      )}
      {pendingRelic && onChooseRelic && (
        <ActStartRelicScreen
          title={pendingRelic.prompt}
          choices={pendingRelic.relicIds}
          relicNames={relicNames ?? {}}
          relicEffectTexts={relicEffectTexts}
          relicFlavors={relicFlavors}
          onChoose={onChooseRelic}
        />
      )}
    </>
  )
}

const OPERATION_LABEL: Record<EventCardSelectionDto['operation'], string> = {
  remove: '削除',
  upgrade: '強化',
  duplicate: '複製',
  transform: '変化',
  engrave: '刻印',
}

/** イベントの「カードを選ぶ」画面。count 枚選んで決定する（休憩所の強化と同じカードの並べ方）。 */
function EventCardPicker({ selection, onConfirm }: {
  selection: EventCardSelectionDto
  onConfirm: (deckIndices: number[]) => void | Promise<void>
}) {
  const { names, catalog } = useCardCatalog()
  const [picked, setPicked] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const label = OPERATION_LABEL[selection.operation] ?? '選択'
  const ready = picked.length === selection.count

  function toggle(deckIndex: number) {
    if (busy) return
    setPicked(prev => prev.includes(deckIndex)
      ? prev.filter(i => i !== deckIndex)
      : selection.count === 1
        ? [deckIndex]
        : prev.length >= selection.count ? prev : [...prev, deckIndex])
  }

  async function confirm() {
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(picked)
    } catch {
      setError(`${label}できませんでした。もう一度お試しください。`)
      setBusy(false)
    }
  }

  return (
    <Popup
      open
      variant="picker"
      panelClassName="rest-upgrade-popup ev-card-picker"
      title={selection.prompt}
      subtitle={`${picked.length} / ${selection.count} 枚選択中`}
      width={640}
      closeOnEsc={false}
      footer={
        <Button onClick={() => void confirm()} disabled={!ready || busy} aria-label="決定">
          {busy ? '処理中…' : `${label}する`}
        </Button>
      }
    >
      {error && <p className="ev-error" role="alert">{error}</p>}
      <ul className="rs-picker-body">
        {selection.candidates.map(candidate => {
          const name = names[candidate.cardId] ?? candidate.cardId
          const disp = cardDisplay(candidate.cardId, catalog, name, candidate)
          const isPicked = picked.includes(candidate.deckIndex)
          return (
            <li key={candidate.deckIndex} className="rs-picker-item" data-picked={isPicked ? 'true' : 'false'}>
              <button
                type="button"
                className={`rs-picker-card${isPicked ? ' ev-card-picker__card--picked' : ''}`}
                onClick={() => toggle(candidate.deckIndex)}
                aria-pressed={isPicked}
                aria-label={`${name}を${label}`}
                disabled={busy}
              >
                <Card
                  cardId={candidate.cardId}
                  name={disp.name}
                  cost={disp.cost}
                  type={disp.type}
                  rarity={disp.rarity}
                  poolClass={disp.poolClass}
                  description={disp.description}
                  upgradedDescription={disp.upgradedDescription}
                  upgraded={candidate.upgraded}
                />
                {/* 枠だけを光らせる。文字は出さない（今までも絵の下に隠れて見えていなかったが、全面が絵のレジェンダリーでだけ見えてしまっていた）。 */}
<span className="rs-picker-card__overlay" aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
    </Popup>
  )
}
