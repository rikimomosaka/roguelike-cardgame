import type { BattleStateDto } from '../../api/types'

/** チュートリアル中にプレイヤーがしようとした操作。 */
export type TutorialBattleAction =
  | { kind: 'play-card'; cardId: string }
  | { kind: 'ready' }
  | { kind: 'tactical' }
  | { kind: 'ultimate' }
  | { kind: 'potion'; potionId: string }
  /** ポーションのメニューで「捨てる」を選んだ（戦闘中は捨てられない。チュートリアルでは一言返す）。 */
  | { kind: 'discard-potion' }

/**
 * 戦闘画面をチュートリアルとして動かすためのつなぎ（2026-12-01）。
 * 戦闘画面は操作の前に allow で許可を聞き、演出が終わって操作待ちになるたびに onIdle を呼ぶ。
 * 決着したら finalize（報酬）の代わりに onOutcome を呼ぶ。
 */
export type BattleTutorialControl = {
  /**
   * false を返したらその操作はしない（理由の表示はチュートリアル側で行う）。
   * preview: 操作の途中（ポーションで相手を狙い始める時）に聞く。合っていても「操作した」ことにはしない
   * （狙うのをやめても、同じ操作待ちのまま続けられる）。
   */
  allow: (action: TutorialBattleAction, preview?: boolean) => boolean
  /** 操作も演出も終わり、プレイヤーの操作待ちになった（決着前）。 */
  onIdle: (state: BattleStateDto) => void
  onOutcome: (outcome: 'Victory' | 'Defeat') => void
}
