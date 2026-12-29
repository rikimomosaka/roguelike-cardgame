// ドットの演出の計算: 名乗りの帯・光の筋・魔法陣・集まって崩れる絵。
import { describe, expect, it } from 'vitest'
import { bandCenter, bandOpen, paintBand, paintRays, type Band } from './bandPaint'
import { blazePainter } from './blazePaint'
import { AURA_PAD, paintBlade, paintOmen } from './omenPaint'
import { paintGlints, paintPackBandTrim, paintPackGround, paintPackTrim, packTone, PLAIN_PACK, UNIVERSAL_LOOK, type PackDesign, type PackFinish } from './packFinish'
import { PACK, PACK_BAND, PACK_CREST, PACK_FOCUS, paintMouth, paintPackBack, paintPackCrest, paintPackFront, stripShift, type PackLook, type PackPose } from './packPaint'
import { sharpen, Swarm, type Picture } from './pixels'
import { magicCircle, NIGHT, TONE, type Field } from './plot'
import { drawBadge } from '../ui/badges'
import { BASE, HERO_THEMES, themeOf } from '../ui/heroThemes'

const field = (width: number, height: number): Field => ({ width, height, out: new Uint32Array(width * height) })
/** 打たれた画素の座標。 */
const painted = ({ width, out }: Field) => [...out].flatMap((color, i) => color ? [{ x: i % width, y: Math.floor(i / width), color }] : [])
/** 画素の並びを、1 つの数にする（FNV-1a）。 */
const digest = ({ out }: Field) => {
  let hash = 0x811c9dc5
  for (const dot of out) for (const shift of [0, 8, 16, 24]) hash = Math.imul(hash ^ ((dot >>> shift) & 255), 0x01000193) >>> 0
  return hash.toString(16).padStart(8, '0')
}

describe('名乗りの帯', () => {
  const band: Band = { y: 40, half: 20, slant: 16 }

  it('開いて、とどまる', () => {
    expect([0, 0.13, 0.5, 0.88, 1].map(bandOpen)).toEqual([0, 1, 1, 1, 1])
    expect(bandOpen(0.05)).toBeGreaterThan(0.5)
  })

  it('終わりは、右の端から左へ走り去る。細い線になって残らない', () => {
    let last = Infinity
    for (const t of [0.9, 0.93, 0.96, 0.98]) {
      const at = field(120, 80)
      paintBand(at, band, { tone: 'crystal', t, ms: 0 })
      const columns = new Map<number, number>()
      for (const { x } of painted(at)) columns.set(x, (columns.get(x) ?? 0) + 1)
      const right = Math.max(...columns.keys())
      expect(right).toBeLessThan(last)
      last = right
      // 残っている所は、端のほどけた所を除いて、帯の太さのまま。
      for (const [x, thick] of columns) if (x < right - 28) expect(thick).toBe(41)
    }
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

})

describe('奥義の、画面いっぱいの地', () => {
  const [w, h] = [160, 90]
  const from = { x: 40, y: 50 }
  const calm = { x: 115, y: 50, rx: 26, ry: 14 }
  const blaze = blazePainter(w, h, { focus: { x: 42, y: 36 }, calm, from }, { tone: 'scarlet', accent: 'silver', mark: 'flame' })
  const draw = (t: number, ms = 400) => {
    const at = field(w, h)
    blaze(at, t, ms)
    return painted(at)
  }
  const away = ({ x, y }: { x: number; y: number }) => Math.hypot(x + 0.5 - from.x, y + 0.5 - from.y)

  it('主人公の体から広がって画面を埋め、同じ所から丸く開いて、何も残さず終わる', () => {
    expect(draw(0)).toEqual([])
    const early = draw(0.02)
    expect(early.length).toBeGreaterThan(200)
    expect(Math.max(...early.map(away))).toBeLessThan(80)
    for (const t of [0.1, 0.5, 0.85]) expect(draw(t)).toHaveLength(w * h)
    let hole = 0
    for (const t of [0.9, 0.94, 0.98]) {
      const near = Math.min(...draw(t).map(away))
      expect(near).toBeGreaterThan(hole)
      hole = near
    }
    expect(draw(1)).toEqual([])
  })

  it('字の後ろには、明るい筋も印も通さない', () => {
    const bright = new Set([...TONE.scarlet.slice(0, 3), ...TONE.silver.slice(0, 2)])
    for (let ms = 0; ms < 1600; ms += 80) {
      const behind = draw(0.5, ms).filter(({ x, y }) => Math.hypot((x - calm.x) / calm.rx, (y - calm.y) / calm.ry) < 0.9)
      expect(behind.filter(({ color }) => bright.has(color))).toEqual([])
    }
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
  const printed = (paint: typeof paintPackBack, look: PackLook = themeOf('guardian_mireille')) => {
    const at = field(PACK.w, PACK.h)
    paint(at, look)
    return painted(at)
  }
  const pose: PackPose = { tone: 'crystal', tear: 0, from: 'left', glow: 1, gone: 0 }
  const light = (over: Partial<PackPose>) => {
    const at = field(PACK.width, PACK.height)
    paintMouth(at, { ...pose, ...over })
    return painted(at)
  }

  it('本物のパックのように縦に長い。どの行も、両端は夜の色の縁取り', () => {
    expect(PACK.h / PACK.w).toBeGreaterThan(1.7)
    const dots = printed(paintPackBack)
    expect(dots.length).toBeGreaterThan(PACK.w * PACK.h * 0.95)
    for (let y = 4; y < PACK.h - 4; y++) {
      const row = dots.filter(dot => dot.y === y)
      expect([row[0].color, row[row.length - 1].color]).toEqual([NIGHT, NIGHT])
    }
  })

  it('手前に重ねる照りと帯は、主人公の顔を塗りつぶさない', () => {
    const face = printed(paintPackFront).filter(({ x, y }) => Math.hypot(x - PACK_FOCUS.x, y - PACK_FOCUS.y) < 30)
    expect(Math.max(...face.map(({ color }) => color >>> 24))).toBeLessThan(200)
  })

  it('どの主人公の袋も、違う姿になる', () => {
    const looks = HERO_THEMES.map(theme => [paintPackBack, paintPackFront].flatMap(paint => printed(paint, theme).filter((_, i) => i % 31 === 0).map(({ color }) => color)).join())
    expect(new Set(looks).size).toBe(HERO_THEMES.length)
  })

  it('ユニバーサルの帯には、味方汎用の結晶を刷る', () => {
    expect(UNIVERSAL_LOOK).toBe(BASE)
    const { left, top, size } = PACK_CREST
    const badge = new Uint32Array(drawBadge(BASE.kit, size).data.buffer)
    const front = field(PACK.w, PACK.h)
    paintPackFront(front, UNIVERSAL_LOOK)
    // 帯より上に出る結晶の形。照りだけの画素は半透明、影は右下に2ドット。
    for (let y = 0; top + y < PACK_BAND.top; y++) {
      const row = (top + y) * PACK.w + left
      const opaque = Array.from(front.out.slice(row, row + size), c => (c >>> 24) === 255)
      const expected = Array.from(badge.slice(y * size, (y + 1) * size), (c, x) =>
        !!c || (x >= 2 && y >= 2 && !!badge[(y - 2) * size + x - 2]))
      expect(opaque).toEqual(expected)
    }
  })

  it('絵がない主人公の袋は、その人のバッジを中央に84角で刷る', () => {
    for (const theme of HERO_THEMES) {
      const at = field(PACK.w, PACK.h)
      paintPackCrest(at, theme)
      const badge = new Uint32Array(drawBadge(theme.kit, 84).data.buffer)
      const start = (PACK_FOCUS.y - 42) * PACK.w + PACK_FOCUS.x - 42
      expect(badge.every((c, i) => c === at.out[start + Math.floor(i / 84) * PACK.w + i % 84])).toBe(true)
    }
  })

  it('主人公の袋の地と手前を保つ（2026-12-29、紋をバッジに変更）', () => {
    const prints = Object.fromEntries(HERO_THEMES.map(theme => [theme.id, [paintPackBack, paintPackFront].map(paint => {
      const at = field(PACK.w, PACK.h)
      paint(at, theme)
      return digest(at)
    }).join(' ')]))
    expect(prints).toMatchInlineSnapshot(`
      {
        "default": "e0441d49 efe4460f",
        "enhancer_ceres": "aea361ac 37cd3b72",
        "enhancer_lilith": "6f624939 d6c692bd",
        "enhancer_lyra": "0c6d6035 4ff25ea9",
        "guardian_baldo": "fb2981a7 c25268e4",
        "guardian_mireille": "393c41c8 d9484cee",
        "guardian_sylvie": "f2d2a432 17b5bbb4",
        "striker_cain": "63806c1c e191fb91",
        "striker_shion": "4a54df0e daa7700f",
        "tactician_arle": "ffdff63c 8767d41f",
        "tactician_theo": "fe0d16e2 69b5e502",
        "tactician_yuno": "d5ddb857 6d042df1",
        "tutorial_tsukasa": "e49729d7 418c6881",
      }
    `)
  })

  it('裂いた所からだけ、上へ光がもれる。右の端から裂けば、右からもれる', () => {
    const middle = PACK.left + PACK.w / 2
    expect(light({})).toEqual([])
    const left = light({ tear: 0.4 })
    expect(left.length).toBeGreaterThan(100)
    expect(left.every(({ x }) => x < middle)).toBe(true)
    const right = light({ tear: 0.4, from: 'right' })
    expect(right.length).toBeGreaterThan(100)
    expect(right.every(({ x }) => x >= middle)).toBe(true)
    expect(light({ tear: 0.9 }).length).toBeGreaterThan(left.length)
  })

  it('切れ端は、先に裂けた所ほど高くめくれる。まだ裂けていない所は動かない', () => {
    const at = (x: number, over: Partial<PackPose> = {}) => stripShift({ ...pose, tear: 0.5, ...over }, x)
    expect(at(2).dy).toBeLessThan(at(40).dy)
    expect(at(40).dy).toBeLessThan(0)
    expect(at(100).dy).toBeCloseTo(0)
    expect(at(100, { from: 'right' }).dy).toBeLessThan(0)
    expect(at(100, { from: 'right' }).dx).toBeLessThan(0)
  })

  it('開いた後は、光も散っていく', () => {
    const counts = [0, 0.5, 0.9].map(gone => light({ tear: 1, gone }).length)
    expect(counts[1]).toBeLessThan(counts[0])
    expect(counts[2]).toBeLessThan(counts[1] / 2)
  })
})

describe('いつもと違うカードパック（中身と、仕上げ）', () => {
  const FINISHES = ['plain', 'elite', 'boss'] as const
  const DESIGNS: PackDesign[] = (['hero', 'universal', 'mixed'] as const).flatMap(content => FINISHES.map(finish => ({ content, finish })))
  /** セラ（id は default）。 */
  const sera = themeOf('default')
  /** 袋の地（主人公の絵とロゴの下）。 */
  const ground = (design: PackDesign, look: PackLook = sera) => {
    const at = field(PACK.w, PACK.h)
    paintPackGround(at, look, design)
    return at
  }
  /** 豪華な袋にだけ足す、縁の飾り。 */
  const trims = (design: PackDesign, look: PackLook = sera) => {
    const at = field(PACK.w, PACK.h)
    paintPackTrim(at, look, design)
    paintPackBandTrim(at, design)
    return at
  }

  it('いつもの袋（主人公のプール・仕上げなし）は、前からの袋と 1 ドットも違わない。飾りも足さない', () => {
    expect(sera.id).toBe('default')
    for (const theme of HERO_THEMES) {
      const before = field(PACK.w, PACK.h)
      paintPackBack(before, theme)
      expect(digest(ground(PLAIN_PACK, theme))).toBe(digest(before))
      expect(painted(trims(PLAIN_PACK, theme))).toEqual([])
    }
  })

  it('中身 3 通り × 仕上げ 3 通りの袋は、どれも違う姿', () => {
    expect(new Set(DESIGNS.map(design => digest(ground(design)))).size).toBe(9)
  })

  it('ユニバーサルの袋は、だれが開けても同じ姿（主人公の色を使わない）。仕上げごとには違う', () => {
    const prints = FINISHES.map(finish => {
      const each = HERO_THEMES.map(theme => `${digest(ground({ content: 'universal', finish }, theme))} ${digest(trims({ content: 'universal', finish }, theme))}`)
      expect(new Set(each).size).toBe(1)
      return each[0]
    })
    expect(new Set(prints).size).toBe(3)
  })

  it('両方入りの袋は、主人公ごとに違う。右下は、ユニバーサルの袋と同じ夜空', () => {
    const mixed: PackDesign = { content: 'mixed', finish: 'plain' }
    expect(new Set(HERO_THEMES.map(theme => digest(ground(mixed, theme)))).size).toBe(HERO_THEMES.length)
    // 継ぎ目と魔法陣から離れた、右下の隅。
    const corner = (at: Field) => painted(at).filter(({ x, y }) => x > 80 && y > 150 && y < PACK_BAND.top).map(({ color }) => color)
    expect(corner(ground(mixed))).toEqual(corner(ground({ content: 'universal', finish: 'plain' })))
    // 左上の隅は、主人公の箔のまま（夜空にしない）。
    const first = (at: Field) => painted(at).filter(({ x, y }) => x < 30 && y > 30 && y < 50).map(({ color }) => color)
    expect(first(ground(mixed))).not.toEqual(first(ground({ content: 'universal', finish: 'plain' })))
  })

  it('豪華な袋の飾りは、袋の端と、帯の上下の線だけ。主人公の絵・ロゴ・帯の字の後ろには、掛からない', () => {
    for (const design of DESIGNS.filter(({ finish }) => finish !== 'plain')) {
      const dots = painted(trims(design))
      expect(dots.length).toBeGreaterThan(0)
      for (const { x, y } of dots) {
        const rim = x < 17 || x >= PACK.w - 17
        const line = [1, 2].includes(Math.min(y - PACK_BAND.top, PACK_BAND.bottom - y))
        expect(rim || line, `${design.content}-${design.finish} ${x},${y}`).toBe(true)
      }
    }
  })

  it('強敵・ボスの袋だけ、待っている間に光がまたたく（ボスの方が多い）。袋の四角の外へは出ない', () => {
    const twinkles = (finish: PackFinish) => {
      let dots = 0
      for (let ms = 0; ms < 8000; ms += 100) {
        const at = field(PACK.width, PACK.height)
        paintGlints(at, ms, finish)
        for (const { x, y } of painted(at)) {
          expect(x >= PACK.left && x < PACK.left + PACK.w && y >= PACK.top && y < PACK.top + PACK.h).toBe(true)
          dots++
        }
      }
      return dots
    }
    expect(twinkles('plain')).toBe(0)
    expect(twinkles('elite')).toBeGreaterThan(0)
    expect(twinkles('boss')).toBeGreaterThan(twinkles('elite'))
  })

  it('口からもれる光の色: ボスの袋は金、ユニバーサルの袋は水晶、ほかは主人公の色', () => {
    const cain = themeOf('striker_cain')
    expect(cain.tone).not.toBe('crystal')
    expect(packTone(cain, { content: 'hero', finish: 'plain' })).toBe(cain.tone)
    expect(packTone(cain, { content: 'hero', finish: 'elite' })).toBe(cain.tone)
    expect(packTone(cain, { content: 'mixed', finish: 'plain' })).toBe(cain.tone)
    expect(packTone(cain, { content: 'universal', finish: 'plain' })).toBe('crystal')
    expect(packTone(cain, { content: 'universal', finish: 'elite' })).toBe('crystal')
    expect(packTone(cain, { content: 'hero', finish: 'boss' })).toBe('gold')
    expect(packTone(cain, { content: 'universal', finish: 'boss' })).toBe('gold')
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

  it('閉じた袋の先バレも、同じ気配。袋の外へ立って、余白の端で切れない。色は紫だけ（袋の四角の中に打つのは、昇る光の粒だけで、袋の後ろに隠れる）', () => {
    // 袋（舞台で 240×440 px と、小さい画面の 252×462 px）を、4 px のドットで、1 ドット内側から囲む（run/CardDeal.tsx）。
    const violets = new Set<number>(TONE.violet)
    for (const [cols, rows] of [[58, 108], [61, 114]]) {
      for (let ms = 0; ms < 3000; ms += 150) {
        const at = field(cols + AURA_PAD * 2, rows + AURA_PAD * 2)
        paintOmen(at, { w: cols, h: rows, ms })
        const dots = painted(at)
        const inside = dots.filter(({ x, y }) => x >= AURA_PAD && x < AURA_PAD + cols && y >= AURA_PAD && y < AURA_PAD + rows)
        expect(dots.length - inside.length).toBeGreaterThan(600)
        expect(inside.length).toBeLessThan(40)
        expect(dots.some(({ x, y }) => x === 0 || y === 0 || x === at.width - 1 || y === at.height - 1)).toBe(false)
        expect(dots.every(({ color }) => violets.has(color))).toBe(true)
      }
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
