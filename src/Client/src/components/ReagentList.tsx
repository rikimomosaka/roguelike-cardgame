// src/Client/src/components/ReagentList.tsx
// 説明文の「試薬」に該当する品の一覧（絵・名前・効果）。どの画面の説明も、この部品で出す:
//   ・説明のポップ（Tooltip）の横の枠（戦闘の戦技・奥義のボタンなど）
//   ・「試薬」の字に重ねた時のポップ（ReagentWord）
//   ・新しい画面の添え書き（v2 の CardNote。キャラ選択・図鑑の戦技・奥義）
// 中身はポーションのカタログから引く（reagents.ts）。カタログがまだ無い時・該当する品が無い時は、何も出さない。
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { potionIcon } from '../presentation/assets'
import { CardDesc } from './CardDesc'
import { REAGENT_WORD, reagentsOf } from './reagents'

type Props = {
  /** tip = 説明のポップと同じ書き方（.tip__ref）、note = 新しい画面の添え書きと同じ書き方（.kv-note__term）。 */
  variant: 'tip' | 'note'
  /** 外側の枠（一覧がある時だけ、この枠ごと出す）。 */
  frame?: string
}

export function ReagentList({ variant, frame }: Props) {
  const { catalog } = usePotionCatalog()
  const { names } = useCardCatalog()
  const reagents = reagentsOf(catalog)
  if (reagents.length === 0) return null
  const icon = (id: string) => <img className="reagent-icon" src={potionIcon(id)} alt="" draggable={false} width={20} height={20} />
  const desc = (text: string) => <CardDesc text={text} cardNames={names} unitNames={{}} compress={false} />
  const list = variant === 'tip' ? (
    <div className="tip__refs reagent-list" role="group" aria-label={REAGENT_WORD}>
      {reagents.map(entry => (
        <div key={entry.id} className="tip__ref tip__ref--item" data-reagent={entry.id}>
          <div className="tip__ref-name">{icon(entry.id)}{entry.name}</div>
          <div className="tip__ref-desc">{desc(entry.description)}</div>
        </div>
      ))}
    </div>
  ) : (
    <dl className="kv-note__terms reagent-list" aria-label={REAGENT_WORD}>
      {reagents.map(entry => (
        <div key={entry.id} className="kv-note__term" data-reagent={entry.id}>
          <dt>{icon(entry.id)}{entry.name}</dt>
          <dd>{desc(entry.description)}</dd>
        </div>
      ))}
    </dl>
  )
  return frame ? <aside className={frame} aria-label={REAGENT_WORD}>{list}</aside> : list
}
