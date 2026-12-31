// src/Client/src/v2/battle/FieldWeather.tsx
// 戦いの場（雷雨・サーチライト）の見せ方: 基本の背景に重ねる暗さと雨（人の後ろ）と、場の札（名前と説明）。どの場かは battleField.ts が決める。
// 標的の付いた人を照らす光は、場とは別に出す（Searchlights.tsx）。酔う動きは作らない: 雨は細い線が落ちるだけ。
// 動きの量が「標準」でない時は、雨は止まった絵、稲光は無し。遠い稲光のまぶしさは、閃光の設定に従う。
import { useEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react'
import { CardDesc } from '../../components/CardDesc'
import { useTooltipTarget } from '../../components/Tooltip'
import { usePresentationSettings } from '../../presentation'
import type { PixelFx } from '../fx/pixelFx'
import { LIGHTS, world } from '../world/world'
import { fieldIcon, type FieldView } from './battleField'
import type { FieldCall } from './director'
import type { Size } from './layout'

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

// ---------------------------------------------------------------- 景色に重ねる物

type WeatherProps = {
  field: FieldView
  stage: Size
  /** 遠くの稲光を打つ canvas（人の後ろ）。 */
  sky: RefObject<PixelFx | null>
}

/** 人の後ろに重ねる。操作の邪魔にならないように、どれも押せない。 */
export function FieldWeather({ field, stage, sky }: WeatherProps) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const storm = field.known === 'thunderstorm'
  useFarLightning(storm && motion === 'full', stage, sky)
  if (!field.known) return null
  return (
    <div className="kv-weather" data-field={field.known} aria-hidden="true">
      <span className="kv-weather__shade" />
      {storm && <Rain stage={stage} moving={motion === 'full'} />}
    </div>
  )
}

// ---------------------------------------------------------------- 場の札

/** 戦闘の始まりに真ん中へ出す時の、札の真ん中の高さ（舞台の高さの割合。手札に掛からない所）と、大きさの倍率（小さい画面は、読めるように、もう少し大きく）。 */
const CALL_AT = 0.42
const CALL_SIZE = { wide: 2, compact: 2.2 } as const

/**
 * 場の札: 名前と説明。カーソルを合わせる・長く押すと、用語の説明も出る。
 * 戦闘の始まりは、同じ札が真ん中に大きく出てから、左上へ動く（call。段を進めるのは director.ts の callField）。2 枚に見える瞬間は作らない。
 */
export function FieldCard({ field, call, stage, charge }: { field: FieldView; call: FieldCall | null; stage: Size; charge: number | null }) {
  const tip = useTooltipTarget(useMemo(() => ({ name: field.name, statusLine: '(場)', desc: field.desc, conditions: { charge, unmet: false } }), [field, charge]))
  const icon = fieldIcon(field.known)
  if (call === 'wait') return null
  const spot = call ? { '--kv-call-x': `${Math.round(stage.width / 2)}px`, '--kv-call-y': `${Math.round(stage.height * CALL_AT)}px`, '--kv-call-size': stage.compact ? CALL_SIZE.compact : CALL_SIZE.wide } as CSSProperties : undefined
  return (
    <aside className="kv-field kv-thin" data-field={field.known ?? 'other'} data-call={call ?? undefined} style={spot} {...tip} tabIndex={0} aria-label={`場: ${field.name}`}>
      <h3 className="kv-field__name">{icon && <img src={icon} alt="" draggable={false} width={16} height={16} style={{ '--kv-n': 1 } as CSSProperties} />}{field.name}</h3>
      {field.desc && <p className="kv-field__desc"><CardDesc text={field.desc} compress={false} /></p>}
    </aside>
  )
}
