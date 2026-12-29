// src/Client/src/v2/ui/landscape.ts
// スマホを縦に持っている間、横向きにするよう促す幕（RotateGuard.tsx）を出すかどうか。純粋関数だけ。
// 2026-12-29〜: ゲームの側を 90 度回すのをやめ、本体を横に倒したブラウザーの窓で遊ぶ。縦の間は、幕で画面を塞ぐだけ。
import { PORTRAIT_ROTATE_MAX_SHORT_SIDE, shouldUsePortraitShell, type ShellEnvironment } from '../../portraitShellLayout'
import type { ViewportInsets, ViewportRect } from '../../stage'

/**
 * 幕を使う端末か（開いた時に 1 度決める）。前の外枠（縦持ちの時に回す枠）と同じ見分け方:
 * 主な入力が指（pointer: coarse）で、触れる点が 1 つ以上ある端末だけ。マウスの PC は、窓を縦に細くしても塞がない。
 * ほかのページの枠の中（管理画面の見本など）でも塞がない。`?shell=1` で PC でも確かめられ、`?shell=0` で指の端末でも出さない。
 */
export const usesRotateGuard = (env: ShellEnvironment): boolean => shouldUsePortraitShell(env)

/**
 * 今、塞ぐか: 窓が縦に長く、短い辺が 600px 未満（スマホ）の時だけ。
 * タブレットの縦持ちは、そのままでも遊べる大きさなので塞がない。正方形ちょうどは横として扱う。
 */
export function needsLandscape(width: number, height: number): boolean {
  return height > width && Math.min(width, height) < PORTRAIT_ROTATE_MAX_SHORT_SIDE
}

const px = (value: string | undefined): number => {
  const parsed = Number.parseFloat(value ?? '')
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

/** #root の内側の余白（pixel.css が env(safe-area-inset-*) を入れている）を、画面の px で読む。 */
export function readInsets(root: Element | null): ViewportInsets {
  if (!root) return { top: 0, right: 0, bottom: 0, left: 0 }
  const style = getComputedStyle(root)
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) }
}

// ---------------------------------------------------------------- 見えている窓（2026-12-29〜）
// スマホのブラウザーは、アドレスの帯・タブの帯の分だけ「見えている窓」がレイアウトの窓より小さいことがある。
// 舞台の大きさを決める物（前は window.innerWidth・innerHeight）と、舞台を置く枠（前は fixed の inset: 0）が別々の窓を見ていると、
// 舞台が見えている所からずれる（上に帯が出て、下が切れる）。どちらも、ここで測った 1 つの窓に合わせる（ui/stageFit.ts）。

/** `window.visualViewport` のうち、使う所だけ。 */
export type VisualViewportLike = {
  readonly width: number
  readonly height: number
  readonly offsetLeft: number
  readonly offsetTop: number
  readonly scale: number
}
export type WindowLike = { readonly innerWidth: number; readonly innerHeight: number; readonly visualViewport?: VisualViewportLike | null }

const usable = (value: number): boolean => Number.isFinite(value) && value > 0
const finite = (value: number): number => (Number.isFinite(value) ? value : 0)
/** 端数は切り捨てる（見えている所からはみ出さない側）。誤差で 1 小さくならないよう、少しだけ足してから切る。 */
const whole = (value: number): number => Math.floor(value + 0.01)

/**
 * 今、見えている窓。`visualViewport` が無い（古い）ブラウザーは、窓の大きさ。
 * 指でページを拡大している間（scale が 1 ではない）は null: 拡大した所へ舞台を縮めて追いかけない（呼ぶ側が、前のままにする）。
 */
export function readVisible(win: WindowLike): ViewportRect | null {
  const view = win.visualViewport
  if (!view || !usable(view.width) || !usable(view.height)) return { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight }
  if (Math.abs(view.scale - 1) > 0.01) return null
  // ホーム画面から起動した iPhone では、縦→横の回転後に offsetTop がステータスバーの高さ分だけ
  // 負になることがある（WebKit の窓のずれ）。そのまま枠の top に入れると舞台が上へずれて上が切れる。
  // 見えている窓がレイアウトの窓より外（負の側）に出ることはないので、負は 0 に丸める。
  const offset = (value: number): number => Math.max(0, finite(value))
  return { left: offset(view.offsetLeft), top: offset(view.offsetTop), width: whole(view.width), height: whole(view.height) }
}

/** キーボードが出た、と見る低くなり方（前の高さの、この割合より低い）。アドレスの帯・タブの帯の出入りで低くなる分は、これより小さい。 */
export const KEYBOARD_SHRINK = 0.7

/**
 * 舞台を合わせる窓を決める。shown = 今まで合わせていた窓、seen = 今測った窓（`readVisible`）、typing = 指の端末で、字を打つ欄にいる。
 * - 測れなかった（拡大中）は、前のまま。
 * - 字を打っている間に、幅はそのままで高さだけ大きく減ったのは、画面のキーボード。舞台をキーボードの上の細い所へ縮めず、前のままにする
 *   （打つ欄を見える所へ寄せるのは、今までどおりブラウザーに任せる）。
 * - ほか（アドレスの帯の出入り・本体の向き・窓の大きさ）は、測った窓に合わせる。
 */
export function settleVisible(shown: ViewportRect | null, seen: ViewportRect | null, typing: boolean): ViewportRect | null {
  if (!seen) return shown
  if (shown && typing && Math.abs(seen.width - shown.width) <= 1 && seen.height < shown.height * KEYBOARD_SHRINK) return shown
  return seen
}

const NOT_TYPED = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'])

/** 字を打つ欄か（フォーカスがここにある間は、画面のキーボードが出ていることがある）。音量のつまみ・チェックは違う。 */
export function isTextEntry(target: Element | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NOT_TYPED.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable === true
}
