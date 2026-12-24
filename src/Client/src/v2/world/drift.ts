// src/Client/src/v2/world/drift.ts
// 景色の中に立っている物（人・呼んだ仲間・影・足元の光・技の光）を、景色と一緒に動かす。
// 景色は、カーソルのほうへ少しずれ、技が当たると揺れる。その幅は、描く所（worldEngine.ts）が 1 こまに 1 度だけ決める（driftOf）。
// 立っている物には、同じこまで、同じ幅を 1 度だけ掛ける。入れ子にすると、二重にずれる。
// 窓・ボタン・手札・地図の道のように、画面に固定する物は立たせない。姿勢（立つ・座る・横たわる）には関わらない。
import { useLayoutEffect, type RefObject } from 'react'
import { cropOf, type Place } from './places'

type Point = { x: number; y: number }
type Size = { readonly width: number; readonly height: number }

const standing = new Set<HTMLElement>()
let drift: Point = { x: 0, y: 0 }

function shift(node: HTMLElement) {
  node.style.translate = `${drift.x}px ${drift.y}px`
}

/** 地面に立たせる（React の ref にそのまま渡せる）。返した関数で、元に戻る。 */
export function standOnGround(node: HTMLElement | null) {
  if (!node) return
  standing.add(node)
  node.style.willChange = 'translate'
  shift(node)
  return () => {
    standing.delete(node)
    node.style.willChange = ''
    node.style.translate = ''
  }
}

export const ground = {
  /** 立っている物があるか。 */
  peopled: () => standing.size > 0,
  /** 景色がずれた（舞台の px。右と下が正）。 */
  move({ x, y }: Point) {
    if (x === drift.x && y === drift.y) return
    drift = { x, y }
    standing.forEach(shift)
  },
  /** 画面の点の下にある、地面の点（立っている物の座標）。 */
  under: ({ x, y }: Point): Point => ({ x: x - drift.x, y: y - drift.y }),
}

/** ほかの ref が付いている物を、地面に立たせる。 */
export function useGround(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => standOnGround(ref.current), [ref])
}

/** カーソルが舞台の端にある時に、景色がずれる幅の 2 倍（舞台の大きさに対する割合）。 */
const SWAY: Point = { x: 0.023, y: 0.016 }

/**
 * 今の、景色のずれ。pan = カーソルの寄り（-0.5〜0.5）、jolt = 揺れ（舞台の px）。
 * 映っている絵（組み替わりの途中は 2 枚）の、どの端も出ない幅に収める。
 * ratio = 舞台の 1 px が画面の何ドットか。渡すと、画面のドットの刻みにそろえる（立っている物の絵を、にじませない）。
 */
export function driftOf(shown: readonly (Size & { place: Pick<Place, 'focus' | 'zoom'> })[], stage: Size, pan: Point, jolt: Point, ratio = 0): Point {
  let x = jolt.x - pan.x * stage.width * SWAY.x
  let y = jolt.y - pan.y * stage.height * SWAY.y
  for (const art of shown) {
    const { scale, x: left, y: top, width, height } = cropOf(art.place, art, stage)
    x = Math.min(left * scale, Math.max((left + width - art.width) * scale, x))
    y = Math.min(top * scale, Math.max((top + height - art.height) * scale, y))
  }
  // 0 を足すのは、-0 を出さないため。
  const step = (value: number) => (ratio > 0 ? Math.round(value * ratio) / ratio : value) + 0
  return { x: step(x), y: step(y) }
}
