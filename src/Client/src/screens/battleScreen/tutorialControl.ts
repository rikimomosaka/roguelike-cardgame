import type { BattleStateDto } from '../../api/types'

/** チュートリアル中にプレイヤーがしようとした操作。 */
export type TutorialBattleAction =
  | { kind: 'play-card'; cardId: string }
  | { kind: 'ready' }
  | { kind: 'tactical' }
  | { kind: 'ultimate' }

/**
 * 戦闘画面をチュートリアルとして動かすためのつなぎ（2026-12-01）。
 * 戦闘画面は操作の前に allow で許可を聞き、演出が終わって操作待ちになるたびに onIdle を呼ぶ。
 * 決着したら finalize（報酬）の代わりに onOutcome を呼ぶ。
 */
export type BattleTutorialControl = {
  /** false を返したらその操作はしない（理由の表示はチュートリアル側で行う）。 */
  allow: (action: TutorialBattleAction) => boolean
  /** 操作も演出も終わり、プレイヤーの操作待ちになった（決着前）。 */
  onIdle: (state: BattleStateDto) => void
  onOutcome: (outcome: 'Victory' | 'Defeat') => void
}
