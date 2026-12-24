import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DeckShelf } from './DeckShelf'
import { PER_ROW, fiveAcross, steadyWidth } from './deckRow'

afterEach(cleanup)

const CARD = 112
const GAP = 10

describe('デッキの棚の寸法', () => {
  it('どの幅でも、5 枚が 1 行に並ぶ（6 枚目の入る隙間が残っても、札は増えない）', () => {
    for (let width = 480; width <= 1500; width += 7) {
      const scale = fiveAcross(width, 1.9)
      expect(CARD * scale * PER_ROW + GAP * (PER_ROW - 1), `幅 ${width}`).toBeLessThanOrEqual(width)
      expect(scale).toBeLessThanOrEqual(1.9)
    }
  })

  it('広い棚では上限の大きさ。幅の分からない間も、上限の大きさ', () => {
    expect(fiveAcross(2000, 1.6)).toBe(1.6)
    expect(fiveAcross(0, 1.6)).toBe(1.6)
  })

  it('巻物の棒が消えた分だけ広がっても、大きさを戻さない。窓が広がった時は合わせる', () => {
    expect(steadyWidth(null, 700)).toBe(700)
    expect(steadyWidth(700, 688)).toBe(688)
    expect(steadyWidth(688, 700)).toBe(688)
    expect(steadyWidth(688, 900)).toBe(900)
  })
})

describe('デッキの棚', () => {
  const show = (cards: number, count?: number) => {
    const { container } = render(
      <DeckShelf most={[1.6, 1.7]} count={count}>
        {scale => Array.from({ length: cards }, (_, index) => <i key={index} data-scale={scale} />)}
      </DeckShelf>,
    )
    const shelf = container.querySelector<HTMLElement>('.kv-shelf')!
    return { shelf, cols: shelf.style.getPropertyValue('--kv-cols'), cards: shelf.querySelectorAll('i') }
  }

  it.each([0, 1, 5, 6, 10, 11, 40])('%i 枚でも、1 行は 5 枚', (count) => {
    const { cols, cards } = show(count)
    expect(cols).toBe('5')
    expect(cards).toHaveLength(count)
    for (const card of cards) expect(card.dataset.scale).toBe('1.6')
  })

  it('枚数を渡した棚は、5 枚に満たない時だけ真ん中へ寄せる', () => {
    expect(show(2, 2)).toMatchObject({ cols: '2' })
    expect(show(2, 2).shelf.dataset.few).toBe('true')
    expect(show(5, 5).shelf.dataset.few).toBeUndefined()
    expect(show(11, 11)).toMatchObject({ cols: '5' })
  })
})
