// src/Client/src/v2/battle/FieldWeather.tsx
// 戦いの場（雷雨・サーチライト）の見せ方: 基本の背景に重ねる光と雨（人の後ろ）と、場の札（名前と説明）。どの場かは battleField.ts が決める。
// 酔う動きは作らない: 雨は細い線が落ちるだけ、サーチライトは照らす人が替わる時に切り替わるだけ（左右に振らない）。
// 動きの量が「標準」でない時は、雨は止まった絵、稲光は無し。遠い稲光のまぶしさは、閃光の設定に従う。
import { useEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react'
import { CardDesc } from '../../components/CardDesc'
import { useTooltipTarget } from '../../components/Tooltip'
import { usePresentationSettings } from '../../presentation'
import type { PixelFx } from '../fx/pixelFx'
import { LIGHTS, world } from '../world/world'
import { fieldIcon, type FieldView, type Spotlight } from './battleField'
import type { Size } from './layout'
import type { Place } from './places'

// ---------------------------------------------------------------- 雨

/** 雨のドットの大きさ（舞台の px）。背景のドットと同じくらいの粗さにする。 */
const RAIN_DOT = 2
const RAIN_FRAME = 1000 / 24
/** 本数は、舞台の広さに合わせる。多いと、人と数字が読みにくい。 */
const RAIN_AREA = 5200
type Drop = { x: number; y: number; long: number; pace: number; near: boolean }

const makeDrops = (width: number, height: number): Drop[] => Array.from({ length: Math.round(width * height / RAIN_AREA) }, (_, index) => {
  // 決まった並び（乱数を使わない）: 止まった絵でも、毎回同じ所に降る。
  const near = index % 4 === 0
  return { x: index * 0.6180339 % 1 * width, y: index * 0.7548777 % 1 * height, long: near ? 13 : 8, pace: near ? 620 : 430, near }
})

function paintRain(ctx: CanvasRenderingContext2D, drops: readonly Drop[], width: number, height: number, ms: number) {
  ctx.clearRect(0, 0, width, height)
  for (const near of [false, true]) {
    ctx.fillStyle = near ? 'rgba(178, 226, 240, 0.42)' : 'rgba(120, 170, 200, 0.28)'
    for (const drop of drops) {
      if (drop.near !== near) continue
      const span = height + drop.long
      const y = Math.round((drop.y + drop.pace / RAIN_DOT * ms / 1000) % span) - drop.long
      // 少しだけ斜め（4 ドット落ちるごとに、1 ドット左へ）。
      const x = Math.round((drop.x - y / 4 + width * 2) % width)
      for (let i = 0; i < drop.long; i += 4) ctx.fillRect(x - Math.floor(i / 4), y + i, 1, Math.min(4, drop.long - i))
    }
  }
}

function Rain({ stage, moving }: { stage: Size; moving: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const width = Math.ceil(stage.width / RAIN_DOT)
  const height = Math.ceil(stage.height / RAIN_DOT)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const drops = makeDrops(width, height)
    paintRain(ctx, drops, width, height, 0)
    if (!moving) return
    let frame = 0
    let last = 0
    const step = (now: number) => {
      frame = window.requestAnimationFrame(step)
      if (now - last < RAIN_FRAME) return
      last = now
      paintRain(ctx, drops, width, height, now)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [height, moving, width])
  return <canvas ref={ref} className="kv-weather__rain" width={width} height={height} style={{ width: width * RAIN_DOT, height: height * RAIN_DOT }} />
}

/** 遠くの稲光: 空に細い稲妻が 1 本。8〜15 秒に 1 度だけで、戦いの光（落雷・攻撃）より暗い。 */
function useFarLightning(on: boolean, stage: Size, sky: RefObject<PixelFx | null>) {
  useEffect(() => {
    if (!on) return
    let timer = 0
    const strike = () => {
      const x = stage.width * (0.18 + Math.random() * 0.64)
      sky.current?.bolt({ x, y: 48 }, { x: x + (Math.random() - 0.5) * 120, y: stage.height * 0.3 }, { tone: 'silver', thick: 1, sway: 22, branches: 2, life: 240 })
      world.flash({ x, y: 90 }, LIGHTS.crystal, { power: 0.8, life: 420, r: 340 })
      timer = window.setTimeout(strike, 8000 + Math.random() * 7000)
    }
    timer = window.setTimeout(strike, 2600)
    return () => window.clearTimeout(timer)
  }, [on, sky, stage])
}

// ---------------------------------------------------------------- 重ねる光

type WeatherProps = {
  field: FieldView
  light: Spotlight | null
  places: ReadonlyMap<string, Place>
  stage: Size
  /** 遠くの稲光を打つ canvas（人の後ろ）。 */
  sky: RefObject<PixelFx | null>
}

/** 人の後ろに重ねる。操作の邪魔にならないように、どれも押せない。 */
export function FieldWeather({ field, light, places, stage, sky }: WeatherProps) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const storm = field.known === 'thunderstorm'
  useFarLightning(storm && motion === 'full', stage, sky)
  if (!field.known) return null
  return (
    <div className="kv-weather" data-field={field.known} aria-hidden="true">
      <span className="kv-weather__shade" />
      {storm && <Rain stage={stage} moving={motion === 'full'} />}
      {light?.lit.map(id => {
        const place = places.get(id)
        if (!place) return null
        const width = Math.max(110, Math.round(place.bodyWidth * 1.15))
        return <span key={`lit:${id}`} className="kv-beam" style={{ left: place.x, width, height: place.ground + 12 }}><i /></span>
      })}
      {light?.next.map(id => {
        const place = places.get(id)
        return place && <span key={`next:${id}`} className="kv-beamnext" style={{ left: place.x, top: place.ground, width: Math.max(120, Math.round(place.bodyWidth * 1.2)) }} />
      })}
    </div>
  )
}

// ---------------------------------------------------------------- 場の札

/** 場の札: 名前と説明。カーソルを合わせる・長く押すと、詳しい説明（落雷の順番・放電で軽くなる事など）も出る。next = 次に標的が付く相手の 1 行。 */
export function FieldCard({ field, next }: { field: FieldView; next: string | null }) {
  const tip = useTooltipTarget(useMemo(() => ({ name: field.name, statusLine: '(場)', desc: [field.desc, field.detail].filter(Boolean).join('\n') }), [field]))
  const icon = fieldIcon(field.known)
  return (
    <aside className="kv-field kv-thin" data-field={field.known ?? 'other'} {...tip} tabIndex={0} aria-label={`場: ${field.name}`}>
      <h3 className="kv-field__name">{icon && <img src={icon} alt="" draggable={false} width={16} height={16} style={{ '--kv-n': 1 } as CSSProperties} />}{field.name}</h3>
      {field.desc && <p className="kv-field__desc"><CardDesc text={field.desc} compress={false} /></p>}
      {next && <p className="kv-field__next">{next}</p>}
    </aside>
  )
}
