// 戦技・奥義を使ったのが誰かの見分けと、技の名前。新旧の戦闘画面が同じ決まりを使う。
// 画面いっぱいの名乗り（カットイン）を出すのは主人公だけ。敵・呼んだ仲間・味方にした敵の技は、本人の頭上に名前だけを出す。
import type { BattleEventDto, BattleStateDto, CombatActorDto } from '../../api/types'

export type SkillKind = 'tactical' | 'ultimate'

const KIND_NAME: Readonly<Record<SkillKind, string>> = { tactical: '戦技', ultimate: '奥義' }
const isKind = (id: string | null | undefined, kind: SkillKind) => id?.toLowerCase() === kind

/** 戦技か奥義か。行動の記録では note に敵の技の名前が入るので、出所（source）の ID も見る。 */
export const skillKindOf = (event: Pick<BattleEventDto, 'note' | 'source'>): SkillKind =>
  isKind(event.note, 'ultimate') || isKind(event.source?.definitionId, 'ultimate') ? 'ultimate' : 'tactical'

/** その人がいる所を、渡した状態の順に探す（戦闘の途中で呼ばれた仲間は、前の状態にはいない）。 */
export function findCaster(actorId: string | null | undefined, ...states: readonly (BattleStateDto | null | undefined)[]): CombatActorDto | undefined {
  if (!actorId) return undefined
  for (const state of states) {
    const found = state && [...state.allies, ...state.enemies].find(actor => actor.instanceId === actorId)
    if (found) return found
  }
  return undefined
}

/** 主人公（自分・パーティの仲間）か。 */
export const isHeroActor = (actor: Pick<CombatActorDto, 'side' | 'definitionId'> | undefined): boolean =>
  actor?.side === 'Ally' && actor.definitionId === 'hero'

/**
 * 頭上に出す技の名前。敵の技は、出来事（行動の記録では note）に名前が入っている。
 * 呼んだ仲間の技は ID しか届かないので、図鑑から引いた名前（catalogName）を使う。どれも無ければ「戦技」「奥義」。
 */
export function skillNameOf(
  event: Pick<BattleEventDto, 'note' | 'source' | 'skillName'>, actor: CombatActorDto | undefined, catalogName?: string | null,
): string {
  const kind = skillKindOf(event)
  const written = isKind(event.note, 'tactical') || isKind(event.note, 'ultimate') ? null : event.note
  const own = kind === 'ultimate' ? actor?.ultimateSkill : actor?.tacticalSkill
  return event.skillName || written || own?.name || catalogName || KIND_NAME[kind]
}
