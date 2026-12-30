// src/Client/src/v2/battle/FoeSkillBoard.tsx
// 行動確認で、だれかの画面を見ている間、右下（READY と AUTO の場所。見ている間は、どちらも出ない）に並べる一覧。
// 敵・味方にした敵・呼んだ仲間・ほかの席の主人公で、同じ形（2026-12-31〜。前は敵の戦技・奥義だけ）。中身は checkBoard.ts、見た目は styles/check.css。
// 見出し = 帯電とゲージ。行 = 印（戦技 = 水晶、奥義 = 金、札 = 紙）・種類・名前・使用制限と、右の欄（このターン／あとNターン／ゲージ x/y／条件に足りない理由／封印中）。
// 戦場の頭上・足元には出さない（頭上の「行動確認」を覆わないため。いつ何をするかは、その人の画面で見る）。
import { useMemo, type CSSProperties } from 'react'
import { FitText } from '../../components/FitText'
import { useTooltipTarget } from '../../components/Tooltip'
import { checkRowLabel, type CheckBoardView, type CheckRow } from './checkBoard'
import { fieldLayout, type Size } from './layout'

/** 使う時（このターン・ゲージが貯まった）は、縁と字を金色にする。詳しい文は、ポップに出す（指では長押し）。 */
function Row({ row }: { row: CheckRow }) {
  const { state } = row
  // 右の欄に「ゲージ x/y」が出ている間は、同じ「ゲージy」を並べない。
  const rule = state?.text.startsWith('ゲージ ') ? row.rule.replace(/／?ゲージ\d+$/, '') : row.rule
  const tip = useTooltipTarget(useMemo(() => ({
    name: `${row.kind}「${row.name}」`, statusLine: row.state ? `(${row.state.text})` : undefined, desc: row.desc, conditions: row.conditions,
  }), [row]))
  return (
    <li className="kv-checkrow" data-skill={row.id} data-tone={state?.tone} {...tip} role="img" aria-label={checkRowLabel(row)}>
      <i aria-hidden="true" />
      <span className="kv-checkrow__name"><small>{row.kind}</small><FitText align="start">{row.name}</FitText></span>
      <span className="kv-checkrow__when">{rule && <small>{rule}</small>}{state && <FitText align="start">{state.text}</FitText>}</span>
    </li>
  )
}

export function CheckBoard({ view, stage }: { view: CheckBoardView; stage: Size }) {
  const { x, y } = fieldLayout(stage).right
  const { charge, gauge, rows, wide } = view
  return (
    <div className="kv-checkboard" data-wide={wide ? 'true' : undefined} style={{ left: x, top: y } as CSSProperties}>
      <div role="group" aria-label="行動確認の一覧">
        {(charge || gauge) && (
          <p className="kv-checkboard__head">
            {charge && <span data-kind="charge"><i className="kv-bolt" aria-hidden="true" />帯電 <b className="kv-num">{charge.value}</b></span>}
            {gauge && <span data-kind="gauge">ゲージ <b className="kv-num">{gauge.now}/{gauge.max}</b></span>}
            {charge?.engraved && <span data-kind="engraved">{charge.engraved}</span>}
          </p>
        )}
        {rows.length > 0 && <ul aria-label="戦技と奥義と札">{rows.map(row => <Row key={row.key} row={row} />)}</ul>}
      </div>
    </div>
  )
}
