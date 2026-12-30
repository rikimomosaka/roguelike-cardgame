// src/Client/src/presentation/kyoshokuScene.ts
// 今の戦いが「虚飾の廃都」の物かと、その区分（通常・強敵・ボス）を決める。純粋関数だけ。背景（v2/run/scenePlace.ts）と広告（v2/world/rougeSpots.ts）が、同じ答えを使う。
// サーバーの値（sceneryId・encounterTier）があれば、必ずそれに従う。無い間は、マスの種類と、戦っている敵から推し量る。
import type { EnemyTier, RunStateDto, TileKind } from '../api/types'
import { KYOSHOKU_PATTERN, kyoshokuFoe } from './kyoshokuFoes'

type Run = Pick<RunStateDto, 'currentAct' | 'firstAct' | 'sceneryId' | 'activeBattle'>

/** ルージュ本人の ID。本人がいる戦いには、広告を出さない。 */
export const ROUGE_ID = 'rouge_queen'

const foesOf = (run: Run) => (run.activeBattle?.enemies ?? []).map(enemy => kyoshokuFoe(enemy.enemyDefinitionId)).filter(foe => foe !== undefined)

/** 虚飾の廃都にいるか。 */
export function inKyoshoku(run: Run): boolean {
  if (run.sceneryId) return run.sceneryId === KYOSHOKU_PATTERN
  return (run.currentAct === 1 && run.firstAct?.id === KYOSHOKU_PATTERN) || foesOf(run).length > 0
}

/** 戦いの区分。 */
export function battleTier(run: Run, kind: TileKind): EnemyTier {
  if (run.activeBattle?.encounterTier) return run.activeBattle.encounterTier
  if (kind === 'Boss' || kind === 'Elite') return kind
  const tiers = foesOf(run).map(foe => foe.tier)
  return tiers.includes('Boss') ? 'Boss' : tiers.includes('Elite') ? 'Elite' : 'Normal'
}

/** 本人が、敵として出ているか。 */
export const rougeIsHere = (run: Run): boolean => foesOf(run).some(foe => foe.id === ROUGE_ID)
