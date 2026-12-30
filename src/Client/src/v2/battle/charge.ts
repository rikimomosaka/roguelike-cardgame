// src/Client/src/v2/battle/charge.ts
// 帯電の札（体力の棒の右の端）と、雷雨のターンの終わりに落ちる落雷の見込み。純粋関数だけ。
// 帯電は状態ではない（CombatActorDto.charge）。状態の印の列にも、状態の一覧の窓にも出さない。帯電そのものは、ただの数で害は無い。落雷は、場「雷雨」の決まり。
//
// 落雷で減る HP の見込みは、今見えている数から出す（サーバーは見込みを送らない）:
//   落雷 = 今の帯電。ブロックは、先にアタックを受けて残った分だけが防ぎ、その後にバリアが HP の減りを止める。
//   敵がこれから得るブロックは数えない。敵が全滅する時は、味方に落ちない。
import type { BattleStateDto, CombatActorDto } from '../../api/types'
import { stormy } from './battleField'

/**
 * value = 今の帯電。storm = 雷雨の間（帯電 0 でも札を薄く出し、「落雷N」を添える）。
 * loss = 落雷で減る HP の見込み（0 = 減らない・出さない）。before = その前に、アタックで減る HP の見込み。
 * lethal = アタックは耐えるが、落雷でダウンする見込み。
 */
export type ChargeTag = { value: number; storm: boolean; loss: number; before: number; lethal: boolean }

const NO_TAGS: ReadonlyMap<string, ChargeTag> = new Map()
const count = (value: number | null | undefined): number => typeof value === 'number' && value > 0 ? Math.floor(value) : 0

/** 落雷より先に、アタックで減る HP と、その後に残るブロック。サーバーの見立て（outlook）が無い時は、アタックを数えない。 */
function afterAttacks(state: BattleStateDto, actor: CombatActorDto): { before: number; block: number } {
  const mine = state.outlook?.allies.find(ally => ally.instanceId === actor.instanceId)
  if (mine) return { before: count(mine.hpLossAfterBlock), block: Math.max(0, count(actor.blockDisplay) - count(mine.incomingTotal)) }
  const reserved = count(state.outlook?.enemies.find(foe => foe.instanceId === actor.instanceId)?.reservedHpLoss)
  // HP まで届くアタックなら、ブロックはもう残っていない。
  return { before: reserved, block: reserved > 0 ? 0 : count(actor.blockDisplay) }
}

/** 今予約しているアタックで、敵が全滅する見込み（味方に落雷は落ちない）。 */
const clearing = (state: BattleStateDto): boolean => {
  const foes = state.enemies.filter(actor => actor.currentHp > 0)
  return foes.length > 0 && foes.every(actor => afterAttacks(state, actor).before >= actor.currentHp)
}

/**
 * 帯電の札を出す人と、その中身。帯電の無い人は入れない（雷雨の間は、0 の人も入れる）。倒れている人には出さない。
 * foreseeing = false は、ターンの解決を流している間・前の記録を見ている間（もう落ち始めているので、見込みは出さない）。
 */
export function chargeTags(state: BattleStateDto, foreseeing = true): ReadonlyMap<string, ChargeTag> {
  const storm = stormy(state)
  const tags = new Map<string, ChargeTag>()
  const ahead = storm && foreseeing && state.outcome === 'Pending'
  const spared = ahead && clearing(state)
  for (const actor of [...state.allies, ...state.enemies]) {
    const value = count(actor.charge)
    if (actor.currentHp <= 0 || (value === 0 && !storm)) continue
    const { before, block } = afterAttacks(state, actor)
    const through = Math.max(0, value - block)
    const loss = !ahead || (spared && actor.side === 'Ally') ? 0 : through > 0 && (actor.statuses.barrier ?? 0) > 0 ? 0 : through
    const left = Math.max(0, actor.currentHp - before)
    tags.set(actor.instanceId, { value, storm, loss: Math.min(loss, left), before: loss > 0 ? before : 0, lethal: loss > 0 && left > 0 && loss >= left })
  }
  return tags.size > 0 ? tags : NO_TAGS
}

/** 中身が同じか（状態が届くたびに作り直すので、Actor を描き直さないように中身で比べる）。 */
export const sameCharge = (a: ChargeTag | null | undefined, b: ChargeTag | null | undefined): boolean =>
  a === b || (!!a && !!b && a.value === b.value && a.storm === b.storm && a.loss === b.loss && a.before === b.before && a.lethal === b.lethal)

/** 体力の棒の中の、落雷で減る所（棒の幅に対する割合。from = 左の端）。減らない時は null。 */
export function strikeSpan(tag: ChargeTag, hp: number, maxHp: number): { from: number; width: number } | null {
  if (tag.loss <= 0 || maxHp <= 0) return null
  const end = Math.max(0, Math.min(hp, maxHp) - tag.before)
  const start = Math.max(0, end - tag.loss)
  return end > start ? { from: start / maxHp, width: (end - start) / maxHp } : null
}

/** 札の説明のポップ。帯電そのもの（無害な数）と、落雷（雷雨の決まり）を、分けて書く。 */
export function chargeTip(tag: ChargeTag): { name: string; statusLine?: string; desc: string } {
  return {
    name: '帯電',
    desc: [
      `今の帯電は[N:${tag.value}]。帯電そのものは、体に害の無い数。[K:storeCharge]で増え、[K:discharge]で払う。ターンが終わっても減らない。`,
      tag.storm && `雷雨の間は、ターン終了時に、帯電と同じ[N:${tag.value}]の落雷ダメージを受ける。落雷はブロックで防げて、受けても帯電は減らない。放電すると落雷が軽くなる。`,
      tag.loss > 0 && (tag.lethal ? '今のままだと、落雷でダウンする見込み。' : `今のままだと、落雷でHPが[N:${tag.loss}]減る見込み。`),
    ].filter(Boolean).join('\n'),
  }
}

export const chargeLabel = (tag: ChargeTag): string => [
  `帯電 ${tag.value}`, tag.storm && `ターン終了時に落雷${tag.value}`, tag.lethal ? '落雷でダウンする見込み' : tag.loss > 0 && `落雷でHPが${tag.loss}減る見込み`,
].filter(Boolean).join('、')

/** READY の上に出す警告。落雷でダウンする見込みの味方がいる時だけ（いなければ null）。 */
export function strikeWarning(state: BattleStateDto, tags: ReadonlyMap<string, ChargeTag>, heroId: string | undefined, nameOf: (id: string) => string): string | null {
  const down = state.allies.filter(actor => tags.get(actor.instanceId)?.lethal).map(actor => actor.instanceId)
  if (down.length === 0) return null
  return heroId !== undefined && down.includes(heroId) ? '落雷でダウンする見込み' : `落雷で${down.map(nameOf).join('と')}がダウンする見込み`
}
