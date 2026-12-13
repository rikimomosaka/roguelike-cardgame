import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CardValuePanel } from './CardValuePanel'

const afterimageForm = {
  rarity: 1, cardType: 'Skill', cost: 1,
  effects: [
    { action: 'block', scope: 'self', amount: 3 },
    { action: 'buff', scope: 'self', name: 'afterimage', amount: 1, maxComboMin: 3 },
  ],
  upgradedEffects: [
    { action: 'block', scope: 'self', amount: 5 },
    { action: 'buff', scope: 'self', name: 'afterimage', amount: 1, maxComboMin: 3 },
  ],
}

describe('CardValuePanel（管理画面のカードの査定）', () => {
  it('shows points over budget, the deviation and the breakdown with the momentum calculation', () => {
    render(<CardValuePanel spec={afterimageForm} poolKinds={['Reward']} cards={[]} />)

    const normal = within(screen.getByTestId('card-value-normal'))
    expect(normal.getByText('7.5 / 7点')).toBeInTheDocument()
    expect(normal.getByText('+7%')).toBeInTheDocument()
    expect(normal.getByText('内訳: ブロック3 (3.5) + 乗勢3: 自身に残光1 (8×0.5 = 4)')).toBeInTheDocument()
    expect(normal.getByText('予算: コスト1（7）× コモン（×1）')).toBeInTheDocument()
  })

  it('shows the upgraded valuation next to the normal one, with the upgrade ratio', () => {
    render(<CardValuePanel spec={afterimageForm} poolKinds={['Reward']} cards={[]} />)

    const upgraded = within(screen.getByTestId('card-value-upgraded'))
    expect(upgraded.getByText('9.8 / 7点')).toBeInTheDocument()
    expect(upgraded.getByText('+40%')).toBeInTheDocument()
    expect(upgraded.getByText('内訳: ブロック5 (5.8) + 乗勢3: 自身に残光1 (8×0.5 = 4)')).toBeInTheDocument()
    expect(upgraded.getByText('強化率 ×1.31（基準 ×1.25）')).toBeInTheDocument()
  })

  it('marks an off-budget normal version but not the upgraded one, which is judged by the upgrade ratio', () => {
    const spec = {
      rarity: 1, cardType: 'Skill', cost: 1,
      effects: [{ action: 'block', scope: 'self', amount: 9 }],
      upgradedEffects: [{ action: 'block', scope: 'self', amount: 12 }],
    }
    render(<CardValuePanel spec={spec} poolKinds={['Reward']} cards={[]} />)

    const normal = screen.getByTestId('card-value-normal')
    const upgraded = screen.getByTestId('card-value-upgraded')
    // 通常: 10.5 / 7 = +50% は ▲。強化後: 14 / 7 = +100% でも印は付けない（強化後は予算を超えるのが普通）。
    expect(within(normal).getByText('+50%')).toBeInTheDocument()
    expect(within(normal).getByText('▲')).toBeInTheDocument()
    expect(within(upgraded).getByText('+100%')).toBeInTheDocument()
    expect(within(upgraded).queryByText('▲')).toBeNull()
    expect(within(upgraded).getByText(/強化後は予算を超えるのが普通/)).toBeInTheDocument()
  })

  it('has no upgraded block for a card that cannot be upgraded', () => {
    const { upgradedEffects: _unused, ...plain } = afterimageForm
    void _unused
    render(<CardValuePanel spec={plain} poolKinds={['Reward']} cards={[]} />)

    expect(screen.getByTestId('card-value-normal')).toBeInTheDocument()
    expect(screen.queryByTestId('card-value-upgraded')).toBeNull()
  })

  it('follows the document it is given (an edit or a save changes the numbers)', () => {
    const { rerender } = render(<CardValuePanel spec={afterimageForm} poolKinds={['Reward']} cards={[]} />)
    const edited = { ...afterimageForm, effects: [{ action: 'block', scope: 'self', amount: 6 }] }

    rerender(<CardValuePanel spec={edited} poolKinds={['Reward']} cards={[]} />)

    const normal = within(screen.getByTestId('card-value-normal'))
    expect(normal.getByText('7 / 7点')).toBeInTheDocument()
    expect(normal.getByText('+0%')).toBeInTheDocument()
    expect(normal.getByText('内訳: ブロック6 (7)')).toBeInTheDocument()
  })

  it('names the effects it cannot price and says the points only cover the rest', () => {
    const spec = {
      rarity: 1, cardType: 'Skill', cost: 1,
      effects: [
        { action: 'draw', scope: 'self', amount: 2 },
        { action: 'upgrade', scope: 'self', amount: 0, select: 'all', pile: 'hand' },
      ],
    }
    render(<CardValuePanel spec={spec} poolKinds={['Reward']} cards={[]} />)

    const normal = within(screen.getByTestId('card-value-normal'))
    expect(normal.getByText('7 / 7点')).toBeInTheDocument()
    expect(normal.getByText('内訳: 2枚引く (7)')).toBeInTheDocument()
    expect(normal.getByText('数えられた分だけ')).toBeInTheDocument()
    expect(normal.getByText('要判断: 手札を全て強化')).toBeInTheDocument()
    expect(normal.getByText(/点数に入れていません/)).toBeInTheDocument()
  })

  it('prices a curse added to a pile by looking the card up in the card list', () => {
    const spec = {
      rarity: 1, cardType: 'Attack', cost: 1,
      effects: [
        { action: 'attack', scope: 'single', side: 'enemy', amount: 9 },
        { action: 'addCard', scope: 'self', amount: 1, cardRefId: 'curse_severance', pile: 'discard' },
      ],
    }
    const cards = [{ id: 'curse_severance', name: '断絶', hasBase: true, hasOverride: false, revision: 'r', cardType: 'Curse' }]
    render(<CardValuePanel spec={spec} poolKinds={['Reward']} cards={cards} />)

    expect(screen.getByText('内訳: 単体9 (9) + カース「断絶」1枚を捨札へ (-2)')).toBeInTheDocument()
  })

  it('shows arts without a deviation', () => {
    const spec = {
      rarity: 2, cardType: 'Power', cost: 1,
      effects: [{ action: 'buff', scope: 'self', name: 'strength', amount: 1 }],
    }
    render(<CardValuePanel spec={spec} poolKinds={['Reward']} cards={[]} />)

    const normal = within(screen.getByTestId('card-value-normal'))
    expect(normal.getByText('10 / 8.8点')).toBeInTheDocument()
    expect(normal.getByText('アーツは別査定（ずれは出しません）')).toBeInTheDocument()
  })

  it('says cards outside the pools are not valued', () => {
    render(<CardValuePanel spec={afterimageForm} poolKinds={[]} cards={[]} />)

    expect(screen.getByText(/入手プールの外のカード/)).toBeInTheDocument()
    expect(screen.queryByTestId('card-value-normal')).toBeNull()
  })

  it('does not break on a half-edited effect', () => {
    const spec = { rarity: 1, cardType: 'Skill', cost: 1, effects: [{ action: 'block' }] }
    render(<CardValuePanel spec={spec} poolKinds={['Reward']} cards={[]} />)

    expect(screen.getByText('入力の途中なので、まだ査定できません。')).toBeInTheDocument()
  })
})
