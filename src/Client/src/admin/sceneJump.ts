/**
 * 場面へ飛ぶ（開発用の試し戦闘）。選んだ編成・主人公で戦闘を始め、主人公が何もせずに READY を押して N ターン目まで進める。
 * 編成は、ID を選ぶか、シードの山から引く（draw。通常の 1〜2 戦目 = 前半グループ、3 戦目から = 後半グループ）。
 * サーバーは管理画面の試遊（/admin/trial）と同じく、ランを保存しない。入力の欄は Scene.tsx。
 */
export type SceneJump = {
  encounter?: string, draw?: 'Early' | 'Late', act?: number,
  /** 主人公の並び（先頭が操作するキャラ。4 人まで）。 */
  heroes: string[],
  /** このターンの始まりまで進める（1〜30）。 */
  turn: number,
  /** 主人公全員の HP と最大 HP（0 は変えない）。 */
  hp: number, maxHp: number,
  /** 敵全員のゲージ（null は変えない）。目的のターンの行動予約の前に入れる。 */
  enemyGauge: number | null,
}
type Preset = { label: string, scene: Omit<SceneJump, 'heroes'> }
/** よく確かめる場面。押すとすぐ始まる。 */
export const scenePresets: Preset[] = [
  { label: '終焉の王 9 ターン目', scene: { encounter: 'enc_b_act3_boss', turn: 9, hp: 99999, maxHp: 0, enemyGauge: null } },
  { label: '三誓の輪獅子 ゲージ 8（2 ターン目）', scene: { encounter: 'enc_b_oaths', turn: 2, hp: 9999, maxHp: 0, enemyGauge: 8 } },
  { label: '第1層 通常の 3 戦目（後半グループ）', scene: { draw: 'Late', act: 1, turn: 1, hp: 0, maxHp: 0, enemyGauge: null } },
]
/** サーバーの上限（AdminTrial.MaxSceneTurn・MaxSceneHp）と同じ。 */
export const MAX_SCENE_TURN = 30
export const MAX_SCENE_HP = 99999

/** サーバーへ送る形（TrialRequest の encounter と scene）。 */
export function sceneRequest(s: SceneJump) {
  return {
    encounter: s.draw ? undefined : s.encounter,
    scene: { turn: s.turn, hp: s.hp, maxHp: s.maxHp, enemyGauge: s.enemyGauge ?? undefined, heroes: s.heroes,
      draw: s.draw, act: s.draw ? s.act : undefined },
  }
}
