import type { ReactNode } from 'react'
import { FitText } from '../components/FitText'
import { portraitHd } from '../presentation/assets'
import { DEFAULT_CHARACTER_PORTRAIT, resolveCharacterPortrait } from '../presentation/playableCharacterVisuals'
import './RoomMemberList.css'

export type RoomMemberTagTone = 'self' | 'cpu' | 'ready' | 'down' | 'away' | 'pending'

export type RoomMemberRow = {
  memberId: string
  characterId: string
  /** 席の名前（アカウント ID）。 */
  seatName: string
  characterName: string
  /** 席の色（枠の色）。 */
  color: string
  hp: number
  maxHp: number
  isSelf: boolean
  /** 名前の横の小さな印（CPU・READY・ダウン・切断中など）。「あなた」は isSelf から自動で付く。 */
  tags?: readonly { label: string; tone: RoomMemberTagTone }[]
  /** 行に付ける状態の class（is-cpu・is-down など）。 */
  className?: string
  /** 右の枠に出す物（戦闘の「行動」「AUTO」、マップの「まだ選んでいない」印など）。無くても枠は同じ幅で取る。 */
  side?: ReactNode
}

type Props = {
  rows: readonly RoomMemberRow[]
  /** 行を押した（その人の様子を見る窓を開く）。 */
  onInspect: (memberId: string) => void
  className?: string
}

/**
 * ルームのラン: 参加者の一覧。画面の左に縦に並べる。マップでも戦闘でも同じ部品・同じ位置・同じ大きさで出す。
 * 行の幅と高さは決め打ちで、名前の長さでは変わらない（長い名前は、はみ出す分だけ字幅を詰める）。
 * 行を押すと、その人の様子を見る窓（MemberInfo）を開く。
 */
export function RoomMemberList({ rows, onInspect, className }: Props) {
  return (
    <div className={`room-members${className ? ` ${className}` : ''}`} role="group" aria-label="パーティ">
      {rows.map(row => {
        const portrait = portraitHd(row.characterId)
        const tags = [
          ...(row.isSelf ? [{ label: 'あなた', tone: 'self' as const }] : []),
          ...(row.tags ?? []),
        ]
        return (
          <div
            key={row.memberId}
            className={`room-member${row.isSelf ? ' is-self' : ''}${row.className ? ` ${row.className}` : ''}`}
            data-member-id={row.memberId}
            style={{ borderColor: row.color }}
          >
            <button
              type="button"
              className="room-member__main"
              aria-label={`${row.seatName}（${row.characterName}）の様子を見る`}
              onClick={() => onInspect(row.memberId)}
            >
              <img
                className="room-member__portrait"
                src={portrait.src}
                data-hd={portrait.hd ? '' : undefined}
                alt=""
                // CSS が読めていない時でも、原寸の絵が画面いっぱいに出ないようにする。
                width={32}
                height={32}
                draggable={false}
                onError={(event) => {
                  event.currentTarget.onerror = null
                  event.currentTarget.removeAttribute('data-hd')
                  event.currentTarget.src = resolveCharacterPortrait(row.characterId) ?? DEFAULT_CHARACTER_PORTRAIT
                }}
              />
              <span className="room-member__text">
                <span className="room-member__line">
                  <FitText className="room-member__seat" align="start">{row.seatName}</FitText>
                  {tags.map(tag => (
                    <span key={tag.label} className={`room-member__tag room-member__tag--${tag.tone}`}>{tag.label}</span>
                  ))}
                </span>
                <span className="room-member__line">
                  <FitText className="room-member__name" align="start">{row.characterName}</FitText>
                  <span className="room-member__hp">{Math.max(0, row.hp)}/{row.maxHp}</span>
                </span>
              </span>
            </button>
            <span className="room-member__side">{row.side}</span>
          </div>
        )
      })}
    </div>
  )
}
