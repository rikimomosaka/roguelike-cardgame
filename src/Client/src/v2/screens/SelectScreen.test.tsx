// 主人公を選ぶ画面: 1 人で行く時と、隊を組む時（サーバーの設定で 2 人以上になる時だけ）。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipHost } from '../../components/Tooltip'
import { SelectScreen } from './SelectScreen'

const { api } = vi.hoisted(() => ({ api: { fetchPartyLimit: vi.fn(), startNewRun: vi.fn() } }))
vi.mock('../../api/party', () => ({ fetchPartyLimit: api.fetchPartyLimit }))
vi.mock('../../api/runs', async original => ({ ...await original<typeof import('../../api/runs')>(), startNewRun: api.startNewRun }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'aki' }) }))
vi.mock('../../presentation', async original => ({ ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: 'off' }) }))
vi.mock('../../api/catalog', async (original) => {
  const hero = (id: string, name: string, playable = true) => ({ id, name, maxHp: 70, playable, deck: ['jab'], characterClass: 'Striker' })
  return {
    ...await original<typeof import('../../api/catalog')>(), getCardCatalog: async () => ({}),
    fetchCharacterCatalog: async () => ({ default: hero('default', 'セラ'), striker_shion: hero('striker_shion', 'シオン'), striker_cain: hero('striker_cain', 'カイン'), later: hero('later', 'だれか', false) }),
  }
})

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => act(async () => { fireEvent.click(button(name)) })
async function open(limit: number, force = false) {
  api.fetchPartyLimit.mockResolvedValue(limit)
  const props = { onStarted: vi.fn(), onBack: vi.fn() }
  render(<TooltipHost><SelectScreen force={force} {...props} /></TooltipHost>)
  await screen.findByRole('button', { name: /^セラ/ })
  return props
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  api.startNewRun.mockReset().mockResolvedValue('ラン')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('主人公を選ぶ', () => {
  it('1 人だけのサーバーでは、隊の欄を出さず、見ている人で旅立つ。準備中の人では旅立てない', async () => {
    const { onStarted } = await open(1)
    expect(screen.queryByRole('region', { name: /^いっしょに行く主人公/ })).toBeNull()
    await press('だれか（準備中）')
    expect(button('この主人公で出立')).toBeDisabled()
    await press('シオン')
    await press('この主人公で出立')
    expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', false, ['striker_shion'])
    expect(onStarted).toHaveBeenCalledExactlyOnceWith('ラン')
  })

  it('隊に加えた順に並んで旅立つ。先頭が主人公になる。外せば、番号が詰まる', async () => {
    await open(4, true)
    const band = within(screen.getByRole('region', { name: 'いっしょに行く主人公（4人まで）' }))
    for (const name of ['カイン', 'シオン', 'セラ']) {
      await press(name)
      await press('隊に加える')
    }
    expect(band.getAllByRole('button').map(one => one.getAttribute('aria-label') ?? one.textContent)).toEqual(['1人目 カイン', '2人目 シオン', '3人目 セラ', '隊から外す'])
    await press('1人目 カイン')
    await press('隊から外す')
    expect(button('シオン（1人目）')).toBeInTheDocument()
    // 準備中の人は、見ることはできても加えられない。隊はそのまま旅立てる。
    await press('だれか（準備中）')
    expect(button('隊に加える')).toBeDisabled()
    await press('2人で出立')
    expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', true, ['striker_shion', 'default'])
  })

  it('決まりの人数を超えては加えられない。断られたら訳を出して、もう一度押せる', async () => {
    await open(2)
    for (const name of ['カイン', 'シオン']) {
      await press(name)
      await press('隊に加える')
    }
    await press('セラ')
    expect(button('隊に加える')).toBeDisabled()
    api.startNewRun.mockRejectedValueOnce(new Error('その主人公は、まだ選べません。'))
    await press('2人で出立')
    expect(screen.getByRole('alert')).toHaveTextContent('その主人公は、まだ選べません。')
    expect(button('2人で出立')).toBeEnabled()
  })
})
