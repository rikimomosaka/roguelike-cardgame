/** レジェンダリーカードのカットインの長さと、出すかどうかの判定（画面の部品は LegendaryCardCutin.tsx）。 */
// テンポを止めない長さにする（2026-12-05 に 2.3 秒から短くした）。
const BASE_MS = 800
const MIN_MS = 550
/** モーション量「オフ」では動かさず、光った止め絵を短く見せる。 */
const STILL_MS = 400

export function legendaryCardCutinDurationMs(playbackSpeed = 1, motionEnabled = true): number {
  if (!motionEnabled) return STILL_MS
  return Math.max(MIN_MS, Math.round(BASE_MS / Math.max(0.25, playbackSpeed)))
}

/** 戦闘ごとに「もう見せたカード」を覚え、最初の 1 回だけ true を返す。 */
export function shouldShowLegendaryCutin(shown: Set<string>, cardId: string | null | undefined, rarity: number | undefined): boolean {
  if (!cardId || rarity !== 4 || shown.has(cardId)) return false
  shown.add(cardId)
  return true
}
