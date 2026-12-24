// 何人かで戦う時の、席の読み取り。
import { describe, expect, it } from 'vitest'
import type { BattleStateDto } from '../../api/types'
import { battleSeats, characterOf, heroNameOf, waitingFor } from './seats'
import { crew, participant, state } from './testBattle'

const names = { accountId: 'player', characters: { sera: '残光剣士セラ', cain: '断絶鎌魔カイン' } }
const room = { me: 'b', nameOf: (id: string) => `${id}さん`, colorOf: (id: string) => `#${id}`, away: new Set(['a']) }
const two = (over: Partial<BattleStateDto> = {}) => crew({ a: { characterId: 'sera' }, b: { characterId: 'cain', hp: 12 } }, over)
const marks = (seats: ReturnType<typeof battleSeats>) => seats.map(seat => seat.marks.map(mark => mark.text).join('・'))

describe('呼び方', () => {
  it('1 人の旅は自分、1 人で何人も動かす時はキャラ、ルームは席の名前', () => {
    const one = { ...state(), participants: [participant(state(), { characterId: 'sera' })] }
    expect(heroNameOf(one, 'hero', { ...names, room: null })).toBe('player')
    expect(heroNameOf(two(), 'h-b', { ...names, room: null })).toBe('断絶鎌魔カイン')
    expect(heroNameOf(two(), 'h-b', { ...names, room })).toBe('bさん')
    // 図鑑がまだ届いていない時は、ID のまま。
    expect(heroNameOf(two(), 'h-b', { ...names, characters: {}, room: null })).toBe('cain')
  })

  it('キャラクターの ID は、主人公だけ', () => {
    expect(characterOf(two(), 'h-b')).toBe('cain')
    expect(characterOf(two(), 'e1')).toBeNull()
  })
})

describe('隊の札', () => {
  it('主人公が 1 人の戦いでは、出さない', () => {
    expect(battleSeats(crew({ a: {} }), { ...names, room: null, controlled: 'a', locked: false })).toEqual([])
  })

  it('1 人で動かす時は、押すと操作が替わる。倒れた人と、替われない間は押せない', () => {
    const seats = battleSeats(two(), { ...names, room: null, controlled: 'b', locked: false })
    expect(seats.map(({ name, label, pressed, disabled }) => [name, label, pressed, disabled])).toEqual([
      ['残光剣士セラ', '残光剣士セラ を操作する', false, false], ['断絶鎌魔カイン', '断絶鎌魔カイン を操作する', true, false],
    ])
    expect(seats[1].hp).toEqual({ current: 12, max: 40 })
    expect(battleSeats(two(), { ...names, room: null, controlled: 'b', locked: true }).every(seat => seat.disabled)).toBe(true)
    const fallen = battleSeats(crew({ a: { hp: 0, isReady: true }, b: {} }), { ...names, room: null, controlled: 'b', locked: false })
    expect(fallen.map(seat => seat.disabled)).toEqual([true, false])
    expect(marks(fallen)).toEqual(['ダウン', ''])
  })

  it('READY・CPU・次からの操作が、印で分かる', () => {
    const seats = battleSeats(crew({ a: { isReady: true }, b: { controllerKind: 'Cpu', isReady: true }, c: { pendingControllerKind: 'Cpu' }, d: { controllerKind: 'Cpu', pendingControllerKind: 'Human' } }),
      { ...names, room: null, controlled: 'c', locked: false })
    expect(marks(seats)).toEqual(['READY', 'READY・CPU', '次から CPU', '次から手動'])
    // 解決が始まったら、READY の印は意味が無い。
    expect(marks(battleSeats(crew({ a: { isReady: true }, b: {} }, { phase: 'EnemyAttacking' }), { ...names, room: null, controlled: 'b', locked: true }))).toEqual(['', ''])
  })

  it('ルームでは、席の名前と色。自分が分かり、誰の様子でも見られる', () => {
    const seats = battleSeats(two(), { ...names, room, controlled: 'b', locked: true })
    expect(seats.map(({ name, color, mine, disabled, pressed, label }) => ({ name, color, mine, disabled, pressed, label }))).toEqual([
      { name: 'aさん', color: '#a', mine: false, disabled: undefined, pressed: undefined, label: 'aさん（残光剣士セラ）の様子を見る' },
      { name: 'bさん', color: '#b', mine: true, disabled: undefined, pressed: undefined, label: 'bさん（あなた・断絶鎌魔カイン）の様子を見る' },
    ])
    expect(marks(seats)).toEqual(['切断中', ''])
  })
})

describe('待っている理由', () => {
  const ask = (over: Partial<Parameters<typeof waitingFor>[1]>, battle = two()) => waitingFor(battle, { playing: null, ready: false, fallen: false, host: false, ...over })

  it('動ける時と、ほかの人の札を流しているだけの時は、何も出さない', () => {
    expect(ask({})).toBeNull()
    expect(ask({ playing: 'remote' })).toBeNull()
    expect(ask({ playing: 'auto', ready: true })).toBeNull()
  })

  it('解決中・ほかの人・倒れている間は、その理由', () => {
    expect(ask({ playing: 'turn', ready: true })).toBe('ターンを解決しています')
    expect(ask({ ready: true })).toBe('ほかの人を待っています')
    expect(ask({ ready: true, playing: 'remote' })).toBe('ほかの人を待っています')
    expect(ask({ fallen: true })).toBe('仲間が戦っています')
    expect(ask({ ready: true }, two({ outcome: 'Victory' }))).toBeNull()
  })

  it('残った全員が CPU なら、進めるのはホスト', () => {
    const cpu = crew({ a: { controllerKind: 'Cpu' }, b: { hp: 0 } })
    expect(ask({ fallen: true }, cpu)).toBe('ホストが進めるのを待っています')
    expect(ask({ fallen: true, host: true }, cpu)).toBeNull()
  })
})
