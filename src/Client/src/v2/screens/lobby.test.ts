import { describe, expect, it } from 'vitest'
import type { RoomDto, RoomSeatDto } from '../../api/types'
import { isHostSeat, readLobby, seatState } from './lobby'

const seat = (index: number, over: Partial<RoomSeatDto> = {}): RoomSeatDto => ({ memberId: `m${index}`, accountId: ['Aki', 'Fuyu', 'Natsu'][index], characterId: null, ready: false, connected: true, ...over })
const room = (seats: RoomSeatDto[], me = 0): RoomDto => ({ code: '123456', phase: 'Lobby', hostAccountId: 'aki', myMemberId: `m${me}`, seats })
const set = { characterId: 'default', ready: true }

describe('待合の案内', () => {
  it('次に何をすればよいかを、1 つだけ言う', () => {
    const hint = (seats: RoomSeatDto[], me = 0) => readLobby(room(seats, me), '').hint
    expect(readLobby(null, 'aki')).toEqual({ mine: null, host: false, canStart: false, hint: '席を確認しています。' })
    expect(hint([seat(0)])).toContain('キャラクターを選んで')
    expect(hint([seat(0, { characterId: 'default' })])).toContain('「準備できた」')
    expect(hint([seat(0, set)])).toContain('2人以上')
    expect(hint([seat(0, set), seat(1, { ...set, connected: false })])).toBe('切断中の参加者が1人います。')
    expect(hint([seat(0, set), seat(1), seat(2)])).toBe('あと2人がキャラクターを選んでいます。')
    expect(hint([seat(0, set), seat(1, { characterId: 'striker_shion' })])).toBe('あと1人の準備を待っています。')
    expect(hint([seat(0, set), seat(1, set)])).toContain('開始できます')
    expect(hint([seat(0, set), seat(1, set)], 1)).toBe('ホストの開始を待っています。')
  })

  it('始められるのは、ホストだけ。2 人以上で、全員が選び終えて準備を済ませてから', () => {
    const can = (seats: RoomSeatDto[], me = 0) => readLobby(room(seats, me), '').canStart
    expect(can([seat(0, set), seat(1, set)])).toBe(true)
    expect(can([seat(0, set), seat(1, set)], 1)).toBe(false)
    expect(can([seat(0, set)])).toBe(false)
    expect(can([seat(0, set), seat(1, { characterId: 'striker_shion' })])).toBe(false)
  })

  it('ホストの席と、席の様子', () => {
    const full = room([seat(0), seat(1)])
    expect(full.seats.map(one => isHostSeat(full, one))).toEqual([true, false])
    expect([seat(0), seat(0, { characterId: 'default' }), seat(0, set), seat(0, { ...set, connected: false })].map(seatState)).toEqual(['キャラクターを選択中', '準備中', '準備OK', '切断中'])
  })
})
