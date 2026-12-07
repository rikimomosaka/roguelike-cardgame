/**
 * ピンが下の物（地図のマス・ほかのピン）に重なった所だけ半透明にするための計算。
 * 円で近似する（マスもピンの顔も丸い）。
 */

export type Circle = { x: number; y: number; r: number }

/** ピンの顔の半径（ピンの中の px。TapPins.css の 44px の半分）。顔の中心が、押した位置。 */
export const PIN_FACE_RADIUS = 22
/** 重なった所の濃さ（0 = 見えない、1 = そのまま）。 */
export const OVERLAP_ALPHA = 0.35

/**
 * ピンに掛ける mask-image。重なる物が無ければ null。
 * @param anchor ピンの顔の中心（画面の上の位置）
 * @param scale ピンの画面の上での倍率（ピンの中の 1px が、画面の何 px か）
 * @param below 下にある物（画面の上の位置と半径）
 */
export function overlapMask(anchor: { x: number; y: number }, scale: number, below: readonly Circle[]): string | null {
  if (!(scale > 0)) return null
  const faceRadius = PIN_FACE_RADIUS * scale
  const round = (value: number) => Math.round(value * 10) / 10
  const layers = below
    .filter(circle => Math.hypot(circle.x - anchor.x, circle.y - anchor.y) < circle.r + faceRadius)
    .map(circle => {
      // ピンの箱の左上は、顔の中心から (−半径, −半径)。そこからの位置に直す。
      const x = round((circle.x - anchor.x) / scale + PIN_FACE_RADIUS)
      const y = round((circle.y - anchor.y) / scale + PIN_FACE_RADIUS)
      const r = round(circle.r / scale)
      return `radial-gradient(circle at ${x}px ${y}px, rgba(0, 0, 0, ${OVERLAP_ALPHA}) ${r}px, #000 ${r + 1}px)`
    })
  return layers.length > 0 ? layers.join(', ') : null
}
