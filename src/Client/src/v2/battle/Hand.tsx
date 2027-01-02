// src/Client/src/v2/battle/Hand.tsx
// 手札。扇に並べ、カーソルを合わせた札を立てて大きく見せる（用語の説明などは横の添え書きに出す）。押すと使う。
// 指では、1 度目に触れた所を真ん中にして札を立て、2 度目で使う（同じ所をもう一度押すと、必ず立てた札に当たる。layout.ts の tapPose）。
// つかんで動かすと、アタックは狙いの光の玉が伸び（敵の上で離す）、ほかの札は指に付いてくる（コンボの数字より上で離す）。
// 強化した時の内容（強化済みなら元の内容）は、マウスは右ボタンを押している間、指は立てた札の横のボタンで見る。
// 指でつかんでいる間は、札の説明を、指とその先を隠さない側に出す（HeldNote.tsx）。
// 触った時の音（触れる・持ち上げる・戻す・めくる）は、いつ何を鳴らすかを audio/cardFeel.ts が決める。使った時の音は director.ts。
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import type { BattleCardInstanceDto } from '../../api/types'
import { CardConditionProvider } from '../../components/cardConditions'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { toHandCardDemo } from '../../screens/battleScreen/dtoAdapter'
import { CardFeel, type CardFeelSound, type CardRelease, type CardSeat } from '../audio/cardFeel'
import { useKvSound } from '../ui/kvHooks'
import { AimLine } from './AimLine'
import { BattleCard } from './BattleCard'
import { chainedCard, counterpart } from './battleModel'
import { Chains } from './Chains'
import type { Arrival } from './director'
import { HeldNote } from './HeldNote'
import { dockSide, type DockSide } from './dock'
import { inStage, startGrip, toStage } from './grip'
import { HandNote } from './HandNote'
import { CARD, fanLayout, hoverPose, playLine, poseTransform, tapPose, type Point, type Pose, type Size } from './layout'

/** バックパックからつかんで来る札。over = 離すと手札に加わる所まで来た。 */
export type HandGuest = 'near' | 'over'

type Props = {
  cards: readonly BattleCardInstanceDto[]
  /** いる間は、手札の端に席を 1 つ空ける。 */
  guest: HandGuest | null
  energy: number
  /** 持ち主の今の帯電（帯電の仕組みが無い時は null。放電の行の明るさに使う）。 */
  charge?: number | null
  /** 蓄電で、縁に稲妻が走っている札（director.ts）。 */
  sparks?: Readonly<Record<string, number>>
  stage: Size
  arrivals: Readonly<Record<string, Arrival>>
  /** 自分の番ではない間は、読めるが使えない。 */
  locked: boolean
  onPlay: (cardInstanceId: string, options: { from: Pose; targetId?: string | null }) => void
  /** その場所にいる、狙えるキャラ。 */
  targetAt: (point: Point, attack: boolean) => string | null
  onAim: (aim: { attack: boolean; hot: string | null } | null) => void
}

/** dock = 指でつかんでいる時、説明を出す側。 */
type Drag = { id: string; at: Point; targetId: string | null; dock: DockSide | null }

const DRAG_SCALE = 1.16
const nothing = () => {}
const NO_SPARKS: Readonly<Record<string, number>> = {}
/** 立てた札の頭（狙いの光の玉が出る所）。 */
const headOf = (pose: Pose): Point => ({ x: pose.x, y: pose.y - CARD.height * pose.s / 2 + 8 })

// ---------------------------------------------------------------- 1 枚

type SlotProps = {
  id: string
  demo: HandCardDemo
  rest: Pose
  pose: Pose
  order: number
  raised: boolean
  dragging: boolean
  locked: boolean
  arrival: Arrival | undefined
  charge: number | null
  /** 蓄電 1 回ごとに変わる番号（縁の稲妻を、その度に最初から走らせる）。 */
  spark: number | undefined
  /** 束縛・沈黙で、この種類の札が使えない（絵の所に鎖を掛ける）。 */
  chained: boolean
  onEnter: (id: string) => void
  onLeave: (id: string) => void
  onPress: (event: ReactPointerEvent, id: string) => void
  onClick: (id: string) => void
}

const Slot = memo(function Slot({ id, demo, rest, pose, order, raised, dragging, locked, arrival, charge, spark, chained, onEnter, onLeave, onPress, onClick }: SlotProps) {
  // 山から来た時の動きは、手札に加わった時の 1 度だけ。
  const [born] = useState(arrival)
  const face = useMemo(() => (
    // 押した時の動作は外側で受ける（Card には「押せる」ことだけを伝える）。
    <CardConditionProvider view={{ charge, unmet: !!demo.unmetReason }}><BattleCard demo={demo} onClick={nothing} detailsDisabled /></CardConditionProvider>
  ), [charge, demo])
  return (
    <div className="kv-hand__slot" data-card-id={demo.cardId} data-instance-id={id} data-raised={raised ? 'true' : undefined}
      data-dim={!demo.playable && !locked ? 'true' : undefined} data-dragging={dragging ? 'true' : undefined}
      data-chained={chained ? 'true' : undefined}
      data-combo={demo.playable && !locked && demo.comboContinues ? 'true' : undefined}
      style={{ zIndex: raised || dragging ? 60 : order + 1 }}
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') onEnter(id) }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') onLeave(id) }}
      onPointerDown={(event) => onPress(event, id)}
      onFocus={(event) => { if (event.target.matches(':focus-visible')) onEnter(id) }}
      onBlur={() => onLeave(id)}
      onClick={() => onClick(id)}>
      <span className="kv-hand__pad" style={{ transform: poseTransform(rest) }} />
      <div className="kv-hand__card" data-born={!born ? undefined : born.solid ? 'solid' : 'true'}
        style={{
          transform: poseTransform(pose),
          ...(born ? { '--kv-from': poseTransform(born.from), animationDelay: `${Math.round(born.delay)}ms` } : {}),
        } as CSSProperties}>
        {face}
        {chained && <Chains shape="card" />}
        {spark !== undefined && <i key={spark} className="kv-hand__spark" aria-hidden="true" />}
      </div>
    </div>
  )
})

// ---------------------------------------------------------------- 手札

export function Hand({ cards, guest, energy, charge = null, sparks = NO_SPARKS, stage, arrivals, locked, onPlay, targetAt, onAim }: Props) {
  const { catalog } = useCardCatalog()
  const sound = useKvSound()
  /** 触った時の音の決まり（間引き・高さ）。 */
  const [feel] = useState(() => new CardFeel())
  const root = useRef<HTMLDivElement>(null)
  const [raised, setRaised] = useState<string | null>(null)
  /** 指で立てた札と、その時に触れた所（舞台の座標）。札は、ここを真ん中にして立つ。カーソルやキーで立てた札には無い。 */
  const [tapped, setTapped] = useState<{ id: string; at: Point } | null>(null)
  if (tapped !== null && tapped.id !== raised) setTapped(null)
  /** 今押している指が、最初に触れた所。 */
  const pressAt = useRef<Point | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  /** 右ボタンで、強化した時の内容を見ている札。 */
  const [flipped, setFlipped] = useState<string | null>(null)
  /** 指で触っている（立てた札に、見比べるボタンを付ける）。 */
  const [touched, setTouched] = useState(false)
  /** ボタンで見比べている札。別の札を立てたら、元の姿に戻る。 */
  const [compared, setCompared] = useState<string | null>(null)
  if (compared !== null && compared !== raised) setCompared(null)
  /** 直前に押したのが指か（指は、1 度目で立てて 2 度目で使う）。 */
  const byTouch = useRef(false)
  /** つかんで離した直後・長く押して離した直後の click は、押したことにしない。 */
  const swallow = useRef(false)
  const release = useRef<(() => void) | null>(null)

  const demos = useMemo(() => cards.map(card => {
    const demo = toHandCardDemo(card, catalog, energy)
    return card.instanceId === flipped || card.instanceId === compared ? counterpart(demo, catalog?.[card.cardDefinitionId]) : demo
  }), [cards, catalog, compared, energy, flipped])
  const focus = drag?.id ?? raised
  const focusIndex = focus === null ? -1 : cards.findIndex(card => card.instanceId === focus)
  const seats = cards.length + (guest ? 1 : 0)
  const rests = useMemo(() => fanLayout(seats, stage), [seats, stage])
  const spread = useMemo(() => fanLayout(seats, stage, focusIndex >= 0 ? focusIndex : null), [focusIndex, seats, stage])
  const dragIndex = drag ? cards.findIndex(card => card.instanceId === drag.id) : -1
  const dragAttack = dragIndex >= 0 && demos[dragIndex].type === 'attack'

  // つかんでいる間の処理は、いつも最新の値で動かす。
  /** 立てた札の姿勢: 指で立てた札は触れた所、ほかは扇の席の真上。 */
  const standPose = useCallback((index: number): Pose => {
    const spot = tapped && cards[index]?.instanceId === tapped.id ? tapped.at : null
    return spot ? tapPose(spot, stage) : hoverPose(rests[index], stage)
  }, [cards, rests, stage, tapped])
  const latest = useRef({ cards, demos, rests, stage, locked, raised, standPose, onPlay, targetAt, onAim, sound })
  useEffect(() => { latest.current = { cards, demos, rests, stage, locked, raised, standPose, onPlay, targetAt, onAim, sound } })
  useEffect(() => () => release.current?.(), [])

  // 指で立てた札は、ほかの所を触ったら寝かせる（見比べるボタンは別）。
  useEffect(() => {
    if (raised === null) return
    const away = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && !(event.target instanceof Element && event.target.closest('.kv-hand__slot, .kv-handflip'))) setRaised(null)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [raised])

  useEffect(() => {
    if (flipped === null) return
    const back = () => setFlipped(null)
    window.addEventListener('mouseup', back)
    window.addEventListener('blur', back)
    return () => {
      window.removeEventListener('mouseup', back)
      window.removeEventListener('blur', back)
    }
  }, [flipped])

  const ring = useCallback((made: CardFeelSound | null) => {
    if (made) latest.current.sound.se(made.cue, { volume: made.volume, pan: made.pan, lift: made.lift })
  }, [])
  /** その札の席（左から何枚目か）。音の高さと左右は、ここで決まる。 */
  const seatOf = useCallback((id: string): CardSeat => {
    const { cards: hand } = latest.current
    return { index: hand.findIndex(card => card.instanceId === id), count: hand.length }
  }, [])

  const enter = useCallback((id: string) => {
    setRaised(id)
    ring(feel.touch(id, seatOf(id)))
  }, [feel, ring, seatOf])
  const leave = useCallback((id: string) => {
    setRaised(current => current === id ? null : current)
    feel.leave(id)
  }, [feel])

  const press = useCallback((event: ReactPointerEvent, id: string) => {
    if (event.button === 2 && event.pointerType === 'mouse') {
      setFlipped(id)
      ring(feel.turn())
    }
    if (event.button !== 0 || !event.isPrimary) return
    byTouch.current = event.pointerType !== 'mouse'
    pressAt.current = byTouch.current ? toStage(event, root.current, latest.current.stage) : null
    setTouched(byTouch.current)
    swallow.current = false
    release.current?.()
    const find = () => latest.current.cards.findIndex(card => card.instanceId === id)
    /** この指で、もう持ち上げる音を鳴らした（長押しで立てた）・つかんでいる・離した後どうなったか。 */
    let lifted = false
    let gripped = false
    let outcome: CardRelease = 'back'
    release.current = startGrip(event, () => root.current, () => latest.current.stage, {
      onHold() {
        // 長押しは、読むために立てるだけ。離しても使わない。
        swallow.current = true
        if (latest.current.raised !== id) {
          ring(feel.stand(id, seatOf(id)))
          lifted = true
        }
        setRaised(id)
        setTapped(pressAt.current && { id, at: pressAt.current })
      },
      onMove(at) {
        const { demos: faces, stage: size, locked: closed, targetAt: whoAt, onAim: aim } = latest.current
        const index = find()
        if (index < 0 || closed) return false
        swallow.current = true
        if (!gripped) ring(feel.grab(id, seatOf(id), lifted))
        gripped = true
        const attack = faces[index].type === 'attack'
        const targetId = inStage(at, size) ? whoAt(at, attack) : null
        // 長押しで立てたままの別の札は、寝かせる。見比べていても、つかんだら元の姿。
        setRaised(current => current === id ? current : null)
        setCompared(null)
        const first: DockSide = attack || at.x >= size.width / 2 ? 'left' : 'right'
        setDrag(current => ({ id, at, targetId, dock: byTouch.current ? dockSide(current?.id === id && current.dock ? current.dock : first, at, size) : null }))
        aim({ attack, hot: targetId })
        return true
      },
      onDrop(at) {
        const { demos: faces, rests: poses, stage: size, locked: closed, targetAt: whoAt, onPlay: play } = latest.current
        const index = find()
        // つかんでいる間に、番が終わった・選ぶ窓が開いたなど。
        if (index < 0 || closed) {
          if (index < 0) outcome = 'gone'
          setRaised(null)
          return
        }
        const attack = faces[index].type === 'attack'
        const targetId = whoAt(at, attack)
        if (targetId || at.y < playLine(size)) {
          outcome = 'used'
          play(id, { from: attack ? hoverPose(poses[index], size, true) : { ...at, r: 0, s: DRAG_SCALE }, targetId })
          setRaised(null)
        } else if (byTouch.current) setRaised(null)
      },
      onEnd(held, cancelled) {
        release.current = null
        // 使わずに離した・途中でやめた時は、札を手札へ戻す音。
        if (gripped) ring(feel.release(outcome))
        if (held) latest.current.onAim(null)
        if (held && cancelled) setRaised(null)
        setDrag(null)
      },
    })
  }, [feel, ring, seatOf])

  const click = useCallback((id: string) => {
    if (swallow.current) {
      swallow.current = false
      return
    }
    const { cards: hand, rests: poses, raised: up, standPose: stand, onPlay: play } = latest.current
    if (byTouch.current && up !== id) {
      setRaised(id)
      setTapped(pressAt.current && { id, at: pressAt.current })
      ring(feel.stand(id, seatOf(id)))
      return
    }
    const index = hand.findIndex(card => card.instanceId === id)
    if (index < 0) return
    play(id, { from: up === id ? stand(index) : poses[index] })
    feel.release('used')
    if (byTouch.current) setRaised(null)
  }, [feel, ring, seatOf])

  return (
    <div ref={root} className="kv-hand" data-kv-sound="off" data-locked={locked ? 'true' : undefined} data-kv-escape={drag ? 'true' : undefined}
      role="group" aria-label={`手札 ${cards.length}枚`} onKeyDownCapture={() => {
        byTouch.current = false
        setTouched(false)
        swallow.current = false
      }}>
      {cards.map((card, index) => {
        const id = card.instanceId
        const dragging = drag?.id === id
        const up = raised === id || dragging
        const pose = dragging ? (dragAttack ? hoverPose(rests[index], stage, true) : { ...drag.at, r: 0, s: DRAG_SCALE }) : up ? standPose(index) : spread[index]
        return (
          <Slot key={id} id={id} demo={demos[index]} rest={rests[index]} pose={pose} order={index} raised={up} dragging={dragging}
            locked={locked} arrival={arrivals[id]} charge={charge} spark={sparks[id]} chained={chainedCard(card)} onEnter={enter} onLeave={leave} onPress={press} onClick={click} />
        )
      })}
      {guest && <span className="kv-hand__seat" data-on={guest === 'over' ? 'true' : undefined} style={{ transform: poseTransform(rests[cards.length]) }} aria-hidden="true" />}
      {focusIndex >= 0 && !drag && (
        <HandNote demo={demos[focusIndex]} charge={charge} pose={standPose(focusIndex)} stage={stage}
          compare={touched ? { on: compared !== null, onToggle: () => setCompared(compared === null ? raised : null) } : null} />
      )}
      {drag?.dock && dragIndex >= 0 && <HeldNote side={drag.dock} stage={stage} demo={demos[dragIndex]} charge={charge} />}
      {drag && dragAttack && <AimLine from={headOf(hoverPose(rests[dragIndex], stage, true))} to={drag.at} locked={drag.targetId !== null} />}
    </div>
  )
}
