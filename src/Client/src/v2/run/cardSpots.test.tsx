// カードの面の、どこを光らせるか。1 文字 10 px・1 行 20 px の面だとして、文の部品と四角が合っているかを見る。
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CardDesc } from '../../components/CardDesc'
import { diffCardText } from './cardDiff'
import { spotBoxes } from './cardSpots'

const FACE = { width: 200, height: 100 }
const rect = (left: number, top: number, width: number, height: number) => new DOMRect(left, top, width, height)
/** node より前にある、同じ行の文字の数。 */
function before(node: Node, inner: Element): number {
  const range = document.createRange()
  range.setStart(inner, 0)
  range.setEndBefore(node)
  return range.toString().length
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('face')) return rect(0, 0, FACE.width, FACE.height)
    const line = this.closest('.card-desc-line')
    if (!line) return rect(0, 0, 0, 0)
    const top = [...line.parentElement!.children].indexOf(line) * 20
    const inner = line.querySelector('.card-desc-line-inner')!
    return this === line || this === inner ? rect(0, top, FACE.width, 20) : rect(before(this, inner) * 10, top, (this.textContent ?? '').length * 10, 20)
  })
  // jsdom の Range には、四角を測る物が無い。
  Range.prototype.getBoundingClientRect = function (this: Range) {
    const line = this.startContainer.parentElement!.closest('.card-desc-line')!
    const top = [...line.parentElement!.children].indexOf(line) * 20
    return rect((before(this.startContainer, line.querySelector('.card-desc-line-inner')!) + this.startOffset) * 10, top, (this.endOffset - this.startOffset) * 10, 20)
  }
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
})

function boxes(text: string, spots: ReturnType<typeof diffCardText>['before']) {
  const { container } = render(<div className="face"><CardDesc text={text} /></div>)
  return spotBoxes(container.querySelector('.face')!, text, spots).map(({ left, top, width, height }) => [left * FACE.width, top * FACE.height, width * FACE.width, height * FACE.height].map(value => Math.round(value)))
}

describe('カードの面の、変わった所', () => {
  it('数・言葉・用語を、描かれている四角で返す', () => {
    const [before, after] = ['敵単体に[N:5]アタック。\n自身に[S:vigor][N:1]を付与。', '敵全体に[N:12]アタック。\n自身に[S:vigor][N:2]を付与。']
    const diff = diffCardText(before, after)
    // 敵|単体|に|5|アタック → 「単体」と「5」。次の行は、活力（2 文字）の後の数。
    expect(boxes(before, diff.before)).toEqual([[10, 0, 20, 20], [40, 0, 10, 20], [50, 20, 10, 20]])
    expect(boxes(after, diff.after)).toEqual([[10, 0, 20, 20], [40, 0, 20, 20], [50, 20, 10, 20]])
  })

  it('増えた行は、後の面では行ごと、前の面では、増える所に細い線を引く', () => {
    const [before, after] = ['[N:1]枚引く。', '[N:1]枚引く。\nエナジー+[N:1]。']
    const diff = diffCardText(before, after)
    expect(boxes(before, diff.before)).toEqual([[0, 19, 200, 1]])
    expect(boxes(after, diff.after)).toEqual([[0, 20, 70, 20]])
  })

  it('面が見えていない・行が足りない時は、何も返さない', () => {
    expect(spotBoxes(document.createElement('div'), '[N:1]枚引く。', [{ line: 0, from: 0, to: 5 }])).toEqual([])
    expect(boxes('[N:1]枚引く。', [{ line: 3, from: 0, to: 5 }])).toEqual([])
  })
})
