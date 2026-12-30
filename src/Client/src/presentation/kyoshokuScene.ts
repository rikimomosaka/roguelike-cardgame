// src/Client/src/presentation/kyoshokuScene.ts
// 今の戦いが「虚飾の廃都」の物かと、その区分（通常・強敵・ボス）を決める。純粋関数だけ。背景（v2/run/scenePlace.ts）と広告（v2/world/rougeSpots.ts）が、同じ答えを使う。
// サーバーの編成 ID（enc_city_*）が正。敵の ID でも見分ける（編成 ID が届かない古い状態のため）。
import type { EnemyTier, RunStateDto, TileKind } from '../api/types'
import { kyoshokuFoe } from './kyoshokuFoes'

type Run = Pick<RunStateDto, 'currentAct' | 'firstAct' | 'activeBattle'>

/** ルージュ本人の ID。本人がいる戦いには、広告を出さない。 */
export const ROUGE_ID = 'kyoshoku_c20'

const foesOf = (run: Run) => (run.activeBattle?.enemies ?? []).map(enemy => kyoshokuFoe(enemy.enemyDefinitionId)).filter(foe => foe !== undefined)
const encounterId = (run: Run): string => run.activeBattle?.encounterId ?? ''

/** 虚飾の廃都にいるか。 */
export const inKyoshoku = (run: Run): boolean => encounterId(run).startsWith('enc_city_') || foesOf(run).length > 0

/** 戦いの区分。編成 ID（enc_city_boss_* / enc_city_elite_*）→ マスの種類 → 敵の区分 の順。 */
export function battleTier(run: Run, kind: TileKind): EnemyTier {
  const id = encounterId(run)
  if (id.startsWith('enc_city_boss_')) return 'Boss'
  if (id.startsWith('enc_city_elite_')) return 'Elite'
  if (kind === 'Boss' || kind === 'Elite') return kind
  const tiers = foesOf(run).map(foe => foe.tier)
  return tiers.includes('Boss') ? 'Boss' : tiers.includes('Elite') ? 'Elite' : 'Normal'
}

/** 本人が、敵として出ているか。 */
export const rougeIsHere = (run: Run): boolean => foesOf(run).some(foe => foe.id === ROUGE_ID)
