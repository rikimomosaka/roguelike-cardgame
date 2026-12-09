import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FinisherRecordDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleComboControls, ComboGauge } from '../BattleScreen'

vi.mock('../../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ catalog: null, names: {} }),
}))

vi.mock('../../hooks/useUnitCatalog', () => ({
  useUnitCatalog: () => ({ catalog: null, names: {} }),
}))

const baseProps = {
  count: 2,
  maxComboThisTurn: 4,
  lastPlayedOrigCost: 1,
  nextCardComboFreePass: false,
  comboGauge: 7,
  tacticalDisabled: false,
  ultimateDisabled: true,
  onUseTactical: vi.fn(),
  onUseUltimate: vi.fn(),
}

const finisherRecord: FinisherRecordDto = {
  afterimageStacks: 1,
  savedByFinisher: true,
  isPlannedAfterimageIntentAvailable: true,
  plannedAfterimageIntent: null,
  cards: [{
    playSequence: 1,
    card: {
      cardInstanceId: 'saved-attack',
      definitionId: 'saved-attack',
      displayName: '保存攻撃',
      cardType: 'Attack',
      rarity: 'Common',
      isUpgraded: false,
      originalCost: 1,
      currentCost: 1,
      paidCost: 1,
      description: '敵単体に6アタック。',
      costChanges: [],
      poolClass: 'Striker',
    },
  }],
}

describe('combo display stages', () => {
  it('gets flashier with every combo up to 5, which is the top stage', () => {
    const stageOf = (count: number) => {
      const { container, unmount } = render(
        <TooltipHost>
          <BattleComboControls {...baseProps} count={count} maxComboThisTurn={count} />
        </TooltipHost>,
      )
      const stage = container.querySelector('.battle__combo')!.getAttribute('data-combo-stage')
      unmount()
      return stage
    }
    expect([0, 1, 2, 3, 4, 5, 6, 12].map(stageOf)).toEqual(['0', '1', '2', '3', '4', '5', '5', '5'])
  })
})

describe('ComboGauge', () => {
  it('shows the segments a skill would spend: the last filled ones, only when the gauge can pay', () => {
    const previewed = (container: HTMLElement) =>
      Array.from(container.querySelectorAll('.combo-gauge__segment'))
        .map((segment, index) => segment.classList.contains('is-spend-preview') ? index : -1)
        .filter(index => index >= 0)
    const { container, rerender } = render(<ComboGauge value={7} />)
    expect(previewed(container)).toEqual([])
    rerender(<ComboGauge value={7} spendPreview={3} />)
    expect(previewed(container)).toEqual([4, 5, 6])
    // 足りない時は出さない（払えないので）。
    rerender(<ComboGauge value={2} spendPreview={3} />)
    expect(previewed(container)).toEqual([])
    // 目印は付けない。
    expect(container.querySelector('.is-mark')).toBeNull()
  })

  it('previews the spend while the pointer or the focus is on a skill, and clears it after', () => {
    const { container } = render(
      <TooltipHost>
        <BattleComboControls {...baseProps} comboGauge={7} />
      </TooltipHost>,
    )
    const count = () => container.querySelectorAll('.combo-gauge__segment.is-spend-preview').length
    const tactical = container.querySelector<HTMLElement>('[data-combo-skill="tactical"]')!
    const ultimate = container.querySelector<HTMLElement>('[data-combo-skill="ultimate"]')!
    expect(count()).toBe(0)
    fireEvent.pointerEnter(tactical)
    expect(count()).toBe(3)
    fireEvent.pointerLeave(tactical)
    expect(count()).toBe(0)
    fireEvent.focus(ultimate)
    expect(count()).toBe(6)
    fireEvent.blur(ultimate)
    expect(count()).toBe(0)
  })

  it('shows that the gauge is full', () => {
    const { container, rerender } = render(<ComboGauge value={9} />)
    expect(container.querySelector('.combo-gauge')).not.toHaveClass('is-full')
    rerender(<ComboGauge value={10} />)
    expect(container.querySelector('.combo-gauge')).toHaveClass('is-full')
  })

  it('exposes one meter and hides all ten visual segments from accessibility', () => {
    const { container } = render(<ComboGauge value={7} />)

    const meter = screen.getByRole('meter', { name: 'ゲージ 7/10' })
    expect(meter).toHaveAttribute('aria-valuenow', '7')
    const segments = container.querySelectorAll('.combo-gauge__segment')
    expect(segments).toHaveLength(10)
    expect(container.querySelectorAll('.combo-gauge__segment.is-filled')).toHaveLength(7)
    for (const segment of segments) expect(segment).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.combo-gauge__value')).toHaveTextContent('7/10')
  })

  it('lights the gained segments and floats +N when the gauge rises', () => {
    const { container, rerender } = render(<ComboGauge value={2} />)
    expect(container.querySelector('.combo-gauge__delta')).toBeNull()

    rerender(<ComboGauge value={4} />)
    expect(container.querySelector('.combo-gauge')).toHaveClass('is-gaining')
    expect(container.querySelectorAll('.combo-gauge__segment.is-gained')).toHaveLength(2)
    expect(container.querySelector('.combo-gauge__delta--gain')).toHaveTextContent('+2')
  })

  it('flashes the spent segments before they empty and floats −N when the gauge is spent', () => {
    const { container, rerender } = render(<ComboGauge value={7} />)
    rerender(<ComboGauge value={4} />)

    expect(container.querySelector('.combo-gauge')).toHaveClass('is-spending')
    const drained = container.querySelectorAll('.combo-gauge__segment.is-drained')
    expect(drained).toHaveLength(3)
    for (const segment of drained) expect(segment).not.toHaveClass('is-filled')
    expect(container.querySelector('.combo-gauge__delta--spend')).toHaveTextContent('−3')
  })

  it('clamps the accessible and visual value to the gauge maximum', () => {
    const { container } = render(<ComboGauge value={15} />)
    expect(screen.getByRole('meter', { name: 'ゲージ 10/10' })).toBeInTheDocument()
    expect(container.querySelectorAll('.combo-gauge__segment.is-filled')).toHaveLength(10)
  })

  it('shows the combo gauge explanation and current value on a separate line', () => {
    render(
      <TooltipHost>
        <ComboGauge value={7} />
      </TooltipHost>,
    )
    fireEvent.focus(screen.getByRole('meter', { name: 'ゲージ 7/10' }))
    const tooltip = screen.getByRole('tooltip')
    expect(within(tooltip).getByText('ゲージ')).toBeInTheDocument()
    expect(within(tooltip).getByText('(現在7/10)')).toBeInTheDocument()
    expect(within(tooltip).getByText(/最大コンボを更新するたび/)).toBeInTheDocument()
  })
})

describe('BattleComboControls', () => {
  it('always shows a play history button and highlights it while afterimage cards are saved', () => {
    const onOpenFinisherRecord = vi.fn()
    const { rerender } = render(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          finisherRecord={finisherRecord}
          playHistoryCount={3}
          onOpenFinisherRecord={onOpenFinisherRecord}
        />
      </TooltipHost>,
    )

    const button = screen.getByRole('button', {
      name: 'このターンのプレイ履歴を表示（3枚、残光保存1枚）',
    })
    expect(button).toHaveTextContent('プレイ履歴 3残光 1')
    expect(button).toHaveClass('is-afterimage-saved')
    fireEvent.click(button)
    expect(onOpenFinisherRecord).toHaveBeenCalledOnce()

    rerender(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          finisherRecord={null}
          playHistoryCount={2}
          onOpenFinisherRecord={onOpenFinisherRecord}
        />
      </TooltipHost>,
    )
    const plain = screen.getByRole('button', { name: 'このターンのプレイ履歴を表示（2枚）' })
    expect(plain).not.toHaveClass('is-afterimage-saved')

    // 終撃なしの「最後のアタック」保存では「残光 N」を出さない。
    rerender(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          finisherRecord={{ ...finisherRecord, savedByFinisher: false }}
          playHistoryCount={2}
          onOpenFinisherRecord={onOpenFinisherRecord}
        />
      </TooltipHost>,
    )
    const ordinary = screen.getByRole('button', { name: 'このターンのプレイ履歴を表示（2枚）' })
    expect(ordinary).not.toHaveClass('is-afterimage-saved')
    expect(ordinary).not.toHaveTextContent('残光')
  })

  it('renders tactical, center combo column, and ultimate in that DOM order', () => {
    const { container } = render(
      <TooltipHost>
        <BattleComboControls {...baseProps} />
      </TooltipHost>,
    )

    const controls = container.querySelector('.battle__combo-controls')!
    expect(controls.children[0]).toHaveAttribute('data-combo-skill', 'tactical')
    expect(controls.children[1]).toHaveClass('battle__combo-column')
    expect(controls.children[2]).toHaveAttribute('data-combo-skill', 'ultimate')
    // ボタンの字は「戦技」「奥義」だけ。消費は数だけのバッジ（「消費」の字は出さない）。
    const tacticalButton = within(controls.children[0] as HTMLElement).getByRole('button')
    const ultimateButton = within(controls.children[2] as HTMLElement).getByRole('button')
    expect(tacticalButton.querySelector('.combo-skill-button__name')).toHaveTextContent(/^戦技$/)
    expect(tacticalButton.querySelector('.combo-skill-button__cost--gauge')).toHaveTextContent(/^3$/)
    expect(ultimateButton.querySelector('.combo-skill-button__name')).toHaveTextContent(/^奥義$/)
    expect(ultimateButton.querySelector('.combo-skill-button__cost--gauge')).toHaveTextContent(/^6$/)
    expect(tacticalButton).not.toHaveTextContent('消費')
    expect(ultimateButton).not.toHaveTextContent('消費')
    const center = controls.children[1]
    expect(center.children[0]).toHaveClass('battle__combo')
    expect(center.children[1]).toHaveClass('combo-gauge')
  })

  it('keeps a disabled tactical skill wrapper focusable and shows its exact tooltip', () => {
    const { container } = render(
      <TooltipHost>
        <BattleComboControls {...baseProps} tacticalDisabled />
      </TooltipHost>,
    )

    const wrapper = container.querySelector<HTMLElement>('[data-combo-skill="tactical"]')!
    const button = within(wrapper).getByRole('button')
    expect(button).toBeDisabled()
    expect(wrapper).toHaveAttribute('tabindex', '0')

    fireEvent.focus(wrapper)
    const tooltip = screen.getByRole('tooltip')
    expect(within(tooltip).getByText('戦技')).toBeInTheDocument()
    expect(within(tooltip).getByText('(ゲージ3消費)')).toBeInTheDocument()
    expect(within(tooltip).getByText(
      'ターン中1度だけ使用可能(0/1)。',
    )).toBeInTheDocument()
  })

  it('shows the exact ultimate tooltip while disabled for an empty hand', () => {
    const { container } = render(
      <TooltipHost>
        <BattleComboControls {...baseProps} ultimateDisabled />
      </TooltipHost>,
    )

    const wrapper = container.querySelector<HTMLElement>('[data-combo-skill="ultimate"]')!
    fireEvent.focus(wrapper)
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveTextContent('ターン中1度だけ使用可能(0/1)。')
    expect(tooltip).toHaveTextContent('3枚引く。')
    expect(tooltip).toHaveTextContent('自身に節制3を付与。')
  })

  it('uses the configured skill name, usage limit, generated effect text, and status references', () => {
    render(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          tacticalSkill={{
            name: '拡散の構え',
            energyCost: 0,
            comboGaugeCost: 3,
            oncePerTurn: true,
            description: '自身に[S:strength][N:1]を付与。自身に[S:omnistrike][N:1]を付与。',
          }}
        />
      </TooltipHost>,
    )

    const tactical = screen.getByRole('button', { name: '戦技：拡散の構え（ゲージ3消費）' })
    expect(tactical).toHaveTextContent(/^戦技3$/)
    expect(tactical).not.toHaveTextContent('拡散の構え')
    expect(tactical.querySelector('.combo-skill-button__title')).toBeNull()
    expect(tactical.querySelector('.combo-skill-button__reason')).toBeNull()
    fireEvent.focus(tactical)
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveTextContent('戦技：拡散の構え')
    expect(tooltip).toHaveTextContent('(ゲージ3消費)')
    expect(tooltip).toHaveTextContent('ターン中1度だけ使用可能(0/1)。')
    expect(tooltip).toHaveTextContent('自身に')
    expect(tooltip).toHaveTextContent('攻勢')
    expect(tooltip).toHaveTextContent('アタックで与えるダメージがX増加する。')
    expect(tooltip).toHaveTextContent('拡散')
  })

  it('replaces a legacy catalog usage header with exactly one live counter', () => {
    const { container } = render(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          tacticalSkill={{
            name: '旧形式の戦技',
            comboGaugeCost: 3,
            energyCost: 0,
            oncePerTurn: true,
            usesPerTurn: 1,
            description: 'ターン中1度だけ使用可能(0/1)。\n自身に攻勢1を付与。',
          }}
          tacticalUsesThisTurn={1}
        />
      </TooltipHost>,
    )

    fireEvent.focus(container.querySelector<HTMLElement>('[data-combo-skill="tactical"]')!)
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.textContent?.match(/ターン中1度だけ使用可能\(1\/1\)。/g)).toHaveLength(1)
    expect(tooltip).not.toHaveTextContent('ターン中1度だけ使用可能(0/1)。')
    expect(tooltip).toHaveTextContent('自身に攻勢1を付与。')
  })

  it('keeps dual energy and gauge costs compact while explaining both in the tooltip', () => {
    render(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          tacticalSkill={{
            name: '複合戦技',
            comboGaugeCost: 3,
            energyCost: 2,
            oncePerTurn: false,
            description: '敵単体に攻撃。',
          }}
        />
      </TooltipHost>,
    )

    const tactical = screen.getByRole('button', {
      name: '戦技：複合戦技（エナジー2 / ゲージ3消費）',
    })
    // エナジーも使う時は、エナジーのバッジとゲージのバッジを別々に出す。
    expect(tactical.querySelector('.combo-skill-button__cost--energy')).toHaveTextContent(/^2$/)
    expect(tactical.querySelector('.combo-skill-button__cost--gauge')).toHaveTextContent(/^3$/)
    expect(tactical).not.toHaveTextContent('消費')
    expect(tactical).not.toHaveTextContent('複合戦技')
    fireEvent.focus(tactical)
    expect(screen.getByRole('tooltip')).toHaveTextContent('(エナジー2 / ゲージ3消費)')
  })

  it('invokes only enabled skill controls', () => {
    const onUseTactical = vi.fn()
    const onUseUltimate = vi.fn()
    render(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          tacticalDisabled={false}
          ultimateDisabled
          onUseTactical={onUseTactical}
          onUseUltimate={onUseUltimate}
        />
      </TooltipHost>,
    )

    fireEvent.click(screen.getByRole('button', { name: '戦技（ゲージ3消費）' }))
    fireEvent.click(screen.getByRole('button', { name: '奥義（ゲージ6消費）' }))
    expect(onUseTactical).toHaveBeenCalledTimes(1)
    expect(onUseUltimate).not.toHaveBeenCalled()
  })

  it('renders absent participant skills as explicit disabled placeholders', () => {
    render(
      <TooltipHost>
        <BattleComboControls
          {...baseProps}
          tacticalUnconfigured
          ultimateUnconfigured
        />
      </TooltipHost>,
    )

    expect(screen.getByRole('button', { name: '戦技（未設定）' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '奥義（未設定）' })).toBeDisabled()
    fireEvent.focus(screen.getByRole('button', { name: '戦技（未設定）' }).parentElement!)
    expect(screen.getByRole('tooltip')).toHaveTextContent('このキャラクターには設定されていません。')
  })
})
