import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SummonCardCatalog } from '../api/summonCards'
import { SummonRevealModal } from './SummonRevealModal'

const meta: SummonCardCatalog = {
  sources: {
    slime_king: {
      id: 'slime_king', name: 'スライムキング', imageId: 'slime_king', hp: 200, isEnemy: true,
      descriptionTemplate: '召喚({hp}/200)', tier: 'Boss', baseCost: 3,
    },
  },
  bonuses: { own_strength_1: '自身の召喚ユニットに攻勢1', own_draw_1: '自身の召喚ユニットが1枚引く' },
}
const CARD = 'summon.slime_king.r4.c2.hf.own_strength_1+own_draw_1'

function renderModal(overrides: Partial<Parameters<typeof SummonRevealModal>[0]> = {}) {
  const handlers = {
    onRevealed: vi.fn(),
    onTake: vi.fn(),
    onClose: vi.fn(),
  }
  render(
    <SummonRevealModal
      cardId={CARD}
      meta={meta}
      revealed={false}
      claimed={false}
      pending={false}
      rng={() => 0.99}
      {...handlers}
      {...overrides}
    />,
  )
  return handlers
}

/** 行が決まった拍の数（昇格で同じ行をもう一度決めた分も数える）。 */
const settledCount = () => Number(screen.getByTestId('summon-reveal-card').dataset.shown)
const appliedCount = () => Number(screen.getByTestId('summon-reveal-card').dataset.applied)

/** 次の 1 項目が決まり、カードに反映されるまで時間を進める。 */
function settleOne() {
  const target = settledCount() + 1
  for (let i = 0; i < 400 && (settledCount() < target || appliedCount() < target); i++) {
    act(() => { vi.advanceTimersByTime(50) })
  }
}

describe('SummonRevealModal', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('hides everything at first and offers no way to take the card', () => {
    renderModal()
    const dialog = screen.getByRole('dialog', { name: 'サモンカード' })

    expect(within(dialog).queryByText('スライムキング')).toBeNull()
    expect(within(dialog).queryByText('レジェンダリー')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: '入手する' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: '見送る' })).toBeNull()
  })

  it('decides who dropped, rarity, cost, then each bonus from the top, and only then lets the player choose', () => {
    const handlers = renderModal()
    const rows = () => screen.getAllByTestId('summon-reveal-row').map(row => row.dataset.kind)
    const settled = (kind: string) => screen.getAllByTestId('summon-reveal-row')
      .filter(row => row.dataset.kind === kind && row.dataset.state === 'settled')

    settleOne()
    expect(settled('source')).toHaveLength(1)
    expect(settled('source')[0]).toHaveTextContent('スライムキング')
    expect(settled('source')[0]).toHaveTextContent('ボス')
    expect(settled('rarity')).toHaveLength(0)

    settleOne()
    expect(settled('rarity')[0]).toHaveTextContent('レジェンダリー')
    expect(settled('rarity')[0].dataset.luck).toBe('3')
    expect(settled('cost')).toHaveLength(0)

    settleOne()
    expect(settled('cost')[0]).toHaveTextContent('2')
    expect(settled('cost')[0].dataset.luck).toBe('1')
    expect(settled('bonus')).toHaveLength(0)

    settleOne()
    expect(settled('bonus')).toHaveLength(1)
    expect(settled('bonus')[0]).toHaveTextContent('自身の召喚ユニットに攻勢1')
    expect(screen.queryByRole('button', { name: '入手する' })).toBeNull()
    expect(handlers.onRevealed).not.toHaveBeenCalled()

    settleOne()
    expect(settled('bonus')).toHaveLength(2)
    expect(rows()).toEqual(['source', 'rarity', 'cost', 'bonus', 'bonus'])
    expect(handlers.onRevealed).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '入手する' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '見送る' })).toBeEnabled()
    // 当たりかどうかを決めるのはプレイヤー。判定の言葉は出さない。
    expect(screen.queryByText(/当たり/)).toBeNull()
  })

  it('a decided item reaches the card a moment after its row, and the card marks which part it was', () => {
    renderModal()
    const card = () => screen.getByTestId('summon-reveal-card')

    // 行が決まった直後は、まだカードに入っていない（結果がカードへ飛んでいる間）。
    for (let i = 0; i < 400 && settledCount() < 1; i++) act(() => { vi.advanceTimersByTime(50) })
    expect(appliedCount()).toBe(0)
    // 飛んでいる間は、次の項目を回し始めない。
    expect(screen.getAllByTestId('summon-reveal-row').some(row => row.dataset.state === 'rolling')).toBe(false)

    for (let i = 0; i < 400 && appliedCount() < 1; i++) act(() => { vi.advanceTimersByTime(50) })
    expect(card().dataset.flash).toBe('source')
  })

  it('the card starts as an empty frame and each decided item fills in its own part', () => {
    renderModal()
    const card = () => screen.getByTestId('summon-reveal-card')
    const part = (selector: string) => card().querySelector(selector)
    const text = (selector: string) => part(selector)?.textContent ?? ''

    // 最初: カードの枠とコストの台だけ。絵・名前・コストの数字・文は無い。
    expect(part('.card')).not.toBeNull()
    expect(part('.card-owner-art')).toBeNull()
    expect(part('.summon-reveal-art-bg')).toBeNull()
    expect(text('.card__name')).toBe('')
    expect(text('.card__cost-n')).toBe('')
    expect(text('.card__desc')).toBe('')

    // 落とした敵: 絵（背景なし）・白い名前・文の 1 行目。
    settleOne()
    expect(part('.card-owner-art')).not.toBeNull()
    expect(part('.card-owner-art')!.getAttribute('data-owner')).toBe('slime_king')
    expect(part('.summon-reveal-art-bg')).toBeNull()
    expect(text('.card__desc')).toContain('召喚(200/200)')
    expect(text('.card__desc')).not.toContain('攻勢')
    expect(text('.card__name')).toBe('スライムキング')
    // 名前はレアリティが決まるまで白（コモンの色）。
    expect(part('.card')!.className).toContain('card--rarity-c')
    expect(text('.card__cost-n')).toBe('')

    // レアリティ: 名前の色と、絵の背景。
    settleOne()
    expect(text('.card__name')).toBe('スライムキング')
    expect(part('.card')!.className).toContain('card--rarity-l')
    expect(part('.summon-reveal-art-bg')!.getAttribute('data-rarity')).toBe('l')
    expect(text('.card__cost-n')).toBe('')

    // コスト: 数字。
    settleOne()
    expect(text('.card__cost-n')).toBe('2')
    expect(text('.card__desc')).not.toContain('攻勢')

    // 追加効果: 1 つ決まるごとに、文が 1 行ずつ増える。
    settleOne()
    expect(text('.card__desc')).toContain('攻勢')
    expect(text('.card__desc')).not.toContain('引く')
    settleOne()
    expect(text('.card__desc')).toContain('引く')

    // 決まった所を線で囲まない。
    expect(document.querySelector('.summon-reveal__mark, .summon-reveal__ring, .summon-reveal__sealed')).toBeNull()
  })

  it('pressing the stage settles the current item right away', () => {
    renderModal()

    fireEvent.click(screen.getByRole('button', { name: '演出を進める' }))
    // もう一度押すと、カードへの反映も待たずに済ませる。
    fireEvent.click(screen.getByRole('button', { name: '演出を進める' }))
    expect(appliedCount()).toBe(1)

    const source = screen.getAllByTestId('summon-reveal-row').find(row => row.dataset.kind === 'source')!
    expect(source.dataset.state).toBe('settled')
    expect(source).toHaveTextContent('スライムキング')
  })

  it('taking or passing is the player\'s choice once everything is shown', () => {
    const handlers = renderModal({ revealed: true })

    fireEvent.click(screen.getByRole('button', { name: '入手する' }))
    expect(handlers.onTake).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '見送る' }))
    expect(handlers.onClose).toHaveBeenCalledTimes(1)
    // もう見た物は、演出をやり直さない。
    expect(handlers.onRevealed).not.toHaveBeenCalled()
  })

  describe('fake-out and promotion', () => {
    const row = (kind: string) => screen.getAllByTestId('summon-reveal-row').filter(r => r.dataset.kind === kind)
    const card = () => screen.getByTestId('summon-reveal-card')
    const text = (selector: string) => card().querySelector(selector)?.textContent ?? ''
    const stage = () => document.querySelector<HTMLElement>('.summon-reveal')!

    it('first shows a worse result everywhere, and does not let the player choose yet', () => {
      // 乱数が全部 0: レアリティはコモン・コストは基本の 3・追加効果は 1 つも見せない。
      const handlers = renderModal({ rng: () => 0 })

      for (let i = 0; i < 4; i++) settleOne()

      expect(row('rarity')[0]).toHaveTextContent('コモン')
      expect(row('cost')[0]).toHaveTextContent('3')
      expect(row('bonus-none')[0]).toHaveTextContent('なし')
      expect(card().querySelector('.card')!.className).toContain('card--rarity-c')
      expect(text('.card__cost-n')).toBe('3')
      expect(text('.card__desc')).not.toContain('攻勢')
      expect(handlers.onRevealed).not.toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: '入手する' })).toBeNull()
      expect(stage().dataset.promotion).toBeUndefined()
    })

    it('then the card signals a promotion, each faked row is rolled again, and the real result overwrites it', () => {
      const handlers = renderModal({ rng: () => 0 })
      for (let i = 0; i < 4; i++) settleOne()

      // 昇格の合図が入り、レアリティの行が回り直す（コモンの字は消える）。
      for (let i = 0; i < 400 && stage().dataset.promotion !== 'on'; i++) act(() => { vi.advanceTimersByTime(50) })
      expect(stage().dataset.promotion).toBe('on')
      expect(document.querySelector('.summon-reveal__promo')).not.toBeNull()
      expect(row('rarity')[0].dataset.state).toBe('rolling')
      expect(row('rarity')).toHaveLength(1)
      // 回っている間、カードはまだ前のまま。
      expect(card().querySelector('.card')!.className).toContain('card--rarity-c')

      settleOne()
      expect(row('rarity')[0]).toHaveTextContent('レジェンダリー')
      expect(row('rarity')[0].dataset.luck).toBe('3')
      expect(card().querySelector('.card')!.className).toContain('card--rarity-l')
      expect(card().querySelector('.summon-reveal-art-bg')!.getAttribute('data-rarity')).toBe('l')

      settleOne()
      expect(row('cost')).toHaveLength(1)
      expect(row('cost')[0]).toHaveTextContent('2')
      expect(text('.card__cost-n')).toBe('2')

      // 「なし」の行が 1 つ目の追加効果に変わり、2 つ目は行が増える。
      settleOne()
      expect(row('bonus-none')).toHaveLength(0)
      expect(row('bonus').filter(r => r.dataset.state === 'settled')).toHaveLength(1)
      expect(text('.card__desc')).toContain('攻勢')
      expect(handlers.onRevealed).not.toHaveBeenCalled()

      settleOne()
      expect(row('bonus')).toHaveLength(2)
      expect(text('.card__desc')).toContain('引く')
      expect(handlers.onRevealed).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: '入手する' })).toBeEnabled()
    })

    it('pressing the stage also steps through the promotion', () => {
      renderModal({ rng: () => 0 })
      const press = () => fireEvent.click(screen.getByRole('button', { name: '演出を進める' }))

      // 4 項目（決まる + カードに入る）→ 昇格の合図 → 4 項目。
      for (let i = 0; i < 8; i++) press()
      expect(screen.queryByRole('button', { name: '入手する' })).toBeNull()
      press()
      expect(stage().dataset.promotion).toBe('on')
      for (let i = 0; i < 8; i++) press()
      expect(screen.getByRole('button', { name: '入手する' })).toBeEnabled()
      expect(text('.card__cost-n')).toBe('2')
    })

    it('a card already seen shows the real result at once', () => {
      renderModal({ rng: () => 0, revealed: true })

      expect(row('rarity')[0]).toHaveTextContent('レジェンダリー')
      expect(text('.card__cost-n')).toBe('2')
      expect(row('bonus')).toHaveLength(2)
      expect(stage().dataset.promotion).toBeUndefined()
    })
  })

  it('a card already taken can only be closed', () => {
    renderModal({ revealed: true, claimed: true })

    expect(screen.queryByRole('button', { name: '入手する' })).toBeNull()
    expect(screen.getByRole('button', { name: '閉じる' })).toBeEnabled()
  })
})
