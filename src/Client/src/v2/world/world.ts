// src/Client/src/v2/world/world.ts
// 画面から「世界」へ頼む時の窓口。今いる場所・暗さ・光・揺れだけを伝える（描くのは WorldCanvas → worldEngine.ts）。
import { useEffect, useRef } from 'react'
import type { Rgb } from './worldEngine'
import type { PlaceId } from './places'

export type WorldState = {
  place: PlaceId
  /** 絵の暗さ（0〜1）。窓を重ねて読ませる画面で使う。 */
  dim: number
  /** 「帳の塔」の画面に映す広告の絵（虚飾の廃都だけ。無ければ、画面には乱れた映像だけが流れる）。 */
  ad?: string
}

type Point = { x: number; y: number }
/** 画面 1 枚の頼み。place が null の間は、下に重なっている画面の場所を見せる。 */
export type Claim = {
  show: (place: PlaceId | null, dim?: number, ad?: string) => void
  leave: () => void
}
/** 一瞬の出来事。 */
export type WorldBeat =
  | { kind: 'flash'; x: number; y: number; color: Rgb; power: number; life: number; r: number; paint: number }
  | { kind: 'shake'; power: number; life: number }
  | { kind: 'hush'; level: number; ms: number }
  | { kind: 'calm' }
  | { kind: 'lead'; to: Point | null }

/** 光の色（0〜1。画面の光の計算にそのまま渡す）。 */
export const LIGHTS = {
  fire: [1, 0.5, 0.16], blood: [1, 0.2, 0.26], frost: [0.36, 0.82, 1], crystal: [0.4, 0.9, 1], gold: [1, 0.78, 0.3],
  leaf: [0.4, 1, 0.56], violet: [0.68, 0.46, 1], white: [1, 0.96, 0.9],
} as const satisfies Record<string, Rgb>

let state: WorldState = { place: 'title', dim: 0 }
let origin: Point | null = null
/** 設定で止めていない物。 */
let may = { flash: true, shake: true }
const watchers = new Set<() => void>()
const listeners = new Set<(beat: WorldBeat) => void>()
const send = (beat: WorldBeat) => listeners.forEach(listener => listener(beat))
/** 今出ている画面の頼み。後から重なった画面ほど後ろ。いちばん後ろの、場所を決めている物が効く。 */
const claims: { place: PlaceId | null; dim: number; ad?: string }[] = []
function settle() {
  const top = claims.findLast(claim => claim.place !== null)
  if (top?.place) world.go(top.place, top.dim, top.ad)
}

export const world = {
  get: () => state,
  /** 場所か暗さが変わったら呼ばれる。 */
  watch(watcher: () => void) {
    watchers.add(watcher)
    return () => { watchers.delete(watcher) }
  },
  /** 一瞬の出来事（光・揺れ）を受け取る。 */
  listen(listener: (beat: WorldBeat) => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  go(place: PlaceId, dim = 0, ad?: string) {
    if (state.place === place && state.dim === dim && state.ad === ad) return
    state = { place, dim, ad }
    watchers.forEach(watcher => watcher())
  },
  /**
   * 画面 1 枚が、場所を頼み始める。上に重ねた画面が閉じれば、下の画面の、その時の場所へ戻る
   * （設定やカード選びを閉じた後に、前の場所が残らない）。誰も頼んでいない間は、最後の場所のまま。
   */
  claim(): Claim {
    const mine: (typeof claims)[number] = { place: null, dim: 0 }
    claims.push(mine)
    return {
      show(place, dim = 0, ad) {
        Object.assign(mine, { place, dim, ad })
        settle()
      },
      leave() {
        const at = claims.indexOf(mine)
        if (at >= 0) claims.splice(at, 1)
        settle()
      },
    }
  },
  /** 次に場所が変わる時、ここ（舞台の px）から組み替わる。 */
  from(point: Point) {
    origin = point
  },
  takeOrigin(): Point | undefined {
    const taken = origin ?? undefined
    origin = null
    return taken
  },
  /** 閃光と揺れの設定（WorldCanvas が伝える）。止めている間は、どの演出が頼んでも届かない。止めた瞬間に、残っている分も消す。 */
  allow(next: { flash: boolean; shake: boolean }) {
    const stopped = (may.flash && !next.flash) || (may.shake && !next.shake)
    may = { ...next }
    if (stopped) world.calm()
  },
  /** 残っている光と揺れを、今すぐ消す（演出を省略した時）。 */
  calm() {
    send({ kind: 'calm' })
  },
  /** paint（0〜1）= 照らした物を、光の色で染める強さ。0 なら、物の色のまま明るくなる（茶色い壁に紫の光を当てても、茶色いまま）。 */
  flash(point: Point, color: Rgb, { power = 1, life = 480, r = 150, paint = 0 }: { power?: number; life?: number; r?: number; paint?: number } = {}) {
    if (may.flash) send({ kind: 'flash', ...point, color, power, life, r, paint })
  },
  shake(power: number, life = 320) {
    if (may.shake) send({ kind: 'shake', power, life })
  },
  /** 景色を、ms の間だけ暗く沈める（level = 暗さ 0〜1。次に来る光へ目を集める）。閃光を止めている時は、暗くもしない。 */
  hush(level: number, ms: number) {
    if (may.flash) send({ kind: 'hush', level, ms })
  },
  /** カーソルの代わりに、灯をここへ飛ばす（誰も触っていない実演の間だけ）。null = 消す。 */
  lead(to: Point | null) {
    send({ kind: 'lead', to })
  },
}

/** この画面が出ている間、世界のどこにいるか。null = 下に重なっている画面の場所のまま。ad = その場所の画面に映す広告（rougeSpots.ts）。 */
export function usePlace(place: PlaceId | null, dim = 0, ad?: string) {
  const claim = useRef<Claim | null>(null)
  useEffect(() => {
    const mine = world.claim()
    claim.current = mine
    return mine.leave
  }, [])
  useEffect(() => { claim.current?.show(place, dim, ad) }, [place, dim, ad])
}
