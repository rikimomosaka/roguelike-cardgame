// src/Client/src/v2/ui/PartyStrip.tsx
// 隊の札: いっしょにいる主人公を、画面の左上に並べる（地図でも戦いの間でも、同じ所・同じ大きさ）。
// 右の端が先頭（戦いの並び・キャラクター選択のチームの並びと同じ向き。2026-12-27〜）。seats は先頭から渡す。右から並べるのは CSS（run.css の .kv-party__seats）。
// 1 人で何人も動かす旅では、押すとその人に替わる。ルームでは、押すとその人の様子（デッキなど）が開く。
import type { CSSProperties, ReactNode } from 'react'
import { FitText } from '../../components/FitText'
import { SeatFace } from './SeatFace'

export type SeatMark = { text: string; tone: 'ready' | 'todo' | 'wait' | 'done' | 'cpu' | 'down' | 'away' }
export type SeatChip = {
  id: string
  characterId: string
  /** 1 人で動かす旅では主人公の名前、ルームでは席の名前。 */
  name: string
  hp: { current: number; max: number }
  marks: readonly SeatMark[]
  /** 押すと何が起きるか（読み上げの名前）。 */
  label: string
  /** 今、動かしている（見ている）人か。ルームでは渡さない。 */
  pressed?: boolean
  /** ルーム: 自分の席と、席の色。 */
  mine?: boolean
  color?: string
  disabled?: boolean
}

const LOW = 0.3

function Seat({ seat, onPress }: { seat: SeatChip; onPress: (id: string) => void }) {
  const { current, max } = seat.hp
  const ratio = Math.max(0, Math.min(1, current / Math.max(1, max)))
  const look = { '--kv-hp-ratio': ratio, ...seat.color && { '--kv-seat': seat.color } } as CSSProperties
  return (
    <button type="button" className="kv-seat" data-seat={seat.id} data-mine={seat.mine ? 'true' : undefined} data-down={current <= 0 ? 'true' : undefined}
      aria-pressed={seat.pressed} disabled={seat.disabled} aria-label={[seat.label, `HP ${current}/${max}`, ...seat.marks.map(mark => mark.text)].join(' ')}
      style={look} onClick={() => onPress(seat.id)}>
      <SeatFace characterId={seat.characterId} />
      <FitText className="kv-seat__name" align="start">{seat.name}</FitText>
      <span className="kv-seat__hp" data-low={ratio <= LOW ? 'true' : undefined} aria-hidden="true"><i />{current}/{max}</span>
      {seat.marks.length > 0 && (
        <span className="kv-seat__marks" aria-hidden="true">{seat.marks.map(mark => <b key={mark.text} data-tone={mark.tone}>{mark.text}</b>)}</span>
      )}
    </button>
  )
}

/** tail = 札の並びの右に出す物（全員に関わるボタン・待っている理由）。children = 札の下に出す知らせ。 */
export function PartyStrip({ seats, onPress, tail, children }: { seats: readonly SeatChip[]; onPress: (id: string) => void; tail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="kv-party">
      <div className="kv-party__row" data-kv-sound="off">
        <div className="kv-party__seats" role="group" aria-label="パーティ">
          {seats.map(seat => <Seat key={seat.id} seat={seat} onPress={onPress} />)}
        </div>
        {tail}
      </div>
      {children}
    </div>
  )
}

/** 何を待っているか。trouble = 通信などの困り事（文が長い）。 */
export const PartyWait = ({ trouble, children }: { trouble?: boolean; children: ReactNode }) => <p className="kv-party__wait kv-thin" data-trouble={trouble ? 'true' : undefined} role="status">{children}</p>
