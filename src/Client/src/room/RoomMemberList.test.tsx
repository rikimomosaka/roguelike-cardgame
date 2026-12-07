import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { RoomMemberList, type RoomMemberRow } from './RoomMemberList'

function row(index: number, overrides: Partial<RoomMemberRow> = {}): RoomMemberRow {
  return {
    memberId: `player:${index}`,
    characterId: 'striker_sera',
    seatName: ['alice', 'bob'][index] ?? `seat${index}`,
    characterName: 'セラ',
    color: ['#e0564b', '#4b9be0'][index] ?? '#fff',
    hp: 60,
    maxHp: 80,
    isSelf: index === 1,
    ...overrides,
  }
}

describe('RoomMemberList', () => {
  it('席の順に 1 人 1 行で並べ、席の名前・キャラの名前・HP・席の色の枠を出す', () => {
    render(<RoomMemberList rows={[row(0), row(1)]} onInspect={() => {}} />)

    const list = screen.getByRole('group', { name: 'パーティ' })
    const rows = Array.from(list.querySelectorAll<HTMLElement>('.room-member'))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('alice')
    expect(rows[0]).toHaveTextContent('セラ')
    expect(rows[0]).toHaveTextContent('60/80')
    expect(rows[0].style.borderColor).not.toBe('')
    expect(rows[0].style.borderColor).not.toBe(rows[1].style.borderColor)
    // 自分の行には「あなた」。
    expect(within(rows[1]).getByText('あなた')).toBeInTheDocument()
    expect(within(rows[0]).queryByText('あなた')).toBeNull()
    expect(rows[1]).toHaveClass('is-self')
  })

  it('行を押すと、その人の様子を見る', () => {
    const onInspect = vi.fn()
    render(<RoomMemberList rows={[row(0), row(1)]} onInspect={onInspect} />)

    fireEvent.click(screen.getByRole('button', { name: 'alice（セラ）の様子を見る' }))

    expect(onInspect).toHaveBeenCalledWith('player:0')
  })

  it('右の枠は、中身が無い行にも同じ幅で取る（行の大きさを名前や中身で変えない）', () => {
    render(
      <RoomMemberList
        rows={[
          row(0, { side: <button type="button">行動</button>, tags: [{ label: 'READY', tone: 'ready' }] }),
          row(1, { seatName: 'a-very-long-account-name-0123456789' }),
        ]}
        onInspect={() => {}}
      />,
    )

    const rows = Array.from(document.querySelectorAll<HTMLElement>('.room-member'))
    expect(rows.every(element => element.querySelector('.room-member__side'))).toBe(true)
    expect(within(rows[0]).getByRole('button', { name: '行動' })).toBeInTheDocument()
    expect(rows[0].querySelector('.room-member__tag--ready')).toHaveTextContent('READY')
    // 長い名前は、はみ出す分だけ縮める入れ物に入れる（行の幅は CSS で固定）。
    expect(rows[1].querySelector('.room-member__seat')).toHaveTextContent('a-very-long-account-name-0123456789')
  })
})
