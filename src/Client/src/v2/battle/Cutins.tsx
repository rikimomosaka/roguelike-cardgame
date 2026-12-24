// src/Client/src/v2/battle/Cutins.tsx
// 戦技と奥義の名乗り。色・舞う印・魔法陣の星は、主人公ごと（ui/heroThemes.ts）。
// 戦技: 細い帯に主人公の目元が走る（短く）。奥義: 光を吸い込んでから、画面いっぱいの帯に顔と名前が割り込み、放つ瞬間に引く。
import { useMemo, type CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation'
import { portrait } from '../../presentation/assets'
import { bandCenter, bandClip, bandWindow, paintBand, paintCharge, paintDrift, type Band } from '../fx/bandPaint'
import { PaintLoop, type Painter } from '../fx/PaintLoop'
import type { HeroTheme } from '../ui/heroThemes'
import type { Point, Size } from './layout'

/** 帯の 1 ドット（舞台の px）。勢いを出すため、ほかの絵より荒く打つ。 */
const DOT = 4
/** 顔の絵（ドット）。 */
const FACE = { width: 120, height: 160 } as const
/** 顔の絵の左の端は、いつも画面の外へ出す（絵の切れ目を見せない。名乗りの間に右へ動く分の余り）。 */
const FACE_LEFT = -38

type Props = {
  characterId: string
  theme: HeroTheme
  name: string
  stage: Size
  /** 名乗り全体の長さ。 */
  ms: number
}

const columns = (stage: Size) => ({ width: Math.ceil(stage.width / DOT), height: Math.ceil(stage.height / DOT) })
const behind = (x: number, width: number) => ({ at: Math.round(x / DOT), half: Math.round(width / 2 / DOT) + 3 })

/** 戦技。帯の中に目元だけが見える。 */
export function TacticalCutin({ characterId, theme, name, stage, ms }: Props) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const { width, height } = columns(stage)
  const size = name.length > 8 ? 40 : name.length > 6 ? 48 : 56
  const nameAt = Math.round(stage.width * 0.47)
  const middle = Math.round(height * 0.3)
  // 名前の左に付く「戦技」の字の分も、後ろを沈める。
  const wide = 64 + name.length * size
  const { at, half } = behind(nameAt + wide / 2, wide)
  const band = useMemo<Band>(() => ({ y: middle, half: 17, slant: 14, calm: { at, half } }), [at, half, middle])
  const { tone, mark, accent } = theme
  const paint = useMemo<Painter>(() => (field, t, now) => {
    paintBand(field, band, { tone, t, ms: now * 1.5 })
    paintDrift(field, band, { mark, tone: accent, t, ms: now * 1.6, count: 12 })
  }, [accent, band, mark, tone])
  // 目の高さを、帯の真ん中へ。
  const dot = 6
  const eyeX = Math.round(stage.width * 0.24)
  const eyeY = bandCenter(band, eyeX / DOT, width) * DOT
  const [ex, ey] = theme.eyes
  return (
    <div className="kv-cutin kv-cutin--tactical" data-calm={motion === 'full' ? undefined : 'true'} style={{ '--kv-cutin-ms': `${Math.round(ms)}ms` } as CSSProperties}
      role="status" aria-label={`戦技「${name}」`}>
      <PaintLoop className="kv-cutin__band" width={width} height={height} dot={DOT} ms={ms} paint={paint} still={motion !== 'full'} />
      <div className="kv-cutin__figure" style={{ clipPath: bandWindow(band, width, DOT) }} aria-hidden="true">
        <img src={portrait(characterId)} alt="" draggable={false} style={{ left: Math.min(FACE_LEFT, eyeX - ex * dot), top: eyeY - ey * dot, width: FACE.width * dot, height: FACE.height * dot }} />
      </div>
      <div className="kv-cutin__title" style={{ left: nameAt, top: bandCenter(band, stage.width * 0.68 / DOT, width) * DOT }} aria-hidden="true">
        <small>戦技</small>
        <strong style={{ fontSize: size }}>{name}</strong>
      </div>
    </div>
  )
}

/** 溜めの長さ（名乗り全体に占める割合）。 */
const CHARGE = 0.185

/** 名前の字の大きさ。帯の右半分に収める。 */
const nameSize = (length: number) => Math.min(128, Math.floor(610 / Math.max(1, length) / 4) * 4)

/** 奥義。from = 主人公の体の真ん中（光が吸い込まれる所）。 */
export function UltimateCutin({ characterId, theme, name, stage, ms, from }: Props & { from: Point | null }) {
  const { effectiveMotionLevel: motion, flashesEnabled } = usePresentationSettings()
  const { width, height } = columns(stage)
  const size = nameSize(name.length)
  const nameAt = Math.round(stage.width * 0.48)
  const middle = Math.round(height * 0.44)
  const { at, half } = behind(nameAt + (name.length * size) / 2, name.length * size)
  const band = useMemo<Band>(() => ({ y: middle, half: 45, slant: 30, calm: { at, half } }), [at, half, middle])
  const { tone, accent, mark } = theme
  const chargeX = Math.round((from?.x ?? stage.width * 0.3) / DOT)
  const chargeY = Math.round((from?.y ?? stage.height * 0.46) / DOT)
  const paint = useMemo<Painter>(() => (field, t, now) => {
    if (t < CHARGE) {
      paintCharge(field, chargeX, chargeY, width * 0.42, { tone, t: t / CHARGE })
      return
    }
    const open = (t - CHARGE) / (1 - CHARGE)
    paintBand(field, band, { tone, t: open, ms: now })
    paintDrift(field, band, { mark, tone: accent, t: open, ms: now })
  }, [accent, band, chargeX, chargeY, mark, tone, width])
  const dot = 5
  const faceX = Math.round(stage.width * 0.255)
  const [ex, ey] = theme.eyes
  // 目を帯の真ん中より少し上に置く。頭は帯の上の縁から飛び出し、下は縁で切れる。
  const eyeY = (bandCenter(band, faceX / DOT, width) - 8) * DOT
  return (
    <div className="kv-cutin kv-cutin--ultimate" data-calm={motion === 'full' ? undefined : 'true'}
      style={{ '--kv-cutin-ms': `${Math.round(ms)}ms`, '--kv-cutin-in': `${Math.round(ms * CHARGE)}ms` } as CSSProperties} role="status" aria-label={`奥義「${name}」`}>
      <span className="kv-cutin__shade" aria-hidden="true" />
      <PaintLoop className="kv-cutin__band" width={width} height={height} dot={DOT} ms={ms} paint={paint} still={motion !== 'full'} stillAt={(1 + CHARGE) / 2} />
      <div className="kv-cutin__figure" style={{ clipPath: bandClip(band, width, DOT) }} aria-hidden="true">
        <img src={portrait(characterId)} alt="" draggable={false} data-cropped={theme.cropped} style={{ left: Math.min(FACE_LEFT, faceX - ex * dot), top: eyeY - ey * dot, width: FACE.width * dot, height: FACE.height * dot }} />
      </div>
      <div className="kv-cutin__title" style={{ left: nameAt, top: bandCenter(band, stage.width * 0.72 / DOT, width) * DOT }} aria-hidden="true">
        <span className="kv-ribbon" data-tone="gold">奥義</span>
        <strong style={{ fontSize: size }}>
          {[...name].map((letter, index) => <b key={index} style={{ animationDelay: `${Math.round(ms * (CHARGE + 0.1) + index * Math.min(70, 420 / name.length) * (ms / 1400))}ms` }}>{letter}</b>)}
        </strong>
      </div>
      {flashesEnabled && motion === 'full' && <span className="kv-cutin__flash" aria-hidden="true" />}
    </div>
  )
}
