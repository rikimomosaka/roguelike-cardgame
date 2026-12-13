import type { RewardStateDto } from '../api/types'

// カードは「スキップ」しても、現在地を離れるまでは選び直せる。
export function hasUnclaimedReward(reward: RewardStateDto | null | undefined): boolean {
  if (!reward) return false
  return (reward.gold > 0 && !reward.goldClaimed)
    || (!!reward.potionId && !reward.potionClaimed)
    || (!!reward.relicId && !reward.relicClaimed)
    || (!!reward.summonCardId && reward.summonCardClaimed === false)
    || (reward.cardChoices.length > 0 && reward.cardStatus !== 'Claimed')
}
