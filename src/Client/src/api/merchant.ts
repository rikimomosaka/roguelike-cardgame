import { apiRequest } from './client'
import type { MerchantInventoryDto, RunSnapshotDto } from './types'

export async function getMerchantInventory(accountId: string): Promise<MerchantInventoryDto> {
  return apiRequest<MerchantInventoryDto>('GET', '/merchant/inventory', { accountId })
}

// 購入・削除・退店は、応答に新しいランの状態が入っていればそれを返す（呼び出し側は取り直さずに使う）。

export async function buyFromMerchant(
  accountId: string,
  body: { kind: 'card' | 'relic' | 'potion'; id: string },
): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/merchant/buy', { accountId, body })) ?? null
}

export async function discardAtMerchant(accountId: string, deckIndex: number): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/merchant/discard', { accountId, body: { deckIndex } })) ?? null
}

export async function leaveMerchant(accountId: string): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/merchant/leave', { accountId })) ?? null
}
