// src/Client/src/v2/run/Voters.tsx
// 票を入れた人の顔（地図の行き先・イベントの選択肢）。ルームでは、枠が席の色になる。
import type { CSSProperties } from 'react'
import { SeatFace } from '../ui/SeatFace'
import type { Voter } from './party'

export function Voters({ who }: { who: readonly Voter[] | undefined }) {
  if (!who?.length) return null
  return (
    <span className="kv-voters" role="img" aria-label={`票: ${who.map(voter => voter.name).join('・')}`}>
      {who.map(voter => <SeatFace key={voter.id} characterId={voter.characterId} style={voter.color ? { '--kv-seat': voter.color } as CSSProperties : undefined} />)}
    </span>
  )
}
