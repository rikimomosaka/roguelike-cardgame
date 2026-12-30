// src/Client/src/v2/battle/battleField.ts
// 戦いの場（雷雨・サーチライト）の、名前と文・次に標的が付く相手。純粋関数だけ。景色に重ねる光は FieldWeather.tsx。
// 場は BattleStateDto.field の ID で決まる。無い時は、場の無い、今までの戦い（何も出さない）。知らない ID は、サーバーの名前と文をそのまま出す。
import type { ActorSide, BattleFieldDto, BattleStateDto, CombatActorDto } from '../../api/types'
import { FIELD_DEFS } from '../../components/CardDesc'
import { statusIcon, systemIcon } from '../../presentation/assets'

export type FieldId = keyof typeof FIELD_DEFS
export type FieldView = {
  id: string
  /** 景色に重ねる光が用意してある場か。 */
  known: FieldId | null
  name: string
  /** 場の札の文と、長押し・カーソルを合わせた時に足す、詳しい文。 */
  desc: string
  detail: string | null
}

const isKnown = (id: string): id is FieldId => Object.hasOwn(FIELD_DEFS, id)

export function fieldView(field: Pick<BattleFieldDto, 'id' | 'name' | 'description'> | null | undefined): FieldView | null {
  if (!field?.id) return null
  const known = isKnown(field.id) ? field.id : null
  if (known) return { id: field.id, known, ...FIELD_DEFS[known] }
  // 名前も文も届いていない、知らない場は、出しても読めないので出さない。
  return field.name ? { id: field.id, known, name: field.name, desc: field.description ?? '', detail: null } : null
}

/** 場の印（場の札と、地図のマスに出す）。印の無い場は null。 */
export const fieldIcon = (known: FieldId | null): string | null => known === 'thunderstorm' ? systemIcon('charge') : known === 'searchlight' ? statusIcon('marked') : null

export const stormy = (state: Pick<BattleStateDto, 'field'>): boolean => state.field?.id === 'thunderstorm'

/** そのターンに、サーチライトが照らす側: 奇数ターンは敵、偶数ターンは味方。 */
export const litSide = (turn: number): ActorSide => turn % 2 === 1 ? 'Enemy' : 'Ally'

const living = (actors: readonly CombatActorDto[]) => actors.filter(actor => actor.currentHp > 0)

/** 現在 HP が最も多い全員（同率は全員）。 */
function tallest(actors: readonly CombatActorDto[]): string[] {
  const alive = living(actors)
  const most = Math.max(0, ...alive.map(actor => actor.currentHp))
  return alive.filter(actor => actor.currentHp === most).map(actor => actor.instanceId)
}

/**
 * サーチライトの当たり方。lit = 今のターンに照らされている人（照らす側で、標的が付いている人）。
 * next = このままなら次のターンの始めに標的が付く人（サーバーが書いていれば、その人たち）。side = その人たちの側。
 */
export type Spotlight = { lit: readonly string[]; next: readonly string[]; side: ActorSide }

export function spotlightOf(state: BattleStateDto): Spotlight | null {
  if (state.field?.id !== 'searchlight') return null
  const of = (side: ActorSide) => side === 'Enemy' ? state.enemies : state.allies
  const side = litSide(state.turn + 1)
  const told = state.field.nextTargetInstanceIds
  const known = new Set([...living(state.allies), ...living(state.enemies)].map(actor => actor.instanceId))
  return {
    lit: living(of(litSide(state.turn))).filter(actor => (actor.statuses.marked ?? 0) > 0).map(actor => actor.instanceId),
    next: told ? told.filter(id => known.has(id)) : tallest(of(side)),
    side,
  }
}

/** 場の札の下に添える、次に標的が付く相手の 1 行（「次は敵: ネオンドローン」）。相手がいなければ null。 */
export function nextLine(light: Spotlight, nameOf: (id: string) => string): string | null {
  if (light.next.length === 0) return null
  const names = [...new Set(light.next.map(nameOf))]
  const many = light.next.length > names.length ? `${light.next.length}体` : ''
  return `次は${light.side === 'Enemy' ? '敵' : '味方'}: ${names.length > 2 ? `${names[0]}たち${light.next.length}体` : `${names.join('と')}${many}`}`
}
