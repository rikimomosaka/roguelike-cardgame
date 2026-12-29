// src/Client/src/v2/run/CardDeal.tsx
// カードの報酬。カードパックを開けると、札が裏向きに配られ、自分で 1 枚ずつめくる。全部表になってから、1 枚を選べる。
// 袋は、押すと開く。横になぞれば、指の所まで裂ける。裏の札も、押すか、なぞればめくれる。なぞりは、近くの何も無い所から始めてもよい。
// 袋が閉じている間だけ、袋の右に「パック開封」を出す（押すと、袋を開けて、札をまとめて表にする）。開け方の案内文は置かない。
// 進行（段階・拍）は packTable.ts、長さと光り方の割合は packShow.ts、なぞりの決まりは swipe.ts。引き直した時は、key を替えて作り直す（新しいパックになる）。
// エピック以上の札は、めくる時に横を向いて短く止まり、光をためてから開く。中にエピック以上がある袋は、開ける前から、確率で気配が立つ（先バレ）。
import {
  useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type MouseEvent, type ReactNode, type RefObject,
} from 'react'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { usePresentationSettings } from '../../presentation'
import { cardBack } from '../../presentation/assets'
import { startGrip, toStage } from '../battle/grip'
import { Cry } from '../fx/Cry'
import { GLOW } from '../fx/glow'
import { cardLuck, cheer, LUCK_CUE } from '../fx/luck'
import { AURA_PAD, paintBlade, paintOmen } from '../fx/omenPaint'
import { packTone, PLAIN_PACK, type PackDesign } from '../fx/packFinish'
import { PACK } from '../fx/packPaint'
import { PaintLoop, type Painter } from '../fx/PaintLoop'
import type { PixelFx, Point } from '../fx/pixelFx'
import { Rays } from '../fx/Rays'
import { CardPick } from '../ui/CardFace'
import { themeOf } from '../ui/heroThemes'
import { useKvSound } from '../ui/kvHooks'
import { stageRect, type StageRect } from '../ui/stageRect'
import { stageNow, useStageSize } from '../ui/useStageSize'
import { world } from '../world/world'
import { CardPack } from './CardPack'
import { packDesignName } from './packDesign'
import { dealBeats, EDGE_MS, omenOf, packTellOf, SPOT_MS } from './packShow'
import { PackTable } from './packTable'
import { rewardFan } from './runLogic'
import { canStart, passOn, sideways, SWIPE, type Pass } from './swipe'

type Props = {
  /** 候補のカード ID を「|」でつないだ物（同じ候補なら、受け取りの返事が来ても配り直さない）。 */
  hand: string
  /** この候補を覚えておく名前。 */
  showKey: string
  /** 袋に刷る主人公。 */
  characterId: string
  /** 袋の種類（中身と仕上げ）。省くと、いつもの主人公の袋。 */
  design?: PackDesign
  picked: string | null
  busy: boolean
  fxRef: RefObject<PixelFx | null>
  onPick: (cardId: string) => void
  /** 全部表になって、選べるようになった。 */
  onOpen?: () => void
  /** 選べるようになってから、札の下に出すボタン。 */
  children: ReactNode
  /** いつも出すボタン（「まとめて受け取る」）。袋が閉じている間は「パック開封」のすぐ下、開けた後は、札の下の段の右の端。 */
  side?: ReactNode
}

/** 気配と光の 1 ドット（舞台の px）。 */
const DOT = 3
/** 袋の気配の 1 ドット（舞台の px。袋の絵の 2 ドット分）と、袋の端から内側へ入れておく分（袋がゆれても、袋との間にすき間が空かない）。 */
const TELL_DOT = 4
const TELL_INSET = 1
/** 押した所から裂ききるまでに、これだけは引く（袋の幅に対して）。 */
const PULL_MIN = 0.55
/** 名乗りの字の、半分の幅（よさごと）。窓の外や、隣の窓の上へ出ないように、内側へ寄せる。 */
const CRY_HALF = [0, 60, 92, 172] as const

const slotsOf = (fan: Element | null) => [...fan?.querySelectorAll('.kv-deal') ?? []]
const middleOf = ({ left, top, width, height }: StageRect): Point => ({ x: left + width / 2, y: top + height / 2 })

/** 裏のうちから、札のまわりに立つ気配（w × h = 札の大きさ。ドット）。 */
function Aura({ w, h, still }: { w: number; h: number; still: boolean }) {
  const paint = useCallback<Painter>((field, _t, ms) => paintOmen(field, { w, h, ms }), [h, w])
  return (
    <PaintLoop className="kv-deal__aura" width={w + AURA_PAD * 2} height={h + AURA_PAD * 2} dot={DOT} ms={Infinity} paint={paint} still={still}
      style={{ left: -AURA_PAD * DOT, top: -AURA_PAD * DOT }} />
  )
}

/** 閉じた袋のまわりに立つ気配（先バレ）。袋の絵とは別の層で、袋の後ろに置く（袋のドットは変えない）。w × h = 袋の大きさ（舞台の px）。 */
function PackAura({ w, h, still }: { w: number; h: number; still: boolean }) {
  const [cols, rows] = [Math.round(w / TELL_DOT) - TELL_INSET * 2, Math.round(h / TELL_DOT) - TELL_INSET * 2]
  const paint = useCallback<Painter>((field, _t, ms) => paintOmen(field, { w: cols, h: rows, ms }), [cols, rows])
  return (
    <PaintLoop className="kv-pack__aura" width={cols + AURA_PAD * 2} height={rows + AURA_PAD * 2} dot={TELL_DOT} ms={Infinity} paint={paint} still={still}
      style={{ left: (TELL_INSET - AURA_PAD) * TELL_DOT, top: (TELL_INSET - AURA_PAD) * TELL_DOT }} />
  )
}

/** 横を向いて止まった札から、あふれる光。 */
function Blade({ h, ms, grand }: { h: number; ms: number; grand: boolean }) {
  const paint = useCallback<Painter>((field, t) => paintBlade(field, { t, h, grand }), [grand, h])
  return <PaintLoop className="kv-deal__blade" width={90} height={h + 38} dot={DOT} ms={ms} paint={paint} />
}

export function CardDeal({ hand, showKey, characterId, design = PLAIN_PACK, picked, busy, fxRef, onPick, onOpen, children, side }: Props) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const { catalog } = useCardCatalog()
  const sound = useKvSound()
  const size = useStageSize()
  const fanRef = useRef<HTMLDivElement>(null)
  const packRef = useRef<HTMLButtonElement>(null)
  const cards = useMemo(() => hand.split('|'), [hand])
  const lucks = useMemo(() => cards.map(id => cardLuck(catalog?.[id]?.rarity)), [cards, catalog])
  const omens = useMemo(() => lucks.map((luck, index) => omenOf(luck, `${showKey}#${index}`)), [lucks, showKey])
  // 袋の先バレは、袋ごとに 1 回だけ決める（図鑑が届くまでは、よさが分からないので、光らない）。
  const tell = useMemo(() => packTellOf(lucks, showKey), [lucks, showKey])
  const [table] = useState(() => new PackTable(showKey, cards.length, motion))
  const { stage, faces, held, waits, cry, spot } = useSyncExternalStore(table.subscribe, table.getSnapshot)
  const [cryShift, setCryShift] = useState(0)
  const open = stage === 'open'
  const packed = stage === 'sealed' || stage === 'tearing'
  // 左の窓（ふだんは 420px、小さい画面では styles/compact.css で 480px）の残りを使って、押さなくても読める大きさにする。
  const fan = size.compact ? rewardFan(cards.length, size.width - 590, 2) : rewardFan(cards.length, size.width - 520)
  const [w, h] = [Math.round(112 * fan.scale / DOT), Math.round(156.8 * fan.scale / DOT)]
  const packDot = size.compact ? 2.1 : 2

  useEffect(() => {
    table.attach()
    return () => table.detach()
  }, [table])
  useEffect(() => { if (open) onOpen?.() }, [onOpen, open])

  // 進行に合わせて付ける、絵と音。
  useEffect(() => {
    const tone = packTone(themeOf(characterId), design)
    const packRect = () => packRef.current && stageRect(packRef.current)
    table.configure({
      lucks, omens, motion,
      cues: {
        ripped: (p, side) => {
          sound.se('tear', { volume: 0.55 + p * 0.45, lift: p * 9 })
          const rect = packRect()
          if (!rect || motion !== 'full') return
          const tip = { x: rect.left + rect.width * (side === 'left' ? p : 1 - p), y: rect.top + PACK.seam * packDot }
          fxRef.current?.sparks(tip, { tone, count: 5, spread: 2, speed: 190, gravity: 460, life: 320 })
        },
        opened: () => {
          sound.se('unseal')
          const rect = packRect()
          if (!rect || motion !== 'full') return
          const mouth = { x: rect.left + rect.width / 2, y: rect.top + PACK.seam * packDot }
          fxRef.current?.bloom(mouth, { tone, radius: 130, life: 420 })
          fxRef.current?.sparks(mouth, { tone, count: 26, spread: 2.2, speed: 380, gravity: 420, spreadX: rect.width * 0.4, size: 3, life: 620 })
          world.flash(mouth, GLOW[tone], { power: 1.8, life: 640, r: 260 })
          // 立っていた気配は、開いた時に散る。
          if (tell === 'aura') fxRef.current?.sparks(middleOf(rect), { tone: 'violet', count: 22, speed: 300, gravity: 240, spreadX: rect.width * 0.5, spreadY: rect.height * 0.45, size: 3, life: 600 })
        },
        dealt: () => sound.se('draw', { volume: 0.5 }),
        flipped: () => sound.se('flip'),
        // よい札だと分かる音と暗さは、エピックでもレジェンダリーでも同じにする。裏のうちに何も無かった札は、短く止まるだけなので、音も控えめ。
        // 何枚かが重なって止まった時は、音を重ねない（最初の 1 枚の分だけ）。
        gathering: (index, ms, alone) => {
          if (alone) sound.se('omen', { volume: omens[index] === 'plain' ? 0.55 : 1 })
          world.hush(0.46, ms + 80)
        },
        shown: (index) => {
          const luck = lucks[index]
          sound.se(LUCK_CUE[luck], { volume: luck === 0 ? 0.5 : 0.8 })
          if (luck === 3) sound.se('jackpot')
          if (luck >= 2) world.hush(0.3, SPOT_MS)
          const slot = slotsOf(fanRef.current)[index]
          if (!slot) return
          const rect = stageRect(slot)
          const at = middleOf(rect)
          const room = stageRect(slot.closest('.kv-reward__cards') ?? slot)
          setCryShift(Math.max(room.left + CRY_HALF[luck], Math.min(room.left + room.width - CRY_HALF[luck], at.x)) - at.x)
          cheer(fxRef.current, at, luck, { motion, size: rect.width * 0.6 })
        },
      },
    })
  })

  // キーで進めている時は、次に押す物へ移す。
  const byKey = useRef(false)
  useEffect(() => {
    if (!byKey.current || (stage !== 'backs' && stage !== 'open')) return
    const next = fanRef.current?.querySelector<HTMLElement>(stage === 'open' ? '.kv-pick' : '.kv-deal[data-face="back"] > .kv-deal__back')
    next?.focus({ preventScroll: true })
    if (stage === 'open') byKey.current = false
  }, [faces, stage])

  // 全部表になった時、カーソルの下にあった札の説明は、カーソルが動くまで出さない（続けて押していた人の、隣の札を隠さない）。
  const [awake, setAwake] = useState(open)
  useEffect(() => {
    if (!open || awake) return
    const wake = () => setAwake(true)
    const kinds = ['pointermove', 'pointerdown', 'keydown'] as const
    kinds.forEach(kind => window.addEventListener(kind, wake))
    return () => kinds.forEach(kind => window.removeEventListener(kind, wake))
  }, [awake, open])

  /** なぞっている指を追うのをやめる関数と、なぞったか（離した後の click を、押したことにしない）。 */
  const letGo = useRef<() => void>(() => undefined)
  const swiped = useRef(false)
  useEffect(() => () => letGo.current(), [])

  // なぞりは、報酬の場面の、的の近くならどこから始めてもよい（窓の外の余白も。ほかのボタンの上からは、始めない。別に開いた窓は、この場面の外にある）。
  useEffect(() => {
    const fan = fanRef.current
    const field = fan?.closest<HTMLElement>('.kv-scene')
    if (!fan || !field) return
    const onPointerDown = (event: PointerEvent) => {
      swiped.current = false
      const { stage: now } = table.getSnapshot()
      const sealed = now === 'sealed'
      const { target } = event
      if (!(sealed || now === 'backs') || !event.isPrimary || event.button !== 0 || !(target instanceof Element)) return
      const goalsNow = () => sealed ? [...fan.querySelectorAll('.kv-pack')] : slotsOf(fan)
      const pressed = goalsNow().findIndex(goal => goal.contains(target))
      if (pressed < 0 && target.closest('button')) return
      const start = toStage(event, fan, stageNow())
      if (!goalsNow().some(goal => canStart(stageRect(goal), start))) return
      const born = performance.now()
      const passes: (Pass | undefined)[] = []
      let last = start
      /** 今の所までの線を、的ごとに足す。 */
      const follow = (at: Point): StageRect[] => {
        const rects = goalsNow().map(stageRect)
        rects.forEach((rect, index) => { passes[index] = passOn(passes[index], rect, last, at) })
        last = at
        return rects
      }
      /** 袋を、指の所まで裂く。左から引けば左の端から、右から引けば右の端から裂ける。 */
      const cut = (at: Point): boolean => {
        const [rect] = follow(at)
        const [pass] = passes
        if (!rect) return false
        if (!pass) return true
        const side = pass.at >= pass.enter ? 'left' : 'right'
        const reach = Math.max(rect.width * PULL_MIN, side === 'left' ? rect.left + rect.width - pass.enter : pass.enter - rect.left)
        return table.pull(sideways(start, at) ? Math.abs(pass.at - pass.enter) / reach : 0, side)
      }
      /** 袋を開けるだけの長さを、横に引いたか。 */
      const enough = (at: Point): boolean => {
        const [pass] = passes
        const [pack] = goalsNow()
        if (!pass || !pack || !sideways(start, at)) return false
        const part = Math.abs(pass.at - pass.enter) / stageRect(pack).width
        return part >= SWIPE.pass || (pressed >= 0 && part >= SWIPE.flick.pass && performance.now() - born < SWIPE.flick.ms)
      }
      /** 上を通り抜けた裏の札を、通った順にめくる（指を置いた札は、払い始めた時に）。 */
      const turnOver = (at: Point): boolean => {
        const { x } = last
        const rects = follow(at)
        if (!sideways(start, at)) return true
        rects.map((rect, index) => ({ rect, index, pass: passes[index] }))
          .filter(({ rect, index, pass }) => index === pressed || (pass && pass.far - pass.near >= rect.width * SWIPE.pass))
          .sort((a, b) => Math.abs(middleOf(a.rect).x - x) - Math.abs(middleOf(b.rect).x - x))
          .forEach(({ index }) => table.sweep(index))
        return true
      }
      const trace = sealed ? cut : turnOver
      letGo.current()
      letGo.current = startGrip(event, () => fan, stageNow, {
        from: SWIPE.from,
        alone: true,
        onMove: (at) => {
          swiped.current = true
          return trace(at)
        },
        onDrop: (at) => {
          // 離した所までの線も数える（速く払うと、動いた知らせが来ないまま離れる）。
          if (trace(at) && sealed) table.letGo(enough(at))
        },
        onEnd: (_held, cancelled) => { if (sealed && cancelled) table.mend() },
      })
    }
    field.addEventListener('pointerdown', onPointerDown)
    return () => field.removeEventListener('pointerdown', onPointerDown)
  }, [table])

  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    const keyed = event.detail === 0
    const dragged = swiped.current && !keyed
    swiped.current = false
    if (open && !dragged) return
    event.stopPropagation()
    const target = event.target
    if (dragged || !(target instanceof Element) || (stage === 'sealed' && !target.closest('.kv-pack'))) return
    byKey.current = keyed
    const slot = target.closest('.kv-deal')
    table.press(slot ? slotsOf(fanRef.current).indexOf(slot) : null)
  }

  return (
    <>
      <div ref={fanRef} className="kv-reward__fan" data-stage={stage} data-open={open ? 'true' : undefined} data-spot={spot === null ? undefined : 'true'}
        style={{ gap: fan.gap, '--kv-deal-step': `${dealBeats(cards.length, motion).step}ms` } as CSSProperties}
        onClickCapture={onClickCapture}>
        {cards.map((cardId, index) => {
          const face = faces[index]
          const luck = lucks[index]
          const hidden = face === 'back' && !packed ? undefined : true
          return (
            <div key={`${cardId}:${index}`} className="kv-deal" data-face={face} data-luck={luck} data-held={held.includes(index) ? 'true' : undefined} data-star={spot === index ? 'true' : undefined}
              style={{ '--kv-i': index, '--kv-from': `${((cards.length - 1) / 2 - index) * (112 * fan.scale + fan.gap)}px` } as CSSProperties}>
              {face === 'face' && luck === 3 && <Rays luck={luck} radius={200} className="kv-deal__rays" />}
              {face === 'back' && stage === 'backs' && omens[index] === 'aura' && <Aura w={w} h={h} still={motion !== 'full'} />}
              <div className="kv-deal__front" aria-hidden={face === 'face' ? undefined : true}>
                <CardPick cardId={cardId} scale={fan.scale} pressed={picked === cardId} disabled={busy || !open} quiet={!awake} onPick={() => onPick(cardId)} />
              </div>
              <button type="button" className="kv-deal__back" tabIndex={hidden ? -1 : 0} aria-hidden={hidden} aria-label={`裏向きのカードをめくる（${index + 1}枚目）`}>
                <img src={cardBack()} alt="" draggable={false} />
              </button>
              {face === 'hold' && <Blade h={h} ms={EDGE_MS + waits[index]} grand={luck === 3} />}
              {cry === index && <Cry luck={luck} brief className="kv-deal__cry" style={{ left: `calc(50% + ${cryShift}px)` }} />}
            </div>
          )
        })}
        {(packed || stage === 'dealing') && (
          <button ref={packRef} type="button" className="kv-pack" data-design={packDesignName(design)} data-tell={tell === 'aura' ? 'aura' : undefined}
            aria-label="カードパックを開ける" aria-hidden={packed ? undefined : true}
            style={{ width: PACK.w * packDot, height: PACK.h * packDot }}>
            {packed && tell === 'aura' && <PackAura w={PACK.w * packDot} h={PACK.h * packDot} still={motion !== 'full'} />}
            <CardPack characterId={characterId} design={design} count={cards.length} dot={packDot} tearAt={table.tearAt} opened={!packed} />
          </button>
        )}
      </div>
      {/* 袋が閉じている間は、袋がこの段まで下りてくる（案内文があった分）。ボタンは、袋の右に縦に並べる。 */}
      <div className="kv-reward__take" data-stage={packed ? 'sealed' : open ? 'open' : 'backs'} style={{ '--kv-pack-w': `${PACK.w * packDot}px` } as CSSProperties}>
        {packed ? (
          <div className="kv-reward__side">
            <button type="button" className="kv-btn" onClick={() => table.finish()}>パック開封</button>
            {side}
          </div>
        ) : (
          <>
            {open ? children : <p className="kv-reward__guide">裏向きのカードを押すか、上をなぞって、表にしてください。</p>}
            {side}
          </>
        )}
      </div>
    </>
  )
}
