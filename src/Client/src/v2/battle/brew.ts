// src/Client/src/v2/battle/brew.ts
// アルルが作った品（戦技・奥義で生まれた試薬と、調合でできた物）を、本人の手元からバックパックの列へ飛ばす時の、順番と間。純粋関数だけ。
// 体の動きは 1 回だけ（戦技・奥義はその技の動き、調合は薬を混ぜる動き）。品は、手札に札が並ぶ時と同じように、1 つずつ続けて入る。
import type { BackpackDto, PackItem } from '../../api/types'
import type { Beat } from './playback'

/** 新しくできた品: 前には無かった「調合品」（番号が新しい物と、調合で中身が替わった物）。並びは、バックパックの順。 */
export function brewedSince(before: BackpackDto | null | undefined, after: BackpackDto | null | undefined): PackItem[] {
  if (!before || !after) return []
  const known = new Set(before.items.map(item => `${item.id}:${item.definitionId}`))
  return after.items.filter(item => item.brewed === true && !known.has(`${item.id}:${item.definitionId}`))
}

/** 動き「標準」の時の間（ms）。 */
export const STOW = {
  /** 1 つが、手元からバックパックの列へ着くまで。 */
  fly: 440,
  /** 次の 1 つが手元を離れるまで。 */
  step: 80,
  /** 調合: 薬を混ぜる動きが始まってから、最初の 1 つが手元を離れるまで。 */
  mix: 300,
  /** 戦技: 目元の帯が走って、薬を混ぜる動きの山場まで。 */
  tactical: 520,
  /** 奥義: 技を放った（director.ts の ULTIMATE_RELEASE_AT）すぐ後。 */
  ultimate: 1540,
} as const

/** その人の戦技・奥義の拍が、流す並びの中にあるか（あれば、体の動きはその技に任せる）。 */
export const castsSkill = (beats: readonly Beat[], heroId: string): boolean => beats.some(beat => !!beat.skill && beat.casterId === heroId)

/** 最初の 1 つが手元を離れるまでの間。戦技・奥義で作った時は、その技の見せ場の後。それ以外（調合）は、体が動き始めてすぐ。 */
export function stowLead(beats: readonly Beat[], heroId: string): number {
  let before = 0
  for (const beat of beats) {
    if (beat.skill && beat.casterId === heroId) return before + STOW[beat.skill]
    before += beat.ms
  }
  return STOW.mix
}

/** index 番目の品が、手元を離れる時と、着く時（最初の拍が始まってからの ms）。 */
export function stowTimes(lead: number, index: number): { leave: number; land: number } {
  const leave = lead + index * STOW.step
  return { leave, land: leave + STOW.fly }
}
