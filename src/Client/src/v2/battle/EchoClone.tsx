// src/Client/src/v2/battle/EchoClone.tsx
// 残光の分身（セラだけ。決まりは clone.ts）。本人から抜け出して、攻撃を受ける相手のすぐ左へ飛び込み、そこで斬る。終わると光の粒に散る。
// どこへ行くか・いつ斬るかは、進行役（director.ts）が記録から決める。ここは、渡されたとおりに動かして描くだけ。
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { usePresentationSettings } from '../../presentation'
import type { CharacterDemo } from '../../screens/BattleScreen'
import { CANVAS, DOT, framesOf, useBodyMotion, type Plan } from './bodyMotion'
import { CLONE_LEAVE_MS } from './clone'
import type { ActorCue } from './director'
import { Ghost, Sprite, Swarmed } from './Sprite'

type Props = {
  demo: CharacterDemo
  slot: number
  /** 今立つ所（足元）と、その前にいた所の x。 */
  x: number
  ground: number
  fromX: number
  act: ActorCue | null
  leaving: boolean
}

/** 次の相手の所へ飛び込む長さ（連撃の、当たる瞬間より短い）。 */
const DASH_MS = 96
const TRAIL = [2, 1, 0] as const
const LIGHT = [143, 208, 255] as const

/** 前にいた所から、今の所まで。alpha = 濃さ（残像は薄く、着くと消える）。 */
function rush(from: number, alpha: number): Plan {
  const start = `translate(${Math.round(from / DOT) * DOT}px, 0)`
  return {
    ms: DASH_MS,
    frames: [{ transform: start, opacity: alpha, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' }, { transform: 'translate(0, 0)', opacity: alpha === 1 ? 1 : 0 }],
  }
}

export const EchoClone = memo(function EchoClone({ demo, slot, x, ground, fromX, act, leaving }: Props) {
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const path = useRef<HTMLDivElement>(null)
  // 分身は、本人の位相を持たない（静でも、目を開けて斬る）。
  const body = useMemo<CharacterDemo>(() => ({ ...demo, phase: undefined, sleep: 0 }), [demo])
  const attackRef = useBodyMotion(leaving ? null : act, 'Ally', framesOf(demo.animations?.attack) !== undefined)
  const away = fromX - x
  useLayoutEffect(() => {
    if (level !== 'full' || leaving || Math.abs(away) < 2) return
    const { frames, ms } = rush(away, 1)
    const animation = path.current?.animate?.(frames, { duration: ms })
    return () => animation?.cancel()
  }, [away, leaving, level])
  const sprite = <Sprite demo={body} side="Ally" slot={slot} dead={false} act={leaving ? null : act} hurt={null} />

  return (
    <div className="kv-clone" data-leaving={leaving ? 'true' : undefined} style={{ left: Math.round(x), top: ground }} aria-hidden="true">
      {!leaving && level === 'full' && Math.abs(away) >= 2 && TRAIL.map(order => (
        <Ghost key={`${away}:${order}`} plan={rush(away * (0.86 - order * 0.12), 0.6 - order * 0.15)} order={order}>{sprite}</Ghost>
      ))}
      <div ref={path} className="kv-actor__body" style={CANVAS}>
        <div ref={attackRef} className="kv-clone__body">
          {leaving
            ? level === 'full' ? <Swarmed demo={body} mode="scatter" ms={CLONE_LEAVE_MS - 60} light={LIGHT} /> : level === 'reduced' && <span className="kv-clone__fade">{sprite}</span>
            : <div className="kv-actor__sprite">{sprite}</div>}
        </div>
      </div>
    </div>
  )
})
