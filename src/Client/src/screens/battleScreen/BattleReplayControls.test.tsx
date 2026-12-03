import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { BattleReplayEntryDto } from '../../api/types'
import { BattleReplayControls } from './BattleReplayControls'

function entry(overrides: Partial<BattleReplayEntryDto> = {}): BattleReplayEntryDto {
  return {
    sequence: 1,
    turn: 1,
    commandId: 'command-1',
    kind: 'playCard',
    viewKind: 'action',
    participantId: 'cpu-1',
    actorInstanceId: 'wisp-1',
    revisionBefore: 0,
    revisionAfter: 1,
    card: null,
    targetActorInstanceIds: [],
    effects: [],
    intents: [],
    feedChanges: [],
    isResolution: false,
    note: null,
    ...overrides,
  }
}

const callbacks = {
  onBack: vi.fn(),
  onRestart: vi.fn(),
  onTogglePlaying: vi.fn(),
  onStepBack: vi.fn(),
  onStepForward: vi.fn(),
}

describe('BattleReplayControls', () => {
  it('shows source actions as full card content and all requested controls', () => {
    const source = entry({
      card: {
        cardInstanceId: 'c1',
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
    })
    render(
      <BattleReplayControls
        subjectName="ウィスプ"
        entries={[source]}
        position={1}
        playing={false}
        renderCard={() => <div>完全なカード表示</div>}
        {...callbacks}
      />,
    )

    expect(screen.getByLabelText('ウィスプの行動再生')).toBeInTheDocument()
    expect(screen.getByText('完全なカード表示')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '戻る' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '最初に戻る' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'ひとつ前' })).toBeEnabled()
    // 最後まで再生し終えているので、ひとつ後・再生は押せない。
    expect(screen.getByRole('button', { name: 'ひとつ後' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '再生' })).toBeDisabled()
    // 速度・スキップ・つまみはもう無い。
    expect(screen.queryByLabelText('再生速度')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'スキップ' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('行動タイムライン')).not.toBeInTheDocument()
  })

  it('starts before the first card and wires the four playback controls', () => {
    const onBack = vi.fn()
    const onTogglePlaying = vi.fn()
    const onStepForward = vi.fn()
    render(
      <BattleReplayControls
        subjectName="ウィスプ"
        entries={[entry({
          viewKind: 'externalEffect',
          actorInstanceId: 'hero-1',
          effects: [{
            kind: 'gainEnergy',
            sourceActorInstanceId: 'hero-1',
            targetParticipantId: 'cpu-1',
            targetActorInstanceId: 'wisp-1',
            amount: 1,
            statusId: null,
            description: '冒険者によりエナジー+1。',
          }],
        })]}
        position={0}
        playing={false}
        onBack={onBack}
        onRestart={vi.fn()}
        onTogglePlaying={onTogglePlaying}
        onStepBack={vi.fn()}
        onStepForward={onStepForward}
      />,
    )

    expect(screen.getByText(/カードを使う前の状態です/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '最初に戻る' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'ひとつ前' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '戻る' }))
    fireEvent.click(screen.getByRole('button', { name: '再生' }))
    fireEvent.click(screen.getByRole('button', { name: 'ひとつ後' }))
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(onTogglePlaying).toHaveBeenCalledTimes(1)
    expect(onStepForward).toHaveBeenCalledTimes(1)
  })

  it('shows ability names and human-readable compact external sources', () => {
    const ability = entry({
      kind: 'useCharacterSkill',
      ability: {
        definitionId: 'wisp-focus',
        displayName: '燐光集中',
        kind: 'characterSkill',
        description: '自身に筋力1を付与。',
        energyCost: 0,
        comboGaugeCost: 2,
        usesBefore: 0,
        usesPerTurn: 1,
      },
      source: {
        actorInstanceId: 'wisp-1',
        actorDisplayName: 'ウィスプ',
        actionKind: 'characterSkill',
        actionDefinitionId: 'wisp-focus',
        actionDisplayName: '燐光集中',
      },
    })
    const inbound = entry({
      sequence: 2,
      commandId: 'external-2',
      viewKind: 'externalEffect',
      participantId: 'hero-player',
      actorInstanceId: 'hero-1',
      source: {
        actorInstanceId: 'hero-1',
        actorDisplayName: '冒険者',
        actionKind: 'potion',
        actionDefinitionId: 'energy-potion',
        actionDisplayName: '活力ポーション',
      },
      effects: [{
        kind: 'gainEnergy',
        sourceActorInstanceId: 'hero-1',
        targetParticipantId: 'cpu-1',
        targetActorInstanceId: 'wisp-1',
        amount: 1,
        statusId: null,
        description: 'エナジーを1得た。',
      }],
    })
    const props = {
      subjectName: 'ウィスプ',
      entries: [ability, inbound],
      playing: false,
      ...callbacks,
    }
    const { rerender } = render(<BattleReplayControls {...props} position={1} />)

    expect(screen.getByText('燐光集中')).toBeInTheDocument()
    expect(screen.getByText('自身に筋力1を付与。')).toBeInTheDocument()

    rerender(<BattleReplayControls {...props} position={2} />)
    expect(screen.getByText('活力ポーションから受けた効果')).toBeInTheDocument()
    expect(screen.getByText('発生元: 冒険者（活力ポーション）')).toBeInTheDocument()
  })

  it('shows the card at the current position and explains combo gauge notes', () => {
    const play = (sequence: number, name: string) => entry({
      sequence,
      commandId: `command-${sequence}`,
      card: {
        cardInstanceId: `c${sequence}`,
        definitionId: `card_${sequence}`,
        displayName: name,
        cardType: 'Attack',
        rarity: 'Token',
        isUpgraded: false,
        originalCost: 1,
        currentCost: 1,
        paidCost: 1,
        description: '',
        costChanges: [],
      },
      effects: [{
        kind: 'ComboGaugeChanged',
        sourceActorInstanceId: 'enemy-1',
        targetParticipantId: null,
        targetActorInstanceId: null,
        amount: 1,
        statusId: null,
        description: `remaining=${sequence}`,
      }],
    })
    const props = {
      subjectName: 'スライム',
      entries: [play(1, '通常攻撃'), play(2, '硬化')],
      playing: false,
      ...callbacks,
    }
    const { rerender } = render(<BattleReplayControls {...props} position={2} />)

    expect(screen.getByText('硬化')).toBeInTheDocument()
    expect(screen.getByText('コンボゲージ+1（合計 2）')).toBeInTheDocument()
    expect(screen.queryByText(/remaining=/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('再生位置 2/2')).toBeInTheDocument()

    rerender(<BattleReplayControls {...props} position={1} />)
    expect(screen.getByText('通常攻撃')).toBeInTheDocument()
    expect(screen.getByLabelText('再生位置 1/2')).toBeInTheDocument()
  })
})
