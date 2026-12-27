// src/Client/src/v2/run/packFace.ts
// カードパックの袋の表を、1 枚の絵にする。ドットで打った箔（fx/packPaint.ts）の上に、主人公のきれいな立ち絵・ロゴ・名前を刷る。
// 絵や字が届く前と、きれいな立ち絵の無い主人公は、代わりに主人公の紋を大きく刷る。
// 中身が主人公のプールでない袋（ユニバーサル・両方）は、主人公を刷らずに、真ん中へロゴを大きく刷る。袋ごとの地と仕上げは fx/packFinish.ts。
import { TITLE_LOGO } from '../../presentation/assets'
import {
  PACK_HEART, paintGlints, paintPackBandTrim, paintPackGround, paintPackTrim, PLAIN_PACK, UNIVERSAL_LOOK, type PackDesign, type PackFinish,
} from '../fx/packFinish'
import {
  isTorn, PACK, PACK_BAND, PACK_CREST, PACK_FOCUS, packSeam, packSink, paintMouth, paintPackCrest, paintPackFront, paintRip, paintSheen, stripShift,
  type PackLook, type PackPose,
} from '../fx/packPaint'
import type { Field } from '../fx/plot'
import { bayer } from '../ui/pixelArt'
import { STANDING, standingOf } from '../ui/standing'

/** 1 ドットを、何 px で描くか。画面では 1 ドットが 2 px ほどなので、その倍の細かさ（きれいな絵と字のため）。 */
export const GRAIN = 4
/** 舞台の 1 px が、この絵では何 px か。 */
const FINE = GRAIN / 2
/** 立ち絵の大きさ（ui/standing.ts の座標の 1 が、舞台の何 px か）。 */
const FIGURE = 0.47
/** ロゴの幅（舞台の px）と、上の端（ドット）。 */
const LOGO = { width: 146, top: 22.5, ratio: 581 / 880 } as const
/** 主人公を刷らない袋の、真ん中に置くロゴの幅（舞台の px）。袋の幅（240）に、切れずに収まる。 */
const LOGO_WIDE = 196
/** 豪華な袋の、2 行目の字の色（箔押しの金）。 */
const GOLD_INK = '#FFDF6B'

export type PackLabel = { name: string; count: number }
const contents = (count: number) => `カード${count}枚入り`
/** 帯に刷る 2 行（だれのカードか・何枚入りか）。 */
export function packLines({ name, count }: PackLabel, { content }: PackDesign): readonly [string, string] {
  if (content === 'universal') return ['ユニバーサル', contents(count)]
  if (content === 'mixed') return [name, `＋ユニバーサル ${count}枚入り`]
  return [name, contents(count)]
}
/** 字の書体（size は舞台の px）。 */
const FONT = (size: number) => `${size * FINE}px 'DotGothic16', monospace`

function sheet(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** ドットで打った絵を、にじませずに重ねる。 */
function lay(ctx: CanvasRenderingContext2D, paint: (field: Field) => void) {
  const small = sheet(PACK.w, PACK.h)
  const dots = small.getContext('2d')
  if (!dots) return
  const image = dots.createImageData(PACK.w, PACK.h)
  paint({ width: PACK.w, height: PACK.h, out: new Uint32Array(image.data.buffer) })
  dots.putImageData(image, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(small, 0, 0, PACK.w * GRAIN, PACK.h * GRAIN)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
}

type Box = { left: number; top: number; width: number; height: number }

/** 絵を、縁取りを付けて刷る（外側の縁から順に。太さは、この絵の px）。 */
function print(ctx: CanvasRenderingContext2D, picture: CanvasImageSource, { left, top, width, height }: Box, rims: readonly (readonly [color: string, thick: number])[]) {
  const cut = sheet(Math.ceil(width), Math.ceil(height))
  const shape = cut.getContext('2d')
  if (!shape) return
  shape.imageSmoothingQuality = 'high'
  for (const [color, thick] of rims) {
    shape.globalCompositeOperation = 'source-over'
    shape.clearRect(0, 0, width, height)
    shape.drawImage(picture, 0, 0, width, height)
    shape.globalCompositeOperation = 'source-in'
    shape.fillStyle = color
    shape.fillRect(0, 0, width, height)
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2
      ctx.drawImage(cut, left + Math.cos(angle) * thick, top + Math.sin(angle) * thick)
    }
  }
  ctx.drawImage(picture, left, top, width, height)
}

function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, wide: number) {
  ctx.font = FONT(size)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#070a1c'
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) ctx.fillText(text, x + dx * FINE, y + dy * FINE, wide)
  ctx.fillStyle = color
  ctx.fillText(text, x, y, wide)
}

export type PackPictures = { hero: CanvasImageSource | null; logo: CanvasImageSource | null }

/** 袋の表を 1 枚描く。design = 袋の種類（省くと、いつもの主人公の袋）。lesson = チュートリアルの中（つかさの絵が、会話と同じ姿になる）。 */
export function printPack(
  characterId: string, look: PackLook, label: PackLabel, { hero, logo }: PackPictures, design: PackDesign = PLAIN_PACK, lesson = false,
): HTMLCanvasElement {
  const face = sheet(PACK.w * GRAIN, PACK.h * GRAIN)
  const ctx = face.getContext('2d')
  if (!ctx) return face
  // 主人公を刷るのは、その主人公のプールの袋だけ。
  const figure = design.content === 'hero'
  const art = figure ? standingOf(characterId, lesson) : null
  /** 帯と紋の姿（ユニバーサルの袋は、だれの物でもない姿）。 */
  const own = design.content === 'universal' ? UNIVERSAL_LOOK : look
  lay(ctx, field => {
    paintPackGround(field, look, design)
    if (figure && (!hero || !art)) paintPackCrest(field, look)
  })
  // 封より下の、袋の中にだけ刷る。
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, PACK.seam * GRAIN, face.width, (PACK.h - PACK.seam * 2) * GRAIN)
  ctx.clip()
  ctx.globalCompositeOperation = 'source-atop'
  if (hero && art) {
    // 人どうしの大きさの比（standing.ts の背の段階から出る Standing.scale）は、袋の絵でも同じ。
    const k = FIGURE * FINE * art.scale
    // 顔と体の間を、袋の真ん中へ。
    const middle = art.eyes[0] * 0.6 + art.foot * 0.4
    print(ctx, hero, {
      left: PACK_FOCUS.x * GRAIN - middle * k, top: PACK_FOCUS.y * GRAIN - art.eyes[1] * k, width: STANDING.width * k, height: STANDING.height * k,
    }, [['rgba(7, 10, 28, 0.5)', 5 * FINE], ['#ffffff', 2 * FINE]])
  }
  if (logo) {
    // 主人公のいる袋は上に小さく、いない袋は真ん中に大きく（ロゴは、どちらも切らずに全部刷る）。
    const width = (figure ? LOGO.width : LOGO_WIDE) * FINE
    const height = width * LOGO.ratio
    const top = figure ? LOGO.top * GRAIN : PACK_HEART.y * GRAIN - height / 2
    print(ctx, logo, { left: (face.width - width) / 2, top, width, height }, [['rgba(7, 10, 28, 0.86)', 1.5 * FINE]])
  }
  ctx.restore()
  lay(ctx, field => {
    paintPackTrim(field, look, design)
    paintPackFront(field, own)
    paintPackBandTrim(field, design)
  })
  const [whose, inside] = packLines(label, design)
  const x = (PACK_CREST.left + PACK_CREST.size + 3) * GRAIN
  const wide = (PACK.w - 5) * GRAIN - x
  if (whose) write(ctx, whose, x, (PACK_BAND.top + 9.5) * GRAIN, 18, '#ffffff', wide)
  // 2 行目の色: 豪華な袋は箔押しの金、両方入りの袋はユニバーサルの袋と同じ銀、ほかはその袋の金属の色。
  const ink = design.finish !== 'plain' ? GOLD_INK : design.content === 'mixed' ? UNIVERSAL_LOOK.kit.metal.light : own.kit.metal.light
  write(ctx, inside, x, (PACK_BAND.top + 19) * GRAIN, 14, ink, wide)
  return face
}

// ---------------------------------------------------------------- 絵を読む

const pictures = new Map<string, Promise<HTMLImageElement | null>>()
/** 届かなければ null（紋の袋のままにする。次に開いた時に、もう一度読む）。 */
async function fetchPicture(src: string): Promise<HTMLImageElement | null> {
  try {
    const image = new Image()
    image.src = src
    await image.decode()
    return image
  } catch {
    pictures.delete(src)
    return null
  }
}
function picture(src: string): Promise<HTMLImageElement | null> {
  const known = pictures.get(src)
  if (known) return known
  const made = fetchPicture(src)
  pictures.set(src, made)
  return made
}

/** 袋に刷る絵を読む。字も、刷る前に届かせておく。主人公の絵を読むのは、主人公を刷る袋だけ。 */
export async function packPictures(characterId: string, label: PackLabel, design: PackDesign = PLAIN_PACK, lesson = false): Promise<PackPictures> {
  const art = design.content === 'hero' ? standingOf(characterId, lesson) : null
  const [hero, logo] = await Promise.all([
    art ? picture(art.close) : null,
    picture(TITLE_LOGO),
    document.fonts?.load(FONT(18), packLines(label, design).join('')).catch(() => null),
  ])
  return { hero, logo }
}

// ---------------------------------------------------------------- 1 こまを描く

/** 網目の 4×4 ドット。消す割合だけ、穴を開ける。 */
function holes(ctx: CanvasRenderingContext2D, gone: number): CanvasPattern | null {
  const tile = sheet(4 * GRAIN, 4 * GRAIN)
  const cells = tile.getContext('2d')
  if (!cells) return null
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (bayer(x, y) >= 1 - gone) cells.fillRect(x * GRAIN, y * GRAIN, GRAIN, GRAIN)
  return ctx.createPattern(tile, 'repeat')
}

/** 袋を、裂け具合に合わせて描く道具を作る（canvas の大きさは PACK.width × PACK.height の GRAIN 倍）。 */
export function packPainter(ctx: CanvasRenderingContext2D) {
  const { left, top, w, h } = PACK
  const [width, height] = [PACK.width * GRAIN, PACK.height * GRAIN]
  const small = sheet(PACK.width, PACK.height)
  const dots = small.getContext('2d')
  const flap = sheet(width, height)
  const strip = flap.getContext('2d')
  if (!dots || !strip) return () => undefined
  const image = dots.createImageData(PACK.width, PACK.height)
  const field: Field = { width: PACK.width, height: PACK.height, out: new Uint32Array(image.data.buffer) }
  /** ドットの絵を、mode の重ね方で置く。 */
  const stamp = (mode: GlobalCompositeOperation, paint: (field: Field) => void) => {
    field.out.fill(0)
    paint(field)
    dots.putImageData(image, 0, 0)
    ctx.globalCompositeOperation = mode
    ctx.drawImage(small, 0, 0, width, height)
    ctx.globalCompositeOperation = 'source-over'
  }
  const erase = (on: CanvasRenderingContext2D, part: number) => {
    const pattern = part > 0 && holes(on, Math.min(1, part))
    if (!pattern) return
    on.globalCompositeOperation = 'destination-out'
    on.fillStyle = pattern
    on.fillRect(0, 0, width, height)
    on.globalCompositeOperation = 'source-over'
  }
  /** glints = 豪華な袋の上でまたたく光（待っている間だけ）。 */
  return (face: HTMLCanvasElement, pose: PackPose, sheen: number, glints: { ms: number; finish: PackFinish } | null = null) => {
    ctx.clearRect(0, 0, width, height)
    ctx.imageSmoothingEnabled = false
    if (pose.tear <= 0) {
      ctx.drawImage(face, left * GRAIN, top * GRAIN)
      if (sheen > 0) stamp('source-atop', on => paintSheen(on, sheen))
      if (glints) stamp('source-atop', on => paintGlints(on, glints.ms, glints.finish))
      return
    }
    // 袋。裂けた列は、裂け目から下だけ。
    const sink = Math.round(packSink(pose))
    for (let x = 0; x < w; x++) {
      const from = isTorn(pose, x) ? packSeam(x) + 1 : 0
      ctx.drawImage(face, x * GRAIN, from * GRAIN, GRAIN, (h - from) * GRAIN, (left + x) * GRAIN, (top + from + sink) * GRAIN, GRAIN, (h - from) * GRAIN)
    }
    erase(ctx, pose.gone)
    stamp('destination-over', on => paintMouth(on, pose))
    // 切れ端。
    strip.clearRect(0, 0, width, height)
    strip.imageSmoothingEnabled = false
    for (let x = 0; x < w; x++) {
      if (!isTorn(pose, x)) continue
      const { dx, dy, shade } = stripShift(pose, x)
      const tall = packSeam(x) * GRAIN
      const [px, py] = [Math.round((left + x + dx) * GRAIN), Math.round((top + dy) * GRAIN)]
      strip.drawImage(face, x * GRAIN, 0, GRAIN, tall, px, py, GRAIN + 1, tall)
      if (shade <= 0) continue
      strip.globalCompositeOperation = 'source-atop'
      strip.fillStyle = `rgba(7, 10, 28, ${shade})`
      strip.fillRect(px, py, GRAIN + 1, tall)
      strip.globalCompositeOperation = 'source-over'
    }
    erase(strip, pose.gone * 1.2)
    ctx.drawImage(flap, 0, 0)
    stamp('source-over', on => paintRip(on, pose))
  }
}
