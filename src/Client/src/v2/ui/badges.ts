// エナジーの器とパックの紋。色だけを差し替え、通常・使い切り・転相で形をそろえる。
import { BADGE_PIXELS } from './badgePixels'
import { themeOf, type Gem, type KitTheme } from './heroThemes'
import { bitmap, dot, type Bitmap, type Paint } from './pixelArt'

// セラの分身が斬る時の青（stageEffects.ts の cloneStrike、fx/plot.ts の TONE.azure）。
const AFTERIMAGE: Gem = { shine: '#F1F7FF', light: '#A8CBFF', body: '#3F7CF7', deep: '#1C3AA6' }

export function drawBadge({ vessel, gem, second, metal }: Pick<KitTheme, 'vessel' | 'gem' | 'second' | 'metal'>, size = 40): Bitmap {
  const rows = BADGE_PIXELS[vessel]
  // 通常色のセラだけ、主色を残光に、金具を本人の緋にする。使い切りは共通の配色。
  const sera = vessel === 'flame' && gem.body === themeOf('default').kit.gem.body
  const main = sera ? AFTERIMAGE : gem
  const colors: Record<string, Paint> = {
    o: '#070A1C',
    w: main.shine, l: main.light, c: main.body, d: main.deep,
    W: second.shine, L: second.light, C: second.body, D: second.deep,
    h: sera ? gem.light : metal.light, n: sera ? gem.body : metal.mid, m: sera ? gem.deep : metal.dark,
  }
  // 帯の 37 角も、立ち絵が無い時の 84 角も、画素の中心を最近傍で拾う。
  const source = (i: number) => Math.floor((i + 0.5) * rows.length / size)
  const made = bitmap(size, size)
  for (let y = 0; y < size; y++) {
    const row = rows[source(y)]
    for (let x = 0; x < size; x++) {
      const key = row[source(x)]
      if (key !== '.') dot(made, x, y, colors[key])
    }
  }
  return made
}
