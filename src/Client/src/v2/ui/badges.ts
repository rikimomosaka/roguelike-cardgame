// エナジーの器とパックの紋。色だけを差し替え、通常・使い切り・転相で形をそろえる。
import { BADGE_PIXELS } from './badgePixels'
import type { KitTheme } from './heroThemes'
import { bitmap, dot, type Bitmap, type Paint } from './pixelArt'

export function drawBadge({ vessel, gem, second, metal }: Pick<KitTheme, 'vessel' | 'gem' | 'second' | 'metal'>, size = 40): Bitmap {
  const rows = BADGE_PIXELS[vessel]
  const colors: Record<string, Paint> = {
    o: '#070A1C',
    w: gem.shine, l: gem.light, c: gem.body, d: gem.deep,
    W: second.shine, L: second.light, C: second.body, D: second.deep,
    h: metal.light, n: metal.mid, m: metal.dark,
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
