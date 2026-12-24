// src/Client/src/v2/run/SummonReveal.tsx
// サモンカードをめくる場面。くじのように回った目が、落とした敵 → レアリティ → コスト → 追加効果 の順に 1 つずつ止まる。
// 魔法陣の上では、敵の影が入れ替わり、決まると姿がドットから組み上がる。よい目ほど長く回り、光と音が増える。
// 昇格の時は、全部出そろった所で魔法陣が一度静まり、「昇格！」で一気に開いて、決まっていた項目が続けて書き換わる（SummonRows）。
// 最後に、敵の姿がドットに戻って 1 枚のカードになる。拍の並びは v1 と同じ summonReveal.ts、長さは promotionBeats.ts。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SummonCardCatalog } from '../../api/summonCards'
import { usePresentationSettings } from '../../presentation'
import { actorSheet } from '../../presentation/assets'
import { buildRevealBeats, REVEAL_RARITY_LABELS, type RevealLuck, type SummonRevealStep } from '../../screens/summonReveal'
import { Cry } from '../fx/Cry'
import { FxCanvas } from '../fx/FxCanvas'
import { GLOW } from '../fx/glow'
import { cheer, LUCK_CUE, LUCK_TONE, type Luck } from '../fx/luck'
import { MagicCircle } from '../fx/MagicCircle'
import type { PixelFx } from '../fx/pixelFx'
import { Rays } from '../fx/Rays'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { CardSlot } from '../ui/CardFace'
import { Sheet } from '../ui/kv'
import { useKvSound } from '../ui/kvHooks'
import { PixelHero } from '../ui/PixelHero'
import { stageRect } from '../ui/stageRect'
import { useReel } from '../ui/useReel'
import { useTimers } from '../ui/useTimers'
import { world } from '../world/world'
import { revealTiming } from './promotionBeats'
import { SummonRows } from './SummonRows'

/** 演出の板の大きさと、魔法陣の真ん中・敵の足元。 */
const FLOOR = { width: 420, height: 470 } as const
const CENTER = { x: 210, y: 235 }
const FEET = { x: 210, y: 326 }
/** 回す目の数（多いと、影の絵を読むのが増える）。 */
const REEL_FACES = 9
/** レジェンダリーだけは、カードになった後も、光がこの時刻にもう一度ずつ広がる（その間も、受け取れる）。 */
const AFTERGLOW_MS = [1300, 2200, 3100] as const

/** 多い時は、まんべんなく間引く。 */
const sample = <T,>(list: readonly T[], count: number) => list.length <= count ? list : Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)])

type Props = {
  cardId: string
  meta: SummonCardCatalog
  /** もう一度開いた時は、めくり直さない。 */
  revealed: boolean
  busy: boolean
  onRevealed: () => void
  onTake: () => void
  onClose: () => void
}

export function SummonReveal({ cardId, meta, revealed, busy, onRevealed, onTake, onClose }: Props) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const sound = useKvSound()
  const timers = useTimers()
  const beats = useMemo(() => buildRevealBeats(cardId, meta) ?? [], [cardId, meta])
  /** 開いた時に、もうめくり終えていた（この場でめくり終えた時は、最後の動きを見せる）。 */
  const [known] = useState(revealed)
  const [count, setCount] = useState(known ? Number.MAX_SAFE_INTEGER : 0)
  /** 昇格: still = 全部が静まっている、open = 「昇格！」が割り込んで、書き換わっていく。 */
  const [surge, setSurge] = useState<'still' | 'open' | null>(null)
  /** 目が回っている（決まった後の、短い間は止まっている）。 */
  const [rolling, setRolling] = useState(false)
  const shown = Math.min(count, beats.length)
  const done = shown >= beats.length
  const firstPromotion = beats.findIndex(beat => beat.promotion)
  /** 昇格で、レアリティまで書き換わった。 */
  const raised = firstPromotion >= 0 && shown > firstPromotion
  const quiet = surge === 'still' && !done
  const promoting = surge === 'open' && !done
  const next = done ? null : beats[shown]
  const fxRef = useRef<PixelFx | null>(null)
  const floorRef = useRef<HTMLDivElement>(null)
  const source = beats[0]?.step.kind === 'source' ? beats[0].step : null
  const foe = source ? { kind: source.isEnemy ? 'enemies' : 'units', id: source.imageId } as const : null
  /** ここまでに出た、いちばん良い目。 */
  const luck = Math.max(0, ...beats.slice(0, shown).map(beat => beat.step.luck)) as RevealLuck
  const best = Math.max(0, ...beats.map(beat => beat.step.luck)) as RevealLuck
  /** カードそのもののレアリティ（最後の字は、これを言う）。 */
  const rank = Math.max(0, ...beats.map(beat => beat.step.kind === 'rarity' ? beat.step.luck : 0)) as RevealLuck
  /** 今の拍を回す長さ。 */
  const spin = next ? revealTiming(beats, shown, motion).spin : 0

  // 回る目の候補。影は、読み込んでおかないと回している間に出てこない。
  const reels = useMemo(() => {
    const foes = sample(Object.values(meta.sources).filter(entry => entry.isEnemy), REEL_FACES)
    return {
      shades: foes.map(entry => actorSheet('enemies', entry.imageId, 'stand')),
      source: foes.map(entry => entry.name),
      rarity: Object.values(REVEAL_RARITY_LABELS),
      cost: ['2', '0', '3', '1'],
      bonus: sample(Object.values(meta.bonuses), REEL_FACES),
    }
  }, [meta])
  useEffect(() => { for (const src of reels.shades) new Image().src = src }, [reels])
  const face = useReel(rolling && motion === 'full' && !next?.promotion ? String(shown) : null, Math.max(1, spin), () => sound.se('target', { volume: 0.45 }))

  /** 窓のまわりの景色を照らす。 */
  const light = useCallback((of: Luck, power: number) => {
    if (!floorRef.current || motion !== 'full') return
    const { left, top } = stageRect(floorRef.current)
    world.flash({ x: left + CENTER.x, y: top + CENTER.y }, GLOW[LUCK_TONE[of]], { power, life: 700 + of * 260, r: 520 })
  }, [motion])

  /** 1 項目が決まった時の光。良い目ほど派手にする。 */
  const settle = useCallback((of: Luck) => {
    cheer(fxRef.current, CENTER, of, { motion, size: 120, scenery: false })
    if (of === 0) return
    light(of, 1 + of * 0.8)
    if (motion === 'full') world.shake(of * 1.4, 220 + of * 80)
  }, [light, motion])

  /** 「昇格！」: 静まっていた魔法陣が、一気に開く。いちばん強い光と音は、この後のレアリティに取っておく。 */
  const burst = useCallback(() => {
    sound.se('promote')
    if (motion === 'full') world.hush(0, 0)
    const fx = fxRef.current
    if (!fx || motion === 'off') return
    fx.ring(CENTER, { tone: 'gold', from: 30, radius: 224, flat: 1, thick: 6, life: 420 })
    if (motion !== 'full') return
    fx.hit(CENTER, { tone: 'gold', size: 190, arms: 8, life: 300 })
    fx.sparks(CENTER, { tone: 'gold', count: 44, speed: 620, gravity: 0, size: 3, life: 520 })
    light(3, 2)
    world.shake(2.4, 260)
  }, [light, motion, sound])

  /** 昇格で 1 項目が書き換わった時の音と光。レアリティが、いちばん強い。 */
  const strike = useCallback((step: SummonRevealStep) => {
    const fx = fxRef.current
    if (step.kind !== 'rarity') {
      if (step.kind === 'cost') sound.se('seal')
      sound.se(LUCK_CUE[step.luck], { volume: 0.8 })
      cheer(fx, CENTER, Math.min(1, step.luck) as Luck, { motion, size: 90, scenery: false })
      return
    }
    sound.se('release', { volume: 0.5 + step.luck * 0.12 })
    sound.se(step.luck === 3 ? 'jackpot' : LUCK_CUE[step.luck])
    cheer(fx, CENTER, step.luck, { motion, size: 150, scenery: false })
    if (motion !== 'full') return
    fx?.pillar({ x: CENTER.x, y: FLOOR.height - 30 }, { tone: LUCK_TONE[step.luck], width: 210, height: 430, life: 620 })
    light(step.luck, 2.4 + step.luck * 0.5)
    world.shake(2.4 + step.luck * 1.2, 300 + step.luck * 60)
  }, [light, motion, sound])

  /** カードになった時の光。loud = いちばん強い音も鳴らす（昇格で、もう鳴らした時は鳴らさない）。 */
  const unveil = useCallback((loud: boolean) => {
    const fx = fxRef.current
    if (loud && best === 3) sound.se('jackpot')
    if (!fx || motion === 'off') return
    fx.ring(CENTER, { tone: LUCK_TONE[best], from: 90, radius: 220, flat: 1, thick: 4, life: 620, delay: 300 })
    if (motion !== 'full') return
    fx.pillar({ x: CENTER.x, y: FLOOR.height - 30 }, { tone: LUCK_TONE[best], width: 190, height: 420, life: 760, delay: 180 })
    timers.after(400, () => {
      cheer(fxRef.current, CENTER, best, { motion, size: 150, scenery: false })
      light(best, 1.4 + best)
      world.shake(best * 1.4, 220 + best * 80)
    })
    if (rank < 3) return
    for (const at of AFTERGLOW_MS) {
      timers.after(at, () => {
        fxRef.current?.marks(CENTER, { mark: 'twinkle', tone: 'gold', count: 14, spreadX: 150, spreadY: 130, travel: -110, life: 1300, scale: 2 })
        fxRef.current?.ring(CENTER, { tone: 'gold', from: 150, radius: 226, flat: 1, thick: 3, life: 760 })
        light(3, 1.5)
      })
    }
  }, [best, light, motion, rank, sound, timers])

  useEffect(() => {
    if (!next) return
    const { hold, still, cue, spin: turn } = revealTiming(beats, shown, motion)
    const { step, promotion } = next
    const last = shown + 1 >= beats.length
    const started: number[] = []
    const at = (ms: number, run: () => void) => { started.push(window.setTimeout(run, ms)) }
    let ducked = false
    if (shown === firstPromotion) {
      at(hold, () => {
        setSurge('still')
        if (motion !== 'full') return
        world.hush(0.62, still + 40)
        sound.duck(0.2, 50)
        ducked = true
      })
      at(hold + still, () => {
        if (ducked) sound.duck(1, 240)
        ducked = false
        setSurge('open')
        if (motion !== 'off') burst()
      })
    }
    at(hold + still + cue, () => {
      setRolling(true)
      if (motion !== 'full') return
      if (!promotion) {
        if (step.luck >= 2) sound.se('roll', { volume: 0.7 })
      } else if (step.kind === 'cost') sound.se('shatter')
      else if (step.kind === 'bonus') sound.se('brandish')
    })
    at(hold + still + cue + turn, () => {
      setRolling(false)
      setCount(shown + 1)
      // 動き「なし」は、全部がいっぺんに決まるので、音は最後の 1 つだけ。
      if (motion === 'off') {
        if (last) sound.se(LUCK_CUE[best])
      } else if (promotion) strike(step)
      else {
        sound.se(LUCK_CUE[step.luck])
        if (!last) settle(step.luck)
      }
      if (!last) return
      unveil(!promotion || rank < 3 || motion === 'off')
      onRevealed()
    })
    return () => {
      started.forEach(timer => window.clearTimeout(timer))
      if (!ducked) return
      sound.duck(1, 160)
      world.hush(0, 0)
    }
  }, [beats, best, burst, firstPromotion, motion, next, onRevealed, rank, settle, shown, sound, strike, unveil])

  function revealAll() {
    if (done) return
    sound.se(LUCK_CUE[Math.max(2, best)])
    setRolling(false)
    setCount(Number.MAX_SAFE_INTEGER)
    unveil(!raised || rank < 3)
    onRevealed()
  }

  const spinning = rolling && next ? next : null
  /** レアリティを回している間は、魔法陣の色も一緒に回る。昇格の合図は金で、書き換わったら、そのレアリティの色になる。 */
  const circleTone = LUCK_TONE[spinning?.step.kind === 'rarity' && !spinning.promotion && motion === 'full' ? face % 4 : promoting ? raised ? rank : 3 : done ? best : luck]
  return (
    <Sheet title="サモンカード" modal onClose={done && !busy ? onClose : undefined} closeLabel={done ? '見送る' : undefined} className="kv-summon">
      <div ref={floorRef} className="kv-summon__floor" data-done={done ? 'true' : undefined} data-quiet={quiet ? 'true' : undefined} data-promoting={promoting ? 'true' : undefined} style={{ width: FLOOR.width, height: FLOOR.height }}>
        <MagicCircle tone={circleTone} radius={186} spin={quiet ? 0 : promoting && !raised ? 7 : spinning || promoting ? 3.2 : 0.4 + luck * 0.25} style={{ left: CENTER.x, top: CENTER.y }} />
        {done && <Rays luck={best} radius={214 + best * 12} className="kv-summon__rays" />}
        {shown === 0 && !done && motion === 'full' && reels.shades.length > 0 && (
          <img className="kv-summon__shade" src={reels.shades[face % reels.shades.length]} alt="" draggable={false} style={{ left: FEET.x - 128, top: FEET.y - 246 }} />
        )}
        {foe && !done && shown > 0 && <PixelHero kind={foe.kind} id={foe.id} scale={2} summon className="kv-summon__foe" style={{ left: FEET.x, top: FEET.y }} />}
        {foe && done && !known && (
          <SwarmCanvas src={actorSheet(foe.kind, foe.id, 'stand')} mode="scatter" ms={620} dot={2} style={{ left: FEET.x - 128, top: FEET.y - 246 }} />
        )}
        {done && (
          <div className="kv-summon__card">
            <div className="kv-burn" data-way={known ? undefined : 'in'}><CardSlot cardId={cardId} scale={2} /></div>
          </div>
        )}
        <FxCanvas engineRef={fxRef} width={FLOOR.width} height={FLOOR.height} className="kv-summon__light" />
        {promoting && <Cry luck={3} word="昇格！" className="kv-summon__cry" />}
        {done && !known && <Cry key="rank" luck={rank} className="kv-summon__cry" />}
      </div>
      <SummonRows beats={beats} shown={shown} spinning={spinning} spin={spin} face={face} reels={reels} motion={motion} quiet={quiet} />
      <div className="kv-sheet__foot kv-summon__foot">
        {done
          ? <button type="button" className="kv-btn kv-btn--gold kv-btn--large" disabled={busy} onClick={onTake}>手に入れる</button>
          : <button type="button" className="kv-btn" onClick={revealAll} data-kv-sound="off">すべてめくる</button>}
      </div>
    </Sheet>
  )
}
