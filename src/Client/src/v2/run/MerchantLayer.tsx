// src/Client/src/v2/run/MerchantLayer.tsx
// 商人。店の景色の上に品と値札を並べ、選んだ品の説明と「購入する」は、下の会話の窓に出す。
// 品は、カーソルを合わせて止めるか、押すと選べる。選んだ品はいつも 1 つで、枠・説明・買うボタンがそろって替わる（出ている品 = 買う品）。
// 用語の説明は、どの品も覆わないように、棚の右の決まった所に出す。
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { buyFromMerchant, discardAtMerchant, leaveMerchant } from '../../api/merchant'
import type { MerchantInventoryDto, MerchantOfferDto } from '../../api/types'
import { CardDesc, extractCardDescRefs } from '../../components/CardDesc'
import { useCardCatalog, usePotionCatalog } from '../../hooks/useCardCatalog'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { usePresentationSettings } from '../../presentation'
import { potionIcon, relicIcon, systemIcon } from '../../presentation/assets'
import { CardPick, CardTerms } from '../ui/CardFace'
import { HOLD_MS } from '../ui/cardNote'
import { CompareButton } from '../ui/CompareButton'
import { DeckSelectSheet } from '../ui/DeckSelectSheet'
import { prepareFlight } from '../ui/flight'
import { useKvSound } from '../ui/kvHooks'
import { PixelNumber } from '../ui/PixelNumber'
import { Typed } from '../ui/Typed'
import { useRest } from '../ui/useRest'
import { useShelfScale } from '../ui/useStageSize'
import type { RunTools } from './runTools'
import { Scene } from './Scene'

type Kind = 'card' | 'relic' | 'potion'
type Pick = { kind: Kind; id: string }

/** 長い名前は、小さい画面では「〜」と「ポーション」の間で 2 行に分ける。 */
function breakable(name: string): ReactNode {
  const cut = name.search(/(?:ポーション|ソード)$/)
  return cut > 0 ? <>{name.slice(0, cut)}<wbr />{name.slice(cut)}</> : name
}

function PriceTag({ price, poor }: { price: number; poor: boolean }) {
  return (
    <span className="kv-price" data-poor={poor ? 'true' : undefined}>
      <img src={systemIcon('gold')} alt="" draggable={false} width={16} height={16} />
      <PixelNumber value={price} tone={poor ? 'ruby' : 'gold'} />
    </span>
  )
}

/** 文に出てくる用語の説明。無ければ、何も出さない。 */
function Terms({ name, text }: { name: string; text: string }) {
  const { names } = useCardCatalog()
  const refs = useMemo(() => extractCardDescRefs(text, names), [names, text])
  return refs.length > 0 && <div className="kv-note" role="note" aria-label={`${name}の用語`}><CardTerms refs={refs} /></div>
}

export function MerchantLayer({ tools, inventory, onClose }: { tools: RunTools; inventory: MerchantInventoryDto; onClose: () => void }) {
  const { accountId, busy, perform, run } = tools
  const { names: cardNames, catalog: cards } = useCardCatalog()
  const { catalog: relics } = useRelicCatalog()
  const { catalog: potions } = usePotionCatalog()
  const sound = useKvSound()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const scale = useShelfScale(1.36, 1.44)
  const shopRef = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<Pick | null>(null)
  /** 選んだ札の、強化した姿を見ている。 */
  const [compared, setCompared] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  /** 礼を言う品（'discard' は、カードの削除）。薬を入れずに閉じて取り消すと、品は棚へ戻る。 */
  const [bought, setBought] = useState<Pick | 'discard' | null>(null)
  const buyRef = useRef<HTMLButtonElement>(null)
  /** キーで品を選んだ（次に、買うボタンへ移る）。 */
  const byKey = useRef(false)
  /** 買うボタンを、押し始めた時のこと。離すまでに品・値段・手持ちが変わっていたら、買わない。 */
  const pressed = useRef<{ deal: string; touch: boolean; at: number } | null>(null)
  /** 買う命令の返事を待っている。 */
  const buying = useRef(false)

  /** 削除を頼もうとして、断られた（下の窓の文を替える）。 */
  const [refused, setRefused] = useState(false)
  /** 足りない分。足りていれば 0。 */
  const lack = (price: number) => Math.max(0, price - run.gold)
  const discardLack = lack(inventory.discardPrice)
  const nameOf = (kind: Kind, id: string) => kind === 'card' ? cardNames[id] ?? id
    : kind === 'relic' ? relics?.[id]?.name ?? id : potions?.[id]?.name ?? id
  const descOf = (kind: Kind, id: string, upgraded = false) => kind === 'card' ? (upgraded && cards?.[id]?.upgradedDescription) || (cards?.[id]?.description ?? '')
    : kind === 'relic' ? relics?.[id]?.effectText || relics?.[id]?.description || '' : potions?.[id]?.description ?? ''
  const offers: Readonly<Record<Kind, readonly MerchantOfferDto[]>> = {
    card: inventory.cards, relic: inventory.relics, potion: inventory.potions,
  }
  const offer = picked ? offers[picked.kind].find(item => item.id === picked.id && !item.sold) : undefined
  const same = (kind: Kind, id: string) => picked?.kind === kind && picked.id === id
  const pick = (next: Pick | null) => {
    setRefused(false)
    setCompared(false)
    setPicked(next)
  }
  /** 手に取る（もう手に取っている品なら、そのまま）。 */
  const look = (kind: Kind, id: string) => { if (!same(kind, id)) pick({ kind, id }) }
  const resting = useRest((key) => {
    const [kind, id] = key.split(':') as [Kind, string]
    look(kind, id)
  })
  /** 押して選んだ。キーの時は、買うボタンへ移る（ほかの品を通って行くと、選んだ品が替わってしまうので）。 */
  function choose(kind: Kind, id: string) {
    byKey.current = !!document.activeElement?.matches(':focus-visible')
    look(kind, id)
    if (same(kind, id)) moveOn()
  }
  function moveOn() {
    if (byKey.current) buyRef.current?.focus()
    byKey.current = false
  }
  useEffect(moveOn, [picked])

  /** 削除を頼む。足りない時も押せて、いくら足りないかを店の人が言う。 */
  function askDiscard() {
    pick(null)
    setRefused(discardLack > 0)
    if (discardLack > 0) sound.se('error')
    else setDiscarding(true)
  }

  /** 今の取引の中身。 */
  const deal = picked && offer ? `${picked.kind}:${picked.id}:${offer.price}:${run.gold}` : ''
  function pressBuy({ pointerType, timeStamp }: PointerEvent) {
    pressed.current = { deal, touch: pointerType === 'touch', at: timeStamp }
  }
  function releaseBuy({ detail, timeStamp }: MouseEvent) {
    const from = pressed.current
    pressed.current = null
    // キーで押した時（detail が 0）は、押し始めと離した時が同じ。
    if (detail > 0 && (!from || from.deal !== deal || (from.touch && timeStamp - from.at > HOLD_MS))) return
    void buy()
  }

  async function buy() {
    if (!picked || !offer || buying.current) return
    const { kind, id } = picked
    const launch = prepareFlight(shopRef.current?.querySelector('[aria-pressed="true"] .kv-cardslot, [aria-pressed="true"] img'), motion)
    buying.current = true
    const done = await perform('取引に失敗しました。もう一度お試しください。', () => buyFromMerchant(accountId, { kind, id }))
    buying.current = false
    if (!done) return
    sound.se('purchase')
    launch(kind === 'card' ? 'deck' : kind === 'relic' ? 'relics' : 'pack')
    pick(null)
    setBought({ kind, id })
  }

  const goods = (kind: 'relic' | 'potion', item: MerchantOfferDto): ReactNode => (
    <li key={`${kind}:${item.id}`}>
      <button type="button" className="kv-good" data-sold={item.sold ? 'true' : undefined} data-poor={!item.sold && lack(item.price) > 0 ? 'true' : undefined} aria-pressed={same(kind, item.id)}
        disabled={busy || item.sold} aria-label={item.sold ? `${nameOf(kind, item.id)}（売切）` : `${nameOf(kind, item.id)} ${item.price}ゴールド${lack(item.price) > 0 ? '（ゴールド不足）' : ''}`}
        {...resting(`${kind}:${item.id}`)} onClick={() => choose(kind, item.id)}>
        <span className="kv-good__slot" aria-hidden="true">
          {item.sold ? <span className="kv-shop__sold">売切</span>
            : <img src={kind === 'relic' ? relicIcon(item.id) : potionIcon(item.id)} alt="" draggable={false} width={64} height={64} />}
        </span>
        <span className="kv-good__name">{item.sold ? '' : breakable(nameOf(kind, item.id))}</span>
        {!item.sold && <PriceTag price={item.price} poor={lack(item.price) > 0} />}
      </button>
    </li>
  )

  const thanks = bought === 'discard' || (bought !== null && offers[bought.kind].some(item => item.id === bought.id && item.sold))
  const words = refused ? `「カードの削除には、あと${discardLack}ゴールド足りないね。」`
    : thanks ? '「まいどあり！ ほかにも見ていくかい？」' : '「いらっしゃい！ 気になる品を手に取ってみな。」'
  return (
    <Scene title="商人" kind="merchant">
      <div ref={shopRef} className="kv-shop">
        <section className="kv-shop__cards" aria-label="カード">
          {inventory.cards.map((item, index) => (
            <div key={`card:${item.id}:${index}`} className="kv-shop__card" data-sold={item.sold ? 'true' : undefined} data-poor={!item.sold && lack(item.price) > 0 ? 'true' : undefined} style={{ animationDelay: `${80 + index * 60}ms` }}
              {...!item.sold && !busy && resting(`card:${item.id}`)}>
              {item.sold
                ? <span className="kv-shop__sold">売切</span>
                : <CardPick cardId={item.id} scale={scale} pressed={same('card', item.id)} disabled={busy} flip={compared && same('card', item.id)}
                    // 指の長押しは、手に取るのと同じ（説明を下の窓で読めるように）。
                    onNote={note => { if (note?.held) look('card', item.id) }} onPick={() => choose('card', item.id)} />}
              {!item.sold && <PriceTag price={item.price} poor={lack(item.price) > 0} />}
            </div>
          ))}
        </section>
        <div className="kv-shop__lower">
          <section aria-label="レリック"><ul>{inventory.relics.map(item => goods('relic', item))}</ul></section>
          <section aria-label="ポーション"><ul>{inventory.potions.map(item => goods('potion', item))}</ul></section>
          <button type="button" className="kv-discard kv-thin" data-poor={!inventory.discardSlotUsed && discardLack > 0 ? 'true' : undefined} disabled={busy || inventory.discardSlotUsed} onClick={askDiscard}>
            <img className="kv-icon" src={systemIcon('discard')} alt="" draggable={false} />
            <b>カードを1枚<wbr />削除する</b>
            {inventory.discardSlotUsed
              ? <small>この店では、もう頼みました</small>
              : <PriceTag price={inventory.discardPrice} poor={discardLack > 0} />}
          </button>
        </div>
        <div className="kv-shop__terms">{offer && picked && <Terms name={nameOf(picked.kind, picked.id)} text={descOf(picked.kind, picked.id, compared)} />}</div>
      </div>
      <div className="kv-counter kv-win kv-win--clear">
        <div className="kv-counter__say" aria-live="polite">
          {offer && picked ? (
            <>
              <span className="kv-counter__name">
                <b>{nameOf(picked.kind, picked.id)}{compared ? '＋' : ''}</b>
                {picked.kind === 'card' && cards?.[picked.id]?.upgradedDescription && <CompareButton on={compared} onToggle={() => setCompared(now => !now)} />}
              </span>
              <span className="kv-counter__desc">

                <CardDesc text={descOf(picked.kind, picked.id, compared)} cardNames={cardNames} compress={false} />
                {picked.kind === 'potion' && <small>買った後、「廃棄」から収納してください。入れずに閉じると購入を取り消せます。</small>}
              </span>
            </>
          ) : <p className="kv-counter__words"><Typed key={words} text={words} /></p>}
        </div>
        {offer && (
          <button ref={buyRef} type="button" className="kv-btn kv-btn--gold kv-counter__buy" data-lack={lack(offer.price) > 0 ? 'true' : undefined} disabled={busy || lack(offer.price) > 0}
            aria-label={`購入する ${nameOf(offer.kind as Kind, offer.id)} ${offer.price}ゴールド${lack(offer.price) > 0 ? `（あと${lack(offer.price)}ゴールド不足）` : ''}`}
            onPointerDown={pressBuy} onClick={releaseBuy} onKeyDown={event => { if (event.repeat) event.preventDefault() }}>
            <b>{nameOf(offer.kind as Kind, offer.id)}</b>
            {lack(offer.price) > 0 ? <span>あと{lack(offer.price)}ゴールド不足</span> : <span>購入する<PixelNumber value={offer.price} /></span>}
          </button>
        )}
        <button type="button" className="kv-btn" disabled={busy}
          onClick={() => void perform('店を出られませんでした。もう一度お試しください。', () => leaveMerchant(accountId)).then(ok => { if (ok) onClose() })}>
          立ち去る
        </button>
      </div>
      {discarding && (
        <DeckSelectSheet title="カードを削除する" hint={`デッキから1枚取り除きます（${inventory.discardPrice}ゴールド）。`} count={1} confirmLabel="削除する" danger busy={busy}
          choices={run.deck.flatMap((card, deckIndex) => cards?.[card.id]?.permanent === true
            ? [] : [{ deckIndex, cardId: card.id, upgraded: card.upgraded, instance: card }])}
          onClose={() => setDiscarding(false)}
          onConfirm={(indices) => void perform('カードを削除できませんでした。', () => discardAtMerchant(accountId, indices[0]), { change: { kind: 'remove', indices } })
            .then(ok => { if (ok) { setDiscarding(false); setBought('discard') } })} />
      )}
    </Scene>
  )
}
