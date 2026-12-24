// Esc で前の画面へ戻る。窓が開いていれば、先にその窓だけが閉じる。
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Sheet } from './kv'
import { useBackKey } from './useBackKey'

function Page({ onBack, stuck }: { onBack: () => void; stuck?: boolean }) {
  const [open, setOpen] = useState(false)
  useBackKey(stuck ? null : onBack)
  return (
    <main>
      <input aria-label="名前" />
      <input aria-label="音量" type="range" />
      <button type="button" onClick={() => setOpen(true)}>一覧</button>
      {open && <Sheet title="一覧" onClose={() => setOpen(false)}>中身</Sheet>}
    </main>
  )
}
const escape = (target: Element = document.body, more: KeyboardEventInit = {}) => fireEvent.keyDown(target, { key: 'Escape', ...more })

describe('Esc で戻る', () => {
  it('窓が開いていれば窓だけを閉じ、次の Esc で戻る', () => {
    const onBack = vi.fn()
    render(<Page onBack={onBack} />)
    fireEvent.click(screen.getByRole('button', { name: '一覧' }))
    escape()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onBack).not.toHaveBeenCalled()
    escape()
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('字を打っている間・押しっぱなし・戻れない間は戻らない。音量のつまみの上なら戻る', () => {
    const onBack = vi.fn()
    const { rerender } = render(<Page onBack={onBack} />)
    escape(screen.getByRole('textbox', { name: '名前' }))
    escape(document.body, { repeat: true })
    rerender(<Page onBack={onBack} stuck />)
    escape()
    expect(onBack).not.toHaveBeenCalled()
    rerender(<Page onBack={onBack} />)
    escape(screen.getByRole('slider', { name: '音量' }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })
})
