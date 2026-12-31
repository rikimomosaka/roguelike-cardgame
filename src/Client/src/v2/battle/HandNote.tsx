// src/Client/src/v2/battle/HandNote.tsx
// 札の面に書いていないこと（使えない理由・コストが変わった訳・能力値の内訳・用語の説明・文に出てくるカード）。
// 手札では、選んでいる札の横に出す。指で立てた札には、強化した時の姿と見比べるボタンも付ける。
import { useMemo } from 'react'
import { CardConditionProvider } from '../../components/cardConditions'
import { lineLooks } from '../../components/cardLines'
import { CardDesc, extractCardDescRefs } from '../../components/CardDesc'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { CardTerms } from '../ui/CardFace'
import { describesStats } from '../ui/cardText'
import { CompareButton, type Compare } from '../ui/CompareButton'
import { costChangeLine, costMoved } from './battleModel'
import { CARD, metricsOf, noteSpot, type Pose, type Size } from './layout'

/** コストが変わった訳。変わっていなければ何も出さない。 */
export function CostChanges({ demo }: { demo: HandCardDemo }) {
  if (!costMoved(demo)) return null
  const changes = demo.costChanges ?? []
  return (
    <div className="kv-note__cost">
      <p><span>コスト</span><b className="kv-num">{demo.costOriginal ?? '－'}</b><i aria-hidden="true">→</i><b className="kv-num" data-now="true">{demo.cost}</b></p>
      <ul>{changes.map((change, index) => <li key={index}>{costChangeLine(change)}</li>)}</ul>
    </div>
  )
}

/** 札の面に書いていないこと。書くことが無ければ、窓ごと出さない。charge = 持ち主の今の帯電（足りない放電の行に、あといくつかを添える）。 */
export function CardWords({ demo, charge = null }: { demo: HandCardDemo; charge?: number | null }) {
  const { names } = useCardCatalog()
  const { names: units } = useUnitCatalog()
  const text = (demo.upgraded && demo.upgradedDescription ? demo.upgradedDescription : demo.description) ?? demo.desc
  const refs = useMemo(() => extractCardDescRefs(text, names, undefined, charge), [names, text, charge])
  const reason = demo.playable === false ? demo.unavailableReason : undefined
  const view = useMemo(() => ({ charge, unmet: !!demo.unmetReason }), [charge, demo.unmetReason])
  // 足りない放電がある札は、全文を出して、その行に「帯電があとN足りない」を添える。
  const inner = describesStats(text) || lineLooks(text.replace(/\\n/g, '\n').split('\n'), view).some(look => look.short > 0)
  if (!reason && !costMoved(demo) && !inner && refs.length === 0) return null
  return (
    <aside className="kv-note" role="note" aria-label={`${demo.name}の説明`}>
      {reason && <p className="kv-note__reason">{reason}</p>}
      <CostChanges demo={demo} />
      {inner && <div className="kv-note__full"><CardConditionProvider view={view}><CardDesc text={text} cardNames={names} unitNames={units} compress={false} /></CardConditionProvider></div>}
      <CardTerms refs={refs} />
    </aside>
  )
}

/** pose は、立てた札の姿勢。compare = 強化した時の姿と見比べる（指で立てた時だけ）。 */
export function HandNote({ demo, charge, pose, stage, compare }: { demo: HandCardDemo; charge?: number | null; pose: Pose; stage: Size; compare: Compare | null }) {
  const { note } = metricsOf(stage)
  const { left, over } = noteSpot(pose, stage)
  return (
    <>
      <div className="kv-handnote" data-over={over ? 'true' : undefined} style={{ left, width: note, maxHeight: stage.height - 76 }}>
        <CardWords demo={demo} charge={charge} />
      </div>
      {/* 札のすぐ上。長い説明の高さを取らず、指で隠れもしない。 */}
      {compare && demo.upgradedDescription && (
        <div className="kv-handflip" style={{ left: pose.x, top: pose.y - CARD.height * pose.s / 2 }}><CompareButton {...compare} upgraded={demo.upgraded} /></div>
      )}
    </>
  )
}
