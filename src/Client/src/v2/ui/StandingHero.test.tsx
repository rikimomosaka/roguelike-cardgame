// 世界の中に立つ立ち絵: 大きさは、画面の決めた高さ × その人の比。足元は動かず、絵は切らず、裏返さない。
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { STANDING, STANDING_FOOT, STANDING_HEROES, standingOf, tierTall } from './standing'
import { StandingHero } from './StandingHero'

afterEach(cleanup)

const px = (value: string | number | undefined) => parseFloat(String(value))

describe('立ち絵の大きさ', () => {
  it.each(STANDING_HEROES)('%s: 絵の大きさは、高さ × 決めた比。足の裏は、置いた点の高さのまま', id => {
    const { container } = render(<StandingHero id={id} height={480} />)
    const art = standingOf(id)!
    const k = 480 / STANDING.height * art.scale
    const img = container.querySelector<HTMLImageElement>('.kv-standing > img')!
    expect(container.querySelector('.kv-standing')?.getAttribute('data-hero')).toBe(id)
    expect(px(img.getAttribute('height')!)).toBeCloseTo(STANDING.height * k, 6)
    expect(px(img.getAttribute('width')!)).toBeCloseTo(STANDING.width * k, 6)
    // 足の裏（絵の中の STANDING_FOOT）が、置いた点の高さ（0）に来る。体の真ん中（絵の横の真ん中）が、置いた点の横に来る。
    expect(px(img.style.top) + STANDING_FOOT * k).toBeCloseTo(0, 6)
    expect(px(img.style.left) + STANDING.width / 2 * k).toBeCloseTo(0, 6)
    // 絵は切らない（切り抜き・はみ出しを隠す指定を付けない）。左右も裏返さない（つかさのように、左右で違う絵がある）。
    expect(img.style.transform).toBe('')
    expect(img.style.clipPath).toBe('')
    expect(img.style.objectFit).toBe('')
  })

  it('同じ高さで並べると、背（足の裏〜頭のてっぺん）が段階ごとにそろう。段階 3 のカイン・バルドがいちばん高い（比は standing.ts だけが決める）', () => {
    /** 舞台の上での背（px）。 */
    const body = (id: string) => {
      const drawn = px(render(<StandingHero id={id} height={560} />).container.querySelector('img')!.getAttribute('height')!)
      return drawn * (STANDING_FOOT - standingOf(id)!.head[0]) / STANDING.height
    }
    const unit = 560 / STANDING.height
    expect(body('default')).toBeCloseTo(unit * tierTall(1), 6)
    for (const id of STANDING_HEROES) expect(body(id), id).toBeCloseTo(unit * tierTall(standingOf(id)!.tier), 6)
    expect(body('striker_cain')).toBeCloseTo(body('guardian_baldo'), 6)
    expect(body('tactician_theo')).toBeGreaterThan(body('default'))
    expect(body('striker_cain')).toBeGreaterThan(body('tactician_theo'))
  })

  it('顔で合わせる時（何人も並べる時）は、目が置いた点の横に来る', () => {
    const { container } = render(<StandingHero id="striker_shion" height={560} align="face" />)
    const art = standingOf('striker_shion')!
    const k = 560 / STANDING.height * art.scale
    expect(px(container.querySelector<HTMLImageElement>('img')!.style.left) + art.eyes[0] * k).toBeCloseTo(0, 6)
  })
})
