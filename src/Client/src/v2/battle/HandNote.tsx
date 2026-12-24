// src/Client/src/v2/battle/HandNote.tsx
// 札の面に書いていないこと（使えない理由・コストが変わった訳・能力値の内訳・用語の説明・文に出てくるカード）。
// 手札では、選んでいる札の横に出す。指で立てた札には、強化した時の姿と見比べるボタンも付ける。
import { useMemo } from 'react'
import { CardDesc, extractCardDescRefs } from '../../components/CardDesc'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { CardTerms } from '../ui/CardFace'
import { describesStats } from '../ui/cardText'
import { CompareButton, type Compare } from '../ui/CompareButton'
import { costChangeLine, costMoved } from './battleModel'
import { CARD, metricsOf, NOTE_GAP, type Pose, type Size } from './layout'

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

/** 札の面に書いていないこと。書くことが無ければ、窓ごと出さない。 */
export function CardWords({ demo }: { demo: HandCardDemo }) {
  const { names } = useCardCatalog()
  const { names: units } = useUnitCatalog()
  const text = (demo.upgraded && demo.upgradedDescription ? demo.upgradedDescription : demo.description) ?? demo.desc
  const refs = useMemo(() => extractCardDescRefs(text, names), [names, text])
  const reason = demo.playable === false ? demo.unavailableReason : undefined
  const inner = describesStats(text)
  if (!reason && !costMoved(demo) && !inner && refs.length === 0) return null
  return (
    <aside className="kv-note" role="note" aria-label={`${demo.name}の説明`}>
      {reason && <p className="kv-note__reason">{reason}</p>}
      <CostChanges demo={demo} />
      {inner && <div className="kv-note__full"><CardDesc text={text} cardNames={names} unitNames={units} compress={false} /></div>}
      <CardTerms refs={refs} />
    </aside>
  )
}

/** pose は、立てた札の姿勢。右に入らない時は左に出す。compare = 強化した時の姿と見比べる（指で立てた時だけ）。 */
export function HandNote({ demo, pose, stage, compare }: { demo: HandCardDemo; pose: Pose; stage: Size; compare: Compare | null }) {
  const { note, room } = metricsOf(stage)
  const half = CARD.width * pose.s / 2
  const right = pose.x + half + NOTE_GAP
  // 小さい画面では、右の操作（READY など）も隠さない。
  const limit = stage.width - (stage.compact ? room.right - 1 : 8)
  return (
    <>
      <div className="kv-handnote" style={{ left: right + note <= limit ? right : pose.x - half - NOTE_GAP - note, width: note, maxHeight: stage.height - 76 }}>
        <CardWords demo={demo} />
      </div>
      {/* 札のすぐ上。長い説明の高さを取らず、指で隠れもしない。 */}
      {compare && demo.upgradedDescription && (
        <div className="kv-handflip" style={{ left: pose.x, top: pose.y - CARD.height * pose.s / 2 }}><CompareButton {...compare} upgraded={demo.upgraded} /></div>
      )}
    </>
  )
}
