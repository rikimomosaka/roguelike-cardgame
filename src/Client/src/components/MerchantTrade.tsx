import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { MerchantCommand } from '../api/merchant'
import type { MerchantTradeDto, MerchantTradeItem, RunStateDto } from '../api/types'
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { useCharacterCatalog } from '../hooks/useCharacterCatalog'
import { useRelicCatalog } from '../hooks/useRelicCatalog'
import { cardArt, portrait, potionIcon, relicIcon } from '../presentation/assets'
import { canFit } from './packLayout'
import { CardDesc } from './CardDesc'
import './MerchantTrade.css'

export type TradeControls = {
  run: RunStateDto
  memberId?: string
  now: number
  busy: boolean
  submit: (command: MerchantCommand) => Promise<boolean>
}

function TradeDialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    if (el.showModal) el.showModal()
    else el.open = true
    return () => el.close?.()
  }, [])
  return (
    <dialog ref={dialog} className="merchant-dialog" aria-label={title} onCancel={close}
      onKeyDown={event => event.stopPropagation()}>
      <h3>{title}</h3>
      {children}
      <button type="button" onClick={close}>戻る</button>
    </dialog>
  )
}

function useGoods(run: RunStateDto) {
  const { names, catalog: cards } = useCardCatalog()
  const { catalog: relics } = useRelicCatalog()
  const { catalog: potions } = usePotionCatalog()
  const label = ({ kind, id }: MerchantTradeItem) => kind === 'relic' ? relics?.[id]?.name ?? id
    : kind === 'potion' ? potions?.[id]?.name ?? id
      : names[id] ?? id
  const full = (item: MerchantTradeItem, backpack = run.backpack) =>
    item.kind === 'potion' && !canFit(backpack, potions?.[item.id]?.shape ?? '#')
  return { label, full, cards, names, potions, relics }
}

function actingMember({ run, memberId }: TradeControls) {
  return run.room?.myMemberId ?? memberId ?? run.hostMemberId ?? run.partyMembers?.[0]?.memberId
}

const warning = 'バックパックがいっぱいです。入らない場合は廃棄ゾーンに置きます。捨てても返金されません。'

export function TradeButtons({ controls, item }: { controls: TradeControls; item: MerchantTradeItem }) {
  const { run, submit, busy } = controls
  const { label, full, potions } = useGoods(run)
  const { names } = useCharacterCatalog()
  const [dialog, setDialog] = useState<{ action: 'gift' | 'ask'; item: MerchantTradeItem } | null>(null)
  if ((run.partyMembers?.length ?? 0) < 2) return null
  const room = run.room
  const me = actingMember(controls)
  const others = (run.partyMembers ?? []).filter(m => m.memberId !== me && m.activeMerchant)
  // ルームのCPUに限って本人に代わり決済する。ソロは全キャラの店へ切り替えられる。
  const direct = others.filter(m => room && m.controlMode === 'Cpu')
  const seats = room ? room.seats.filter(s => s.connected &&
    others.some(m => m.memberId === s.memberId && m.controlMode === 'Human'))
    : others.map(m => ({ memberId: m.memberId, accountId: names[m.characterId] ?? m.characterId }))
  const reserved = run.activeMerchant?.trades?.some(t => t.kind === item.kind && t.id === item.id && Date.parse(t.expiresAt) > controls.now)
  const locked = busy || reserved || (seats.length === 0 && direct.length === 0) ||
    (item.kind === 'potion' && !potions?.[item.id])
  const close = () => setDialog(null)
  async function send(command: MerchantCommand) {
    if (await submit(command)) close()
  }
  function ask(choice: MerchantTradeItem) {
    if (direct.length || full(choice)) setDialog({ action: 'ask', item: choice })
    else void send({ path: 'reserve', item: choice })
  }
  const choice = dialog?.item
  const gift = dialog?.action === 'gift'
  return (
    <div className="merchant-actions">
      <button type="button" disabled={locked} onClick={() => ask(item)}>ねだる</button>
      <button type="button" disabled={locked || run.gold < item.price}
        onClick={() => setDialog({ action: 'gift', item })}>おごる</button>
      {choice && (
        <TradeDialog title={gift ? 'おごる相手を選ぶ' : direct.length ? '支払う味方を選ぶ' : '消耗品をねだる'} close={close}>
          <p>{label(choice)} {choice.price} G</p>
          {direct.length > 0 && <p>支払う人は{gift ? '自分' : '選んだ味方'}です。次の相手を選ぶとすぐに決済します。</p>}
          {direct.map(target => {
            const owned = gift && choice.kind === 'relic' && target.relics.includes(choice.id)
            const poor = (gift ? run.gold : target.gold) < choice.price
            const overflow = full(choice, gift ? target.backpack : run.backpack)
            const name = names[target.characterId] ?? target.memberId
            return <div key={target.memberId}>
              {overflow && <p>{gift ? name : '自分'}の{warning}</p>}
              <button type="button" disabled={busy || owned || poor}
                onClick={() => void send({ path: 'reserve', item: choice, immediateMemberId: target.memberId,
                  recipientId: gift ? target.memberId : undefined, confirmFull: overflow })}>
                <img src={portrait(target.characterId)} alt="" />{name}（{target.gold} G）
                {owned ? '所持済み' : poor ? 'ゴールド不足' : overflow ? '了承して決済' : '決済'}
              </button>
            </div>
          })}
          {gift && seats.length > 0 && <p>相手が受け取ると決済します。予約は2分間です。</p>}
          {gift && seats.map(seat => {
            const target = others.find(m => m.memberId === seat.memberId)!
            const owned = choice.kind === 'relic' && target.relics.includes(choice.id)
            return <button type="button" key={seat.memberId} disabled={busy || owned}
              onClick={() => void send({ path: 'reserve', item: choice, recipientId: seat.memberId })}>
              <img src={portrait(target.characterId)} alt="" />{seat.accountId}{owned ? '（所持済み）' : ''}
            </button>
          })}
          {!gift && seats.length > 0 && <>
            {full(choice) && <p>{warning}</p>}
            <button type="button" disabled={busy} onClick={() =>
              void send({ path: 'reserve', item: choice, confirmFull: full(choice) })}>
              {full(choice) ? '了承してねだる' : '在席中の味方にねだる'}
            </button>
          </>}
        </TradeDialog>
      )}
    </div>
  )
}

export function TradeBoard({ controls }: { controls: TradeControls }) {
  const { run, busy, submit } = controls
  const { label, full, names, cards, potions, relics } = useGoods(run)
  const [confirm, setConfirm] = useState<string | null>(null)
  const { names: heroes } = useCharacterCatalog()
  const myMemberId = actingMember(controls)
  const entries = (run.partyMembers ?? []).flatMap(member => (member.activeMerchant?.trades ?? [])
    .filter(t => Date.parse(t.expiresAt) > controls.now &&
      (!t.recipientId || t.recipientId === myMemberId || member.memberId === myMemberId))
    .map(trade => ({ member, trade })))
  if (entries.length === 0) return null
  const who = (id: string) => {
    const hero = run.partyMembers?.find(m => m.memberId === id)?.characterId
    return run.room?.seats.find(s => s.memberId === id)?.accountId ?? (hero && (heroes[hero] ?? hero)) ?? id
  }
  const resolve = async (t: MerchantTradeDto, action: 'pay' | 'accept' | 'cancel', confirmFull = false) => {
    if (action === 'accept' && full(t) && !confirmFull) { setConfirm(t.tradeId); return }
    if (await submit({ path: 'resolve', tradeId: t.tradeId, price: t.price, action, confirmFull })) setConfirm(null)
  }
  return (
    <section className="merchant-board" aria-label="味方との取引" aria-live="polite">
      <header>味方との取引 <span>予約は2分間</span></header>
      {entries.map(({ member, trade: t }) => {
        const mine = member.memberId === myMemberId
        const status = mine ? (t.recipientId ? who(t.recipientId) + ' に提示中' : '支払い待ち')
          : who(member.memberId) + (t.recipientId ? ' からのおごり' : ' からのお願い')
        const icon = t.kind === 'potion' ? potionIcon(t.id) : t.kind === 'relic' ? relicIcon(t.id) : cardArt(t.id, member.characterId)
        const effect = t.kind === 'potion' ? potions?.[t.id]?.description
          : t.kind === 'relic' ? relics?.[t.id]?.effectText || relics?.[t.id]?.description
            : cards?.[t.id]?.description
        return (
          <article key={t.tradeId}>
            <div><img src={portrait(member.characterId)} alt={who(member.memberId)} />{status}</div>
            <div>{icon && <img src={icon} alt="" />}<strong>{label(t)}</strong><b>{t.price} G</b></div>
            {effect && <details><summary>効果を見る</summary><CardDesc text={effect} cardNames={names} compress={false} /></details>}
            <div>
              {!mine && (t.recipientId
                ? <button type="button" disabled={busy} onClick={() => void resolve(t, 'accept')}>受け取る</button>
                : <button type="button" disabled={busy || run.gold < t.price} onClick={() => void resolve(t, 'pay')}>
                    {run.gold < t.price ? 'ゴールド不足' : '支払う'}</button>)}
              {(mine || t.recipientId) && <button type="button" disabled={busy} onClick={() => void resolve(t, 'cancel')}>
                {mine ? '取り消す' : '断る'}</button>}
            </div>
            {confirm === t.tradeId && <TradeDialog title="消耗品を受け取る" close={() => setConfirm(null)}>
              <p>{label(t)} {t.price} G</p>
              <p>{warning}</p>
              <button type="button" disabled={busy} onClick={() => void resolve(t, 'accept', true)}>了承して受け取る</button>
            </TradeDialog>}
          </article>
        )
      })}
    </section>
  )
}
