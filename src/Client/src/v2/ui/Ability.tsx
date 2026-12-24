// src/Client/src/v2/ui/Ability.tsx
// 特性・戦技・奥義の 1 つ分（種類・名前・コスト・効果文）。重ねるか、指で触ると、文に出てくる用語の説明が横に出る。
import { useMemo } from 'react'
import { CardDesc, extractCardDescRefs } from '../../components/CardDesc'
import { CardNote } from './CardFace'
import { useCardNote } from './cardNote'

type Props = {
  kind: string
  name: string
  cost?: string
  text: string
  cardNames: Readonly<Record<string, string>>
}

/** 種類ごとの宝石の色。 */
const GEM: Readonly<Record<string, string>> = { 特性: 'gold', クラス特性: 'violet', 戦技: 'crystal', 奥義: 'ruby' }

export function Ability({ kind, name, cost, text, cardNames }: Props) {
  const { anchor, handlers } = useCardNote({ tap: true })
  const explained = useMemo(() => extractCardDescRefs(text, cardNames).length > 0, [cardNames, text])
  return (
    <article className="kv-ability" data-tone={GEM[kind]} data-explained={explained ? 'true' : undefined} tabIndex={explained ? 0 : undefined} {...handlers}>
      <header>
        <span className="kv-ability__kind"><i className="kv-gem" data-tone={GEM[kind]} aria-hidden="true" />{kind}</span>
        {cost && <span className="kv-ability__cost">{cost}</span>}
        <b className="kv-ability__name">{name}</b>
      </header>
      {text && <div className="kv-ability__desc"><CardDesc text={text} cardNames={cardNames} compress={false} /></div>}
      {anchor && explained && <CardNote anchor={anchor} name={name} text={text} />}
    </article>
  )
}
