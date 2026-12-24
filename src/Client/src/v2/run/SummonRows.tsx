// src/Client/src/v2/run/SummonRows.tsx
// サモンカードの中身を並べる行（落とした敵・レアリティ・コスト・追加効果）。回っている行は、くじのように目が流れる。
// 昇格で書き換わる行は回らない: 旧いレアリティは白く焼け、旧いコストは砕けて新しい数字が落ちてきて、増えた追加効果には光が走る。
import { useEffect, useRef, type CSSProperties } from 'react'
import { CardDesc } from '../../components/CardDesc'
import type { MotionLevel } from '../../presentation'
import { revealRowsAfter, type RevealBeat, type SummonRevealStep } from '../../screens/summonReveal'
import { FxCanvas } from '../fx/FxCanvas'
import { LUCK_TONE } from '../fx/luck'
import type { PixelFx } from '../fx/pixelFx'
import { stageRect } from '../ui/stageRect'

const ROW_LABEL: Readonly<Record<SummonRevealStep['kind'], string>> = {
  source: '落とした敵', rarity: 'レアリティ', cost: 'コスト', bonus: '追加効果', noBonus: '追加効果',
}
const BLANK_LABELS = [ROW_LABEL.source, ROW_LABEL.rarity, ROW_LABEL.cost, ROW_LABEL.bonus] as const
/** 行の上に重ねる光の大きさ（行の幅は、窓の大きさで変わる。その広い方）。 */
const LIGHT = { width: 700, height: 460 } as const
/** 砕けた数字のかけら（元の数字を切り抜く形と、飛んで行く先）。 */
const CHIPS = [
  { cut: 'polygon(0 0, 60% 0, 45% 42%, 0 55%)', fly: '-28px -20px' },
  { cut: 'polygon(60% 0, 100% 0, 100% 48%, 45% 42%)', fly: '30px -28px' },
  { cut: 'polygon(0 55%, 45% 42%, 62% 100%, 0 100%)', fly: '-22px 34px' },
  { cut: 'polygon(45% 42%, 100% 48%, 100% 100%, 62% 100%)', fly: '34px 26px' },
] as const

function rowValue(step: SummonRevealStep) {
  switch (step.kind) {
    case 'source': return <>{step.name}{step.tierLabel && <small>{step.tierLabel}</small>}</>
    case 'rarity': return step.label
    case 'cost': return <>{step.cost}{step.cost < step.baseCost && <small>基本 {step.baseCost}</small>}</>
    case 'bonus': return <CardDesc text={step.text} compress={false} />
    default: return 'なし'
  }
}

/** 中身が替わった行だけ、出し直す（昇格で書き換わった行は、同じ行でも中身が違う）。 */
function rowKey(step: SummonRevealStep): string {
  switch (step.kind) {
    case 'rarity': return `rarity:${step.rarity}`
    case 'cost': return `cost:${step.cost}`
    case 'bonus': return `bonus:${step.id}`
    default: return step.kind
  }
}

/** 書き換わっている途中の値。 */
function rewritten(from: SummonRevealStep | undefined, to: SummonRevealStep) {
  if (to.kind !== 'cost' || from?.kind !== 'cost') return rowValue(to.kind === 'rarity' && from ? from : to)
  return (
    <>
      <span className="kv-summon__chips">
        {CHIPS.map(({ cut, fly }) => <b key={fly} style={{ '--kv-cut': cut, '--kv-fly': fly } as CSSProperties}>{from.cost}</b>)}
      </span>
      <span className="kv-summon__fall">{rowValue(to)}</span>
    </>
  )
}

/** 回す目の候補。 */
export type SummonReels = Readonly<Record<'source' | 'rarity' | 'cost' | 'bonus', readonly string[]>>

type Props = {
  beats: readonly RevealBeat[]
  /** 決まった拍の数。 */
  shown: number
  /** 今、回っている（書き換わっている）拍と、その長さ。 */
  spinning: RevealBeat | null
  spin: number
  /** 目が何度進んだか。 */
  face: number
  reels: SummonReels
  motion: MotionLevel
  /** 昇格の直前で、全部が静まっている。 */
  quiet: boolean
}

export function SummonRows({ beats, shown, spinning, spin, face, reels, motion, quiet }: Props) {
  const fxRef = useRef<PixelFx | null>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const rows = revealRowsAfter(beats, shown)
  const next = shown < beats.length ? beats[shown] : null
  const count = Math.max(rows.length, next ? next.row + 1 : 0, 4)
  const rewriting = spinning?.promotion && motion === 'full' ? spinning : null
  /** 昇格で書き換わった行。 */
  const raised = new Set(beats.slice(0, shown).filter(beat => beat.promotion).map(beat => beat.row))
  const pick = (list: readonly string[]) => list.length ? list[face % list.length] : '？？？'

  // 書き換わる行に、光を重ねる（決まる瞬間の分も、ここでまとめて頼んでおく）。
  useEffect(() => {
    const list = listRef.current
    const line = rewriting && list?.children[rewriting.row]
    const value = line && line.querySelector('.kv-summon__value')
    const fx = fxRef.current
    if (!fx || !list || !line || !value) return
    const { step } = rewriting
    const corner = stageRect(list)
    const edge = stageRect(line)
    const spot = stageRect(value)
    const left = spot.left - corner.left
    const y = edge.top - corner.top + edge.height / 2
    const tone = LUCK_TONE[step.luck]
    if (step.kind === 'cost') {
      const at = { x: left + 7, y }
      fx.shards(at, { tone: 'silver', count: 16, speed: 300, size: 5, life: 460 })
      fx.ring(at, { tone, from: 8, radius: 74, flat: 0.4, thick: 3, life: 320, delay: spin })
      fx.sparks(at, { tone, count: 18, speed: 260, spread: 3.4, life: 420, delay: spin })
    } else if (step.kind === 'bonus') {
      fx.comet({ x: left - 20, y }, { x: edge.left - corner.left + edge.width, y }, { tone: 'gold', size: 13, arc: 0, life: spin })
      fx.sparks({ x: left + 60, y }, { tone: 'gold', count: 14, speed: 170, gravity: 120, spreadX: 60, life: 460, delay: spin })
    } else {
      const at = { x: left + Math.min(56, spot.width / 2), y }
      fx.hit(at, { tone, size: 96, life: 280, delay: spin })
      fx.sparks(at, { tone, count: 26, speed: 340, spreadX: 40, life: 520, delay: spin })
    }
  }, [rewriting, spin])

  return (
    <div className="kv-summon__list" data-quiet={quiet ? 'true' : undefined}>
      <ol ref={listRef} className="kv-summon__rows" aria-live="polite">
        {Array.from({ length: count }, (_, index) => {
          const step = rows[index]
          const turning = spinning?.row === index ? spinning.step : null
          const rewrites = turning !== null && rewriting !== null
          return (
            <li key={index} data-rolling={turning && !rewrites ? 'true' : undefined} data-rewrite={rewrites ? turning.kind : undefined}
              data-luck={step && !turning ? step.luck : undefined} data-raised={step && !turning && raised.has(index) ? step.kind : undefined}>
              <span className="kv-summon__label">{step ? ROW_LABEL[step.kind] : BLANK_LABELS[Math.min(3, index)]}</span>
              {turning
                ? (
                  <span key="turning" className="kv-summon__value" aria-hidden="true">
                    {rewrites ? rewritten(step, turning)
                      : motion !== 'full' ? '？？？' : turning.kind === 'bonus' || turning.kind === 'noBonus' ? <CardDesc text={pick(reels.bonus)} compress={false} /> : pick(reels[turning.kind])}
                  </span>
                )
                : <span key={step ? rowKey(step) : 'blank'} className="kv-summon__value">{step ? rowValue(step) : '？？？'}</span>}
            </li>
          )
        })}
      </ol>
      <FxCanvas engineRef={fxRef} width={LIGHT.width} height={LIGHT.height} className="kv-summon__light" />
    </div>
  )
}
