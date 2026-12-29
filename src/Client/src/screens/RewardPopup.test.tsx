import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RelicCatalog } from '../api/catalog'
import type { RewardStateDto } from '../api/types'
import { TooltipHost } from '../components/Tooltip'
import { RewardPopup } from './RewardPopup'

const relicHookState = vi.hoisted(() => ({
  catalog: null as RelicCatalog | null,
  names: {} as Record<string, string>,
}))

vi.mock('../hooks/useRelicCatalog', () => ({
  useRelicCatalog: () => relicHookState,
}))

const summonMeta = vi.hoisted(() => ({
  sources: {
    jaw_worm: {
      id: 'jaw_worm', name: 'ジョウ・ワーム', imageId: 'jaw_worm', hp: 46, isEnemy: true,
      descriptionTemplate: '召喚({hp}/46)', tier: 'Normal', baseCost: 1,
    },
  },
  bonuses: {},
}))

vi.mock('../hooks/useSummonCardCatalog', () => ({
  useSummonCardCatalog: () => summonMeta,
}))

const SUMMON_CARD = 'summon.jaw_worm.r1.c1.hf'

/** 演出を最後まで早送りする（項目の数だけ押す）。 */
function fastForwardReveal() {
  for (let i = 0; i < 30; i++) {
    const skip = screen.queryByRole('button', { name: '演出を進める' })
    if (!skip) return
    fireEvent.click(skip)
  }
}

function baseReward(overrides: Partial<RewardStateDto> = {}): RewardStateDto {
  return {
    gold: 150,
    goldClaimed: false,
    potionId: null,
    potionClaimed: false,
    cardChoices: ['card_strike', 'card_bash', 'card_defend'],
    cardStatus: 'Pending',
    relicId: null,
    relicClaimed: false,
    isBossReward: false,
    rerollUsed: false,
    rerollAvailable: false,
    ...overrides,
  }
}

function baseHandlers() {
  return {
    onClaimGold: vi.fn().mockResolvedValue(undefined),
    onClaimPotion: vi.fn().mockResolvedValue(undefined),
    onPackCard: vi.fn().mockResolvedValue(undefined),
    onPickCard: vi.fn().mockResolvedValue(undefined),
    onSkipCard: vi.fn().mockResolvedValue(undefined),
    onProceed: vi.fn(),
    onClaimRelic: vi.fn().mockResolvedValue(undefined),
  }
}

describe('RewardPopup', () => {
  beforeEach(() => {
    relicHookState.catalog = null
    relicHookState.names = {}
  })

  it('候補を残して選択を切り替え、再クリックと戻るの両方で解除する', () => {
    const handlers = { ...baseHandlers(), onRerollCard: vi.fn() }
    render(<RewardPopup reward={baseReward({ rerollAvailable: true })} {...handlers} />)
    fireEvent.click(screen.getByText('カード報酬'))
    const picker = screen.getByRole('dialog', { name: 'カードを選ぶ' })
    const strike = screen.getByRole('button', { name: 'card_strike' })
    const bash = screen.getByRole('button', { name: 'card_bash' })
    const actions = () => within(picker.querySelector('.rw-picker__footer-actions')!)
      .getAllByRole('button').map(b => b.textContent)
    expect(actions()).toEqual(['リロール', '閉じる'])
    fireEvent.click(strike)
    expect(screen.getByRole('dialog', { name: 'カードを選ぶ' })).toBe(picker)
    expect(picker.querySelectorAll('.rw-picker__card')).toHaveLength(3)
    expect(picker).not.toHaveTextContent(/1 枚選択|どこに加えますか|収納すると|整理を終える/)
    expect(strike).toHaveAttribute('aria-pressed', 'true')
    expect(actions()).toEqual(['バックパックへ', '戻る', 'デッキへ'])
    for (const [name, icon] of [['バックパックへ', 'relics/big_bag'], ['デッキへ', 'system/deck']]) {
      const image = screen.getByRole('button', { name }).querySelector('img')
      expect(image).toHaveAttribute('src', `/assets/icons/${icon}.png`)
      expect(image).toHaveAttribute('alt', '')
    }
    fireEvent.click(bash)
    expect(strike).toHaveAttribute('aria-pressed', 'false')
    expect(bash).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(bash)
    expect(bash).toHaveAttribute('aria-pressed', 'false')
    expect(actions()).toEqual(['リロール', '閉じる'])
    fireEvent.click(strike)
    fireEvent.click(screen.getByText('戻る'))
    expect(strike).toHaveAttribute('aria-pressed', 'false')
    expect(actions()).toEqual(['リロール', '閉じる'])
    for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled()
  })

  it('受け取り失敗時は選択を残し、別のカードに変えるとエラーを消す', async () => {
    const handlers = baseHandlers()
    handlers.onPickCard.mockRejectedValueOnce(new Error())
    render(<RewardPopup reward={baseReward()} {...handlers} />)
    fireEvent.click(screen.getByText('カード報酬'))
    fireEvent.click(screen.getByText('card_strike'))
    fireEvent.click(screen.getByText('デッキへ'))
    expect(screen.getByText('戻る')).toBeDisabled()
    expect(await screen.findByRole('alert')).toHaveTextContent('報酬を受け取れませんでした')
    expect(screen.getByRole('button', { name: 'card_strike' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByText('card_bash'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('カードの行き先を戻してからバックパックを選べる', async () => {
    const handlers = baseHandlers()
    render(<RewardPopup reward={baseReward()} {...handlers} />)
    fireEvent.click(screen.getByText('カード報酬'))
    fireEvent.click(screen.getByText('card_strike'))
    fireEvent.click(screen.getByText('戻る'))
    fireEvent.click(screen.getByText('card_bash'))
    fireEvent.click(screen.getByText('バックパックへ'))
    await waitFor(() => expect(screen.getByText('閉じる')).toBeEnabled())
    expect(handlers.onPackCard).toHaveBeenCalledWith('card_bash')
    expect(screen.getByRole('button', { name: 'card_bash' })).toHaveAttribute('aria-pressed', 'false')
    expect(handlers.onPickCard).not.toHaveBeenCalled()
  })

  it('進む is always enabled and invokes onProceed even with nothing claimed', () => {
    const handlers = baseHandlers()
    render(
      <RewardPopup
        reward={baseReward()}
        {...handlers}
      />,
    )
    const proceed = screen.getByText('閉じる') as HTMLButtonElement
    expect(proceed.disabled).toBe(false)
    fireEvent.click(proceed)
    expect(handlers.onProceed).toHaveBeenCalledTimes(1)
  })

  it('進む remains enabled when card reward is still Pending', () => {
    const handlers = baseHandlers()
    const reward = baseReward({ goldClaimed: true, cardStatus: 'Pending' })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    expect((screen.getByText('閉じる') as HTMLButtonElement).disabled).toBe(false)
  })

  it('allows reopening the card chooser after Skip to reclaim a card', async () => {
    const handlers = baseHandlers()
    const reward = baseReward({ goldClaimed: true, cardStatus: 'Skipped' })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    // Card button is still enabled (not Claimed) and keeps the ✨ glyph.
    const cardBtn = screen.getByText('カード報酬') as HTMLButtonElement
    expect(cardBtn.disabled).toBe(false)
    fireEvent.click(cardBtn)
    fireEvent.click(screen.getByText('card_strike'))
    fireEvent.click(screen.getByText('デッキへ'))
    await waitFor(() =>
      expect(handlers.onPickCard).toHaveBeenCalledWith('card_strike'),
    )
  })

  it('switches to card view and returns after picking a card', async () => {
    const handlers = baseHandlers()
    const reward = baseReward({ goldClaimed: true })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    expect(screen.getByText('カードを選ぶ')).toBeDefined()
    fireEvent.click(screen.getByText('card_strike'))
    fireEvent.click(screen.getByText('デッキへ'))
    await waitFor(() => {
      expect(handlers.onPickCard).toHaveBeenCalledWith('card_strike')
      expect(screen.queryByText('カードを選ぶ')).toBeNull()
    })
  })

  it('relic ボタンは relicId が設定されているとき表示される', () => {
    const handlers = baseHandlers()
    const reward = baseReward({ relicId: 'coin_purse', relicClaimed: false })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    // 名前解決はカタログ未ロードで raw id にフォールバックする
    expect(screen.getByText(/レリック: coin_purse/)).toBeDefined()
  })

  it('relic ボタンをクリックすると onClaimRelic が呼ばれる', async () => {
    const handlers = baseHandlers()
    const reward = baseReward({ relicId: 'coin_purse', relicClaimed: false })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    fireEvent.click(screen.getByText(/レリック: coin_purse/))
    await waitFor(() => expect(handlers.onClaimRelic).toHaveBeenCalledTimes(1))
  })

  it('報酬受取中は二重送信と他の操作を防ぐ', async () => {
    let finish!: () => void
    const handlers = baseHandlers()
    handlers.onClaimGold.mockImplementation(() => new Promise<void>(resolve => { finish = resolve }))
    render(
      <RewardPopup reward={baseReward()} {...handlers} />,
    )
    const gold = screen.getByRole('button', { name: /150 ゴールド/ })
    fireEvent.click(gold)
    fireEvent.click(gold)
    expect(handlers.onClaimGold).toHaveBeenCalledTimes(1)
    expect(screen.getByText('報酬を受け取っています…')).toBeInTheDocument()
    expect(screen.getByText('閉じる')).toBeDisabled()
    finish()
    await waitFor(() => expect(screen.queryByText('報酬を受け取っています…')).toBeNull())
    expect(screen.queryByText('受け取りました')).toBeNull()
  })

  it('relic 行の hover で TopBar と共通の名称・レア度・効果説明を表示する', () => {
    relicHookState.catalog = {
      coin_purse: {
        id: 'coin_purse',
        name: 'コインの巾着',
        description: '効果とフレーバーを結合した互換テキスト',
        effectText: '入手時、200ゴールドを得る。',
        flavor: '旅人が落とした古い巾着。',
        rarity: 'Epic',
      },
    }
    relicHookState.names = { coin_purse: 'コインの巾着' }
    const handlers = baseHandlers()

    render(
      <TooltipHost>
        <RewardPopup
          reward={baseReward({ relicId: 'coin_purse', relicClaimed: false })}
          {...handlers}
        />
      </TooltipHost>,
    )

    const relicButton = screen.getByRole('button', { name: /レリック: コインの巾着/ })
    fireEvent.mouseEnter(relicButton, { clientX: 120, clientY: 100 })

    const tooltip = screen.getByRole('tooltip')
    expect(within(tooltip).getByText('コインの巾着')).toBeInTheDocument()
    expect(within(tooltip).getByText('EPIC')).toBeInTheDocument()
    expect(within(tooltip).getByText('入手時、200ゴールドを得る。')).toBeInTheDocument()
    expect(within(tooltip).getByText('旅人が落とした古い巾着。')).toBeInTheDocument()
    expect(within(tooltip).queryByText('効果とフレーバーを結合した互換テキスト')).toBeNull()

    fireEvent.mouseLeave(relicButton)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('relic 行はキーボードフォーカスでも説明を表示して関連付ける', () => {
    relicHookState.catalog = {
      coin_purse: {
        id: 'coin_purse',
        name: 'コインの巾着',
        description: '入手時、200ゴールドを得る。',
        effectText: '入手時、200ゴールドを得る。',
        flavor: '',
        rarity: 'Common',
      },
    }
    relicHookState.names = { coin_purse: 'コインの巾着' }

    render(
      <TooltipHost>
        <RewardPopup
          reward={baseReward({ relicId: 'coin_purse', relicClaimed: false })}
          {...baseHandlers()}
        />
      </TooltipHost>,
    )

    const relicButton = screen.getByRole('button', { name: /レリック: コインの巾着/ })
    fireEvent.focus(relicButton)
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.id).not.toBe('')
    expect(relicButton).toHaveAttribute('aria-describedby', tooltip.id)
    expect(within(tooltip).getByText('入手時、200ゴールドを得る。')).toBeInTheDocument()

    fireEvent.blur(relicButton)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('effectText が空の relic は flavor を説明欄へ重複表示しない', () => {
    relicHookState.catalog = {
      bell_earring: {
        id: 'bell_earring',
        name: 'べるイヤリング',
        description: '揺れるたびに澄んだ音色を響かせる。',
        effectText: '',
        flavor: '揺れるたびに澄んだ音色を響かせる。',
        rarity: 'Common',
      },
    }
    relicHookState.names = { bell_earring: 'べるイヤリング' }

    render(
      <TooltipHost>
        <RewardPopup
          reward={baseReward({ relicId: 'bell_earring', relicClaimed: false })}
          {...baseHandlers()}
        />
      </TooltipHost>,
    )

    const relicButton = screen.getByRole('button', { name: /レリック: べるイヤリング/ })
    fireEvent.mouseEnter(relicButton, { clientX: 120, clientY: 100 })
    const tooltip = screen.getByRole('tooltip')
    expect(within(tooltip).getAllByText('揺れるたびに澄んだ音色を響かせる。')).toHaveLength(1)
    expect(within(tooltip).getByText('—')).toBeInTheDocument()
  })

  it('relic は relicId が null のときは表示されない', () => {
    const handlers = baseHandlers()
    render(
      <RewardPopup
        reward={baseReward()}
        {...handlers}
      />,
    )
    expect(screen.queryByText(/レリック:/)).toBeNull()
  })

  it('relic は relicClaimed = true のときボタンが disabled', () => {
    const handlers = baseHandlers()
    const reward = baseReward({ relicId: 'coin_purse', relicClaimed: true })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    const btn = screen.getByText(/レリック: coin_purse/).closest('button') as HTMLButtonElement
    expect(btn.disabled).toBe(true)
  })

  it('gold が 0 のときは Gold 行が表示されない', () => {
    const handlers = baseHandlers()
    render(
      <RewardPopup
        reward={baseReward({ gold: 0 })}
        {...handlers}
      />,
    )
    expect(screen.queryByText((_, el) => /0\s*ゴールド/.test(el?.textContent ?? ''))).toBeNull()
  })

  it('proceed button shows "次の層へ" when reward.isBossReward is true', () => {
    const handlers = baseHandlers()
    const reward = baseReward({ isBossReward: true })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    expect(screen.getByText('次の層へ')).toBeDefined()
    expect(screen.queryByText('閉じる')).toBeNull()
  })

  it('proceed button shows "進む" when reward.isBossReward is false', () => {
    const handlers = baseHandlers()
    const reward = baseReward({ isBossReward: false })
    render(
      <RewardPopup
        reward={reward}
        {...handlers}
      />,
    )
    expect(screen.getByText('閉じる')).toBeDefined()
    expect(screen.queryByText('次の層へ')).toBeNull()
  })

  it('card view shows only 閉じる button (no 戻る) when cardStatus is Pending', () => {
    const handlers = baseHandlers()
    render(
      <RewardPopup
        reward={baseReward({ goldClaimed: true })}
        {...handlers}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    expect(screen.getByText('閉じる')).toBeDefined()
    expect(screen.queryByText('戻る')).toBeNull()
  })

  it('clicking 閉じる when Pending calls onSkipCard then closes card view', async () => {
    const handlers = baseHandlers()
    render(
      <RewardPopup
        reward={baseReward({ goldClaimed: true })}
        {...handlers}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    fireEvent.click(screen.getByText('閉じる'))
    await waitFor(() => expect(handlers.onSkipCard).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByText('カードを選ぶ')).toBeNull())
  })

  it('card view shows 閉じる (not 戻る) when reopened after Skipped and does not re-call onSkipCard', async () => {
    // Regression: After Skip, reopening the card view must render "閉じる"
    // and clicking it must not hit the server again (server rejects SkipCard
    // when the reward is not Pending).
    const handlers = baseHandlers()
    render(
      <RewardPopup
        reward={baseReward({ goldClaimed: true, cardStatus: 'Skipped' })}
        {...handlers}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    expect(screen.getByText('閉じる')).toBeDefined()
    expect(screen.queryByText('戻る')).toBeNull()
    fireEvent.click(screen.getByText('閉じる'))
    // onSkipCard は呼ばれてはならない（サーバ側 SkipCard は Pending 以外で 409）
    await waitFor(() => expect(screen.queryByText('カードを選ぶ')).toBeNull())
    expect(handlers.onSkipCard).not.toHaveBeenCalled()
  })

  // ── Reroll テスト (Phase 10.6.B T7) ─────────────────────────────────

  it('リロールボタンは rerollAvailable=true && !rerollUsed のとき card view に表示される', () => {
    const handlers = baseHandlers()
    const onRerollCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ rerollAvailable: true, rerollUsed: false })}
        {...handlers}
        onRerollCard={onRerollCard}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    expect(screen.getByText('リロール')).toBeDefined()
  })

  it('リロールボタンは rerollAvailable=false のとき表示されない', () => {
    const handlers = baseHandlers()
    const onRerollCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ rerollAvailable: false, rerollUsed: false })}
        {...handlers}
        onRerollCard={onRerollCard}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    expect(screen.queryByText('リロール')).toBeNull()
  })

  it('リロールボタンは rerollUsed=true のとき表示されない', () => {
    const handlers = baseHandlers()
    const onRerollCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ rerollAvailable: true, rerollUsed: true })}
        {...handlers}
        onRerollCard={onRerollCard}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    expect(screen.queryByText('リロール')).toBeNull()
  })

  it('リロールボタンをクリックすると onRerollCard が呼ばれる', async () => {
    const handlers = baseHandlers()
    const onRerollCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ rerollAvailable: true, rerollUsed: false })}
        {...handlers}
        onRerollCard={onRerollCard}
      />,
    )
    fireEvent.click(screen.getByText('カード報酬'))
    fireEvent.click(screen.getByText('リロール'))
    await waitFor(() => expect(onRerollCard).toHaveBeenCalledTimes(1))
  })

  it('リロールボタンは cardStatus=Skipped のとき表示されない (resolved 扱い)', () => {
    const handlers = baseHandlers()
    const onRerollCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({
          rerollAvailable: true,
          rerollUsed: false,
          cardStatus: 'Skipped',
        })}
        {...handlers}
        onRerollCard={onRerollCard}
      />,
    )
    // Skipped 状態では cardView に入れないが、念のためボタン非表示確認
    expect(screen.queryByText('リロール')).toBeNull()
  })

  it('reward potion row shows the same tooltip surface as the top-bar potion', () => {
    const handlers = baseHandlers()
    const { container } = render(
      <TooltipHost>
        <RewardPopup
          reward={baseReward({ potionId: 'health_potion', potionClaimed: false })}
          {...handlers}
        />
      </TooltipHost>,
    )
    const row = container.querySelector('.rw-row--potion') as HTMLElement
    expect(row).not.toBeNull()
    fireEvent.mouseEnter(row, { clientX: 120, clientY: 100 })
    const tooltip = screen.getByRole('tooltip')
    expect(within(tooltip).getByText('health_potion')).toBeInTheDocument()
    expect(within(tooltip).getByText('消耗品の効果情報はありません。')).toBeInTheDocument()
    fireEvent.mouseLeave(row)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('ボスの報酬では「帰還する」を選べて、確かめた後に帰る', async () => {
    const handlers = baseHandlers()
    const onReturnHome = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ isBossReward: true })}
        {...handlers}
        onReturnHome={onReturnHome}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '帰還する' }))
    // 押しただけでは帰らない（ランが終わるので、確かめる）。
    expect(onReturnHome).not.toHaveBeenCalled()
    const confirm = screen.getByRole('alertdialog', { name: '帰還の確認' })
    expect(within(confirm).getByText(/サモンカードは持ち帰れます/)).toBeInTheDocument()
    fireEvent.click(within(confirm).getByRole('button', { name: '帰還する' }))
    await waitFor(() => expect(onReturnHome).toHaveBeenCalledTimes(1))
    expect(handlers.onProceed).not.toHaveBeenCalled()
  })

  it('a dropped summon card is listed without saying what it is, and is shown instead of taken', () => {
    const handlers = baseHandlers()
    const onClaimSummonCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ summonCardId: SUMMON_CARD, summonCardClaimed: false })}
        {...handlers}
        onClaimSummonCard={onClaimSummonCard}
      />,
    )

    const row = screen.getByRole('button', { name: 'サモンカードを表示' })
    expect(row).toHaveTextContent(/^サモンカード$/)
    expect(screen.queryByText(/ジョウ・ワーム/)).toBeNull()
    // カード報酬と同じ絵ではなく、サモンカード用のアイコン。中身が決まる前は、レアリティの色も付かない。
    expect(row.querySelector('[data-icon="summon-card"]')).not.toBeNull()
    expect(row.querySelector('img')).toBeNull()
    expect(row.closest('li')!.hasAttribute('data-rarity')).toBe(false)

    fireEvent.click(row)

    expect(screen.getByRole('dialog', { name: 'サモンカード' })).toBeInTheDocument()
    // 演出の窓は報酬の窓の中に入れ子にしない（中に入れると、報酬の窓の大きさに押し込められる）。
    expect(screen.queryByRole('dialog', { name: '報酬' })).toBeNull()
    expect(onClaimSummonCard).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: '入手する' })).toBeNull()
  })

  it('the summon card is taken only when the player chooses to after the reveal', async () => {
    const handlers = baseHandlers()
    const onClaimSummonCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ summonCardId: SUMMON_CARD, summonCardClaimed: false })}
        {...handlers}
        onClaimSummonCard={onClaimSummonCard}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'サモンカードを表示' }))
    fastForwardReveal()
    expect(onClaimSummonCard).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '入手する' }))

    await waitFor(() => expect(onClaimSummonCard).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'サモンカード' })).toBeNull())
  })

  it('passing on the summon card leaves it in the list, now named, and it can be shown again without the reveal', () => {
    const handlers = baseHandlers()
    const onClaimSummonCard = vi.fn().mockResolvedValue(undefined)
    render(
      <RewardPopup
        reward={baseReward({ summonCardId: SUMMON_CARD, summonCardClaimed: false })}
        {...handlers}
        onClaimSummonCard={onClaimSummonCard}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'サモンカードを表示' }))
    fastForwardReveal()
    fireEvent.click(screen.getByRole('button', { name: '見送る' }))

    expect(screen.queryByRole('dialog', { name: 'サモンカード' })).toBeNull()
    expect(onClaimSummonCard).not.toHaveBeenCalled()
    const row = screen.getByRole('button', { name: 'サモンカードを表示' })
    expect(row).toHaveTextContent('ジョウ・ワーム')
    // 中身が決まった後は、レアリティの色になる。
    expect(row.closest('li')!.getAttribute('data-rarity')).toBe('c')

    fireEvent.click(row)
    expect(screen.queryByRole('button', { name: '演出を進める' })).toBeNull()
    expect(screen.getByRole('button', { name: '入手する' })).toBeEnabled()
  })

  it('back from the reveal, the card preview waits until the pointer is brought onto the row anew', () => {
    const handlers = baseHandlers()
    render(
      <TooltipHost>
        <RewardPopup
          reward={baseReward({ summonCardId: SUMMON_CARD, summonCardClaimed: false })}
          {...handlers}
          onClaimSummonCard={vi.fn().mockResolvedValue(undefined)}
        />
      </TooltipHost>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'サモンカードを表示' }))
    fastForwardReveal()
    fireEvent.click(screen.getByRole('button', { name: '見送る' }))
    const row = screen.getByRole('button', { name: 'サモンカードを表示' })

    // 戻った時、たまたまカーソルの下に行があっても（ブラウザが「乗った」と知らせても）出さない。行の上で動かしても出さない。
    fireEvent.mouseEnter(row, { clientX: 120, clientY: 100 })
    fireEvent.mouseMove(row, { clientX: 124, clientY: 100 })
    expect(screen.queryByRole('tooltip')).toBeNull()

    // 行の外へ出てから、改めて合わせると出る。
    fireEvent.mouseLeave(row)
    fireEvent.mouseMove(document.body, { clientX: 10, clientY: 10 })
    fireEvent.mouseEnter(row, { clientX: 120, clientY: 100 })
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
  })

  it('帰還の確認は「やめる」で閉じる。ボスの報酬でなければ「帰還する」は出ない', () => {
    const handlers = baseHandlers()
    const onReturnHome = vi.fn().mockResolvedValue(undefined)
    const { rerender } = render(
      <RewardPopup
        reward={baseReward({ isBossReward: true })}
        {...handlers}
        onReturnHome={onReturnHome}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '帰還する' }))
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onReturnHome).not.toHaveBeenCalled()

    rerender(
      <RewardPopup
        reward={baseReward({ isBossReward: false })}
        {...handlers}
        onReturnHome={onReturnHome}
      />,
    )
    expect(screen.queryByRole('button', { name: '帰還する' })).toBeNull()
  })
})
