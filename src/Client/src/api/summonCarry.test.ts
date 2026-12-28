// サモンカードの持ち込みの接続点: サーバーの合図があるか・配る版かで、枠の出し方が決まる。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchSummonCarry } from './summonCarry'

const { state, request } = vi.hoisted(() => ({ state: { publicPlay: false }, request: vi.fn() }))
vi.mock('../publicPlay', () => ({ publicPlay: () => state.publicPlay }))
vi.mock('./client', async original => ({ ...await original<typeof import('./client')>(), apiRequest: request }))

const WOLF = 'summon.wolf.r1.c1.hf'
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
  it('サーバーの合図があれば、サーバーの返した一覧をそのまま使う（持ち込めるかは、画面で決めない）', async () => {
    const options = [{ cardId: WOLF, allowed: false, reason: 'だめ' }]
    serve({ '/catalog/party': { maxMembers: 1, summonCarryEnabled: true }, '/summon-carry/options': { options } })
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'connected', options })
  })

  it('合図が無い配る版では、何も出さない。無い道も叩かない', async () => {
    state.publicPlay = true
    serve({ '/catalog/party': { maxMembers: 1 }, '/bestiary': { summonCollection: [WOLF] } })
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'hidden', options: [] })
    expect(asked()).toEqual(['/catalog/party'])
  })

  it('合図が無い開発サーバーでは、コレクションを画面だけで並べる。無い道は叩かない', async () => {
    serve({ '/catalog/party': { maxMembers: 1 }, '/bestiary': { summonCollection: [WOLF, WOLF] } })
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'preview', options: [{ cardId: WOLF, allowed: true }, { cardId: WOLF, allowed: true }] })
    expect(asked()).toEqual(['/catalog/party', '/bestiary'])
  })

  it('聞けない時は、出さない', async () => {
    serve({})
    expect(await fetchSummonCarry('aki')).toEqual({ link: 'hidden', options: [] })
  })
})
