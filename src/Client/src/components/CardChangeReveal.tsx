import { useEffect, useState, type CSSProperties } from 'react'
import { useCardCatalog } from '../hooks/useCardCatalog'
import { usePresentationSettings } from '../presentation'
import { Card } from './Card'
import { cardDisplay } from './cardDisplay'
import type { CardTransformChange } from './cardTransformChanges'
import './CardTransformReveal.css'

/**
 * カードの「変化」を見せる（イベントの transformCard、2026-12-05〜）。
 * 画面中央に変化元のカードが現れ、光に包まれて別のカードへ替わり、変化先を少し見せてから消える。
 * 複数枚は横に並べて同時に変化させる。クリックで先に閉じられる。
 *
 * 段階: appearing（出てくる）→ holding（変化元を読ませる）→ glowing（光る。途中で変化先に替わる）
 *       → revealed（変化先を読ませる）→ leaving（消える）→ onDone
 */
type Stage = 'appearing' | 'holding' | 'glowing' | 'revealed' | 'leaving'

const APPEAR_MS = 320
const HOLD_MS = 700
const GLOW_MS = 1000
/** 光の中で変化先に替わる位置（光が一番強い所）。 */
const SWAP_RATIO = 0.45
const REVEAL_MS = 1600
const LEAVE_MS = 320


export function CardTransformReveal({ changes, onDone }: {
  changes: CardTransformChange[]
  onDone: () => void
}) {
  const { names, catalog } = useCardCatalog()
  const { effectiveMotionLevel } = usePresentationSettings()
  const motionOff = effectiveMotionLevel === 'off'
  const scale = effectiveMotionLevel === 'reduced' ? 0.6 : 1
  // 動きを切っている時は、変化先だけを出して読ませる。
  const [stage, setStage] = useState<Stage>(motionOff ? 'revealed' : 'appearing')
  const [swapped, setSwapped] = useState(motionOff)

  useEffect(() => {
    const timers: number[] = []
    const at = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, Math.round(ms))) }
    if (motionOff) {
      at(REVEAL_MS + HOLD_MS, onDone)
    } else {
      let t = APPEAR_MS * scale
      at(t, () => setStage('holding'))
      t += HOLD_MS * scale
      at(t, () => setStage('glowing'))
      at(t + GLOW_MS * scale * SWAP_RATIO, () => setSwapped(true))
      t += GLOW_MS * scale
      at(t, () => setStage('revealed'))
      t += REVEAL_MS
      at(t, () => setStage('leaving'))
      t += LEAVE_MS * scale
      at(t, onDone)
    }
    return () => timers.forEach(id => window.clearTimeout(id))
    // 1 回の変化につき 1 度だけ流す（changes が替われば作り直される）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      className={`card-transform-reveal card-transform-reveal--${stage}`}
      role="status"
      aria-live="polite"
      data-testid="card-transform-reveal"
      style={{
        '--ctr-glow-in': `${Math.round(GLOW_MS * scale * SWAP_RATIO)}ms`,
        '--ctr-glow-out': `${Math.round(GLOW_MS * scale * (1 - SWAP_RATIO))}ms`,
      } as CSSProperties}
      onClick={onDone}
    >
      <div className="card-transform-reveal__title">カードが変化した</div>
      <div className="card-transform-reveal__cards">
        {changes.map(change => {
          const shown = swapped ? change.after : change.before
          const name = names[shown.id] ?? shown.id
          const disp = cardDisplay(shown.id, catalog, name, shown)
          return (
            <div
              key={`${change.deckIndex}:${swapped ? 'after' : 'before'}`}
              className={`card-transform-reveal__card${swapped ? ' is-after' : ' is-before'}`}
              data-card-id={shown.id}
            >
              <Card
                cardId={shown.id}
                name={disp.name}
                cost={disp.cost}
                type={disp.type}
                rarity={disp.rarity}
                poolClass={disp.poolClass}
                description={disp.description}
                upgradedDescription={disp.upgradedDescription}
                upgraded={shown.upgraded}
                detailsDisabled
              />
            </div>
          )
        })}
      </div>
      <div className="card-transform-reveal__names" aria-label="変化の内容">
        {changes.map(change => (
          <span key={change.deckIndex} className="card-transform-reveal__name-pair">
            {names[change.before.id] ?? change.before.id}
            <span className="card-transform-reveal__arrow" aria-hidden="true"> → </span>
            <b>{swapped ? names[change.after.id] ?? change.after.id : '？'}</b>
          </span>
        ))}
      </div>
    </div>
  )
}
