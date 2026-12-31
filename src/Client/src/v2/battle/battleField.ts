// src/Client/src/v2/battle/battleField.ts
// 戦いの場（雷雨・サーチライト）の、名前と文・標的が付いていて照らされる人。純粋関数だけ。景色に重ねる物は FieldWeather.tsx、照らす光は Searchlights.tsx。
// 場は BattleStateDto.fieldId で決まる。無い時は、場の無い、今までの戦い（何も出さない）。知らない ID は、サーバーの文（fieldDescription）をそのまま出す。
// 次に標的が付く相手は、そのターンの行動で変わるので、どこにも書かない（2026-12-31 決定。サーバーは nextLightSide・nextLightTargets を送ってくるが、使わない）。
import type { BattleStateDto } from '../../api/types'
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

export function fieldView(id: string | null | undefined, description?: string | null): FieldView | null {
  if (!id) return null
  const known = isKnown(id) ? id : null
  if (known) return { id, known, ...FIELD_DEFS[known] }
  // 文も届いていない、知らない場は、出しても読めないので出さない。
  return description ? { id, known, name: '場', desc: description, detail: null } : null
}

/** 場の印（場の札と、前のターンの記録に出す）。印の無い場は null。 */
export const fieldIcon = (known: FieldId | null): string | null => known === 'thunderstorm' ? systemIcon('charge') : known === 'searchlight' ? statusIcon('marked') : null

export const stormy = (state: Pick<BattleStateDto, 'fieldId'>): boolean => state.fieldId === 'thunderstorm'

/**
 * サーチライトに照らされる人: 今、標的（marked）が付いている全員（敵・主人公・呼んだ仲間。倒れた人は除く）。
 * 場・ターン・何で付いた標的かは見ない。標的の印が出ている間は照らし、消えたら消す。
 */
export const markedIds = (state: Pick<BattleStateDto, 'allies' | 'enemies'>): string[] =>
  [...state.allies, ...state.enemies].filter(actor => actor.currentHp > 0 && (actor.statuses.marked ?? 0) > 0).map(actor => actor.instanceId)
