import { useEffect } from 'react'
import './BattleStartShutter.css'

/**
 * 戦闘開始の画面転換（左右から扉が閉じて「BATTLE START」、開くと戦闘画面）。
 * チュートリアルと通常の戦闘で共通（2026-12-04〜）。
 * 通常の戦闘では、閉じている間に戦闘の読み込みを済ませる（読み込みの待ち時間を演出で隠す）。
 *
 * phase:
 *  - closing: 扉が閉じて紋章が出る（アニメーションの最後の形で止まるので、そのまま閉じた状態を保てる）
 *  - closed: 閉じ切った形で出す（画面が切り替わって作り直された時に、閉じる動きをやり直さない）
 *  - opening: 紋章が消えて扉が開く
 */
export type BattleShutterPhase = 'closing' | 'closed' | 'opening'

/** 扉が閉じ切って紋章が出始めるまで。 */
export const BATTLE_SHUTTER_CLOSE_MS = 900
/** 閉じた後、紋章を読ませる最短の時間（読み込みが早く終わってもここまでは開かない）。 */
export const BATTLE_SHUTTER_HOLD_MS = 900
/** 開き始めてから開き切るまで。 */
export const BATTLE_SHUTTER_OPEN_MS = 800

export function BattleStartShutter({ phase }: { phase: BattleShutterPhase }) {
  // 出ている間は説明のポップを隠す（CSS の html[data-battle-shutter] .tip）。
  // マップ → 戦闘の切り替えで作り直されても、付け外しが続くので途切れない。
  useEffect(() => {
    const root = document.documentElement
    root.dataset.battleShutter = '1'
    return () => { delete root.dataset.battleShutter }
  }, [])
  return (
    <div className={`battle-shutter battle-shutter--${phase}`} aria-hidden="true" data-testid="battle-shutter">
      <div className="battle-shutter__half battle-shutter__half--left" />
      <div className="battle-shutter__half battle-shutter__half--right" />
      <div className="battle-shutter__seam" />
      <div className="battle-shutter__emblem"><i>◆</i>BATTLE START<i>◆</i></div>
    </div>
  )
}
