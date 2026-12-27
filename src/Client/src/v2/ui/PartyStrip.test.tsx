// 隊の札の並び。
import { readFileSync } from 'node:fs'
import { render, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PartyStrip, type SeatChip } from './PartyStrip'

const seat = (id: string, name: string): SeatChip => ({ id, characterId: 'default', name, hp: { current: 40, max: 80 }, marks: [], label: `${name} を操作する` })

describe('隊の札', () => {
  it('並びの順（読み上げ・Tab の順）は、渡した順 = 先頭から。押すと、その人の ID を伝える', () => {
    const onPress = vi.fn()
    const { getByRole } = render(<PartyStrip seats={[seat('m1', 'セラ'), seat('m2', 'シオン'), seat('m3', 'カイン')]} onPress={onPress} />)
    const buttons = within(getByRole('group', { name: 'パーティ' })).getAllByRole('button')
    expect(buttons.map(button => button.dataset.seat)).toEqual(['m1', 'm2', 'm3'])
    buttons[1].click()
    expect(onPress).toHaveBeenCalledWith('m2')
  })

  it('見た目は、右の端が先頭（札を右から並べる。地図でも戦いの間でも同じ）', () => {
    const css = readFileSync('src/v2/styles/run.css', 'utf8').replaceAll('\r\n', '\n')
    expect(css).toMatch(/\.kv-party__seats \{ display: flex; flex-direction: row-reverse; gap: 6px; \}/)
    // 画面ごとに向きを戻す決まりは無い。
    expect(css.match(/\.kv-party__seats[^{]*\{[^}]*flex-direction/g)).toHaveLength(1)
    for (const file of ['battle.css', 'compact.css']) {
      expect(readFileSync(`src/v2/styles/${file}`, 'utf8')).not.toMatch(/\.kv-party__seats[^{]*\{[^}]*flex-direction/)
    }
  })
})
