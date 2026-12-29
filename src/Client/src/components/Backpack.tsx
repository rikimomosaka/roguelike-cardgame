import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type CSSProperties } from 'react'
import { flyIntoPack } from './storageMotion'
import type { CardCatalog } from '../api/catalog'
import type { BackpackDto, PackEdit, PackItem, PackPosition } from '../api/types'
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { potionIcon, relicIcon } from '../presentation/assets'
import { Card } from './Card'
import { cardDisplay, withConsumableKeyword } from './cardDisplay'
import { cells, emptyPack, fits, needsSorting, occupiedCellCount } from './packLayout'
import { potionTooltipContent } from './potionTooltip'
import { MixPreview } from './MixPreview'
import { TooltipPanel, useTooltipTarget, type TooltipContent } from './Tooltip'
import { UpgradeBadge } from './UpgradeBadge'
import { usePackDrag } from './usePackDrag'
import './Backpack.css'

function capacity(bag?: BackpackDto) {
  return bag ? `${occupiedCellCount(bag)}/${bag.width * bag.height}` : '—'
}

export function BackpackButton({ bag, battle, onClick }: {
  bag?: BackpackDto; battle?: boolean; onClick: () => void
}) {
  return <button type="button" aria-label="バックパック" onClick={onClick}
    className={'pack-button' + (battle ? ' pack-button--battle' : '')}>
    <img src={relicIcon('wide_backpack')} alt="" draggable={false} />
    <span>{capacity(bag)}</span>
  </button>
}

type Props = {
  bag: BackpackDto | undefined
  battle?: boolean
  tutorial?: boolean
  potionUsesThisTurn?: Record<string, number>
  initialId?: number
  locked?: string
  /** 盤面の長い辺（px）。渡さなければ、窓に合わせた既定の大きさ。窓の方の大きさは、渡す側の CSS で合わせる。 */
  boardSize?: number
  /**
   * 選んでいる品の説明を、窓の右の欄にいつも出す（新しい画面。従来の画面は付けない）。
   * 説明の中身と見た目は、品にカーソルを合わせた時の説明と同じ部品。何も入っていない時は、欄だけを出す。
   */
  detail?: boolean
  onEdit: (edit: PackEdit) => Promise<void>
  onUse?: (id: number) => void
  onClose: () => void
}

function isSame(a: PackPosition | null, b: PackPosition) {
  return a?.x === b.x && a.y === b.y
}

const owned = (item: PackItem) => item.origin === 'Stored' || item.origin === 'Purchased'

function packCard(i: PackItem, catalog: CardCatalog | null, bag: BackpackDto) {
  const entry = catalog?.[i.definitionId]
  const display = cardDisplay(i.definitionId, catalog, undefined, i.card ?? undefined)
  const runtime = bag.cards?.[i.id]
  const upgraded = i.card?.upgraded
  const description = (upgraded ? runtime?.adjustedUpgradedDescription ?? display.upgradedDescription : null)
    ?? runtime?.adjustedDescription ?? display.description
  return {
    ...display, cardId: i.definitionId, upgraded,
    poolClass: runtime?.poolClass ?? display.poolClass,
    cost: runtime ? runtime.currentCost ?? 'X' : (upgraded ? entry?.upgradedCost : null) ?? entry?.cost ?? 'X',
    costOriginal: runtime?.originalCost,
    comboContinues: runtime?.comboContinues,
    comboRingHighlighted: runtime?.comboRingHighlighted,
    costUnavailable: runtime?.cardUsageLimitReached || runtime?.cardPlayRestricted,
    wildDisabled: runtime?.wildDisabled,
    description: i.consumable ? withConsumableKeyword(description) : description,
    upgradedDescription: null,
  }
}

function dimensions(i: PackItem, size: number) {
  const rows = i.shape.split('/')
  return { width: rows[0].length * size, height: rows.length * size }
}

// 絵の上に占有マスの外周だけを描く。隣り合うマスの境界や、くぼみに置いた別の品は囲まない。
function selectionFrame(i: PackItem, unit: number) {
  const rows = i.shape.split('/')
  const { x, y } = i.position ?? { x: 0, y: 0 }
  let edges = ''
  for (const [r, row] of rows.entries()) {
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== '#') continue
      if (rows[r - 1]?.[c] !== '#') edges += `M${c} ${r}h1`
      if (rows[r + 1]?.[c] !== '#') edges += `M${c} ${r + 1}h1`
      if (row[c - 1] !== '#') edges += `M${c} ${r}v1`
      if (row[c + 1] !== '#') edges += `M${c + 1} ${r}v1`
    }
  }
  return <svg className="pack-selection" aria-hidden="true" viewBox={`0 0 ${rows[0].length} ${rows.length}`}
    style={{ left: x * unit, bottom: y * unit, ...dimensions(i, unit) }}>
    <path d={edges} />
  </svg>
}

function cardTooltipContent(i: PackItem, catalog: CardCatalog | null, bag: BackpackDto): TooltipContent {
  const card = packCard(i, catalog, bag)
  return {
    name: card.upgraded ? <>{card.name}<UpgradeBadge /></> : card.name,
    rarity: card.rarity,
    statusLine: [`コスト ${card.cost}`, !i.consumable && '収納すると消耗', card.comboContinues && 'コンボ継続']
      .filter(Boolean).join(' ・ '),
    desc: card.description,
    disabledKeywords: card.wildDisabled ? ['wild'] : undefined,
  }
}

// 絵はポインターを通す。盤面のどの占有マスでも廃棄ゾーンでも同じ説明を開く。
function PackSlot({ tooltip, onMouseEnter, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  tooltip: TooltipContent | null
}) {
  const tip = useTooltipTarget(tooltip)
  return <button type="button" {...props} {...tip} onMouseEnter={event => {
    onMouseEnter?.(event)
    tip.onMouseEnter(event)
  }} />
}

export function BackpackWindow({ bag: receivedBag, battle, tutorial, potionUsesThisTurn, initialId, locked, boardSize, detail, onEdit, onUse, onClose }: Props) {
  // 旧サーバーは backpack を送らない。空の盤面は表示用にだけ使う。
  const bag = receivedBag ?? emptyPack
  const { catalog: potions } = usePotionCatalog()
  const { catalog: cards, names } = useCardCatalog()
  const outside = bag.items.filter(i => !i.position)
  const reward = bag.items.find(i => i.origin === 'RewardCard')
  const panel = useRef<HTMLElement>(null)
  const transfer = useRef<{ id: number; from: DOMRect } | null>(null)
  useLayoutEffect(() => {
    const pending = transfer.current
    if (!pending) return
    const piece = panel.current?.querySelector<HTMLElement>(`.pack-piece[data-item-id="${pending.id}"]`)
    if (!piece) return
    transfer.current = null
    flyIntoPack(piece, pending.from)
  }, [bag])
  const [selected, select] = useState<number | undefined>(initialId)
  const [hover, setHover] = useState<PackPosition>()
  const [mixed,setMixed]=useState<number[]>([])
  const [mixing, setMixing] = useState<number>()
  const [second, setSecond] = useState<number>()
  const [confirmation, confirm] = useState<PackItem[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const longestSide = Math.max(bag.width, bag.height)
  const compact = battle && longestSide <= 5
  // 最初から6×6の領域を確保する。内部上限までの大きな盤面も全マスを操作できるようにする。
  const size = Math.floor((boardSize ?? (battle ? 248 : 288)) / Math.max(6, longestSide))
  const mixUnit = boardSize ? 50 : 38
  const recipes = battle && mixing != null ? bag.recipes?.[mixing] : undefined
  const first = recipes ? bag.items.find(i => i.id === mixing) : undefined
  const modal = !!confirmation
  const disabled = busy || !!locked || modal || !receivedBag
  const { heldId, drag, grab, cancel, handlers } = usePackDrag(size, disabled, move)
  // 盤上では指先の品が1本目。逆順のレシピは探さず、離した時も同じ条件で判定する。
  function boardMix(id: number, overId?: number) {
    if (!battle || first || disabled || outside.length || overId == null || overId === id) return
    const pair = bag.recipes?.[overId]?.[id]
    if (!pair || (pair.draw && !bag.canDrawPotions)) return
    const base = bag.items.find(i => i.id === overId)
    if (base) return { base, pair }
  }
  const shortcut = drag && boardMix(drag.id, drag.overId)
  const ingredient = first && bag.items.find(i => i.id === (heldId ?? second))
  const recipe = shortcut?.pair ?? (ingredient && recipes?.[ingredient.id])
  const product = recipe?.resultId && potions?.[recipe.resultId]
  const result = recipe?.draw ? <b>ポーションを2本抽選</b> : product
    ? <b><img src={potionIcon(product.id)} alt="" />{product.name}{recipe?.copy && 'を複製'}</b>
    : null
  const drawBlocked = recipe?.draw && !bag.canDrawPotions
  const item = bag.items.find(i => i.id === (heldId ?? selected)) ?? outside.at(-1) ?? reward ?? bag.items[0]
  const tips = useMemo(() => new Map(bag.items.map(i => [i.id, i.card
    ? cardTooltipContent(i, cards, bag)
    : potionTooltipContent(i.definitionId, potions, potionUsesThisTurn?.[i.definitionId], i.brewed, i.shape),
  ])), [bag, cards, potions, potionUsesThisTurn])
  // 右の欄に出す品: 盤面・廃棄ゾーンで選んでいる品（調合の間は、選んだ素材。無ければ 1 本目）。
  const shown = first ? ingredient || first : item
  const shownTip = shown ? tips.get(shown.id) ?? null : null
  // 右の欄に出ている品は、カーソルを合わせても同じ説明を重ねて出さない。
  const tooltip = (i?: PackItem) => i && !drag && !busy && !modal && !(detail && i.id === shown?.id) ? tips.get(i.id) ?? null : null
  const mixRestriction = drawBlocked ? '図鑑でポーションを解放してください。' : null
  const useRestriction = battle && item
    ? outside.length ? '外の品を片付けてください' : bag.restrictions?.[item.id]
    : null
  const restriction = locked || (first ? mixRestriction : useRestriction)
  const battleOnly = !battle && item && !potions?.[item.definitionId]?.usableOutsideBattle
  const canTake = !!(battle && !first && item?.position && item.card && !disabled && !restriction)
  // 掴んだ品が同じ間は、ポインターの移動ごとに全マスの配置判定を繰り返さない。
  const board = useMemo(() => {
    const owners = new Map<number, PackItem>()
    for (const i of bag.items) {
      if (i.position && i !== first) for (const p of cells(i, i.position)) owners.set(p.y * bag.width + p.x, i)
    }
    // 置ける形が覆う各マスから、クリック時に使う左下座標を引けるようにする。
    // 下から上、左から右へ上書きすると、押したマス自体を左下にできる場合は必ずそれが残る。
    const placements = new Map<number, PackPosition>()
    if (item && !first) {
      for (let y = 0; y < bag.height; y++) {
        for (let x = 0; x < bag.width; x++) {
          const origin = { x, y }
          if (isSame(item.position, origin) || !fits(bag, item, origin)) continue
          for (const p of cells(item, origin)) placements.set(p.y * bag.width + p.x, origin)
        }
      }
    }
    return Array.from({ length: bag.width * bag.height }, (_, n) => {
      const p = { x: n % bag.width, y: bag.height - 1 - Math.floor(n / bag.width) }
      const key = p.y * bag.width + p.x
      const owner = owners.get(key)
      const placement = placements.get(key)
      // 空きマスだけを補正する。収納済みの品を押した時は、従来どおり選択を優先する。
      const clickTarget = owner ? p : placement ?? p
      return { p, owner, placement, clickTarget }
    })
  }, [bag, item, first])
  const target = first ? undefined : !drag ? hover : drag.position === 'hand' ? undefined : drag.position
  const validDrop = target && item && !isSame(item.position, target) && fits(bag, item, target)
  const preview = !disabled && !shortcut && target && item && (drag || validDrop) ? cells(item, target) : []
  const name = (i: PackItem) => i.card
    ? (names[i.definitionId] ?? i.definitionId) + (i.card.upgraded ? '+' : '')
    : potions?.[i.definitionId]?.name ?? i.definitionId

  function face(i: PackItem, unit: number) {
    // 通常のカード幅112pxと左上に張り出すコスト台座の余白を2マスに収める。
    return i.card
      ? <div className="pack-card" style={{ transform: 'scale(' + (2 * unit) / 128 + ')' }}>
          <Card {...packCard(i, cards, bag)} detailsDisabled ariaHidden />
        </div>
      : <img className="pack-icon" src={potionIcon(i.definitionId)} alt="" draggable={false} />
  }

  async function commit(edit: PackEdit, close = false) {
    if (busy || locked) return
    setBusy(true)
    setError('')
    setHover(undefined)
    try {
      await onEdit(edit)
      if (edit.action === 'mix') {
        setMixed([edit.itemId,edit.secondItemId])
        setMixing(undefined)
        select(edit.itemId)
      }
      if (close) onClose()
    } catch (err) {
      transfer.current = null
      setError(err instanceof Error ? err.message : '操作に失敗しました。')
    } finally {
      setBusy(false)
      confirm(undefined)
    }
  }

  function finish(discard: PackItem[]) {
    if (needsSorting(bag)) {
      void commit({ action: 'close', confirmed: discard.map(i => i.id), rewardCardId: reward?.id }, true)
    } else onClose()
  }
  function closeWindow() {
    if (busy) return
    cancel()
    if (first) {
      setError('')
      setMixing(undefined)
    } else if (confirmation) confirm(undefined)
    else if (locked && !outside.length) onClose()
    else if (outside.some(owned)) confirm(outside)
    else finish(outside)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Tab' && panel.current) {
        const target = panel.current.querySelector('.pack-confirm') ?? panel.current
        const buttons = Array.from(target.querySelectorAll<HTMLButtonElement>('button:enabled'))
        if (!buttons.length) return
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        e.preventDefault()
        buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus()
        return
      }
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      closeWindow()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })

  function move(id: number, position: PackPosition | 'hand' | null, overId?: number) {
    const moving = bag.items.find(i => i.id === id)
    if (!moving || disabled) return
    // 1本目は確定まで表示だけ移し、2本の変更を1命令で保存する。
    if (first) {
      if (position !== null) return
      const pair = recipes?.[id]
      if (!pair || (pair.draw && !bag.canDrawPotions)) {
        setError(pair?.draw ? '図鑑でポーションを解放してください。' : 'この素材は調合できません。')
        return
      }
      void commit({ action: 'mix', itemId: first.id, secondItemId: id })
      return
    }
    if (position === 'hand') {
      if (canTake && id === item.id) void commit({ action: 'addToHand', itemId: id }, true)
      return
    }
    const mix = boardMix(id, overId)
    if (mix) {
      void commit({ action: 'mix', itemId: mix.base.id, secondItemId: id })
      return
    }
    if (position ? isSame(moving.position, position) : !moving.position) return
    if (position && !fits(bag, moving, position)) {
      setError('ここには置けません。')
      return
    }
    select(id)
    if (position && !moving.position) {
      const tray = panel.current?.querySelector<HTMLElement>(`.pack-tray [data-item-id="${id}"]`)
      if (tray) transfer.current = { id, from: tray.getBoundingClientRect() }
    }
    void commit({ action: 'move', itemId: id, position })
  }

  function pick(i: PackItem) {
    setError('')
    select(i.id)
  }

  function footprint(i: PackItem, unit: number, mode: 'tray' | 'drag') {
    const irregular = i.shape.includes('.')
    // 廃棄ゾーンではカードの四辺からマスの区切りが見えるように余白を取る。
    const artSize = mode === 'tray' && i.card ? unit * 0.78 : unit
    return <>
      {cells(i, { x: 0, y: 0 }).map(({ x, y }, index) => (
        <div key={index} className={`pack-${mode}-cell`}
          style={{ left: x * unit, bottom: y * unit, width: unit, height: unit }}>
          {index === 0 && irregular && face(i, unit)}
        </div>
      ))}
      {!irregular && face(i, artSize)}
    </>
  }

  // 盤上ではドロップと同じ左下座標に吸着。盤外では掴んだマスをカーソルの下に置く。
  const ghost = drag && item?.id === drag.id && <div className="pack-drag" aria-hidden="true"
    data-fit={shortcut ? 'mix' : target ? validDrop ? 'valid' : 'invalid' : undefined}
    style={{
      left: target ? target.x * size : drag.left,
      bottom: target ? target.y * size : drag.bottom,
      ...dimensions(item, size),
    }}>
    {footprint(item, size, 'drag')}
  </div>
  return <div className={'pack-layer' + (battle ? ' is-battle' : '') + (compact ? ' is-compact' : '')} {...handlers}
    data-dragging={!!drag || undefined}
    onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) closeWindow() }}>
    <section ref={panel} role="dialog" aria-modal="true" aria-label="バックパック" className="pack-panel" data-detail={detail || undefined}>
      <header inert={modal}>
        <img src={relicIcon('wide_backpack')} alt="" />バックパック
        <span>{capacity(receivedBag)}</span>
      </header>
      {shortcut && !detail && <div className="pack-mix-hint"><MixPreview recipe={shortcut.pair} uses={potionUsesThisTurn} /></div>}
      <div className="pack-board" inert={modal} onMouseLeave={() => setHover(undefined)}
        style={{ gridTemplateColumns: 'repeat(' + bag.width + ', ' + size + 'px)', gridAutoRows: size, '--pack-cell': size + 'px' } as CSSProperties}>
        {board.map(({ p, owner, placement, clickTarget }) => (
          <PackSlot key={p.x + '-' + p.y} tooltip={tooltip(owner)} disabled={busy || !receivedBag || (!!first && (!owner || !recipes?.[owner.id]))}
            aria-label={(owner ? name(owner) : '空き') + ' ' + (p.x + 1) + '列 ' + (p.y + 1) + '行'}
            data-pack-x={p.x} data-pack-y={p.y} data-pack-owner={owner?.id}
            data-held={owner ? owner.card ? 'card' : 'item' : undefined}
            data-active={owner && (first ? ingredient : item)?.id === owner.id || undefined}
            data-ingredient={owner && !!recipes?.[owner.id] || undefined}
            data-possible={!!placement && !disabled || undefined}
            data-preview={preview.some(c => isSame(c, p)) ? validDrop ? 'valid' : 'invalid' : undefined}
            onMouseEnter={() => setHover(owner && owner.id !== selected ? undefined : clickTarget)}
            onPointerDown={event => { if (owner) grab(event, owner, p) }}
            onClick={() => {
              if (first) {
                setError('')
                setSecond(owner?.id)
                return
              }
              // 選択済みの品は、自身と一部重なる場所にもクリックでずらせる。
              if (owner && (owner.id !== selected || !isSame(placement ?? null, p))) pick(owner)
              else if (item) move(item.id, clickTarget)
            }} />
        ))}
        {bag.items.map(i => {
          if (!i.position || i === first) return null
          // 穴のある品は最初の占有マスにだけ絵を置き、穴に入った別の品を隠さない。
          const irregular = i.shape.includes('.')
          const anchor = irregular ? cells(i, i.position)[0] : i.position
          const bounds = irregular ? { width: size, height: size } : dimensions(i, size)
          return <div key={i.id} className="pack-piece" data-mixed={i.brewed && mixed.includes(i.id)||undefined} onAnimationEnd={()=>setMixed([])} data-item-id={i.id} data-lifted={drag?.id === i.id || undefined}
            style={{ left: anchor.x * size, bottom: anchor.y * size, ...bounds }}>
            {face(i, size)}
            {i.brewed && <span className="pack-brewed">調合品</span>}
          </div>
        })}
        {!drag && (first ? ingredient && selectionFrame(ingredient, size) : item?.position && selectionFrame(item, size))}
        {shortcut && selectionFrame(shortcut.base, size)}
        {target && ghost}
      </div>
      {first ? <div className="pack-tray pack-mixer" role="group" aria-label="調合領域"
        data-drop={drag?.position === null && !!recipe && !drawBlocked || undefined}>
        <strong>調合</strong>
        <div className="pack-tray-items">
          <PackSlot data-item-id={first.id} tooltip={tooltip(first)} aria-label={name(first)}
            style={dimensions(first, mixUnit)} title="調合を取り消す" onClick={closeWindow}>
            {footprint(first, mixUnit, 'tray')}
          </PackSlot>
        </div>
        <span aria-hidden="true">＋</span>
        <button type="button" className="pack-product" aria-live="polite"
          disabled={disabled || !recipe || drawBlocked}
          onClick={() => ingredient && move(ingredient.id, null)}>
          <span>素材をここにドラッグ</span>
          {result ?? <small>または素材を選んでここを押す</small>}
        </button>
      </div> : receivedBag ? <div className="pack-tray" inert={modal}
        data-drop={drag?.position === null && !!item?.position || undefined}>
        <strong>廃棄</strong>
        <div className="pack-tray-items">
          {outside.map(i => {
            const unit = Math.min(boardSize ? 56 : 44, Math.floor((battle && !boardSize ? 84 : 96) / i.shape.split('/').length))
            return <PackSlot key={i.id} data-item-id={i.id} tooltip={tooltip(i)} disabled={busy}
              aria-label={name(i)} aria-pressed={item?.id === i.id}
              data-lifted={drag?.id === i.id || undefined}
              style={dimensions(i, unit)}
              onPointerDown={event => grab(event, i)} onClick={() => pick(i)}>
              {footprint(i, unit, 'tray')}
              {item?.id === i.id && !drag && selectionFrame(i, unit)}
            </PackSlot>
          })}
        </div>
      </div> : <div className="pack-reason" role="status">
        バックパックの情報が届いていません。<br />サーバーの更新後に再読み込みしてください。
      </div>}
      <footer className="pack-controls" inert={modal}>
        {item && (error || restriction) && <div className="pack-reason" role="status">{error || restriction}</div>}
        <div className="pack-actions">
          <div className="pack-context">
            {!first && item && (item.card ? battle && <button type="button" className="pack-primary" disabled={!canTake}
              onClick={() => move(item.id, 'hand')}>手札に加える</button>
              : <button type="button" className="pack-primary" disabled={busy || !!restriction || battleOnly}
                title={battleOnly ? '戦闘中のみ使用できます' : undefined}
                onClick={() => onUse ? onUse(item.id) : void commit({ action: 'use', itemId: item.id })}>使用</button>)}
            {!first && battle && item && bag.recipes?.[item.id] && <button type="button" className="pack-mix"
              disabled={disabled || !Object.keys(bag.recipes[item.id]).length}
              title="調合領域に移す"
              onClick={() => { setError(''); setSecond(undefined); setMixing(item.id) }}>調合</button>}
          </div>
          <button type="button" className="pack-close" autoFocus disabled={busy} onClick={closeWindow}>{first ? '取消' : '閉じる'}</button>
        </div>
      </footer>
      {detail && <aside className="pack-detail" aria-label="選んでいる品の説明" inert={modal}>
        {shortcut ? <MixPreview recipe={shortcut.pair} uses={potionUsesThisTurn} />
          : shownTip ? <TooltipPanel content={shownTip} />
          : <p className="pack-detail-empty">品を選ぶと、ここに説明が出ます。</p>}
      </aside>}
      {confirmation && <div className="pack-confirm" role="alertdialog" aria-label="外の品の確認">
        <strong>この品を廃棄しますか？</strong>
        <p>{confirmation.filter(owned).map(name).join('、')}</p>
        <div className="pack-actions"><button type="button" autoFocus disabled={busy} onClick={() => confirm(undefined)}>戻る</button>
          <button type="button" className="pack-danger" disabled={busy || !!locked}
            onClick={() => finish(confirmation)}>廃棄して閉じる</button></div>
      </div>}
      {tutorial && <aside className="pack-lesson" aria-label="バックパックの使い方">
        <strong>歌言つかさ</strong>
        <p>消耗品を手に入れると、まず下の領域に出るよ。<br />
          それを上のバックパックに入れると保存できるの！</p>
        <p data-current={!!outside.length}>① 下の領域の薬を選んで緑のマスへ。<br />
          入れるマスを押すか、ドラッグで入れよう！</p>
        <p data-current={!outside.length}>② しまったら、中の消耗品を使ってみよう。<br />
          選んで「使用」！回復するキャラを選んでね！</p>
        <p>カードも入手方法によってはここに入れられるよ！<br />
          バトル中に「手札に加える」で取り出せるの！<br />
          そのかわり、そのバトルが終わると消えちゃうんだ～。</p>
      </aside>}
    </section>
    {canTake && heldId === item.id && <div className="pack-hand-drop" aria-hidden="true"
      data-drop={drag?.position === 'hand' || undefined}>
      <span>手札に加える</span>
    </div>}
    {!target && ghost}
  </div>
}
