// src/Client/src/v2/ui/stageRect.ts
// 画面の中の物の位置を、舞台の座標（拡大する前の px）で求める。
import { stageScale } from '../../stage'

export type StageRect = { left: number; top: number; width: number; height: number }

export function stageRect(element: Element): StageRect {
  const scale = stageScale()
  const origin = element.closest('.kv-stage')?.getBoundingClientRect()
  const rect = element.getBoundingClientRect()
  return {
    left: (rect.left - (origin?.left ?? 0)) / scale,
    top: (rect.top - (origin?.top ?? 0)) / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  }
}
