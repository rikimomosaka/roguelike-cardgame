// src/Client/src/v2/ui/Ability.tsx
// 特性・戦技・奥義の 1 つ分（種類・名前・コスト・効果文）。重ねるか、指で触ると、文に出てくる用語の説明が横に出る。
// 名前と消費ゲージは、いつも同じ行に置く（折り返さない）: 長い名前は字幅を詰めて収め、消費ゲージは名前と違う色で右の端に出す。
// 効果文は、欄の高さが決まっている所（図鑑のユニット）では、欄の中だけで巻く。
import { useMemo } from 'react'
import { CardDesc, extractCardDescRefs } from '../../components/CardDesc'
import { FitText } from '../../components/FitText'
import { mentionsReagent } from '../../components/reagents'
import { CardNote } from './CardFace'
import { useCardNote } from './cardNote'

type Props = {
  kind: string
  name: string
  cost?: string
  text: string
  cardNames: Readonly<Record<string, string>>
  /** 設定が無い欄（図鑑のエネミーの「なし」）。枠はそのままで、名前の字だけを、技名の金ではない色にする。 */
  empty?: boolean
}

/**
 * 名前・消費ゲージの字幅を詰める下限。今ある技名（7 字まで）は、いちばん狭い欄（16:9 のスマホ）でも 0.6 倍ほどで収まる。
 * これから長い名前や、エナジーも払う技が増えても、切らずに同じ行へ収めるために、下限は低くしてある。
 */
const FIT_FLOOR = 0.25

/** 種類ごとの宝石の色。 */
const GEM: Readonly<Record<string, string>> = { 特性: 'gold', クラス特性: 'violet', 戦技: 'crystal', 奥義: 'ruby' }

export function Ability({ kind, name, cost, text, cardNames, empty = false }: Props) {
  const { anchor, handlers } = useCardNote({ tap: true })
  // 添え書きに出す物がある: 用語の説明か、「試薬」に該当する品（アルルの戦技・奥義。CardNote が ReagentList で出す）。
  const explained = useMemo(() => extractCardDescRefs(text, cardNames).length > 0 || mentionsReagent(text), [cardNames, text])
  return (
    <article className="kv-ability" data-tone={GEM[kind]} data-empty={empty ? 'true' : undefined} data-explained={explained ? 'true' : undefined} tabIndex={explained ? 0 : undefined} {...handlers}>
      <header>
        <span className="kv-ability__kind"><i className="kv-gem" data-tone={GEM[kind]} aria-hidden="true" />{kind}</span>
        <span className="kv-ability__title">
          <FitText className="kv-ability__name" align="start" minScale={FIT_FLOOR}>{name}</FitText>
          {cost && <span className="kv-ability__cost"><FitText align="start" minScale={FIT_FLOOR}>{cost}</FitText></span>}
        </span>
      </header>
      {text && <div className="kv-ability__desc kv-scroll"><CardDesc text={text} cardNames={cardNames} compress={false} /></div>}
      {anchor && explained && <CardNote anchor={anchor} name={name} text={text} />}
    </article>
  )
}
