// src/Client/src/v2/ui/DeckSelectSheet.tsx
// デッキからカードを選ぶ窓（強化・削除・イベントのカード選択で使う）。
import { useState, type ReactNode } from 'react'
import type { CardInstanceText } from '../../components/cardDisplay'
import { CardFace, CardPick } from './CardFace'
import { DeckShelf } from './DeckShelf'
import { Sheet } from './kv'
import { useStageSize } from './useStageSize'

export type DeckChoice = {
  deckIndex: number
  cardId: string
  upgraded: boolean
  instance?: CardInstanceText
  /** 見せるだけで、選べない（強化できないカードなど）。暗く出る。 */
  locked?: boolean
}

type Props = {
  title: string
  hint?: ReactNode
  /** 並べるカード（渡した順に並ぶ）。locked のカードは、選べない。 */
  choices: readonly DeckChoice[]
  /** 選ぶ枚数。 */
  count: number
  confirmLabel: string
  /** 選んだカードの、強化後の姿を並べて見せる。 */
  showUpgrade?: boolean
  /** 元に戻せない事（削除など）は、赤いボタンにする。 */
  danger?: boolean
  busy: boolean
  error?: string | null
  onConfirm: (deckIndices: number[]) => void
  /** 渡さなければ、選び終えるまで閉じられない。 */
  onClose?: () => void
}

/** 強化後の姿を並べる数と大きさ（2 枚までは読める大きさで、それより多ければ後から選んだ 3 枚を小さく）。 */
const PREVIEWS = 3
const previewScale = (count: number, compact: boolean) => count <= 2 ? (compact ? 1.34 : 1.16) : (compact ? 0.95 : 0.84)

export function DeckSelectSheet({ title, hint, choices, count, confirmLabel, showUpgrade, danger, busy, error, onConfirm, onClose }: Props) {
  const [picked, setPicked] = useState<readonly number[]>([])
  const preview = previewScale(count, useStageSize().compact)
  const toggle = (index: number) => setPicked(current => current.includes(index)
    ? current.filter(value => value !== index)
    : count === 1 ? [index] : current.length >= count ? current : [...current, index])
  const shown = showUpgrade ? picked.slice(-PREVIEWS).flatMap(index => choices.find(choice => choice.deckIndex === index) ?? []) : []
  return (
    <Sheet title={title} onClose={onClose} modal={!onClose} closeLabel="やめる" className="kv-deckselect">
      {hint && <p className="kv-deckselect__hint">{hint}</p>}
      <div className="kv-deckselect__main">
        <DeckShelf most={[1.44, 1.7]} className="kv-scroll kv-deckselect__grid">
          {scale => choices.length === 0 ? <p className="kv-muted">選べるカードがありません。</p> : choices.map(choice => (
            <CardPick key={choice.deckIndex} cardId={choice.cardId} upgraded={choice.upgraded} instance={choice.instance} scale={scale}
              pressed={picked.includes(choice.deckIndex)} disabled={busy} locked={choice.locked}
              onPick={() => { if (!choice.locked) toggle(choice.deckIndex) }} />
          ))}
        </DeckShelf>
        {showUpgrade && (
          <aside className="kv-deckselect__preview" aria-live="polite" aria-label="強化後の姿">
            {shown.length === 0 && <p className="kv-muted">カードを選ぶと、強化後の姿がここに並びます。</p>}
            {count === 1 && shown[0] && (
              <>
                <CardFace cardId={shown[0].cardId} instance={shown[0].instance} scale={preview} />
                <span className="kv-deckselect__arrow" aria-hidden="true" />
              </>
            )}
            {shown.map(choice => (
              <CardFace key={choice.deckIndex} cardId={choice.cardId} upgraded instance={choice.instance} scale={preview} />
            ))}
          </aside>
        )}
      </div>
      {error && <p className="kv-alert" role="alert">{error}</p>}
      <div className="kv-sheet__foot kv-deckselect__foot">
        {count > 1 && <span className="kv-num">{picked.length}／{count} 枚</span>}
        <button type="button" className={`kv-btn ${danger ? 'kv-btn--ruby' : 'kv-btn--key'}`} disabled={busy || picked.length !== count} onClick={() => onConfirm([...picked])}>
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  )
}
