// src/Client/src/v2/run/Chest.tsx
// 宝箱。押すと、中から押されるように跳ね、すき間の光が 銀 → 水晶 → 紫 → 金 と上がっていき（中の物がよいほど長い）、
// 一瞬静まってから、ふたが開いて金貨が噴き上がり、レリックが光の筋の中へ浮かぶ。途中でもう一度押すと、すぐに開く。
// 開く直前だけ、まわりの灯りが弱まり、開いた瞬間に、中の物の色が近い壁から遠い壁へ広がる。
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { ChestDesign } from '../../presentation/actScenery'
import { usePresentationSettings } from '../../presentation'
import { kyoshokuChest, relicIcon } from '../../presentation/assets'
import { CHEST, chestBeats, chestIdle, chestPose, paintChest, type ChestPose } from '../fx/chestPaint'
import { Cry } from '../fx/Cry'
import { GLOW } from '../fx/glow'
import { cheer, LUCK_CUE, LUCK_TONE, type Luck } from '../fx/luck'
import type { PixelFx } from '../fx/pixelFx'
import { readPicture } from '../fx/pixels'
import { Rays } from '../fx/Rays'
import { useKvSound } from '../ui/kvHooks'
import { stageRect } from '../ui/stageRect'
import { useTimers } from '../ui/useTimers'
import { Ground } from '../world/Ground'
import { world } from '../world/world'

const DOT = 4
const FRAME_MS = 1000 / 30
/** 開いている間、中の光が景色を照らし続ける間隔。 */
const GLOW_MS = 1100
/** 開く直前に、まわりの灯りが弱まっている長さ（もともと静まっている間なので、開くまでの長さは変わらない）。 */
const HUSH_MS = 140
/** 中の物の色が届く壁（箱の口からの距離）。近い所から順に、よい物ほど遠くまで照らす。 */
const WALLS = [{ dx: -360, dy: -160 }, { dx: 430, dy: -120 }, { dx: 760, dy: -60 }] as const
const WALL_MS = { first: 90, step: 70 } as const

type Phase = 'idle' | 'opening' | 'open'

type Props = {
  design?: ChestDesign
  luck: Luck
  gold: number
  /** 中のレリック。受け取ったら null（箱は開いたまま残る）。 */
  relicId: string | null
  /** 開けた後に開き直した時は、開いた所から。 */
  opened: boolean
  fxRef: RefObject<PixelFx | null>
  onOpened: () => void
}

export function Chest({ design, luck, gold, relicId, opened, fxRef, onOpened }: Props) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const sound = useKvSound()
  const timers = useTimers()
  const [phase, setPhase] = useState<Phase>(opened ? 'open' : 'idle')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  /** 開け始めた時刻。 */
  const born = useRef(0)
  /** 中にレリックが無い（受け取った後も）。金貨の照り返しだけが、弱く残る。 */
  const spent = relicId === null

  // 虚飾の箱だけは外装を一枚絵から読む。読めなければ共通の基本形で開けられる。
  const [shell, setShell] = useState<Uint32Array | null>()
  useEffect(() => {
    if (design !== 'kyoshoku') return
    void readPicture(kyoshokuChest, CHEST.width, CHEST.height).then(pic => setShell(pic.pixels), () => setShell(null))
  }, [design])

  // 箱の絵。
  useEffect(() => {
    if (design === 'kyoshoku' && shell === undefined) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(CHEST.width, CHEST.height)
    const field = { width: CHEST.width, height: CHEST.height, out: new Uint32Array(image.data.buffer) }
    const show = (pose: ChestPose) => {
      field.out.fill(0)
      paintChest(field, pose, design, shell)
      ctx.putImageData(image, 0, 0)
    }
    const wide: ChestPose = { ...chestPose(Number.MAX_SAFE_INTEGER, luck), ...(spent ? { tone: 'gold', leak: 0.36 } : {}) }
    if (motion !== 'full') {
      show(phase === 'open' ? wide : chestIdle(0))
      return
    }
    const start = performance.now()
    let frame = 0
    let last = -1
    const step = (now: number) => {
      const tick = Math.floor(now / FRAME_MS)
      if (tick !== last) {
        last = tick
        show(phase === 'idle' ? chestIdle(now - start)
          : phase === 'opening' ? chestPose(Math.max(0, now - born.current), luck)
            // 開いた後は、中の光だけがゆらぐ。
            : { ...wide, leak: wide.leak * (0.82 + Math.sin(now / 260) * 0.18) })
      }
      frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [design, shell, luck, motion, phase, spent])

  /** 箱の口と床の、舞台の上での位置。 */
  const mouth = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0, floor: 0 }
    const { left, top } = stageRect(canvas)
    return { x: left + CHEST.footX * DOT, y: top + (CHEST.footY - 36) * DOT, floor: top + CHEST.footY * DOT }
  }, [])

  // 開いている間は、中の光が、まわりの景色を照らし続ける。
  const lit = phase === 'open' && motion !== 'off' && relicId !== null
  useEffect(() => {
    if (!lit) return
    const shine = () => {
      const at = mouth()
      world.flash({ x: at.x, y: at.y - 120 }, GLOW[LUCK_TONE[luck]], { power: 1.6 + luck * 0.3, life: 2600, r: 340 + luck * 90, paint: 0.5 })
    }
    shine()
    if (motion !== 'full') return
    const timer = window.setInterval(shine, GLOW_MS)
    return () => window.clearInterval(timer)
  }, [lit, luck, motion, mouth])

  function finish() {
    setPhase('open')
    onOpened()
  }

  /** ふたが開く瞬間。ふつうの物は短い音だけ。エピックは専用の音、いちばんよい物は大当たりの音。 */
  function burst() {
    const fx = fxRef.current
    const at = mouth()
    sound.se('chestOpen', { volume: 0.7 + Math.min(2, luck) * 0.15 })
    if (gold > 0) sound.se('coins', { volume: 0.8 })
    if (luck === 2) sound.se('prize')
    if (luck === 3) sound.se('jackpot')
    const glow = GLOW[LUCK_TONE[luck]]
    world.hush(0, 0)
    world.flash(at, glow, { power: 3 + luck * 0.6, life: 1500, r: 620 + luck * 110, paint: 0.6 })
    WALLS.slice(0, luck + 1).forEach(({ dx, dy }, i) => {
      timers.after(WALL_MS.first + i * WALL_MS.step, () => world.flash({ x: at.x + dx, y: at.y + dy }, glow, { power: 1 + luck * 0.7, life: 1500 + luck * 200, r: 420 + luck * 70, paint: 0.8 }))
    })
    if (!fx) return
    fx.pillar({ x: at.x, y: at.y + 14 }, { tone: LUCK_TONE[luck], width: 170 + luck * 30, height: 460, life: 900 + luck * 160 })
    fx.coins(at, { count: Math.min(60, 14 + Math.round(gold / 20)), floor: at.floor, speed: 720 + luck * 60 })
    cheer(fx, { x: at.x, y: at.y - 40 }, luck, { motion, size: 130 })
    world.shake(2.5 + luck * 1.5, 320 + luck * 60)
  }

  /** from（開け始めてからの時間）から後の拍を並べる。 */
  function play(from: number) {
    timers.clear()
    born.current = performance.now() - from
    const beats = chestBeats(luck)
    const later = (at: number, run: () => void) => { if (at >= from) timers.after(at - from, run) }
    beats.steps.forEach((at, i) => later(at, () => {
      const fx = fxRef.current
      const spot = mouth()
      const tone = LUCK_TONE[i]
      sound.se('chest', { volume: 0.7 + i * 0.1 })
      if (i > 0) sound.se(LUCK_CUE[i], { volume: 0.7 })
      world.flash(spot, GLOW[tone], { power: 1.2 + i * 0.6, life: 460, r: 180 + i * 70 })
      world.shake(0.8 + i * 0.9, 200)
      fx?.ring({ x: spot.x, y: spot.floor }, { tone, from: 90, radius: 190 + i * 40, flat: 0.22, thick: 3 + i, life: 420, delay: 150 })
      if (i > 0) fx?.sparks({ x: spot.x, y: spot.y + 8 }, { tone, count: 12 + i * 10, speed: 280 + i * 60, spreadX: 110, spread: 2.6, life: 620 })
    }))
    later(beats.open - HUSH_MS, () => world.hush(0.6, HUSH_MS))
    later(beats.open, burst)
    later(beats.shown, finish)
  }

  function press() {
    if (phase === 'open') return
    if (motion !== 'full') {
      sound.se('chestOpen')
      finish()
      return
    }
    const { hold } = chestBeats(luck)
    if (phase === 'idle') {
      setPhase('opening')
      play(0)
    } else if (performance.now() - born.current < hold) play(hold)
  }

  return (
    <Ground>
      <button type="button" className="kv-chest" data-phase={phase} data-kv-sound="off" onClick={press} disabled={phase === 'open'} aria-label={phase === 'open' ? '開いた宝箱' : '宝箱を開ける'}>
        <canvas ref={canvasRef} width={CHEST.width} height={CHEST.height} style={{ width: CHEST.width * DOT, height: CHEST.height * DOT }} aria-hidden="true" />
        {phase === 'idle' && <span className="kv-btn kv-btn--gold kv-btn--large kv-chest__call" aria-hidden="true">宝箱を開ける</span>}
      </button>
      {phase === 'open' && relicId && (
        <span className="kv-chest__prize" data-calm={opened || motion !== 'full' ? 'true' : undefined} aria-hidden="true">
          <Rays luck={luck} radius={186 + luck * 22} />
          <img src={relicIcon(relicId)} alt="" draggable={false} width={128} height={128} />
          <Cry luck={luck} className="kv-chest__cry" />
        </span>
      )}
    </Ground>
  )
}
