import type { RunPartyMemberStateDto } from '../api/types'
import { portraitHd } from '../presentation/assets'
import { DEFAULT_CHARACTER_PORTRAIT, resolveCharacterPortrait } from '../presentation/playableCharacterVisuals'
import './PartyBar.css'

type Props = {
  members: RunPartyMemberStateDto[]
  /** キャラクター ID → 名前。 */
  names: Record<string, string>
  /** 今見ている（操作している）メンバー。 */
  viewedId: string
  /** まだ選んでいないメンバー。 */
  needingAction: string[]
  /** 票を入れて、ほかの人を待っているメンバー。 */
  waitingForOthers: string[]
  onSelect: (memberId: string) => void
  disabled?: boolean
}

/**
 * 複数キャラのランで、戦闘の外の画面の上に並べるメンバーの切り替え。押すと、その人の報酬・商人・イベント・休憩・
 * デッキに替わる。1 人のランでは出さない（呼び出し側で出し分ける）。
 * ルームのランでは使わない（参加者の一覧は room/RoomMemberList）。
 */
export function PartyBar({ members, names, viewedId, needingAction, waitingForOthers, onSelect, disabled }: Props) {
  const anyPending = needingAction.length > 0 || waitingForOthers.length > 0
  const ordered = [...members].sort((left, right) => left.slotIndex - right.slotIndex)
  return (
    <div className="party-bar" role="group" aria-label="パーティ">
      {ordered.map(member => {
        const name = names[member.characterId] ?? member.characterId
        const state = needingAction.includes(member.memberId) ? 'todo'
          : waitingForOthers.includes(member.memberId) ? 'waiting'
          : anyPending ? 'done' : 'idle'
        const stateLabel = state === 'todo' ? 'まだ選んでいません'
          : state === 'waiting' ? 'ほかの人を待っています'
          : state === 'done' ? '済み' : null
        const portrait = portraitHd(member.characterId)
        return (
          <button
            key={member.memberId}
            type="button"
            className={`party-bar__member party-bar__member--${state}${member.memberId === viewedId ? ' is-viewed' : ''}`}
            aria-pressed={member.memberId === viewedId}
            aria-label={stateLabel ? `${name}（${stateLabel}）` : name}
            disabled={disabled}
            onClick={() => onSelect(member.memberId)}
          >
            <img
              className="party-bar__portrait"
              src={portrait.src}
              data-hd={portrait.hd ? '' : undefined}
              alt=""
              draggable={false}
              onError={(event) => {
                event.currentTarget.onerror = null
                event.currentTarget.removeAttribute('data-hd')
                event.currentTarget.src = resolveCharacterPortrait(member.characterId) ?? DEFAULT_CHARACTER_PORTRAIT
              }}
            />
            <span className="party-bar__text">
              <span className="party-bar__name">{name}</span>
              <span className="party-bar__hp">{member.currentHp}/{member.maxHp}</span>
            </span>
            {state !== 'idle' && (
              <span className="party-bar__mark" aria-hidden="true">
                {state === 'todo' ? '●' : state === 'waiting' ? '…' : '✓'}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
