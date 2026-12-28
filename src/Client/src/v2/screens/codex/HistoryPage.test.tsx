// 図鑑の「旅の記録」: 一覧の上に、キャラクターごとの通算が 1 行ずつ出る。
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RunResultDto } from '../../../api/types'
import { HistoryPage } from './HistoryPage'

vi.mock('../../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { default: 'セラ', striker_shion: 'シオン' } }) }))

const record = (over: Partial<RunResultDto>) => ({
  runId: 'r', outcome: 'GameOver', actReached: 1, nodesVisited: 3, playSeconds: 60, characterId: 'default', finalHp: 0, finalMaxHp: 80, finalGold: 0,
  finalDeck: [], finalRelics: [], endedAtUtc: '2026-12-24T00:00:00Z', journeyLog: [], ...over,
}) as RunResultDto

afterEach(cleanup)

describe('旅の記録', () => {
  it('キャラクターごとの通算（旅の回数・踏破・帰還・いちばん奥の層）を、一覧の上に出す。点数は出さない', () => {
    render(<HistoryPage onOpen={vi.fn()} runs={[
      record({ runId: 'a', characterId: 'striker_shion', outcome: 'Returned', actReached: 1 }),
      record({ runId: 'b', outcome: 'Cleared', actReached: 3 }),
      record({ runId: 'c', outcome: 'GameOver', actReached: 2 }),
    ]} />)
    const tallies = screen.getByRole('list', { name: 'キャラクターごとの通算' })
    expect(within(tallies).getAllByRole('listitem').map(row => row.textContent)).toEqual(['セラ旅2回踏破1帰還0最高第3層', 'シオン旅1回踏破0帰還1最高第1層'])
    expect(tallies.textContent).not.toMatch(/点|スコア/)
    // 通算は、旅の一覧より前（上）にある。
    const list = screen.getAllByRole('list')
    expect(list[0]).toBe(tallies)
    expect(within(list[1]).getAllByRole('button')).toHaveLength(3)
  })

  it('旅の記録が無ければ、通算も出さない', () => {
    render(<HistoryPage onOpen={vi.fn()} runs={[]} />)
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.getByText(/まだ旅の記録はありません/)).toBeInTheDocument()
  })
})
