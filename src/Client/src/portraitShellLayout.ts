/**
 * スマホを縦に持っている時、ゲーム画面を 90 度回して「横向き」で出す（2026-12-05〜）。
 *
 * ブラウザのページから端末の向きを強制する方法は無い（Android は全画面にした時だけ固定でき、iPhone はできない）。
 * そこで、ゲーム本体を同じ URL の iframe に入れ、縦長の間だけその iframe を 90 度回して画面いっぱいに置く。
 * iframe の中から見ると「横長のウインドウ」なので、ゲーム側の配置・タッチ座標の計算は一切変えずに済む
 * （回転の分はブラウザがタッチ位置を変換して iframe に渡す）。端末の「画面の向きロック」が掛かっていても横向きで遊べる。
 *
 * 端末を実際に横にして画面が横長になったら、回さずにそのまま出す（iframe は作り直さないので、途中で向きを変えても続きから）。
 */

/** これより短辺が小さい縦長の画面（スマホ）だけ回す。タブレットの縦持ちはそのままでも遊べる大きさなので回さない。 */
export const PORTRAIT_ROTATE_MAX_SHORT_SIDE = 600

export type ShellEnvironment = {
  /** 別のページの枠（iframe）の中で動いているか。 */
  embedded: boolean
  /** 主な入力が指（タッチ）か。 */
  coarsePointer: boolean
  maxTouchPoints: number
  /** location.search */
  search: string
}

/**
 * 枠（iframe）に入れて出すかどうか。タッチ端末だけが対象で、PC のブラウザは今までどおり直接出す。
 * `?shell=1` で PC でも枠に入れて確認でき、`?shell=0` でタッチ端末でも入れない。
 * データ管理画面（`?dev=…`）は対象外。
 */
export function shouldUsePortraitShell(env: ShellEnvironment): boolean {
  if (env.embedded) return false
  const params = new URLSearchParams(env.search)
  if (['audio', 'scenes', 'dialogue'].includes(params.get('dev') ?? '')) return false
  const forced = params.get('shell')
  if (forced === '1') return true
  if (forced === '0') return false
  return env.coarsePointer && env.maxTouchPoints > 0
}

export type ShellFrame = {
  rotated: boolean
  /** iframe の幅・高さ（回す前の値。中のゲームから見たウインドウの大きさ）。 */
  width: number
  height: number
  transform: string
}

/** 画面の端の、押す物を置けない幅（切り欠き・ホームの線。CSS の env(safe-area-inset-*) の値、画面の px）。 */
export type ShellInsets = { top: number; right: number; bottom: number; left: number }

/**
 * 外枠の中で、ゲームを置いてよい箱（2026-12-30〜）。index.html の viewport-fit=cover で、ページは切り欠きの外まで広がるので、
 * ゲームの枠（iframe）は、端の置けない幅を除いた内側に置く（外側は外枠の黒が見える）。left・top = 箱の左上。
 */
export function shellInnerBox(viewportWidth: number, viewportHeight: number, insets: ShellInsets) {
  return {
    left: insets.left,
    top: insets.top,
    width: Math.max(0, viewportWidth - insets.left - insets.right),
    height: Math.max(0, viewportHeight - insets.top - insets.bottom),
  }
}

/** ウインドウの大きさから、枠の大きさと回し方を決める。 */
export function computeShellFrame(
  viewportWidth: number,
  viewportHeight: number,
  forceRotate = false,
): ShellFrame {
  const portrait = viewportHeight > viewportWidth
  const small = Math.min(viewportWidth, viewportHeight) < PORTRAIT_ROTATE_MAX_SHORT_SIDE
  if (!portrait || !(small || forceRotate)) {
    return { rotated: false, width: viewportWidth, height: viewportHeight, transform: 'none' }
  }
  // 左上を軸に時計回りに 90 度回し、はみ出した分だけ右へ戻す。
  // ゲームの上辺が画面の右辺に来るので、端末の上を左にして持つと正しい向きになる。
  return {
    rotated: true,
    width: viewportHeight,
    height: viewportWidth,
    transform: `translateX(${viewportWidth}px) rotate(90deg)`,
  }
}
