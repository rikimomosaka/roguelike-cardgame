// src/Client/src/v2/ui/useBackKey.ts
// Esc で、前の画面へ戻る（「戻る」のボタンと同じ）。窓が開いている間・字を打っている間は、そちらが Esc を使う。
import { useEffect, type RefObject } from 'react'

const WINDOWS = '.kv-sheet, .pack-layer, .kv-overlay, .kv-change, [data-kv-escape]'
const TYPING = 'input:not([type="range"], [type="checkbox"], [type="radio"]), textarea, select'

/** 戻れない間（始めている途中など）は null を渡す。旅の途中の窓の中にも出る画面は、自分の要素を home に渡す（自分の載っている窓は、数えない）。 */
export function useBackKey(onBack: (() => void) | null, home?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!onBack) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.matches(TYPING)) return
      if ([...document.querySelectorAll(WINDOWS)].some(box => !home?.current || !box.contains(home.current))) return
      event.preventDefault()
      onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [home, onBack])
}
