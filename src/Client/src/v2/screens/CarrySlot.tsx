// src/Client/src/v2/screens/CarrySlot.tsx
// サモンカードの持ち込みの枠（キャラクター選択は開始のボタンの左、ルームの待合は案内とボタンの上）と、コレクションから 1 枚を選ぶ窓。選ばなければ、今までどおりに始まる。
// 出すか・選べるか・送るかは api/summonCarry.ts が決める（サーバーとつながるまでは、開発サーバーでだけ「画面だけ」で出る）。
// 持ち込めるか（レアリティの上限など）は、サーバーの返事だけで決める。画面では決めない。
import { useState } from 'react'
import type { SummonCarryOffer } from '../../api/summonCarry'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { CardPick } from '../ui/CardFace'
import { DeckShelf } from '../ui/DeckShelf'
import { Sheet } from '../ui/kv'

type Props = {
  offer: SummonCarryOffer | null
  /** 今選んでいる 1 枚（無ければ null）。 */
  picked: string | null
  /** 選ぶ窓（CarrySheet）を開く。窓は、右の窓の外（画面の直下）に出す。外すのも、その窓から。 */
  onOpen: () => void
  disabled?: boolean
}

export function CarrySlot({ offer, picked, onOpen, disabled }: Props) {
  const { names } = useCardCatalog()
  if (!offer || offer.link === 'hidden') return null
  const name = picked ? names[picked] ?? 'サモンカード' : 'なし'
  return (
    <section className="kv-carry" aria-label="サモンカードの持ち込み" data-link={offer.link}>
      <h3><i className="kv-gem" data-tone="violet" aria-hidden="true" />持ち込み</h3>
      <span className="kv-carry__now" data-none={picked ? undefined : 'true'} title={picked ? name : undefined}>{name}</span>
      <button type="button" className="kv-btn kv-btn--small" disabled={disabled} onClick={onOpen}>{picked ? '替える' : '選ぶ'}</button>
      {offer.link === 'preview' && <p className="kv-carry__note">準備中: 選んでも、まだ持ち込まれません。</p>}
    </section>
  )
}

type SheetProps = {
  offer: SummonCarryOffer
  picked: string | null
  /** null = 持ち込まない。 */
  onPick: (cardId: string | null) => void
  onClose: () => void
}

/** コレクションから、持ち込む 1 枚を選ぶ窓。暗い札（サーバーが、持ち込めないと答えた札）は選べない。 */
export function CarrySheet({ offer, picked, onPick, onClose }: SheetProps) {
  const [chosen, setChosen] = useState<number | null>(() => {
    const at = offer.options.findIndex(option => option.cardId === picked && option.allowed)
    return at < 0 ? null : at
  })
  const refused = offer.options.filter(option => !option.allowed)
  const reasons = [...new Set(refused.flatMap(option => option.reason ?? []))]
  return (
    <Sheet title="持ち込むサモンカード（1枚）" onClose={onClose} closeLabel="やめる" className="kv-startdeck kv-carrysheet">
      {offer.options.length === 0 ? (
        <p className="kv-muted kv-carrysheet__none">
          まだ持ち帰ったサモンカードはありません。層のボスを倒して帰還するか、最後の層まで越えると、ここから選べるようになります。
        </p>
      ) : (
        <DeckShelf most={[1.44, 1.7]} count={offer.options.length} className="kv-scroll">
          {scale => offer.options.map((option, index) => (
            <CardPick key={`${option.cardId}:${index}`} cardId={option.cardId} scale={scale} pressed={chosen === index} locked={!option.allowed}
              onPick={() => { if (option.allowed) setChosen(current => current === index ? null : index) }} />
          ))}
        </DeckShelf>
      )}
      <div className="kv-sheet__foot kv-carrysheet__foot">
        <p className="kv-carrysheet__say">
          {offer.link === 'preview' ? '準備中: 画面だけの確認です。持ち込めるかどうかは、サーバーとつながってから決まります。'
            : refused.length > 0 ? `暗い札は、今は持ち込めません。${reasons.join(' ')}` : ''}
        </p>
        {picked && <button type="button" className="kv-btn" onClick={() => onPick(null)}>持ち込まない</button>}
        <button type="button" className="kv-btn kv-btn--key" disabled={chosen === null} onClick={() => { if (chosen !== null) onPick(offer.options[chosen].cardId) }}>
          この札を持ち込む
        </button>
      </div>
    </Sheet>
  )
}
