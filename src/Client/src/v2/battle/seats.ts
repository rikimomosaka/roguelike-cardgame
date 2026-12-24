// src/Client/src/v2/battle/seats.ts
// 何人かで戦う時の、席の読み取り: 主人公の呼び方・隊の札（ui/PartyStrip.tsx）に出す物・待っている理由。純粋関数だけ。
import type { BattleParticipantDto, BattleStateDto } from '../../api/types'
import { findParticipantForActor } from '../../screens/battleScreen/participantPresentation'
import { heroParticipants, isCpuOnlyBattle, isHeroAlive } from '../../screens/battleScreen/partyControl'
import type { SeatChip, SeatMark } from '../ui/PartyStrip'
import type { Playing } from './director'

/** ルームの戦闘に要る、旅の画面の物。 */
export type BattleRoom = {
  /** 自分の席。 */
  me: string
  host: boolean
  nameOf: (memberId: string) => string
  colorOf: (memberId: string) => string
  /** 通信が切れている人。 */
  away: ReadonlySet<string>
  /** 戦いの知らせ（番号 = 行動の記録の番号）。返すのは、聞くのをやめる関数。 */
  subscribe: (listener: (sequence?: number) => void) => () => void
  /** 自分の通信がつながっているか。 */
  linked: boolean
  /** ランには、もう戦闘が無い（ほかの人が結果を受け取った・ランごと終わった）。 */
  over: boolean
  /** ランごと終わっていて、もう見せる物が無い。 */
  onGone?: () => void
  /** ルームの困り事（自分やホストの通信が切れている、など）。待っている理由より先に出す。 */
  notice?: string | null
  /** その人の様子を開く。hp = 戦っている間の、今の HP。 */
  onInspect: (memberId: string, hp?: { current: number; max: number }) => void
  /** CPU に渡った自分の席を、手動に戻す。 */
  onTakeBack: () => void
}
/** 何人かで戦う時の、旅の画面とのつなぎ。 */
export type BattleCompany = {
  /** 1 人で何人も動かす時に、最初に動かす人と、替わった時の知らせ（地図で見ている人とそろえる）。 */
  first?: string | null
  onControl?: (memberId: string) => void
  room?: BattleRoom | null
}

/** その主人公の、キャラクターの ID（主人公でなければ null）。 */
export const characterOf = (state: BattleStateDto, actorId: string): string | null =>
  state.allies.some(actor => actor.instanceId === actorId && actor.definitionId === 'hero') ? findParticipantForActor(state, actorId)?.characterId ?? null : null

export type Names = {
  accountId: string
  characters: Readonly<Record<string, string>>
  room: Pick<BattleRoom, 'nameOf'> | null
}
const characterName = (seat: BattleParticipantDto, { characters }: Pick<Names, 'characters'>): string =>
  (seat.characterId && characters[seat.characterId]) || seat.characterId || seat.participantId

/** 主人公の呼び方: 1 人の旅では自分（アカウント）、1 人で何人も動かす時はキャラの名前、ルームでは席の名前。 */
export function heroNameOf(state: BattleStateDto, actorId: string, names: Names): string {
  const seat = findParticipantForActor(state, actorId)
  if (!seat || heroParticipants(state).length < 2) return names.accountId
  return names.room ? names.room.nameOf(seat.participantId) : characterName(seat, names)
}

function marksOf(state: BattleStateDto, seat: BattleParticipantDto, away: boolean): SeatMark[] {
  if (!isHeroAlive(state, seat)) return [{ text: 'ダウン', tone: 'down' }]
  const cpu = seat.controllerKind === 'Cpu'
  const next = seat.pendingControllerKind
  const marks: SeatMark[] = []
  if (seat.isReady && state.phase === 'PlayerInput' && state.outcome === 'Pending') marks.push({ text: 'READY', tone: 'ready' })
  // 替わる約束がある時は、それだけを書く（印を並べると、隣の札の印に重なる）。
  if (next && (next === 'Cpu') !== cpu) marks.push({ text: next === 'Cpu' ? '次から CPU' : '次から手動', tone: 'wait' })
  else if (cpu) marks.push({ text: 'CPU', tone: 'cpu' })
  if (away) marks.push({ text: '切断中', tone: 'away' })
  return marks
}

/** 隊の札（主人公が 1 人の戦いでは出さない）。controlled = 今動かしている人。locked = 今は替われない。 */
export function battleSeats(state: BattleStateDto, { controlled, locked, room, ...who }: Omit<Names, 'room'> & {
  controlled: string | null
  locked: boolean
  room: Pick<BattleRoom, 'me' | 'nameOf' | 'colorOf' | 'away'> | null
}): SeatChip[] {
  const heroes = heroParticipants(state)
  if (heroes.length < 2) return []
  return heroes.map((seat): SeatChip => {
    const id = seat.participantId
    const hero = state.allies.find(actor => actor.instanceId === seat.actorInstanceId)
    const character = characterName(seat, who)
    const chip = {
      id, characterId: seat.characterId ?? 'default', hp: { current: hero?.currentHp ?? 0, max: hero?.maxHp ?? 1 }, marks: marksOf(state, seat, room?.away.has(id) === true),
    }
    if (room) {
      const [name, mine] = [room.nameOf(id), id === room.me]
      return { ...chip, name, mine, color: room.colorOf(id), label: `${name}（${mine ? 'あなた・' : ''}${character}）の様子を見る` }
    }
    return { ...chip, name: character, pressed: id === controlled, disabled: locked || !isHeroAlive(state, seat), label: `${character} を操作する` }
  })
}

/** ルームで、何を待っていて操作できないか（動ける時と、ほかの人の行動を流しているだけの時は null。AUTO はボタンが言う）。 */
export function waitingFor(state: BattleStateDto, { playing, ready, fallen, host }: { playing: Playing | null; ready: boolean; fallen: boolean; host: boolean }): string | null {
  if (state.outcome !== 'Pending') return null
  if (playing === 'turn') return 'ターンを解決しています'
  if (playing === 'auto' || state.phase !== 'PlayerInput' || state.pendingCardPlay) return null
  if (isCpuOnlyBattle(state)) return host ? null : 'ホストが進めるのを待っています'
  if (fallen) return '仲間が戦っています'
  return ready ? 'ほかの人を待っています' : null
}
