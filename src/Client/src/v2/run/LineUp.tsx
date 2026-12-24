// src/Client/src/v2/run/LineUp.tsx
// 並んだ姿（主人公たちと仲間）を、奥から順に描く。だれがどこに立つかは company.ts が決める。
import type { CSSProperties } from 'react'
import { PixelHero } from '../ui/PixelHero'
import type { Figure } from './company'
import { steady } from './steady'

type Props = {
  figures: readonly Figure[]
  /** その場所の光の色（姿の縁を照らす）。 */
  light: string
  /** 横たわる（倒れた旅）。 */
  lying?: boolean
  /** 1 体ずつ、ドットが集まって現れる。 */
  gather?: boolean
}

export function LineUp({ figures, light, lying, gather }: Props) {
  const late = new Map(figures.map(({ key }, order) => [key, order * 150]))
  return (
    <div className="kv-lineup">
      {[...figures].sort((a, b) => a.y - b.y).map(({ key, kind, id, x, y, scale, look, rim, shade }) => (
        <PixelHero key={key} id={id} kind={kind} scale={scale} motion={lying ? 'down' : 'idle'} mirrored={(look < 0) === (kind !== 'enemies')}
          rim={{ from: rim, color: light }} shade={shade} summon={gather} delay={late.get(key)}
          style={{ left: x, top: y, '--kv-breath': `${(-5.2 * steady(key)).toFixed(2)}s` } as CSSProperties} />
      ))}
    </div>
  )
}
