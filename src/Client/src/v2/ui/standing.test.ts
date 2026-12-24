// きれいな立ち絵の絵と、その座標。
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HERO_THEMES } from './heroThemes'
import { STANDING, STANDING_FOOT, STANDING_HEROES, standingOf } from './standing'

const file = (src: string) => join(process.cwd(), 'public', src)
/** WebP（VP8X）の絵の大きさ。 */
function sizeOf(src: string): [number, number] {
  const head = readFileSync(file(src)).subarray(0, 40)
  expect(head.toString('ascii', 8, 16)).toBe('WEBPVP8X')
  return [head.readUIntLE(24, 3) + 1, head.readUIntLE(27, 3) + 1]
}

describe('きれいな立ち絵', () => {
  it('絵のある主人公は、テーマのある主人公と同じ（まだ絵の無いセレスだけ、ドット絵で立つ）', () => {
    expect([...STANDING_HEROES].sort()).toEqual(HERO_THEMES.map(theme => theme.id).filter(id => id !== 'enhancer_ceres').sort())
    expect(standingOf('enhancer_ceres')).toBeNull()
  })

  it.each(STANDING_HEROES)('%s: 立ち姿と大写しの絵があり、決まった大きさで、軽い', id => {
    const art = standingOf(id)!
    expect(existsSync(file(art.src)), art.src).toBe(true)
    expect(existsSync(file(art.close)), art.close).toBe(true)
    expect(sizeOf(art.src)).toEqual([STANDING.width, STANDING.height])
    expect(sizeOf(art.close)).toEqual([STANDING.width * 1.5, STANDING.height * 1.5])
    expect(statSync(file(art.src)).size).toBeLessThan(200_000)
    expect(statSync(file(art.close)).size).toBeLessThan(300_000)
  })

  it.each(STANDING_HEROES)('%s: 目は顔の高さに、足は足元の線に収まる', id => {
    const { eyes: [x, y], foot, stance } = standingOf(id)!
    expect(x).toBeGreaterThan(200)
    expect(x).toBeLessThan(450)
    expect(y).toBeGreaterThan(120)
    expect(y).toBeLessThan(STANDING_FOOT / 2)
    expect(foot - stance / 2).toBeGreaterThan(0)
    expect(foot + stance / 2).toBeLessThan(STANDING.width)
  })
})
