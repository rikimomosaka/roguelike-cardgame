// src/Client/src/v2/ui/tapGuard.ts
// 二度押しの 2 回目が、替わったばかりの画面（次のページ・出てきた答え・窓が消えた後の下の画面）に当たらないようにする。

type Spot = { clientX: number; clientY: number }

/** 続けて押したとみなす間（ms）と、同じ所とみなす広さ（画面の px）。 */
export const TAP_GUARD_MS = 260
const SAME_SPOT = 40

const TAPS = ['pointerdown', 'pointerup', 'click'] as const

/** 今から少しの間、同じ所を押しても、どこにも届けない（ほかの所は、いつもどおり押せる）。 */
export function holdTaps({ clientX, clientY }: Spot, ms = TAP_GUARD_MS): void {
  const stop = (event: MouseEvent) => {
    if (Math.hypot(event.clientX - clientX, event.clientY - clientY) > SAME_SPOT) return
    event.stopPropagation()
    if (event.cancelable) event.preventDefault()
  }
  for (const type of TAPS) window.addEventListener(type, stop, true)
  window.setTimeout(() => { for (const type of TAPS) window.removeEventListener(type, stop, true) }, ms)
}
