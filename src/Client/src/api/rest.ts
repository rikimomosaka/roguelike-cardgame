import { apiRequest } from './client'
import type { RunSnapshotDto } from './types'

/** 応答に新しいランの状態が入っていればそれを返す（呼び出し側は取り直さずに使う）。 */
export async function restHeal(accountId: string): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/rest/heal', { accountId })) ?? null
}

export async function restUpgrade(accountId: string, deckIndex: number): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/rest/upgrade', { accountId, body: { deckIndex } })) ?? null
}
