// src/Client/src/v2/battle/FoeSkillBoard.tsx
// 行動確認で敵の画面を見ている間、右下（READY と AUTO の場所。見ている間は、どちらも出ない）に並べる、その敵の戦技・奥義。
// 1 件 2 行: 印（戦技 = 水晶、奥義 = 金）・種類・名前と、いつ発動するか（ゲージ型は「ゲージ 今/要る数」、周期型は「あとNターン」、予約済みは「このターン」）。
// 戦場の敵の頭上には出さない（2026-12-29〜。頭上の「行動確認」を覆わないため。いつ何をするかは、その敵の画面で見る）。決まりは foeSkills.ts、見た目は styles/check.css。
import { useMemo, type CSSProperties } from 'react'
import { FitText } from '../../components/FitText'
import { useTooltipTarget } from '../../components/Tooltip'
import { foeSkillLabel, meterLine, meterText, type FoeSkill } from './foeSkills'
import { fieldLayout, type Size } from './layout'

/** 発動する時（ゲージが貯まった・このターン）は、縁と字を金色にする。説明は、ポップに出す（指では長押し）。 */
function FoeSkillRow({ skill }: { skill: FoeSkill }) {
  const { meter } = skill
  const when = meterText(skill)
  const tip = useTooltipTarget(useMemo(() => ({
    name: `${skill.kind}「${skill.name}」`, statusLine: when ? `(${when})` : undefined,
    desc: [skill.description, meterLine(skill)].filter(Boolean).join('\n'),
  }), [skill, when]))
  const due = skill.planned || skill.ready || (meter !== null && (meter.mode === 'gauge' ? meter.now >= meter.max : meter.left <= 0))
  return (
    <li className="kv-foeskill" data-skill={skill.id} data-due={due ? 'true' : undefined} data-planned={skill.planned ? 'true' : undefined} {...tip} role="img" aria-label={foeSkillLabel(skill)}>
      <i aria-hidden="true" />
      <span className="kv-foeskill__name"><small>{skill.kind}</small><FitText align="start">{skill.name}</FitText></span>
      {when && <span className="kv-foeskill__when">{!skill.planned && meter?.mode === 'gauge' ? `ゲージ ${when}` : when}</span>}
    </li>
  )
}

export function FoeSkillBoard({ skills, stage }: { skills: readonly FoeSkill[]; stage: Size }) {
  if (skills.length === 0) return null
  const { x, y } = fieldLayout(stage).right
  return (
    <div className="kv-foeplan" style={{ left: x, top: y } as CSSProperties}>
      <ul role="group" aria-label="戦技と奥義">{skills.map(skill => <FoeSkillRow key={skill.key} skill={skill} />)}</ul>
    </div>
  )
}
