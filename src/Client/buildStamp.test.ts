// @vitest-environment node
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { UNKNOWN_STAMP, makeBuildStamp, readCommit } from './buildStamp'

const dec28 = new Date(2026, 11, 28, 9, 30)

describe('the build stamp', () => {
  it('is the month, the day and the short commit', () => {
    expect(makeBuildStamp({ now: dec28, commit: () => 'a1b2c3d' })).toBe('12-28 a1b2c3d')
    expect(makeBuildStamp({ now: new Date(2027, 0, 5), commit: () => '0123abc' })).toBe('01-05 0123abc')
  })

  it('uses RCG_BUILD_STAMP as given, and does not ask git', () => {
    const commit = () => { throw new Error('git must not be asked') }
    expect(makeBuildStamp({ env: ' 12-30 fedcba9 ', now: dec28, commit })).toBe('12-30 fedcba9')
  })

  it('falls back to its own stamp when RCG_BUILD_STAMP is empty', () => {
    expect(makeBuildStamp({ env: '   ', now: dec28, commit: () => 'a1b2c3d' })).toBe('12-28 a1b2c3d')
  })

  it('is "unknown" when the commit cannot be read', () => {
    expect(makeBuildStamp({ now: dec28, commit: () => null })).toBe(UNKNOWN_STAMP)
    expect(UNKNOWN_STAMP).toBe('不明')
  })

  it('cuts an overlong RCG_BUILD_STAMP (it is shown small in a corner)', () => {
    expect(makeBuildStamp({ env: 'x'.repeat(200), commit: () => null })).toHaveLength(40)
  })
})

describe('reading the commit', () => {
  it('gives a short hexadecimal name inside a git work tree, or null outside one', () => {
    const here = readCommit(path.dirname(fileURLToPath(import.meta.url)))
    if (here !== null) expect(here).toMatch(/^[0-9a-f]{7,40}$/)
    // 一時フォルダーは git の作業ツリーではない（そこが作業ツリーの PC でも、決まった形の名前か null になる）。
    const outside = readCommit(os.tmpdir())
    if (outside !== null) expect(outside).toMatch(/^[0-9a-f]{7,40}$/)
  })

  it('gives null for a folder that does not exist', () => {
    expect(readCommit(path.join(os.tmpdir(), 'rcg-no-such-folder-for-build-stamp'))).toBeNull()
  })
})
