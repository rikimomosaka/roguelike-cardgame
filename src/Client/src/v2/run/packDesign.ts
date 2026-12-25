// src/Client/src/v2/run/packDesign.ts
// カードパックの表紙を選ぶ。中身を引いたプール（主人公・ユニバーサル・両方）で袋の地が、報酬の出所（強敵・ボス）で仕上げが決まる。
// どちらも、サーバーが報酬に付けて返す（画面は、札の中身から推し量らない）。札の当たり外れでは、変わらない。
import type { RewardStateDto } from '../../api/types'
import type { PackDesign } from '../fx/packFinish'

export function packDesignOf({ cardPoolKind, source, isBossReward }: Pick<RewardStateDto, 'cardPoolKind' | 'source' | 'isBossReward'>): PackDesign {
  return {
    content: cardPoolKind === 'Universal' ? 'universal' : cardPoolKind === 'Mixed' ? 'mixed' : 'hero',
    // ボスの報酬かどうかは、出所を返さない前のサーバーでも分かる。
    finish: source === 'Boss' || isBossReward ? 'boss' : source === 'Elite' ? 'elite' : 'plain',
  }
}

/** 袋を見分ける名前（画面の data-design に出す）。 */
export const packDesignName = ({ content, finish }: PackDesign) => `${content}-${finish}`
