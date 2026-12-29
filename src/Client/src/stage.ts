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

/** 画面の端の、舞台を置けない幅（スマホの切り欠き・ホームの線。CSS の env(safe-area-inset-*) の値、画面の px）。 */
export type ViewportInsets = { top: number; right: number; bottom: number; left: number }
const NO_INSETS: ViewportInsets = { top: 0, right: 0, bottom: 0, left: 0 }
let insets = NO_INSETS

/** 起動処理（v2/ui/stageFit.ts）が、窓の大きさが変わるたびに読んで入れる。入れなければ 0（従来の画面・テスト）。 */
export function setViewportInsets(next: ViewportInsets) {
  insets = next
}

/**
 * 見えている窓（画面の px）。左上は、`position: fixed` の物を置く基準（レイアウトの窓）から測った位置。
 * スマホでは、アドレスの帯・タブの帯の分だけ、レイアウトの窓より小さいことがある（`window.visualViewport`）。
 */
export type ViewportRect = { left: number; top: number; width: number; height: number }
let visible: ViewportRect | null = null

/** 起動処理（v2/ui/stageFit.ts）が、見えている窓を測るたびに入れる。入れなければ、窓の大きさをそのまま使う（従来の画面・テスト）。 */
export function setVisibleViewport(next: ViewportRect | null) {
  visible = next
}

/**
 * 舞台を置ける大きさ: 見えている窓から、端の置けない幅を引いた分。舞台の大きさは、いつもこれで決める（窓の大きさをじかに使わない）。
 * 舞台を置く枠（#root）も同じ「見えている窓」に合わせてあるので、大きさを決める物と置く場所を決める物が食い違わない。
 */
export function viewportBox(): { width: number; height: number } {
  return fitBox(visible?.width ?? window.innerWidth, visible?.height ?? window.innerHeight, insets)
}

export function fitBox(width: number, height: number, inset: ViewportInsets): { width: number; height: number } {
  return { width: Math.max(0, width - inset.left - inset.right), height: Math.max(0, height - inset.top - inset.bottom) }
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
