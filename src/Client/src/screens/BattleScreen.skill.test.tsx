import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardCatalog, CharacterCatalog } from '../api/catalog'
import type {
  BattleActionResponseDto,
  BattleCardInstanceDto,
  BattleParticipantDto,
  BattleReplayCardDto,
  BattleStateDto,
  CombatActorDto,
  RunSnapshotDto,
} from '../api/types'
import { TooltipHost } from '../components/Tooltip'
import { BattleScreen } from './BattleScreen'
import { characterSkillCutinDurationMs } from './battleScreen/characterSkillCutinPresentation'

describe('characterSkillCutinDurationMs', () => {
  it('keeps authored pacing at normal speed and readable floors at fast playback', () => {
    expect(characterSkillCutinDurationMs('tactical')).toBe(1900)
    expect(characterSkillCutinDurationMs('ultimate')).toBe(2400)
    expect(characterSkillCutinDurationMs('tactical', 2)).toBe(1400)
    expect(characterSkillCutinDurationMs('ultimate', 2)).toBe(1600)
  })

  it('keeps a readable static-fade duration when motion is disabled', () => {
    expect(characterSkillCutinDurationMs('tactical', 1, false)).toBe(1400)
    expect(characterSkillCutinDurationMs('ultimate', 1, false)).toBe(1600)
  })
})

const cardCatalog: CardCatalog = {
  expensive_a: {
    id: 'expensive_a',
    name: '高コストA',
    displayName: '高コストA',
    rarity: 1,
    cardType: 'attack',
    cost: 5,
    upgradedCost: 4,
    upgradable: true,
    description: '敵単体に5ダメージ。',
    upgradedDescription: '敵単体に7ダメージ。',
  },
  expensive_b: {
    id: 'expensive_b',
    name: '高コストB',
    displayName: '高コストB',
    rarity: 1,
    cardType: 'skill',
    cost: 4,
    upgradedCost: 3,
    upgradable: true,
    description: '4ブロック。',
    upgradedDescription: '6ブロック。',
  },
}

const unitCatalog = {
  wisp: {
    id: 'wisp',
    name: 'ウィスプ',
    imageId: 'wisp',
    hp: 30,
    initialMoveId: 'spark',
    lifetimeTurns: null,
    heightTier: 2,
    skills: [
      {
        id: 'tactical',
        name: '燐火の構え',
        energyCost: 0,
        comboGaugeCost: 2,
        oncePerTurn: true,
        usesPerTurn: 1,
        description: 'ターン中1度だけ使用可能(0/1)。\n自身に攻勢1を付与。',
        requiresCardsInHand: false,
      },
      {
        id: 'ultimate',
        name: '星火爆発',
        energyCost: 0,
        comboGaugeCost: 5,
        oncePerTurn: true,
        usesPerTurn: 1,
        description: '敵全体に10アタック。',
        requiresCardsInHand: false,
      },
    ],
  },
}

let characterCatalogMock: CharacterCatalog | null = null

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({
    catalog: cardCatalog,
    names: Object.fromEntries(Object.entries(cardCatalog).map(([id, card]) => [id, card.name])),
  }),
  usePotionCatalog: () => ({ catalog: {
    arle_spark: { id: 'arle_spark', name: '火花の試薬', description: '攻勢1、攻勢減少1。' },
    arle_blaze: { id: 'arle_blaze', name: '紅蓮の霊薬', description: '味方単体に攻勢1。' },
  }, names: {} }),
}))

vi.mock('../hooks/useRelicCatalog', () => ({
  useRelicCatalog: () => ({ catalog: null, names: {} }),
}))

vi.mock('../hooks/useCharacterCatalog', () => ({
  useCharacterCatalog: () => ({
    catalog: characterCatalogMock,
    names: characterCatalogMock
      ? Object.fromEntries(Object.entries(characterCatalogMock).map(([id, entry]) => [id, entry.name]))
      : {},
    loading: false,
  }),
}))

afterEach(() => {
  characterCatalogMock = null
})

vi.mock('../hooks/useEnemyCatalog', () => ({
  useEnemyCatalog: () => ({ catalog: null, names: {}, loading: false }),
}))

vi.mock('../hooks/useUnitCatalog', () => ({
  useUnitCatalog: () => ({ catalog: unitCatalog, names: { wisp: 'ウィスプ' }, loading: false }),
}))

function actor(
  instanceId: string,
  definitionId: string,
  side: 'Ally' | 'Enemy',
): CombatActorDto {
  return {
    instanceId,
    definitionId,
    side,
    slotIndex: 0,
    currentHp: side === 'Ally' ? 80 : 30,
    maxHp: side === 'Ally' ? 80 : 30,
    blockDisplay: 0,
    attackSingleDisplay: 0,
    attackRandomDisplay: 0,
    attackAllDisplay: 0,
    statuses: {},
    currentMoveId: null,
    remainingLifetimeTurns: null,
    associatedSummonHeldInstanceId: null,
    intent: null,
  }
}

function card(
  instanceId: string,
  cardDefinitionId: string,
  currentCost?: number,
): BattleCardInstanceDto {
  const originalCost = cardCatalog[cardDefinitionId].cost
  return {
    instanceId,
    cardDefinitionId,
    isUpgraded: false,
    originalCost,
    currentCost: currentCost ?? originalCost,
    costOverride: currentCost !== undefined && currentCost !== originalCost
      ? currentCost
      : null,
    adjustedDescription: null,
    adjustedUpgradedDescription: null,
  }
}

function battleState(overrides: Partial<BattleStateDto> = {}): BattleStateDto {
  return {
    turn: 1,
    phase: 'PlayerInput',
    outcome: 'Pending',
    allies: [actor('hero-1', 'hero', 'Ally')],
    enemies: [actor('enemy-1', 'slime', 'Enemy')],
    targetAllyIndex: 0,
    targetEnemyIndex: 0,
    energy: 3,
    energyPerTurn: 3,
    drawPile: [],
    hand: [
      card('hand-a', 'expensive_a'),
      card('hand-b', 'expensive_b'),
    ],
    discardPile: [],
    exhaustPile: [],
    summonHeld: [],
    powerCards: [],
    comboCount: 0,
    maxComboThisTurn: 0,
    comboGauge: 10,
    usedCharacterSkillIdsThisTurn: [],
    lastPlayedOrigCost: null,
    nextCardComboFreePass: false,
    ownedRelicIds: [],
    backpack: { width: 3, height: 3, items: [] },
    encounterId: 'test-encounter',
    pendingCardPlay: null,
    ...overrides,
  }
}

function participant(overrides: Partial<BattleParticipantDto> = {}): BattleParticipantDto {
  return {
    participantId: 'player:0',
    actorInstanceId: 'hero-1',
    controllerKind: 'Human',
    ownerPlayerSlot: 0,
    characterId: 'ironclad',
    targetAllyIndex: 0,
    targetEnemyIndex: 0,
    energy: 3,
    energyPerTurn: 3,
    drawPerTurn: 5,
    drawPile: [],
    hand: [],
    discardPile: [],
    exhaustPile: [],
    summonHeld: [],
    powerCards: [],
    comboCount: 0,
    maxComboThisTurn: 0,
    comboGauge: 0,
    lastPlayedOrigCost: null,
    nextCardComboFreePass: false,
    wildUsedInCurrentCombo: false,
    usedCharacterSkillIdsThisTurn: [],
    characterSkillUsesThisTurn: {},
    cardUsesThisTurn: {},
    cardUseLockedThisTurn: false,
    ownedRelicIds: [],
    backpack: { width: 3, height: 3, items: [] },
    potionUsesThisTurn: {},
    pendingCardPlay: null,
    characterSkillsRestricted: false,
    cpuCardPlaysThisTurn: 0,
    isReady: false,
    ...overrides,
  }
}

function snapshot(): RunSnapshotDto {
  return {
    run: {
      schemaVersion: 3,
      currentAct: 1,
      currentNodeId: 1,
      visitedNodeIds: [0, 1],
      unknownResolutions: {},
      characterId: 'ironclad',
      currentHp: 80,
      maxHp: 80,
      gold: 1000,
      deck: [],
      backpack: { width: 3, height: 3, items: [] },
      activeBattle: null,
      activeReward: null,
      activeMerchant: null,
      activeEvent: null,
      activeRestPending: false,
      activeRestCompleted: false,
      relics: [],
      playSeconds: 0,
      progress: 'InProgress',
      savedAtUtc: '2026-08-10T00:00:00Z',
      activeActStartRelicChoice: null,
    },
    map: {
      startNodeId: 0,
      bossNodeId: 2,
      nodes: [],
    },
  }
}

function renderBattle() {
  return render(
    <TooltipHost>
      <BattleScreen
        accountId="alice"
        snapshot={snapshot()}
        onBattleResolved={() => {}}
      />
    </TooltipHost>,
  )
}

describe('BattleScreen character skill integration', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each(['calm', 'motion'] as const)('shows Shion’s %s aura behind the shadow and keeps the common gauge', async phase => {
    const initial = battleState({
      allies: [{ ...actor('hero-1', 'hero', 'Ally'), phase }],
      participants: [participant({ characterId: 'striker_shion', comboGauge: 7 })],
    })
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(initial), { status: 200 }))
    const { container } = renderBattle()
    const aura = await screen.findByAltText(phase === 'calm' ? '静' : '動')
    expect(aura).toHaveAttribute('src', `/assets/ui/battle/striker_shion/${phase}.png`)
    expect(aura.parentElement?.querySelector('.sprite-shadow')).not.toBeNull()
    expect(container.querySelector('.combo-gauge')).not.toBeNull()
    const battle = container.querySelector<HTMLElement>('.battle')!
    for (const part of ['energy', 'tactical', 'ultimate', 'ready']) {
      expect(battle.style.getPropertyValue('--hero-ui-' + part)).toContain('/assets/ui/battle/striker_shion/' + part)
    }
  })

  it.each([true, false])('本人の発動待ちがある時だけ二重の備えを使える（%s）', async armed => {
    characterCatalogMock = {
      tactician_yuno: {
        id: 'tactician_yuno', name: '作戦参謀ユノ', characterClass: 'Tactician',
        maxHp: 60, startingGold: 1000, potionSlotCount: 3, heightTier: 5, deck: [],
        skills: [{
          id: 'ultimate', name: '二重の備え', requiresCardsInHand: false,
          energyCost: 0, comboGaugeCost: 7, oncePerTurn: true, description: '伏策をコピーする。',
        }],
      },
    }
    const initial = battleState({
      participants: [participant({
        characterId: 'tactician_yuno', comboGauge: 7,
        skillRestrictions: armed ? null : { ultimate: '自身の発動待ちの伏策がありません' },
      })],
    })
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(initial)))
    renderBattle()
    const skill = await screen.findByRole('button', { name: /奥義：二重の備え/ })
    if (armed) expect(skill).toBeEnabled()
    else expect(skill).toBeDisabled()
  })

  it.each([0, 1])('捨て身の構えは本人のブロックが1以上の時だけ使える（%i）', async blockDisplay => {
    characterCatalogMock = {
      guardian_baldo: {
        id: 'guardian_baldo', name: '不屈闘体バルド', characterClass: 'Guardian',
        maxHp: 80, startingGold: 1000, potionSlotCount: 3, heightTier: 5, deck: [],
        skills: [{
          id: 'tactical', name: '捨て身の構え', requiresBlock: true, requiresCardsInHand: false,
          energyCost: 0, comboGaugeCost: 2, oncePerTurn: true, description: '自身のブロックを全て失う。',
        }],
      },
    }
    const initial = battleState({
      allies: [{ ...actor('hero-1', 'hero', 'Ally'), blockDisplay }],
      participants: [participant({ characterId: 'guardian_baldo', comboGauge: 2 })],
    })
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(initial)))
    renderBattle()
    const skill = await screen.findByRole('button', { name: /戦技：捨て身の構え/ })
    if (blockDisplay) expect(skill).toBeEnabled()
    else expect(skill).toBeDisabled()
  })

  it('アルルは満杯なら戦技を使えず、調合の取消と確定後の空きが操作に反映される', async () => {
    const items = [1, 2, 3].map(id => ({
      id, definitionId: 'arle_spark', position: { x: id - 1, y: 0 }, shape: '#/#',
      origin: 'Stored' as const, brewed: true, consumable: false,
    }))
    const bag = {
      width: 3, height: 3, items, brewingBlocked: true,
      recipes: { 1: { 2: { resultId: 'arle_blaze', copy: false, draw: false } } },
    }
    const arle = participant({ characterId: 'tactician_arle', comboGauge: 10, backpack: bag })
    const initial = battleState({ participants: [arle], backpack: bag })
    const mixed = { ...bag, brewingBlocked: false, recipes: {},
      items: [{ ...items[0], definitionId: 'arle_blaze' }, items[2]] }
    const submit = vi.fn()
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/battle/backpack')) {
        submit(JSON.parse(String(init?.body)))
        return new Response(JSON.stringify({
          state: { ...initial, participants: [{ ...arle, backpack: mixed }], backpack: mixed }, steps: [],
        }))
      }
      return new Response(JSON.stringify(initial))
    })
    renderBattle()
    const skill = await screen.findByRole('button', { name: /^戦技/ })
    expect(skill).toBeDisabled()
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    click('バックパック')
    click('調合')
    expect(screen.getByRole('group', { name: '調合領域' })).toBeVisible()
    click('取消')
    expect(submit).not.toHaveBeenCalled()
    click('調合')
    click('火花の試薬 2列 1行')
    fireEvent.click(screen.getByText('紅蓮の霊薬'))
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'mix', itemId: 1, secondItemId: 2, participantId: 'player:0',
    })))
    await screen.findByRole('button', { name: '紅蓮の霊薬 1列 1行' })
    click('閉じる')
    await waitFor(() => expect(skill).toBeEnabled())
  })

  async function activateTactical(
    characterId: string,
    classTraitNotice?: string,
    usedOrEnemySkill: Partial<BattleActionResponseDto['steps'][number]['event']> | string = {},
    allies: CombatActorDto[] = [],
  ) {
    const used: Partial<BattleActionResponseDto['steps'][number]['event']> = typeof usedOrEnemySkill === 'string'
      ? { casterInstanceId: 'enemy-1', skillName: '敵の技', note: usedOrEnemySkill }
      : usedOrEnemySkill
    const initial = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), ...allies],
      participants: [participant({ characterId, comboGauge: 10 })],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle')) return new Response(JSON.stringify(initial))
      if (url.endsWith('/runs/current/battle/use-tactical-skill')) {
        return new Response(JSON.stringify({
          state: initial,
          steps: [{
            event: {
              kind: 'UseCharacterSkill', order: 0, casterInstanceId: 'hero-1', targetInstanceId: null,
              amount: 2, cardId: null, note: 'tactical', blockedAmount: null, hitIndex: null, ...used,
            },
            snapshotAfter: initial,
          }, ...(classTraitNotice ? [{
            event: {
              kind: 'CharacterTraitTriggered' as const, order: 1, casterInstanceId: 'hero-1', targetInstanceId: null,
              amount: 1, cardId: null, note: 'class_command', blockedAmount: null, hitIndex: null, classTraitNotice,
            },
            snapshotAfter: initial,
          }] : [])],
        } satisfies BattleActionResponseDto))
      }
      throw new Error(url)
    })
    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: /^戦技/ }))
    return container
  }

  it.each(['tactical', 'ultimate'])('旧記録でも敵の%sで主人公のカットインを出さない', async skill => {
    const container = await activateTactical('default', undefined, skill)
    await waitFor(() => expect(container.querySelector('.slot-action-label')).toHaveTextContent('敵の技'))
    expect(container.querySelector('.character-skill-burst')).toBeNull()
  })

  it('戦技の後に号令の名前と一言を発動者の頭上に出す', async () => {
    const container = await activateTactical('tactician_yuno', '号令\n味方に洞察1')
    await waitFor(() => expect(container.querySelector('.battle__side--player .slot-action-label'))
      .toHaveTextContent('号令 味方に洞察1'), { timeout: 3500 })
  }, 6000)

  it.each([
    ['敵', '.battle__side--enemy', { casterInstanceId: 'enemy-1', skillName: '金棒の構え' }, '金棒の構え'],
    ['呼んだ仲間', '.battle__side--player', { casterInstanceId: 'wisp-1', note: 'ultimate' }, '星火爆発'],
  ] as const)('%sの技では、操作しているキャラのカットインを出さず、使った本人の頭上に名前を出す', async (_who, side, used, name) => {
    const container = await activateTactical(
      'striker_cain', undefined, used, [{ ...actor('wisp-1', 'wisp', 'Ally'), slotIndex: 1 }])
    let cutinSeen = false
    const look = () => { if (container.querySelector('.character-skill-burst')) cutinSeen = true }
    const observer = new MutationObserver(look)
    observer.observe(container, { childList: true, subtree: true })
    look()
    await waitFor(() => expect(container.querySelector(`${side} .slot-action-label`)).toHaveTextContent(name), { timeout: 3500 })
    await waitFor(() => expect(container.querySelector('.slot-action-label')).toBeNull(), { timeout: 3500 })
    observer.disconnect()
    expect(cutinSeen).toBe(false)
  }, 8000)

  it('uses Tsukasa’s HD pick portrait for her tactical cut-in and falls back to the original portrait', async () => {
    const container = await activateTactical('tutorial_tsukasa')
    const image = await waitFor(() => {
      const portrait = container.querySelector<HTMLImageElement>('.character-skill-burst--tactical .character-skill-burst__portrait')
      expect(portrait).toHaveAttribute('src', '/assets/portraits_hd/tutorial_tsukasa_pick.webp')
      return portrait!
    })
    expect(image).toHaveClass('is-hd')
    fireEvent.error(image)
    expect(image).toHaveAttribute('src', '/assets/portraits/tutorial_tsukasa.png')
    expect(image).not.toHaveClass('is-hd')
    fireEvent.error(image)
    expect(image).toHaveAttribute('src', '/assets/portraits/default.png')
  })

  it('plays the 4-column miasma sheet for Cain’s tactical action only', async () => {
    const container = await activateTactical('striker_cain')
    await waitFor(() => expect(container.querySelector('.character-skill-burst--tactical .character-skill-burst__portrait'))
      .toHaveAttribute('src', '/assets/portraits/striker_cain.png'))
    await waitFor(() => {
      expect(container.querySelector('[data-motion="tactical"] img')).toHaveAttribute(
        'src', '/assets/actors/heroes/striker_cain/miasma.png')
    }, { timeout: 3500 })
    await waitFor(() => expect(container.querySelector('img[src$="/miasma.png"]')).toBeNull())
  }, 6000)

  it('signals armed Contingencies on the Exhaust pile and its card face', async () => {
    const base = battleState()
    const initial = battleState({
      exhaustPile: [
        {
          ...base.hand[0],
          instanceId: 'armed-contingency',
          isContingencyArmed: true,
          contingencyTriggerText: '相手のアタック時',
        },
      ],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    renderBattle()
    const exhaust = await screen.findByRole('button', {
      name: '除外 (1枚、伏策待機中1枚) を表示',
    })
    expect(exhaust).toHaveClass('has-armed-contingency')
    expect(exhaust).toHaveTextContent('SET 1')

    fireEvent.click(exhaust)
    expect(await screen.findByText('伏策待機中：相手のアタック時')).toBeTruthy()
  })

  it('shows the selected character trait from the battle sprite', async () => {
    characterCatalogMock = {
      ironclad: {
        id: 'ironclad',
        name: '守護騎士ミレイユ',
        maxHp: 92,
        startingGold: 1000,
        potionSlotCount: 3,
        heightTier: 5,
        characterClass: 'Guardian',
        deck: [],
        traitName: '積層装甲',
        traitDescription: 'ターン開始時、自身に堅持1を付与する。',
        traitEffects: 'ターン開始時、自身に[S:steadfast][N:1]を付与する。',
      },
    }
    const initial = battleState()
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    renderBattle()
    // 説明はドットの範囲の当たり枠（slot-hit-area）に付いている。
    const sprite = await screen.findByLabelText(/守護騎士ミレイユの状態$/)
    fireEvent.focus(sprite)

    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip).toHaveTextContent('積層装甲')
    expect(tooltip).toHaveTextContent('堅持')
  })

  it('opens saved Finisher cards and shows the Afterimage-only planned scopes', async () => {
    const initial = battleState({
      finisherRecord: {
        afterimageStacks: 2,
        savedByFinisher: true,
        isPlannedAfterimageIntentAvailable: true,
        plannedAfterimageIntent: {
          attackSingle: 20,
          attackSingleHits: 2,
          attackRandom: 8,
          attackRandomHits: 1,
          attackAll: null,
          attackAllHits: 0,
          attackHits: 3,
          block: 0,
          hasBuff: false,
          hasDebuff: false,
          hasHeal: false,
        },
        cards: [{
          playSequence: 4,
          card: {
            cardInstanceId: 'saved-finisher',
            definitionId: 'saved-finisher',
            displayName: '決着斬り',
            cardType: 'Attack',
            rarity: 'Common',
            isUpgraded: false,
            originalCost: 3,
            currentCost: 3,
            paidCost: 3,
            description: '敵単体に7アタック。',
            costChanges: [],
            poolClass: 'Striker',
          },
        }],
      },
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', {
      name: 'LOG（保存されたアクション1枚）',
    }))

    fireEvent.click(await screen.findByRole('button', { name: /^保存されたアクション · 1$/ }))
    expect(await screen.findByRole('dialog', { name: '保存されたアクション' })).toBeInTheDocument()
    expect(container.querySelector('.finisher-record__cards .card__name')).toHaveTextContent('決着斬り')
    expect(container.querySelector('[data-afterimage-order="1"]')).not.toBeNull()
    expect(container.querySelector('[data-attack-summary="20(2HIT)"]')).not.toBeNull()
    expect(container.querySelector('[data-attack-summary="8(1HIT)"]')).not.toBeNull()
  })

  it('glows an augmented hand card while its text already shows the new keyword', async () => {
    const hand = [card('hand-a', 'expensive_a'), card('hand-b', 'expensive_b')]
    const initial = battleState({ hand, participants: [participant({ hand, comboGauge: 10 })] })
    const augmentedHand = [
      { ...hand[0], adjustedDescription: '刻印済みの説明。' },
      hand[1],
    ]
    const after = battleState({
      comboGauge: 0,
      hand: augmentedHand,
      participants: [participant({ hand: augmentedHand })],
    })
    const augmentEvent = {
      kind: 'CardAugmented' as const,
      order: 0,
      casterInstanceId: 'hero-1',
      targetInstanceId: 'hand-a',
      amount: 1,
      cardId: null,
      note: 'bipolar:1',
      blockedAmount: null,
      hitIndex: null,
    }
    const actionResponse: BattleActionResponseDto = {
      state: after,
      steps: [{ event: augmentEvent, snapshotAfter: after }],
    }
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/use-ultimate-skill') && init?.method === 'POST') {
        return new Response(JSON.stringify(actionResponse), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const ultimate = await screen.findByRole('button', { name: '奥義（ゲージ6消費）' })
    fireEvent.click(ultimate)

    await waitFor(() => {
      const glowing = container.querySelector('.hand > .card.is-augmenting')
      expect(glowing).not.toBeNull()
      expect(glowing?.textContent).toContain('刻印済みの説明。')
    }, { timeout: 6000 })
  })

  it('glows a card augmented at turn end before the next turn begins', async () => {
    const hand = [card('hand-a', 'expensive_a'), card('hand-b', 'expensive_b')]
    const initial = battleState({ hand, participants: [participant({ hand })] })
    const nextHand = [{ ...hand[0], adjustedDescription: '刻印済みの説明。', retainsAtTurnEnd: true }]
    const after = battleState({
      turn: 2,
      hand: nextHand,
      discardPile: [hand[1]],
      participants: [participant({ hand: nextHand, discardPile: [hand[1]] })],
    })
    const ev = (kind: 'CardAugmented' | 'TurnStart' | 'CharacterTraitTriggered', order: number, target: string | null) => ({
      kind, order, casterInstanceId: 'hero-1', targetInstanceId: target, amount: 1,
      cardId: null, note: kind === 'CardAugmented' ? 'bipolar:1' : kind === 'CharacterTraitTriggered' ? 'breath_shift' : null,
      blockedAmount: null, hitIndex: null,
    })
    const actionResponse: BattleActionResponseDto = {
      state: after,
      steps: [
        // 特性（静でターンを終えた時）の発動 → 手札のアタックに双究 → 次のターン。
        { event: { ...ev('TurnStart', 0, null), kind: 'ParticipantReadyChanged' as const, note: 'player:0' }, snapshotAfter: after },
        { event: { ...ev('TurnStart', 0, null), kind: 'ResolutionStarted' as const, note: 'turn=1' }, snapshotAfter: after },
        { event: { ...ev('TurnStart', 0, null), kind: 'EndTurn' as const }, snapshotAfter: after },
        { event: { ...ev('TurnStart', 0, null), kind: 'EnemyCardAction' as const, casterInstanceId: 'enemy-1', cardId: 'expensive_a' }, snapshotAfter: after },
        { event: { ...ev('TurnStart', 0, null), kind: 'AttackFire' as const, casterInstanceId: 'enemy-1', targetInstanceId: 'hero-1', amount: 3, note: 'all' }, snapshotAfter: after },
        { event: { ...ev('TurnStart', 0, null), kind: 'DealDamage' as const, casterInstanceId: 'enemy-1', targetInstanceId: 'hero-1', amount: 3, note: 'all' }, snapshotAfter: after },
        { event: ev('CharacterTraitTriggered', 0, null), snapshotAfter: after },
        { event: ev('CardAugmented', 1, 'hand-a'), snapshotAfter: after },
        { event: ev('TurnStart', 2, null), snapshotAfter: after },
      ],
    }
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/set-ready') && init?.method === 'POST') {
        return new Response(JSON.stringify(actionResponse), { status: 200 })
      }
      return new Response(JSON.stringify({}), { status: 200 })
    })

    const { container } = renderBattle()
    const ready = await screen.findByRole('button', { name: /READY/ })
    fireEvent.click(ready)

    await waitFor(() => {
      const glowing = container.querySelector('.hand > .card.is-augmenting')
      expect(glowing).not.toBeNull()
      expect(glowing?.textContent).toContain('刻印済みの説明。')
    }, { timeout: 10000 })
  }, 15000)

  it('applies an ultimate ActionResponse through playSteps and refreshes gauge, hand costs, and disabled state', async () => {
    const initial = battleState()
    const afterUltimate = battleState({
      comboGauge: 0,
      hand: initial.hand.map(entry => ({
        ...entry,
        currentCost: 0,
        costOverride: 0,
      })),
    })
    const actionResponse: BattleActionResponseDto = { state: afterUltimate, steps: [] }

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/use-ultimate-skill') && init?.method === 'POST') {
        return new Response(JSON.stringify(actionResponse), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const ultimate = await screen.findByRole('button', {
      name: '奥義（ゲージ6消費）',
    })
    expect(ultimate).toBeEnabled()

    fireEvent.click(ultimate)

    await screen.findByRole('meter', { name: 'ゲージ 0/10' })
    await waitFor(() => expect(ultimate).toBeDisabled())
    const currentCosts = [...container.querySelectorAll<HTMLElement>(
      '.hand .card__cost--current .card__cost-n',
    )]
    const originalCosts = [...container.querySelectorAll<HTMLElement>(
      '.hand .card__cost--orig .card__cost-n',
    )]
    expect(currentCosts.map(element => element.textContent)).toEqual(['0', '0'])
    expect(originalCosts.map(element => element.textContent)).toEqual(['5', '4'])
    const ultimateCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/use-ultimate-skill'))
    expect(ultimateCall).toBeDefined()
    expect(ultimateCall?.[1]).toEqual(expect.objectContaining({ method: 'POST' }))
    expect(JSON.parse(ultimateCall?.[1]?.body as string)).toEqual(expect.objectContaining({
      commandId: expect.stringMatching(/^use-ultimate-skill:/),
    }))
  })

  it('shows an essential portrait cut-in with the character and ultimate names', async () => {
    characterCatalogMock = {
      guardian_mireille: {
        id: 'guardian_mireille',
        name: '守護騎士ミレイユ',
        maxHp: 92,
        startingGold: 1000,
        potionSlotCount: 3,
        heightTier: 5,
        characterClass: 'Guardian',
        deck: [],
        skills: [{
          id: 'ultimate',
          name: '鉄壁反攻',
          energyCost: 0,
          comboGaugeCost: 6,
          oncePerTurn: true,
          usesPerTurn: 1,
          description: '敵単体に自身のブロック分アタック。',
          requiresCardsInHand: false,
        }],
      },
    }
    const guardian = participant({
      characterId: 'guardian_mireille',
      comboGauge: 10,
      hand: battleState().hand,
    })
    const initial = battleState({
      comboGauge: 10,
      participants: [guardian],
    })
    const afterUltimate = battleState({
      ...initial,
      comboGauge: 4,
      allies: [{
        ...initial.allies[0],
        statuses: { strength: 1 },
      }],
      participants: [{
        ...guardian,
        comboGauge: 4,
        usedCharacterSkillIdsThisTurn: ['ultimate'],
      }],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/use-ultimate-skill') && init?.method === 'POST') {
        return new Response(JSON.stringify({
          state: afterUltimate,
          steps: [{
            event: {
              kind: 'UseCharacterSkill',
              order: 0,
              casterInstanceId: 'hero-1',
              targetInstanceId: null,
              amount: 6,
              cardId: null,
              note: 'ultimate',
              blockedAmount: null,
              hitIndex: null,
            },
            snapshotAfter: afterUltimate,
          }, {
            event: {
              kind: 'ApplyStatus',
              order: 1,
              casterInstanceId: 'hero-1',
              targetInstanceId: 'hero-1',
              amount: 1,
              cardId: null,
              note: 'strength',
              blockedAmount: null,
              hitIndex: null,
            },
            snapshotAfter: afterUltimate,
          }],
        } satisfies BattleActionResponseDto), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', {
      name: '奥義：鉄壁反攻（ゲージ6消費）',
    }))

    const cutin = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.character-skill-burst--ultimate')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    expect(cutin).toHaveAttribute('data-character-id', 'guardian_mireille')
    expect(cutin).toHaveAttribute('data-skill-kind', 'ultimate')
    expect(cutin).not.toHaveAttribute('data-presentation', 'flash')
    expect(cutin.style.getPropertyValue('--skill-burst-duration')).toBe('2400ms')
    expect(cutin).toHaveTextContent('奥義')
    expect(cutin).toHaveTextContent('鉄壁反攻')
    const illustration = cutin.querySelector<HTMLImageElement>('.character-skill-burst__art')
    expect(illustration).toHaveAttribute('src', '/assets/ui/battle/guardian_mireille/cutin.png')
    fireEvent.error(illustration!)
    const portrait = cutin.querySelector<HTMLImageElement>('.character-skill-burst__portrait')
    // 専用絵がないときは立ち絵 → 顔絵 → 既定の顔絵。
    expect(portrait).toHaveAttribute('src', '/assets/standing_hd/guardian_mireille.webp')
    expect(portrait).toHaveClass('is-standing')
    expect(screen.queryByText('攻勢を1付与')).toBeNull()

    fireEvent.error(portrait!)
    expect(portrait).toHaveAttribute('src', '/assets/portraits/guardian_mireille.png')
    expect(portrait).not.toHaveClass('is-standing')
    fireEvent.error(portrait!)
    expect(portrait).toHaveAttribute('src', '/assets/portraits/default.png')

    expect(await screen.findByText('攻勢を1付与', {}, { timeout: 3_500 })).toBeInTheDocument()
    await waitFor(() => expect(container.querySelector('.character-skill-burst')).toBeNull())
  })

  it('shows a concrete 400 ProblemDetails title and releases busy so the skill can be retried', async () => {
    const initial = battleState()
    let ultimateRequests = 0
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/use-ultimate-skill') && init?.method === 'POST') {
        ultimateRequests++
        return new Response(JSON.stringify({
          type: 'https://example.test/problems/ultimate',
          title: '奥義を使えません。',
          status: 400,
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/problem+json' },
        })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    renderBattle()
    const ultimate = await screen.findByRole('button', {
      name: '奥義（ゲージ6消費）',
    })
    fireEvent.click(ultimate)

    expect(await screen.findByText('奥義を使えません。')).toHaveClass('battle__error')
    await waitFor(() => expect(ultimate).toBeEnabled())

    fireEvent.click(ultimate)
    await waitFor(() => expect(ultimateRequests).toBe(2))
    await waitFor(() => expect(ultimate).toBeEnabled())
  })

  it('retries the battle finalize after a server error (5xx), but not after a 409', async () => {
    // 続きから開いた時に、戦闘が既に勝敗ずみなら、すぐ確定（finalize）を呼ぶ。
    const won = { ...battleState(), outcome: 'Victory' as const }
    const resolved = vi.fn()
    let finalizeRequests = 0
    let finalizeStatuses = [500, 200]
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(won), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/finalize') && init?.method === 'POST') {
        const status = finalizeStatuses[Math.min(finalizeRequests, finalizeStatuses.length - 1)]
        finalizeRequests++
        return status === 200
          ? new Response(JSON.stringify(snapshot()), { status: 200 })
          : new Response(JSON.stringify({ title: '保存に失敗しました。', status }), {
              status,
              headers: { 'Content-Type': 'application/problem+json' },
            })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const first = render(
      <TooltipHost>
        <BattleScreen accountId="alice" snapshot={snapshot()} onBattleResolved={resolved} />
      </TooltipHost>,
    )
    // 1 回目は 500。少し待ってやり直し、2 回目で通る。
    await waitFor(() => expect(resolved).toHaveBeenCalledTimes(1), { timeout: 3000 })
    expect(finalizeRequests).toBe(2)
    first.unmount()

    // 409（戦闘がもう無い等、やり直しても変わらない返事）は 1 回でやめて、理由を画面に出す。
    finalizeRequests = 0
    finalizeStatuses = [409]
    resolved.mockClear()
    render(
      <TooltipHost>
        <BattleScreen accountId="alice" snapshot={snapshot()} onBattleResolved={resolved} />
      </TooltipHost>,
    )
    expect(await screen.findByText('保存に失敗しました。')).toHaveClass('battle__error')
    expect(finalizeRequests).toBe(1)
    expect(resolved).not.toHaveBeenCalled()
  })

  it('sends only one skill command when the button is clicked twice in the same render', async () => {
    const initial = battleState()
    const afterUltimate = battleState({ comboGauge: 0 })
    let releaseUltimate!: (response: Response) => void
    const pendingUltimate = new Promise<Response>((resolve) => {
      releaseUltimate = resolve
    })
    let ultimateRequests = 0

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/use-ultimate-skill') && init?.method === 'POST') {
        ultimateRequests++
        return pendingUltimate
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    renderBattle()
    const ultimate = await screen.findByRole('button', {
      name: '奥義（ゲージ6消費）',
    })

    // Keep both native clicks in one React batch. The state update is deliberately
    // not committed between them, so this verifies the synchronous ref guard.
    act(() => {
      ultimate.click()
      ultimate.click()
    })

    expect(ultimateRequests).toBe(1)
    releaseUltimate(new Response(JSON.stringify({
      state: afterUltimate,
      steps: [],
    } satisfies BattleActionResponseDto), { status: 200 }))

    await screen.findByRole('meter', { name: 'ゲージ 0/10' })
  })

  it('clears the moving card and releases the command lock after a rejected card play', async () => {
    const initial = battleState({ energy: 10 })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/play-card') && init?.method === 'POST') {
        return new Response(JSON.stringify({
          title: 'カードを使用できません。',
          status: 400,
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/problem+json' },
        })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      queueMicrotask(() => callback(0))
      return 1
    })

    const { container } = renderBattle()
    const endTurnButton = await screen.findByRole('button', { name: 'READY' })
    const handCard = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.hand .card[role="button"]')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })

    fireEvent.click(handCard)
    expect(container.querySelector('.playing-card')).not.toBeNull()
    expect(await screen.findByText('カードを使用できません。')).toHaveClass('battle__error')
    await waitFor(() => expect(container.querySelector('.playing-card')).toBeNull())
    await waitFor(() => expect(endTurnButton).toBeEnabled())
  })

  it('shows an unavailable reason only after the player attempts the card', async () => {
    const initial = battleState({ energy: 0 })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const unavailableCard = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.hand .card[role="button"]')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })

    fireEvent.mouseEnter(unavailableCard)
    expect(container.querySelector('.hand-card-unavailable')).toBeNull()

    // Finish the genuine one-shot hand-entry animation before exercising the
    // rejection animation. Removing the rejection class later must not
    // re-apply card-enter and masquerade as a delayed draw.
    fireEvent.animationEnd(unavailableCard, { animationName: 'card-enter' })
    expect(unavailableCard).not.toHaveClass('is-hand-entering')

    vi.useFakeTimers()
    try {
      fireEvent.click(unavailableCard)
      const reason = container.querySelector('.hand-card-unavailable')
      expect(reason).not.toBeNull()
      expect(reason).toHaveClass('is-visible')
      expect(fetchMock).toHaveBeenCalledTimes(1)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_500)
      })
      expect(container.querySelector('.hand-card-unavailable')).toBeNull()
      expect(unavailableCard).not.toHaveClass('is-hand-entering')
      expect(container.querySelector('.draw-overlay')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders legacy status notes with official Japanese combat feedback', async () => {
    const initial = battleState({ comboGauge: 10 })
    const afterUltimate = battleState({
      comboGauge: 4,
      allies: [{
        ...initial.allies[0],
        statuses: { strength: -2 },
      }],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/use-ultimate-skill') && init?.method === 'POST') {
        return new Response(JSON.stringify({
          state: afterUltimate,
          steps: [{
            event: {
              kind: 'ApplyStatus',
              order: 0,
              casterInstanceId: 'hero-1',
              targetInstanceId: 'hero-1',
              amount: -2,
              cardId: null,
              note: 'strength:start',
              blockedAmount: null,
              hitIndex: null,
            },
            snapshotAfter: afterUltimate,
          }],
        } satisfies BattleActionResponseDto), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    renderBattle()
    fireEvent.click(await screen.findByRole('button', {
      name: '奥義（ゲージ6消費）',
    }))

    expect(await screen.findByText('攻勢が2低下')).toBeInTheDocument()
    expect(screen.queryByText(/strength|start/i)).toBeNull()
  })

  it('keeps the complete card face while playing and centres a randomly exhausted card', async () => {
    const initial = battleState({ energy: 10 })
    const afterPlay = battleState({
      energy: 5,
      hand: [],
      discardPile: [initial.hand[0]],
      exhaustPile: [initial.hand[1]],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/play-card') && init?.method === 'POST') {
        return new Response(JSON.stringify({
          state: afterPlay,
          steps: [],
        } satisfies BattleActionResponseDto), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      queueMicrotask(() => callback(0))
      return 1
    })

    const { container } = renderBattle()
    const sourceCard = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.hand .card[role="button"]')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    fireEvent.click(sourceCard)

    const playing = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.playing-card')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    expect(playing.querySelector('.card__desc')).toHaveTextContent('敵単体に5ダメージ。')
    expect(playing.querySelector('.card__type')).toHaveTextContent('ATTACK')

    const exhausted = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.effect-exhaust-card')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    expect(exhausted).toHaveAttribute('data-animation-kind', 'effect-exhaust')
    expect(exhausted.style.getPropertyValue('--exhaust-center-x')).toBe('640px')
    expect(exhausted.style.getPropertyValue('--exhaust-center-y')).toBe('360px')
    expect(exhausted.querySelector('.card__desc')).toHaveTextContent('4ブロック。')
    expect(exhausted.querySelector('.card__type')).toHaveTextContent('SKILL')
  })

  it('uses the same centred exhaust overlay after a manual card choice', async () => {
    const base = battleState({ energy: 10 })
    const initial = battleState({
      energy: 10,
      pendingCardPlay: {
        cardInstanceId: 'hand-a',
        effectIndex: 0,
        choice: {
          action: 'exhaustCard',
          pile: 'hand',
          count: 1,
          candidateInstanceIds: ['hand-b'],
        },
      },
    })
    const afterChoice = battleState({
      energy: 5,
      hand: [],
      discardPile: [base.hand[0]],
      exhaustPile: [base.hand[1]],
      pendingCardPlay: null,
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/resolve-card-choice') && init?.method === 'POST') {
        return new Response(JSON.stringify({
          state: afterChoice,
          steps: [],
        } satisfies BattleActionResponseDto), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const candidate = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.ccm-hand__card.is-candidate')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    fireEvent.click(candidate)
    fireEvent.click(screen.getByRole('button', { name: '確定' }))

    const exhausted = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.effect-exhaust-card')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    expect(exhausted.style.getPropertyValue('--exhaust-center-x')).toBe('640px')
    expect(exhausted.style.getPropertyValue('--exhaust-center-y')).toBe('360px')
    expect(exhausted.querySelector('.card__name')).toHaveTextContent('高コストB')
    expect(exhausted.querySelector('.card__desc')).toHaveTextContent('4ブロック。')
  })

  it('holds a triggered Contingency through reconnect and choice, then moves it on resolution', async () => {
    const base = battleState({ energy: 10 })
    const contingencyCard: BattleCardInstanceDto = {
      instanceId: 'pending-contingency',
      cardDefinitionId: 'catalog-not-loaded-contingency',
      isUpgraded: false,
      originalCost: 2,
      currentCost: 2,
      costOverride: null,
      adjustedDescription: '[K:contingency]：相手のアタック時。1枚捨てる。',
      adjustedUpgradedDescription: null,
    }
    const candidate = base.hand[1]
    const initial = battleState({
      energy: 10,
      hand: [candidate],
      exhaustPile: [contingencyCard],
      pendingCardPlay: {
        cardInstanceId: contingencyCard.instanceId,
        effectIndex: 0,
        choice: {
          action: 'discard',
          pile: 'hand',
          count: 1,
          candidateInstanceIds: [candidate.instanceId],
        },
      },
    })
    const completed = battleState({
      energy: 10,
      hand: [],
      discardPile: [candidate, contingencyCard],
      exhaustPile: [],
      pendingCardPlay: null,
    })
    const replayCard: BattleReplayCardDto = {
      cardInstanceId: contingencyCard.instanceId,
      definitionId: contingencyCard.cardDefinitionId,
      displayName: '迎撃伏策',
      cardType: 'Skill',
      rarity: 'Common',
      isUpgraded: false,
      originalCost: 2,
      currentCost: 2,
      paidCost: 0,
      description: contingencyCard.adjustedDescription!,
      costChanges: [],
      poolClass: 'Tactician',
    }
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/resolve-card-choice') && init?.method === 'POST') {
        return new Response(JSON.stringify({
          state: completed,
          steps: [{
            event: {
              kind: 'ContingencyResolved',
              order: 0,
              casterInstanceId: 'hero-1',
              targetInstanceId: null,
              amount: null,
              cardId: contingencyCard.cardDefinitionId,
              note: 'discard',
              blockedAmount: null,
              hitIndex: null,
              damageType: null,
              source: null,
              causeChain: [],
              actualHpLoss: null,
              overkill: null,
              hitLanded: null,
              card: replayCard,
            },
            snapshotAfter: completed,
          }],
        } satisfies BattleActionResponseDto), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const held = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(
        '[data-reenact-card="pending-contingency"]',
      )
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    expect(held).toHaveAttribute('data-reenact-stage', 'holding')
    expect(held).toHaveAttribute('data-reenact-movement', 'contingency-discard')

    const candidateElement = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.ccm-hand__card.is-candidate')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    fireEvent.click(candidateElement)
    expect(container.querySelector('[data-reenact-card="pending-contingency"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '確定' }))

    const leaving = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(
        '[data-reenact-card="pending-contingency"]',
      )
      expect(element).toHaveAttribute('data-reenact-stage', 'leaving')
      return element as HTMLElement
    })
    expect(leaving).toHaveAttribute('data-reenact-movement', 'contingency-discard')
    await waitFor(() => {
      expect(container.querySelector('[data-reenact-card="pending-contingency"]')).toBeNull()
    })
  })

  it.each(['discard', 'exhaust'] as const)('空の手札に取り出した消耗カードを使うと通常の行き先（%s）へ移る', async destination => {
    const added = {
      ...card('pack:player:0:7', 'expensive_a'), consumable: true,
      adjustedDescription: destination === 'exhaust' ? '[K:exhaust]/[K:consumable]' : '[K:consumable]',
    }
    const initial = battleState({
      hand: [], energy: 5, actionRevision: 10,
      backpack: {
        width: 3, height: 3, items: [{
          id: 7, definitionId: 'expensive_a', position: { x: 0, y: 0 }, origin: 'Stored', shape: '##/##/##',
          consumable: true, card: { id: 'expensive_a', upgraded: false },
        }],
        cards: { 7: added },
      },
    })
    const taken = battleState({ hand: [added], energy: 5, actionRevision: 11 })
    const played = battleState({
      hand: [], energy: 0, actionRevision: 12,
      ...(destination === 'exhaust' ? { exhaustPile: [added] } : { discardPile: [added] }),
    })
    const posts: { path: string; body: unknown }[] = []
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'GET') return new Response(JSON.stringify(initial))
      posts.push({ path: url.split('/battle/')[1], body: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify({ state: posts.length === 1 ? taken : played, steps: [] }))
    })
    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'バックパック' }))
    fireEvent.click(screen.getByRole('button', { name: '手札に加える' }))
    await waitFor(() => expect(container.querySelector('.pack-layer')).toBeNull())
    expect(posts).toEqual([{ path: 'backpack', body: expect.objectContaining({
      action: 'addToHand', itemId: 7, expectedRevision: 10,
    }) }])
    const hand = container.querySelector<HTMLElement>('.hand .card')!
    expect(hand).toHaveTextContent('消耗')
    fireEvent.click(hand)
    await waitFor(() => expect(container.querySelector('.playing-card')).toHaveAttribute('data-leaving-mode', destination))
    await waitFor(() => expect(container.querySelector('.playing-card')).toBeNull(), { timeout: 2000 })
    expect(posts).toHaveLength(2)
    expect(posts[1]).toMatchObject({ path: 'play-card', body: { handIndex: 0, cardInstanceId: added.instanceId, expectedRevision: 11 } })
    expect(container.querySelector('.hand .card')).toBeNull()
  })

  it('uses the DTO description to spin a Contingency into Exhaust before catalog data exists', async () => {
    const fallbackCard: BattleCardInstanceDto = {
      instanceId: 'dto-only-contingency',
      cardDefinitionId: 'catalog-not-loaded-contingency',
      isUpgraded: false,
      originalCost: 1,
      currentCost: 1,
      costOverride: null,
      adjustedDescription: '[K:contingency]：ターン開始時。1ブロック。',
      adjustedUpgradedDescription: null,
    }
    const initial = battleState({ energy: 10, hand: [fallbackCard] })
    const completed = battleState({
      energy: 9,
      hand: [],
      exhaustPile: [{ ...fallbackCard, isContingencyArmed: true }],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/play-card') && init?.method === 'POST') {
        return new Response(JSON.stringify({
          state: completed,
          steps: [],
        } satisfies BattleActionResponseDto), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const handCard = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.hand .card[role="button"]')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    fireEvent.click(handCard)

    const playing = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.playing-card')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    expect(playing).toHaveAttribute('data-leaving-mode', 'exhaust')

    // Let the asynchronous play pipeline finish before this test releases the
    // shared fetch mock. Otherwise its delayed POST can leak into the next
    // command-lock test while the card is still in the centering animation.
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([input, init]) =>
        String(input).endsWith('/runs/current/battle/play-card')
          && (init as RequestInit | undefined)?.method === 'POST',
      )).toBe(true)
    })
    await waitFor(() => {
      expect(container.querySelector('.playing-card')).toBeNull()
    })
  })

  it('blocks end-turn and skill commands from the first frame of a card animation', async () => {
    const initial = battleState({ energy: 10 })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })
    // Hold the card at its first animation frame. This isolates the exact window
    // that previously existed before withBusy acquired its lock.
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))

    const { container, unmount } = renderBattle()
    const endTurnButton = await screen.findByRole('button', { name: 'READY' })
    const tacticalButton = screen.getByRole('button', {
      name: '戦技（ゲージ3消費）',
    })
    const handCard = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.hand .card[role="button"]')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })

    act(() => {
      handCard.click()
      endTurnButton.click()
      tacticalButton.click()
    })

    const postRequests = fetchMock.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
    )
    expect(postRequests).toHaveLength(0)
    expect(container.querySelector('.playing-card')).not.toBeNull()
    unmount()
  })
})

describe('BattleScreen participant Ready and replay integration', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('opens a CPU ally feed and switches the resource HUD to its frozen participant view', async () => {
    const wispActor = { ...actor('wisp-1', 'wisp', 'Ally'), slotIndex: 1, maxHp: 30, currentHp: 30 }
    const cpuHand = [card('spark-1', 'expensive_a', 1)]
    const cpuBefore = participant({
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      controllerKind: 'Cpu',
      ownerPlayerSlot: 0,
      characterId: 'wisp',
      energy: 2,
      energyPerTurn: 1,
      drawPerTurn: 3,
      hand: cpuHand,
      comboCount: 0,
      maxComboThisTurn: 0,
      comboGauge: 2,
      isReady: false,
    })
    const cpuAfter = participant({
      ...cpuBefore,
      energy: 1,
      hand: [],
      discardPile: cpuHand,
      comboCount: 1,
      maxComboThisTurn: 2,
      isReady: true,
    })
    const primary = participant({ hand: battleState().hand })
    const wispActorAfter = {
      ...wispActor,
      attackSingleDisplay: 3,
      intent: {
        attackSingle: 3,
        attackRandom: null,
        attackAll: null,
        attackHits: 1,
        attackSingleHits: 1,
        attackRandomHits: null,
        attackAllHits: null,
        block: null,
        hasBuff: false,
        hasDebuff: false,
        hasHeal: false,
      },
    }
    const initial = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), wispActorAfter],
      // The live state is already later than the replayed action: its target died.
      enemies: [],
      actionRevision: 3,
      participants: [
        primary,
        cpuAfter,
      ],
    })
    const decisionBefore = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), wispActor],
      enemies: [actor('enemy-1', 'slime', 'Enemy')],
      actionRevision: 2,
      participants: [primary, cpuBefore],
    })
    const replay = {
      fromSequenceExclusive: 0,
      latestSequence: 1,
      returnedThroughSequence: 1,
      turn: 1,
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      feedState: 'ready',
      isReady: true,
      isComplete: false,
      participantFeeds: [],
      entries: [{
        sequence: 1,
        turn: 1,
        commandId: 'cpu-1',
        kind: 'playCard',
        viewKind: 'action',
        participantId: 'cpu:wisp-1',
        actorInstanceId: 'wisp-1',
        revisionBefore: 2,
        revisionAfter: 3,
        card: {
          cardInstanceId: 'spark-1',
          definitionId: 'wisp_spark',
          displayName: '火花',
          cardType: 'Attack',
          rarity: 'Token',
          isUpgraded: false,
          originalCost: 1,
          currentCost: 1,
          paidCost: 1,
          description: '敵単体に3アタック。',
          costChanges: [],
        },
        targetActorInstanceIds: ['enemy-1'],
        effects: [],
        intents: [{
          kind: 'attack',
          scope: 'single',
          amount: 3,
          hits: 1,
          targetParticipantId: null,
          targetActorInstanceId: 'enemy-1',
        }],
        feedChanges: [],
        isResolution: false,
        note: null,
        stateBefore: decisionBefore,
        stateAfter: initial,
        source: {
          actorInstanceId: 'wisp-1',
          actorDisplayName: 'ウィスプ',
          actionKind: 'card',
          actionDefinitionId: 'wisp_spark',
          actionDisplayName: '火花',
        },
      }],
    }

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.includes('/runs/current/battle/replay?') && init?.method === 'GET') {
        return new Response(JSON.stringify(replay), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'ウィスプの行動を見る' }))
    await screen.findByLabelText('ウィスプの行動再生')
    // 「行動」は押した状態になり、もう一度押すと元の戦闘へ戻る（右上の × まで行かなくてよい）。
    const pressed = screen.getByRole('button', { name: 'ウィスプの行動を見る' })
    expect(pressed).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(pressed)
    await waitFor(() => expect(screen.queryByLabelText('ウィスプの行動再生')).toBeNull())
    fireEvent.click(await screen.findByRole('button', { name: 'ウィスプの行動を見る' }))
    await screen.findByLabelText('ウィスプの行動再生')
    // 開いた時は再生せず、カードを使う前の状態で止まっている（2026-12-03〜）。
    await waitFor(() => expect(screen.getByRole('button', { name: '再生' })).toBeEnabled())

    expect(screen.getByRole('button', {
      name: '戦技：燐火の構え（ゲージ2消費）',
    })).toBeDisabled()
    expect(screen.getByRole('button', {
      name: '奥義：星火爆発（ゲージ5消費）',
    })).toBeDisabled()

    expect(container.querySelector('.energy__cur')).toHaveTextContent('2')
    expect(container.querySelector('.battle__combo-current')).toHaveTextContent('0')
    expect(screen.getByText('高コストA')).toBeInTheDocument()
    expect(container.querySelectorAll(
      '.battle__side--enemy .battle__slot[data-occupied="1"]',
    )).toHaveLength(1)

    // 止まったまま「ひとつ後」で最後の行動まで進める。
    for (let i = 0; i < 10 && screen.getByRole('button', { name: 'ひとつ後' }).hasAttribute('disabled') === false; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'ひとつ後' }))
    }

    expect(container.querySelector('.energy__cur')).toHaveTextContent('1')
    expect(container.querySelector('.battle__combo-current')).toHaveTextContent('1')
    expect(screen.queryByText('高コストA')).not.toBeInTheDocument()
    expect(container.querySelectorAll(
      '.battle__side--enemy .battle__slot[data-occupied="1"]',
    )).toHaveLength(0)
    expect(container.querySelector('[data-replay-view="source-card"]')).not.toBeNull()
    expect(screen.getAllByText('火花')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '行動再生を閉じる' }))
    await waitFor(() => expect(screen.queryByLabelText('ウィスプの行動再生')).not.toBeInTheDocument())
  })

  it('pops a reenacted card exactly once without removing its source from the hand', async () => {
    const wispActor = {
      ...actor('wisp-1', 'wisp', 'Ally'),
      slotIndex: 1,
      currentHp: 30,
      maxHp: 30,
    }
    const sourceCard = card('source-stays-in-hand', 'expensive_a', 1)
    const primary = participant({ hand: battleState().hand })
    const cpuOwner = participant({
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      controllerKind: 'Cpu',
      ownerPlayerSlot: 0,
      characterId: 'wisp',
      hand: [sourceCard],
      isReady: true,
    })
    const frozen = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), wispActor],
      participants: [primary, cpuOwner],
      actionRevision: 2,
    })
    const reenactedCard = {
      cardInstanceId: sourceCard.instanceId,
      definitionId: sourceCard.cardDefinitionId,
      displayName: '残光の一撃',
      cardType: 'Attack',
      rarity: 'Rare',
      isUpgraded: true,
      originalCost: 4,
      currentCost: 4,
      paidCost: 0,
      description: '敵単体に12アタック。',
      costChanges: [],
      poolClass: 'Striker',
    }
    const replay = {
      fromSequenceExclusive: 0,
      latestSequence: 1,
      returnedThroughSequence: 1,
      turn: 1,
      participantId: cpuOwner.participantId,
      actorInstanceId: cpuOwner.actorInstanceId,
      feedState: 'complete',
      isReady: true,
      isComplete: true,
      participantFeeds: [],
      entries: [{
        sequence: 1,
        turn: 1,
        commandId: 'afterimage-reenact',
        kind: 'resolution',
        viewKind: 'resolution',
        participantId: cpuOwner.participantId,
        actorInstanceId: cpuOwner.actorInstanceId,
        revisionBefore: 2,
        revisionAfter: 2,
        card: null,
        targetActorInstanceIds: [],
        effects: [{
          kind: 'ReenactCardEffects',
          sourceActorInstanceId: cpuOwner.actorInstanceId,
          targetParticipantId: null,
          targetActorInstanceId: null,
          amount: null,
          statusId: null,
          description: '残光',
          cardDefinitionId: sourceCard.cardDefinitionId,
          cardInstanceId: sourceCard.instanceId,
          card: reenactedCard,
        }],
        intents: [],
        feedChanges: [],
        isResolution: true,
        note: null,
        stateBefore: frozen,
        stateAfter: frozen,
        source: {
          actorInstanceId: cpuOwner.actorInstanceId,
          actorDisplayName: 'ウィスプ',
          actionKind: 'resolution',
          actionDefinitionId: null,
          actionDisplayName: '残光',
        },
      }],
    }
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(frozen), { status: 200 })
      }
      if (url.includes('/runs/current/battle/replay?') && init?.method === 'GET') {
        return new Response(JSON.stringify(replay), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    let reenactMounts = 0
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue
          if (node.matches('.reenact-card')) reenactMounts += 1
          reenactMounts += node.querySelectorAll('.reenact-card').length
        }
      }
    })
    observer.observe(container, { childList: true, subtree: true })

    fireEvent.click(await screen.findByRole('button', { name: /行動を見る/ }))
    // 行動の確認は、開いた時はカードを使う前の状態で止まっている。「再生」で再生する（2026-12-03〜）。
    await waitFor(() => expect(screen.getByRole('button', { name: '再生' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: '再生' }))
    const reenact = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(
        '[data-reenact-card="source-stays-in-hand"]',
      )
      expect(element).not.toBeNull()
      return element as HTMLElement
    }, { timeout: 2_500 })

    expect(reenact.querySelector('.card__name')).toHaveTextContent('残光の一撃')
    expect(container.querySelector('.playing-card')).toBeNull()
    expect(container.querySelectorAll('.hand .card')).toHaveLength(1)
    await waitFor(() => {
      expect(container.querySelector('.reenact-card')).toBeNull()
    }, { timeout: 2_000 })
    observer.disconnect()
    expect(reenactMounts).toBe(1)
    expect(container.querySelectorAll('.hand .card')).toHaveLength(1)
  })

  it('replays a decision card, then shared multi-hit resolution with progressive motion and HP', async () => {
    const wisp = { ...actor('wisp-1', 'wisp', 'Ally'), slotIndex: 1, currentHp: 30, maxHp: 30 }
    const enemyBefore = { ...actor('enemy-1', 'slime', 'Enemy'), currentHp: 30, blockDisplay: 2 }
    const enemyAfter = { ...enemyBefore, currentHp: 18, blockDisplay: 0 }
    const cpuCard = { ...card('spark-1', 'expensive_a', 1), consumable: true }
    const primary = participant({ hand: battleState().hand })
    const cpuBefore = participant({
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      controllerKind: 'Cpu',
      ownerPlayerSlot: 0,
      characterId: 'wisp',
      energy: 2,
      energyPerTurn: 1,
      hand: [cpuCard],
    })
    const cpuAfterCard = participant({
      ...cpuBefore,
      energy: 1,
      hand: [],
      discardPile: [cpuCard],
      comboCount: 1,
      maxComboThisTurn: 1,
    })
    const before = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), wisp],
      enemies: [enemyBefore],
      participants: [primary, cpuBefore],
      actionRevision: 1,
    })
    const afterCard = battleState({
      ...before,
      participants: [primary, cpuAfterCard],
      actionRevision: 2,
    })
    const afterResolution = battleState({
      ...afterCard,
      enemies: [enemyAfter],
      actionRevision: 3,
    })
    const commonEffect = {
      sourceActorInstanceId: 'wisp-1',
      targetParticipantId: null,
      targetActorInstanceId: 'enemy-1',
      statusId: null,
      description: null,
      hitLanded: true,
    }
    const replay = {
      fromSequenceExclusive: 0,
      latestSequence: 2,
      returnedThroughSequence: 2,
      turn: 1,
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      feedState: 'complete',
      isReady: true,
      isComplete: true,
      participantFeeds: [],
      entries: [
        {
          sequence: 1,
          turn: 1,
          commandId: 'cpu-card',
          kind: 'playCard',
          viewKind: 'action',
          participantId: 'cpu:wisp-1',
          actorInstanceId: 'wisp-1',
          revisionBefore: 1,
          revisionAfter: 2,
          card: {
            cardInstanceId: 'spark-1',
            definitionId: 'wisp_spark',
            displayName: '火花',
            cardType: 'Attack',
            rarity: 'Token',
            isUpgraded: false,
            originalCost: 1,
            currentCost: 1,
            paidCost: 1,
            description: '[K:consumable]\n敵単体に9アタック。',
            costChanges: [],
          },
          targetActorInstanceIds: ['enemy-1'],
          effects: [],
          intents: [],
          feedChanges: [],
          isResolution: false,
          note: null,
          stateBefore: before,
          stateAfter: afterCard,
          source: {
            actorInstanceId: 'wisp-1',
            actorDisplayName: 'ウィスプ',
            actionKind: 'card',
            actionDefinitionId: 'wisp_spark',
            actionDisplayName: '火花',
          },
        },
        {
          sequence: 2,
          turn: 1,
          commandId: 'shared-resolution',
          kind: 'resolution',
          viewKind: 'resolution',
          participantId: null,
          actorInstanceId: null,
          revisionBefore: 2,
          revisionAfter: 3,
          card: null,
          targetActorInstanceIds: ['enemy-1'],
          effects: [
            { ...commonEffect, kind: 'AttackFire', amount: 9, hitIndex: 0 },
            {
              ...commonEffect,
              kind: 'DealDamage',
              amount: 7,
              actualHpLoss: 7,
              blockedAmount: 2,
              hitIndex: 0,
            },
            { ...commonEffect, kind: 'AttackFire', amount: 5, hitIndex: 1 },
            {
              ...commonEffect,
              kind: 'DealDamage',
              amount: 5,
              actualHpLoss: 5,
              blockedAmount: 0,
              hitIndex: 1,
            },
          ],
          intents: [],
          feedChanges: [],
          isResolution: true,
          note: null,
          stateBefore: afterCard,
          stateAfter: afterResolution,
          source: {
            actorInstanceId: 'wisp-1',
            actorDisplayName: 'ウィスプ',
            actionKind: 'resolution',
            actionDefinitionId: null,
            actionDisplayName: '攻撃解決',
          },
        },
      ],
    }

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(afterResolution), { status: 200 })
      }
      if (url.includes('/runs/current/battle/replay?') && init?.method === 'GET') {
        return new Response(JSON.stringify(replay), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'ウィスプの行動を見る' }))
    // 行動の確認は、開いた時はカードを使う前の状態で止まっている。「再生」で再生する（2026-12-03〜）。
    await waitFor(() => expect(screen.getByRole('button', { name: '再生' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: '再生' }))

    const replayCard = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(
        '.playing-card[data-replay-action="card"]',
      )
      expect(element).not.toBeNull()
      return element as HTMLElement
    }, { timeout: 2_500 })
    expect(replayCard.querySelector('.card__name')).toHaveTextContent('火花')
    expect(replayCard).toHaveAttribute('data-leaving-mode', 'discard')
    expect(replayCard.querySelector('.card__desc')).toHaveTextContent('消耗')
    expect(replayCard.querySelector('.card__desc')).toHaveTextContent('敵単体に9アタック。')
    // The source card is already represented by the central playback card;
    // it must not remain duplicated in the participant hand.
    expect(container.querySelectorAll('.hand .card .card__name')).toHaveLength(0)

    await waitFor(() => {
      expect(container.querySelector(
        '.battle__side--player .battle__slot.is-attacking-enemy',
      )).not.toBeNull()
    }, { timeout: 2_000 })
    await waitFor(() => {
      expect(container.querySelector(
        '.battle__side--enemy .battle__slot.is-hit',
      )).not.toBeNull()
      expect(screen.getByText('23/30')).toBeInTheDocument()
    }, { timeout: 2_000 })
    await waitFor(() => expect(screen.getByText('18/30')).toBeInTheDocument(), {
      timeout: 2_000,
    })
    expect(container.querySelector('.playing-card[data-replay-action="card"]')).toBeNull()
  })

  it('toggles Ready and unready with optimistic action revisions', async () => {
    const human = participant({ isReady: false, hand: battleState().hand })
    const initial = battleState({ actionRevision: 7, participants: [human] })
    const readyState = battleState({
      actionRevision: 8,
      participants: [{ ...human, isReady: true }],
    })
    const liveState = battleState({
      actionRevision: 9,
      participants: [{ ...human, isReady: false }],
    })
    let readyRequests = 0
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/set-ready') && init?.method === 'POST') {
        readyRequests++
        return new Response(JSON.stringify({
          state: readyRequests === 1 ? readyState : liveState,
          steps: [],
        }), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'READY' }))
    const unready = await screen.findByRole('button', { name: 'READY 解除' })
    expect(unready).toHaveAttribute('aria-pressed', 'true')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual(expect.objectContaining({
      participantId: 'player:0',
      actorInstanceId: 'hero-1',
      isReady: true,
      expectedRevision: 7,
      commandId: expect.stringMatching(/^ready:/),
    }))

    fireEvent.click(unready)
    await screen.findByRole('button', { name: 'READY' })
    expect(JSON.parse(fetchMock.mock.calls[2][1].body as string)).toEqual(expect.objectContaining({
      participantId: 'player:0',
      actorInstanceId: 'hero-1',
      isReady: false,
      expectedRevision: 8,
      commandId: expect.stringMatching(/^ready:/),
    }))
  })

  it('keeps the player marked READY while same-turn resolution is animating', async () => {
    const human = participant({ isReady: false, hand: battleState().hand })
    const initial = battleState({ actionRevision: 7, participants: [human] })
    // The server may already have reset the participant flag by the time the
    // response reaches the client, while the current turn's attack steps are
    // still being shown. The local READY intent must bridge that interval.
    const resolving = battleState({
      phase: 'PlayerInput',
      actionRevision: 8,
      participants: [{ ...human, isReady: false }],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/set-ready') && init?.method === 'POST') {
        return new Response(JSON.stringify({ state: resolving, steps: [] }), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'READY' }))

    await waitFor(() => {
      const readiness = container.querySelector<HTMLElement>('.status-readiness')
      expect(readiness).not.toBeNull()
      expect(readiness).toHaveAttribute('data-ready', 'true')
      expect(readiness).toHaveTextContent('READY')
    })
  })

  it('puts the summoned ally in the back row and sends it as DTO array index 1', async () => {
    const human = participant({ hand: battleState().hand })
    const survivingSummon = {
      ...actor('wisp-slot-2', 'wisp', 'Ally'),
      slotIndex: 2,
      currentHp: 30,
      maxHp: 30,
    }
    const initial = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), survivingSummon],
      targetAllyIndex: 0,
      actionRevision: 4,
      participants: [human],
    })
    const selected = battleState({
      ...initial,
      targetAllyIndex: 1,
      actionRevision: 5,
      participants: [{ ...human, targetAllyIndex: 1 }],
    })

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.endsWith('/runs/current/battle/set-target') && init?.method === 'POST') {
        return new Response(JSON.stringify(selected), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const slots = await waitFor(() => {
      const result = container.querySelectorAll<HTMLElement>(
        '.battle__side--player > .battle__slot',
      )
      // 前の列は主人公だけの 4 枠。呼んだユニットは、その後ろ（奥）の列。
      expect(result).toHaveLength(5)
      return result
    })
    expect(slots[0]).toHaveAttribute('data-occupied', '1')
    expect(slots[0]).not.toHaveClass('battle__slot--back')
    expect(slots[1]).toHaveAttribute('data-occupied', '0')
    expect(slots[4]).toHaveAttribute('data-actor-id', 'wisp-slot-2')
    expect(slots[4]).toHaveClass('battle__slot--back')
    // 主人公と、その後ろの枠の間（枠 100px + 間 6px の半分）。
    expect(slots[4].style.getPropertyValue('--back-row-offset')).toBe('53px')

    fireEvent.click(slots[4])
    await waitFor(() => {
      const targetCall = fetchMock.mock.calls.find(([input, init]) =>
        String(input).endsWith('/runs/current/battle/set-target')
        && (init as RequestInit | undefined)?.method === 'POST')
      expect(targetCall).toBeDefined()
      expect(JSON.parse((targetCall![1] as RequestInit).body as string)).toEqual(
        expect.objectContaining({
          side: 'Ally',
          // Core/DTO target contract is array index, not the place on screen.
          slotIndex: 1,
        }),
      )
    })
  })

  it('labels actor size classes and keeps an airborne summon in the air inside its art', async () => {
    const wisp = {
      ...actor('wisp-airborne', 'wisp', 'Ally'),
      slotIndex: 1,
      currentHp: 30,
      maxHp: 30,
    }
    const initial = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), wisp],
    })
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const airborne = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('[data-actor-id="wisp-airborne"]')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    const hero = container.querySelector<HTMLElement>('[data-actor-id="hero-1"]')

    expect(hero).toHaveAttribute('data-size-class', 'medium')
    expect(hero).toHaveAttribute('data-airborne', 'false')
    expect(airborne).toHaveAttribute('data-size-class', 'small')
    expect(airborne).toHaveAttribute('data-airborne', 'true')
    // 新規格では浮き具合は絵の中に描かれているので、表示側では持ち上げない（影は地面のまま）。
    expect(airborne.style.getPropertyValue('--sprite-lift')).toBe('0px')
    expect(airborne.querySelector('.sprite-shadow')).not.toBeNull()
  })

  it('resumes tail-follow playback when a READY feed reopens LIVE with an appended action', async () => {
    const wispActor = {
      ...actor('wisp-1', 'wisp', 'Ally'),
      slotIndex: 1,
      currentHp: 30,
      maxHp: 30,
    }
    const primary = participant({ hand: battleState().hand })
    const cpuOwner = participant({
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      controllerKind: 'Cpu',
      ownerPlayerSlot: 0,
      characterId: 'wisp',
      isReady: true,
    })
    const initial = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), wispActor],
      participants: [primary, cpuOwner],
      actionRevision: 1,
    })
    const after = battleState({
      ...initial,
      participants: [primary, { ...cpuOwner, energy: 1, isReady: false }],
      actionRevision: 2,
    })
    const appendedEntry = {
      sequence: 2,
      entryId: 'appended-after-ready',
      turn: 1,
      commandId: 'appended-after-ready',
      kind: 'playCard',
      viewKind: 'action',
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      revisionBefore: 1,
      revisionAfter: 2,
      card: {
        cardInstanceId: 'new-card',
        definitionId: 'wisp_spark',
        displayName: '追加の火花',
        cardType: 'Attack',
        rarity: 'Token',
        isUpgraded: false,
        originalCost: 1,
        currentCost: 1,
        paidCost: 1,
        description: '敵単体に3アタック。',
        costChanges: [],
      },
      targetActorInstanceIds: ['enemy-1'],
      effects: [],
      intents: [],
      feedChanges: [],
      isResolution: false,
      note: null,
      stateBefore: initial,
      stateAfter: after,
      source: {
        actorInstanceId: 'wisp-1',
        actorDisplayName: 'ウィスプ',
        actionKind: 'card',
        actionDefinitionId: 'wisp_spark',
        actionDisplayName: '追加の火花',
      },
    }
    let replayRequests = 0
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(initial), { status: 200 })
      }
      if (url.includes('/runs/current/battle/replay?') && init?.method === 'GET') {
        replayRequests += 1
        const hasAppend = replayRequests > 1
        return new Response(JSON.stringify({
          fromSequenceExclusive: hasAppend ? 0 : 0,
          latestSequence: hasAppend ? 2 : 0,
          returnedThroughSequence: hasAppend ? 2 : 0,
          turn: 1,
          participantId: 'cpu:wisp-1',
          actorInstanceId: 'wisp-1',
          feedState: hasAppend ? 'live' : 'ready',
          isReady: !hasAppend,
          isComplete: false,
          participantFeeds: [],
          entries: hasAppend ? [appendedEntry] : [],
        }), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const openReplay = await screen.findByRole('button', { name: 'ウィスプの行動を見る' })
    vi.useFakeTimers()
    await act(async () => {
      fireEvent.click(openReplay)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
      await Promise.resolve()
    })
    expect(replayRequests).toBeGreaterThanOrEqual(2)
    // 届いた行動は勝手に再生しない（開いた時の状態で止まったまま）。「再生」で再生する。
    expect(screen.getByRole('button', { name: '再生' })).toBeEnabled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '再生' }))
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: '停止' })).toBeInTheDocument()
    expect(container.querySelector(
      '.playing-card[data-replay-action="card"]',
    )).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '行動再生を閉じる' }))
  })

  it('auto-plays appended COMPLETE resolution and stages multi-hit hero HP in the TopBar', async () => {
    const hero = actor('hero-1', 'hero', 'Ally')
    const wispActor = {
      ...actor('wisp-1', 'wisp', 'Ally'),
      slotIndex: 1,
      currentHp: 30,
      maxHp: 30,
    }
    const enemy = actor('enemy-1', 'slime', 'Enemy')
    const primary = participant({ hand: battleState().hand })
    const cpuOwner = participant({
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      controllerKind: 'Cpu',
      ownerPlayerSlot: 0,
      characterId: 'wisp',
      isReady: true,
    })
    const before = battleState({
      allies: [hero, wispActor],
      enemies: [enemy],
      participants: [primary, cpuOwner],
      actionRevision: 1,
    })
    const after = battleState({
      ...before,
      allies: [{ ...hero, currentHp: 70 }, wispActor],
      actionRevision: 2,
    })
    const commonEffect = {
      sourceActorInstanceId: 'enemy-1',
      targetParticipantId: 'player:0',
      targetActorInstanceId: 'hero-1',
      statusId: null,
      description: null,
      hitLanded: true,
    }
    const resolution = {
      sequence: 2,
      entryId: 'complete-resolution',
      turn: 1,
      commandId: 'complete-resolution',
      kind: 'resolution',
      viewKind: 'resolution',
      participantId: null,
      actorInstanceId: null,
      revisionBefore: 1,
      revisionAfter: 2,
      card: null,
      targetActorInstanceIds: ['hero-1'],
      effects: [
        { ...commonEffect, kind: 'AttackFire', amount: 7, hitIndex: 0 },
        {
          ...commonEffect,
          kind: 'DealDamage',
          amount: 5,
          actualHpLoss: 5,
          blockedAmount: 2,
          hitIndex: 0,
        },
        { ...commonEffect, kind: 'AttackFire', amount: 5, hitIndex: 1 },
        {
          ...commonEffect,
          kind: 'DealDamage',
          amount: 5,
          actualHpLoss: 5,
          blockedAmount: 0,
          hitIndex: 1,
        },
      ],
      intents: [],
      feedChanges: [],
      isResolution: true,
      note: null,
      stateBefore: before,
      stateAfter: after,
      source: {
        actorInstanceId: 'enemy-1',
        actorDisplayName: 'スライム',
        actionKind: 'resolution',
        actionDefinitionId: null,
        actionDisplayName: '攻撃解決',
      },
    }
    let replayRequests = 0
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(before), { status: 200 })
      }
      if (url.includes('/runs/current/battle/replay?') && init?.method === 'GET') {
        replayRequests += 1
        const complete = replayRequests > 1
        return new Response(JSON.stringify({
          fromSequenceExclusive: 0,
          latestSequence: complete ? 2 : 0,
          returnedThroughSequence: complete ? 2 : 0,
          turn: 1,
          participantId: 'cpu:wisp-1',
          actorInstanceId: 'wisp-1',
          feedState: complete ? 'complete' : 'ready',
          isReady: true,
          isComplete: complete,
          participantFeeds: [],
          entries: complete ? [resolution] : [],
        }), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    const openReplay = await screen.findByRole('button', { name: 'ウィスプの行動を見る' })
    vi.useFakeTimers()
    await act(async () => {
      fireEvent.click(openReplay)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: '再生' })).toBeEnabled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '再生' }))
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: '停止' })).toBeInTheDocument()
    expect(container.querySelector(
      '.battle__side--enemy .battle__slot.is-attacking-ally',
    )).not.toBeNull()

    await act(async () => {
      // The TopBar deliberately eases HP changes. Stop late in the first-hit
      // presentation window, after its tween has visibly reached 75 but
      // before the second hit is applied.
      await vi.advanceTimersByTimeAsync(390)
    })
    expect(container.querySelector(
      '.battle__side--player .status-hp__num',
    )).toHaveTextContent('75/80')
    expect(container.querySelector('.topbar__hp-label')).toHaveTextContent('HP 75/80')

    await act(async () => {
      // Two readable attack beats now include anticipation, contact flash and
      // recovery instead of resolving in the former 240ms slot nudge.
      await vi.advanceTimersByTimeAsync(1_500)
    })
    expect(container.querySelector(
      '.battle__side--player .status-hp__num',
    )).toHaveTextContent('70/80')
    await act(async () => {
      // The replay action has now committed its final snapshot. Let TopBar's
      // normal post-action easing settle on the same authoritative value.
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(container.querySelector('.topbar__hp-label')).toHaveTextContent('HP 70/80')

    fireEvent.click(screen.getByRole('button', { name: '行動再生を閉じる' }))
  })

  it('keeps the opened summon resources and skills after resolution removes its participant', async () => {
    const wispActor = {
      ...actor('wisp-1', 'wisp', 'Ally'),
      slotIndex: 1,
      currentHp: 30,
      maxHp: 30,
    }
    const primary = participant({ hand: [], energy: 3 })
    const cpuHand = [card('wisp-only-card', 'expensive_b', 4)]
    const cpuOwner = participant({
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      controllerKind: 'Cpu',
      ownerPlayerSlot: 0,
      characterId: 'wisp',
      energy: 8,
      hand: cpuHand,
      isReady: true,
    })
    const before = battleState({
      allies: [actor('hero-1', 'hero', 'Ally'), wispActor],
      participants: [primary, cpuOwner],
      actionRevision: 1,
    })
    const after = battleState({
      ...before,
      allies: [actor('hero-1', 'hero', 'Ally')],
      participants: [primary],
      hand: [],
      energy: 3,
      actionRevision: 2,
    })
    const replay = {
      fromSequenceExclusive: 0,
      latestSequence: 1,
      returnedThroughSequence: 1,
      turn: 1,
      participantId: 'cpu:wisp-1',
      actorInstanceId: 'wisp-1',
      feedState: 'complete',
      isReady: true,
      isComplete: true,
      participantFeeds: [],
      entries: [{
        sequence: 1,
        entryId: 'summon-cleanup',
        turn: 1,
        commandId: 'summon-cleanup',
        kind: 'resolution',
        viewKind: 'resolution',
        participantId: null,
        actorInstanceId: null,
        revisionBefore: 1,
        revisionAfter: 2,
        card: null,
        targetActorInstanceIds: ['wisp-1'],
        effects: [],
        intents: [],
        feedChanges: [],
        isResolution: true,
        note: null,
        stateBefore: before,
        stateAfter: after,
        source: {
          actorInstanceId: null,
          actorDisplayName: '戦闘解決',
          actionKind: 'resolution',
          actionDefinitionId: null,
          actionDisplayName: '召喚退場',
        },
      }],
    }
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
        return new Response(JSON.stringify(before), { status: 200 })
      }
      if (url.includes('/runs/current/battle/replay?') && init?.method === 'GET') {
        return new Response(JSON.stringify(replay), { status: 200 })
      }
      throw new Error(`Unexpected request: ${init?.method} ${url}`)
    })

    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'ウィスプの行動を見る' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '再生' })).toBeEnabled())

    expect(container.querySelector('.energy__cur')).toHaveTextContent('8')
    expect(screen.getByText('高コストB')).toBeInTheDocument()
    expect(screen.getByRole('button', {
      name: '戦技：燐火の構え（ゲージ2消費）',
    })).toBeDisabled()
    fireEvent.focus(screen.getByRole('button', {
      name: '戦技：燐火の構え（ゲージ2消費）',
    }).parentElement!)
    const tacticalTooltip = screen.getByRole('tooltip')
    expect(tacticalTooltip).toHaveTextContent('自身に攻勢1を付与。')
    expect(tacticalTooltip.textContent?.match(/ターン中1度だけ使用可能\(0\/1\)。/g)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '再生' }))
    await waitFor(() => expect(container.querySelectorAll(
      '.battle__side--player .battle__slot[data-occupied="1"]',
    )).toHaveLength(1), { timeout: 4_000 })
  })
})
