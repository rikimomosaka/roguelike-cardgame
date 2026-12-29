// 主人公ごとの画面の姿: 全員分あって、1 人ずつ違い、字が読めること。エナジーの器の形と、動きの絵の読み方も確かめる。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { heroMotions, type HeroAtlas } from '../../presentation/assets'
import { MARKS } from '../fx/marks'
import { NIGHT, pack, TONE } from '../fx/plot'
import { BADGE_PIXELS } from './badgePixels'
import { drawBadge } from './badges'
import { atlasOf, brandishOf, heroSheet, standSheet } from './heroSheets'
import { BASE, FOE, HERO_THEMES, themeOf, type HeroTheme } from './heroThemes'
import { contrast, rgba, type Bitmap, type Paint } from './pixelArt'
import { drawKit, kitColors } from './pixelKit'
import { useKit, useKitOn, useKitOver } from './useKit'

const pixels = readFileSync('src/v2/styles/pixel.css', 'utf8')
const TEXT = /--kv-text:\s*(#[0-9a-f]{6})/i.exec(pixels)![1] as Paint
// FOE = 敵向けの姿（行動確認で、敵と、味方にした敵の画面を見ている間だけ着せる。主人公の表には入れない）。
const everyone: readonly HeroTheme[] = [BASE, FOE, ...HERO_THEMES]

describe('主人公ごとの姿', () => {
  it('戦闘絵のある主人公全員に専用テーマがある', () => {
    const heroes = readdirSync('public/assets/actors/heroes')
    expect(HERO_THEMES.map(theme => theme.id).sort()).toEqual(heroes.sort())
    expect(themeOf('enhancer_ceres').kit.vessel).toBe('lily')
    expect(themeOf('striker_shion').kit.vessel).toBe('orb')
    expect(themeOf('tactician_arle').kit.vessel).toBe('flask')
  })

  it('セレスの印・星・角飾り・ペンは既存の姿と重ならない', () => {
    const ceres = themeOf('enhancer_ceres')
    const others = everyone.filter(theme => theme !== ceres)
    for (const pick of [
      (t: HeroTheme) => t.mark, (t: HeroTheme) => t.star.join(), (t: HeroTheme) => t.kit.corner.join(), (t: HeroTheme) => t.kit.ink,
    ]) expect(others.map(pick)).not.toContain(pick(ceres))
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

describe('エナジーとパックのバッジ', () => {
  const dots = (image: Bitmap) => new Uint32Array(image.data.buffer)
  const silhouette = (image: Bitmap) => dots(image).map(color => color >>> 24).join(',')
  const brightness = (image: Bitmap) => dots(image).reduce((sum, c) => sum + (c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255), 0)

  it('味方・敵汎用と主人公13人が別のシルエットで、データと対応する', () => {
    expect(Object.keys(BADGE_PIXELS).sort()).toEqual(everyone.map(t => t.kit.vessel).sort())
    expect(new Set(everyone.map(t => silhouette(drawBadge(t.kit)))).size).toBe(15)
  })

  it.each([37, 40, 80, 84])('セラの剣と残光は %i 角で、縁を除いてもひと続き', size => {
    const pixels = dots(drawBadge(themeOf('default').kit, size))
    for (const withEdge of [true, false]) {
      const remaining = pixels.map(c => c && (withEdge || c !== NIGHT) ? 1 : 0)
      const start = remaining.indexOf(1)
      expect(start).toBeGreaterThanOrEqual(0)
      // 外周は透明。上下左右だけで両方の剣先から柄までたどれること。
      const stack = [start]
      while (stack.length) {
        const i = stack.pop()!
        if (!remaining[i]) continue
        remaining[i] = 0
        stack.push(i - 1, i + 1, i - size, i + size)
      }
      expect(remaining.includes(1)).toBe(false)
    }
  })

  it('セラの残光は分身の斬撃と同じ青、実体は銀。使い切りで残光も暗くなる', () => {
    const kit = themeOf('default').kit
    const low = dots(drawKit(kit)['energy-low'])
    for (const size of [37, 40]) {
      const pixels = dots(drawBadge(kit, size))
      for (const color of TONE.azure) expect(pixels).toContain(color)
      expect(pixels).toContain(TONE.silver[1])
    }
    for (const color of TONE.azure) expect(low).not.toContain(color)
  })

  it.each([37, 40])('セラの刀は %i 角でも銀刃の背が全長で緋に続き、残光の芯が交差の前後で一直線', size => {
    const kit = themeOf('default').kit
    const pixels = dots(drawBadge(kit, size))
    const red = pack(kit.gem.body)
    const crossing = size === 40 ? 20 : 18
    // 切っ先から鍔の直前まで。銀の左隣の緋が、前の行の緋と少なくとも1列で重なる。
    const last = size === 40 ? 30 : 28
    for (let y = 3; y <= last; y++) {
      const row = pixels.subarray(y * size, (y + 1) * size)
      const silver = row.findIndex(c => c === TONE.silver[0] || c === TONE.silver[1])
      expect(row[silver - 1], `背 y=${y}`).toBe(red)
      const start = row.indexOf(red)
      expect(row.subarray(start, silver).every(c => c === red)).toBe(true)
      if (y > 3) expect(pixels.subarray((y - 1) * size + start, (y - 1) * size + silver)).toContain(red)
      // 実体とその影に隠れる3行を除き、青白い芯は x = y の上にある。
      if (y < crossing || y > crossing + 2) expect(row[y], `残光 y=${y}`).toBe(TONE.azure[0])
    }
  })

  it.each([37, 40])('シルヴィの %i 角の三日月は右に開き、銀の上下の先の間から青緑の羽根が伸びる', size => {
    const pixels = dots(drawBadge(themeOf('guardian_sylvie').kit, size))
    const right = (top: number, bottom: number) => pixels.filter((_, i) => {
      const y = Math.floor(i / size) / size
      return i % size >= size * 0.8 && y >= top && y < bottom
    })
    expect(right(0, 0.2).some(c => TONE.silver.includes(c))).toBe(true)
    expect(right(0.2, 0.4).some(c => TONE.teal.includes(c))).toBe(true)
    // 羽根の下縁と月の下端に挟まれた開口部。中央から下へ高さの1/8は透明。
    expect(right(0.5, 0.625).every(c => !c)).toBe(true)
    expect(right(0.65, 1).some(c => TONE.silver.includes(c))).toBe(true)
  })

  it('泡を除いたアルルの瓶は縦長', () => {
    const span = (line: string) => line.replace(/^\.+|\.+$/g, '').length
    const height = (rows: readonly string[]) => span(rows.map(row => row[20]).join(''))
    const { flask } = BADGE_PIXELS
    // 瓶の外の泡は上半分にある。
    expect(Math.max(...flask.slice(20).map(span))).toBeLessThan(height(flask))
  })

  it.each(everyone)('$id は全サイズで縁が閉じ、中央が塗られ、外周に余白がある', ({ kit }) => {
    const rows = BADGE_PIXELS[kit.vessel]
    expect(rows).toHaveLength(40)
    expect(rows.every(row => /^[.owlcdWLCDhnm]{40}$/.test(row))).toBe(true)
    for (const size of [40, 37, 84]) {
      const image = drawBadge(kit, size)
      expect([image.width, image.height]).toEqual([size, size])
      const pixels = dots(image)
      const filled = pixels.filter(Boolean)
      expect(filled.length).toBeGreaterThan(size * size * 0.34)
      expect(filled.every(c => (c >>> 24) === 255)).toBe(true)
      const invalid = pixels.findIndex((c, i) => {
        const x = i % size
        const y = Math.floor(i / size)
        // 中央の数字の下（40角で10×10）は透けず、外周の1ドットは全て透明。
        if (!c) return Math.abs(x + 0.5 - size / 2) < size / 8 && Math.abs(y + 0.5 - size / 2) < size / 8
        if (!x || !y || x === size - 1 || y === size - 1) return true
        const edge = !pixels[i - 1] || !pixels[i + 1] || !pixels[i - size] || !pixels[i + size]
        return edge && c !== NIGHT
      })
      expect(invalid, `${size}px (${invalid % size}, ${Math.floor(invalid / size)})`).toBe(-1)
    }
  })

  it.each(everyone)('$id は通常8〜12色。使い切りで暗く、形は同じ。位相で替える絵は作らない', ({ kit }) => {
    const drawn = drawKit(kit)
    const { energy, 'energy-low': low } = drawn
    const count = new Set(dots(energy).filter(Boolean)).size
    expect(count).toBeGreaterThanOrEqual(8)
    expect(count).toBeLessThanOrEqual(12)
    expect(energy.data).toEqual(drawBadge(kit).data)
    expect(silhouette(low)).toBe(silhouette(energy))
    expect(brightness(low)).toBeLessThan(brightness(energy))
    // エナジーの絵は、ふだんと使い切りの 2 つだけ（静・動は、絵を替えずに、戦闘の画面がオーラで見せる。battle/Controls.tsx）。
    expect(Object.keys(drawn).filter(name => name.startsWith('energy'))).toEqual(['energy', 'energy-low'])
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
