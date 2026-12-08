import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CardDesc, cardDescPlainText } from './CardDesc'
import { CardStatProvider } from './CardStatRefs'
import { TooltipHost, useTooltipTarget } from './Tooltip'

/**
 * 能力値を参照する数の書き方（2026-12-08〜）: 攻撃力は A、守備力は D。
 * 図鑑（数が分からない）は「(自身のA)」、マップ（能力値が分かる）は「5(自身のA)」。
 */
describe('能力値参照の表示', () => {
  it('能力値が分からない所では、括弧だけを出す', () => {
    const { container } = render(<CardDesc text="敵単体に[V:A130|自身のA×1.3]アタック。" />)
    expect(container.textContent).toBe('敵単体に(自身のA×1.3)アタック。')
  })

  it('能力値が分かる所では、数と括弧を並べる（倍率は切り上げ）', () => {
    const { container } = render(
      <CardStatProvider stats={{ attack: 5, defense: 4 }}>
        <CardDesc text="敵単体に[V:A100|自身のA]アタック。" />
        <CardDesc text="自身に[V:D130|自身のD×1.3]ブロック。" />
      </CardStatProvider>,
    )
    const descs = container.querySelectorAll('.card-desc')
    expect(descs[0].textContent).toBe('敵単体に5(自身のA)アタック。')
    // 4 × 1.3 = 5.2 → 6。
    expect(descs[1].textContent).toBe('自身に6(自身のD×1.3)ブロック。')
    expect(descs[0].querySelector('.card-desc-num')?.textContent).toBe('5')
  })

  it('戦闘の外で決まらない参照（除外の数など）は、能力値が分かっても括弧だけ', () => {
    const { container } = render(
      <CardStatProvider stats={{ attack: 5, defense: 4 }}>
        <CardDesc text="敵単体に[V:A|自身のA×除外の数]アタック。" />
      </CardStatProvider>,
    )
    expect(container.textContent).toBe('敵単体に(自身のA×除外の数)アタック。')
  })

  it('能力値でない参照は、今までどおり X で書く', () => {
    const { container } = render(
      <CardStatProvider stats={{ attack: 5, defense: 4 }}>
        <CardDesc text="敵単体に[V:X|手札の数]アタック。" />
      </CardStatProvider>,
    )
    expect(container.textContent).toBe('敵単体にX(Xは手札の数)アタック。')
  })

  it('検索用の文字にも括弧で入る', () => {
    expect(cardDescPlainText('自身に[V:D100|自身のD]ブロック。')).toBe('自身に(自身のD)ブロック。')
  })

  it('カーソルを合わせた時の説明にも、その場の能力値が伝わる', () => {
    function Target() {
      const tip = useTooltipTarget({ name: '攻撃の基本', desc: '敵単体に[V:A100|自身のA]アタック。' })
      return <button type="button" {...tip}>card</button>
    }
    const { getByRole, container } = render(
      <TooltipHost>
        <CardStatProvider stats={{ attack: 7, defense: 4 }}>
          <Target />
        </CardStatProvider>
      </TooltipHost>,
    )
    fireEvent.mouseEnter(getByRole('button'), { clientX: 10, clientY: 10 })
    expect(container.querySelector('.tip__desc')?.textContent).toBe('敵単体に7(自身のA)アタック。')
  })
})
