// src/Client/src/v2/screens/lobby.ts
// ルームの待合の読み取り: 自分の席・始められるか・次に何をすればよいか。純粋関数だけ（決まりは v1 の RoomLobbyScreen と同じ）。
import type { RoomDto, RoomSeatDto } from '../../api/types'

/** 1 つのルームの席の数。 */
export const ROOM_SEATS = 4

export type Lobby = {
  mine: RoomSeatDto | null
  /** 自分がホストか。 */
  host: boolean
  canStart: boolean
  hint: string
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export const isHostSeat = (room: RoomDto, seat: RoomSeatDto): boolean => same(room.hostAccountId, seat.accountId)

export function readLobby(room: RoomDto | null, accountId: string): Lobby {
  const mine = room?.seats.find(seat => seat.memberId === room.myMemberId) ?? null
  if (!room || !mine) return { mine: null, host: !!room && same(room.hostAccountId, accountId), canStart: false, hint: '席を確認しています。' }
  const host = isHostSeat(room, mine)
  const count = (which: (seat: RoomSeatDto) => boolean) => room.seats.filter(which).length
  const [away, choosing, waiting] = [count(seat => !seat.connected), count(seat => !seat.characterId), count(seat => !seat.ready)]
  const canStart = host && room.seats.length >= 2 && choosing === 0 && waiting === 0
  const hint = !mine.characterId ? '自分のキャラクターを選んでください。'
    : !mine.ready ? '選び終えたら「準備できた」を押してください。'
    : room.seats.length < 2 ? '2人以上で開始できます。番号を伝えて、待ちましょう。'
    : away > 0 ? `切断中の参加者が${away}人います。`
    : choosing > 0 ? `あと${choosing}人がキャラクターを選んでいます。`
    : waiting > 0 ? `あと${waiting}人の準備を待っています。`
    : host ? '全員の準備ができました。開始できます。' : 'ホストの開始を待っています。'
  return { mine, host, canStart, hint }
}

/** 席の様子の字。 */
export function seatState({ connected, characterId, ready }: RoomSeatDto): string {
  if (!connected) return '切断中'
  if (!characterId) return 'キャラクターを選択中'
  return ready ? '準備OK' : '準備中'
}
