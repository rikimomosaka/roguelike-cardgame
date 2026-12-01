import { apiRequest } from './client'
import type { RunSnapshotDto } from './types'

export type TutorialStatusDto = {
  /** 初回の「戦い方を教えようか？」に答えた（始めた・断った）。 */
  offered: boolean
  /** チュートリアルを最後まで終えた。 */
  completed: boolean
}

export async function getTutorialStatus(accountId: string): Promise<TutorialStatusDto> {
  return await apiRequest<TutorialStatusDto>('GET', '/tutorial/status', { accountId })
}

/** 「戦い方を教えようか？」に「大丈夫」と答えた（もう聞かない）。 */
export async function declineTutorial(accountId: string): Promise<void> {
  await apiRequest<void>('POST', '/tutorial/decline', { accountId, body: {} })
}

/** チュートリアルの戦闘を最初から用意する（通常のランとは別の保存先）。画面表示用のラン snapshot を返す。 */
export async function startTutorial(accountId: string): Promise<RunSnapshotDto> {
  return await apiRequest<RunSnapshotDto>('POST', '/tutorial/start', { accountId, body: {} })
}

/** チュートリアルの戦闘を片付ける。最後まで終えた時は completed: true で済みにする（サーバーは勝っている時だけ記録する）。 */
export async function finishTutorial(accountId: string, completed = false): Promise<void> {
  await apiRequest<void>('POST', '/tutorial/finish', { accountId, body: { completed } })
}
