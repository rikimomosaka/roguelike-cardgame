// src/Client/src/v2/ui/StandingHero.tsx
// 世界の中に立つ主人公の、きれいな立ち絵。表紙・メニュー・主人公選び・待合・図鑑で、人物を大きく見せる時に使う。
// 光の来る側の縁を、その場所の光の色で照らす（rim）。summon を付けると、替わるたびに、ドットが集まってから、きれいな絵になる。
// きれいな立ち絵の無い主人公は、いつものドット絵で立つ。
import { useState, type CSSProperties } from 'react'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { PixelHero } from './PixelHero'
import { STANDING, STANDING_FOOT, standingOf } from './standing'

type Props = {
  id: string
  /** 絵（600×870）の高さを、舞台の何 px で出すか。 */
  height: number
  /** 横の位置を合わせる所。body = 体の真ん中、face = 顔（何人も並べる時に、顔が隠れないように）。 */
  align?: 'body' | 'face'
  mirrored?: boolean
  rim?: { from: -1 | 1; color: string }
  summon?: boolean
  className?: string
  /** 足元の位置。 */
  style?: CSSProperties
}

/** 集まる時のドットの数（絵の 1/3）。 */
const DOTS = { width: STANDING.width / 3, height: STANDING.height / 3 } as const

export function StandingHero({ id, height, align = 'body', mirrored, rim, summon, className, style }: Props) {
  const [here, setHere] = useState<string | null>(null)
  const art = standingOf(id)
  if (!art) return <PixelHero id={id} scale={3} mirrored={mirrored} rim={rim} summon={summon} className={className} style={style} />
  const k = height / STANDING.height
  /** 絵の中の横の位置 → 絵の左の端からの px。 */
  const across = (x: number) => (mirrored ? STANDING.width - x : x) * k
  const left = -across(align === 'face' ? art.eyes[0] : STANDING.width / 2)
  const corner: CSSProperties = { position: 'absolute', left, top: -STANDING_FOOT * k }
  const under = (art.stance + 60) * k
  return (
    <span className={`kv-standing ${className ?? ''}`} style={style} aria-hidden="true">
      <span className="kv-standing__shadow" style={{ left: left + across(art.foot) - under / 2, top: -19 * k, width: under, height: 38 * k }} />
      {summon && here !== id
        ? <SwarmCanvas key={id} mode="gather" ms={760} src={art.src} size={DOTS.width} tall={DOTS.height} dot={height / DOTS.height} mirrored={mirrored} style={corner} onDone={() => setHere(id)} />
        : (
          <img key={id} data-hd="" data-kv-motion="decor" src={art.src} alt="" draggable={false} width={STANDING.width * k} height={height}
            style={{ ...corner, transform: mirrored ? 'scaleX(-1)' : undefined, filter: rim && `drop-shadow(${rim.from * (mirrored ? -2 : 2)}px 0 1px ${rim.color})` }} />
        )}
    </span>
  )
}
