import { afterEach, describe, expect, it, vi } from 'vitest'
import { USUAL, moodNow, onMood, setMood, type Mood } from './mood'

const THINKING: Mood = { acting: false, danger: false }
const PINCH: Mood = { acting: false, danger: true }

describe('曲の様子', () => {
  afterEach(() => setMood(USUAL))

  it('変わった時だけ知らせ、聞くのをやめた後は呼ばない', () => {
    const heard = vi.fn()
    const stop = onMood(heard)
    setMood(THINKING)
    setMood({ ...THINKING })
    setMood(PINCH)
    expect(heard.mock.calls).toEqual([[THINKING], [PINCH]])
    expect(moodNow()).toEqual(PINCH)
    stop()
    setMood(USUAL)
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('知らせの途中でやめても、ほかの聞き手には届く', () => {
    const second = vi.fn()
    const stopFirst = onMood(() => stopFirst())
    const stopSecond = onMood(second)
    setMood(THINKING)
    expect(second).toHaveBeenCalledExactlyOnceWith(THINKING)
    stopSecond()
  })
})
