// src/Client/src/v2/world/WorldCanvas.tsx
// 舞台のいちばん奥に 1 枚だけある、世界の景色。どの画面もこの上に窓を重ねる。
// 光を計算できない端末（WebGL2 が無い・途中で切れた）では、同じ絵をそのまま出す。
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { usePresentationSettings } from '../../presentation'
import { computeStageLayout, stageScale, viewportBox } from '../../stage'
import { useStageSize } from '../ui/useStageSize'
import { PlainVision } from './PlainVision'
import { placeOf } from './places'
import { artRect } from './rougeSpots'
import { world } from './world'
import { WorldEngine } from './worldEngine'

export function WorldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<WorldEngine | null>(null)
  const { effectiveMotionLevel: motion, flashesEnabled: flash, screenShakeEnabled: shake } = usePresentationSettings()
  const { place: id, dim, ad } = useSyncExternalStore(world.watch, world.get)
  const [live, setLive] = useState(false)
  const place = placeOf(id)
  const stage = useStageSize()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const engine = WorldEngine.create(canvas)
    engineRef.current = engine
    if (!engine) return
    engine.onTrouble = () => setLive(false)
    const mute = world.listen(beat => {
      if (beat.kind === 'flash') engine.flash(beat.x, beat.y, beat.color, beat.power, beat.life, beat.r, beat.paint)
      else if (beat.kind === 'shake') engine.shake(beat.power, beat.life)
      else if (beat.kind === 'hush') engine.hush(beat.level, beat.ms)
      else if (beat.kind === 'calm') engine.calm()
      else engine.point(beat.to)
    })
    const fit = () => {
      const box = viewportBox()
      const layout = computeStageLayout(box.width, box.height)
      engine.resize(layout.width, layout.height, layout.scale * (window.devicePixelRatio || 1))
    }
    // カーソルの灯。指で触れている間も付いてくる。
    const onMove = (event: PointerEvent) => {
      const area = canvas.getBoundingClientRect()
      const scale = stageScale()
      engine.point({ x: (event.clientX - area.left) / scale, y: (event.clientY - area.top) / scale })
    }
    const onAway = (event: PointerEvent) => { if (event.type !== 'pointerup' || event.pointerType !== 'mouse') engine.point(null) }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onAway, { passive: true })
    window.addEventListener('pointercancel', onAway, { passive: true })
    document.documentElement.addEventListener('pointerleave', onAway, { passive: true })
    return () => {
      mute()
      window.removeEventListener('resize', fit)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onAway)
      window.removeEventListener('pointercancel', onAway)
      document.documentElement.removeEventListener('pointerleave', onAway)
      engine.destroy()
      engineRef.current = null
    }
  }, [])

  useEffect(() => { engineRef.current?.setMotion(motion === 'full' ? 'full' : 'still') }, [motion])
  useEffect(() => {
    world.allow({ flash, shake })
    engineRef.current?.setSway(shake)
    engineRef.current?.setBlink(flash)
  }, [flash, shake])
  useEffect(() => { engineRef.current?.shade(dim) }, [dim])
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    let current = true
    engine.go(placeOf(id), { from: world.takeOrigin(), ad })
      .then(() => { if (current) setLive(true) })
      .catch(() => { if (current) setLive(false) })
    return () => { current = false }
  }, [id, ad])

  return (
    <div className="kv-world" data-live={live || undefined} data-place={id} aria-hidden="true">
      {/*
        電線が塔の画面の手前を渡る景色は、重ねる画面（PlainVision）と切り取りをそろえる。そろえないと、画面の縁で電線が段になる。
        光を計算できている間は、絵は canvas の下に隠れているので、舞台の大きさのまま（データ管理画面の「表示域外」の検査に掛けない）。
      */}
      <img
        className="kv-world__plain" src={place.art} alt="" draggable={false}
        style={{
          ...(!live && place.wires ? artRect(place, stage) : { objectPosition: `${place.focus[0] * 100}% ${place.focus[1] * 100}%` }),
          filter: dim > 0 ? `brightness(${1 - dim})` : undefined,
        }}
      />
      {!live && place.screen && <PlainVision place={place} screen={place.screen} ad={ad} dim={dim} />}
      <canvas ref={canvasRef} className="kv-world__light" />
    </div>
  )
}
