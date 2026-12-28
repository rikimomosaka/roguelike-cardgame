// src/Client/src/v2/ui/landscape.ts
// スマホを縦に持っている間、横向きにするよう促す幕（RotateGuard.tsx）を出すかどうか。純粋関数だけ。
// 2026-12-29〜: ゲームの側を 90 度回すのをやめ、本体を横に倒したブラウザーの窓で遊ぶ。縦の間は、幕で画面を塞ぐだけ。
import { PORTRAIT_ROTATE_MAX_SHORT_SIDE, shouldUsePortraitShell, type ShellEnvironment } from '../../portraitShellLayout'
import type { ViewportInsets } from '../../stage'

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
