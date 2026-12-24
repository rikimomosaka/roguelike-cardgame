// src/Client/src/v2/ui/CardFace.tsx
// カード 1 枚と、その添え書き。絵柄は v1 と同じ Card（大きさは枠ごと拡大縮小する）。
// 説明は v1 の吹き出しではなく、札の横に出す（選んでいる札と、その字を隠さない）。
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Card } from '../../components/Card'
import { CardDesc, extractCardDescRefs, type CardDescRef } from '../../components/CardDesc'
import { cardDisplay, type CardInstanceText } from '../../components/cardDisplay'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { onFace, placeNote, useCardNote, type NoteState } from './cardNote'
import { describesStats, refScale, zoomFor } from './cardText'
import { CompareButton, type Compare } from './CompareButton'
import { stageRect } from './stageRect'
import { useStageSize } from './useStageSize'

const NO_UNITS: Record<string, string> = {}

type SlotProps = {
  cardId: string
  upgraded?: boolean
  instance?: CardInstanceText
  scale?: number
}

/** 札そのもの（説明は付けない）。 */
export function CardSlot({ cardId, upgraded, instance, scale = 1 }: SlotProps) {
  const { catalog } = useCardCatalog()
  const display = cardDisplay(cardId, catalog, undefined, instance)
  const entry = catalog?.[cardId]
  const cost = upgraded && entry?.upgradedCost != null ? entry.upgradedCost : display.cost
  return (
    <div className="kv-cardslot" style={{ '--kv-card-scale': scale } as CSSProperties}>
      <Card
        name={display.name}
        cost={cost}
        type={display.type}
        rarity={display.rarity}
        poolClass={display.poolClass}
        cardId={cardId}
        upgraded={upgraded}
        description={display.description}
        upgradedDescription={display.upgradedDescription}
        detailsDisabled
      />
    </div>
  )
}

function Term({ entry, names }: { entry: CardDescRef; names: Record<string, string> }) {
  const phase = entry.kind === 'keyword' && entry.id.startsWith('phase:') ? entry.id.slice('phase:'.length) : undefined
  return (
    <div className="kv-note__term" data-phase={phase}>
      <dt>{entry.name}</dt>
      {'desc' in entry && entry.desc && <dd><CardDesc text={entry.desc} cardNames={names} unitNames={NO_UNITS} compress={false} /></dd>}
    </div>
  )
}

/** 文に出てくる用語の説明と、文に出てくるカード。 */
export function CardTerms({ refs }: { refs: readonly CardDescRef[] }) {
  const { catalog, names } = useCardCatalog()
  const cards = refs.filter(entry => entry.kind === 'card' && catalog?.[entry.id])
  const terms = refs.filter(entry => !cards.includes(entry))
  return (
    <>
      {terms.length > 0 && <dl className="kv-note__terms">{terms.map(entry => <Term key={`${entry.kind}:${entry.id}`} entry={entry} names={names} />)}</dl>}
      {cards.length > 0 && <div className="kv-note__cards">{cards.map(entry => <CardSlot key={entry.id} cardId={entry.id} scale={refScale(cards.length)} />)}</div>}
    </>
  )
}

type NoteProps = {
  anchor: Element
  name: string
  text: string
  /** 面の字が小さい札に添える、大きい札。 */
  zoom?: ReactNode
  /** 用語の前に出す物（コストが変わった訳など）。 */
  head?: ReactNode
  /** 戦闘中の札は面に数しか出ないので、内訳つきの全文を添える。 */
  breakdown?: boolean
  /** 強化した時の姿と見比べるボタン（指で出した時だけ）。upgraded = 札は、もう強化してある。 */
  compare?: Compare | null
  upgraded?: boolean
}

/** 札の横の添え書き。書くことが無ければ何も出さない。 */
export function CardNote({ anchor, name, text, zoom, head, breakdown, compare, upgraded }: NoteProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const stage = useStageSize()
  const { names } = useCardCatalog()
  const { names: units } = useUnitCatalog()
  const refs = useMemo(() => extractCardDescRefs(text, names), [names, text])
  const inner = !!breakdown && describesStats(text)
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    const place = placeNote(stageRect(anchor), { width: box.offsetWidth, height: box.offsetHeight }, stage)
    box.style.left = `${place.left}px`
    box.style.top = `${place.top}px`
    box.dataset.side = place.side
  })
  const host = anchor.closest('.kv-app')
  const words = !!head || inner || refs.length > 0
  if (!host || (!zoom && !words && !compare)) return null
  return createPortal(
    <div ref={boxRef} className="kv-cardnote" role="note" aria-label={`${name}の説明`}>
      {(zoom || compare) && <div className="kv-cardnote__face">{zoom}{compare && <CompareButton {...compare} upgraded={upgraded} />}</div>}
      {words && (
        <div className="kv-note">
          {head}
          {inner && <div className="kv-note__full"><CardDesc text={text} cardNames={names} unitNames={units} compress={false} /></div>}
          <CardTerms refs={refs} />
        </div>
      )}
    </div>,
    host,
  )
}

/** カード ID で描く札の添え書き。 */
function IdCardNote({ anchor, cardId, upgraded, instance, scale, compare }: SlotProps & { anchor: Element; scale: number; compare: Compare | null }) {
  const { catalog } = useCardCatalog()
  const { compact } = useStageSize()
  const display = cardDisplay(cardId, catalog, undefined, instance)
  const text = (upgraded && display.upgradedDescription ? display.upgradedDescription : display.description) ?? ''
  const zoom = zoomFor(scale, compact)
  return (
    <CardNote anchor={anchor} name={display.name} text={text} compare={display.upgradedDescription ? compare : null} upgraded={upgraded}
      zoom={zoom > 0 && <CardSlot cardId={cardId} upgraded={upgraded} instance={instance} scale={zoom} />} />
  )
}

/** 見るだけの札。重ねるか、指で触ると、添え書きが出る。 */
export function CardFace({ cardId, upgraded, instance, scale = 1 }: SlotProps) {
  const { catalog } = useCardCatalog()
  const { anchor, flipped, compare, handlers } = useCardNote({ tap: true })
  const shown = flipped && catalog?.[cardId]?.upgradedDescription ? !upgraded : upgraded
  return (
    <div className="kv-face" {...handlers}>
      <CardSlot cardId={cardId} upgraded={shown} instance={instance} scale={scale} />
      {anchor && <IdCardNote anchor={anchor} cardId={cardId} upgraded={shown} instance={instance} scale={scale} compare={compare} />}
    </div>
  )
}

type PickProps = SlotProps & {
  pressed?: boolean
  disabled?: boolean
  /** 添え書きを、まだ出さない。 */
  quiet?: boolean
  /** 強化した姿（強化済みなら元の姿）で見せる。見比べるボタンが、札の外にある画面で使う。 */
  flip?: boolean
  /** 添え書きを札の横に出さず、出す・消す合図だけを渡す（説明の置き場所が決まっている画面で使う）。 */
  onNote?: (note: NoteState | null) => void
  onPick: () => void
}

/** 押して選べる札。指では、長押しで添え書きが出る。 */
export function CardPick({ cardId, upgraded, instance, scale = 1, pressed, disabled, quiet, flip, onNote, onPick }: PickProps) {
  const { catalog, names } = useCardCatalog()
  const { anchor, flipped, compare, handlers } = useCardNote()
  const shown = (flipped || flip) && catalog?.[cardId]?.upgradedDescription ? !upgraded : upgraded
  const tell = useEffectEvent((note: NoteState | null) => onNote?.(note))
  const open = anchor !== null
  const held = compare !== null
  useEffect(() => {
    if (!open) return
    tell({ upgraded: !!shown, held })
    return () => tell(null)
  }, [held, open, shown])
  return (
    <div
      className="kv-pick"
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-pressed={pressed}
      aria-disabled={disabled ? true : undefined}
      aria-label={`${names[cardId] ?? cardId}${upgraded ? '＋' : ''}`}
      data-card-id={cardId}
      {...handlers}
      onClick={(event) => { if (!disabled && onFace(event)) onPick() }}
      onKeyDown={(event) => {
        if (disabled || !onFace(event) || (event.key !== 'Enter' && event.key !== ' ')) return
        event.preventDefault()
        onPick()
      }}
    >
      <CardSlot cardId={cardId} upgraded={shown} instance={instance} scale={scale} />
      {anchor && !quiet && !onNote && <IdCardNote anchor={anchor} cardId={cardId} upgraded={shown} instance={instance} scale={scale} compare={compare} />}
    </div>
  )
}
