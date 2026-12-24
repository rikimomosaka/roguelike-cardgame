// 当たった時に飛び出す字。「！」だけは棒と点を CSS で打つので、印を付けておく。
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Cry } from './Cry'

const letters = (node: React.ReactElement) => [...render(node).container.querySelectorAll('b')].map(letter => (letter.dataset.mark ? `[${letter.textContent}]` : letter.textContent)).join('')

describe('当たりの字', () => {
  it('よさの段ごとに名前が決まっていて、「！」にだけ印が付く', () => {
    expect(letters(<Cry luck={1} />)).toBe('レア[！]')
    expect(letters(<Cry luck={2} />)).toBe('エピック[！]')
    expect(letters(<Cry luck={3} />)).toBe('レジェンダリー[！][！]')
  })

  it('ふつうの物では叫ばない。ほかの字も出せる', () => {
    expect(render(<Cry luck={0} />).container).toBeEmptyDOMElement()
    expect(letters(<Cry luck={2} word="強化！" />)).toBe('強化[！]')
  })
})
