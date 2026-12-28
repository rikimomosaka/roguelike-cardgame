import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, setActiveRunMember } from './client'

describe('apiRequest: 操作するメンバーの指定', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue({ ok: true, status: 204, json: async () => undefined })
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    setActiveRunMember(null)
    vi.unstubAllGlobals()
  })

  const urlOf = () => fetchMock.mock.calls[0][0] as string

  it('指定が無ければ、何も付けない（1 人のランは今までどおり）', async () => {
    await apiRequest('POST', '/runs/current/reward/gold', { accountId: 'a' })
    expect(urlOf()).toBe('/api/v1/runs/current/reward/gold')
  })

  it.each([
    '/runs/current/reward/gold',
    '/runs/current/reward/proceed',
    '/runs/current/backpack',
    '/merchant/buy',
    '/merchant/inventory',
    '/event/choose',
    '/event/current',
    '/rest/heal',
    '/act-start/choose',
  ])('メンバーごとの API %s には memberId を付ける', async (path) => {
    setActiveRunMember('player:1')
    await apiRequest('POST', path, { accountId: 'a' })
    expect(urlOf()).toBe(`/api/v1${path}?memberId=player%3A1`)
  })

  it.each([
    '/runs/current',
    '/runs/current/move',
    '/runs/current/battle/play-card',
    '/runs/current/heartbeat',
    '/act-start/enter',
    '/catalog/cards',
  ])('全員で共有する API %s には付けない', async (path) => {
    setActiveRunMember('player:1')
    await apiRequest('POST', path, { accountId: 'a' })
    expect(urlOf()).toBe(`/api/v1${path}`)
  })

  it('敵の行動の絞り込みと予告の視点を区別する', async () => {
    setActiveRunMember('player:1')
    await apiRequest('GET', '/runs/current/battle/replay?participantId=enemy', { accountId: 'a' })
    expect(urlOf()).toBe('/api/v1/runs/current/battle/replay?participantId=enemy&memberId=player%3A1')
  })

  it('すでにクエリがある時は & でつなぐ', async () => {
    setActiveRunMember('player:2')
    await apiRequest('POST', '/merchant/buy?x=1', { accountId: 'a' })
    expect(urlOf()).toBe('/api/v1/merchant/buy?x=1&memberId=player%3A2')
  })
})
