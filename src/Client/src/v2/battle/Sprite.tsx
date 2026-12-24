// src/Client/src/v2/battle/Sprite.tsx
// 戦場のキャラの姿。動きの付いた絵を持つ主人公はその絵で、1 枚絵の人はそのまま出す。集まる・散る姿と、後ろに続く残像も、ここで描く。
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { usePresentationSettings } from '../../presentation'
import type { CharacterDemo } from '../../screens/BattleScreen'
import { HeroAtlasImage } from '../../screens/battleScreen/HeroAtlasImage'
import { idlePhaseFor } from '../../screens/battleScreen/idlePhase'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { brandishOf } from '../ui/heroSheets'
import { ATTACKS, CANVAS, DOT, framesOf, pickMotion, type Plan, type Side } from './bodyMotion'
import type { ActorCue } from './director'
import { SPRITE } from './heads'

/** resting = 残光を分身に任せて、目を閉じている。 */
type SpriteProps = { demo: CharacterDemo; side: Side; slot: number; dead: boolean; resting?: boolean; act: ActorCue | null; hurt: ActorCue | null }

export function Sprite({ demo, side, slot, dead, resting = false, act, hurt }: SpriteProps) {
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const [failed, setFailed] = useState(false)
  const still = resting || (demo.sleep ?? 0) > 0 || demo.phase === 'calm'
  const motion = failed ? null : pickMotion(demo.animations, { dead, still, act, hurt: hurt !== null, phase: demo.phase })
  const sheet = motion ? demo.animations?.[motion] : undefined
  const atlas = framesOf(sheet)
  const phase = idlePhaseFor(side === 'Enemy' ? 'enemy' : 'player', slot)
  if (sheet && atlas && motion) {
    const brandish = act?.kind === 'brandish' && ATTACKS.some(attack => attack === motion)
    const cue = motion === 'hurt' ? hurt : motion === 'down' || sheet.loop ? null : act
    // 拍の長さに合わせて絵を送る。待機・倒れる動きは、絵の本来の速さ。
    const speed = cue ? sheet.durationMs * (level === 'reduced' ? 0.48 : 1) / Math.max(120, cue.ms) : 1
    return (
      <HeroAtlasImage key={`${motion}:${cue?.key ?? ''}`} src={sheet.src} alt="" atlas={brandish ? brandishOf(atlas) : atlas} displayHeight={SPRITE}
        durationMs={sheet.durationMs} loop={sheet.loop} idlePhase={sheet.loop ? phase : 0} playbackSpeed={speed} onError={() => setFailed(true)} />
    )
  }
  // 目を閉じた絵が 1 枚だけの人は、その絵をそのまま出す。
  const image = sheet && motion === 'still' ? sheet.src : demo.image
  if (!image) return <span className="kv-actor__glyph">{demo.sprite}</span>
  return (
    <img className="kv-actor__still" src={image} alt="" draggable={false} data-still={still || dead ? 'true' : undefined}
      data-airborne={demo.stage?.airborne ? 'true' : undefined} data-mirrored={demo.mirrored ? 'true' : undefined}
      style={{ animationDelay: `${(-phase * 2.6).toFixed(2)}s` }} />
  )
}

/** 集まる・散る絵（動きの付いた絵は、待機の最初の 1 こま）。 */
function swarmPicture(demo: CharacterDemo): { src: string; area?: readonly [number, number, number, number] } | null {
  const idle = demo.animations?.idle
  const atlas = framesOf(idle)
  if (idle && atlas) {
    const { columns, indices, size } = atlas
    const cell = indices[0] ?? 0
    return { src: idle.src, area: [(cell % columns) * size, Math.floor(cell / columns) * size, size, size] }
  }
  return demo.image ? { src: demo.image } : null
}

export function Swarmed({ demo, mode, ms, delay, light, onDone }: {
  demo: CharacterDemo; mode: 'gather' | 'scatter'; ms: number; delay?: number; light?: readonly [number, number, number]; onDone?: () => void
}) {
  const picture = swarmPicture(demo)
  if (!picture) return null
  return (
    <SwarmCanvas src={picture.src} area={picture.area} size={SPRITE / DOT} dot={DOT} mode={mode} ms={ms} delay={delay} light={light} mirrored={demo.mirrored}
      onDone={onDone} style={{ position: 'absolute', left: 0, top: 0 }} />
  )
}

/** 後ろに続く青い残像。渡された道を、少し遅れて 1 度だけなぞる（作り直すたびに動く）。 */
export function Ghost({ plan, order, children }: { plan: Plan; order: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const animation = ref.current?.animate?.(plan.frames, { duration: plan.ms, delay: (order + 1) * 38, easing: 'linear' })
    return () => animation?.cancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <div ref={ref} className="kv-actor__body kv-actor__ghost" style={CANVAS}>{children}</div>
}
