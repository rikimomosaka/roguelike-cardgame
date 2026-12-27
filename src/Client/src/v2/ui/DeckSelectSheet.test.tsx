// デッキからカードを選ぶ窓: 選べないカード（強化できないカードなど）も、渡した順のまま並ぶ。暗く出て、押しても・キーでも選べない。
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DeckSelectSheet, type DeckChoice } from './DeckSelectSheet'

vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string, over = {}) => ({ name, displayName: name, rarity: 1, cardType: 'Skill', cost: 1, upgradedCost: null, description: `${name}の文。`, upgradedDescription: `${name}＋の文。`, effects: [], ...over })
  const catalog = { slash: entry('斬撃'), guard: entry('守り'), dull: entry('鈍痛', { upgradedDescription: null }) }
  return { useCardCatalog: () => ({ names: { slash: '斬撃', guard: '守り', dull: '鈍痛' }, catalog }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))

const choices: DeckChoice[] = [
  { deckIndex: 0, cardId: 'slash', upgraded: false },
  { deckIndex: 1, cardId: 'guard', upgraded: true, locked: true },
  { deckIndex: 2, cardId: 'dull', upgraded: false, locked: true },
  { deckIndex: 3, cardId: 'guard', upgraded: false },
]
const onConfirm = vi.fn()
function open(count = 1, list: readonly DeckChoice[] = choices) {
  render(<div className="kv-stage"><div className="kv-app">
    <DeckSelectSheet title="鍛える" choices={list} count={count} confirmLabel="強化する" showUpgrade busy={false} onConfirm={onConfirm} onClose={vi.fn()} />
  </div></div>)
}
const picks = () => [...document.querySelectorAll<HTMLElement>('.kv-deckselect__grid .kv-pick')]
const confirm = () => screen.getByRole('button', { name: '強化する' })

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('デッキからカードを選ぶ窓の、選べないカード', () => {
  it('選べないカードも、渡した順のまま並ぶ（選べるカードだけを前に寄せない）', () => {
    open()
    expect(picks().map(pick => pick.getAttribute('aria-label'))).toEqual(['斬撃', '守り＋（選べません）', '鈍痛（選べません）', '守り'])
  })

  it('選べないカードは、暗く出す印が付き、押せない物として伝わり、キーの移動先にならない', () => {
    open()
    const [slash, guardPlus, dull] = picks()
    for (const locked of [guardPlus, dull]) {
      expect(locked.getAttribute('data-locked')).toBe('true')
      expect(locked.getAttribute('aria-disabled')).toBe('true')
      expect(locked.tabIndex).toBe(-1)
      expect(locked.hasAttribute('aria-pressed')).toBe(false)
    }
    expect(slash.hasAttribute('data-locked')).toBe(false)
    expect(slash.hasAttribute('aria-disabled')).toBe(false)
    expect(slash.tabIndex).toBe(0)
  })

  it('選べないカードは、押しても、Enter・スペースでも、選ばれない', () => {
    open()
    const [, guardPlus, dull] = picks()
    fireEvent.click(guardPlus)
    fireEvent.keyDown(dull, { key: 'Enter' })
    fireEvent.keyDown(dull, { key: ' ' })
    expect(picks().filter(pick => pick.getAttribute('aria-pressed') === 'true')).toHaveLength(0)
    expect(confirm()).toBeDisabled()
    expect(document.querySelector('.kv-deckselect__preview .kv-cardslot')).toBeNull()
  })

  it('選べるカードは、今までどおり選べて、決定で、デッキの位置が渡る', () => {
    open()
    fireEvent.click(picks()[3])
    expect(picks()[3].getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(confirm())
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([3])
  })

  it('何枚か選ぶ時も、選べないカードは数に入らない', () => {
    open(2)
    for (const pick of picks()) fireEvent.click(pick)
    expect(picks().map(pick => pick.getAttribute('aria-pressed'))).toEqual(['true', null, null, 'true'])
    fireEvent.click(confirm())
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([0, 3])
  })

  it('選べないカードの印が無い一覧（削除など）は、今までどおり全部選べる', () => {
    open(1, choices.map(choice => ({ ...choice, locked: undefined })))
    expect(picks().every(pick => !pick.hasAttribute('data-locked') && pick.tabIndex === 0)).toBe(true)
    fireEvent.click(picks()[1])
    expect(picks()[1].getAttribute('aria-pressed')).toBe('true')
  })
})

describe('暗く出す見た目', () => {
  it('選べないカードの色を抜く決まりが、スタイルにある', () => {
    const css = readFileSync('src/v2/styles/run.css', 'utf8').replaceAll('\r\n', '\n')
    expect(css).toMatch(/\.kv-pick\[data-locked\] \{ filter: saturate\([\d.]+\) brightness\([\d.]+\); \}/)
  })
})
