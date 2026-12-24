// src/Client/src/v2/battle/PackShelf.tsx
// バックパック（左下、エナジーの上）と、その隣に並ぶ収納済みの品。
// 押すと使う（カードは窓を開く）。つかんで動かすと、窓を開かずにそのまま使える: 相手の上で離すと使い、別の品に重ねると調合し、カードは手札の上で離すと加わる。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { ActorSide, BackpackDto, PackItem } from '../../api/types'
import { CardDesc } from '../../components/CardDesc'
import { cardDisplay } from '../../components/cardDisplay'
import { needsSorting, occupiedCellCount } from '../../components/packLayout'
import { potionTooltipContent } from '../../components/potionTooltip'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { useCardCatalog, usePotionCatalog } from '../../hooks/useCardCatalog'
import { potionIcon, relicIcon } from '../../presentation/assets'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { toHandCardDemo } from '../../screens/battleScreen/dtoAdapter'
import { CardNote } from '../ui/CardFace'
import { useCardNote } from '../ui/cardNote'
import { zoomFor } from '../ui/cardText'
import { useStageSize } from '../ui/useStageSize'
import { AimLine } from './AimLine'
import { BattleCard } from './BattleCard'
import { counterpart } from './battleModel'
import { HeldNote } from './HeldNote'
import { dockSide, type DockSide } from './dock'
import { inStage, startGrip } from './grip'
import type { HandGuest } from './Hand'
import { metricsOf, type Point, type Pose, type Size } from './layout'
import { mixPartners, packDropAt, packRow, type PackDrop, type PackSlot, type Recipe } from './packRow'

/** つかんでいる品が、今狙っている側と、その上にいる相手。 */
export type PackTarget = { side: ActorSide; hot: string | null }

type Props = {
  bag: BackpackDto
  uses: Record<string, number>
  energy: number
  stage: Size
  /** 自分の番ではない・READY の後など、使えない理由。 */
  locked: string | null
  /** 押して、相手を選んでいる品。 */
  activeId: number | null
  /** 投げて、今飛んでいる品。 */
  flying: ReadonlySet<number>
  onOpen: (initialId?: number) => void
  onUse: (item: PackItem) => void
  /** つかみ始める時に 1 度だけ聞く。false なら、つかませない。 */
  mayGrab: (item: PackItem) => boolean
  actorAt: (at: Point, side: ActorSide | null) => string | null
  onAim: (aim: PackTarget | null) => void
  /** カードをつかんでいる間、手札に席を空けてもらう。 */
  onGuest: (guest: HandGuest | null) => void
  /** 離した。受け付けたら true（品は、しまってある所から消えるまで、離した所に残る）。 */
  onDrop: (item: PackItem, drop: PackDrop, from: Pose) => boolean
}

/** つかんでいる品。settled = 受け付けて、返事を待っている。back = 元の場所へ戻っている。dock = 指でつかんでいる時、説明を出す側。 */
type Held = { item: PackItem; at: Point; drop: PackDrop | null; stage: 'drag' | 'settled' | 'back'; dock: DockSide | null }

const SORT_FIRST = '外の品を片付けてください'
const SETTLE_MS = 900
const BACK_MS = 170
/** しまってあるカードの、つかんで動かしている時の大きさ（手札の上では、手札と同じくらいに広がる）。 */
const CARD_SCALE = 0.62
const CARD_OVER_HAND = 0.92
const slotStyle = ({ x, y }: Point): CSSProperties => ({ left: x, top: y })

function storedCard(item: PackItem, bag: BackpackDto, catalog: ReturnType<typeof useCardCatalog>['catalog'], energy: number): HandCardDemo {
  const runtime = bag.cards?.[item.id]
  if (runtime) return toHandCardDemo(runtime, catalog, energy)
  const display = cardDisplay(item.definitionId, catalog, undefined, item.card ?? undefined)
  return { ...display, cardId: item.definitionId, upgraded: item.card?.upgraded, cost: display.cost ?? 'X', desc: display.description ?? '' }
}

// ---------------------------------------------------------------- 1 つの品

type CellProps = {
  slot: PackSlot
  reason: string | null
  active: boolean
  /** つかんでいる・飛んでいる間は、場所だけを残す。 */
  away: boolean
  /** つかんでいる品と調合できる。 */
  partner: boolean
  hot: 'mix' | 'refused' | null
  /** 誰かをつかんでいる間は、説明を出さない。 */
  quiet: boolean
  onPress: (event: ReactPointerEvent, item: PackItem) => void
  onPick: (event: { detail: number }, item: PackItem) => void
}

const cellMarks = ({ away, partner, hot, reason }: CellProps) => ({
  'data-away': away ? 'true' : undefined, 'data-partner': partner ? 'true' : undefined, 'data-hot': hot ?? undefined, 'aria-disabled': reason ? true : undefined,
})

function PotionCell(props: CellProps & { used: number }) {
  const { slot, reason, active, away, quiet, onPress, onPick, used } = props
  const { item } = slot
  const { catalog } = usePotionCatalog()
  const name = catalog?.[item.definitionId]?.name ?? item.definitionId
  // 対象を選んでいる間は、説明を出さない（狙いの線と案内が隠れる）。
  const tip = useTooltipTarget(useMemo<TooltipContent | null>(() => {
    if (active || quiet || away) return null
    const content = potionTooltipContent(item.definitionId, catalog, used, item.brewed)
    return content && reason ? { ...content, statusLine: `(${reason})` } : content
  }, [active, away, catalog, item.brewed, item.definitionId, quiet, reason, used]))
  return (
    <button type="button" className="kv-packcell kv-vial" {...tip} {...cellMarks(props)} style={slotStyle(slot)} data-potion-id={item.definitionId} data-item-id={item.id}
      aria-label={`${name}を使う`} aria-pressed={active} onPointerDown={event => onPress(event, item)} onClick={event => onPick(event, item)}>
      <img src={potionIcon(item.definitionId)} alt="" draggable={false} width={32} height={32} />
      {item.brewed && <i className="kv-gem" data-tone="leaf" aria-hidden="true" />}
    </button>
  )
}

function CardCell(props: CellProps & { demo: HandCardDemo }) {
  const { slot, active, away, quiet, onPress, onPick, demo } = props
  const { item } = slot
  const { catalog } = useCardCatalog()
  const { compact } = useStageSize()
  const { anchor, flipped, compare, close, handlers } = useCardNote()
  // 長押しで読んだまま動かしたら、読むのは終わり。
  if (anchor && (away || quiet)) close()
  const shown = flipped ? counterpart(demo, catalog?.[demo.cardId ?? '']) : demo
  return (
    <button type="button" className="kv-packcell kv-packcard" {...handlers} {...cellMarks(props)} style={slotStyle(slot)} data-card-id={item.definitionId} data-item-id={item.id}
      aria-label={`${demo.name}を見る`} aria-pressed={active}
      onPointerDown={event => { handlers.onPointerDown(event); onPress(event, item) }} onClick={event => onPick(event, item)}>
      <span className="kv-cardslot" style={{ '--kv-card-scale': 0.25 } as CSSProperties}><BattleCard demo={demo} detailsDisabled ariaHidden /></span>
      {anchor && !quiet && !away && (
        <CardNote anchor={anchor} name={shown.name} text={(shown.upgraded ? shown.upgradedDescription : shown.description) ?? shown.desc} breakdown
          compare={demo.upgradedDescription ? compare : null} upgraded={demo.upgraded}
          zoom={<div className="kv-cardslot" style={{ '--kv-card-scale': zoomFor(0, compact) } as CSSProperties}><BattleCard demo={shown} detailsDisabled /></div>} />
      )}
    </button>
  )
}

// ---------------------------------------------------------------- つかんでいる間の案内

function RecipeResult({ recipe }: { recipe: Recipe }) {
  const { catalog } = usePotionCatalog()
  if (recipe.draw) return <b>ポーションを2本抽選</b>
  if (!recipe.resultId) return null
  return <b><img src={potionIcon(recipe.resultId)} alt="" draggable={false} width={32} height={32} />{catalog?.[recipe.resultId]?.name ?? recipe.resultId}{recipe.copy && 'を複製'}</b>
}

/** 今離すと何が起きるか（上の案内）。 */
function guideOf(item: PackItem, bag: BackpackDto, reason: string | null): ReactNode {
  if (reason) return <em>{reason}</em>
  if (item.card) return '手札の上で離すと加わります。'
  const side = bag.targets?.[item.id] ?? null
  return side ? `${side === 'Enemy' ? '敵' : '味方'}の上で離すと使います。` : '上へ動かして離すと使います。'
}

// ---------------------------------------------------------------- 列

export function PackShelf({ bag, uses, energy, stage, locked, activeId, flying, onOpen, onUse, mayGrab, actorAt, onAim, onGuest, onDrop }: Props) {
  const { catalog: cards, names } = useCardCatalog()
  const { catalog: potions } = usePotionCatalog()
  const [held, setHeld] = useState<Held | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const release = useRef<(() => void) | null>(null)
  /** つかんで離した直後の click は、押したことにしない。 */
  const swallow = useRef(false)
  const row = useMemo(() => packRow(bag, stage), [bag, stage])
  const sorting = needsSorting(bag)

  const latest = useRef({ bag, stage, locked, mayGrab, actorAt, onAim, onDrop })
  useEffect(() => { latest.current = { bag, stage, locked, mayGrab, actorAt, onAim, onDrop } })
  useEffect(() => () => release.current?.(), [])
  // 受け付けた品は、返事が来なければ元の場所へ戻す。戻る動きは、終わったら片付ける。
  const phase = held?.stage
  useEffect(() => {
    if (phase !== 'settled' && phase !== 'back') return
    const timer = window.setTimeout(() => setHeld(null), phase === 'back' ? BACK_MS : SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  const press = useCallback((event: ReactPointerEvent, item: PackItem) => {
    swallow.current = false
    if (event.button !== 0 || !event.isPrimary) return
    release.current?.()
    const byTouch = event.pointerType !== 'mouse'
    let holding = false
    const dropAt = (at: Point) => {
      const now = latest.current
      return inStage(at, now.stage) ? packDropAt({ item, bag: now.bag, at, stage: now.stage, actorAt: side => now.actorAt(at, side) }) : null
    }
    release.current = startGrip(event, () => root.current, () => latest.current.stage, {
      onMove(at) {
        const now = latest.current
        if (!now.bag.items.some(entry => entry.id === item.id)) return false
        // つかんでいる間に番が終わったら、そこでやめる。
        if (holding ? now.locked !== null : !now.mayGrab(item)) return false
        holding = true
        swallow.current = true
        const drop = dropAt(at)
        const side = item.card ? null : now.bag.targets?.[item.id] ?? null
        // 指の時は、狙う相手のいない側に説明を出す（指が近づいたら、反対側へ移る）。
        const first: DockSide = side ? (side === 'Enemy' ? 'left' : 'right') : at.x < now.stage.width / 2 ? 'right' : 'left'
        setHeld(current => ({ item, at, drop, stage: 'drag', dock: byTouch ? dockSide(current?.stage === 'drag' && current.dock ? current.dock : first, at, now.stage) : null }))
        now.onAim(side && { side, hot: drop?.kind === 'actor' ? drop.actorId : null })
        return true
      },
      onDrop(at) {
        if (!holding) return
        const drop = latest.current.locked === null ? dropAt(at) : null
        const pose: Pose = { ...at, r: 0, s: item.card ? CARD_OVER_HAND : 1 }
        const taken = drop !== null && latest.current.onDrop(item, drop, pose)
        setHeld({ item, at, drop, stage: taken ? 'settled' : 'back', dock: null })
        holding = false
      },
      onEnd(wasHeld) {
        release.current = null
        if (!wasHeld) return
        latest.current.onAim(null)
        // 途中でやめた時も、元の場所へ戻る。
        setHeld(current => current?.stage === 'drag' ? { ...current, stage: 'back' } : current)
      },
    })
  }, [])

  const pick = useCallback((event: { detail: number }, item: PackItem) => {
    if (swallow.current && event.detail > 0) {
      swallow.current = false
      return
    }
    if (item.card) onOpen(item.id)
    else onUse(item)
  }, [onOpen, onUse])

  // 品が無くなった・調合で別の物に替わった・飛び始めたら、つかんでいた絵は消える（数え直しは要らない）。
  const inHand = held && bag.items.some(item => item.id === held.item.id && item.definitionId === held.item.definitionId) && !flying.has(held.item.id) ? held : null
  const dragging = inHand?.stage === 'drag' ? inHand : null
  // 席は、札が手札に着くまで空けておく（描く前に知らせて、札と席が 1 度に並ばないようにする）。
  const guest: HandGuest | null = !inHand?.item.card || inHand.stage === 'back' ? null : inHand.drop?.kind === 'hand' ? 'over' : inHand.stage === 'drag' ? 'near' : null
  useLayoutEffect(() => { onGuest(guest) }, [guest, onGuest])
  const partners = useMemo(() => dragging ? mixPartners(bag, dragging.item.id) : new Set<number>(), [bag, dragging])
  const drop = dragging?.drop ?? null
  const over = drop?.kind === 'mix' || drop?.kind === 'refused' ? row.slots.find(slot => slot.item.id === drop.overId) : undefined
  /** 調合の知らせは、並んでいる品を隠さないように、いちばん上の段より上に出す。上へ積んである時は、重ねた品の横に出す。 */
  const rowTop = Math.min(row.bag.y, ...row.slots.map(slot => slot.y))
  const { step, column } = metricsOf(stage).pack
  const mixAt: CSSProperties = column && over ? { left: Math.max(...row.slots.map(slot => slot.x)) + step * 0.75, top: over.y, transform: 'translateY(-50%)' } : { left: 12, bottom: stage.height - rowTop + 28 }
  const heldCard = dragging?.item.card ? storedCard(dragging.item, bag, cards, energy) : null
  const heldName = dragging && (heldCard?.name ?? potions?.[dragging.item.definitionId]?.name ?? dragging.item.definitionId)
  const guide = dragging && <>{guideOf(dragging.item, bag, bag.restrictions?.[dragging.item.id] ?? null)}{partners.size > 0 && ' 光っている品に重ねると調合できます。'}</>

  const bagTip = useTooltipTarget(useMemo<TooltipContent | null>(() => dragging ? null : ({
    name: 'バックパック', statusLine: `(${occupiedCellCount(bag)}/${bag.width * bag.height}マス)`,
    desc: '押すと中を開く。隣に並ぶ品は、押すか、つかんで動かして使える。\n別の品に重ねると調合、カードは手札の上で離すと加わる。',
  }), [bag, dragging]))

  return (
    <>
      <div ref={root} className="kv-packrow" role="group" aria-label="持ち物" data-holding={dragging ? 'true' : undefined} data-kv-escape={dragging ? 'true' : undefined}>
        <button type="button" className="kv-packrow__bag" {...bagTip} style={slotStyle(row.bag)} onClick={() => onOpen()} data-alert={sorting ? 'true' : undefined}
          aria-label={`バックパック ${occupiedCellCount(bag)}/${bag.width * bag.height}マス`}>
          <img src={relicIcon('wide_backpack')} alt="" draggable={false} width={32} height={32} />
          <span aria-hidden="true">{occupiedCellCount(bag)}/{bag.width * bag.height}</span>
        </button>
        {row.slots.map(slot => {
          const { item } = slot
          const common: CellProps = {
            slot, reason: locked ?? (sorting ? SORT_FIRST : bag.restrictions?.[item.id] ?? null), active: activeId === item.id,
            away: flying.has(item.id) || inHand?.item.id === item.id, partner: partners.has(item.id),
            hot: over?.item.id === item.id ? (drop?.kind === 'mix' ? 'mix' : 'refused') : null, quiet: dragging !== null, onPress: press, onPick: pick,
          }
          return item.card
            ? <CardCell key={item.id} {...common} demo={storedCard(item, bag, cards, energy)} />
            : <PotionCell key={item.id} {...common} used={uses[item.definitionId] ?? 0} />
        })}
        {row.more && <button type="button" className="kv-packcell kv-packrow__more" style={slotStyle(row.more)} onClick={() => onOpen()} aria-label={`ほかの品 ${row.more.count} 個を見る`}>+{row.more.count}</button>}
      </div>
      {inHand && <HeldItem held={inHand} home={row.slots.find(slot => slot.item.id === inHand.item.id) ?? row.bag} bag={bag}
        demo={inHand.item.card ? storedCard(inHand.item, bag, cards, energy) : null} />}
      {dragging && !dragging.dock && <div className="kv-aimnote kv-thin" role="status"><span><b>{heldName}</b> {guide}</span></div>}
      {dragging?.dock && (
        <HeldNote side={dragging.dock} stage={stage} demo={heldCard}>
          <div className="kv-note">
            {!heldCard && <p className="kv-dock__name"><img src={potionIcon(dragging.item.definitionId)} alt="" draggable={false} width={32} height={32} />{heldName}</p>}
            {!heldCard && <div className="kv-note__full"><CardDesc text={potionTooltipContent(dragging.item.definitionId, potions, uses[dragging.item.definitionId] ?? 0)?.desc as string} cardNames={names} compress={false} /></div>}
            <p className="kv-dock__guide">{guide}</p>
          </div>
        </HeldNote>
      )}
      {over && drop && (
        <div className="kv-mixnote kv-thin" role="status" data-refused={drop.kind === 'refused' ? 'true' : undefined} style={mixAt}>
          {drop.kind === 'mix' ? <><span>離して調合</span><RecipeResult recipe={drop.recipe} /></> : drop.kind === 'refused' && <span>{drop.reason}</span>}
        </div>
      )}
    </>
  )
}

/** つかんでいる品の絵。ポーションは狙いの線を引く（カードは、手札の方に席が空く）。 */
function HeldItem({ held, home, bag, demo }: { held: Held; home: Point; bag: BackpackDto; demo: HandCardDemo | null }) {
  const { item, at, drop, stage: phase } = held
  const mixing = drop?.kind === 'mix' || drop?.kind === 'refused'
  const back = phase === 'back' ? { '--kv-back': `${Math.round(home.x - at.x)}px ${Math.round(home.y - at.y)}px` } as CSSProperties : undefined
  const over = drop?.kind === 'hand'
  const targets = !!bag.targets?.[item.id]
  return (
    <div className="kv-packhold" data-stage={phase} aria-hidden="true">
      {!demo && phase === 'drag' && !mixing && <AimLine from={{ x: home.x, y: home.y - 14 }} to={at} locked={drop !== null} reticle={targets} />}
      <div className="kv-packhold__item" data-kind={demo ? 'card' : 'potion'} style={{ left: Math.round(at.x), top: Math.round(at.y), ...back }}>
        {demo
          ? <div className="kv-packhold__card" style={{ scale: over || phase === 'settled' ? CARD_OVER_HAND : CARD_SCALE }}><BattleCard demo={demo} detailsDisabled ariaHidden /></div>
          : <img src={potionIcon(item.definitionId)} alt="" draggable={false} width={48} height={48} />}
      </div>
    </div>
  )
}
