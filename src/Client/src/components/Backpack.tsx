import { useEffect, useRef, useState } from 'react'
import type { BackpackDto, PackEdit, PackItem, PackPosition } from '../api/types'
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { cardArt, potionIcon, relicIcon, systemIcon } from '../presentation/assets'
import { CardDesc } from './CardDesc'
import { cells, emptyPack, fits, needsSorting, spaceLeft } from './packLayout'
import './Backpack.css'

export function BackpackButton({ bag, battle, onClick }: {
  bag?: BackpackDto; battle?: boolean; onClick: () => void
}) {
  const free = bag ? spaceLeft(bag) : '—'
  return <button type="button" aria-label="バックパック" onClick={onClick}
    className={'pack-button' + (battle ? ' pack-button--battle' : '')}>
    <img src={relicIcon('wide_backpack')} alt="" draggable={false} />
    <span>空き {free}</span>
  </button>
}

type Props = {
  bag: BackpackDto | undefined
  battle?: boolean
  initialId?: number
  locked?: string
  onEdit: (edit: PackEdit) => Promise<void>
  onUse?: (id: number) => void
  onClose: () => void
}

export function BackpackWindow({ bag: receivedBag, battle, initialId, locked, onEdit, onUse, onClose }: Props) {
  // 旧サーバーは backpack を送らない。空の盤面は表示用にだけ使う。
  const bag = receivedBag ?? emptyPack
  const { catalog: potions } = usePotionCatalog()
  const { catalog: cards, names } = useCardCatalog()
  const outside = bag.items.filter(i => !i.position)
  const reward = bag.items.find(i => i.origin === 'RewardCard')
  const panel = useRef<HTMLElement>(null)
  const [selected, select] = useState<number | undefined>(initialId)
  const [hover, setHover] = useState<PackPosition>()
  const [confirmation, confirm] = useState<PackItem[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const item = bag.items.find(i => i.id === selected) ?? outside.at(-1) ?? reward ?? bag.items[0]
  const isCard = !!item?.card
  const card = isCard ? cards?.[item.definitionId] : null
  const potion = item && !isCard ? potions?.[item.definitionId] : null
  const runtime = item && bag.cards?.[item.id]
  const cost = runtime?.currentCost ?? (item?.card?.upgraded ? card?.upgradedCost : card?.cost)
  const description = (item?.card?.upgraded ? runtime?.adjustedUpgradedDescription ?? card?.upgradedDescription : null)
    ?? runtime?.adjustedDescription ?? card?.description ?? potion?.description
  const reason = locked || (battle
    ? outside.length ? '外の品を片付けてください' : item && bag.restrictions?.[item.id]
    : !potion?.usableOutsideBattle ? '戦闘中のみ使用できます' : null)
  const compact = battle && Math.max(bag.width, bag.height) <= 5
  const positions = Array.from({ length: bag.width * bag.height }, (_, i) =>
    ({ x: i % bag.width, y: bag.height - 1 - Math.floor(i / bag.width) }))
  const preview = hover && item && fits(bag, item, hover) ? cells(item, hover) : []
  const name = (i: PackItem) => i.card
    ? (names[i.definitionId] ?? i.definitionId) + (i.card.upgraded ? '+' : '')
    : potions?.[i.definitionId]?.name ?? i.definitionId
  const image = (i: PackItem) => i.card ? cardArt(i.definitionId) ?? systemIcon('deck') : potionIcon(i.definitionId)
  const isSame = (a: PackPosition | null, b: PackPosition) => a?.x === b.x && a.y === b.y
  const ownerAt = (p: PackPosition) => bag.items.find(i => i.position && cells(i, i.position).some(c => isSame(c, p)))

  async function commit(edit: PackEdit, close = false) {
    if (busy || locked) return
    setBusy(true)
    setError('')
    setHover(undefined)
    try {
      await onEdit(edit)
      if (close) onClose()
    } catch (err) {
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
    if (confirmation) confirm(undefined)
    else if (locked && !outside.length) onClose()
    else if (outside.length) confirm(outside)
    else finish([])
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

  function tap(p: PackPosition) {
    const other = ownerAt(p)
    if (other && other.id !== item?.id) { setError(''); select(other.id); return }
    if (!item || locked || isSame(item.position, p)) return
    if (!fits(bag, item, p)) { setError('左下を基準に、形が収まる場所を選んでください。'); return }
    void commit({ action: 'move', itemId: item.id, position: p })
  }

  return <div className={'pack-layer' + (compact ? ' is-compact' : '')}
    onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) closeWindow() }}>
    <section ref={panel} role="dialog" aria-modal="true" aria-label="バックパック" className="pack-panel">
      <header inert={!!confirmation}><img src={relicIcon('wide_backpack')} alt="" />バックパック
        <span>空き {receivedBag ? `${spaceLeft(bag)} / ${bag.width * bag.height}` : '—'}</span>
        <button type="button" autoFocus disabled={busy} onClick={closeWindow}>閉じる</button>
      </header>
      <div className="pack-layout" inert={!!confirmation}>
        <div className="pack-board" onMouseLeave={() => setHover(undefined)}
          style={{ gridTemplateColumns: 'repeat(' + bag.width + ', 1fr)', width: bag.width * (compact ? 46 : 49) }}>
          {positions.map(p => {
            const held = ownerAt(p)
            const anchor = held?.position && isSame(cells(held, held.position)[0], p)
            const valid = item && !locked && !isSame(item.position, p) && fits(bag, item, p)
            return <button type="button" key={p.x + '-' + p.y} disabled={busy || !receivedBag}
              aria-label={(held ? name(held) : '空き') + ' ' + (p.x + 1) + '列 ' + (p.y + 1) + '行'}
              data-held={held ? held.card ? 'card' : 'item' : undefined}
              data-active={held && item?.id === held.id || undefined}
              data-possible={valid || undefined}
              data-preview={preview.some(c => isSame(c, p)) || undefined}
              onMouseEnter={() => setHover(p)} onClick={() => tap(p)}>
              {held && anchor && <img src={image(held)} alt="" draggable={false}
                style={held.shape.includes('.') ? undefined : {
                  width: held.shape.split('/')[0].length * 100 + '%',
                  height: held.shape.split('/').length * 100 + '%',
                }} />}
            </button>
          })}
        </div>
        <div className="pack-info">
          {item ? <>
            <div className="pack-name"><img src={image(item)} alt="" />{name(item)}</div>
            <div className="pack-kind">{isCard ? 'カード　コスト ' + (cost ?? 'X') : '消耗品'}
              {'　' + item.shape.split('/')[0].length + '×' + item.shape.split('/').length}
              {runtime?.comboContinues && '　コンボ継続'}</div>
            <div className="pack-description"><CardDesc text={description ?? ''} cardNames={names} /></div>
            {isCard && <div className="pack-keyword">{item.consumable ? '消耗' : '収納すると消耗'} · 使用後に消滅</div>}
            <div className="pack-reason">{reason ?? (battle && bag.targets?.[item.id] ? '使う相手を選べます' : '使用できます')}</div>
            <div className="pack-actions">
              <button type="button" className="pack-primary" disabled={busy || !!reason}
                onClick={() => onUse ? onUse(item.id) : void commit({ action: 'use', itemId: item.id })}>使う</button>
              {item.position && <button type="button" disabled={busy || !!locked}
                onClick={() => void commit({ action: 'move', itemId: item.id, position: null })}>外に出す</button>}
              {reward && <button type="button" disabled={busy || !!locked}
                onClick={() => void commit({ action: 'reselect', itemId: reward.id }, true)}>選び直す</button>}
            </div>
          </> : receivedBag
            ? <p>中は空です。<br />報酬で消耗品やカードを探しましょう。</p>
            : <p>バックパックの情報が届いていません。<br />サーバーの更新後に再読み込みしてください。</p>}
        </div>
      </div>
      {receivedBag && <div className="pack-tray" inert={!!confirmation}>
        <strong>仮置き</strong>
        {outside.length === 0 && <span>ここに出した品は閉じると失います</span>}
        {outside.map(i => <button key={i.id} type="button" aria-pressed={item?.id === i.id}
          onClick={() => select(i.id)}><img alt="" src={image(i)} />{name(i)}</button>)}
      </div>}
      {receivedBag && <footer>{error || locked || (outside.length ? '失いたくない品は閉じる前に収納してください。' : '品を選び、移動先の左下のマスを押してください。')}</footer>}
      {confirmation && <div className="pack-confirm" role="alertdialog" aria-label="外の品の確認">
        <strong>外の品を手放しますか？</strong>
        <p>{confirmation.map(name).join('、')}</p>
        {confirmation.some(i => i.origin === 'Merchant' || i.origin === 'Event') && <span>支払ったゴールドは戻りません。</span>}
        <div className="pack-actions"><button type="button" autoFocus disabled={busy} onClick={() => confirm(undefined)}>戻る</button>
          <button type="button" className="pack-danger" disabled={busy || !!locked}
            onClick={() => finish(confirmation)}>手放して閉じる</button></div>
      </div>}
    </section>
  </div>
}
