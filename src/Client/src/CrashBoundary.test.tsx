import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CrashBoundary } from './CrashBoundary'

function Broken({ message }: { message: string }): never {
  throw new TypeError(message)
}

/** 押すと、次に描く時に落ちる画面。 */
function BreaksOnPress() {
  const [broken, setBroken] = useState(false)
  if (broken) throw new Error('押した後に落ちた')
  return <button type="button" onClick={() => setBroken(true)}>進む</button>
}

const logged: string[] = []

beforeEach(() => {
  // 落ちた時は、React とこの受け皿がコンソールへ書く。テストの出力には出さず、書いた文だけ覚える。
  logged.length = 0
  vi.spyOn(console, 'error').mockImplementation((first?: unknown) => { logged.push(String(first)) })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('画面が落ちた時の受け皿', () => {
  it('落ちていない間は、中の画面をそのまま出す', () => {
    render(<CrashBoundary><p>いつもの画面</p></CrashBoundary>)
    expect(screen.getByText('いつもの画面')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('描いている途中で落ちたら、真っ白にせず「もう一度読み込む」と版の印を出す', () => {
    render(<CrashBoundary><Broken message="cards is undefined" /></CrashBoundary>)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('画面を表示できなくなりました')
    expect(alert).toHaveTextContent('版 不明')
    expect(alert).toHaveTextContent('TypeError: cards is undefined')
    expect(screen.getByRole('button', { name: 'もう一度読み込む' })).toHaveFocus()
    // どの版で落ちたかを、コンソールにも残す。
    expect(logged.some(line => line.includes('画面が落ちました（版 不明）'))).toBe(true)
  })

  it('遊んでいる途中で落ちても受け止め、ボタンでページを読み込み直す', () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    render(<CrashBoundary><BreaksOnPress /></CrashBoundary>)
    fireEvent.click(screen.getByRole('button', { name: '進む' }))
    expect(screen.queryByRole('button', { name: '進む' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('見た目を自分で持つ（CSS のクラスの決まりに頼らない。2 つの画面の CSS の束を分けたままにするため）', () => {
    render(<CrashBoundary><Broken message="x" /></CrashBoundary>)
    const alert = screen.getByRole('alert')
    expect(alert.style.position).toBe('fixed')
    expect(alert.style.background).not.toBe('')
    expect(screen.getByRole('button', { name: 'もう一度読み込む' }).style.minHeight).toBe('52px')
  })
})

describe('落ちた訳の 1 行', () => {
  const detailOf = (thrown: unknown) => {
    function Throws(): never { throw thrown }
    const { container, unmount } = render(<CrashBoundary><Throws /></CrashBoundary>)
    const text = container.querySelector('.rcg-crash__detail')?.textContent ?? ''
    unmount()
    return text
  }

  it('例外の名前と文を 1 行にし、長い文は切る', () => {
    expect(detailOf(new RangeError('a\n  b'))).toBe('RangeError: a b')
    expect(detailOf('文字だけ')).toBe('文字だけ')
    const long = detailOf(new Error('x'.repeat(500)))
    expect(long).toHaveLength(161)
    expect(long.endsWith('…')).toBe(true)
  })
})
