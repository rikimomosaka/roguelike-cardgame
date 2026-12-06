import { ApiError, apiRequest } from './client'
import type { RoomDto } from './types'

/**
 * ルーム（番号で集まって一緒に遊ぶ）の API。1 つのアカウントは 1 つのルームの 1 つの席だけに座る。
 * 決まりは docs/current-multiplayer-room-spec.md。
 */

/** このサーバーでルームが使えるか（設定 `Rooms:Enabled`）。聞けない時は使えない扱い。 */
export async function fetchRoomsEnabled(): Promise<boolean> {
  try {
    const result = await apiRequest<{ roomsEnabled?: boolean }>('GET', '/catalog/party', {})
    return result?.roomsEnabled === true
  } catch {
    return false
  }
}

export function createRoom(accountId: string): Promise<RoomDto> {
  return apiRequest<RoomDto>('POST', '/rooms', { accountId, body: {} })
}

export function joinRoom(accountId: string, code: string): Promise<RoomDto> {
  return apiRequest<RoomDto>('POST', '/rooms/join', { accountId, body: { code } })
}

/** 自分が席にいるルーム。無ければ null。 */
export async function getCurrentRoom(accountId: string): Promise<RoomDto | null> {
  try {
    return (await apiRequest<RoomDto | undefined>('GET', '/rooms/current', { accountId })) ?? null
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

export function setRoomCharacter(accountId: string, characterId: string | null): Promise<RoomDto> {
  return apiRequest<RoomDto>('POST', '/rooms/current/character', { accountId, body: { characterId } })
}

export function setRoomReady(accountId: string, ready: boolean): Promise<RoomDto> {
  return apiRequest<RoomDto>('POST', '/rooms/current/ready', { accountId, body: { ready } })
}

export function startRoom(accountId: string): Promise<RoomDto> {
  return apiRequest<RoomDto>('POST', '/rooms/current/start', { accountId, body: {} })
}

export async function leaveRoom(accountId: string): Promise<void> {
  await apiRequest<unknown>('POST', '/rooms/current/leave', { accountId, body: {} })
}
