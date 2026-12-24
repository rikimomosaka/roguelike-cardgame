// src/Client/src/v2/battle/guide.ts
// 戦闘を、案内役の付いた練習として動かすためのつなぎ（v1 の tutorialControl.ts と同じ考え方）。
// 戦闘の画面は、操作の前に allow で聞き、操作を待つ所へ戻るたびに onIdle を、決着の幕が終わったら onSettled を呼ぶ。
import type { BattleStateDto } from '../../api/types'

/** プレイヤーがしようとした操作。 */
export type GuideAction =
  | { kind: 'play-card'; cardId: string }
  | { kind: 'ready' }
  | { kind: 'tactical' }
  | { kind: 'ultimate' }
  | { kind: 'potion'; potionId: string }
  | { kind: 'auto' }
  /** バックパックを開く。 */
  | { kind: 'pack' }

export type BattleGuide = {
  /**
   * false を返したら、その操作はしない（理由は案内役が言う）。
   * preview: 操作の途中（ポーションの相手を選び始めた時など）に聞く。合っていても、まだ「操作した」ことにはしない。
   */
  allow: (action: GuideAction, preview?: boolean) => boolean
  onIdle: (state: BattleStateDto) => void
  /** 決着した。結果（報酬）は受け取っていない。 */
  onSettled: (state: BattleStateDto) => void
}
