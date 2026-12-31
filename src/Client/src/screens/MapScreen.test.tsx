import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountProvider } from '../context/AccountContext'
import type { BattlePlaceholderStateDto, CardInstanceDto, EventInstanceDto, RewardStateDto, RunSnapshotDto } from '../api/types'
import { MERCHANT_LINES } from '../presentation/merchantLines'
import { MapScreen } from './MapScreen'

// BattleScreen は本番 API (Catalog 等) を叩くので、MapScreen 単体テストでは
// プレースホルダにモックして「フルスクリーン置換が起きる」ことだけ確認する。
// battleStub.reportLoaded を立てると、戦闘を読み込めた（state が届いた）ことを親へ知らせる。
const battleStub = vi.hoisted(() => ({ reportLoaded: false }))
vi.mock('./BattleScreen', async () => {
  const { useEffect } = await import('react')
  return {
    BattleScreen: ({ accountId, onBattleStateChange }: {
      accountId: string
      onBattleStateChange?: (state: unknown) => void
    }) => {
      useEffect(() => {
        if (battleStub.reportLoaded) {
          onBattleStateChange?.({ allies: [], backpack: { width: 3, height: 3, items: [] }, ownedRelicIds: [] })
        }
      }, [onBattleStateChange])
      return <div data-testid="battle-screen-stub">battle:{accountId}</div>
    },
  }
})

function sampleSnapshot(
  overrides: Partial<RunSnapshotDto['run']> = {},
): RunSnapshotDto {
  return {
    run: {
      schemaVersion: 3,
      currentAct: 1,
      currentNodeId: 0,
      visitedNodeIds: [0],
      unknownResolutions: {},
      characterId: 'ironclad',
      currentHp: 80, maxHp: 80, gold: 1000,
      deck: [] as CardInstanceDto[], relics: [], backpack: { width: 3, height: 3, items: [] },
      activeBattle: null,
      activeReward: null,
      activeMerchant: null,
      activeEvent: null,
      activeRestPending: false,
      activeRestCompleted: false,
      playSeconds: 0,
      savedAtUtc: '2026-04-21T00:00:00Z',
      progress: 'InProgress',
      activeActStartRelicChoice: null,
      ...overrides,
    },
    map: {
      startNodeId: 0,
      bossNodeId: 2,
      nodes: [
        { id: 0, row: 0, column: 2, kind: 'Start', outgoingNodeIds: [1] },
        { id: 1, row: 1, column: 2, kind: 'Enemy', outgoingNodeIds: [2] },
        { id: 2, row: 16, column: 2, kind: 'Boss', outgoingNodeIds: [] },
      ],
    },
  }
}

function sampleBattle(): BattlePlaceholderStateDto {
  return {
    encounterId: 'enc_w_jaw_worm',
    outcome: 'Pending',
    enemies: [
      {
        enemyDefinitionId: 'jaw_worm',
        name: 'Jaw Worm',
        imageId: 'jaw_worm',
        currentHp: 42, maxHp: 42,
        currentMoveId: 'chomp',
      },
    ],
  }
}

function sampleReward(): RewardStateDto {
  return {
    gold: 150, goldClaimed: false,
    potionId: null, potionClaimed: false,
    cardChoices: ['card_strike', 'card_bash', 'card_defend'],
    cardStatus: 'Pending',
    relicId: null,
    relicClaimed: false,
    isBossReward: false,
    rerollUsed: false,
    rerollAvailable: false,
  }
}

function sampleEvent(chosenIndex: number | null = null): EventInstanceDto {
  return {
    eventId: 'blessing_fountain',
    name: 'Blessing Fountain',
    startMessage: 'A mystical fountain offers its gifts.',
    choices: [
      { label: 'Drink', conditionSummary: null, conditionMet: true, resultMessage: 'Healed.' },
      { label: 'Walk by', conditionSummary: null, conditionMet: true, resultMessage: 'Walked on.' },
    ],
    chosenIndex,
  }
}

describe('MapScreen', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    localStorage.setItem('rcg.accountId', 'alice')
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('renders nodes from snapshot and highlights current node', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot()}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    const current = screen.getByTestId('map-node-0')
    const next = screen.getByTestId('map-node-1')

    expect(current).toHaveAttribute('data-current', 'true')
    expect(current).toHaveAttribute('aria-current', 'location')
    expect(current).toHaveClass('is-current')
    expect(current).not.toHaveClass('is-next')
    expect(within(current).getByTestId('map-current-marker')).toHaveTextContent('現在地')
    expect(screen.getAllByTestId('map-current-marker')).toHaveLength(1)

    expect(next).toHaveAttribute('data-selectable', 'true')
    expect(next).not.toHaveAttribute('aria-current')
    expect(next).toHaveClass('is-next')
    expect(within(next).queryByTestId('map-current-marker')).toBeNull()
    expect(screen.getByTestId('map-node-2')).toHaveAttribute('data-selectable', 'false')
  })

  it('戦闘後にはみ出した既存品があれば報酬と一緒に整理画面が開き、廃棄には確認が要る', () => {
    const snapshot = sampleSnapshot({
      characterId: 'tactician_arle', activeReward: sampleReward(),
      backpack: { width: 3, height: 3, items: [{
        id: 7, definitionId: 'health_potion', shape: '#/#', position: null, origin: 'Stored', consumable: false,
      }] },
    })
    render(<AccountProvider>
      <MapScreen snapshot={snapshot} onExitToMenu={() => {}} onAbandon={() => {}} />
    </AccountProvider>)
    const pack = screen.getByRole('dialog', { name: 'バックパック' })
    expect(pack.querySelector('.pack-tray [data-item-id="7"]')).toBeVisible()
    fireEvent.click(within(pack).getByRole('button', { name: '閉じる' }))
    expect(within(pack).getByRole('alertdialog')).toHaveTextContent('この品を廃棄しますか？')
    fireEvent.click(within(pack).getByRole('button', { name: '戻る' }))
    expect(pack.querySelector('.pack-tray [data-item-id="7"]')).toBeVisible()
  })

  it('calls move API when clicking a selectable node', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })) // move
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(sampleSnapshot()), { status: 200 }),
    ) // refresh
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot()}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    fireEvent.click(screen.getByTestId('map-node-1'))
    await waitFor(() => {
      const call = fetchMock.mock.calls.find((args) =>
        String(args[0]).includes('/runs/current/move'),
      )
      expect(call).toBeDefined()
    })
    const moveCall = fetchMock.mock.calls.find((args) =>
      String(args[0]).includes('/runs/current/move'),
    )!
    expect((moveCall[1] as RequestInit).body).toContain('"nodeId":1')
  })

  it('戦闘のマスを選ぶとすぐシャッターが閉じ始め、閉じ切ってから戦闘画面に替わり、読み込めたら開く', async () => {
    battleStub.reportLoaded = true
    try {
      const afterMove = sampleSnapshot({ currentNodeId: 1, visitedNodeIds: [0, 1], activeBattle: sampleBattle() })
      fetchMock.mockImplementation(async (url: unknown, init?: RequestInit) =>
        String(url).endsWith('/runs/current') && (init?.method ?? 'GET') === 'GET'
          ? new Response(JSON.stringify(afterMove), { status: 200, headers: { 'Content-Type': 'application/json' } })
          : new Response(null, { status: 204 }))
      render(
        <AccountProvider>
          <MapScreen snapshot={sampleSnapshot()} onExitToMenu={() => {}} onAbandon={() => {}} />
        </AccountProvider>,
      )
      fireEvent.click(screen.getByTestId('map-node-1'))
      // 移動の応答を待たずに閉じ始める。この時点ではまだマップ。
      expect(screen.getByTestId('battle-shutter')).toHaveClass('battle-shutter--closing')
      expect(screen.getByTestId('battle-shutter')).toHaveTextContent('BATTLE START')
      // 出ている間は説明のポップを隠す印が付く（下の画面へのカーソルはシャッターが受け止める）。
      expect(document.documentElement.dataset.battleShutter).toBe('1')
      await waitFor(() => expect(fetchMock.mock.calls.some(args => String(args[0]).includes('/runs/current/move'))).toBe(true))
      expect(screen.queryByTestId('battle-screen-stub')).toBeNull()
      // 閉じ切ったら、閉じたまま戦闘画面に替わる。
      await waitFor(() => expect(screen.getByTestId('battle-screen-stub')).toBeInTheDocument(), { timeout: 2000 })
      expect(screen.getByTestId('battle-shutter')).toHaveClass('battle-shutter--closed')
      // 読み込めているので、紋章を見せてから開いて消える。
      await waitFor(() => expect(screen.queryByTestId('battle-shutter')).toBeNull(), { timeout: 3000 })
      // 印を外すのは部品の後始末（useEffect の戻り）で、要素が消えた直後にはまだ走っていないことがある。
      // 遅い環境（CI）ではその一瞬を踏むので、外れるのを待つ。
      await waitFor(() => expect(document.documentElement.dataset.battleShutter).toBeUndefined())
      expect(screen.getByTestId('battle-screen-stub')).toBeInTheDocument()
    } finally {
      battleStub.reportLoaded = false
    }
  }, 8000)

  it('続きから（既に戦闘中で開いた時）はシャッターなしで戦闘画面を出す', () => {
    render(
      <AccountProvider>
        <MapScreen snapshot={sampleSnapshot({ activeBattle: sampleBattle() })} onExitToMenu={() => {}} onAbandon={() => {}} />
      </AccountProvider>,
    )
    expect(screen.getByTestId('battle-screen-stub')).toBeInTheDocument()
    expect(screen.queryByTestId('battle-shutter')).toBeNull()
  })

  it('opens in-game menu when gear icon is clicked', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot()}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'メニュー' }))
    expect(screen.getByRole('dialog', { name: 'ゲームメニュー' })).toBeInTheDocument()
  })

  it('shows TopBar with HP/Gold', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot()}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByText('HP 80/80')).toBeDefined()
    expect(
      screen.getAllByText((_, el) => /1000\s*GOLD/.test(el?.textContent ?? '')).length,
    ).toBeGreaterThan(0)
  })

  it('renders BattleScreen full-screen when run has activeBattle', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeBattle: sampleBattle() })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByTestId('battle-screen-stub')).toBeInTheDocument()
    // フルスクリーン置換のため、マップのノードは描画されない。
    expect(screen.queryByTestId('map-node-0')).toBeNull()
  })

  it('ズーム操作と現在地へ戻す操作を常設する', () => {
    render(
      <AccountProvider>
        <MapScreen snapshot={sampleSnapshot()} onExitToMenu={() => {}} onAbandon={() => {}} />
      </AccountProvider>,
    )
    expect(screen.getByLabelText('ズーム率')).toHaveTextContent('100%')
    fireEvent.click(screen.getByRole('button', { name: '拡大' }))
    expect(screen.getByLabelText('ズーム率')).toHaveTextContent('120%')
    fireEvent.click(screen.getByRole('button', { name: '縮小' }))
    expect(screen.getByLabelText('ズーム率')).toHaveTextContent('100%')
    expect(screen.getByRole('button', { name: '現在地を中央に戻す' })).toBeInTheDocument()
  })

  it('現在地が START でない時は、現在地を画面の中央に寄せて出す（次のマスが画面の外に隠れないように）', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1280)
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(720)
    try {
      const translateY = (container: HTMLElement) => {
        const transform = container.querySelector<HTMLElement>('.map-screen__inner')!.style.transform
        return Number(/translate\([^,]+,\s*(-?[\d.]+)px\)/.exec(transform)![1])
      }
      const atStart = render(
        <AccountProvider>
          <MapScreen snapshot={sampleSnapshot()} onExitToMenu={() => {}} onAbandon={() => {}} />
        </AccountProvider>,
      )
      // START にいる時は START が中央（画面の高さの −1.44 倍）。
      expect(translateY(atStart.container)).toBeCloseTo(-1.44 * 720, 1)
      atStart.unmount()

      const moved = render(
        <AccountProvider>
          <MapScreen
            snapshot={sampleSnapshot({ currentNodeId: 1, visitedNodeIds: [0, 1] })}
            onExitToMenu={() => {}}
            onAbandon={() => {}}
          />
        </AccountProvider>,
      )
      // 1 行目のマス: 縦の位置は 4 + 15/16 × 94 = 92.125（%）。中央に寄せる移動量は (50 − (−100 + 92.125 × 3)) % × 720。
      expect(translateY(moved.container)).toBeCloseTo((50 - (-100 + 92.125 * 3)) / 100 * 720, 1)
    } finally {
      width.mockRestore()
      height.mockRestore()
    }
  })

  it('overlays RewardPopup when run has activeReward', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeReward: sampleReward() })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByText('報酬')).toBeDefined()
    expect(
      screen.getAllByText((_, el) => /150\s*ゴールド/.test(el?.textContent ?? '')).length,
    ).toBeGreaterThan(0)
  })

  it('does not render the map UI while battle is active (BattleScreen replaces it)', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeBattle: sampleBattle() })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    // BattleScreen が full-screen 置換するので、マップのノード自体が DOM にない。
    expect(screen.queryByTestId('map-node-1')).toBeNull()
    expect(screen.getByTestId('battle-screen-stub')).toBeInTheDocument()
  })

  it('renders MerchantScreen when snapshot has activeMerchant', () => {
    const inventory = {
      cards: [],
      relics: [],
      potions: [],
      discardSlotUsed: false,
      discardPrice: 500,
    }
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeMerchant: inventory })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByText(/商人/)).toBeInTheDocument()
  })

  it.each([
    ['虚飾の廃都', 2, 'kyoshoku', MERCHANT_LINES.machine.classic.greeting],
    ['パターンの無い旧セーブの第2層', 2, null, MERCHANT_LINES.human.classic.greeting],
    ['第1層', 1, null, MERCHANT_LINES.human.classic.greeting],
  ] as const)('商人の言葉は、今いる層の地図で決まる: %s', (_where, currentAct, patternId, greeting) => {
    const { run, map } = sampleSnapshot({ currentAct, activeMerchant: { cards: [], relics: [], potions: [], discardSlotUsed: false, discardPrice: 500 } })
    render(
      <AccountProvider>
        <MapScreen snapshot={{ run, map: { ...map, patternId } }} onExitToMenu={() => {}} onAbandon={() => {}} />
      </AccountProvider>,
    )
    expect(screen.getByText(greeting)).toBeInTheDocument()
  })

  it('renders EventScreen when snapshot has activeEvent', () => {
    const event = {
      eventId: 'blessing_fountain',
      name: 'Blessing Fountain',
      startMessage: 'A mystical fountain offers its gifts.',
      choices: [
        { label: 'Drink', conditionSummary: null, conditionMet: true, resultMessage: 'Healed.' },
        { label: 'Walk by', conditionSummary: null, conditionMet: true, resultMessage: 'Walked on.' },
      ],
      chosenIndex: null,
    }
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeEvent: event })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByText('Blessing Fountain')).toBeInTheDocument()
  })

  it('renders RestScreen when snapshot has activeRestPending', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeRestPending: true })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByText('焚き火')).toBeInTheDocument()
    expect(screen.queryByText('休息所')).not.toBeInTheDocument()
  })

  it('keeps the next node inactive after an unfinished rest popup is closed', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeRestPending: true, activeRestCompleted: false })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    const next = screen.getByTestId('map-node-1')
    expect(next).toHaveAttribute('data-selectable', 'false')
    expect(next).not.toHaveClass('is-next')
    expect(next).toBeDisabled()
    expect(screen.getByTestId('map-node-0')).toHaveAttribute('data-reopen-reward', 'true')
  })

  it('activates the next node after a completed rest popup is closed', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeRestPending: true, activeRestCompleted: true })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    const next = screen.getByTestId('map-node-1')
    expect(next).toHaveAttribute('data-selectable', 'true')
    expect(next).toHaveClass('is-next')
    expect(next).toBeEnabled()
  })

  it('keeps the next node inactive after an unresolved event popup is closed', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeEvent: sampleEvent() })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    const next = screen.getByTestId('map-node-1')
    expect(next).toHaveAttribute('data-selectable', 'false')
    expect(next).not.toHaveClass('is-next')
    expect(next).toBeDisabled()
  })

  it('activates the next node after a resolved event popup is closed', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeEvent: sampleEvent(0) })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    const next = screen.getByTestId('map-node-1')
    expect(next).toHaveAttribute('data-selectable', 'true')
    expect(next).toHaveClass('is-next')
    expect(next).toBeEnabled()
  })

  it.each(['alice', 'Test', 'test1', 'test'])('hides DEBUG -10HP for account %s', accountId => {
    localStorage.setItem('rcg.accountId', accountId)
    render(
      <AccountProvider>
        <MapScreen snapshot={sampleSnapshot()} onExitToMenu={vi.fn()} onAbandon={vi.fn()} />
      </AccountProvider>,
    )
    expect(screen.queryByRole('button', { name: 'DEBUG -10HP' })).toBeNull()
  })


  it('clicking 次の層へ on boss reward popup calls /reward/proceed and swaps snapshot', async () => {
    // Regression (previous): handleProceed must hit the server and apply the new snapshot
    // for boss reward (act transition), not just dismiss the popup locally.
    const act2Snap = sampleSnapshot({ currentAct: 2, activeReward: null })
    fetchMock.mockImplementation((input: unknown) => {
      const url = String(input)
      if (url.includes('/runs/current/reward/proceed')) {
        return Promise.resolve(new Response(JSON.stringify(act2Snap), { status: 200 }))
      }
      return Promise.resolve(new Response(null, { status: 204 }))
    })
    const bossReward = { ...sampleReward(), isBossReward: true }
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeReward: bossReward })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    fireEvent.click(screen.getByText('次の層へ'))
    await waitFor(() => {
      const call = fetchMock.mock.calls.find((args) =>
        String(args[0]).includes('/runs/current/reward/proceed'),
      )
      expect(call).toBeDefined()
    })
  })

  it('clicking 閉じる on non-boss reward popup does NOT call server; closes locally and re-opens on tile re-click', async () => {
    // Regression (new Bug ②): non-boss reward must be dismissed locally so the tile is
    // re-enterable with the claim status intact. The server call should happen on move.
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeReward: sampleReward() })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    fireEvent.click(screen.getByText('閉じる'))
    // Reward popup dismissed locally — no /reward/proceed request.
    const proceedCall = fetchMock.mock.calls.find((args) =>
      String(args[0]).includes('/runs/current/reward/proceed'),
    )
    expect(proceedCall).toBeUndefined()
    // Popup should be gone.
    await waitFor(() => {
      expect(
        screen.queryAllByText((_, el) => /150\s*ゴールド/.test(el?.textContent ?? '')).length,
      ).toBe(0)
    })
    // Re-click current tile (node 0 / start). Popup should re-appear.
    fireEvent.click(screen.getByTestId('map-node-0'))
    await waitFor(() => {
      expect(
      screen.getAllByText((_, el) => /150\s*ゴールド/.test(el?.textContent ?? '')).length,
    ).toBeGreaterThan(0)
    })
  })

  it('renders ActStartRelicScreen when activeActStartRelicChoice is set', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeActStartRelicChoice: { relicIds: ['r1', 'r2', 'r3'] } })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByText(/レリックを選ぶ/)).toBeDefined()
  })

  it('keeps the next node inactive after an act-start choice popup is closed without choosing', () => {
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeActStartRelicChoice: { relicIds: ['r1', 'r2', 'r3'] } })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))

    const next = screen.getByTestId('map-node-1')
    expect(next).toHaveAttribute('data-selectable', 'false')
    expect(next).not.toHaveClass('is-next')
    expect(next).toBeDisabled()
  })

  it('keeps a skippable merchant node flow unchanged', async () => {
    const inventory = {
      cards: [],
      relics: [],
      potions: [],
      discardSlotUsed: false,
      discardPrice: 500,
    }
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ activeMerchant: inventory })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))

    await waitFor(() => {
      expect(screen.getByTestId('map-node-1')).toHaveAttribute('data-selectable', 'true')
    })
    expect(screen.getByTestId('map-node-1')).toHaveClass('is-next')
  })

  it('at act start (Start not visited, choice null), Start is the only clickable tile', () => {
    // Regression: 層開始時はスタートマスが唯一クリック可能で、１マス目は選べない。
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ visitedNodeIds: [], currentNodeId: 0 })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    expect(screen.getByTestId('map-node-0')).toHaveAttribute('data-start-entry', 'true')
    expect(screen.getByTestId('map-node-1')).toHaveAttribute('data-selectable', 'false')
  })

  it('clicking Start when act-start is pending calls /act-start/enter', async () => {
    const entered = sampleSnapshot({
      visitedNodeIds: [],
      currentNodeId: 0,
      activeActStartRelicChoice: { relicIds: ['r1', 'r2', 'r3'] },
    })
    fetchMock.mockImplementation((input: unknown) => {
      const url = String(input)
      if (url.includes('/act-start/enter')) {
        return Promise.resolve(new Response(JSON.stringify(entered), { status: 200 }))
      }
      return Promise.resolve(new Response(null, { status: 204 }))
    })
    render(
      <AccountProvider>
        <MapScreen
          snapshot={sampleSnapshot({ visitedNodeIds: [], currentNodeId: 0 })}
          onExitToMenu={() => {}}
          onAbandon={() => {}}
        />
      </AccountProvider>,
    )
    fireEvent.click(screen.getByTestId('map-node-0'))
    await waitFor(() => {
      const call = fetchMock.mock.calls.find((args) =>
        String(args[0]).includes('/act-start/enter'),
      )
      expect(call).toBeDefined()
    })
    await waitFor(() => {
      expect(screen.getByText(/レリックを選ぶ/)).toBeDefined()
    })
  })
})
