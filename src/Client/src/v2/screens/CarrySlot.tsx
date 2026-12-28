// src/Client/src/v2/screens/CarrySlot.tsx
// サモンカードの持ち込みの枠（キャラクター選択は開始のボタンの左、ルームの待合は案内とボタンの上）と、コレクションから 1 枚を選ぶ窓。選ばなければ、今までどおりに始まる。
// 出すか・選べるか・送るかは api/summonCarry.ts が決める（サーバーの合図が無い間は、開発サーバーでだけ「画面だけ」で出る）。
// 持ち込めるか（レアリティ・コストの上限など）は、サーバーの返事だけで決める。画面では決めない。
import { useState } from 'react'
import { SUMMON_CARRY_RULE, SUMMON_CARRY_RULE_SHORT, carryChoices, type SummonCarryOffer } from '../../api/summonCarry'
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
  /** 今は選べない訳（ルームの待合: キャラクターを選ぶ前・準備を済ませた後）。決まりの文の代わりに出す。 */
  hold?: string | null
  /** 決まりの文を出さない（すぐ上に、知らせの行がある時。枠を 2 行までに収めて、特性・戦技・奥義の欄を狭めない）。 */
  quiet?: boolean
}

/** 枠は 1 行、その下の添え書きも 1 行（決まりの全文は、選ぶ窓に書く）。 */
export function CarrySlot({ offer, picked, onOpen, disabled, hold, quiet }: Props) {
  const { names } = useCardCatalog()
  if (!offer || offer.link === 'hidden') return null
  const name = picked ? names[picked] ?? 'サモンカード' : 'なし'
  const note = offer.link === 'preview' ? '準備中: 選んでも、持ち込まれません' : hold || (quiet ? null : SUMMON_CARRY_RULE_SHORT)
  return (
    <section className="kv-carry" aria-label="サモンカードの持ち込み" data-link={offer.link}>
      <h3><i className="kv-gem" data-tone="violet" aria-hidden="true" />持ち込み</h3>
      <span className="kv-carry__now" data-none={picked ? undefined : 'true'} title={picked ? name : undefined}>{name}</span>
      <button type="button" className="kv-btn kv-btn--small" disabled={disabled} onClick={onOpen}>{picked ? '替える' : '選ぶ'}</button>
      {note && <p className="kv-carry__note" title={offer.link === 'connected' && !hold ? SUMMON_CARRY_RULE : undefined}>{note}</p>}
    </section>
  )
}

type SheetProps = {
  offer: SummonCarryOffer
  picked: string | null
  /** null = 持ち込まない。 */
  onPick: (cardId: string | null) => void
  onClose: () => void
  /** 決まりの文に続けて書く事（何人かで行く時の、札の行き先など）。 */
  extra?: string | null
}

/**
 * コレクションから、持ち込む 1 枚を選ぶ窓。暗い札（サーバーが、持ち込めないと答えた札）は選べない。
 * 同じ札を何枚か持っていれば、1 つにまとめて「×枚数」を添える（持ち込むのは、そのうちの 1 枚）。
 */
export function CarrySheet({ offer, picked, onPick, onClose, extra }: SheetProps) {
  const choices = carryChoices(offer.options)
  const [chosen, setChosen] = useState<string | null>(() => choices.some(choice => choice.cardId === picked && choice.allowed) ? picked : null)
  const refused = choices.filter(choice => !choice.allowed)
  const reasons = [...new Set(refused.flatMap(choice => choice.reason ?? []))]
  const say = offer.link === 'preview'
    ? '準備中: 画面だけの確認です。持ち込めるかどうかは、サーバーとつながってから決まります。'
    : [SUMMON_CARRY_RULE, extra, refused.length > 0 && `暗い札は、持ち込めません。${reasons.join(' ')}`].filter(Boolean).join(' ')
  return (
    <Sheet title="持ち込むサモンカード（1枚）" onClose={onClose} closeLabel="やめる" className="kv-startdeck kv-carrysheet">
      {choices.length === 0 ? (
        <p className="kv-muted kv-carrysheet__none">
          まだ持ち帰ったサモンカードはありません。層のボスを倒して帰還するか、最後の層まで越えると、ここから選べるようになります。
        </p>
      ) : (
        <DeckShelf most={[1.44, 1.7]} count={choices.length} className="kv-scroll">
          {scale => choices.map(choice => (
            <div key={choice.cardId} className="kv-carrysheet__one">
              <CardPick cardId={choice.cardId} scale={scale} pressed={chosen === choice.cardId} locked={!choice.allowed}
                onPick={() => { if (choice.allowed) setChosen(current => current === choice.cardId ? null : choice.cardId) }} />
              {choice.count > 1 && <b aria-label={`${choice.count}枚`}>×{choice.count}</b>}
            </div>
          ))}
        </DeckShelf>
      )}
      <div className="kv-sheet__foot kv-carrysheet__foot">
        <p className="kv-carrysheet__say">{say}</p>
        {picked && <button type="button" className="kv-btn" onClick={() => onPick(null)}>持ち込まない</button>}
        <button type="button" className="kv-btn kv-btn--key" disabled={chosen === null} onClick={() => { if (chosen !== null) onPick(chosen) }}>
          この札を持ち込む
        </button>
      </div>
    </Sheet>
  )
}
