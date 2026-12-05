import { describe, expect, it } from 'vitest'
import { computeShellFrame, shouldUsePortraitShell } from './portraitShellLayout'

const phone = { embedded: false, coarsePointer: true, maxTouchPoints: 5, search: '' }
const desktop = { embedded: false, coarsePointer: false, maxTouchPoints: 0, search: '' }

describe('shouldUsePortraitShell', () => {
  it('wraps the game on touch devices only', () => {
    expect(shouldUsePortraitShell(phone)).toBe(true)
    expect(shouldUsePortraitShell(desktop)).toBe(false)
    // タッチ画面つきのノート PC（主な入力はマウス）は対象外。
    expect(shouldUsePortraitShell({ ...desktop, maxTouchPoints: 10 })).toBe(false)
  })

  it('never wraps again inside the frame, or on the data workbench', () => {
    expect(shouldUsePortraitShell({ ...phone, embedded: true })).toBe(false)
    expect(shouldUsePortraitShell({ ...phone, search: '?dev=cards' })).toBe(false)
    expect(shouldUsePortraitShell({ ...phone, embedded: true, search: '?shell=1' })).toBe(false)
  })

  it('can be forced on or off from the address for checking', () => {
    expect(shouldUsePortraitShell({ ...desktop, search: '?shell=1' })).toBe(true)
    expect(shouldUsePortraitShell({ ...phone, search: '?shell=0' })).toBe(false)
  })
})

describe('computeShellFrame', () => {
  it('turns a phone held upright into a landscape window that fills the screen', () => {
    const frame = computeShellFrame(390, 844)
    expect(frame).toEqual({
      rotated: true,
      width: 844,
      height: 390,
      transform: 'translateX(390px) rotate(90deg)',
    })
  })

  it('shows the game as it is once the screen is landscape', () => {
    expect(computeShellFrame(844, 390)).toEqual({
      rotated: false, width: 844, height: 390, transform: 'none',
    })
  })

  it('leaves an upright tablet alone unless asked', () => {
    expect(computeShellFrame(768, 1024).rotated).toBe(false)
    expect(computeShellFrame(768, 1024, true)).toMatchObject({ rotated: true, width: 1024, height: 768 })
    // 横長なら頼まれても回さない。
    expect(computeShellFrame(1024, 768, true).rotated).toBe(false)
  })
})
