// 話している台詞の声（出たら鳴らす・次の台詞で止める・描き直しでは鳴らし直さない）。
import { StrictMode } from 'react'
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { voiceWith } from '../audio/voice'
import { useSpokenVoice, type Spoken } from './useSpokenVoice'

const port = { playVoice: vi.fn<(cue: { src: string }) => Promise<boolean>>(async () => true), stopVoice: vi.fn() }
const said = () => port.playVoice.mock.calls.map(([cue]) => cue.src)

beforeEach(() => {
  port.playVoice.mockClear()
  port.stopVoice.mockClear()
  voiceWith(port)
})
afterEach(() => voiceWith(null))

const speak = (first: Spoken | null) => renderHook(({ spoken }: { spoken: Spoken | null }) => useSpokenVoice(spoken), { initialProps: { spoken: first } })

describe('話している台詞の声', () => {
  it('台詞が出たら、その声を鳴らす。同じ台詞を描き直しても、鳴らし直さない', () => {
    const { rerender } = speak({ key: 1, voice: '0-1' })
    expect(said()).toEqual(['/audio/tutorial/003.mp3'])
    rerender({ spoken: { key: 1, voice: '0-1' } })
    rerender({ spoken: { key: 1, voice: '0-1' } })
    expect(said()).toHaveLength(1)
  })

  it('次の台詞が出たら、その声を鳴らす（前の声は、鳴らす口が止める）。同じ文の出し直し（聞き直す）は、もう一度鳴らす', () => {
    const { rerender } = speak({ key: 1, voice: '0-2' })
    rerender({ spoken: { key: 2, voice: '0-3' } })
    rerender({ spoken: { key: 3, voice: '0-3' } })
    expect(said()).toEqual(['/audio/tutorial/004.mp3', '/audio/tutorial/005.mp3', '/audio/tutorial/005.mp3'])
    expect(port.stopVoice).not.toHaveBeenCalled()
  })

  it('声の無い台詞（表に無い・ID が無い）が出たら、前の声を止める', () => {
    const { rerender } = speak({ key: 1, voice: '1-17' })
    rerender({ spoken: { key: 2, voice: '1-17b' } })
    expect(port.stopVoice).toHaveBeenCalledTimes(1)
    rerender({ spoken: { key: 3 } })
    expect(port.stopVoice).toHaveBeenCalledTimes(2)
    expect(said()).toHaveLength(1)
  })

  it('台詞が引っこんで操作を待つ間は、止めない', () => {
    const { rerender } = speak({ key: 1, voice: '1-5' })
    rerender({ spoken: null })
    expect(port.stopVoice).not.toHaveBeenCalled()
    expect(said()).toHaveLength(1)
  })

  it('画面を離れたら、止める', () => {
    const { unmount } = speak({ key: 1, voice: '4-5' })
    unmount()
    expect(port.stopVoice).toHaveBeenCalledTimes(1)
  })

  it('開発時の二度描き（StrictMode）でも、最後に鳴っているのは今の台詞', () => {
    renderHook(() => useSpokenVoice({ key: 1, voice: 'offer' }), { wrapper: StrictMode })
    expect(said().at(-1)).toBe('/audio/tutorial/001.mp3')
    // 止めた後に、もう一度鳴らしている（止めたままで終わらない）。
    expect(port.stopVoice.mock.invocationCallOrder.at(-1)!).toBeLessThan(port.playVoice.mock.invocationCallOrder.at(-1)!)
  })
})
