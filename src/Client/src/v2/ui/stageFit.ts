// src/Client/src/v2/ui/stageFit.ts
// 舞台（1280×720 を基準に、窓に合わせて伸ばす）を、今「見えている窓」に合わせる。起動処理（boot.tsx）が 1 度だけ入れる。
//
// スマホのブラウザーは、アドレスの帯・タブの帯の分だけ、見えている窓がレイアウトの窓より小さいことがある（2026-12-29 の iPhone Safari 横向きの報告）。
// 舞台の大きさと、舞台を置く枠（#root）を、同じ 1 つの窓（window.visualViewport）から決める:
//   - 大きさ: stage.ts の viewportBox（ここで測った窓 − 切り欠きの余白）
//   - 場所: CSS 変数 --view-left / --view-top / --view-width / --view-height（styles/pixel.css の #root）
// 帯の出入り・ずれ（visualViewport の resize / scroll）と、本体の向きの変化のたびに測り直す。
import { computeStageLayout, setStageLayout, setViewportInsets, setVisibleViewport, viewportBox, type ViewportRect } from '../../stage'
import { isTextEntry, readInsets, readVisible, settleVisible } from './landscape'
import { isCompact } from './useStageSize'

/** 本体の向きを変えた後、もう一度みんなに測り直してもらうまでの待ち（ms）と、念のための 2 回目。 */
const TURN_SETTLE_MS = 300
const TURN_RECHECK_MS = 800

const sameRect = (a: ViewportRect, b: ViewportRect): boolean => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height

/** 入れる。返す関数で外す（テスト用。本番は外さない）。 */
export function installStageFit(): () => void {
  const style = document.documentElement.style
  const view = window.visualViewport
  // 画面のキーボードが出る端末か（開いた時に 1 度決める）。マウスの PC は、字を打つ欄にいる間に窓を低くしても、そのまま追う。
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
  let shown: ViewportRect | null = null
  let fitted = ''
  // 画面のキーボードで低くなった分を、追わずにいる間。欄からフォーカスが外れた後も、高さが戻るまでは追わない
  // （欄を出てからキーボードが引っ込むまでの間に、舞台がキーボードの上の細い所へ 1 度縮むのを防ぐ）。
  let held = false

  /** 測り直して合わせる。舞台を置ける大きさが変わったら true。always = 見えている窓が前と同じでも、余白と舞台を決め直す（窓の resize）。 */
  const fit = (always: boolean): boolean => {
    const seen = readVisible(window)
    const typing = held || (coarse && isTextEntry(document.activeElement))
    const next = settleVisible(shown, seen, typing) ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
    held = seen !== null && shown !== null && next === shown && !sameRect(seen, shown)
    if (!always && shown !== null && sameRect(next, shown)) return false
    shown = next
    setVisibleViewport(next)
    style.setProperty('--view-left', `${next.left}px`)
    style.setProperty('--view-top', `${next.top}px`)
    style.setProperty('--view-width', `${next.width}px`)
    style.setProperty('--view-height', `${next.height}px`)
    // 切り欠き・ホームの線の分（env(safe-area-inset-*)。#root の内側の余白に入れてある）は、舞台を置ける大きさから引く。
    setViewportInsets(readInsets(document.getElementById('root')))
    const box = viewportBox()
    const layout = computeStageLayout(box.width, box.height)
    setStageLayout(layout)
    style.setProperty('--stage-width', `${layout.width}px`)
    style.setProperty('--stage-height', `${layout.height}px`)
    style.setProperty('--stage-aspect', `${layout.width} / ${layout.height}`)
    style.setProperty('--app-scale', String(layout.scale))
    // 小さく縮んで出ている時は、字と押す所を大きくする（styles/compact.css と battle.css の html[data-compact]）。
    document.documentElement.toggleAttribute('data-compact', isCompact(layout.scale))
    const key = `${box.width}x${box.height}`
    const changed = key !== fitted
    fitted = key
    return changed
  }

  const onResize = () => { fit(true) }
  // 帯の出入りでは、window の resize が来ない端末がある。大きさが変わった時だけ、ほかの所（useStageSize・WorldCanvas・幕）にも resize で知らせる。
  // 場所だけが動いた時（見えている窓がレイアウトの窓の中でずれた）は、枠を付いて行かせるだけ。何も変わっていなければ、何もしない。
  const onView = () => { if (fit(false)) window.dispatchEvent(new Event('resize')) }
  // 本体の向きを変えた直後は、窓の大きさがまだ前のままの端末がある。少し待って、もう一度みんなに測り直してもらう（前からの動き。縦持ちの幕も、これで読み直す）。
  // 念のための 2 回目は、舞台を置ける大きさが変わっていた時だけ知らせる（変わっていないのに、つかんでいるカードを 2 度戻さない）。
  const onTurn = () => {
    // ホーム画面から起動した iPhone では、回転後に scrollY が負のまま残り、窓がずれることがある。
    // 原点へ戻すとずれが解けるので、測り直す前に戻す（通常のスクロール位置は触らない）。
    const settle = () => { if (window.scrollX < 0 || window.scrollY < 0) window.scrollTo(0, 0) }
    window.setTimeout(() => { settle(); window.dispatchEvent(new Event('resize')) }, TURN_SETTLE_MS)
    window.setTimeout(() => { settle(); onView() }, TURN_RECHECK_MS)
  }

  fit(true)
  window.addEventListener('resize', onResize)
  window.addEventListener('orientationchange', onTurn)
  view?.addEventListener('resize', onView)
  view?.addEventListener('scroll', onView)
  return () => {
    window.removeEventListener('resize', onResize)
    window.removeEventListener('orientationchange', onTurn)
    view?.removeEventListener('resize', onView)
    view?.removeEventListener('scroll', onView)
    setVisibleViewport(null)
  }
}
