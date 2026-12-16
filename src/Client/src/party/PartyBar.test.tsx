import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { RunPartyMemberStateDto } from '../api/types'
import { PartyBar } from './PartyBar'

function member(slot: number, characterId: string, hp: number): RunPartyMemberStateDto {
  return {
    memberId: `player:${slot}`, slotIndex: slot, characterId, controlMode: 'Human',
    currentHp: hp, maxHp: 80, gold: 0, deck: [], backpack: { width: 3, height: 3, items: [] }, relics: [],
    activeReward: null, activeMerchant: null, activeEvent: null,
    activeRestPending: false, activeRestCompleted: false, activeActStartRelicChoice: null,
    restHealPreview: null, discardUsesSoFar: 0,
  }
}

const members = [member(0, 'default', 62), member(1, 'striker_shion', 40), member(2, 'striker_cain', 71)]
const names = { default: 'セラ', striker_shion: 'シオン', striker_cain: 'カイン' }

describe('PartyBar', () => {
  it('メンバーの名前と HP を並べ、見ている人を押した状態にする', () => {
    render(<PartyBar members={members} names={names} viewedId="player:1" needingAction={[]} waitingForOthers={[]} onSelect={() => {}} />)

    expect(screen.getByRole('button', { name: /セラ/ })).toHaveTextContent('62/80')
    expect(screen.getByRole('button', { name: /シオン/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /カイン/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('まだ選んでいない人・票を入れて待っている人・済んだ人に印を付ける', () => {
    render(<PartyBar members={members} names={names} viewedId="player:0"
      needingAction={['player:1']} waitingForOthers={['player:2']} onSelect={() => {}} />)

    expect(screen.getByRole('button', { name: /シオン.*まだ選んでいません/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /カイン.*ほかの人を待っています/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /セラ.*済み/ })).toBeInTheDocument()
  })

  it('誰も選び残していない時は、印を出さない', () => {
    render(<PartyBar members={members} names={names} viewedId="player:0" needingAction={[]} waitingForOthers={[]} onSelect={() => {}} />)
    expect(screen.getByRole('button', { name: 'セラ' })).toBeInTheDocument()
  })

  it('押すと、そのメンバーに切り替える', () => {
    const onSelect = vi.fn()
    render(<PartyBar members={members} names={names} viewedId="player:0" needingAction={[]} waitingForOthers={[]} onSelect={onSelect} />)

    fireEvent.click(screen.getByRole('button', { name: /カイン/ }))

    expect(onSelect).toHaveBeenCalledWith('player:2')
  })
})
