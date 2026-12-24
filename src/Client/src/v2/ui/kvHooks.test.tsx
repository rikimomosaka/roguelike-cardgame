import { fireEvent, render, screen } from '@testing-library/react'
import { useMemo, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { TooltipHost, type TooltipContent } from '../../components/Tooltip'
import { usePressQuietTip } from './kvHooks'

vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {} }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))

/** 押すと「READY」と「解除」が入れ替わるボタン（戦闘の READY と同じ）。 */
function Ready() {
  const [ready, setReady] = useState(false)
  const name = ready ? '解除' : 'READY'
  const tip = usePressQuietTip(useMemo<TooltipContent>(() => ({ name, desc: `${name}の説明` }), [name]))
  return <button type="button" {...tip} onClick={() => setReady(current => !current)}>押す</button>
}

describe('押した後は黙る説明', () => {
  const open = () => {
    render(<TooltipHost><Ready /></TooltipHost>)
    const button = screen.getByRole('button', { name: '押す' })
    fireEvent.mouseEnter(button, { clientX: 20, clientY: 20 })
    return button
  }

  it('乗せると出て、押すと消える。中身が替わっても、動かしても、離れるまでは出ない', () => {
    const button = open()
    expect(screen.getByRole('tooltip')).toHaveTextContent('READYの説明')
    fireEvent.click(button)
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.mouseMove(button, { clientX: 24, clientY: 20 })
    fireEvent.click(button)
    fireEvent.mouseMove(button, { clientX: 28, clientY: 20 })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('いったん離れて、また乗せると出る', () => {
    const button = open()
    fireEvent.click(button)
    fireEvent.mouseLeave(button)
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.mouseEnter(button, { clientX: 20, clientY: 20 })
    expect(screen.getByRole('tooltip')).toHaveTextContent('解除の説明')
  })
})
