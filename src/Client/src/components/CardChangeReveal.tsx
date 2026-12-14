import { UpgradeBadge } from './UpgradeBadge'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { CardInstanceDto } from '../api/types'
import { useCardCatalog } from '../hooks/useCardCatalog'
import { usePresentationSettings } from '../presentation'
import { Card } from './Card'
import { cardDisplay } from './cardDisplay'
import type { CardChangeKind, CardChangeSet } from './cardChanges'
import './CardChangeReveal.css'

/**
 * マップ側のデッキの変更を画面中央で見せる（2026-12-05〜）。種類ごとに違う動き。
 *  - 変化 transform: 紫の光に包まれ、一番強い所で変化先に替わる。
 *  - 強化 upgrade: 金の光が下から上へ走り、強化後に替わって金の粒が立ちのぼる。
 *  - 削除 remove: 赤く焦げて震え、灰になって崩れながら上へ消える。
 *  - 複製 duplicate: 水色に光り、後ろから写しが横へ滑り出て 2 枚になる。
 *  - 入手 gain: 光とともに画面中央に生まれ、上のバーのデッキのボタンへ飛んで吸い込まれる（2026-12-06〜）。
 * 複数枚は横に並べて同時に。クリックで先に閉じられる。
 *
 * 段階: appearing（出てくる）→ holding（元のカードを読ませる）→ acting（変わる）
 *       → revealed（結果を読ませる）→ leaving（消える）→ onDone
 */
type Stage = 'appearing' | 'holding' | 'acting' | 'revealed' | 'leaving'

const APPEAR_MS = 320
const HOLD_MS = 700
const LEAVE_MS = 320

const ACT_MS: Record<CardChangeKind, number> = {
  transform: 1000,
  upgrade: 1000,
  remove: 1100,
  duplicate: 900,
  gain: 620,
}
/** 動きの途中で結果（変化先・強化後・写し）に替わる位置。削除は最後まで元のカードが崩れていく。 */
const SWAP_RATIO: Record<CardChangeKind, number> = {
  transform: 0.45,
  upgrade: 0.5,
  remove: 1,
  duplicate: 0.35,
  gain: 1,
}
/** 結果を読ませる時間。削除は消えた後に残すものが少ないので短め。 */
const REVEAL_MS: Record<CardChangeKind, number> = {
  transform: 1600,
  upgrade: 1500,
  remove: 800,
  duplicate: 1400,
  gain: 120,
}

const TITLES: Record<CardChangeKind, string> = {
  transform: 'カードが変化した',
  upgrade: 'カードを強化した',
  remove: 'カードを削除した',
  duplicate: 'カードを複製した',
  gain: 'カードを得た',
}

export function CardChangeReveal({ set, onDone }: {
  set: CardChangeSet
  onDone: () => void
}) {
  const { kind, changes } = set
  const { names, catalog } = useCardCatalog()
  const { effectiveMotionLevel } = usePresentationSettings()
  const motionOff = effectiveMotionLevel === 'off'
  const scale = effectiveMotionLevel === 'reduced' ? 0.6 : 1
  // 動きを切っている時は、結果だけを出して読ませる。
  const [stage, setStage] = useState<Stage>(motionOff ? 'revealed' : 'appearing')
  const [swapped, setSwapped] = useState(motionOff)
  const actMs = ACT_MS[kind] * scale
  const swapMs = actMs * SWAP_RATIO[kind]
  // 入手: カードごとの「デッキのボタンまでの移動量」（カードの置かれた座標系で）。飛び始める時に測る。
  const cardsRef = useRef<HTMLDivElement | null>(null)
  const [flights, setFlights] = useState<Record<string, { x: number; y: number }>>({})
  const measureFlights = () => {
    const deck = document.querySelector('.topbar__btn--deck')?.getBoundingClientRect()
    const slots = cardsRef.current?.querySelectorAll<HTMLElement>('.card-change-reveal__slot')
    if (!deck || !slots) return
    const next: Record<string, { x: number; y: number }> = {}
    slots.forEach(slot => {
      const rect = slot.getBoundingClientRect()
      // 画面上の大きさと、置いた時の大きさの比（舞台の拡大 × カードの 1.5 倍）で、画面上の距離を戻す。
      const ratio = slot.offsetWidth > 0 && rect.width > 0 ? rect.width / slot.offsetWidth : 1
      next[slot.dataset.changeKey ?? ''] = {
        x: (deck.left + deck.width / 2 - (rect.left + rect.width / 2)) / ratio,
        y: (deck.top + deck.height / 2 - (rect.top + rect.height / 2)) / ratio,
      }
    })
    setFlights(next)
  }

  useEffect(() => {
    const timers: number[] = []
    const at = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, Math.round(ms))) }
    if (motionOff) {
      at(REVEAL_MS[kind] + HOLD_MS, onDone)
    } else {
      let t = APPEAR_MS * scale
      at(t, () => setStage('holding'))
      t += HOLD_MS * scale
      at(t, () => { if (kind === 'gain') measureFlights(); setStage('acting') })
      if (kind !== 'remove' && kind !== 'gain') at(t + swapMs, () => setSwapped(true))
      t += actMs
      at(t, () => { setSwapped(true); setStage('revealed') })
      t += REVEAL_MS[kind]
      at(t, () => setStage('leaving'))
      t += LEAVE_MS * scale
      at(t, onDone)
    }
    return () => timers.forEach(id => window.clearTimeout(id))
    // 1 回の変更につき 1 度だけ流す（set が替われば作り直される）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const nameOf = (card: CardInstanceDto) => {
    const base = names[card.id] ?? card.id
    return card.upgraded ? <>{base}<UpgradeBadge /></> : base
  }
  const renderCard = (card: CardInstanceDto) => {
    const disp = cardDisplay(card.id, catalog, names[card.id] ?? card.id, card)
    return (
      <Card
        cardId={card.id}
        name={disp.name}
        cost={disp.cost}
        type={disp.type}
        rarity={disp.rarity}
        poolClass={disp.poolClass}
        description={disp.description}
        upgradedDescription={disp.upgradedDescription}
        upgraded={card.upgraded}
        detailsDisabled
      />
    )
  }

  return (
    <div
      className={`card-change-reveal card-change-reveal--${kind} card-change-reveal--${stage}${swapped ? ' is-swapped' : ''}`}
      role="status"
      aria-live="polite"
      data-testid="card-change-reveal"
      data-kind={kind}
      style={{
        '--ccr-act': `${Math.round(actMs)}ms`,
        '--ccr-swap': `${Math.round(swapMs)}ms`,
        '--ccr-after-swap': `${Math.round(actMs - swapMs)}ms`,
      } as CSSProperties}
      onClick={onDone}
    >
      <div className="card-change-reveal__title">{TITLES[kind]}</div>
      <div className="card-change-reveal__cards" ref={cardsRef}>
        {changes.map(change => {
          // 変化・強化は替わった後のカードを出す。削除・複製は元のカードのまま（削除は崩れて消え、複製は写しが並ぶ）。
          const shown = swapped && change.after && (kind === 'transform' || kind === 'upgrade')
            ? change.after
            : change.before
          return (
            <div
              key={change.key}
              className="card-change-reveal__slot"
              data-change-key={change.key}
              style={kind === 'gain' && flights[change.key] ? {
                '--ccr-fly-x': `${flights[change.key].x}px`,
                '--ccr-fly-y': `${flights[change.key].y}px`,
              } as CSSProperties : undefined}
            >
              <div
                key={shown === change.before ? 'before' : 'after'}
                className={`card-change-reveal__card${shown === change.before ? ' is-before' : ' is-after'}`}
                data-card-id={shown.id}
                data-upgraded={shown.upgraded ? 'true' : 'false'}
              >
                {renderCard(shown)}
              </div>
              {kind === 'duplicate' && swapped ? (
                <div className="card-change-reveal__card card-change-reveal__copy" data-card-id={change.before.id}>
                  {renderCard(change.before)}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
      <div className="card-change-reveal__names" aria-label="変更の内容">
        {changes.map(change => (
          <span key={change.key} className="card-change-reveal__name-pair">
            {kind === 'remove' ? (
              <>{nameOf(change.before)}<span className="card-change-reveal__verb">を削除</span></>
            ) : kind === 'gain' ? (
              <>{nameOf(change.before)}<span className="card-change-reveal__verb">を得た</span></>
            ) : kind === 'duplicate' ? (
              <>{nameOf(change.before)}{swapped ? <b> ×2</b> : null}</>
            ) : (
              <>
                {nameOf(change.before)}
                <span className="card-change-reveal__arrow" aria-hidden="true"> → </span>
                <b>{swapped && change.after ? nameOf(change.after) : '？'}</b>
              </>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
