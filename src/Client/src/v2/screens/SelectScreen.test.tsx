// キャラクター選択: 1 人で始める時と、チームを組む時（サーバーの設定で 2 人以上になる時だけ）。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipHost } from '../../components/Tooltip'
import { SelectScreen } from './SelectScreen'

const { api } = vi.hoisted(() => ({ api: { fetchPartyLimit: vi.fn(), startNewRun: vi.fn(), fetchSummonCarry: vi.fn(), startRunCarrying: vi.fn() } }))
vi.mock('../../api/party', () => ({ fetchPartyLimit: api.fetchPartyLimit }))
vi.mock('../../api/summonCarry', async original => ({ ...await original<typeof import('../../api/summonCarry')>(), fetchSummonCarry: api.fetchSummonCarry, startRunCarrying: api.startRunCarrying }))
vi.mock('../../api/runs', async original => ({ ...await original<typeof import('../../api/runs')>(), startNewRun: api.startNewRun }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'aki' }) }))
vi.mock('../../presentation', async original => ({ ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: 'off' }) }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => ({ se: vi.fn() }) }))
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

const team = () => screen.getByRole('region', { name: /^チーム/ })
/** チームの並び（先頭から）。 */
const order = () => within(team()).getAllByRole('button', { name: /人目/ }).map(one => one.getAttribute('aria-label'))
async function join(...names: string[]) {
  for (const name of names) {
    await press(name)
    await press('チームに加える')
  }
}
/** 並びの顔をつかんで、dx px 動かして離す。並びは、右の端が x = 400、席は 60 px おきとする。 */
function drag(name: RegExp, dx: number) {
  vi.spyOn(within(team()).getByRole('list'), 'getBoundingClientRect').mockReturnValue(new DOMRect(160, 600, 240, 56))
  const face = button(name)
  const at = 370 - 60 * (Number.parseInt(face.getAttribute('aria-label')!, 10) - 1)
  fireEvent.pointerDown(face, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: at, clientY: 620 })
  fireEvent.pointerMove(window, { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: at + dx, clientY: 624 })
  fireEvent.pointerUp(window, { pointerId: 1, pointerType: 'mouse', clientX: at + dx, clientY: 624 })
  fireEvent.click(face, { detail: 1 })
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  api.startNewRun.mockReset().mockResolvedValue('ラン')
  api.startRunCarrying.mockReset().mockResolvedValue('持ち込んだラン')
  api.fetchSummonCarry.mockReset().mockResolvedValue({ link: 'hidden', options: [] })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('キャラクター選択', () => {
  it('見ている人の「遊び方」を 3 行で出す（特性・戦技・奥義とは別の欄）。文の無い人では、欄を出さない', async () => {
    await open(1)
    const guide = screen.getByRole('region', { name: '遊び方' })
    expect(within(guide).getAllByRole('listitem')).toHaveLength(3)
    expect(guide.textContent).toContain('残光')
    expect(guide.closest('.kv-select__abilities')).toBeNull()
    await press('シオン')
    expect(screen.getByRole('region', { name: '遊び方' }).textContent).toContain('位相')
    await press('だれか（準備中）')
    expect(screen.queryByRole('region', { name: '遊び方' })).toBeNull()
  })

  it('1 人だけのサーバーでは、チームの欄を出さず、見ている人で始める。準備中の人では始められない', async () => {
    const { onStarted } = await open(1)
    expect(screen.queryByRole('region', { name: /^チーム/ })).toBeNull()
    await press('だれか（準備中）')
    expect(button('ゲームを開始する')).toBeDisabled()
    await press('シオン')
    await press('ゲームを開始する')
    expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', false, ['striker_shion'])
    expect(onStarted).toHaveBeenCalledExactlyOnceWith('ラン')
  })

  describe('サモンカードの持ち込み', () => {
    const WOLF = 'summon.wolf.r1.c1.hf'
    const DRAKE = 'summon.drake.r3.c2.hf'
    const slot = () => screen.queryByRole('region', { name: 'サモンカードの持ち込み' })
    async function pick(cardId: string) {
      await press('選ぶ')
      await press(cardId)
      await press('この札を持ち込む')
    }

    it('サーバーが受け付けない配る版では、枠を出さず、今までどおりに始める', async () => {
      const { onStarted } = await open(1)
      expect(slot()).toBeNull()
      await press('ゲームを開始する')
      expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', false, ['default'])
      expect(api.startRunCarrying).not.toHaveBeenCalled()
      expect(onStarted).toHaveBeenCalledExactlyOnceWith('ラン')
    })

    it('つながっている時は、選んだ 1 枚を添えて始める。選ばなければ、今までどおり。持ち込めない札は選べない', async () => {
      api.fetchSummonCarry.mockResolvedValue({ link: 'connected', options: [{ cardId: WOLF, allowed: true }, { cardId: DRAKE, allowed: false, reason: 'レアリティが高すぎます。' }] })
      const { onStarted } = await open(1)
      expect(slot()!.textContent).toContain('なし')
      expect(slot()!.textContent).not.toContain('準備中')
      await press('選ぶ')
      expect(screen.getByRole('dialog').textContent).toContain('レアリティが高すぎます。')
      expect(button(`${DRAKE}（選べません）`)).toHaveAttribute('aria-disabled', 'true')
      expect(button('この札を持ち込む')).toBeDisabled()
      await press(WOLF)
      await press('この札を持ち込む')
      expect(screen.queryByRole('dialog')).toBeNull()
      await press('ゲームを開始する')
      expect(api.startRunCarrying).toHaveBeenCalledExactlyOnceWith('aki', false, ['default'], WOLF)
      expect(api.startNewRun).not.toHaveBeenCalled()
      expect(onStarted).toHaveBeenCalledExactlyOnceWith('持ち込んだラン')
    })

    it('外せば、今までどおりの頼み方に戻る', async () => {
      api.fetchSummonCarry.mockResolvedValue({ link: 'connected', options: [{ cardId: WOLF, allowed: true }] })
      await open(1)
      await pick(WOLF)
      await press('替える')
      await press('持ち込まない')
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(slot()!.textContent).toContain('なし')
      await press('ゲームを開始する')
      expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', false, ['default'])
      expect(api.startRunCarrying).not.toHaveBeenCalled()
    })

    it('画面だけの確認（開発サーバー）では「準備中」と書き、選んでも送らない', async () => {
      api.fetchSummonCarry.mockResolvedValue({ link: 'preview', options: [{ cardId: WOLF, allowed: true }] })
      await open(1)
      expect(slot()!.textContent).toContain('準備中')
      await pick(WOLF)
      await press('ゲームを開始する')
      expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', false, ['default'])
      expect(api.startRunCarrying).not.toHaveBeenCalled()
    })
  })

  it('チームに加えた順に並んで始める。外せば、番号が詰まる', async () => {
    await open(4, true)
    await join('カイン', 'シオン', 'セラ')
    // 加える・外すボタンは、並びの前（左）に置く。
    expect(within(team()).getAllByRole('button').map(one => one.getAttribute('aria-label') ?? one.textContent)).toEqual(['チームから外す', '1人目 カイン', '2人目 シオン', '3人目 セラ'])
    await press('1人目 カイン')
    await press('チームから外す')
    expect(button('シオン（1人目）')).toBeInTheDocument()
    // 準備中の人は、見ることはできても加えられない。チームはそのまま始められる。
    await press('だれか（準備中）')
    expect(button('チームに加える')).toBeDisabled()
    await press('ゲームを開始する')
    expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', true, ['striker_shion', 'default'])
  })

  it('並びの顔をつかんで動かすと、順番が入れ替わる。右の端が先頭で、始める時の先頭になる', async () => {
    await open(4)
    await join('カイン', 'シオン', 'セラ')
    drag(/^3人目/, 130)
    expect(order()).toEqual(['1人目 セラ', '2人目 カイン', '3人目 シオン'])
    // 空いている席へ動かした時は、一番後ろに付く。
    drag(/^1人目/, -190)
    expect(order()).toEqual(['1人目 カイン', '2人目 シオン', '3人目 セラ'])
    drag(/^2人目/, 60)
    expect(button('シオン（1人目）')).toBeInTheDocument()
    await press('ゲームを開始する')
    expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', false, ['striker_shion', 'striker_cain', 'default'])
  })

  it('つかんで動かした後は、その人を見たことにならない。ほとんど動かさなければ、押したことになる', async () => {
    await open(4)
    await join('カイン', 'シオン')
    drag(/^1人目/, -60)
    expect(order()).toEqual(['1人目 シオン', '2人目 カイン'])
    expect(button('2人目 カイン')).toHaveAttribute('aria-pressed', 'false')
    drag(/^2人目/, 4)
    expect(order()).toEqual(['1人目 シオン', '2人目 カイン'])
    expect(button('2人目 カイン')).toHaveAttribute('aria-pressed', 'true')
  })

  it('決まりの人数を超えては加えられない。断られたら訳を出して、もう一度押せる', async () => {
    await open(2)
    await join('カイン', 'シオン')
    await press('セラ')
    expect(button('チームに加える')).toBeDisabled()
    api.startNewRun.mockRejectedValueOnce(new Error('そのキャラクターは、まだ選べません。'))
    await press('ゲームを開始する')
    expect(screen.getByRole('alert')).toHaveTextContent('そのキャラクターは、まだ選べません。')
    expect(button('ゲームを開始する')).toBeEnabled()
  })

  it('初期デッキは、窓の見出しから見る。準備中の人の物は見られない', async () => {
    await open(1)
    await press('シオン')
    await press(/^初期デッキ/)
    expect(screen.getByRole('dialog', { name: 'シオンの初期デッキ（1枚）' })).toBeInTheDocument()
    await press('閉じる')
    await press('だれか（準備中）')
    expect(screen.queryByRole('button', { name: /^初期デッキ/ })).toBeNull()
  })
})
