import { ApiError, apiRequest } from './client'
import type { MerchantInventoryDto, MerchantTradeItem, RunSnapshotDto } from './types'

export const FULL_BACKPACK_PROMPT = 'バックパックがいっぱいですが購入しますか？'

/** 盤面や商品の形が画面と異なる場合は、サーバーの満杯判定を優先する。売り切れ等の409は除く。 */
export function isFullBackpackError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409 && error.message === FULL_BACKPACK_PROMPT
}

export async function getMerchantInventory(accountId: string): Promise<MerchantInventoryDto> {
  return apiRequest<MerchantInventoryDto>('GET', '/merchant/inventory', { accountId })
}

// 購入・削除・退店は、応答に新しいランの状態が入っていればそれを返す（呼び出し側は取り直さずに使う）。

export async function buyFromMerchant(
  accountId: string,
  body: { kind: 'card' | 'relic' | 'potion'; id: string; confirmFull?: boolean },
): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/merchant/buy', { accountId, body })) ?? null
}

export async function discardAtMerchant(accountId: string, deckIndex: number): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/merchant/discard', { accountId, body: { deckIndex } })) ?? null
}

export async function leaveMerchant(accountId: string): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/merchant/leave', { accountId })) ?? null
}

export type MerchantCommand =
  | { path: 'reserve'; item: MerchantTradeItem; recipientId?: string; immediateMemberId?: string; confirmFull?: boolean }
  | { path: 'resolve'; tradeId: string; price: number; action: 'pay' | 'accept' | 'cancel'; confirmFull?: boolean }

export function tradeAtMerchant(accountId: string, act: number, nodeId: number, command: MerchantCommand) {
  const body = command.path === 'reserve'
    ? { act, nodeId, ...command.item, recipientId: command.recipientId, immediateMemberId: command.immediateMemberId, confirmFull: command.confirmFull }
    : { tradeId: command.tradeId, price: command.price, action: command.action, confirmFull: command.confirmFull }
  return apiRequest<RunSnapshotDto>('POST', '/merchant/' + command.path, { accountId, body })
}
