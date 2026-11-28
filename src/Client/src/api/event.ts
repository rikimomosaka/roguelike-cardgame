import { apiRequest } from './client'
import type { EventInstanceDto, RunResultDto, RunSnapshotDto } from './types'

export async function getCurrentEvent(accountId: string): Promise<EventInstanceDto> {
  return apiRequest<EventInstanceDto>('GET', '/event/current', { accountId })
}

export async function chooseEvent(
  accountId: string,
  choiceIndex: number,
): Promise<RunSnapshotDto | RunResultDto> {
  return await apiRequest<RunSnapshotDto | RunResultDto>(
    'POST',
    '/event/choose',
    { accountId, body: { choiceIndex } },
  )
}

/** 保留中のカード選択（削除・強化・複製・変化）に答える。 */
export async function selectEventCards(
  accountId: string,
  deckIndices: number[],
): Promise<RunSnapshotDto | RunResultDto> {
  return await apiRequest<RunSnapshotDto | RunResultDto>(
    'POST',
    '/event/select-cards',
    { accountId, body: { deckIndices } },
  )
}

/** 保留中のレリック選択（入手 / 手放す）に答える。 */
export async function chooseEventRelic(
  accountId: string,
  relicId: string,
): Promise<RunSnapshotDto | RunResultDto> {
  return await apiRequest<RunSnapshotDto | RunResultDto>(
    'POST',
    '/event/choose-relic',
    { accountId, body: { relicId } },
  )
}
