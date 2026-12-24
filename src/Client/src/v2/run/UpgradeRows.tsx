// src/Client/src/v2/run/UpgradeRows.tsx
// 強化で変わった所の札（「5 → 7」）。変わった所だけが金色で、どこの話かは、同じ行の残りの文で分かる。
import type { CSSProperties } from 'react'
import { CardDesc } from '../../components/CardDesc'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import type { DiffPart, DiffRow } from './cardDiff'

function Words({ text }: { text: string }) {
  const { names } = useCardCatalog()
  const { names: units } = useUnitCatalog()
  return <CardDesc text={text} cardNames={names} unitNames={units} compress={false} />
}

function Part({ part }: { part: DiffPart }) {
  if (part.kind === 'swap') {
    return (
      <span className="kv-diff__swap">
        <span className="kv-diff__old"><Words text={part.from} /></span>
        <span className="kv-diff__to">
          <i className="kv-diff__arrow" aria-hidden="true">→</i>
          <b className="kv-diff__new"><Words text={part.to} /></b>
        </span>
      </span>
    )
  }
  const words = <Words text={part.text} />
  return part.kind === 'gone' ? <s className="kv-diff__gone">{words}</s>
    : part.kind === 'new' ? <b className="kv-diff__new">{words}</b> : <span className="kv-diff__same">{words}</span>
}

/** 行ごと増えた・行ごと消えた時の印。 */
const wholeOf = ({ parts }: DiffRow) => parts.every(part => part.kind === 'new') ? 'new' : parts.every(part => part.kind === 'gone') ? 'gone' : undefined

/** on = 決まった（それまでは、置き場所だけを取っておく）。beside = 札の横に大きく出す（1 枚だけの時）。brief = 変わった所だけ。 */
export function UpgradeRows({ rows, on, beside, brief }: { rows: readonly DiffRow[]; on: boolean; beside: boolean; brief: boolean }) {
  return (
    <span className="kv-diff" data-on={on ? 'true' : undefined} data-beside={beside ? 'true' : undefined} data-brief={brief ? 'true' : undefined} aria-hidden={on ? undefined : 'true'}>
      {rows.map((row, index) => {
        const whole = wholeOf(row)
        return (
          <span key={index} className="kv-diff__row" data-whole={whole} style={{ '--kv-i': index } as CSSProperties}>
            {row.parts.map((part, i) => <Part key={i} part={part} />)}
            {whole === 'gone' && <small>が外れた</small>}
          </span>
        )
      })}
    </span>
  )
}
