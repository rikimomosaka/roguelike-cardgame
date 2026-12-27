// きれいな立ち絵の絵と、その座標。
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HERO_THEMES } from './heroThemes'
import {
  HEIGHT_TIERS, ICON_FACE, LESSON_STANDING_HEROES, SEAT_FACE, STANDING, STANDING_BREADTH, STANDING_FOOT, STANDING_HEROES, STANDING_REACH, STANDING_TIER,
  TIER_PERCENT, fitFor, heightUnder, heightWithin, iconBox, reachOf, seatBox, standingOf, tierTall,
  type Standing,
} from './standing'

const file = (src: string) => join(process.cwd(), 'public', src)
/** 調べる絵の全部（いつもの絵と、チュートリアルの中だけの絵）。 */
const ARTS: [string, Standing][] = [
  ...STANDING_HEROES.map((id): [string, Standing] => [id, standingOf(id)!]),
  ...LESSON_STANDING_HEROES.map((id): [string, Standing] => [`${id}（チュートリアル）`, standingOf(id, true)!]),
]
/** WebP（VP8X）の絵の大きさ。 */
function sizeOf(src: string): [number, number] {
  const head = readFileSync(file(src)).subarray(0, 40)
  expect(head.toString('ascii', 8, 16)).toBe('WEBPVP8X')
  return [head.readUIntLE(24, 3) + 1, head.readUIntLE(27, 3) + 1]
}

describe('きれいな立ち絵', () => {
  it('絵のある主人公は、テーマのある主人公と、セレス（テーマはまだ無いが、きれいな絵で立つ）', () => {
    expect([...STANDING_HEROES].sort()).toEqual([...HERO_THEMES.map(theme => theme.id), 'enhancer_ceres'].sort())
    expect(standingOf('enhancer_ceres')?.src).toBe('/assets/v2/standing/enhancer_ceres.webp')
    expect(standingOf('nobody')).toBeNull()
  })

  it('チュートリアルの中のつかさは、会話の表情の絵と同じ姿のまま。ほかの人と、チュートリアルの外は、いつもの絵', () => {
    expect(LESSON_STANDING_HEROES).toEqual(['tutorial_tsukasa'])
    expect(standingOf('tutorial_tsukasa')?.src).toBe('/assets/standing_hd/tutorial_tsukasa.webp')
    expect(standingOf('tutorial_tsukasa')?.close).toBe('/assets/v2/closeup/tutorial_tsukasa.webp')
    expect(standingOf('tutorial_tsukasa', true)?.src).toBe('/assets/standing_hd/tsukasa.webp')
    expect(standingOf('tutorial_tsukasa', true)?.close).toBe('/assets/v2/closeup/tsukasa.webp')
    expect(standingOf('default', true)).toBe(standingOf('default'))
    expect(standingOf('nobody', true)).toBeNull()
  })

  it.each(ARTS)('%s: 立ち姿と大写しの絵があり、決まった大きさで、軽い', (_, art) => {
    expect(existsSync(file(art.src)), art.src).toBe(true)
    expect(existsSync(file(art.close)), art.close).toBe(true)
    expect(sizeOf(art.src)).toEqual([STANDING.width, STANDING.height])
    expect(sizeOf(art.close)).toEqual([STANDING.width * 1.5, STANDING.height * 1.5])
    expect(statSync(file(art.src)).size).toBeLessThan(200_000)
    expect(statSync(file(art.close)).size).toBeLessThan(300_000)
  })

  it('顔のアイコンは、セラの前の顔絵が枠に出ていた時と同じ置き方（76px の枠で、絵の 1px = 0.1788px・目は (49.7, 36.6)）', () => {
    const box = iconBox(standingOf('default')!)
    expect(box.size * 76).toBeCloseTo(0.1788, 3)
    expect((box.left + 362 * box.size) * 76).toBeCloseTo(49.67, 1)
    expect((box.top + 254 * box.size) * 76).toBeCloseTo(36.63, 1)
  })

  it.each(STANDING_HEROES)('%s: 顔のアイコンでは、頭の大きさと目の高さがセラと同じで、顔が枠に収まる（横は、決めた分だけずらす）', id => {
    const art = standingOf(id)!
    const { eyes: [x, y], head: [top, chin] } = art
    const box = iconBox(art)
    expect((chin - top) * box.size).toBeCloseTo(ICON_FACE.head, 6)
    expect(box.left + x * box.size).toBeCloseTo(ICON_FACE.x + (art.iconShift ?? 0), 6)
    expect(box.top + y * box.size).toBeCloseTo(ICON_FACE.y, 6)
    expect(box.width / box.height).toBeCloseTo(STANDING.width / STANDING.height, 6)
    // 頭のてっぺんとあごは、枠の中。絵は、枠の右と下の端まで届く（体の途中で、絵が終わらない）。
    expect(box.top + top * box.size).toBeGreaterThan(0)
    expect(box.top + chin * box.size).toBeLessThan(1)
    expect(box.left + box.width).toBeGreaterThanOrEqual(1)
    expect(box.top + box.height).toBeGreaterThanOrEqual(1)
  })

  it('顔のアイコンで横へずらすのは、目をそろえると頭が右へ寄る 3 人だけ（シオン・ユノ・リラ。左へ戻す）', () => {
    const shifted = STANDING_HEROES.filter(id => standingOf(id)!.iconShift !== undefined)
    expect(shifted.sort()).toEqual(['enhancer_lyra', 'striker_shion', 'tactician_yuno'])
    for (const id of shifted) {
      const shift = standingOf(id)!.iconShift!
      expect(shift).toBeLessThan(0)
      expect(shift).toBeGreaterThan(-0.2)
    }
  })

  it('小さい顔のアイコンは、セラのドットの顔絵が等倍で出ていた時と同じ置き方（絵の 1px = 0.282px・目は、枠の真ん中から右へ 0.5px・上へ 0.5px）', () => {
    // 前は、顔絵（120×160）の (78, 61) を、枠の真ん中の 2px 上に置いていた。顔絵の中のセラの目の真ん中は (78.5, 62.5)。
    expect(SEAT_FACE).toEqual({ head: 61, x: 78.5 - 78, y: 62.5 - 61 - 2 })
    const box = seatBox(standingOf('default')!)
    expect(box.size).toBeCloseTo(0.282, 3)
    expect(362 * box.size - box.eyeX).toBeCloseTo(0.5, 6)
    expect(254 * box.size - box.eyeY).toBeCloseTo(-0.5, 6)
  })

  it.each(STANDING_HEROES)('%s: 小さい顔のアイコンでは、頭の大きさと目の位置がセラと同じ（横へずらす人はいない）。枠の端まで絵がある', id => {
    const art = standingOf(id)!
    const { eyes: [x, y], head: [top, chin] } = art
    const box = seatBox(art)
    expect((chin - top) * box.size).toBeCloseTo(SEAT_FACE.head, 6)
    expect(x * box.size - box.eyeX).toBeCloseTo(SEAT_FACE.x, 6)
    expect(y * box.size - box.eyeY).toBeCloseTo(SEAT_FACE.y, 6)
    expect(box.width / box.height).toBeCloseTo(STANDING.width / STANDING.height, 6)
    // 横へずらす量（iconShift）を足しても引いても、置き方は変わらない。
    expect(seatBox({ ...art, iconShift: -0.15 } as Standing)).toEqual(box)
    // 札・並び・帯・ピンの枠（大きくても 1 辺 52px）では、絵は枠の四方の端まで届く（だれかの様子の 108px の枠だけ、絵の外の地の色が少し見える人がいる）。
    for (const room of [box.eyeX, box.width - box.eyeX, box.eyeY, box.height - box.eyeY]) expect(room).toBeGreaterThanOrEqual(30)
  })

  /** 絵の中の背（足の裏〜頭のてっぺん。髪飾り・角・帽子・武器は入れない）と、並べた時の背（セラの絵の px）。 */
  const tallOf = (art: Standing) => STANDING_FOOT - art.head[0]
  const shownTall = (art: Standing) => tallOf(art) * art.scale
  const sera = standingOf('default')!

  it('段階 1 の背は、セラの背（セラが物差しで、100%）', () => {
    expect(TIER_PERCENT[1]).toBe(100)
    expect(tierTall(1)).toBe(tallOf(sera))
    expect(tierTall(1)).toBe(771)
    expect(sera.tier).toBe(1)
    expect(sera.scale).toBe(1)
  })

  it('段階は 3 つ。背は、セラの 100%・110%・120%（771・848.1・925.2px）。となりの段階との差は、どちらもセラの背の 1 割', () => {
    expect(HEIGHT_TIERS).toEqual([1, 2, 3])
    expect(TIER_PERCENT).toEqual({ 1: 100, 2: 110, 3: 120 })
    // 比は、丸めの誤差の中で、ぴったり 1.1 倍・1.2 倍。
    expect(tierTall(2) / tierTall(1)).toBeCloseTo(1.1, 12)
    expect(tierTall(3) / tierTall(1)).toBeCloseTo(1.2, 12)
    expect(tierTall(2)).toBeCloseTo(848.1, 9)
    expect(tierTall(3)).toBeCloseTo(925.2, 9)
    const steps = [tierTall(2) - tierTall(1), tierTall(3) - tierTall(2)]
    expect(steps[0]).toBeCloseTo(tierTall(1) * 0.1, 9)
    expect(steps[1]).toBeCloseTo(tierTall(1) * 0.1, 9)
  })

  it('上の段階ほど背が高い。極端な差にしない（いちばん高い段階でも、基本の 1.3 倍まで。前の 114%・128% より小さい）', () => {
    expect(tierTall(2)).toBeGreaterThan(tierTall(1))
    expect(tierTall(3)).toBeGreaterThan(tierTall(2))
    expect(tierTall(3) / tierTall(1)).toBeLessThanOrEqual(1.3)
    // 前の版（セラの顔の半分 108px ずつ）は 879px・987px。
    expect(tierTall(2)).toBeLessThan(879)
    expect(tierTall(3)).toBeLessThan(987)
  })

  it('段階 3（いちばん高い）はカインとバルド、段階 2 はテオとユノ。ほかの人は、シオンとつかさも入れて、みんな段階 1', () => {
    const inTier = (tier: number) => STANDING_HEROES.filter(id => standingOf(id)!.tier === tier).sort()
    expect(inTier(3)).toEqual(['guardian_baldo', 'striker_cain'])
    expect(inTier(2)).toEqual(['tactician_theo', 'tactician_yuno'])
    expect(inTier(1)).toEqual(STANDING_HEROES.filter(id => !['guardian_baldo', 'striker_cain', 'tactician_theo', 'tactician_yuno'].includes(id)).sort())
    expect(inTier(1)).toContain('striker_shion')
    expect(inTier(1)).toContain('tutorial_tsukasa')
    // 表に書いた段階が、そのまま絵に付く（絵のファイルの名前で引く）。
    for (const id of STANDING_HEROES) expect(standingOf(id)!.tier, id).toBe(STANDING_TIER[id as keyof typeof STANDING_TIER])
  })

  it.each(ARTS)('%s: 並べた時の背（足の裏〜頭のてっぺん）は、その段階の背とぴったり同じ。比は、絵の座標から出る', (_, art) => {
    expect(shownTall(art)).toBeCloseTo(tierTall(art.tier), 6)
    expect(art.scale).toBeCloseTo(tierTall(art.tier) / tallOf(art), 9)
  })

  it('カインとバルドは、並べた時にいちばん背が高い。テオとユノは、その次（どちらも、下の段階より、セラの背の 1 割高い）', () => {
    const shown = (id: string) => shownTall(standingOf(id)!)
    const tall = ['striker_cain', 'guardian_baldo']
    const middle = ['tactician_theo', 'tactician_yuno']
    const low = STANDING_HEROES.filter(id => !tall.includes(id) && !middle.includes(id))
    expect(shown('striker_cain')).toBeCloseTo(shown('guardian_baldo'), 6)
    expect(shown('tactician_theo')).toBeCloseTo(shown('tactician_yuno'), 6)
    for (const id of low) {
      expect(shown(id), id).toBeCloseTo(shown('default'), 6)
      expect(shown('tactician_theo') - shown(id), id).toBeCloseTo(shown('default') * 0.1, 6)
    }
    for (const id of middle) expect(shown('striker_cain') - shown(id), id).toBeCloseTo(shown('default') * 0.1, 6)
    expect(Math.max(...STANDING_HEROES.map(shown))).toBeCloseTo(shown('striker_cain'), 6)
  })

  it('チュートリアルの中のつかさは、いつものつかさと同じ段階で、背が同じ（絵が違っても、同じ人）', () => {
    const usual = standingOf('tutorial_tsukasa')!
    const lesson = standingOf('tutorial_tsukasa', true)!
    expect(lesson.tier).toBe(usual.tier)
    expect(lesson.tier).toBe(STANDING_TIER.tsukasa)
    expect(shownTall(lesson)).toBeCloseTo(shownTall(usual), 6)
    expect(shownTall(lesson)).toBeCloseTo(shownTall(sera), 6)
  })

  it.each(ARTS)('%s: 見えている所の上の端は、頭のてっぺんより上（髪・飾り・武器の先）', (_, art) => {
    expect(art.crown).toBeGreaterThanOrEqual(0)
    expect(art.crown).toBeLessThanOrEqual(art.head[0])
  })

  it('いちばん上まで届く人・いちばん幅を取る人は、鎌を掲げたカイン（段階 3 で、武器が絵の端まである）', () => {
    const cain = standingOf('striker_cain')!
    expect(STANDING_REACH).toBeCloseTo((STANDING_FOOT - cain.crown) * cain.scale, 6)
    expect(STANDING_BREADTH).toBeCloseTo(STANDING.width * cain.scale, 6)
    for (const id of STANDING_HEROES) {
      const art = standingOf(id)!
      expect(reachOf([id]), id).toBeCloseTo((STANDING_FOOT - art.crown) * art.scale, 6)
      expect(reachOf([id]), id).toBeLessThanOrEqual(STANDING_REACH)
      expect(STANDING.width * art.scale, id).toBeLessThanOrEqual(STANDING_BREADTH)
    }
    // 何人かの中では、いちばん上まで届く人。絵の無い人は数えない。
    expect(reachOf(['default', 'guardian_baldo', 'enhancer_lilith'])).toBeCloseTo(reachOf(['guardian_baldo']), 6)
    expect(reachOf(STANDING_HEROES)).toBe(STANDING_REACH)
    expect(reachOf(['nobody'])).toBe(0)
    expect(reachOf([])).toBe(0)
  })

  it.each([
    ['図鑑', 440, 510, 396], ['主人公選び・待合', 440, 610, 396], ['デッキの窓', 340, 460, 300], ['上だけ', 500, 300, undefined],
  ] as const)('%s: 画面の高さは、だれの絵も、決めた高さ・幅の場所から出ない、いちばん大きい高さ', (_, wish, tall, wide) => {
    const height = heightWithin(wish, tall, wide)
    expect(height).toBeLessThanOrEqual(wish)
    const fits = (h: number) => STANDING_HEROES.every(id => {
      const art = standingOf(id)!
      const k = h / STANDING.height * art.scale
      return (STANDING_FOOT - art.crown) * k <= tall && (wide === undefined || STANDING.width * k <= wide)
    })
    expect(fits(height)).toBe(true)
    // これより 1 でも大きくすると、だれかが出る（願った高さまでは届かない場所）。
    expect(height).toBeLessThan(wish)
    expect(fits(height + 1)).toBe(false)
    // 場所が足りていれば、願った高さのまま。
    expect(heightWithin(wish, 10_000)).toBe(wish)
    expect(heightWithin(wish, 10_000, 10_000)).toBe(wish)
  })

  it('画面ごとの高さ（比が 1 の人の絵の高さ）: 図鑑 409・主人公選びと待合の上限 416・デッキの窓 315（段階を入れる前は 440・440・340。100%・114%・128% の時は 383・390・295）', () => {
    expect(heightWithin(440, 510, 396)).toBe(409)
    expect(heightWithin(440, 610, 396)).toBe(416)
    expect(heightWithin(340, 460, 300)).toBe(315)
    // 待合のスマホは、願う高さ 380 のまま（上にある番号の窓までは heightUnder が縮める）。
    expect(heightWithin(380, 610, 396)).toBe(380)
  })

  it('立つ人が決まっている所（表紙・メニュー）は、その人たちの絵の上の端が、足元から決めた高さより上へ出ない割合まで縮める。段階 1 の人だけなら、縮めない', () => {
    // 表紙: 高さ 560・足元から舞台の上の端の少し下まで 686（舞台の高さ 720）。
    for (const id of STANDING_HEROES) {
      const fit = fitFor([id], 560, 686)
      const top = 560 * fit * reachOf([id]) / STANDING.height
      expect(top, id).toBeLessThanOrEqual(686 + 1e-6)
      // 段階 1・2 の人と、バルドは、そのまま。縮むのは、鎌を掲げたカインだけ（2% 弱。高さ 560 → 550）。
      if (id === 'striker_cain') {
        expect(fit).toBeLessThan(1)
        expect(fit).toBeGreaterThan(0.98)
        expect(Math.floor(560 * fit)).toBe(550)
        expect(top).toBeCloseTo(686, 6)
      } else expect(fit, id).toBe(1)
    }
    // 何人かの時は、いちばん上まで届く人で決まる。絵の無い人・だれもいない時は、縮めない。
    expect(fitFor(['default', 'striker_cain'], 560, 686)).toBe(fitFor(['striker_cain'], 560, 686))
    expect(fitFor(['nobody'], 560, 686)).toBe(1)
    expect(fitFor([], 560, 686)).toBe(1)
    // 場所が広ければ、だれも縮まない。
    expect(fitFor(STANDING_HEROES, 560, 10_000)).toBe(1)
  })

  it('上に窓がある時は、いちばん上まで届く人（カイン）の絵の上の端が窓の下に来るまで、全員を同じ割合で縮める。足りていれば、そのまま', () => {
    // 待合（スマホ）: 足元 700・窓の下 398。いちばん上の端 = 足元 - 高さ × 届く長さ / 絵の高さ。
    const tall = heightUnder(380, 700, 398)
    expect(tall).toBeLessThan(380)
    expect(700 - tall * STANDING_REACH / STANDING.height).toBeGreaterThanOrEqual(398)
    expect(700 - (tall + 1) * STANDING_REACH / STANDING.height).toBeLessThan(398)
    expect(heightUnder(150, 700, 398)).toBe(150)
    // 並べる前（足元が 0）・窓が足元より下まである時は、そのまま。縮めるのは 3 分の 1 まで。
    expect(heightUnder(380, 0, 10)).toBe(380)
    expect(heightUnder(380, 700, 690)).toBe(127)
  })

  it.each(ARTS)('%s: 目は顔の高さに、足は足元の線に収まる', (_, { eyes: [x, y], head: [top, chin], foot, stance }) => {
    expect(x).toBeGreaterThan(200)
    expect(x).toBeLessThan(450)
    expect(y).toBeGreaterThan(120)
    expect(y).toBeLessThan(STANDING_FOOT / 2)
    // 目は、頭のてっぺんとあごの間（あご寄り）。
    expect(top).toBeGreaterThanOrEqual(0)
    expect(y).toBeGreaterThan((top + chin) / 2)
    expect(y).toBeLessThan(chin)
    expect(foot - stance / 2).toBeGreaterThan(0)
    expect(foot + stance / 2).toBeLessThan(STANDING.width)
  })
})
