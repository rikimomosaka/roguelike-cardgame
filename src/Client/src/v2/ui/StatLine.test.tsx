import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { StatLine } from './StatLine'

afterEach(cleanup)

it('能力値の見出しは「攻撃力」「守備力」（カードの文の A・D は付けない）', () => {
  const { container } = render(<StatLine hp={66} attack={6} defense={4} energy={4} draw={4} />)
  expect([...container.querySelectorAll('dt')].map(each => each.textContent)).toEqual(['HP', '攻撃力', '守備力', 'エナジー', 'ドロー'])
})
