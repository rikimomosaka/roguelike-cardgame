// 主人公ごとの画面の姿: 全員分あって、1 人ずつ違い、字が読めること。エナジーの器の形と、動きの絵の読み方も確かめる。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { heroMotions, type HeroAtlas } from '../../presentation/assets'
import { MARKS } from '../fx/marks'
import { TONE } from '../fx/plot'
import { atlasOf, brandishOf, heroSheet, standSheet } from './heroSheets'
import { BASE, FOE, HERO_THEMES, themeOf, type HeroTheme } from './heroThemes'
import { contrast, rgba, type Paint } from './pixelArt'
import { drawKit, kitColors } from './pixelKit'
import { useKit, useKitOn, useKitOver } from './useKit'
import { drawVessel } from './vessels'

const pixels = readFileSync('src/v2/styles/pixel.css', 'utf8')
const TEXT = /--kv-text:\s*(#[0-9a-f]{6})/i.exec(pixels)![1] as Paint
// FOE = 敵向けの姿（行動確認で、敵と、味方にした敵の画面を見ている間だけ着せる。主人公の表には入れない）。
const everyone: readonly HeroTheme[] = [BASE, FOE, ...HERO_THEMES]

describe('主人公ごとの姿', () => {
  it('戦闘絵があるうち、専用テーマが未実装なのは紹介だけのセレス', () => {
    const heroes = readdirSync('public/assets/actors/heroes')
    expect(heroes.length).toBeGreaterThan(10)
    expect(heroes.filter(id => themeOf(id) === BASE)).toEqual(['enhancer_ceres'])
    expect(HERO_THEMES.map(theme => theme.id).filter(id => !heroes.includes(id))).toEqual([])
  })

  it('決まっていない間と、まだ表に無い主人公は、元の姿', () => {
    expect([null, undefined, '', 'someone_new'].map(id => themeOf(id).id)).toEqual(Array(4).fill('base'))
  })

  it('器の形・印・窓の色・角の飾りは、1 人ずつ違う', () => {
    for (const pick of [
      ({ kit }: HeroTheme) => kit.vessel, ({ mark }: HeroTheme) => mark, ({ kit }: HeroTheme) => kit.night.join(), ({ kit }: HeroTheme) => kit.corner.join(),
      ({ kit }: HeroTheme) => Object.values(kit.metal).join(),
    ]) expect(new Set(HERO_THEMES.map(pick)).size).toBe(HERO_THEMES.length)
  })

  it('敵向けの姿は、主人公のだれとも違う器・窓の色・角の飾りで、主人公の表には入っていない', () => {
    expect(HERO_THEMES).not.toContain(FOE)
    expect(themeOf(FOE.id)).toBe(BASE)
    for (const pick of [
      ({ kit }: HeroTheme) => kit.vessel, ({ kit }: HeroTheme) => kit.night.join(), ({ kit }: HeroTheme) => kit.corner.join(), ({ kit }: HeroTheme) => Object.values(kit.metal).join(),
    ]) expect([BASE, ...HERO_THEMES].map(pick)).not.toContain(pick(FOE))
  })

  it.each(everyone.map(theme => [theme.id, theme] as const))('%s: 字が読める色で、飾りも星も形になっている', (_, theme) => {
    const { kit, star: [points, skip], eyes: [eyeX, eyeY], mark, tone, accent } = theme
    // 窓の地（上から下まで）と、ふつうのボタンの面。
    for (const ground of [...kit.night, kit.face]) expect(contrast(TEXT, ground)).toBeGreaterThan(4.5)
    const colors = kitColors(kit)
    for (const name of ['--kv-text-soft', '--kv-text-faint']) expect(contrast(colors[name], kit.night[0]), name).toBeGreaterThanOrEqual(4.5)
    expect(contrast(colors['--kv-text-off'], kit.night[0])).toBeGreaterThanOrEqual(2.3)
    // 大事なボタンの白い字は、この色の縁取りで読ませる。
    expect(contrast('#FFFFFF', colors['--kv-key-ink'])).toBeGreaterThan(7)
    expect(kit.corner).toHaveLength(7)
    for (const row of kit.corner) expect(row).toMatch(/^[.owlcdAB]{7}$/)
    // 角を 1 つ飛ばし以上でつなぐ星は、線が真ん中を通りすぎない。
    expect(points).toBeGreaterThanOrEqual(3)
    expect(skip * 2).toBeLessThan(points)
    expect(MARKS[mark]).toBeDefined()
    expect(TONE[tone] && TONE[accent]).toBeDefined()
    expect(tone).not.toBe(accent)
    // 顔絵（120×160）の中の、目の高さ。
    expect(eyeX > 40 && eyeX < 90 && eyeY > 20 && eyeY < 80).toBe(true)
  })

  it('地図のペンの色は、どの 2 人が並んでも見分けがつく', () => {
    const close = HERO_THEMES.flatMap((one, i) => HERO_THEMES.slice(i + 1).flatMap(other => {
      const [a, b] = [rgba(one.kit.ink), rgba(other.kit.ink)]
      const gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      return gap < 70 ? [`${one.id} と ${other.id}: ${Math.round(gap)}`] : []
    }))
    expect(close).toEqual([])
  })

  it('狙いの玉は、合った時の赤と見分けがつく', () => {
    const hue = (paint: Paint) => {
      const [r, g, b] = rgba(paint)
      const top = Math.max(r, g, b)
      const span = top - Math.min(r, g, b) || 1
      const turn = top === r ? ((g - b) / span + 6) % 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4
      return { turn: turn * 60, vivid: span / 255 }
    }
    for (const { id, kit } of everyone) {
      const { turn, vivid } = hue((kit.aim ?? kit.gem).body)
      const nearRed = vivid > 0.45 && (turn < 18 || turn > 335)
      expect(nearRed, id).toBe(false)
    }
  })

  it('部品の絵は、どの主人公でも同じ名前・同じ大きさ（CSS の切り分けが、ずれない）', () => {
    const sizes = (theme: HeroTheme) => Object.entries(drawKit(theme.kit, theme.mark)).map(([name, { width, height }]) => `${name} ${width}x${height}`)
    const base = sizes(BASE)
    for (const theme of [FOE, ...HERO_THEMES]) expect(sizes(theme)).toEqual(base)
  })
})

describe('エナジーの器', () => {
  const shapes = [FOE, ...HERO_THEMES].map(({ id, kit }) => [kit.vessel, id, kit] as const)

  it.each(shapes)('%s（%s）は、絵の端で切れず、縁が閉じている', (shape, _, kit) => {
    if (shape === 'gem') throw new Error('gem is the shared one')
    const { width, height, data } = drawVessel(shape, kit)
    const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] > 0
    // 縁は夜色。竪琴の弦だけは、縁の外（腕の間）に 1 ドットで張る。
    const edges = (shape === 'harp' ? ['#070A1C', kit.metal.bright] as const : ['#070A1C'] as const).map(paint => rgba(paint).slice(0, 3).join())
    const closed = (x: number, y: number) => edges.includes([...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)].join())
    let count = 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!filled(x, y)) continue
        count++
        const open = !filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1)
        if (open) expect(closed(x, y), `${x},${y}`).toBe(true)
      }
    }
    // 数字を重ねる場所がある（細すぎない）。
    expect(count).toBeGreaterThan(width * height * 0.34)
  })
})

describe('主人公の動きの絵', () => {
  it('全員の待機を本人の共有シートから読む。未登録の人には絵を返さない', () => {
    for (const id of readdirSync('public/assets/actors/heroes')) {
      expect(heroSheet(id)).toMatchObject({ src: `/assets/actors/heroes/${id}/battle.png` + (id === 'default' ? '?v=991bf2fbfcd6' : ''), motion: 'idle', loop: true })
      expect(standSheet('heroes', id)).toBe(`/assets/actors/heroes/${id}/stand.png`)
    }
    expect(heroSheet('someone_new')).toBeNull()
  })

  it('指す絵は、どれも本当にある', () => {
    for (const { id } of HERO_THEMES) {
      for (const motion of ['idle', 'attack', 'down', 'victory']) {
        const sheet = heroSheet(id, motion)
        if (sheet) expect(existsSync(`public${sheet.src.split('?')[0]}`), sheet.src).toBe(true)
      }
    }
  })

  it('帯の絵は、横に並んだこまを順に送る。1 こまだけなら、動かない絵とみなす', () => {
    expect(atlasOf({ frames: 4 })).toMatchObject({ columns: 4, indices: [0, 1, 2, 3] })
    expect(atlasOf({ frames: 1 })).toBeUndefined()
    // 同じ表は、いつも同じ物（動きが初めからやり直しにならない）。
    expect(atlasOf({ frames: 4 })).toBe(atlasOf({ frames: 4 }))
  })

  it('構えは、振り上げる所まで行って、元の姿へ戻る（振り下ろさない）', () => {
    const attack = atlasOf(heroMotions('striker_cain')?.attack) as HeroAtlas
    const { indices } = brandishOf(attack)
    const top = Math.round(attack.indices.length * 0.36)
    expect(indices[0]).toBe(attack.indices[0])
    expect(indices.at(-1)).toBe(attack.indices[0])
    expect(indices).toContain(attack.indices[top])
    expect(indices.some(index => attack.indices.indexOf(index) > top)).toBe(false)
    expect(brandishOf(attack)).toBe(brandishOf(attack))
  })
})

describe('部品の着せ替え', () => {
  it('主人公が決まると着替え、画面が消えたら元の姿へ戻る', () => {
    const root = document.documentElement
    const { result, rerender, unmount } = renderHook(({ id }: { id: string | null }) => useKit(id), { initialProps: { id: null as string | null } })
    expect(root.dataset.kvHero).toBe('base')
    rerender({ id: 'striker_shion' })
    expect([result.current.id, root.dataset.kvHero]).toEqual(['striker_shion', 'striker_shion'])
    expect(root.style.getPropertyValue('--kv-ground')).toBe(themeOf('striker_shion').kit.night[1])
    unmount()
    expect(root.dataset.kvHero).toBe('base')
    expect(root.style.getPropertyValue('--kv-ground')).toBe(BASE.kit.night[1])
  })

  it('しばらくの間だけ別の姿を着せると、外した時に、画面の主人公の姿へ戻る（行動確認）', () => {
    const root = document.documentElement
    const screen = renderHook(() => useKit('striker_cain'))
    const over = renderHook(({ theme }: { theme: HeroTheme | null }) => useKitOver(theme), { initialProps: { theme: null as HeroTheme | null } })
    expect(root.dataset.kvHero).toBe('striker_cain')
    over.rerender({ theme: FOE })
    expect(root.dataset.kvHero).toBe('foe')
    expect(root.style.getPropertyValue('--kv-ground')).toBe(FOE.kit.night[1])
    // 見る相手を替えた時は、その人の姿へ。
    over.rerender({ theme: themeOf('striker_shion') })
    expect(root.dataset.kvHero).toBe('striker_shion')
    over.rerender({ theme: null })
    expect(root.dataset.kvHero).toBe('striker_cain')
    expect(root.style.getPropertyValue('--kv-ground')).toBe(themeOf('striker_cain').kit.night[1])
    // 着せたまま画面ごと消えても、次の画面に残らない。
    over.rerender({ theme: FOE })
    over.unmount()
    expect(root.dataset.kvHero).toBe('striker_cain')
    screen.unmount()
    expect(root.dataset.kvHero).toBe('base')
  })

  it('画面の一部だけを着替えさせても、ほかの部品は元の姿のまま（メニューの「今の旅」）', () => {
    const card = document.createElement('div')
    const ref = { current: null as HTMLElement | null }
    const { rerender } = renderHook(({ id }) => { useKitOn(ref, id) }, { initialProps: { id: 'striker_cain' } })
    // 部品は、後から出て来てもよい。
    ref.current = card
    rerender({ id: 'striker_cain' })
    expect(card.style.getPropertyValue('--kv-ground')).toBe(themeOf('striker_cain').kit.night[1])
    expect(document.documentElement.dataset.kvHero).not.toBe('striker_cain')
    rerender({ id: 'striker_shion' })
    expect(card.style.getPropertyValue('--kv-ground')).toBe(themeOf('striker_shion').kit.night[1])
  })
})
