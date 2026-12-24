// src/Client/src/v2/battle/grip.ts
// 札や品をつかんで動かす操作の、指の追いかけ方。手札（Hand）とバックパックの列（PackShelf）が同じ決まりで使う:
// 少し動かしたら「つかんだ」とみなし、離した所の座標で決まる（最後に動いた所ではない。速く払うと、2 つは離れている）。
// 舞台の外で離した時・指を取り上げられた時・よそへ移った時・上に別の画面が開いた時・Esc・右ボタンは、やめたことになる。
import { HOLD_MS } from '../ui/cardNote'
import { windowOpen } from '../ui/windowHost'
import type { Point, Size } from './layout'

/** これより動かしたら、押したのではなく、つかんだとみなす（舞台の px。指はぶれるので、画面の上でもこれだけ動くまで待つ）。 */
const DRAG_FROM = 10

const boxOf = (root: Element | null) => root?.closest('.kv-stage')?.getBoundingClientRect()
/** 舞台の 1 px が、画面で何 px か。 */
const pixelsOf = (root: Element | null, stage: Size): number => (boxOf(root)?.width || stage.width) / stage.width

/** 画面の座標を、舞台の座標に直す。 */
export function toStage(event: { clientX: number; clientY: number }, root: Element | null, stage: Size): Point {
  const box = boxOf(root)
  if (!box || box.width === 0) return { x: event.clientX, y: event.clientY }
  const scale = pixelsOf(root, stage)
  return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale }
}

/** 舞台の中か（外では、何も狙わず、何も起こさない）。 */
export const inStage = ({ x, y }: Point, { width, height }: Size): boolean => x >= 0 && y >= 0 && x <= width && y <= height

export type Grip = {
  /** つかんだとみなす動き（画面の CSS px）。書かなければ DRAG_FROM。 */
  from?: number
  /** ほかの指が触れたら、やめる。 */
  alone?: boolean
  /** 指を動かさずに、長く押している。 */
  onHold?: () => void
  /** つかんで動かしている間、動くたびに呼ぶ。false を返したら、つかむのをやめる。 */
  onMove: (at: Point) => boolean
  /** 舞台の中で離した（つかんでいた時だけ）。at は、離した所。 */
  onDrop: (at: Point) => void
  /** やめた・離した後に 1 度だけ呼ぶ。held = つかんでいたか、cancelled = 途中でやめたか。 */
  onEnd: (held: boolean, cancelled: boolean) => void
}

type Press = { pointerId: number; clientX: number; clientY: number; pointerType?: string }

/** pointerdown から始める。追うのは、その指だけ。返すのは、途中でやめる関数。 */
export function startGrip(event: Press, root: () => Element | null, stage: () => Size, grip: Grip): () => void {
  const { pointerId, pointerType } = event
  const origin = toStage(event, root(), stage())
  let held = false
  let ended = false
  const hold = pointerType === 'touch' && grip.onHold ? window.setTimeout(grip.onHold, HOLD_MS) : undefined

  const end = (cancelled: boolean) => {
    if (ended) return
    ended = true
    window.clearTimeout(hold)
    window.removeEventListener('pointerdown', other, true)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', drop)
    window.removeEventListener('pointercancel', lost)
    window.removeEventListener('blur', cancel)
    window.removeEventListener('resize', cancel)
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('contextmenu', menu, true)
    document.removeEventListener('visibilitychange', hide)
    grip.onEnd(held, cancelled)
  }
  const cancel = () => end(true)
  const reach = grip.from !== undefined ? grip.from / pixelsOf(root(), stage())
    : pointerType === 'mouse' ? DRAG_FROM : Math.max(DRAG_FROM, DRAG_FROM / pixelsOf(root(), stage()))
  const stay = (at: Point) => !held && Math.hypot(at.x - origin.x, at.y - origin.y) < reach
  /** つかんだまま、そこまで動いた。つかんでいられない時は false。 */
  const follow = (at: Point): boolean => {
    window.clearTimeout(hold)
    if (windowOpen() || !grip.onMove(at)) return false
    held = true
    return true
  }

  const move = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== pointerId) return
    // 窓の外などでボタンを離していて、離した知らせが届かなかった。
    if (moveEvent.pointerType === 'mouse' && (moveEvent.buttons & 1) === 0) {
      cancel()
      return
    }
    const at = toStage(moveEvent, root(), stage())
    if (!stay(at) && !follow(at)) cancel()
  }
  const drop = (upEvent: PointerEvent) => {
    if (upEvent.pointerId !== pointerId) return
    const at = toStage(upEvent, root(), stage())
    if (stay(at)) {
      end(false)
      return
    }
    // 速く払うと、動いた知らせが来ないまま離れることがある。その時は、ここで 1 度つかんだことにする。
    if (!inStage(at, stage()) || windowOpen() || !(held || follow(at))) {
      cancel()
      return
    }
    grip.onDrop(at)
    end(false)
  }
  const lost = (cancelEvent: PointerEvent) => { if (cancelEvent.pointerId === pointerId) cancel() }
  const other = (downEvent: PointerEvent) => { if (grip.alone && downEvent.pointerId !== pointerId) cancel() }
  const hide = () => { if (document.visibilityState === 'hidden') cancel() }
  const key = (keyEvent: KeyboardEvent) => {
    if (keyEvent.key !== 'Escape' || !held) return
    keyEvent.preventDefault()
    cancel()
  }
  const menu = (menuEvent: Event) => {
    menuEvent.preventDefault()
    // 指の長押しで出るメニューは、出さないだけ（そのまま動かせる）。
    if (pointerType !== 'touch') cancel()
  }

  window.addEventListener('pointerdown', other, true)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', drop)
  window.addEventListener('pointercancel', lost)
  window.addEventListener('blur', cancel)
  window.addEventListener('resize', cancel)
  window.addEventListener('keydown', key, true)
  window.addEventListener('contextmenu', menu, true)
  document.addEventListener('visibilitychange', hide)
  return () => end(false)
}
