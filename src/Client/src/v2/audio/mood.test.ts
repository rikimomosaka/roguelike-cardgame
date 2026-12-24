import { afterEach, describe, expect, it, vi } from 'vitest'
import { moodNow, onMood, setMood } from './mood'

describe('曲の様子', () => {
  afterEach(() => setMood('action'))

  it('変わった時だけ知らせ、聞くのをやめた後は呼ばない', () => {
    const heard = vi.fn()
    const stop = onMood(heard)
    setMood('calm')
    setMood('calm')
    setMood('danger')
    expect(heard.mock.calls).toEqual([['calm'], ['danger']])
    expect(moodNow()).toBe('danger')
    stop()
    setMood('action')
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('知らせの途中でやめても、ほかの聞き手には届く', () => {
    const second = vi.fn()
    const stopFirst = onMood(() => stopFirst())
    const stopSecond = onMood(second)
    setMood('calm')
    expect(second).toHaveBeenCalledExactlyOnceWith('calm')
    stopSecond()
  })
})
