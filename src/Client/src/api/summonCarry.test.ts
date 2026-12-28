// サモンカードの持ち込みの接続点: サーバーの合図があるか・配る版かで、枠の出し方が決まる。送る中身は、サーバーとの約束のとおり。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './client'
import { canCarry, carriedOf, carryChoices, fetchSummonCarry, isCarryConflict, setRoomSummonCarry, startRunCarrying } from './summonCarry'

const { state, request } = vi.hoisted(() => ({ state: { publicPlay: false }, request: vi.fn() }))
vi.mock('../publicPlay', () => ({ publicPlay: () => state.publicPlay }))
vi.mock('./client', async original => ({ ...await original<typeof import('./client')>(), apiRequest: request }))

const WOLF = 'summon.wolf.r1.c1.hf'
const DRAKE = 'summon.drake.r3.c2.hf'
/** 道ごとの返事（無い道は、サーバーに無い物として 404）。 */
function serve(routes: Record<string, unknown>) {
  request.mockImplementation(async (_method: string, path: string) => {
    if (!(path in routes)) throw new Error(`404 ${path}`)
    return routes[path]
  })
}
const asked = () => request.mock.calls.map(call => call[1])

beforeEach(() => {
  state.publicPlay = false
  request.mockReset()
})
afterEach(() => vi.restoreAllMocks())

describe('サモンカードの持ち込みの接続点', () => {
  it('サーバーの合図があれば、図鑑の返事の一覧をそのまま使う（持ち込めるかは、画面で決めない。同じ札も 1 枚ずつ）', async () => {
    const summonCarryOptions = [{ cardId: WOLF, canCarry: true, reason: null }, { cardId: WOLF, canCarry: true, reason: null }, { cardId: DRAKE, canCarry: false, reason: 'だめ' }]
    serve({ '/catalog/party': { maxMembers: 1, summonCarryEnabled: true }, '/bestiary': { summonCollection: [WOLF, WOLF, DRAKE], summonCarryOptions } })
    expect(await fetchSummonCarry('aki')).toEqual({
      link: 'connected',
      options: [{ cardId: WOLF, allowed: true }, { cardId: WOLF, allowed: true }, { cardId: DRAKE, allowed: false, reason: 'だめ' }],
    })
    expect(asked()).toEqual(['/catalog/party', '/bestiary'])
  })

  it('合図があるのに一覧の無いサーバーでは、出さない（コレクションから、画面で決めない）', async () => {
    serve({ '/catalog/party': { summonCarryEnabled: true }, '/bestiary': { summonCollection: [WOLF] } })
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'hidden', options: [] })
  })

  it('合図が無い配る版では、何も出さない。無い道も叩かない', async () => {
    state.publicPlay = true
    serve({ '/catalog/party': { maxMembers: 1 }, '/bestiary': { summonCollection: [WOLF] } })
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'hidden', options: [] })
    expect(asked()).toEqual(['/catalog/party'])
  })

  it('合図が無い開発サーバーでは、コレクションを画面だけで並べる', async () => {
    serve({ '/catalog/party': { maxMembers: 1 }, '/bestiary': { summonCollection: [WOLF, WOLF] } })
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'preview', options: [{ cardId: WOLF, allowed: true }, { cardId: WOLF, allowed: true }] })
    expect(asked()).toEqual(['/catalog/party', '/bestiary'])
  })

  it('聞けない時は、出さない', async () => {
    serve({})
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'hidden', options: [] })
  })

  it('同じ札は 1 つにまとめて、枚数を添える（並びは、最初に出てきた順）', () => {
    expect(carryChoices([{ cardId: WOLF, allowed: true }, { cardId: DRAKE, allowed: false, reason: 'だめ' }, { cardId: WOLF, allowed: true }])).toEqual([
      { cardId: WOLF, allowed: true, count: 2 },
      { cardId: DRAKE, allowed: false, reason: 'だめ', count: 1 },
    ])
    expect(carryChoices([])).toEqual([])
  })

  it('1 人の旅は、選んだ 1 枚を summonCardId で添えて始める（行き先は送らない = 先頭のメンバー）', async () => {
    serve({ '/runs/new': 'ラン', '/runs/new?force=true': '上書きしたラン' })
    expect(await startRunCarrying('aki', false, ['default'], WOLF)).toBe('ラン')
    expect(request).toHaveBeenLastCalledWith('POST', '/runs/new', { accountId: 'aki', body: { characterIds: ['default'], summonCardId: WOLF } })
    expect(await startRunCarrying('aki', true, ['default', 'striker_shion'], WOLF)).toBe('上書きしたラン')
    expect(request).toHaveBeenLastCalledWith('POST', '/runs/new?force=true', { accountId: 'aki', body: { characterIds: ['default', 'striker_shion'], summonCardId: WOLF } })
  })

  it('ルームは、キャラクターを選ぶ受け口へ、キャラクターと 1 枚をいっしょに送る。外す時は、札を添えない', async () => {
    serve({ '/rooms/current/character': 'ルーム' })
    expect(await setRoomSummonCarry('aki', 'default', WOLF)).toBe('ルーム')
    expect(request).toHaveBeenLastCalledWith('POST', '/rooms/current/character', { accountId: 'aki', body: { characterId: 'default', summonCardId: WOLF } })
    await setRoomSummonCarry('aki', 'default', null)
    expect(request).toHaveBeenLastCalledWith('POST', '/rooms/current/character', { accountId: 'aki', body: { characterId: 'default' } })
  })

  it('席の持ち込みは summonCardId を読む（無い席・古いサーバーでは null）', () => {
    const seat = { memberId: 'm0', accountId: 'aki', characterId: 'default', ready: false, connected: true }
    expect(carriedOf({ ...seat, summonCardId: WOLF })).toBe(WOLF)
    expect(carriedOf({ ...seat, summonCardId: null })).toBeNull()
    expect(carriedOf(seat)).toBeNull()
    expect(carriedOf(null)).toBeNull()
  })

  it('取り直すのは 409 の時だけ。選んでいた札が、取り直した一覧でまだ持ち込めるかを見る', () => {
    expect(isCarryConflict(new ApiError(409, '{"title":"選んだ札がコレクションにありません。"}'))).toBe(true)
    expect(isCarryConflict(new ApiError(400, '{"title":"持ち込みはコスト2までです。"}'))).toBe(false)
    expect(isCarryConflict(new Error('通信できません'))).toBe(false)
    const offer = { link: 'connected' as const, options: [{ cardId: WOLF, allowed: true }, { cardId: DRAKE, allowed: false }] }
    expect(canCarry(offer, WOLF)).toBe(true)
    expect(canCarry(offer, DRAKE)).toBe(false)
    expect(canCarry({ link: 'connected', options: [] }, WOLF)).toBe(false)
    expect(canCarry(null, WOLF)).toBe(false)
  })
})
