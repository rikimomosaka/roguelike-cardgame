import { apiRequest } from './client'
import type { RunSnapshotDto } from './types'

/** チュートリアルの戦闘を最初から用意する（通常のランとは別の保存先）。画面表示用のラン snapshot を返す。 */
export async function startTutorial(accountId: string): Promise<RunSnapshotDto> {
  return await apiRequest<RunSnapshotDto>('POST', '/tutorial/start', { accountId, body: {} })
}

/** チュートリアルの戦闘を片付ける（終えた時・途中でやめた時）。 */
export async function finishTutorial(accountId: string): Promise<void> {
  await apiRequest<void>('POST', '/tutorial/finish', { accountId, body: {} })
}
