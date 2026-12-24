// ドットの演出の計算: 名乗りの帯・光の筋・魔法陣・集まって崩れる絵。
import { describe, expect, it } from 'vitest'
import { bandCenter, bandClip, bandOpen, paintBand, paintRays, type Band } from './bandPaint'
import { AURA_PAD, paintBlade, paintOmen } from './omenPaint'
import { PACK, paintPack, type PackPose } from './packPaint'
import { sharpen, Swarm, type Picture } from './pixels'
import { magicCircle, NIGHT, TONE, type Field } from './plot'

const field = (width: number, height: number): Field => ({ width, height, out: new Uint32Array(width * height) })
/** 打たれた画素の座標。 */
const painted = ({ width, out }: Field) => [...out].flatMap((color, i) => color ? [{ x: i % width, y: Math.floor(i / width), color }] : [])

describe('名乗りの帯', () => {
  const band: Band = { y: 40, half: 20, slant: 16 }

  it('開いて、とどまって、閉じる', () => {
    expect([0, 0.13, 0.5, 0.88, 1].map(bandOpen)).toEqual([0, 1, 1, 1, 0])
    expect(bandOpen(0.05)).toBeGreaterThan(0.5)
    expect(bandOpen(0.94)).toBeCloseTo(0.5)
  })

  it('始まりと終わりには、何も打たない', () => {
    for (const t of [0, 1]) {
      const at = field(120, 80)
      paintBand(at, band, { tone: 'crystal', t, ms: 0 })
      expect(painted(at)).toEqual([])
    }
  })

  it('斜めの帯の中だけに打つ', () => {
    const at = field(120, 80)
    paintBand(at, band, { tone: 'crystal', t: 0.5, ms: 300 })
    const dots = painted(at)
    // 帯の太さ × 幅を、すき間なく埋める。
    expect(dots).toHaveLength(120 * 41)
    expect(dots.every(({ x, y }) => Math.abs(y - bandCenter(band, x, 120)) <= band.half)).toBe(true)
    expect(bandCenter(band, 0, 120)).toBe(48)
    expect(bandCenter(band, 119, 120)).toBe(32)
  })

  it('字の後ろには、明るい筋を通さない', () => {
    const [shine, light] = TONE.crystal
    const bright = (calm?: Band['calm']) => {
      let count = 0
      for (let ms = 0; ms < 2000; ms += 100) {
        const at = field(200, 80)
        paintBand(at, { ...band, slant: 0, calm }, { tone: 'crystal', t: 0.5, ms })
        count += painted(at).filter(({ x, color }) => Math.abs(x - 100) <= 40 && (color === shine || color === light)).length
      }
      return count
    }
    expect(bright()).toBeGreaterThan(500)
    expect(bright({ at: 100, half: 42 })).toBe(0)
  })

  it('切り抜く形は、帯の下の縁を左右の端まで通る', () => {
    const points = [...bandClip(band, 120, 4).matchAll(/([\d.-]+)px ([\d.-]+)px/g)].map(([, x, y]) => [Number(x), Number(y)])
    expect(points.slice(0, 2)).toEqual([[0, 0], [480, 0]])
    expect(points[2]).toEqual([480, (bandCenter(band, 119, 120) + 19) * 4])
    expect(points.at(-1)).toEqual([0, (bandCenter(band, 0, 120) + 19) * 4])
    // 縁は階段: となりの点とは、横か縦のどちらかだけが変わる。
    for (let i = 3; i < points.length; i++) expect(points[i][0] === points[i - 1][0] || points[i][1] === points[i - 1][1]).toBe(true)
  })
})

describe('光の筋と魔法陣', () => {
  it('光の筋は、届く遠さの中だけに打つ', () => {
    const at = field(100, 100)
    paintRays(at, 50, 50, 30, { tone: 'gold', t: 0.5, ms: 0 })
    const dots = painted(at)
    expect(dots.length).toBeGreaterThan(200)
    expect(dots.every(({ x, y }) => Math.hypot(x - 50, y - 50) <= 30)).toBe(true)
  })

  it('魔法陣は、描けた割合だけ現れ、輪の外へはみ出さない', () => {
    const count = (drawn: number) => {
      const at = field(160, 160)
      magicCircle(at, 80, 80, 60, { tone: 'violet', turn: 0.4, drawn })
      const dots = painted(at)
      expect(dots.every(({ x, y }) => Math.hypot(x - 80, y - 80) <= 63)).toBe(true)
      return dots.length
    }
    const steps = [0, 0.3, 0.6, 1].map(count)
    expect(steps[0]).toBe(0)
    expect(steps[1]).toBeGreaterThan(0)
    expect(steps[2]).toBeGreaterThan(steps[1])
    expect(steps[3]).toBeGreaterThan(steps[2])
  })
})

describe('カードパック', () => {
  const pose: PackPose = { tone: 'crystal', accent: 'gold', mark: 'crescent', tear: 0, from: 'left', glow: 0, gone: 0, sheen: 0 }
  const draw = (over: Partial<PackPose>) => {
    const at = field(PACK.width, PACK.height)
    paintPack(at, { ...pose, ...over })
    return painted(at)
  }

  it('閉じている間は、袋の形の中だけに打つ', () => {
    const dots = draw({})
    expect(dots.length).toBeGreaterThan(PACK.w * PACK.h * 0.9)
    expect(dots.every(({ x, y }) => x >= PACK.left && x < PACK.left + PACK.w && y >= PACK.top && y < PACK.top + PACK.h)).toBe(true)
  })

  it('裂いた所からだけ、上へ光がもれる。右の端から裂けば、右からもれる', () => {
    const middle = PACK.left + PACK.w / 2
    const above = (over: Partial<PackPose>) => draw({ glow: 1, ...over }).filter(({ y }) => y < PACK.top - 2)
    const left = above({ tear: 0.4 })
    expect(left.length).toBeGreaterThan(20)
    expect(left.every(({ x }) => x < middle)).toBe(true)
    const right = above({ tear: 0.4, from: 'right' })
    expect(right.length).toBeGreaterThan(20)
    expect(right.every(({ x }) => x >= middle)).toBe(true)
    expect(above({ tear: 0.9 }).length).toBeGreaterThan(left.length)
  })

  it('開いた後は、散っていく', () => {
    const counts = [0, 0.4, 0.8].map(gone => draw({ tear: 1, glow: 1, gone }).length)
    expect(counts[1]).toBeLessThan(counts[0])
    expect(counts[2]).toBeLessThan(counts[1])
  })
})

describe('よい札の、裏のうちの気配と、めくる途中の光', () => {
  const [w, h] = [62, 87]

  it('気配は、札の外へ立つ。ゆれても、余白の端で切れない', () => {
    for (let ms = 0; ms < 3000; ms += 90) {
      const at = field(w + AURA_PAD * 2, h + AURA_PAD * 2)
      paintOmen(at, { w, h, ms })
      const dots = painted(at)
      const outside = dots.filter(({ x, y }) => x < AURA_PAD || x >= AURA_PAD + w || y < AURA_PAD || y >= AURA_PAD + h)
      expect(outside.length).toBeGreaterThan(400)
      expect(dots.some(({ x, y }) => x === 0 || y === 0 || x === at.width - 1 || y === at.height - 1)).toBe(false)
    }
  })

  it('光は、ためるほど太くなる。金色になるのは、レジェンダリーだけ', () => {
    const golds = new Set(TONE.gold)
    const blade = (t: number, grand: boolean) => {
      const at = field(90, h + 38)
      paintBlade(at, { t, h, grand })
      return painted(at)
    }
    expect(blade(0.9, false).length).toBeGreaterThan(blade(0.3, false).length)
    const gilded = (t: number, grand: boolean) => blade(t, grand).filter(({ color }) => golds.has(color) && !new Set<number>(TONE.violet).has(color)).length
    for (const t of [0.1, 0.5, 0.9]) expect(gilded(t, false)).toBe(0)
    // ため始めは、エピックと見分けがつかない。
    expect(gilded(0.1, true)).toBe(0)
    expect(gilded(0.9, true)).toBeGreaterThan(50)
  })
})

describe('ドットの群れ', () => {
  const RED = 0xff0000ff
  const BLUE = 0xffff0000
  // 6×5 の絵。真ん中に穴が空いている。
  const picture: Picture = { width: 6, height: 5, pixels: new Uint32Array(30).map((_, i) => i === 14 || i === 15 ? 0 : i % 2 ? RED : BLUE) }
  const draw = (mode: 'gather' | 'scatter', t: number, left = 7, top = 7) => {
    const at = field(20, 20)
    new Swarm(picture, { mode }).draw(at.out, at.width, at.height, left, top, t)
    return painted(at)
  }
  const whole = [...picture.pixels].flatMap((color, i) => color ? [{ x: 7 + i % 6, y: 7 + Math.floor(i / 6), color }] : [])

  it('集まり終えると、元の絵とぴったり同じになる', () => {
    expect(draw('gather', 1)).toEqual(whole)
    expect(draw('gather', 0.2)).not.toEqual(whole)
  })

  it('崩れる時は、元の絵から始まり、何も残さず終わる', () => {
    expect(draw('scatter', 0)).toEqual(whole)
    expect(draw('scatter', 1)).toEqual([])
  })

  it('描く先からはみ出したドットは、捨てる', () => {
    expect(draw('gather', 1, 17, 7).every(({ x }) => x >= 17)).toBe(true)
    expect(draw('gather', 1, -40, -40)).toEqual([])
  })

  it('薄い画素は落とし、残りは透けない色にする（きれいな絵をドット絵にする時）', () => {
    const made = sharpen({ width: 3, height: 1, pixels: new Uint32Array([0x40ffffff, 0xc0808080, 0xff0000ff]) })
    expect(made.pixels[0]).toBe(0)
    expect(made.pixels[1] >>> 24).toBe(255)
    expect(made.pixels[2] & 255).toBeGreaterThan(230)
  })

  it('夜色の縁は、演出の色のどれとも違う', () => {
    expect(Object.values(TONE).flat()).not.toContain(NIGHT)
  })
})
