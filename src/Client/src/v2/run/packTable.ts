// src/Client/src/v2/run/packTable.ts
// カードパックを開けて、裏向きに配り、1 枚ずつめくっていく進行。絵と音は CardDeal.tsx が付ける。
// 段階: sealed 未開封 → tearing 裂けていく → dealing 裏向きに配る → backs めくっていく → open 全部表（ここから 1 枚を選べる）。
// 進むのは見せ方だけで、受け取りの命令は、どの段階からも送らない。開けた所・めくった札は覚えておき、開き直しても裏へは戻さない。
import type { MotionLevel } from '../../presentation'
import type { Luck } from '../fx/luck'
import { createTimers } from '../ui/useTimers'
import {
  CRY_MS, dealBeats, EDGE_MS, finishHoldMs, GUARD_MS, holdMs, MEND_MS, sharedHoldMs, SHOWN_MS, SPOT_MS, SWEEP_MS, TEAR_MS, type DealFace, type Omen,
} from './packShow'
import { markShow, seenShow } from './seen'

export type PackStage = 'sealed' | 'tearing' | 'dealing' | 'backs' | 'open'
/** 裂き始めた端。 */
export type Side = 'left' | 'right'

export type PackView = {
  stage: PackStage
  faces: readonly DealFace[]
  /** 1 度止まってから開いた札（表は、横を向いた所から開く）。 */
  held: readonly number[]
  /** 止まった札が、光をためる長さ（札ごと。止まらない札は 0）。 */
  waits: readonly number[]
  /** 名乗っている札。字が重ならないように、いつも 1 枚だけ。 */
  cry: number | null
  /** ほかの札の光を引いて、目立たせている札。 */
  spot: number | null
}

/** 進行に合わせて付ける、絵と音。 */
export type PackCues = {
  /** 袋が、また少し裂けた（p = 裂けた割合）。 */
  ripped: (p: number, side: Side) => void
  opened: () => void
  /** 裏向きの札が 1 枚、袋から出た。 */
  dealt: () => void
  /** めくり始めた。 */
  flipped: () => void
  /** 横を向いたまま止まって、ms の間、光をためる。alone = ほかに止まっている札が無い（重なった時は、音を重ねない）。 */
  gathering: (index: number, ms: number, alone: boolean) => void
  /** 表が見えた。 */
  shown: (index: number) => void
}

export type PackPlan = {
  lucks: readonly Luck[]
  omens: readonly Omen[]
  motion: MotionLevel
  cues: PackCues
}

const nothing = () => undefined
const SILENT: PackCues = { ripped: nothing, opened: nothing, dealt: nothing, flipped: nothing, gathering: nothing, shown: nothing }

/** 裂け具合: born から ms かけて at → to へ動く（指で引いている間は at = to）。 */
type Tear = { at: number; to: number; born: number; ms: number; side: Side }

/** 裂ける音と火花を、袋の幅の何分の 1 ごとに出すか。 */
const TICKS = 8

export class PackTable {
  private readonly name: string
  private view: PackView
  private readonly listeners = new Set<() => void>()
  private readonly timers = createTimers()
  private plan: PackPlan
  private tear: Tear = { at: 0, to: 0, born: 0, ms: 0, side: 'left' }
  /** めくり始めた札と、なぞられて順番を待っている札。 */
  private readonly begun = new Set<number>()
  private readonly queued = new Set<number>()
  private sweepAt = 0
  /** 止まっている札を開く拍（待たずに開く時に、取りやめる）。 */
  private readonly holds = new Map<number, () => void>()
  /** 重なって止まっている札の中で、最初の 1 枚がめくれ始めた時刻。 */
  private heldFrom = 0
  /** 選べるようになるまでの拍。 */
  private stopGuard: () => void = nothing

  /** name = この候補の名前。同じ名前なら、開けた所・めくった札から始まる。 */
  constructor(name: string, count: number, motion: MotionLevel) {
    this.name = name
    this.plan = { lucks: [], omens: [], motion, cues: SILENT }
    const faces = Array.from({ length: count }, (_, index): DealFace => motion === 'off' || seenShow(this.cardKey(index)) ? 'face' : 'back')
    faces.forEach((face, index) => { if (face === 'face') this.begun.add(index) })
    const stage = faces.every(face => face === 'face') ? 'open' : seenShow(this.packKey) ? 'backs' : 'sealed'
    this.view = { stage, faces, held: [], waits: faces.map(() => 0), cry: null, spot: null }
  }

  private get packKey() { return `${this.name}#pack` }
  private cardKey(index: number) { return `${this.name}#${index}` }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  readonly getSnapshot = () => this.view

  private patch(next: Partial<PackView>) {
    this.view = { ...this.view, ...next }
    this.listeners.forEach(listener => listener())
  }

  configure(plan: PackPlan) {
    this.plan = plan
  }

  /** 画面が付いた。はじめから全部表の時は、もう見せた物として覚えておく。 */
  attach() {
    if (this.view.stage === 'open') this.remember()
  }

  /** 画面が消えた: 残っている拍を取りやめる。 */
  detach() {
    this.timers.clear()
  }

  private remember() {
    markShow(this.packKey)
    this.view.faces.forEach((_, index) => markShow(this.cardKey(index)))
  }

  private luck(index: number): Luck {
    return this.plan.lucks[index] ?? 0
  }

  // ------------------------------------------------------------ 袋を裂く

  /** 今の裂け具合（0〜1）と、裂き始めた端。描く側が、1 こまごとに聞く。 */
  readonly tearAt = (now: number): { tear: number; from: Side } => {
    const { at, to, born, ms, side } = this.tear
    const t = ms > 0 ? Math.max(0, Math.min(1, (now - born) / ms)) : 1
    return { tear: at + (to - at) * t, from: side }
  }

  /** 指で引いた所まで裂く。もうつかんでいられない（開いた）時は false。 */
  pull(p: number, side: Side): boolean {
    if (this.view.stage !== 'sealed') return false
    const before = this.tear.to
    const next = Math.max(0, Math.min(1, p))
    this.tear = { at: next, to: next, born: 0, ms: 0, side }
    if (next >= 1) {
      this.unseal()
      return false
    }
    if (Math.floor(next * TICKS) > Math.floor(before * TICKS)) this.plan.cues.ripped(next, side)
    return true
  }

  /** 引いていた指を離した。enough = 開くだけの長さを引いた（決まりは swipe.ts）。 */
  letGo(enough: boolean) {
    if (enough) this.rip()
    else this.mend()
  }

  /** 裂くのをやめた: 元へ戻る。 */
  mend() {
    if (this.view.stage !== 'sealed') return
    this.tear = { at: this.tear.to, to: 0, born: performance.now(), ms: this.plan.motion === 'full' ? MEND_MS : 0, side: this.tear.side }
  }

  /** 残りが、ひとりでに裂ける。 */
  private rip() {
    if (this.view.stage !== 'sealed') return
    const { motion, cues } = this.plan
    const born = performance.now()
    const { tear: at, from: side } = this.tearAt(born)
    const ms = motion === 'full' ? TEAR_MS * (1 - at) : 0
    this.tear = { at, to: 1, born, ms, side }
    this.patch({ stage: 'tearing' })
    if (ms > 0) {
      for (let k = Math.floor(at * TICKS) + 1; k < TICKS; k++) this.timers.after((k / TICKS - at) * TEAR_MS, () => cues.ripped(k / TICKS, side))
    }
    this.timers.after(ms, () => this.unseal())
  }

  /** 開いた袋から、裏向きの札が順に出る。 */
  private unseal() {
    const { motion, cues } = this.plan
    const { faces } = this.view
    this.timers.clear()
    markShow(this.packKey)
    this.tear = { ...this.tear, at: 1, to: 1, ms: 0 }
    this.patch({ stage: 'dealing' })
    cues.opened()
    const { step, end } = dealBeats(faces.length, motion)
    faces.forEach((_, index) => this.timers.after(index * step, cues.dealt))
    this.timers.after(end, () => this.settle())
  }

  private settle() {
    this.timers.clear()
    this.patch({ stage: 'backs' })
  }

  // ------------------------------------------------------------ めくる

  /** 押した。index = 押した札（札でない所は null）。押すたびに、次の段階か、次の 1 枚へ進む。 */
  press(index: number | null) {
    const { stage, faces } = this.view
    if (stage === 'sealed') this.rip()
    else if (stage === 'tearing') this.unseal()
    else if (stage === 'dealing') this.settle()
    else if (stage === 'backs') {
      const at = index !== null && faces[index] !== 'face' ? index : this.leftover()
      if (at === null) this.guard()
      else if (faces[at] === 'hold') this.unfold(at)
      else this.turn(at)
    }
  }

  /** なぞった札。続けてめくれるように、少しずつ間を空ける。 */
  sweep(index: number) {
    if (this.view.stage !== 'backs' || this.begun.has(index) || this.queued.has(index)) return
    this.queued.add(index)
    const now = performance.now()
    const at = Math.max(now, this.sweepAt)
    this.sweepAt = at + SWEEP_MS
    this.timers.after(at - now, () => this.turn(index))
  }

  /** まだ表でない札（左から。裏の札が先で、止まっている札は後）。 */
  private leftover(): number | null {
    const { faces } = this.view
    const back = faces.indexOf('back')
    const index = back >= 0 ? back : faces.indexOf('hold')
    return index >= 0 ? index : null
  }

  private face(index: number, face: DealFace): readonly DealFace[] {
    return this.view.faces.map((old, i) => i === index ? face : old)
  }

  private turn(index: number) {
    if (this.begun.has(index)) return
    this.begun.add(index)
    markShow(this.cardKey(index))
    const { motion, omens, cues } = this.plan
    // 溜めは、順に待たせずに重ねる。ほかの札が止まっている間にめくった札は、その分だけ短く止まる（続けて押しても、なぞっても、全体は長引かない）。
    const now = performance.now()
    const alone = this.holds.size === 0
    if (alone) this.heldFrom = now
    const hold = sharedHoldMs(holdMs(this.luck(index), omens[index] ?? 'plain', motion), now - this.heldFrom)
    cues.flipped()
    if (hold === 0) {
      this.patch({ faces: this.face(index, 'face') })
      this.timers.after(SHOWN_MS, () => this.shown(index))
      return
    }
    this.patch({ faces: this.face(index, 'hold'), waits: this.waits([index], hold) })
    const gather = this.timers.after(EDGE_MS, () => cues.gathering(index, hold, alone))
    const open = this.timers.after(EDGE_MS + hold, () => this.unfold(index))
    this.holds.set(index, () => {
      gather()
      open()
    })
  }

  private waits(indexes: readonly number[], ms: number): readonly number[] {
    return this.view.waits.map((old, i) => indexes.includes(i) ? ms : old)
  }

  /** 止まっていた札が、表へ開く。 */
  private unfold(index: number) {
    this.holds.get(index)?.()
    this.holds.delete(index)
    this.patch({ faces: this.face(index, 'face'), held: [...this.view.held, index] })
    this.shown(index)
  }

  private shown(index: number) {
    const luck = this.luck(index)
    this.plan.cues.shown(index)
    // 名乗るのは、いつも 1 枚。よい方が残る。
    const { cry } = this.view
    if (luck > 0 && (cry === null || this.luck(cry) <= luck)) {
      this.patch({ cry: index })
      this.timers.after(CRY_MS, () => { if (this.view.cry === index) this.patch({ cry: null }) })
    }
    if (luck >= 2) {
      this.patch({ spot: index })
      this.timers.after(SPOT_MS, () => { if (this.view.spot === index) this.patch({ spot: null }) })
    }
    if (this.leftover() === null) this.guard()
  }

  /** 全部表になった。押すのが止まって、ひと呼吸置いたら、選べるようになる（めくった勢いで、札を選んでしまわない）。 */
  private guard() {
    this.stopGuard()
    this.stopGuard = this.timers.after(GUARD_MS, () => this.patch({ stage: 'open' }))
  }

  /**
   * 残りを全部めくる。光と音は、残っていた中でいちばんよい札の分だけ。
   * 残りにエピック以上があれば、その札だけが、そろって短く止まってから、いっぺんに開く（1 枚ずつは待たせない）。
   * 止まっている札がある時（止まっている間に、もう一度押した時も）は、待たずに全部開く。
   */
  finish() {
    const { stage, faces, held } = this.view
    if (stage === 'open') return
    const { cues, motion } = this.plan
    const stopped = faces.flatMap((face, index) => face === 'hold' ? [index] : [])
    this.timers.clear()
    this.holds.clear()
    this.remember()
    if (stage === 'sealed' || stage === 'tearing') cues.opened()
    const rest = faces.flatMap((face, index) => face === 'face' ? [] : [index])
    rest.forEach(index => this.begun.add(index))
    if (rest.length === 0) {
      this.patch({ stage: 'backs', cry: null, spot: null })
      this.guard()
      return
    }
    cues.flipped()
    const best = rest.reduce((a, b) => this.luck(b) > this.luck(a) ? b : a)
    const hold = stopped.length > 0 ? 0 : finishHoldMs(this.luck(best), motion)
    if (hold === 0) {
      this.patch({ stage: 'backs', faces: faces.map(() => 'face'), held: [...held, ...stopped], cry: null, spot: null })
      this.timers.after(SHOWN_MS, () => this.shown(best))
      return
    }
    const good = rest.filter(index => this.luck(index) >= 2)
    this.patch({ stage: 'backs', faces: faces.map((_, index): DealFace => good.includes(index) ? 'hold' : 'face'), waits: this.waits(good, hold), cry: null, spot: null })
    // 止まっている札は、1 枚ずつ押せば、その札だけ先に開く（press → unfold）。
    good.forEach(index => this.holds.set(index, nothing))
    this.timers.after(EDGE_MS, () => cues.gathering(best, hold, true))
    this.timers.after(EDGE_MS + hold, () => {
      // 先に押して開けた札は、ここでは開き直さない。
      const still = good.filter(index => this.view.faces[index] === 'hold')
      still.forEach(index => this.holds.delete(index))
      this.patch({ faces: this.view.faces.map((face, index) => still.includes(index) ? 'face' : face), held: [...this.view.held, ...still] })
      if (still.includes(best)) this.shown(best)
      else if (this.leftover() === null) this.guard()
    })
  }
}
