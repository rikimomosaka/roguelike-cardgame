// src/Client/src/v2/run/CardChangeLayer.tsx
// デッキのカードに起きた変更（強化・削除・変化・複製・獲得）を、画面の中央で見せる。押せばすぐ閉じる。
// カードはドットのブロックに崩れて消え、新しいカードはブロックから組み上がる（kv-burn の絵は ui/pixelKit.ts）。
// 強化は、槌で打つ。1 打目で全体が赤く熱くなり、2 打目で変わる所が光り、最後の 1 打で「5 → 7」のように決まる（変わった所は cardDiff.ts）。
// よい札が手に入った時は、その分だけ派手にする。
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CardInstanceDto } from '../../api/types'
import type { CardChangeKind, CardChangeSet } from '../../components/cardChanges'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { usePresentationSettings } from '../../presentation'
import { Cry } from '../fx/Cry'
import { FxCanvas } from '../fx/FxCanvas'
import { GLOW } from '../fx/glow'
import { HAMMER_HIT } from '../fx/hammerPaint'
import { cardLuck, cheer, LUCK_CUE, type Luck } from '../fx/luck'
import { MagicCircle } from '../fx/MagicCircle'
import type { PixelFx } from '../fx/pixelFx'
import type { Tone } from '../fx/plot'
import { Rays } from '../fx/Rays'
import { CardSlot } from '../ui/CardFace'
import { prepareFlight } from '../ui/flight'
import { useKvSound } from '../ui/kvHooks'
import { stageRect } from '../ui/stageRect'
import { useTimers } from '../ui/useTimers'
import { world } from '../world/world'
import { diffUpgrade } from './cardDiff'
import { spotBoxes, type FaceBox } from './cardSpots'
import { forgeBeats, LAST_SWING_MS, readMs, SWING_MS } from './forgeBeats'
import { UpgradeRows } from './UpgradeRows'

const WORD: Readonly<Record<CardChangeKind, { text: string; tone: Tone }>> = {
  upgrade: { text: '強化しました', tone: 'gold' },
  remove: { text: 'デッキから削除しました', tone: 'violet' },
  transform: { text: '変化しました', tone: 'violet' },
  duplicate: { text: '複製しました', tone: 'crystal' },
  gain: { text: 'デッキに加わりました', tone: 'crystal' },
}
const MAX_SHOWN = 6
/** カードが崩れ始めるまでと、崩れきるまで（CSS の kv-burn と合わせる）。 */
const START_MS = 460
const BURN_MS = 620
/** 新しい面が置かれて、位置を測れるようになるまで。 */
const PAINT_MS = 40
/** 面の変わった所から、横の札へ光が飛んで、新しい数が決まるまで（CSS の kv-diff-set と合わせる）。 */
const CARRY_MS = 260
/** これより多い時は、変わった所だけを札の下に出す（行の全文は、入りきらない）。 */
const FULL_ROWS = 3

type Side = 'before' | 'after'
const middleOf = (element: Element) => {
  const { left, top, width, height } = stageRect(element)
  return { x: left + width / 2, y: top + height / 2 }
}

export function CardChangeLayer({ change, onDone }: { change: CardChangeSet; onDone: () => void }) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const { catalog } = useCardCatalog()
  const sound = useKvSound()
  const timers = useTimers()
  const fxRef = useRef<PixelFx | null>(null)
  const rowRef = useRef<HTMLSpanElement>(null)
  const shown = change.changes.slice(0, MAX_SHOWN)
  const count = shown.length
  const { kind } = change
  const leaves = kind === 'upgrade' || kind === 'transform' || kind === 'remove'
  /** 出てくるカードのよさ。 */
  const lucks = useMemo(() => change.changes.slice(0, MAX_SHOWN).map(({ before, after }) => cardLuck(catalog?.[(after ?? before).id]?.rarity)), [catalog, change])
  const cursed = kind === 'gain' && shown.some(({ after }) => catalog?.[after?.id ?? '']?.cardType === 'Curse')
  const { text } = WORD[kind]
  const tone = cursed ? 'wine' : WORD[kind].tone
  const beats = useMemo(() => kind === 'upgrade' && motion === 'full' ? forgeBeats(count) : null, [count, kind, motion])
  /** 槌を打った数。 */
  const [hits, setHits] = useState(0)
  /** 新しいカードが、出そろった。 */
  const [born, setBorn] = useState(motion !== 'full')
  /** 強化で変わる所（札ごと）。 */
  const upgrades = useMemo(() => kind === 'upgrade'
    ? change.changes.slice(0, MAX_SHOWN).map(({ before, after }) => diffUpgrade(catalog, before, after ?? before)) : [], [catalog, change, kind])
  const mostRows = Math.max(0, ...upgrades.map(({ rows }) => rows.length))
  /** 面の、光らせている所。 */
  const [marks, setMarks] = useState<Readonly<Record<number, { side: Side; boxes: readonly FaceBox[] }>>>({})

  /** カードの面の、変わる所（打つ前の面）・変わった所（新しい面）を光らせる。 */
  const mark = useCallback((index: number, side: Side) => {
    const card = rowRef.current?.children[index]
    const frame = card?.firstElementChild
    const face = frame?.querySelector(`.kv-change__${side} > .kv-cardslot`)
    const upgrade = upgrades[index]
    if (!card || !frame || !face || !upgrade) return
    const boxes = spotBoxes(face, upgrade.text[side], upgrade[side], frame)
    setMarks(now => ({ ...now, [index]: { side, boxes } }))
    if (motion !== 'full') return
    const { left, top, width, height } = stageRect(frame)
    const goals = [...card.querySelectorAll('.kv-diff__new')]
    boxes.forEach((box, i) => {
      const at = { x: left + (box.left + box.width / 2) * width, y: top + (box.top + box.height / 2) * height }
      fxRef.current?.sparks(at, { tone: 'gold', count: 9, speed: 190, gravity: 420, size: 2, spreadX: (box.width * width) / 2, life: 460 })
      const goal = side === 'after' ? goals[Math.min(i, goals.length - 1)] : undefined
      if (goal) fxRef.current?.comet(at, middleOf(goal), { tone: 'gold', size: 5, arc: -26, life: CARRY_MS })
    })
  }, [motion, upgrades])

  // 増えたカードは、閉じる時に上の帯のデッキへ飛んで入る。
  const close = useCallback(() => {
    if (kind === 'gain' || kind === 'duplicate') {
      for (const card of rowRef.current?.querySelectorAll('.kv-change__after > .kv-cardslot') ?? []) prepareFlight(card, motion)('deck')
    }
    onDone()
  }, [kind, motion, onDone])

  // 強化: 槌で打つ。
  useEffect(() => {
    if (!beats) return
    const cardAt = (index: number) => rowRef.current?.children[index]?.firstElementChild
    const middle = (index: number) => {
      const card = cardAt(index)
      if (!card) return null
      const { left, top, width, height } = stageRect(card)
      return { x: left + width / 2, y: top + height * 0.4, width, center: top + height / 2 }
    }
    beats.forEach(({ card, at, last }, index) => {
      const swing = last && count === 1 ? LAST_SWING_MS : SWING_MS
      timers.after(at - swing * HAMMER_HIT, () => {
        const spot = middle(card)
        if (spot) fxRef.current?.hammer(spot, { life: swing, size: count === 1 ? 3 : 2 })
      })
      timers.after(at, () => {
        // 変わる所は、槌ではね上がる前の、止まっている面で測る。
        if (count === 1 && index === 1) mark(card, 'before')
        else if (last) timers.after(PAINT_MS, () => mark(card, 'after'))
        setHits(index + 1)
        sound.se('hammer', { volume: last ? 1 : 0.8, lift: index * 2 })
        cardAt(card)?.animate([
          { translate: '0 0', scale: '1 1' }, { offset: 0.2, translate: '0 12px', scale: '1.05 0.92' }, { offset: 0.55, translate: '0 -6px', scale: '0.98 1.03' }, { translate: '0 0', scale: '1 1' },
        ], { duration: 260, easing: 'steps(8)' })
        const fx = fxRef.current
        const spot = middle(card)
        if (!fx || !spot) return
        const power = last ? 2 : index
        fx.hit(spot, { tone: 'fire', size: 80 + power * 24, arms: 8, life: 220 })
        fx.sparks(spot, { tone: 'fire', count: 20 + power * 10, spread: 3.4, speed: 460 + power * 60, gravity: 980, size: 3, spreadX: 26, life: 760 })
        world.shake(1.4 + power, 180)
        world.flash(spot, GLOW.fire, { power: 1.2 + power * 0.6, life: 320, r: 220 })
        if (!last) return
        const luck = Math.max(2, lucks[card]) as Luck
        sound.se(LUCK_CUE[luck], { volume: 0.9 })
        cheer(fx, { x: spot.x, y: spot.center }, luck, { motion, size: spot.width * 0.7, tone: 'gold' })
      })
    })
    const end = beats[beats.length - 1].at
    timers.after(end, () => setBorn(true))
    timers.after(end + readMs(mostRows), close)
    return timers.clear
  }, [beats, close, count, lucks, mark, mostRows, motion, sound, timers])

  // ほかの変化: 崩れて、組み上がる。
  useEffect(() => {
    if (beats) return
    timers.after(motion === 'off' ? 0 : leaves ? START_MS : 120, () => {
      sound.se(kind === 'remove' ? 'remove' : cursed ? 'debuff' : kind === 'gain' || kind === 'duplicate' ? 'reward' : 'upgrade')
      upgrades.forEach((_, index) => timers.after(motion === 'off' ? PAINT_MS : BURN_MS, () => mark(index, 'after')))
      const fx = fxRef.current
      if (!fx || motion === 'off') return
      const cards = [...rowRef.current?.querySelectorAll('.kv-change__card:not([data-still]) > .kv-change__face') ?? []]
      cards.forEach((card, index) => {
        const { left, top, width, height } = stageRect(card)
        const center = { x: left + width / 2, y: top + height / 2 }
        if (motion === 'full') {
          // 崩れる線に沿って、下から上へ光の粒が立つ。
          for (let i = 0; i < 6; i++) {
            fx.sparks({ x: center.x, y: top + height * (1 - i / 6) }, {
              tone, count: leaves ? 9 : 6, angle: -Math.PI / 2, spread: 1.5, speed: 190, gravity: -60, spreadX: width / 2, spreadY: 8, life: 620, delay: (i * BURN_MS) / 7,
            })
          }
        }
        if (kind === 'remove') return
        const luck = cursed ? 0 : lucks[index] ?? 0
        timers.after(motion === 'full' ? BURN_MS * 0.8 : 0, () => {
          setBorn(true)
          if (luck > 0) sound.se(LUCK_CUE[luck], { volume: 0.8 })
          if (luck === 3) sound.se('jackpot')
          cheer(fx, center, luck, { motion, size: width * 0.6, tone: luck > 0 ? undefined : tone })
        })
      })
    })
    // 削除は、崩れた後に何も残らないので、余韻を短くする。強化は、変わった所を読めるだけ待つ。
    timers.after(kind === 'upgrade' ? readMs(mostRows) + 300 : motion !== 'full' ? 1500 : kind === 'remove' ? START_MS + BURN_MS + 620 : 2600 + Math.max(...lucks) * 300, close)
    return timers.clear
  }, [beats, close, cursed, kind, leaves, lucks, mark, mostRows, motion, sound, timers, tone, upgrades])

  // 複製は、元のカードの隣に、同じカードが組み上がる。
  const slots = count * (kind === 'duplicate' ? 2 : 1)
  const scale = slots === 1 ? 1.9 : slots <= 3 ? 1.5 : 1.15
  const face = (card: CardInstanceDto) => <CardSlot cardId={card.id} upgraded={card.upgraded} instance={card} scale={scale} />
  /** 1 枚だけの時は、飛び出す字も出す（強化のほかは、よさの名前）。 */
  const cries = born && count === 1 && kind !== 'remove' && !cursed
  return (
    <button type="button" className="kv-change" data-kind={kind} data-kv-sound="off" onClick={close} aria-label={`${text}。閉じる`}>
      <MagicCircle tone={tone} radius={Math.min(300, 190 + slots * 30)} spin={0.7} className="kv-change__circle" />
      <span ref={rowRef} className="kv-change__row">
        {shown.map(({ key, before, after }, index) => {
          const struck = beats?.slice(0, hits).filter(beat => beat.card === index) ?? []
          const done = !beats || struck.some(beat => beat.last)
          const shines = kind === 'upgrade' ? done && (beats !== null || born) : born && lucks[index] >= 2 && !cursed && kind !== 'remove'
          const glow = marks[index]
          const rows = upgrades[index]?.rows ?? []
          return (
            <Fragment key={key}>
              {kind === 'duplicate' && <span className="kv-change__card" data-still><span className="kv-change__face">{face(before)}</span></span>}
              <span className="kv-change__card" data-heat={done ? undefined : struck.length}>
                <span className="kv-change__face">
                  {shines && <Rays luck={lucks[index]} tone={kind === 'upgrade' ? 'gold' : undefined} radius={150 * scale} className="kv-change__rays" />}
                  {kind !== 'remove' && done && <span className="kv-change__after kv-burn" data-way={kind === 'upgrade' ? undefined : 'in'}>{face(after ?? before)}</span>}
                  {leaves && !(beats && done) && <span className="kv-change__before kv-burn" data-way={beats ? undefined : 'out'}>{face(before)}</span>}
                  {glow && (glow.side === 'after') === done && (
                    <span className="kv-change__marks" data-side={glow.side} aria-hidden="true">
                      {glow.boxes.map((box, i) => <i key={i} style={{ left: `${box.left * 100}%`, top: `${box.top * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }} />)}
                    </span>
                  )}
                  {cries && <Cry luck={kind === 'upgrade' ? 3 : lucks[index]} word={kind === 'upgrade' ? '強化！' : undefined} className="kv-change__cry" />}
                </span>
                {rows.length > 0 && <UpgradeRows rows={rows} on={done} beside={count === 1} brief={count > FULL_ROWS} />}
              </span>
            </Fragment>
          )
        })}
      </span>
      <FxCanvas engineRef={fxRef} />
      <span className="kv-change__word kv-ribbon" data-tone={kind === 'upgrade' ? 'gold' : undefined} data-wait={beats && !born ? 'true' : undefined} role="status">
        {text}{change.changes.length > count ? `（ほか${change.changes.length - count}枚）` : ''}
      </span>
    </button>
  )
}
