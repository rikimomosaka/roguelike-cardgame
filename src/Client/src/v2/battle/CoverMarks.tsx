// src/Client/src/v2/battle/CoverMarks.tsx
// かばわれている味方の頭の真上に出す印: かばっているガーディアンの顔（何人もいれば横に並ぶ）と、小さな盾。どちらも半透明。
// どの人の画面でも同じ物が出る（戦闘の状態の participants[] から読む。決まりは cover.ts）。
// 置く所は Actor が決める（頭上の予告の上。予告が何段あっても重ならない。スマホでは、頭上の物と同じ拡大率になる）。
// 重ねると（指では長押しで）、誰が誰をかばっているかと、クラス特性の文（サーバーが効果のデータから作った文）が出る。
import { useMemo } from 'react'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { SeatFace } from '../ui/SeatFace'
import type { CoverBadge } from './cover'

type Props = {
  badge: CoverBadge
  /** 相手を選んでいる間（札・瓶）は、説明を出さず、押す邪魔もしない。 */
  quiet: boolean
}

export function CoverMark({ badge, quiet }: Props) {
  const tip = useTooltipTarget(useMemo<TooltipContent | null>(() => quiet ? null : {
    name: badge.traitName ? `クラス特性：${badge.traitName}` : 'クラス特性',
    desc: [`${badge.says}。`, badge.traitText ?? ''].filter(Boolean).join('\n'),
  }, [badge, quiet]))
  return (
    <span className="kv-cover" role="img" aria-label={badge.says} data-quiet={quiet ? 'true' : undefined} {...tip}>
      {badge.faces.map(face => <SeatFace key={face.seatId} characterId={face.characterId} />)}
      <i className="kv-cover__shield" aria-hidden="true" />
    </span>
  )
}
