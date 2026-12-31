import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { FocusEvent, MouseEvent, ReactNode, TouchEvent } from 'react'
import { Card } from './Card'
import { CardStatProvider, useCardStats, type CardStatValues } from './CardStatRefs'
import type { CardRarity } from './Card'
import { cardDisplay } from './cardDisplay'
import type { CardCatalog } from '../api/catalog'
import { CardDesc, extractCardDescRefs } from './CardDesc'
import type { CardDescCardDetail, CardDescRef } from './CardDesc'
import { CardConditionProvider } from './cardConditions'
import type { CardConditionView } from './cardLines'
import { useCardCatalog } from '../hooks/useCardCatalog'
import { useUnitCatalog } from '../hooks/useUnitCatalog'
import { ReagentList } from './ReagentList'
import { mentionsReagent } from './reagents'
import { stageScale } from '../stage'
import './Tooltip.css'

export type TooltipContent = {
  name: ReactNode
  /** 説明を出した所の能力値（「5(自身のA)」の数に使う）。useTooltipTarget が入れるので、呼ぶ側は書かない。 */
  cardStats?: CardStatValues | null
  rarity?: CardRarity
  rarityLabel?: string
  /** Optional status line rendered between the tooltip title and description. */
  statusLine?: ReactNode
  /** 収納に必要なマス。上の行から「/」で区切った形。 */
  shape?: string
  desc: ReactNode
  /** 戦闘中の戦技・奥義など: 「条件」と「放電」の行の色を、持ち主の今に合わせる（cardLines.ts）。 */
  conditions?: CardConditionView | null
  /** Keyword ids rendered with disabled styling in card descriptions. */
  disabledKeywords?: readonly string[]
  /** Status自身の説明など、同じ定義を二段目へ重複表示したくない場合に使う。 */
  suppressRefs?: boolean
  /** 本文中に同じ用語が現れても、自分自身の定義だけは二段目へ重複表示しない。 */
  selfReference?: Pick<CardDescRef, 'kind' | 'id'>
  /**
   * 任意のフレーバーテキスト。指定された場合 desc の下に点線で区切り
   * 斜体・薄灰色で描画される (RelicVisualPreview と同じレイアウト)。
   * Phase 10.5.M6.3。
   */
  flavor?: string
  /**
   * カードの ID。指定すると、文章の枠の代わりにそのカードの絵柄を本体として出す
   * （説明文の中のカード名にカーソルを合わせた時など。2026-12-06〜）。name / desc は読み上げ用に残す。
   */
  card?: string
  /** A separate panel rendered to the right of a card's normal description. */
  costBreakdown?: TooltipCostBreakdown
  /** 中身の大きさが、出した後で変わる説明（中の文が後から組まれる物）。変わるたびに、画面からはみ出さないよう置き直す。 */
  resettle?: boolean
  /** 本文を、書いた行のまま見せる（折り返さず、枠を中身の幅まで広げる）。長い文には使わない。 */
  keepLines?: boolean
}

export type TooltipCostChange = {
  kind: 'fixed' | 'modifier' | 'status' | 'combo' | 'trait' | 'unknown'
  value: number
  sourceId: string | null
  sourceName: string | null
}

export type TooltipCostBreakdown = {
  originalCost: number
  currentCost: number
  changes: readonly TooltipCostChange[]
}

/** touch: 指で長押しして出した説明（指に隠れないよう、指の上に出す）。 */
/**
 * beside: 動かしている手札のカードの横に出す説明。x はカードの右端、y は上端、beside.left はカードの左端
 * （右に入らない時はカードの左に出す）。
 */
type Position = { x: number; y: number; touch?: boolean; beside?: { left: number } }

type Ctx = {
  show: (content: TooltipContent, pos: Position, id: string) => void
  move: (pos: Position) => void
  hide: () => void
}

const TooltipContext = createContext<Ctx | null>(null)

export function TooltipHost({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    content: TooltipContent | null
    pos: Position
    id: string | null
  }>({ content: null, pos: { x: 0, y: 0 }, id: null })

  const ctx = useMemo<Ctx>(
    () => ({
      show: (content, pos, id) => setState({ content, pos, id }),
      move: (pos) => setState((s) => (s.content ? { ...s, pos } : s)),
      hide: () => setState({ content: null, pos: { x: 0, y: 0 }, id: null }),
    }),
    [],
  )

  return (
    <TooltipContext.Provider value={ctx}>
      {children}
      {state.content && <TooltipPanel content={state.content} pos={state.pos} id={state.id ?? undefined} />}
    </TooltipContext.Provider>
  )
}

/** pos を省略すると、舞台内の固定の位置に同じ説明を出す。 */
export function TooltipPanel({ content, pos, id }: { content: TooltipContent; pos?: Position; id?: string }) {
  const tipRef = useRef<HTMLDivElement | null>(null)
  // Why: marker (e.g. [C:strike] / [U:wisp]) を表示名へ解決するため catalog を引く。
  //   未ロード時は空オブジェクトで CardDesc が ID フォールバック表示する。
  const { names: cardNames, catalog: cardCatalog } = useCardCatalog()
  // 本文に出てくるカード（「断絶を手札に加える」など）は、補足にそのカードの種類・コスト・効果も出す。
  const cardDetails = useMemo(() => {
    const details: Record<string, CardDescCardDetail> = {}
    for (const [id, entry] of Object.entries(cardCatalog ?? {})) {
      const type = CARD_TYPE_LABEL[entry.cardType] ?? entry.cardType
      details[id] = { desc: entry.description, meta: `${type}・コスト${entry.cost ?? 'X'}` }
    }
    return details
  }, [cardCatalog])
  const { names: unitNames } = useUnitCatalog()
  // 本文中のキーワード・状態の説明。本文の下ではなく、横の別枠（tip__side）に並べる。
  // カードを本体にする説明では、そのカードの効果に出てくる用語を補足する。
  const refSource = content.card
    ? cardCatalog?.[content.card]?.description ?? ''
    : typeof content.desc === 'string' && !content.suppressRefs ? content.desc : null
  const refs = refSource !== null
    ? extractCardDescRefs(refSource, cardNames, cardDetails, content.conditions?.charge).filter(
        ref => (ref.kind !== content.selfReference?.kind || ref.id !== content.selfReference.id)
          && !(ref.kind === 'card' && ref.id === content.card),
      )
    : []
  // 本文に出てくるカード（トークンを作る効果など）は、文章ではなくカードの絵柄で見せる（2026-12-06〜）。
  // カタログに無いカードだけ、今までどおり名前を用語の枠に出す。
  const cardRefs = refs.filter(ref => ref.kind === 'card' && cardCatalog?.[ref.id])
  const termRefs = refs.filter(ref => !cardRefs.includes(ref))
  // 本文に「試薬」が出てくる時（アルルの戦技・奥義など）は、該当する品も横の別枠に並べる（ReagentList。カタログに無ければ何も出ない）。
  const showsReagents = mentionsReagent(refSource)
  // 横の別枠は用語の説明とカード。コスト変更の内訳は本文の上（.tip__cost-panel）に出す。
  const hasSide = refs.length > 0 || showsReagents

  // 中身が後から届いて大きさが変わった時（「試薬」の品は、消耗品のカタログを読んでから出て、効果の文もその後で組まれる）は、置き直す。
  // 大きさを見張るのは「試薬」を出す説明だけ（ほかの説明の置き方は、今までどおり）。
  const resettles = showsReagents || content.resettle === true
  const placed = pos !== undefined
  const [resized, setResized] = useState(0)
  useEffect(() => {
    const el = tipRef.current
    if (!el || !placed || !resettles || typeof ResizeObserver === 'undefined') return
    let last = ''
    const observer = new ResizeObserver(() => {
      const side = el.querySelector<HTMLElement>('.tip__side')
      const size = `${el.offsetWidth}x${el.offsetHeight}/${side?.offsetWidth ?? 0}x${side?.offsetHeight ?? 0}`
      if (size === last) return
      // 見張り始めた時にも 1 回来る（その前に大きさが変わっていても、ここで置き直せる）。
      last = size
      setResized(count => count + 1)
    })
    observer.observe(el)
    const side = el.querySelector<HTMLElement>('.tip__side')
    if (side) observer.observe(side)
    return () => observer.disconnect()
  }, [resettles, placed, content])

  useEffect(() => {
    const el = tipRef.current
    if (!el || !pos) return
    // 中身の無い別枠（試薬のカタログがまだ無い時）は、無い物として置く。
    const side = el.querySelector<HTMLElement>('.tip__side:not(:empty)')
    const cost = el.querySelector<HTMLElement>('.tip__cost-panel')
    // 説明はゲーム画面（舞台）と同じ拡大率で出す（スマホのように舞台を縮めて出す時に、説明だけ大きくならないように）。
    // offsetWidth などは拡大前の大きさなので、画面上の大きさは拡大率を掛けて求める。
    const scale = stageScale()
    const stacked = isStackedLayout(scale)
    if (stacked) el.dataset.stacked = '1'
    else delete el.dataset.stacked
    // 本文（.tip 自身。別枠は absolute なので高さに含まれない）を常にカーソル近くに置く。
    const { left, top, costPanelSide } = computePlacement(
      pos,
      !!side,
      {
        baseWidth: el.offsetWidth,
        baseHeight: el.offsetHeight,
        panelWidth: side?.offsetWidth ?? 0,
        // 横に並べるときは使わない（狭い画面で本文の下に積むときだけ使う）。
        panelHeight: side?.offsetHeight ?? 0,
      },
      scale,
    )
    if (costPanelSide) el.dataset.side = costPanelSide
    else delete el.dataset.side
    el.style.setProperty('--tip-left', `${left}px`)
    el.style.setProperty('--tip-top', `${top}px`)
    // 用語の別枠は本文の下端にそろえる（画面の上にはみ出す場合だけ下げる）。
    if (side) {
      el.style.setProperty('--side-top', `${alignSidePanelTop({
        mainTop: top, mainHeight: el.offsetHeight, sideHeight: side.offsetHeight, scale,
      })}px`)
    }
    // コスト変更の内訳は本文の上。上に入らなければ下。
    if (cost) el.dataset.costPos = costPanelPosition({ mainTop: top, costHeight: cost.offsetHeight, scale })
    else delete el.dataset.costPos
  }, [pos, content, cardCatalog, unitNames, resized])

  return (
    <CardStatProvider stats={content.cardStats}>
      <div
        id={id}
        ref={tipRef}
        className={`tip is-on${content.card ? ' tip--card' : ''}${content.keepLines ? ' tip--lines' : ''}${pos ? '' : ' tip--inline'}`}
        role={pos ? 'tooltip' : 'status'}
        data-side={pos ? preferredCostPanelSide(pos, hasSide, TIP_W, COST_PANEL_W, stageScale()) ?? undefined : undefined}
      >
        {content.card ? (
          <TipCard id={content.card} catalog={cardCatalog} />
        ) : (
          <>
            <div className="tip__head">
              <div className={`tip__name${content.rarity ? ` tip__name--${content.rarity}` : ''}`}>
                {content.name}
              </div>
              {content.rarity ? (
                <div className={`tip__rare tip__rare--${content.rarity}`}>
                  {content.rarityLabel ?? defaultRarityLabel(content.rarity)}
                </div>
              ) : null}
            </div>
            {content.shape && <PackShape shape={content.shape} />}
            {content.statusLine ? (
              <div className="tip__status">{content.statusLine}</div>
            ) : null}
            <div className="tip__desc">
              {typeof content.desc === 'string' ? (
                <CardConditionProvider view={content.conditions ?? null}>
                  <CardDesc
                    text={content.desc}
                    cardNames={cardNames}
                    unitNames={unitNames}
                    disabledKeywords={content.disabledKeywords}
                    compress={false}
                  />
                </CardConditionProvider>
              ) : (
                content.desc
              )}
            </div>
            {/* Phase 10.5.M6.3: フレーバーテキスト (任意)。点線区切り + 斜体グレーで
                「ストーリー描写」感を出し、効果テキストとの視覚的区別を確保。 */}
            {content.flavor ? (
              <>
                <div className="tip__flavor-sep" aria-hidden="true" />
                <div className="tip__flavor">{content.flavor}</div>
              </>
            ) : null}
          </>
        )}
        {/* コスト変更の内訳と、本文中の keyword / status / cardref の説明は、本文の横の別枠に並べる。
            本文がカーソルの右に出るときはさらに右、左に出るときはさらに左（data-side）。 */}
        {content.costBreakdown ? (
          <CostBreakdownPanel breakdown={content.costBreakdown} />
        ) : null}
        {hasSide ? (
          <div className="tip__side">
            {cardRefs.length > 0 ? (
              <div className="tip__cards" aria-label="カード">
                {cardRefs.map(ref => <TipCard key={ref.id} id={ref.id} catalog={cardCatalog} />)}
              </div>
            ) : null}
            {termRefs.length > 0 ? (
              <aside className="tip__refs-panel" aria-label="用語の説明">
                <TipRefs refs={termRefs} cardNames={cardNames} />
              </aside>
            ) : null}
            {showsReagents ? <ReagentList variant="tip" frame="tip__refs-panel" /> : null}
          </div>
        ) : null}
      </div>
    </CardStatProvider>
  )
}

/** 消耗品がバックパックで取る大きさ（横×縦とマスの数）。shape は、上の行から「/」で区切った形。 */
function packSize(shape: string): { width: number; height: number; count: number; text: string } {
  const rows = shape.split('/')
  const width = Math.max(...rows.map(row => row.length))
  const count = shape.split('#').length - 1
  return { width, height: rows.length, count, text: `${width}×${rows.length}（${count}マス）` }
}

/**
 * 消耗品のサイズと形状。消耗品の説明を出す所（説明のポップ・つかんでいる間の説明・図鑑・報酬・商人・手に入れた時）は、
 * どこもこの部品を説明の欄に置く（同じ品は、どこで見ても同じ書き方になる）。
 */
export function PackShape({ shape }: { shape: string }) {
  const rows = shape.split('/')
  const { width, text } = packSize(shape)
  return (
    <span className="tip-shape">
      <span className="tip-shape__word">サイズ</span>{text}
      <span className="tip-shape__word">形状</span>
      <span className="tip-shape__grid" role="img" aria-label={rows.map(row => row.padEnd(width, '.').replaceAll('#', '■').replaceAll('.', '□')).join('／')}
        style={{ gridTemplateColumns: `repeat(${width}, 1fr)`, fontSize: `${Math.min(1, 4 / Math.max(rows.length, width))}em` }}>
        {[...rows.map(row => row.padEnd(width, '.')).join('')].map((cell, index) => <i key={index} data-filled={cell === '#' || undefined} />)}
      </span>
    </span>
  )
}

function CostBreakdownPanel({ breakdown }: { breakdown: TooltipCostBreakdown }) {
  return (
    <aside className="tip__cost-panel" aria-label="コスト変更の内訳">
      <div className="tip__cost-title">コスト変更</div>
      <div className="tip__cost-base">コスト{breakdown.originalCost}</div>
      {breakdown.changes.map((change, index) => (
        <div className="tip__cost-line" key={`${change.kind}:${change.sourceId ?? ''}:${index}`}>
          <span className="tip__cost-arrow" aria-hidden="true">→</span>
          <CostChangeText change={change} />
        </div>
      ))}
      <div className="tip__cost-result">＝{breakdown.currentCost}コスト</div>
    </aside>
  )
}

function CostChangeText({ change }: { change: TooltipCostChange }) {
  const sourceName = change.sourceName ?? change.sourceId ?? '効果'
  if (change.kind === 'fixed') {
    return (
      <span>
        <span className="tip__cost-source">[{sourceName}]</span>
        によりコスト<span className="tip__cost-value">{change.value}</span>に変更
      </span>
    )
  }
  if (change.kind === 'combo') {
    return (
      <span>
        コンボによりコスト
        <span className="tip__cost-value tip__cost-value--reduced">{formatSigned(change.value)}</span>
      </span>
    )
  }
  const source = change.kind === 'status'
    ? `[${sourceName}]`
    : `「${sourceName}」`
  return (
    <span>
      <span className="tip__cost-source">{source}</span>
      によりコスト
      <span className={`tip__cost-value ${change.value < 0 ? 'tip__cost-value--reduced' : 'tip__cost-value--increased'}`}>
        {formatSigned(change.value)}
      </span>
    </span>
  )
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value)
}

// 指で触った直後は、ブラウザが「マウスの代わり」のイベント（mouseenter など）を出す。
// それで説明が出たままにならないよう、最後に触った時刻を覚えておいて無視する。
let lastTouchAt = Number.NEGATIVE_INFINITY
// 説明を付けた部品が指の操作を受け取っていなくても時刻が残るよう、画面全体でも見ておく
// （これが無いと、指を離した後の「マウスの代わり」のイベントで説明が出てしまう）。
if (typeof window !== 'undefined') {
  const markTouch = () => { lastTouchAt = performance.now() }
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    window.addEventListener(type, markTouch, { capture: true, passive: true })
  }
}
function isTouchEmulatedMouse(): boolean {
  return performance.now() - lastTouchAt < TOUCH_MOUSE_GUARD_MS
}

/** 手札のカードを動かしている最中か（BattleScreen の HandCard が html に data-card-dragging を付ける）。 */
function isHandCardDragging(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.cardDragging === '1'
}

/** 動かしているカードの横（右上の角）を説明の位置にする。 */
function besideElement(element: Element): Position {
  const rect = element.getBoundingClientRect()
  return { x: rect.right, y: rect.top, beside: { left: rect.left } }
}

// 長押しで説明を出した後に指を離した時の click を 1 回だけ捨てる（ボタンやカードを押したことにしない）。
let suppressClickUntil = Number.NEGATIVE_INFINITY
if (typeof window !== 'undefined') {
  window.addEventListener('click', (event) => {
    if (performance.now() >= suppressClickUntil) return
    suppressClickUntil = Number.NEGATIVE_INFINITY
    event.stopPropagation()
    event.preventDefault()
  }, true)
}

/**
 * 説明の枠は画面の一番外（TooltipHost）で描くので、出した所の能力値を説明に持たせて渡す。
 */
function useContentWithCardStats(content: TooltipContent | null): TooltipContent | null {
  const stats = useCardStats()
  return useMemo(
    () => (content && stats && content.cardStats === undefined ? { ...content, cardStats: stats } : content),
    [content, stats],
  )
}

/**
 * tap: 指で軽く触った時も説明を出し、ほかの所に触るまで出したままにする（文の中の語のように、押しても何も起きない所で使う）。
 * 付けた時だけ、返す物に onClick が入る（付けない所の onClick は、今までどおり上書きしない）。
 */
// The hook must share TooltipContext's private instance with TooltipHost.
// eslint-disable-next-line react-refresh/only-export-components
export function useTooltipTarget(rawContent: TooltipContent | null, options?: { tap?: boolean }) {
  const tap = options?.tap === true
  const ctx = useContext(TooltipContext)
  const content = useContentWithCardStats(rawContent)
  const tooltipId = useId()
  const showingRef = useRef(false)
  /** 指で軽く触って出したままにしている所。ほかの所に触る・画面を送ると、消す。 */
  const [pinned, setPinned] = useState<Element | null>(null)
  useEffect(() => {
    if (!pinned) return
    const away = (event: Event) => {
      if (event.type === 'pointerdown' && event.target instanceof Node && pinned.contains(event.target)) return
      ctx?.hide()
      showingRef.current = false
      setPinned(null)
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('wheel', away, { capture: true, passive: true })
    window.addEventListener('scroll', away, true)
    window.addEventListener('resize', away)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('wheel', away, true)
      window.removeEventListener('scroll', away, true)
      window.removeEventListener('resize', away)
    }
  }, [ctx, pinned])
  // Why: hover 中に content が動的に変わった (例: 右クリック長押しで強化版に
  //  切替) ときも tooltip を更新するため、最後のカーソル位置を ref に保持。
  const lastPosRef = useRef<Position>({ x: 0, y: 0 })
  // content が null になったら（例: 商品が売切に変化した瞬間）、
  // 現在マウスが乗っていてもツールチップを消す。
  useEffect(() => {
    if (!content && showingRef.current) {
      ctx?.hide()
      showingRef.current = false
    } else if (content && showingRef.current && ctx) {
      // hover 中に content が変わった: 最新内容で再表示。
      ctx.show(content, lastPosRef.current, tooltipId)
    }
  }, [ctx, content, tooltipId])
  useEffect(() => {
    return () => {
      if (showingRef.current) {
        ctx?.hide()
        showingRef.current = false
      }
    }
  }, [ctx])
  // 指で操作する端末: カーソルを乗せることができないので、長押ししている間だけ説明を出す（2026-12-05〜）。
  const pressRef = useRef<{ timer: number; x: number; y: number } | null>(null)
  const shownByDragRef = useRef(false)
  const cancelPress = () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer)
    pressRef.current = null
  }
  // 長押しの判定を待つ間にドラッグ開始などで説明が無効になった時もタイマーを破棄する。
  const hasContent = content !== null
  useEffect(() => () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer)
    pressRef.current = null
  }, [hasContent])
  return useMemo(
    () => ({
      // 指で軽く触った（押した扱いの click が、触った直後に来る）: 語の上に出したままにする。もう一度触ると消える。
      ...(tap ? {
        onClick: (e: MouseEvent) => {
          if (!ctx || !content || !isTouchEmulatedMouse()) return
          if (pinned) {
            ctx.hide()
            showingRef.current = false
            setPinned(null)
            return
          }
          const rect = e.currentTarget.getBoundingClientRect()
          const pos = { x: rect.left + rect.width / 2, y: rect.top, touch: true }
          lastPosRef.current = pos
          ctx.show(content, pos, tooltipId)
          showingRef.current = true
          setPinned(e.currentTarget)
        },
      } : null),
      onMouseEnter: (e: MouseEvent) => {
        if (!ctx || !content || isTouchEmulatedMouse()) return
        const pos = { x: e.clientX, y: e.clientY }
        lastPosRef.current = pos
        ctx.show(content, pos, tooltipId)
        showingRef.current = true
      },
      onMouseMove: (e: MouseEvent) => {
        if (!ctx || !content || isTouchEmulatedMouse()) return
        // 手札のカードを動かしている間は、カードの横に付いて動く（ポーションと同じ。2026-12-05〜）。
        const pos = isHandCardDragging()
          ? besideElement(e.currentTarget)
          : { x: e.clientX, y: e.clientY }
        lastPosRef.current = pos
        if (showingRef.current) ctx.move(pos)
        else {
          ctx.show(content, pos, tooltipId)
          showingRef.current = true
        }
      },
      onMouseLeave: () => {
        if (isTouchEmulatedMouse()) return
        ctx?.hide()
        showingRef.current = false
      },
      onTouchStart: (e: TouchEvent) => {
        lastTouchAt = performance.now()
        cancelPress()
        if (!ctx || !content || e.touches.length !== 1) return
        const { clientX: x, clientY: y } = e.touches[0]
        const timer = window.setTimeout(() => {
          pressRef.current = null
          const pos = { x, y, touch: true }
          lastPosRef.current = pos
          ctx.show(content, pos, tooltipId)
          showingRef.current = true
        }, LONG_PRESS_MS)
        pressRef.current = { timer, x, y }
      },
      onTouchMove: (e: TouchEvent) => {
        lastTouchAt = performance.now()
        const touch = e.touches[0]
        const press = pressRef.current
        // 手札のカードを指で動かしている間は、長押しを待たずにカードの横へ説明を出して付いて動かす。
        if (ctx && content && isHandCardDragging()) {
          cancelPress()
          const pos = besideElement(e.currentTarget)
          lastPosRef.current = pos
          if (showingRef.current) ctx.move(pos)
          else ctx.show(content, pos, tooltipId)
          showingRef.current = true
          shownByDragRef.current = true
          return
        }
        // 説明が出る前に動いたら、ドラッグ・スクロールなので出さない。
        if (press && touch
          && Math.abs(touch.clientX - press.x) + Math.abs(touch.clientY - press.y) > LONG_PRESS_MOVE_TOLERANCE) {
          cancelPress()
        }
      },
      onTouchEnd: () => {
        lastTouchAt = performance.now()
        cancelPress()
        if (!showingRef.current) return
        // 説明を読むための長押しだったので、離した時に押した扱い（クリック）にしない（カードを動かして出した時は別）。
        if (!shownByDragRef.current) suppressClickUntil = performance.now() + 400
        shownByDragRef.current = false
        ctx?.hide()
        showingRef.current = false
        // 出したままにしていた所にもう一度触った時は、消して終わり（続く click は、上で捨てる）。
        setPinned(null)
      },
      onTouchCancel: () => {
        lastTouchAt = performance.now()
        cancelPress()
        shownByDragRef.current = false
        if (!showingRef.current) return
        ctx?.hide()
        showingRef.current = false
      },
      onFocus: (e: FocusEvent<HTMLElement>) => {
        // 指で触ってフォーカスが移っただけの時は出さない（指では長押しで出す）。
        if (!ctx || !content || isTouchEmulatedMouse()) return
        const rect = e.currentTarget.getBoundingClientRect()
        const pos = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        lastPosRef.current = pos
        ctx.show(content, pos, tooltipId)
        showingRef.current = true
      },
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
        ctx?.hide()
        showingRef.current = false
      },
      'aria-describedby': content ? tooltipId : undefined,
    }),
    [ctx, content, pinned, tap, tooltipId],
  )
}

/** 説明の中に出すカードの絵柄（図鑑と同じ見た目。カーソルを合わせた時の説明は付けない）。 */
function TipCard({ id, catalog }: { id: string; catalog: CardCatalog | null }) {
  const display = cardDisplay(id, catalog)
  return (
    <div className="tip__card" data-card-id={id}>
      <Card
        cardId={id}
        name={display.name}
        cost={display.cost}
        type={display.type}
        rarity={display.rarity}
        poolClass={display.poolClass}
        description={display.description}
        upgradedDescription={display.upgradedDescription}
        detailsDisabled
      />
    </div>
  )
}

/**
 * Tooltip 二段目: description 内の keyword / status / cardref の詳細定義を並べる。
 * 1 個も無ければ何も描画しない。
 */
function TipRefs({ refs, cardNames }: { refs: CardDescRef[]; cardNames: Record<string, string> }) {
  if (refs.length === 0) return null
  return (
    <div className="tip__refs">
      {refs.map((r) => (
        <div key={`${r.kind}:${r.id}`} className={`tip__ref tip__ref--${r.kind}`}>
          {r.kind === 'keyword' && r.id.startsWith('phase:') ? (
            // 位相の説明: 「静(位相)」。位相名は青・赤、(位相) は白。
            <div className="tip__ref-name">
              <span className={`card-desc-phase card-desc-phase--${r.id.slice('phase:'.length)}`}>{r.name}</span>
              <span className="tip__ref-name-kind">(位相)</span>
            </div>
          ) : (
            <div className="tip__ref-name">
              {r.name}
              {r.kind === 'card' && r.meta ? <span className="tip__ref-name-kind">（{r.meta}）</span> : null}
            </div>
          )}
          {/* keyword / status は説明、card はそのカードの効果（カタログにあれば）を併記。
              unit は extractCardDescRefs 側で除外済 (M6.9)。 */}
          {!r.desc ? null : (
            <div className="tip__ref-desc">
              <CardDesc
                text={r.desc}
                cardNames={cardNames}
                unitNames={{}}
                compress={false}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/** 補足に出すカードの種類の名前。 */
const CARD_TYPE_LABEL: Record<string, string> = {
  Attack: 'アタック',
  Skill: 'スキル',
  Power: 'アーツ',
  Unit: 'ユニット',
  Status: 'ステータス',
  Curse: 'カース',
}

function defaultRarityLabel(r: CardRarity): string {
  switch (r) {
    case 'c': return 'COMMON'
    case 'r': return 'RARE'
    case 'e': return 'EPIC'
    case 'l': return 'LEGENDARY'
    case 't': return 'TOKEN'
  }
}

const OFFSET = 14
const TIP_W = 300
const TIP_H_EST = 120
const COST_PANEL_W = 270
const COST_PANEL_GAP = 8

const SCREEN_MARGIN = 8
/** 長押しの説明を指からどれだけ離すか（画面の px。指の太さは画面の拡大率と関係ない）。 */
const TOUCH_CLEARANCE = 40
/** この時間押し続けたら説明を出す。 */
const LONG_PRESS_MS = 350
/** 押している間にこれ以上動いたら、長押しではなくドラッグ・スクロールとして扱う（画面の px）。 */
const LONG_PRESS_MOVE_TOLERANCE = 10
/** 指を離した直後にブラウザが出す「マウスの代わり」のイベントを無視する時間。 */
const TOUCH_MOUSE_GUARD_MS = 800

/**
 * 用語の別枠の top（本文の上端からの相対 px）。別枠の下端を本文の下端にそろえ、
 * 画面の上端（8px）より上にはみ出す場合だけ下げる。
 */
// eslint-disable-next-line react-refresh/only-export-components
export function alignSidePanelTop({ mainTop, mainHeight, sideHeight, scale = 1 }: {
  /** 本文の上端（画面の px）。 */
  mainTop: number
  /** 本文・別枠の高さ（拡大前の px）。 */
  mainHeight: number
  sideHeight: number
  scale?: number
}): number {
  return Math.max((SCREEN_MARGIN - mainTop) / scale, mainHeight - sideHeight)
}

/** コスト変更の内訳を本文の上に置けるか（入らなければ下）。 */
// eslint-disable-next-line react-refresh/only-export-components
export function costPanelPosition({ mainTop, costHeight, scale = 1 }: {
  mainTop: number
  costHeight: number
  scale?: number
}): 'above' | 'below' {
  return mainTop - (COST_PANEL_GAP + costHeight) * scale >= SCREEN_MARGIN ? 'above' : 'below'
}

/** 別枠を本文の横に並べる幅が無い時（拡大前の幅で 700px 未満。データ管理画面を狭い窓で開いた時など）は、本文の下に積む。 */
function isStackedLayout(scale: number): boolean {
  return typeof window !== 'undefined' && window.innerWidth / scale < 700
}

type TooltipMeasurement = {
  baseWidth: number
  baseHeight: number
  panelWidth: number
  panelHeight: number
}

type CostPanelSide = 'left' | 'right'

function preferredCostPanelSide(
  { x }: Position,
  hasCostBreakdown: boolean,
  baseWidth = TIP_W,
  panelWidth = COST_PANEL_W,
  scale = 1,
): CostPanelSide | null {
  if (!hasCostBreakdown || typeof window === 'undefined' || isStackedLayout(scale)) return null
  const rightSpace = window.innerWidth - x - OFFSET * scale - 8
  const leftSpace = x - OFFSET * scale - 8
  const totalWidth = (baseWidth + COST_PANEL_GAP + panelWidth) * scale
  if (rightSpace >= totalWidth) return 'right'
  if (leftSpace >= totalWidth) return 'left'
  return rightSpace >= leftSpace ? 'right' : 'left'
}

// eslint-disable-next-line react-refresh/only-export-components
export function computePlacement(
  { x, y, touch, beside }: Position,
  hasCostBreakdown = false,
  measured?: TooltipMeasurement,
  /** 説明の拡大率（舞台と同じ）。measured は拡大前の大きさで渡す。返す left / top は画面の px。 */
  scale = 1,
): { left: number; top: number; costPanelSide: CostPanelSide | null } {
  if (typeof window === 'undefined') {
    return { left: x + OFFSET, top: y + OFFSET, costPanelSide: null }
  }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const stacked = hasCostBreakdown && isStackedLayout(scale)
  const baseWidth = (measured?.baseWidth || TIP_W) * scale
  const baseHeight = (measured?.baseHeight || TIP_H_EST) * scale
  const panelHeight = (measured?.panelHeight ?? 0) * scale
  const costPanelSide = preferredCostPanelSide(
    { x, y }, hasCostBreakdown, measured?.baseWidth || TIP_W, measured?.panelWidth || COST_PANEL_W, scale,
  )
  const offset = OFFSET * scale
  const gap = COST_PANEL_GAP * scale
  // 別枠（用語の説明・コスト変更）は本文に対して置くので、本文の位置は本文の高さだけで決める。
  // 狭い画面で別枠を本文の下に積む場合だけ、その高さも足す。
  const estimatedHeight = stacked
    ? baseHeight + gap + panelHeight
    : baseHeight
  const maxBaseLeft = Math.max(8, vw - 8 - baseWidth)
  if (beside) {
    // 動かしているカードの右隣（入らなければ左隣）。カードに重ねない。
    const fitsRight = x + gap + baseWidth <= vw - 8
    return {
      left: Math.min(maxBaseLeft, Math.max(8, fitsRight ? x + gap : beside.left - gap - baseWidth)),
      top: Math.max(8, Math.min(vh - 8 - estimatedHeight, y)),
      costPanelSide,
    }
  }
  if (touch) {
    // 指で長押し: 指に隠れないよう、指の上に出す。上に入らない時は指の横（空いている方）に出す。
    const aboveTop = y - TOUCH_CLEARANCE - estimatedHeight
    if (aboveTop >= 8) {
      return {
        left: Math.min(maxBaseLeft, Math.max(8, x - baseWidth / 2)),
        top: aboveTop,
        costPanelSide,
      }
    }
    const fitsRight = x + TOUCH_CLEARANCE + baseWidth <= vw - 8
    const besideLeft = fitsRight || x < vw / 2 ? x + TOUCH_CLEARANCE : x - TOUCH_CLEARANCE - baseWidth
    return {
      left: Math.min(maxBaseLeft, Math.max(8, besideLeft)),
      top: Math.max(8, Math.min(vh - 8 - estimatedHeight, y - estimatedHeight / 2)),
      costPanelSide,
    }
  }
  const regularFlipX = x + offset + baseWidth > vw - 8
  const rawLeft = costPanelSide === 'left' || (!costPanelSide && regularFlipX)
    ? x - offset - baseWidth
    : x + offset
  const flipY = y + offset + estimatedHeight > vh - 8
  return {
    left: Math.min(maxBaseLeft, Math.max(8, rawLeft)),
    top: flipY ? Math.max(8, y - offset - estimatedHeight) : y + offset,
    costPanelSide,
  }
}

/**
 * カーソルに付いて動く説明（ポーションをドラッグ・狙っている間など、2026-12-05〜）。
 * ホルダーでカーソルを合わせた時と同じ見た目・置き方で出す。at(x, y) で出す・動かす、hide() で消す。
 * 外れた（アンマウントされた）時は消す。
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useCursorTooltip(rawContent: TooltipContent | null) {
  const content = useContentWithCardStats(rawContent)
  const ctx = useContext(TooltipContext)
  const tooltipId = useId()
  useEffect(() => () => ctx?.hide(), [ctx])
  return useMemo(
    () => ({
      at: (clientX: number, clientY: number) => {
        if (!ctx || !content) return
        ctx.show(content, { x: clientX, y: clientY }, tooltipId)
      },
      hide: () => ctx?.hide(),
    }),
    [ctx, content, tooltipId],
  )
}
