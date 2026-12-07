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
  /**
   * ルームのラン: 画面の左に縦に並べる。押しても見るメンバーは替わらない（自分の席に固定）。押すと、その人の様子を見る窓が開く。
   * 席の名前（アカウント ID）と、切断中・CPU の印を出す。枠は席の色。
   */
  room?: {
    selfId: string
    seatNames: Record<string, string>
    /** つながっていない席。 */
    disconnected: string[]
    colors?: Record<string, string>
    /** メンバーを押した（その人の様子を見る窓を開く）。 */
    onInspect?: (memberId: string) => void
  }
}

/**
 * 複数キャラのランで、戦闘の外の画面の上に並べるメンバーの切り替え。押すと、その人の報酬・商人・イベント・休憩・
 * デッキに替わる。1 人のランでは出さない（呼び出し側で出し分ける）。
 */
export function PartyBar({ members, names, viewedId, needingAction, waitingForOthers, onSelect, disabled, room }: Props) {
  const anyPending = needingAction.length > 0 || waitingForOthers.length > 0
  const ordered = [...members].sort((left, right) => left.slotIndex - right.slotIndex)
  return (
    <div className={`party-bar${room ? ' party-bar--room' : ''}`} role="group" aria-label="パーティ">
      {ordered.map(member => {
        const name = names[member.characterId] ?? member.characterId
        const state = needingAction.includes(member.memberId) ? 'todo'
          : waitingForOthers.includes(member.memberId) ? 'waiting'
          : anyPending ? 'done' : 'idle'
        const stateLabel = state === 'todo' ? 'まだ選んでいません'
          : state === 'waiting' ? 'ほかの人を待っています'
          : state === 'done' ? '済み' : null
        const portrait = portraitHd(member.characterId)
        if (room) {
          const cpu = member.controlMode === 'Cpu'
          const away = room.disconnected.includes(member.memberId)
          const roomState = cpu ? 'idle' : state
          const seat = room.seatNames[member.memberId] ?? member.memberId
          return (
            <button
              type="button"
              key={member.memberId}
              aria-label={`${seat}（${name}）の様子を見る`}
              onClick={() => room.onInspect?.(member.memberId)}
              className={`party-bar__member party-bar__member--readonly party-bar__member--${roomState}${member.memberId === viewedId ? ' is-viewed' : ''}`}
              style={room.colors?.[member.memberId] ? { borderColor: room.colors[member.memberId] } : undefined}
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
                <span className="party-bar__name">
                  <span>{seat}</span>
                  {member.memberId === room.selfId && <span className="party-bar__tag">あなた</span>}
                  {cpu && <span className="party-bar__tag party-bar__tag--cpu">CPU</span>}
                  {away && <span className="party-bar__tag party-bar__tag--away">切断中</span>}
                </span>
                <span className="party-bar__hp">{member.currentHp}/{member.maxHp}</span>
              </span>
              {roomState !== 'idle' && (
                <span className="party-bar__mark" title={stateLabel ?? undefined}>
                  <span aria-hidden="true">{roomState === 'todo' ? '●' : roomState === 'waiting' ? '…' : '✓'}</span>
                  <span className="party-bar__sr">{stateLabel}</span>
                </span>
              )}
            </button>
          )
        }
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
