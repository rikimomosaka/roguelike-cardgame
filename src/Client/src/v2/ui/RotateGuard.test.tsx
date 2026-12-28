// 縦持ちの間の幕: 出ている間は下の舞台を押せず、横にすると自分で消える。
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { RotateGuard } from './RotateGuard'

const size = { width: window.innerWidth, height: window.innerHeight }
function resize(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
  act(() => { window.dispatchEvent(new Event('resize')) })
}
afterEach(() => {
  cleanup()
  resize(size.width, size.height)
})

describe('RotateGuard', () => {
  it('縦の間だけ幕が出て、下の舞台は押せない。横にすると消えて、また押せる', () => {
    resize(390, 844)
    render(<><div className="kv-stage"><button type="button">READY</button></div><RotateGuard /></>)
    const stage = document.querySelector('.kv-stage')!
    expect(screen.getByRole('alertdialog')).toHaveTextContent('スマホを横向きにしてください')
    expect(stage).toHaveAttribute('inert')

    resize(844, 390)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(stage).not.toHaveAttribute('inert')

    resize(390, 844)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(stage).toHaveAttribute('inert')
  })

  it('横で開いた時は、何も出さない', () => {
    resize(844, 390)
    render(<><div className="kv-stage" /><RotateGuard /></>)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.querySelector('.kv-stage')).not.toHaveAttribute('inert')
  })
})
