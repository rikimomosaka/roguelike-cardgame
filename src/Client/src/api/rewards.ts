import { apiRequest } from './client'
import type { RunSnapshotDto } from './types'

export async function claimGold(accountId: string): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/reward/gold', { accountId })
}

export async function claimPotion(accountId: string): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/reward/potion', { accountId })
}

/** 一括受取では直前に得たレリックの拡張も含めてサーバーで判定する。 */
export async function claimPotionIfFits(accountId: string): Promise<boolean> {
  const result = await apiRequest<{ skipped: boolean } | undefined>('POST', '/runs/current/reward/potion?autoOnly=true', { accountId })
  return !result?.skipped
}

export async function pickCard(accountId: string, cardId: string): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/reward/card', {
    accountId,
    body: { cardId },
  })
}

export async function skipCard(accountId: string): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/reward/card', {
    accountId,
    body: { skip: true },
  })
}

export async function proceedReward(accountId: string, elapsedSeconds: number): Promise<RunSnapshotDto> {
  return await apiRequest<RunSnapshotDto>('POST', '/runs/current/reward/proceed', {
    accountId,
    body: { elapsedSeconds },
  })
}

export async function editBackpack(accountId: string, body: import('./types').PackEdit): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/backpack', { accountId, body })
}

export async function claimRelic(accountId: string): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/reward/claim-relic', { accountId })
}

/** 報酬のサモンカード（倒した敵が落とした物）を受け取る。 */
export async function claimSummonCard(accountId: string): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/reward/claim-summon-card', { accountId })
}

// Phase 10.6.B T7: リロール — カード報酬を再抽選する (relic 所持時のみ有効)
export async function rerollCardChoices(accountId: string): Promise<RunSnapshotDto> {
  return await apiRequest<RunSnapshotDto>('POST', '/runs/current/reward/reroll-card-choices', {
    accountId,
  })
}
