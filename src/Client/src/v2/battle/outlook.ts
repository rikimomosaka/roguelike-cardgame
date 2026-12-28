// src/Client/src/v2/battle/outlook.ts
// 戦闘の判断支援（案 7 の 1 段目）: 操作している主人公が、このターンに受けるアタックの予告の合計。純粋関数だけ。
// ゲームの計算はしない。敵の頭上に出ている予告（Core が、見ている人に合わせて解決した値 = CombatActorDto.intent。
// 何人かで戦う時は、partyControl.ts が intentByMember から見ている人の分を選んだ後の物）を、そのまま足すだけ。
//
// 画面で決めない事（Core の値が届いていないので、出さない。足してほしい物は docs/agent-log/2026-12-28-claude-batch3-screen-result.md の §6）:
//   ・だれに当たるか（単体は枠の番号がいちばん小さい味方・ランダムの行き先・かばう／護衛の肩代わり）。予告は「見ている人に全部当たる」前提の値。
//   ・ブロック・バリアで防いだ後の HP の減り、1 撃ごとの値、ジャストガードまでの差、敵を倒せるか。
//   ・萎縮・手薄が無い時と比べた増減（▲／▼）。
import type { BattleStateDto } from '../../api/types'
import { heroOf } from './battleModel'

export type Outlook = {
  /** 予告を受ける人（操作している主人公）。 */
  heroId: string
  /** 単体・ランダム・全体の予告の合計（ブロック・バリアで防ぐ前）。 */
  total: number
  single: number
  random: number
  all: number
  /** アタックの回数の合計。 */
  hits: number
  /** アタックを予告している敵の数。 */
  foes: number
}

/** 受けるアタックの予告の合計。戦いが終わった後・主人公が倒れている時・だれもアタックを予告していない時は null（何も出さない）。 */
export function outlookOf(state: BattleStateDto): Outlook | null {
  const hero = heroOf(state)
  if (!hero || hero.currentHp <= 0 || state.outcome !== 'Pending') return null
  let [single, random, all, hits, foes] = [0, 0, 0, 0, 0]
  for (const { currentHp, intent } of state.enemies) {
    if (currentHp <= 0 || !intent) continue
    const planned = [intent.attackSingle, intent.attackRandom, intent.attackAll].some(value => typeof value === 'number')
    if (!planned) continue
    foes += 1
    single += intent.attackSingle ?? 0
    random += intent.attackRandom ?? 0
    all += intent.attackAll ?? 0
    hits += intent.attackHits ?? 0
  }
  return foes === 0 ? null : { heroId: hero.instanceId, total: single + random + all, single, random, all, hits, foes }
}

/** 中身が同じか（状態が届くたびに作り直すので、Actor を描き直さないように中身で比べる）。 */
export const sameOutlook = (a: Outlook | null | undefined, b: Outlook | null | undefined): boolean =>
  a === b || (!!a && !!b && a.heroId === b.heroId && a.total === b.total && a.single === b.single && a.random === b.random && a.all === b.all && a.hits === b.hits && a.foes === b.foes)

/** 説明のポップ。何を足した数で、何が入っていないかを言い切る。 */
export function outlookTip(outlook: Outlook, block: number): { name: string; desc: string } {
  const parts = [
    outlook.single > 0 && `単体 ${outlook.single}`,
    outlook.random > 0 && `ランダム ${outlook.random}`,
    outlook.all > 0 && `全体 ${outlook.all}`,
  ].filter(Boolean)
  return {
    name: '受けるアタックの予告',
    desc: [
      `敵の頭上の予告を足した数（${parts.length > 0 ? parts.join('・') : '0'}${outlook.hits > 1 ? `、合わせて${outlook.hits}回` : ''}）。今のブロックは ${block}。`,
      'ブロックやバリアで防ぐ前の値。単体とランダムのアタックは、全部この人に向かうものとして数えている。',
      '敵がこれから引くカード、ランダムな効果、かばう・護衛による肩代わりは含まない。',
    ].join('\n'),
  }
}
