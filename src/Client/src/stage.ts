/**
 * ゲーム画面（舞台）の大きさ。2026-12-04〜。
 *
 * 基準は 1280×720。ウインドウの縦横比に合わせて、拡大率は「幅・高さの収まる方」で決め、
 * 余る方向には舞台そのものを伸ばしてウインドウを埋める（見切れも黒帯も出さない）。
 * 極端な縦横比（超横長・縦長）は伸ばしすぎると配置が崩れるので、範囲を超えた分だけ黒帯にする。
 *
 * 舞台の中の座標（演出の位置など）は「舞台のローカル座標」で、幅・高さはこの値を使う。
 */
export const STAGE_BASE_WIDTH = 1280
export const STAGE_BASE_HEIGHT = 720
/** 伸ばしてよい縦横比の範囲（幅 / 高さ）。5:4 〜 2.2（ブラウザの枠を除いた横長の画面まで）。 */
export const STAGE_MIN_ASPECT = 5 / 4
export const STAGE_MAX_ASPECT = 2.2

let current = { width: STAGE_BASE_WIDTH, height: STAGE_BASE_HEIGHT, scale: 1 }

/** ウインドウの大きさから、舞台の大きさ（ローカル座標）と拡大率を求める。 */
export function computeStageLayout(viewportWidth: number, viewportHeight: number) {
  if (!(viewportWidth > 0) || !(viewportHeight > 0)) {
    return { width: STAGE_BASE_WIDTH, height: STAGE_BASE_HEIGHT, scale: 1 }
  }
  const aspect = Math.min(STAGE_MAX_ASPECT, Math.max(STAGE_MIN_ASPECT, viewportWidth / viewportHeight))
  // 基準の 1280×720 が必ず収まるように、短い方を基準の値に合わせ、長い方を伸ばす。
  const baseAspect = STAGE_BASE_WIDTH / STAGE_BASE_HEIGHT
  const width = aspect >= baseAspect ? Math.round(STAGE_BASE_HEIGHT * aspect) : STAGE_BASE_WIDTH
  const height = aspect >= baseAspect ? STAGE_BASE_HEIGHT : Math.round(STAGE_BASE_WIDTH / aspect)
  const scale = Math.min(viewportWidth / width, viewportHeight / height)
  return { width, height, scale }
}

export function setStageLayout(layout: { width: number; height: number; scale: number }) {
  current = layout
}

/** 今の舞台の拡大率（舞台の 1px が画面の何 px か）。データ管理画面では 1。 */
export function stageScale(): number {
  return current.scale > 0 ? current.scale : 1
}

/** 今の舞台の大きさ（ローカル座標）。 */
export function stageSize(): { width: number; height: number } {
  return { width: current.width, height: current.height }
}
