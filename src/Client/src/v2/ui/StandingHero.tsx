// src/Client/src/v2/ui/StandingHero.tsx
// 世界の中に立つ主人公の、きれいな立ち絵。表紙・メニュー・主人公選び・待合・図鑑で、人物を大きく見せる時に使う。
// 光の来る側の縁を、その場所の光の色で照らす（rim）。summon を付けると、替わるたびに、ドットが集まってから、きれいな絵になる。
// きれいな立ち絵の無い主人公は、いつものドット絵で立つ。
// 大きさは、画面が決める高さに、その人の比（standing.ts の背の段階 STANDING_TIER から出る Standing.scale）を掛ける。足元は動かない。絵は切らず、左右も裏返さない。
import { useState, type CSSProperties } from 'react'
import { actorArt } from '../../presentation/assets'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { useLessonArt } from './lessonArt'
import { PixelHero } from './PixelHero'
import { STANDING, STANDING_FOOT, standingOf } from './standing'

type Props = {
  id: string
  /** 比が 1 の人（セラ）の絵（600×870）を、舞台の何 px の高さで出すか。ほかの人は、決めた比の分だけ大きく・小さく出る。 */
  height: number
  /** 横の位置を合わせる所。body = 体の真ん中、face = 顔（何人も並べる時に、顔が隠れないように）。 */
  align?: 'body' | 'face'
  rim?: { from: -1 | 1; color: string }
  summon?: boolean
  className?: string
  /** 足元の位置。 */
  style?: CSSProperties
}

/** 集まる時のドットの数（絵の 1/3）。 */
const DOTS = { width: STANDING.width / 3, height: STANDING.height / 3 } as const

export function StandingHero({ id, height, align = 'body', rim, summon, className, style }: Props) {
  const [here, setHere] = useState<string | null>(null)
  const lesson = useLessonArt()
  const art = actorArt('heroes', id) ? null : standingOf(id, lesson)
  if (!art) return <PixelHero id={id} scale={3} rim={rim} summon={summon} className={className} style={style} />
  /** 絵の 1 px が、舞台の何 px か。 */
  const k = height / STANDING.height * art.scale
  const left = -(align === 'face' ? art.eyes[0] : STANDING.width / 2) * k
  const corner: CSSProperties = { position: 'absolute', left, top: -STANDING_FOOT * k }
  const under = (art.stance + 60) * k
  return (
    <span className={`kv-standing ${className ?? ''}`} style={style} data-hero={id} aria-hidden="true">
      <span className="kv-standing__shadow" style={{ left: left + art.foot * k - under / 2, top: -19 * k, width: under, height: 38 * k }} />
      {summon && here !== id
        ? <SwarmCanvas key={id} mode="gather" ms={760} src={art.src} size={DOTS.width} tall={DOTS.height} dot={STANDING.height * k / DOTS.height} style={corner} onDone={() => setHere(id)} />
        : (
          <img key={id} data-hd="" data-kv-motion="decor" src={art.src} alt="" draggable={false} width={STANDING.width * k} height={STANDING.height * k}
            style={{ ...corner, filter: rim && `drop-shadow(${rim.from * 2}px 0 1px ${rim.color})` }} />
        )}
    </span>
  )
}
