import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FinisherRecordDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleLogModal, ReplayPlanModal } from './FinisherRecordModal'

const getBattleReplay = vi.hoisted(() => vi.fn())
vi.mock('../../api/battle', () => ({ getBattleReplay }))

const record: FinisherRecordDto = {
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
    playSequence: 7,
    card: {
      cardInstanceId: 'finish-card-1',
      definitionId: 'finishing_slash',
      displayName: '決着斬り',
      cardType: 'Attack',
      rarity: 'Common',
      isUpgraded: true,
      originalCost: 3,
      currentCost: 3,
      paidCost: 2,
      description: '敵単体に[N:10]アタック。',
      costChanges: [],
      poolClass: 'Striker',
    },
  }],
}

const otherPlay = {
  playSequence: 6,
  card: {
    ...record.cards[0].card,
    cardInstanceId: 'guard-1',
    definitionId: 'universal_basic_defense',
    displayName: '防御の基本',
    cardType: 'Skill',
    isUpgraded: false,
  },
}

describe('戦闘記録', () => {
  it('groups the selected participant’s plays across turns without marking them for replay', async () => {
    getBattleReplay.mockResolvedValue({
      entries: [1, 2].map(turn => ({
        turn, kind: 'playCard', viewKind: 'action', participantId: 'hero',
        sequence: turn, card: turn === 1 ? otherPlay.card : record.cards[0].card,
      })),
    })
    const { container } = render(
      <TooltipHost>
        <BattleLogModal accountId="solo" participantId="hero" turn={2} history={record.cards} onClose={() => {}} />
      </TooltipHost>,
    )
    expect(screen.getByRole('dialog', { name: 'LOG' })).toBeInTheDocument()
    expect(await screen.findByText('防御の基本')).toBeInTheDocument()
    expect(container.querySelectorAll('.battle-log-turn')).toHaveLength(2)
    expect(container.querySelectorAll('.battle-log-turn li')).toHaveLength(2)
    expect(container.querySelector('h3')).toHaveTextContent('TURN 1')
    expect(container.querySelector('.finisher-record__order')).toBeNull()
    const item = screen.getByText('決着斬り').closest('li')!
    fireEvent.mouseEnter(item, { clientX: 400, clientY: 300 })
    const tip = screen.getByRole('tooltip')
    expect(tip.querySelector('.card__name')).toHaveTextContent('決着斬り')
    expect(tip.querySelector('.tip__desc')).toHaveTextContent('アタック')
    fireEvent.mouseLeave(item)
    expect(getBattleReplay).toHaveBeenCalledWith('solo', { participantId: 'hero', actorInstanceId: undefined })
  })

  it('shows potion and skill decisions in order and returns from the replay plan', async () => {
    const base = { turn: 1, participantId: 'hero', viewKind: 'action' }
    getBattleReplay.mockResolvedValue({ entries: [
      { ...base, sequence: 1, kind: 'usePotion', ability: { definitionId: 'energy_potion', displayName: 'エナジーポーション' } },
      { ...base, sequence: 2, kind: 'useCharacterSkill', ability: { definitionId: 'tactical', displayName: '瞬歩', comboGaugeCost: 3, description: '1枚引く。' } },
      { ...base, sequence: 3, kind: 'useCharacterSkill', note: 'ultimate' },
      { ...base, sequence: 4, kind: 'usePotion', participantId: 'other' },
    ] })
    render(
      <TooltipHost>
        <BattleLogModal accountId="solo" participantId="hero" turn={1} history={[]} actorImage="/hero-stand.png" record={record} onClose={() => {}} />
      </TooltipHost>,
    )
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('エナジーポーション')
    expect(items[1]).toHaveTextContent('瞬歩')
    expect(items[1].querySelector('.battle-log-actor')).toHaveAttribute('src', '/hero-stand.png')
    expect(items[1].querySelector('b')).toHaveTextContent('2')
    fireEvent.focus(items[1])
    expect(screen.getByRole('tooltip')).toHaveTextContent('戦技：瞬歩')
    expect(screen.getByRole('tooltip')).toHaveTextContent('1枚引く。')
    fireEvent.blur(items[1])
    expect(items[2]).toHaveTextContent('奥義')
    fireEvent.click(screen.getByRole('button', { name: /保存されたアクション/ }))
    expect(screen.getByRole('dialog', { name: '保存されたアクション' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'LOG' })).toBeInTheDocument()
  })

  it('shows the saved card face and afterimage count', () => {
    render(
      <TooltipHost>
        <ReplayPlanModal
          afterimage={2}
          record={record}
          onClose={() => {}}
          plannedIntent={<div data-testid="planned-intent">20 / 8</div>}
        />
      </TooltipHost>,
    )

    expect(screen.getByText(/番号順に2回ずつ再実行/)).toBeInTheDocument()
    expect(document.querySelector('[data-afterimage-order="1"] .card__name')).toHaveTextContent('決着斬り')
    expect(screen.getByRole('img', { name: '強化済み' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '残光の予定アタック値' })).toBeInTheDocument()
    expect(screen.getByTestId('planned-intent')).toHaveTextContent('20 / 8')
    expect(screen.queryByText(/対象側のブロック/)).not.toBeInTheDocument()
  })

  it('closes from the close button', () => {
    const onClose = vi.fn()
    render(
      <TooltipHost>
        <ReplayPlanModal afterimage={2} record={record} onClose={onClose} />
      </TooltipHost>,
    )

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('explains when Core cannot project a deterministic afterimage value', () => {
    render(
      <TooltipHost>
        <ReplayPlanModal
          afterimage={2}
          record={{
            ...record,
            plannedAfterimageIntent: null,
            isPlannedAfterimageIntentAvailable: false,
          }}
          onClose={() => {}}
        />
      </TooltipHost>,
    )

    expect(screen.getByText('後続効果により予定値を算出できません。')).toBeInTheDocument()
  })
})
