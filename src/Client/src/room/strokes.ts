/**
 * マップに引く線（ルームのラン。2026-12-08〜）。ルートの相談用に、各自が自分の色で引く。
 * 点は地図（拡大・移動する層）の左上からの割合（層の中は 0〜1）を x, y, x, y… と並べた物。相手の拡大・移動が違っても同じ場所に出る。
 * サーバー（RoomService）と同じ決まり: 違う層の線は置いた時に消える／1 人の線は MAX_STROKES_PER_MEMBER 本まで。
 */

/** width: 線の太さ（地図を等倍で見た時の px）。 */
export type RoomStroke = { id: string; memberId: string; act: number; width: number; points: number[] }

/** ペンの太さ（描く人の画面の上での px。拡大率によらず同じ）。 */
export const PEN_WIDTH_PX = 4

/**
 * 今の拡大率で引く線の、地図の上での太さ。描く人の画面ではいつも PEN_WIDTH_PX に見えるようにするので、
 * 拡大して引いた線は細く（縮小すると、さらに細く見える）、縮小して引いた線は太く残る（拡大すると、その分太く見える）。
 */
export function penWidthAt(zoom: number): number {
  return zoom > 0 && Number.isFinite(zoom) ? PEN_WIDTH_PX / zoom : PEN_WIDTH_PX
}

/** 線 1 本の点の上限。 */
export const MAX_STROKE_POINTS = 512
/** 1 人が残せる線の本数。越えたら古い物から消す。 */
export const MAX_STROKES_PER_MEMBER = 60

/** 線を置く（同じ ID なら置き換える）。 */
export function upsertStroke(strokes: readonly RoomStroke[], stroke: RoomStroke): RoomStroke[] {
  const next = strokes.filter(existing => existing.act === stroke.act)
  const index = next.findIndex(existing => existing.id === stroke.id)
  if (index >= 0) next[index] = stroke
  else next.push(stroke)
  let extra = next.filter(existing => existing.memberId === stroke.memberId).length - MAX_STROKES_PER_MEMBER
  for (; extra > 0; extra--) {
    next.splice(next.findIndex(existing => existing.memberId === stroke.memberId), 1)
  }
  return next
}

export function removeStrokes(strokes: readonly RoomStroke[], ids: readonly string[]): RoomStroke[] {
  return strokes.filter(stroke => !ids.includes(stroke.id))
}

/** その人が最後に引いた線。無ければ null。 */
export function lastStrokeIdOf(strokes: readonly RoomStroke[], memberId: string): string | null {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].memberId === memberId) return strokes[i].id
  }
  return null
}

/** 点の割合の範囲。地図の層の外（下の余白など）にも引けるように、0〜1 の少し外まで許す。サーバーも同じ範囲に丸める。 */
export const STROKE_MIN = -1
export const STROKE_MAX = 2

/** 画面の位置を、地図の層の左上からの割合にする（層の外は STROKE_MIN〜STROKE_MAX に丸める）。層が測れなければ null。 */
export function strokeFraction(
  frame: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number,
): { x: number; y: number } | null {
  if (frame.width <= 0 || frame.height <= 0) return null
  const clamp = (value: number) => Math.min(STROKE_MAX, Math.max(STROKE_MIN, value))
  return { x: clamp((clientX - frame.left) / frame.width), y: clamp((clientY - frame.top) / frame.height) }
}

/** 点を足した並び。前の点から minDistance より近い・上限に達している時は足さない（null）。 */
export function appendPoint(points: readonly number[], x: number, y: number, minDistance: number): number[] | null {
  if (points.length >= MAX_STROKE_POINTS * 2) return null
  if (points.length >= 2) {
    const dx = x - points[points.length - 2]
    const dy = y - points[points.length - 1]
    if (Math.hypot(dx, dy) < minDistance) return null
  }
  return [...points, x, y]
}

/** SVG の polyline の points。 */
export function strokePoints(points: readonly number[]): string {
  const pairs: string[] = []
  for (let i = 0; i + 1 < points.length; i += 2) pairs.push(`${points[i]},${points[i + 1]}`)
  return pairs.join(' ')
}

export function newStrokeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
