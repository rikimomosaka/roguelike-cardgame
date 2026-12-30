// キャラクター選択: 1 人で始める時と、チームを組む時（サーバーの設定で 2 人以上になる時だけ）。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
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
  // カインだけ、特性・クラス特性・戦技・奥義を持つ（窓が低い時のタブの確かめ用）。
  const skill = (id: string, name: string) => ({ id, name, comboGaugeCost: 2, description: `${name}の効果` })
  const cain = { ...hero('striker_cain', 'カイン'), traitName: '断ち切る者', traitEffects: '特性の効果', classTraitName: '先駆け', classTraitEffects: 'クラス特性の効果',
    skills: [skill('tactical', '断罪'), skill('ultimate', '葬送')] }
  return {
    ...await original<typeof import('../../api/catalog')>(), getCardCatalog: async () => ({}),
    fetchCharacterCatalog: async () => ({ default: hero('default', 'セラ'), striker_shion: hero('striker_shion', 'シオン'), striker_cain: cain, later: hero('later', 'だれか', false) }),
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
  it('「初期デッキ」のすぐ左に「遊び方」のボタン。押すと、見ている人の遊び方が 3 行の窓で開く（頁の中には、欄を置かない）。文の無い人では、ボタンを出さない', async () => {
    await open(1)
    // 頁の中の欄は無くした（特性・戦技・奥義を、窓の中に収めるため）。
    expect(screen.queryByRole('region', { name: '遊び方' })).toBeNull()
    expect(document.querySelector('.kv-select__guide')).toBeNull()
    const corner = () => [...document.querySelectorAll('.kv-select__corner > *')].map(each => each.textContent)
    expect(corner()).toEqual(['遊び方', '初期デッキ1'])
    await press('遊び方')
    const sheet = screen.getByRole('dialog', { name: 'セラの遊び方' })
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(3)
    expect(sheet.textContent).toContain('残光')
    // 窓は、右の窓の中ではなく、画面の上に重ねる。
    expect(sheet.closest('.kv-select__detail')).toBeNull()
    fireEvent.click(within(sheet).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await press('シオン')
    await press('遊び方')
    expect(screen.getByRole('dialog', { name: 'シオンの遊び方' }).textContent).toContain('位相')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await press('だれか（準備中）')
    expect(screen.queryByRole('button', { name: '遊び方' })).toBeNull()
    expect(corner()).toEqual(['準備中'])
  })

  it('遊び方の窓を閉じても、見ている人・チーム・頁は、そのまま（描き直さない）', async () => {
    await open(3)
    await join('シオン')
    await press('カイン')
    const page = document.querySelector('.kv-select__page')
    await press('遊び方')
    expect(screen.getByRole('dialog', { name: 'カインの遊び方' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button(/^カイン/)).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelector('.kv-select__page')).toBe(page)
    expect(document.querySelector('.kv-select__name')).toHaveTextContent('カイン')
    expect(order()).toEqual(['1人目 シオン'])
  })

  it('名前とクラス名は、だれの頁でも同じ並び: 名前は決まった幅の枠の中（長い名前は字の間を詰める部品）、クラス名は見出しの決まった場所', async () => {
    await open(1)
    for (const name of ['セラ', 'シオン', 'だれか（準備中）']) {
      await press(name)
      const head = document.querySelector('.kv-select__head')!
      expect(head).toHaveClass('kv-herohead')
      expect([...head.children].map(each => each.className)).toEqual(['kv-select__name', 'kv-select__class', 'kv-select__corner'])
      expect(head.querySelector('.kv-select__name > .kv-fitname > .kv-fitname__text')).toHaveTextContent(name.replace('（準備中）', ''))
    }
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
      // 枠のそばに、持ち込んだ札がどうなるかを書く。
      expect(slot()!.textContent).toContain('クリア・帰還で戻り、敗北・放棄で失います')
      await press('選ぶ')
      expect(screen.getByRole('dialog').textContent).toContain('持ち込むとコレクションから減ります。クリア・帰還で戻り、敗北・放棄では失います。')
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

    it('同じ札を何枚か持っていれば、1 つにまとめて枚数を添える。何人かで行く時は、札の行き先を書く', async () => {
      api.fetchSummonCarry.mockResolvedValue({ link: 'connected', options: [{ cardId: WOLF, allowed: true }, { cardId: DRAKE, allowed: true }, { cardId: WOLF, allowed: true }] })
      await open(4)
      await join('カイン', 'シオン')
      await press('選ぶ')
      const sheet = within(screen.getByRole('dialog'))
      expect(sheet.getAllByRole('button', { name: WOLF })).toHaveLength(1)
      expect(sheet.getByLabelText('2枚').textContent).toBe('×2')
      expect(sheet.queryByLabelText('1枚')).toBeNull()
      expect(screen.getByRole('dialog').textContent).toContain('先頭のキャラクターのデッキに入ります')
      await press(WOLF)
      await press('この札を持ち込む')
      await press('ゲームを開始する')
      expect(api.startRunCarrying).toHaveBeenCalledExactlyOnceWith('aki', false, ['striker_cain', 'striker_shion'], WOLF)
    })

    it('「もう持っていない」と断られたら（409）、サーバーの文を出して、一覧を取り直す。選んでいた札が無くなっていれば、外す', async () => {
      api.fetchSummonCarry.mockResolvedValue({ link: 'connected', options: [{ cardId: WOLF, allowed: true }] })
      await open(1)
      await pick(WOLF)
      api.startRunCarrying.mockRejectedValueOnce(new ApiError(409, JSON.stringify({ title: '選んだ札がコレクションにありません。' })))
      api.fetchSummonCarry.mockResolvedValue({ link: 'connected', options: [] })
      await press('ゲームを開始する')
      expect(screen.getByRole('alert')).toHaveTextContent('選んだ札がコレクションにありません。')
      expect(api.fetchSummonCarry).toHaveBeenCalledTimes(2)
      expect(slot()!.textContent).toContain('なし')
      // もう一度押すと、札なしで始まる。
      await press('ゲームを開始する')
      expect(api.startNewRun).toHaveBeenCalledExactlyOnceWith('aki', false, ['default'])
    })

    it('上限を超える・ID が違うと断られたら（400）、サーバーの文を出す。一覧は取り直さず、選んだ札もそのまま', async () => {
      api.fetchSummonCarry.mockResolvedValue({ link: 'connected', options: [{ cardId: WOLF, allowed: true }] })
      await open(1)
      await pick(WOLF)
      api.startRunCarrying.mockRejectedValueOnce(new ApiError(400, JSON.stringify({ title: '持ち込みはコスト2までです。' })))
      await press('ゲームを開始する')
      expect(screen.getByRole('alert')).toHaveTextContent('持ち込みはコスト2までです。')
      // 知らせの行が出ている間は、枠の添え書きを出さない（枠を 2 行までに収める）。
      expect(slot()!.textContent).not.toContain('敗北・放棄で失います')
      expect(api.fetchSummonCarry).toHaveBeenCalledTimes(1)
      expect(slot()!.textContent).not.toContain('なし')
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

describe('キャラクター選択: 窓の頁が低い時の、特性・戦技・奥義のタブ（2026-12-30〜）', () => {
  const kinds = () => [...document.querySelectorAll('.kv-select__detail .kv-ability__kind')].map(each => each.textContent)
  /** 欄の中身の高さ（content）と、欄の高さ（box）を決める。jsdom は大きさを測らないので、ここで与える。 */
  function sizes(content: number, box: number) {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) { return this.classList.contains('kv-select__abilities') ? content : 0 })
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) { return this.classList.contains('kv-select__abilities') ? box : 0 })
  }

  it('欄に収まる時は、タブを出さずに 4 つの欄を全部並べる（大きい画面の並びは今までどおり）', async () => {
    sizes(300, 372)
    await open(1)
    await press('カイン')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 80)) })
    expect(screen.queryByRole('tablist', { name: '特性・戦技・奥義' })).toBeNull()
    expect(kinds()).toEqual(['特性', 'クラス特性', '戦技', '奥義'])
  })

  it('欄の中を巻かないと見えない時は、「特性」と「戦技・奥義」の 2 つのタブに分ける。押すと中身が替わる', async () => {
    sizes(513, 372)
    await open(1)
    await press('カイン')
    const list = await screen.findByRole('tablist', { name: '特性・戦技・奥義' })
    const tabs = within(list).getAllByRole('tab')
    expect(tabs.map(each => each.textContent)).toEqual(['特性', '戦技・奥義'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    const panel = screen.getByRole('tabpanel')
    expect(panel).toHaveAttribute('aria-labelledby', tabs[0].id)
    expect(tabs[0]).toHaveAttribute('aria-controls', panel.id)
    expect(kinds()).toEqual(['特性', 'クラス特性'])
    await act(async () => { fireEvent.click(tabs[1]) })
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[1].id)
    expect(kinds()).toEqual(['戦技', '奥義'])
    // 選択中のタブだけが、Tab キーで止まる。
    expect(tabs.map(each => each.tabIndex)).toEqual([-1, 0])
  })

  it('タブは矢印・Home・End のキーでも替えられ、選んだタブにフォーカスが移る', async () => {
    sizes(513, 372)
    await open(1)
    await press('カイン')
    const tabs = within(await screen.findByRole('tablist', { name: '特性・戦技・奥義' })).getAllByRole('tab')
    tabs[0].focus()
    await act(async () => { fireEvent.keyDown(tabs[0], { key: 'ArrowRight' }) })
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(document.activeElement).toBe(tabs[1])
    await act(async () => { fireEvent.keyDown(tabs[1], { key: 'ArrowRight' }) })
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    await act(async () => { fireEvent.keyDown(tabs[0], { key: 'End' }) })
    expect(document.activeElement).toBe(tabs[1])
    await act(async () => { fireEvent.keyDown(tabs[1], { key: 'Home' }) })
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(kinds()).toEqual(['特性', 'クラス特性'])
  })

  it('特性だけ・戦技と奥義だけの人は、低くてもタブに分けない（分ける相手が無い）', async () => {
    sizes(513, 372)
    await open(1)
    await press('シオン')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 80)) })
    expect(screen.queryByRole('tablist', { name: '特性・戦技・奥義' })).toBeNull()
  })
})
