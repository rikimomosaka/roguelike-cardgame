// src/Client/src/v2/ui/pixelArt.ts
// ドット絵を計算で打つための道具。窓の縁・ボタン・カーソル・数字は、全部ここの関数で作る（画像ファイルは使わない）。
// 純粋関数だけ（画面に渡すのは pixelKit.ts）。

export type Paint = `#${string}`
export type Bitmap = { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> }

export function bitmap(width: number, height: number): Bitmap {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) }
}

const parsed = new Map<Paint, readonly [number, number, number, number]>()
export function rgba(paint: Paint): readonly [number, number, number, number] {
  const known = parsed.get(paint)
  if (known) return known
  const hex = paint.slice(1)
  const at = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16)
  const made = [at(0), at(2), at(4), hex.length >= 8 ? at(6) : 255] as const
  parsed.set(paint, made)
  return made
}

export function dot(target: Bitmap, x: number, y: number, paint: Paint | null) {
  if (x < 0 || y < 0 || x >= target.width || y >= target.height) return
  target.data.set(paint ? rgba(paint) : [0, 0, 0, 0], (y * target.width + x) * 4)
}

export function copy(target: Bitmap, from: Bitmap, x: number, y: number) {
  for (let j = 0; j < from.height; j++) {
    for (let i = 0; i < from.width; i++) {
      const at = (j * from.width + i) * 4
      if (from.data[at + 3] === 0) continue
      const tx = x + i
      const ty = y + j
      if (tx < 0 || ty < 0 || tx >= target.width || ty >= target.height) continue
      target.data.set(from.data.subarray(at, at + 4), (ty * target.width + tx) * 4)
    }
  }
}

/** 文字の並びで打った絵。空白と「.」は透明、それ以外は色の名前。 */
export function stamp(rows: readonly string[], palette: Readonly<Record<string, Paint>>): Bitmap {
  const made = bitmap(Math.max(...rows.map(row => row.length)), rows.length)
  rows.forEach((row, y) => [...row].forEach((key, x) => { if (palette[key]) dot(made, x, y, palette[key]) }))
  return made
}

export const flipX = (from: Bitmap) => remap(from, from.width, from.height, (x, y) => [from.width - 1 - x, y])
const flipY = (from: Bitmap) => remap(from, from.width, from.height, (x, y) => [x, from.height - 1 - y])

function remap(from: Bitmap, width: number, height: number, source: (x: number, y: number) => readonly [number, number]): Bitmap {
  const made = bitmap(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [sx, sy] = source(x, y)
      const at = (sy * from.width + sx) * 4
      made.data.set(from.data.subarray(at, at + 4), (y * width + x) * 4)
    }
  }
  return made
}

/** 整数倍に大きくする（カーソルのように、CSS で拡大できない物に使う）。 */
export const enlarge = (from: Bitmap, times: number) =>
  remap(from, from.width * times, from.height * times, (x, y) => [Math.floor(x / times), Math.floor(y / times)])

/** 透明な所のうち、絵に触れている画素を塗る（ドット絵の縁取り）。 */
export function outline(from: Bitmap, paint: Paint, corners = false): Bitmap {
  const made = bitmap(from.width + 2, from.height + 2)
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < from.width && y < from.height && from.data[(y * from.width + x) * 4 + 3] > 0
  for (let y = -1; y <= from.height; y++) {
    for (let x = -1; x <= from.width; x++) {
      if (solid(x, y)) continue
      const beside = solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)
      const slant = corners && (solid(x - 1, y - 1) || solid(x + 1, y - 1) || solid(x - 1, y + 1) || solid(x + 1, y + 1))
      if (beside || slant) dot(made, x + 1, y + 1, paint)
    }
  }
  copy(made, from, 1, 1)
  return made
}

// ---------------------------------------------------------------- 縁

/** 縁の 1 層。左上から光が当たるので、向きで色を変える。 */
export type Rim = Paint | { light: Paint; mid?: Paint; dark: Paint }

export type FrameSpec = {
  /** 角から何ドットまでを「角」として切り分けるか（border-image の切り分け）。 */
  slice: number
  /** 角を斜めに落とす大きさ。 */
  cut: number
  /** 外から内への層。 */
  rims: readonly Rim[]
  /** 中の色（無ければ透明 = 地は CSS の背景で敷く）。 */
  fill?: Paint
  /** 上の縁のすぐ内側・下の縁のすぐ内側に重ねる行（ボタンの照り・影）。 */
  over?: readonly Paint[]
  under?: readonly Paint[]
  /** 左上の角に重ねる絵（ほかの 3 つの角へは裏返して置く）。 */
  corner?: Bitmap
}

/** 角を落とした窓の外からの深さ（0 = いちばん外の 1 ドット、負 = 外）。 */
export function depthOf(x: number, y: number, width: number, height: number, cut: number): number {
  const right = width - 1 - x
  const bottom = height - 1 - y
  return Math.min(x, y, right, bottom, x + y - cut, right + y - cut, x + bottom - cut, right + bottom - cut)
}

/** 縁の、光の当たり方。 */
function facing(x: number, y: number, width: number, height: number, cut: number): 'light' | 'mid' | 'dark' {
  const right = width - 1 - x
  const bottom = height - 1 - y
  const lit = Math.min(x, y, x + y - cut)
  const shade = Math.min(right, bottom, right + bottom - cut)
  return lit < shade ? 'light' : lit > shade ? 'dark' : 'mid'
}

/** 9 つに切り分けて伸ばす縁（border-image）の元の絵。 */
export function frame({ slice, cut, rims, fill, over = [], under = [], corner }: FrameSpec): Bitmap {
  const size = slice * 2 + 1
  const made = bitmap(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const depth = depthOf(x, y, size, size, cut)
      if (depth < 0) continue
      const rim = rims[depth]
      if (rim) {
        const side = facing(x, y, size, size, cut)
        dot(made, x, y, typeof rim === 'string' ? rim : side === 'mid' ? rim.mid ?? rim.dark : rim[side])
        continue
      }
      const fromTop = y - rims.length
      const fromBottom = size - 1 - y - rims.length
      const paint = over[fromTop] ?? under[fromBottom] ?? fill
      if (paint) dot(made, x, y, paint)
    }
  }
  if (corner) {
    const right = flipX(corner)
    copy(made, corner, 0, 0)
    copy(made, right, size - corner.width, 0)
    copy(made, flipY(corner), 0, size - corner.height)
    copy(made, flipY(right), size - corner.width, size - corner.height)
  }
  return made
}

// ---------------------------------------------------------------- 地

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
/** 網目のしきい値（0〜1）。 */
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16

/** 上から下へ色が変わる地。色の境は、網目のドットで混ぜる。幅 4 ドットで、横へ並べて使う。 */
export function dithered(stops: readonly Paint[], height: number, width = 4): Bitmap {
  const made = bitmap(width, height)
  for (let y = 0; y < height; y++) {
    const at = (y / (height - 1)) * (stops.length - 1)
    const low = Math.min(stops.length - 1, Math.floor(at))
    for (let x = 0; x < width; x++) {
      dot(made, x, y, stops[at - low > bayer(x, y) ? Math.min(stops.length - 1, low + 1) : low])
    }
  }
  return made
}

/** 2 色の間を、段を付けて混ぜる（地の色の並びを作る時に使う）。 */
export function mixPaint(from: Paint, to: Paint, t: number): Paint {
  const a = rgba(from)
  const b = rgba(to)
  return `#${[0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0')).join('')}`
}

export const ramp = (from: Paint, to: Paint, steps: number): Paint[] =>
  Array.from({ length: steps }, (_, i) => mixPaint(from, to, steps === 1 ? 0 : i / (steps - 1)))

function luminance(paint: Paint): number {
  const [r, g, b] = rgba(paint).slice(0, 3).map(value => value / 255).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 2 色の明るさの比（WCAG の決め方。1〜21）。4.5 以上なら、小さな字でも読める。 */
export function contrast(a: Paint, b: Paint): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

/** 地の上で、決めた比になるまで明るくした色。 */
export function legible(paint: Paint, ground: Paint, least: number): Paint {
  let made = paint
  for (let t = 0.05; t <= 1 && contrast(made, ground) < least; t += 0.05) made = mixPaint(paint, '#F2F6FF', t)
  return made
}
