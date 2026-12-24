// src/Client/src/v2/ui/windowHost.ts
// 窓（Sheet）を出す場所。画面の奥の部品が開いた窓も、画面の一番外側に置く（ほかの部品の下に潜って押せなくならないように）。
import { createContext, useEffect, type RefObject } from 'react'

export const WindowHostContext = createContext<HTMLElement | null>(null)

/** 画面の上に開いて、下の操作を止める物。 */
const WINDOWS = '.kv-sheet, .kv-overlay, .kv-change, .pack-layer'
/** 報酬などの場面が出ている（地図は、その下に見えないまま控えている）。 */
const COVERED = '.kv-run[data-layer]:not([data-peek])'

/** 窓や、途中で開いた地図などを見ているか（下の画面では、キーもつかんだ物も受け付けない）。 */
export const windowOpen = (): boolean =>
  document.querySelector(WINDOWS) !== null || (document.querySelector('.kv-map') !== null && document.querySelector(COVERED) === null)

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/**
 * 窓が開いている間、キーの行き先を窓の中に保つ。閉じたら、開く前に選んでいた所へ戻す
 * （キーで選んでいた時だけ。マウスで開いた時に戻すと、押したボタンの説明のポップが出たままになる）。
 */
export function useWindowFocus(windowRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = windowRef.current
    if (!box) return
    const before = document.activeElement
    const byKey = !!before?.matches(':focus-visible')
    if (!box.contains(before)) box.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => item.offsetParent !== null)
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const index = items.indexOf(document.activeElement as HTMLElement)
      const next = event.shiftKey ? (index <= 0 ? items.length - 1 : index - 1) : (index === items.length - 1 ? 0 : index + 1)
      if (index >= 0 && next === index + (event.shiftKey ? -1 : 1)) return
      event.preventDefault()
      items[next].focus()
    }
    box.addEventListener('keydown', onKey)
    return () => {
      box.removeEventListener('keydown', onKey)
      if (byKey && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [windowRef])
}
