// src/Client/src/v2/run/EventLayer.tsx
// イベント。画面いっぱいの景色の中で、下の会話の窓に文が出て、その上の窓から行動を選ぶ（窓は、絵の主役と反対の側に置く）。
// 会話の窓は、つかさの会話と同じ枠・同じ行数（人物は出さない）。窓を押しても、文が進むだけで、選ぶ・閉じるは起きない。
// カード・レリックを選ぶ時は、その場で窓を重ねる。
import { useEffect } from 'react'
import { chooseEvent, chooseEventRelic, selectEventCards } from '../../api/event'
import type { EventCardSelectionDto, EventInstanceDto, RunStateDto } from '../../api/types'
import type { CardChangeKind } from '../../components/cardChanges'
import { canFitBottle } from '../../components/packLayout'
import { DeckSelectSheet, type DeckChoice } from '../ui/DeckSelectSheet'
import { Sheet } from '../ui/kv'
import { Typed } from '../ui/Typed'
import { NEXT_KEYS, SAY_ROWS, useReading } from '../ui/useReading'
import { choicesSide } from '../world/places'
import type { EventVotes } from './party'
import { RelicChoice } from './RelicChoice'
import type { RunTools } from './runTools'
import { Scene } from './Scene'
import { Voters } from './Voters'

const OPERATION: Readonly<Record<EventCardSelectionDto['operation'], string>> = {
  remove: '削除', upgrade: '強化', duplicate: '複製', transform: '変化', engrave: '刻印',
}

/**
 * カードを選ぶ窓に並べるカード。強化では、デッキの全部をデッキの順に並べる（デッキの釣り合いを見ながら選ぶ）:
 * 候補でないカード（強化できない・イベントの条件に合わない）は、暗く出て選べない。ほかの操作は、候補だけ。
 * 候補がデッキと食い違う時は、候補だけを出す（選べないカードを、選べるように見せない）。
 */
function eventCardChoices(cards: EventCardSelectionDto, deck: RunStateDto['deck'] | undefined): DeckChoice[] {
  const candidates: DeckChoice[] = cards.candidates.map(card => ({
    deckIndex: card.deckIndex, cardId: card.cardId, upgraded: card.upgraded,
    instance: { description: card.description, upgradedDescription: card.upgradedDescription },
  }))
  if (cards.operation !== 'upgrade' || !deck || candidates.some(card => deck[card.deckIndex]?.id !== card.cardId)) return candidates
  const open = new Map(candidates.map(card => [card.deckIndex, card]))
  return deck.map((card, deckIndex) => open.get(deckIndex) ?? { deckIndex, cardId: card.id, upgraded: card.upgraded, instance: card, locked: true })
}

/** 何人かで決める時の、決まり方の案内。 */
function votesNote({ shared, mine }: EventVotes, inRoom: boolean): string | null {
  if (shared) return `全員で1つの答えにそろえます。票がそろうと決まります（同じ数なら${inRoom ? 'ホスト' : '先頭の人'}の票）。`
  return mine === null ? null : '選びました。全員が選ぶと決まります。それまでは、選び直せます。'
}

type Props = {
  tools: RunTools
  event: EventInstanceDto
  /** 選んだ後に受け取る報酬がある（閉じると報酬が開く）。 */
  leadsToReward: boolean
  onClose: () => void
}

export function EventLayer({ tools, event, leadsToReward, onClose }: Props) {
  const { accountId, busy, perform, run, votes = null } = tools
  const resolved = event.chosenIndex !== null
  const note = !resolved && votes && votesNote(votes, tools.room !== undefined)
  const chosen = resolved ? event.choices.find((choice, i) => (choice.index ?? i) === event.chosenIndex) : undefined
  const message = resolved ? event.resultMessage ?? chosen?.resultMessage ?? event.startMessage : event.startMessage
  const { probeRef, step, key, typed, whole, last, index: page, count } = useReading(message, message, SAY_ROWS)
  const reading = !(whole && last)
  useEffect(() => {
    if (!reading) return
    const onKey = (pressed: KeyboardEvent) => {
      if (!NEXT_KEYS.has(pressed.key) || pressed.repeat || pressed.ctrlKey || pressed.metaKey || pressed.altKey) return
      // ボタンや、上に重ねた窓のキーは、そちらの物。
      if (pressed.target instanceof Element && pressed.target.closest('button, input, .kv-scrim, .kv-overlay')) return
      pressed.preventDefault()
      step()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reading, step])
  const cards = event.pendingCardSelection ?? null
  const cardChoices = cards ? eventCardChoices(cards, run.deck) : []
  const relics = event.pendingRelicSelection ?? null
  const noBottleSpace = event.eventId === 'alchemist_workshop' && !canFitBottle(run.backpack)

  return (
    <Scene title={event.name} kind="event">
      {!resolved && (
        // 段が替わったら作り直す（前の段の選択肢を押し始めて、次の段の選択肢の上で離しても、何も選ばれない）。
        <ul key={message} className="kv-event__choices kv-win" data-side={choicesSide(event.eventId, event.backgroundId, run, tools.map)} aria-label="どうする？">
          {event.choices.map((choice, i) => {
            const index = choice.index ?? i
            return (
              <li key={index}>
                <button type="button" className="kv-command kv-choice" disabled={busy || !choice.conditionMet} data-unmet={choice.conditionMet ? undefined : 'true'}
                  aria-pressed={votes ? votes.mine === index : undefined}
                  onClick={() => {
                    if (votes?.mine !== index) void perform('選択を確定できませんでした。もう一度お試しください。', () => chooseEvent(accountId, index), { change: 'infer' })
                  }}>
                  <Voters who={votes?.byChoice[index]} />
                  <span className="kv-choice__label">{choice.label}</span>
                  {event.eventId !== 'shady_merchant' && choice.conditionSummary && <small>{choice.conditionSummary}</small>}
                  {noBottleSpace && index === 0 && <small className="kv-choice__warn">縦2マスの空きがありません。見送っても返金されません。</small>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="kv-event__say kv-saybox kv-win kv-win--clear" onClick={step}>
        {chosen && <b className="kv-ribbon kv-event__chose">{chosen.label}</b>}
        <p className="kv-saybox__text" role="status">{typed && <Typed key={key} {...typed} />}</p>
        <span ref={probeRef} className="kv-saybox__probe" aria-hidden="true" />
        {count > 1 && <small className="kv-saybox__page" aria-label={`${count}ページのうち${page + 1}ページ目`}>{page + 1}／{count}</small>}
        {whole && !last && <i className="kv-spear kv-saybox__next" aria-hidden="true" />}
        {note && <p className="kv-event__note"><i className="kv-gem" aria-hidden="true" />{note}</p>}
        {resolved && !cards && !relics && (
          <button type="button" className="kv-btn kv-btn--key" disabled={busy} onClick={onClose}>{leadsToReward ? '報酬を見る' : '地図に戻る'}</button>
        )}
      </div>
      {cards && (
        <DeckSelectSheet key={`${cards.prompt}:${cards.candidates.length}`} title={cards.prompt}
          hint={cardChoices.some(card => card.locked) ? '暗いカードは、選べません。' : undefined} choices={cardChoices}
          count={cards.count} showUpgrade={cards.operation === 'upgrade'} danger={cards.operation === 'remove'} busy={busy}
          confirmLabel={`${OPERATION[cards.operation] ?? '選択'}する`}
          onConfirm={(indices) => void perform(
            `${OPERATION[cards.operation] ?? '選択'}できませんでした。もう一度お試しください。`,
            () => selectEventCards(accountId, indices),
            cards.operation === 'engrave' ? undefined : { change: { kind: cards.operation as CardChangeKind, indices } },
          )} />
      )}
      {relics && (
        <Sheet title={relics.prompt} modal className="kv-relicsheet">
          <RelicChoice relicIds={relics.relicIds} busy={busy} confirmLabel={relics.lose ? '手放す' : '手に入れる'}
            onChoose={(relicId) => void perform('レリックを選べませんでした。もう一度お試しください。', () => chooseEventRelic(accountId, relicId), { change: 'infer' })} />
        </Sheet>
      )}
    </Scene>
  )
}
