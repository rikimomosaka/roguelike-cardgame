// 計算で打つドット絵（窓の縁・ボタン・数字）と、それを使う CSS のつじつま。
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bitmap, copy, dithered, dot, enlarge, frame, mixPaint, outline, ramp, stamp, type Bitmap } from './pixelArt'
import { DIGIT_HEIGHT, DIGIT_TONES, DIGITS, digitSheet, GLYPH_LEFT, glyphWidth, isDigit, SHEET_WIDTH, textDots } from './pixelDigits'
import { drawKit, drawPointers } from './pixelKit'

/** その画素の色（透明なら null）。 */
const at = ({ width, data }: Bitmap, x: number, y: number): string | null => {
  const i = (y * width + x) * 4
  return data[i + 3] === 0 ? null : `#${[...data.subarray(i, i + 3)].map(value => value.toString(16).padStart(2, '0')).join('')}`
}
const rows = (picture: Bitmap) => Array.from({ length: picture.height }, (_, y) => Array.from({ length: picture.width }, (_, x) => at(picture, x, y) ? '#' : '.').join(''))

describe('点と写し', () => {
  it('絵の外へ打っても、反対側の端に回りこまない', () => {
    const made = bitmap(3, 2)
    dot(made, 3, 0, '#FFFFFF')
    dot(made, -1, 1, '#FFFFFF')
    copy(made, stamp(['aa', 'aa'], { a: '#FFFFFF' }), 2, 1)
    expect(rows(made)).toEqual(['...', '..#'])
  })

  it('写す時、透明な所は下の絵を消さない', () => {
    const under = stamp(['aaa'], { a: '#112233' })
    copy(under, stamp(['b b'], { b: '#FFEEDD' }), 0, 0)
    expect([0, 1, 2].map(x => at(under, x, 0))).toEqual(['#ffeedd', '#112233', '#ffeedd'])
  })

  it('整数倍に大きくしても、1 ドットが四角のまま', () => {
    expect(rows(enlarge(stamp(['a.', '.a'], { a: '#FFFFFF' }), 2))).toEqual(['##..', '##..', '..##', '..##'])
  })

  it('縁取りは、絵に触れている外側だけに付く（角は、頼んだ時だけ）', () => {
    const one = stamp(['a'], { a: '#FFFFFF' })
    expect(rows(outline(one, '#000000'))).toEqual(['.#.', '###', '.#.'])
    expect(rows(outline(one, '#000000', true))).toEqual(['###', '###', '###'])
    expect(at(outline(one, '#000000'), 1, 1)).toBe('#ffffff')
  })
})

describe('窓の縁', () => {
  const made = frame({ slice: 4, cut: 2, rims: ['#000000', { light: '#FFFFFF', mid: '#888888', dark: '#444444' }], fill: '#0000FF' })

  it('角は落ち、中は地の色になる', () => {
    expect(made).toMatchObject({ width: 9, height: 9 })
    expect([[0, 0], [8, 0], [0, 8], [8, 8]].map(([x, y]) => at(made, x, y))).toEqual([null, null, null, null])
    expect(at(made, 4, 4)).toBe('#0000ff')
  })

  it('光は左上から当たる', () => {
    expect([at(made, 4, 1), at(made, 1, 4)]).toEqual(['#ffffff', '#ffffff'])
    expect([at(made, 4, 7), at(made, 7, 4)]).toEqual(['#444444', '#444444'])
  })
})

describe('色の移り変わり', () => {
  it('最初と最後の行は、決めた色そのもの。間は 2 色だけを網目で混ぜる', () => {
    const made = dithered(['#000000', '#FFFFFF'], 32)
    expect(at(made, 0, 0)).toBe('#000000')
    expect([0, 1, 2, 3].map(x => at(made, x, 31))).toEqual(Array(4).fill('#ffffff'))
    const seen = new Set(Array.from({ length: 32 * 4 }, (_, i) => at(made, i % 4, Math.floor(i / 4))))
    expect([...seen].sort()).toEqual(['#000000', '#ffffff'])
  })

  it('2 色の間を等しく分ける', () => {
    expect(mixPaint('#000000', '#FFFFFF', 0.5)).toBe('#808080')
    expect(ramp('#000000', '#0000FF', 3)).toEqual(['#000000', '#000080', '#0000ff'])
    expect(ramp('#123456', '#FFFFFF', 1)).toEqual(['#123456'])
  })
})

describe('ドットの数字', () => {
  it('並びの順番と、1 枚の絵の中の場所が合う', () => {
    const sheet = digitSheet('white')
    expect(sheet).toMatchObject({ width: SHEET_WIDTH, height: DIGIT_HEIGHT })
    expect(DIGITS.reduce((sum, key) => sum + glyphWidth(key), 0)).toBe(SHEET_WIDTH)
    // 縁（夜色）は字の穴も埋めるので、色で見比べる。
    const looks = DIGITS.map(key => Array.from({ length: DIGIT_HEIGHT * glyphWidth(key) }, (_unused, i) =>
      at(sheet, GLYPH_LEFT[key] + i % glyphWidth(key), Math.floor(i / glyphWidth(key)))).join())
    expect(new Set(looks).size).toBe(DIGITS.length)
    expect(looks.every(look => look.includes('#070a1c') && look.replaceAll('#070a1c', '').includes('#'))).toBe(true)
  })

  it('0〜9 と、足す・引く・割る・掛ける・？がある', () => {
    expect([...'0123456789+-/×?'].every(isDigit)).toBe(true)
    expect(isDigit('a')).toBe(false)
  })

  it('コンボの表示に使う英字がある。自分で打つ時の並びは、1 枚の絵と同じ形', () => {
    expect([...'COMBOMAXNEXTANY'].every(isDigit)).toBe(true)
    const sheet = digitSheet('white')
    for (const key of DIGITS) {
      const { width, height, cells } = textDots(key)
      expect([width, height]).toEqual([glyphWidth(key), DIGIT_HEIGHT])
      const seen = Array.from(cells, (_cell, i) => at(sheet, GLYPH_LEFT[key] + i % width, Math.floor(i / width)))
      expect(seen.map(color => color === null ? 0 : color === '#070a1c' ? 1 : 2)).toEqual([...cells])
    }
    // となりの字とは、縁を 1 ドット重ねる。
    expect(textDots('10').width).toBe(15)
  })
})

/** 位置・大きさ・向きを決める宣言。同じ名前なら、動き（@keyframes）の中の値が勝つ。 */
const PLACED = ['translate', 'scale', 'rotate', 'transform'] as const
const valuesOf = (body: string, name: string) => [...body.matchAll(new RegExp(`(?:^|[\\s;{])${name}:\\s*([^;}]+)`, 'g'))].map(([, value]) => value.trim())

/** 止めたまま置いてある位置を、動きが上書きしてしまう組（同じ部品の、別の状態の規則に分けて書いてあっても見つける）。 */
function lostOffsets(css: string): string[] {
  const motions = new Map<string, (name: string) => string[]>()
  const rules = css.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, (_all, name: string, body: string) => {
    motions.set(name, prop => valuesOf(body, prop))
    return ''
  })
  const parts = new Map<string, { still: { prop: string; value: string }[]; used: string[] }>()
  for (const [, selectors, body] of rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(',')) {
      const name = selector.replaceAll(/\[[^\]]*\]/g, '').replaceAll(/:(?!:)[\w-]+(\([^)]*\))?/g, '').trim()
      const part = parts.get(name) ?? { still: [], used: [] }
      parts.set(name, part)
      for (const prop of PLACED) {
        for (const value of valuesOf(body, prop)) if (!/^(0|0 0|none|1|0deg)$/.test(value)) part.still.push({ prop, value })
      }
      part.used.push(...valuesOf(body, 'animation(?:-name)?').flatMap(value => value.match(/\bkv-[\w-]+/g) ?? []))
    }
  }
  return [...parts].flatMap(([name, { still, used }]) => still.flatMap(({ prop, value }) => {
    const share = value.match(/-?\d+%/g) ?? []
    const breaks = (step: string) => share.length === 0 || share.some(percent => !step.includes(percent))
    return used.filter(motion => motions.get(motion)?.(prop).some(breaks)).map(motion => `${name}: ${prop} ${value} ← ${motion}`)
  }))
}

describe('CSS とのつじつま', () => {
  const files: string[] = []
  const walk = (folder: string) => {
    for (const name of readdirSync(folder)) {
      const path = join(folder, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path)
    }
  }
  walk('src/v2')
  const read = (wanted: (path: string) => boolean) => files.filter(wanted).map(path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')).join('\n')
  const css = read(path => path.endsWith('.css'))
  const code = read(path => !path.endsWith('.css'))
  // カードの面は v1 の部品をそのまま使うので、その色は index.css にある。
  const shared = readFileSync('src/index.css', 'utf8')

  it('CSS が使う変数は、どれもどこかで決まっている（ドット絵の部品の名前の打ち間違いを見つける）', () => {
    const known = new Set([
      ...Object.keys(drawKit()), ...Object.keys(drawPointers()), ...Object.keys(DIGIT_TONES).map(tone => `num-${tone}`),
    ].map(name => `--kv-${name}`))
    for (const [, name] of `${css}\n${shared}\n${code}`.matchAll(/(--[a-z][\w-]*)['"\]]*\s*:/gi)) known.add(name)
    // 動かしながら渡す物は、変数の名前だけが引用符の中にある（setProperty など）。
    for (const [, name] of code.matchAll(/['"](--[a-z][\w-]*)['"]/gi)) known.add(name)
    const used = [...css.matchAll(/var\((--[a-z][\w-]*)\s*\)/gi)].map(([, name]) => name)
    expect(used.length).toBeGreaterThan(100)
    expect([...new Set(used)].filter(name => !known.has(name))).toEqual([])
  })

  it('CSS が使う動きは、どれも @keyframes がある', () => {
    const known = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(([, name]) => name))
    const used = [...css.matchAll(/animation(?:-name)?:\s*([^;}]+)/g)]
      .flatMap(([, value]) => value.replaceAll(/var\([^)]*\)/g, '').match(/\bkv-[\w-]+/g) ?? [])
    expect(used.length).toBeGreaterThan(30)
    expect([...new Set(used)].filter(name => !known.has(name))).toEqual([])
  })

  it('動きの名前は、どれも 1 か所だけで決める（同じ名前が 2 つあると、後から読んだ方が両方に効く）', () => {
    const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(([, name]) => name)
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([])
  })

  it('揺れと閃光は、動きの量と合わせた判定で決める（選んだ値をそのまま読むのは、設定の画面だけ）', () => {
    const raw = files.filter(path => /\.tsx?$/.test(path) && !path.endsWith('SettingsScreen.tsx'))
      .filter(path => /\bsettings\.(motionLevel|screenShake|flashes)\b|usePresentationSettings\(\)\.settings/.test(readFileSync(path, 'utf8')))
    expect(raw).toEqual([])
  })

  it('動きが、中央ぞろえなどの位置を上書きして消さない（動いている間だけ、ずれた所に出てしまう）', () => {
    const still = '.kv-a { translate: -50% 0; } .kv-a[data-on]:hover { animation: kv-b 1s; }'
    expect(lostOffsets(`${still} @keyframes kv-b { from { translate: 0 8px; } to { translate: 0 0; } }`)).toEqual(['.kv-a: translate -50% 0 ← kv-b'])
    expect(lostOffsets(`${still} @keyframes kv-b { from { translate: calc(-50% - 8px) 0; } to { translate: -50% 0; } }`)).toEqual([])
    expect(lostOffsets(css)).toEqual([])
  })
})
