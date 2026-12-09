import { ApiError, apiRequest } from './client'
import type { RunResultDto, RunSnapshotDto } from './types'

export async function getCurrentRun(accountId: string): Promise<RunSnapshotDto | null> {
  try {
    const result = await apiRequest<RunSnapshotDto | undefined>('GET', '/runs/current', { accountId })
    return result ?? null
  } catch (err) {
    if (err instanceof ApiError && err.status === 204) return null
    throw err
  }
}

export async function startNewRun(
  accountId: string,
  force = false,
  characterIds?: readonly string[],
): Promise<RunSnapshotDto> {
  const path = force ? '/runs/new?force=true' : '/runs/new'
  return await apiRequest<RunSnapshotDto>('POST', path, {
    accountId,
    body: characterIds === undefined ? undefined : { characterIds },
  })
}

/** カードのテストプレイ（開発用）の案内。開発サーバーだけ enabled になる。 */
export type PlaytestInfo = { enabled: boolean; characterId: string | null; deck: string[] }

export async function getPlaytestInfo(accountId: string): Promise<PlaytestInfo> {
  return await apiRequest<PlaytestInfo>('GET', '/runs/playtest', { accountId })
}

/** テストプレイ用のキャラクターと初期デッキで、ランを最初から始める（進行中のランは上書きされる）。 */
export async function startPlaytestRun(accountId: string): Promise<RunSnapshotDto> {
  return await apiRequest<RunSnapshotDto>('POST', '/runs/playtest', { accountId })
}

/** 移動後のランの状態を返す（古いサーバーで応答が空なら null。その時は呼び出し側で取り直す）。 */
export async function moveToNode(
  accountId: string,
  nodeId: number,
  elapsedSeconds: number,
): Promise<RunSnapshotDto | null> {
  return (await apiRequest<RunSnapshotDto | undefined>('POST', '/runs/current/move', {
    accountId,
    body: { nodeId, elapsedSeconds },
  })) ?? null
}

export async function abandonRun(accountId: string, elapsedSeconds: number): Promise<RunResultDto> {
  return await apiRequest<RunResultDto>('POST', '/runs/current/abandon', {
    accountId,
    body: { elapsedSeconds },
  })
}

/** 層をクリアした所で帰る（途中帰還）。ランはそこで終わり、サモンカードを持ち帰る。 */
export async function returnHome(accountId: string, elapsedSeconds: number): Promise<RunResultDto> {
  return await apiRequest<RunResultDto>('POST', '/runs/current/return-home', {
    accountId,
    body: { elapsedSeconds },
  })
}

export async function heartbeat(accountId: string, elapsedSeconds: number): Promise<void> {
  await apiRequest<void>('POST', '/runs/current/heartbeat', {
    accountId,
    body: { elapsedSeconds },
  })
}
