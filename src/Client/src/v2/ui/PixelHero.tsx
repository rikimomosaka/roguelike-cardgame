// src/Client/src/v2/ui/PixelHero.tsx
// 世界の中に立つ人物・モンスター（戦闘と同じドット絵の、待機などの動き）。戦闘の外の画面で使う。
// 光の来る側の縁を、その場所の光の色で 1 ドット分だけ照らす（rim）。
// summon を付けると、替わるたびにドットが集まって現れる。leave を付けると、ドットに崩れて消える。
import { useState, type CSSProperties } from 'react'
import { ACTOR_CANVAS, actorMetrics, type ActorKind } from '../../presentation/assets'
import { HeroAtlasImage } from '../../screens/battleScreen/HeroAtlasImage'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { heroSheet, standSheet } from './heroSheets'

/** 絵の大きさと、足元の高さ（ドット）。 */
const CELL = ACTOR_CANVAS.size
const FOOT = ACTOR_CANVAS.footRow

/** 光の来る向き。左（-1）・右（1）・後ろの火の光で上の縁（above）・足元の火の光で下の縁（below）。 */
export type RimSide = -1 | 1 | 'above' | 'below'

type Props = {
  id: string
  kind?: ActorKind
  /** 絵の 1 ドットを、舞台の何 px で出すか。 */
  scale?: number
  motion?: 'idle' | 'attack' | 'cast' | 'skill' | 'guard' | 'down'
  /** 左を向かせる（元の絵は右向き）。 */
  mirrored?: boolean
  rim?: { from: RimSide; color: string }
  /** 明るさ（1 = 元のまま。火から遠い所に立つ姿を暗くする。縁の光は暗くならない）。 */
  shade?: number
  summon?: boolean
  /** 現れ始めるまでの時間（ms。summon の時だけ）。 */
  delay?: number
  leave?: boolean
  className?: string
  /** 足元の中心の位置。 */
  style?: CSSProperties
}

export function PixelHero({ id, kind = 'heroes', scale = 2, motion = 'idle', mirrored, rim, shade = 1, summon, delay, leave, className, style }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const [here, setHere] = useState<string | null>(null)
  const size = CELL * scale
  const moving = kind === 'heroes' && failed !== id
  const sheet = moving ? heroSheet(id, motion) : null
  // 集まる・散る絵は、待機の最初の 1 こま。
  const rest = moving ? heroSheet(id) : null
  const swarm = leave ? 'scatter' : summon && here !== id ? 'gather' : null
  // 裏返した絵には、影の向きも裏返って掛かる。
  const edge = rim && (rim.from === 'above' ? '0 -2px' : rim.from === 'below' ? '0 2px' : `${rim.from * (mirrored ? -1 : 1) * 2}px 0`)
  const light = [shade < 1 && `brightness(${shade.toFixed(2)})`, rim && `drop-shadow(${edge} 0 ${rim.color})`].filter(Boolean).join(' ')
  // 主人公の影は、足の幅。モンスターの影は、体の幅に合わせる。
  const under = kind === 'heroes' ? 44 : Math.max(24, Math.round((actorMetrics(kind, id)?.footprint ?? 55) * 0.8))
  const first = rest?.atlas.indices[0] ?? 0
  const corner: CSSProperties = { position: 'absolute', left: -size / 2, top: -FOOT * scale }
  return (
    <span className={`kv-herostand ${className ?? ''}`} style={style} aria-hidden="true">
      {!swarm && <span className="kv-herostand__shadow" style={{ width: under * scale, height: 9 * scale, marginLeft: -under * scale / 2, marginTop: -5 * scale }} />}
      {swarm ? (
        <SwarmCanvas key={`${id}:${swarm}`} mode={swarm} ms={760} delay={delay} dot={scale} mirrored={mirrored} style={corner} onDone={() => setHere(id)}
          src={rest?.src ?? standSheet(kind, id)}
          area={rest ? [(first % rest.atlas.columns) * CELL, Math.floor(first / rest.atlas.columns) * CELL, CELL, CELL] : undefined} />
      ) : (
        <span
          className="kv-herostand__body"
          style={{
            ...corner, width: size, height: size, transform: mirrored ? 'scaleX(-1)' : undefined,
            filter: light || undefined,
          }}
        >
          {sheet
            ? (
              <HeroAtlasImage key={`${id}:${sheet.motion}`} src={sheet.src} alt="" atlas={sheet.atlas} displayHeight={size}
                durationMs={sheet.durationMs} loop={sheet.loop} playbackSpeed={1} onError={() => setFailed(id)} />
            )
            : (
              <img className="kv-herostand__still" key={id} src={standSheet(kind, id)} alt="" draggable={false} width={size} height={size}
                data-down={motion === 'down' ? 'true' : undefined} />
            )}
        </span>
      )}
    </span>
  )
}
