import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchCharacterCatalog,
  fetchEnemyCatalog,
  fetchUnitCatalog,
  peekUnitCatalog,
  resetActorCatalogCachesForTests,
} from './catalog'

describe('enemy / unit / character catalog cache', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    resetActorCatalogCachesForTests()
    fetchMock = vi.fn(async (url: string) =>
      new Response(JSON.stringify({ from: url }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    resetActorCatalogCachesForTests()
  })

  it('asks the server once however many cards and tooltips need the list', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => fetchUnitCatalog()))
    await fetchUnitCatalog()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/catalog/units')
    expect(new Set(results).size).toBe(1)
  })

  it('keeps the three lists separate', async () => {
    await Promise.all([fetchEnemyCatalog(), fetchUnitCatalog(), fetchCharacterCatalog()])
    await Promise.all([fetchEnemyCatalog(), fetchUnitCatalog(), fetchCharacterCatalog()])

    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
      '/api/v1/catalog/characters',
      '/api/v1/catalog/enemies',
      '/api/v1/catalog/units',
    ])
  })

  it('gives the loaded list synchronously so a new card does not render empty first', async () => {
    expect(peekUnitCatalog()).toBeNull()
    const loaded = await fetchUnitCatalog()
    expect(peekUnitCatalog()).toBe(loaded)
  })

  it('does not remember a failure', async () => {
    fetchMock.mockImplementationOnce(async () => new Response('down', { status: 503 }))
    await expect(fetchUnitCatalog()).rejects.toMatchObject({ status: 503 })
    expect(peekUnitCatalog()).toBeNull()

    await expect(fetchUnitCatalog()).resolves.toEqual({ from: '/api/v1/catalog/units' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
