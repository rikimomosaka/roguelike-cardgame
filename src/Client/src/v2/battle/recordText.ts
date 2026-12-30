// src/Client/src/v2/battle/recordText.ts
// 記録の窓（RecordWindow.tsx）の字。用語は正式な物（ブロック・HP・ゲージ）で書き、確かめられない理由は書かない。
import type { CardCatalog, CharacterCatalog, PotionCatalog, RelicCatalog } from '../../api/catalog'
import { FIELD_DEFS, STATUS_DEFS } from '../../components/CardDesc'
import { cardDisplay } from '../../components/cardDisplay'
import { skillText } from '../../components/skillUsage'
import { statusFeedbackText } from '../../screens/battleScreen/statusFeedback'
import type { Cause, CauseKind, Effect, NoRecord, Phase, TurnRecord, What } from './chronicle'

export type RecordCatalogs = { cards: CardCatalog | null; relics: RelicCatalog | null; potions: PotionCatalog | null; characters: CharacterCatalog | null }

export const PHASE_NAME: Readonly<Record<Phase, string>> = { start: '戦いの始まり', plan: 'カードを使っている間', end: 'ターンの終わり', next: '次のターンの始まり' }

const KIND_NAME: Readonly<Record<CauseKind, string>> = { card: 'カード', relic: 'レリック', power: 'アーツ', potion: 'ポーション', status: '状態', skill: '戦技', trait: '特性', field: '場' }
/** クラスの特性の ID の頭（data/Party/class-traits.json）。 */
const CLASS_TRAIT = 'class_'

export type CauseWords = { kind: string; name: string; text: string }

/** 元になった物の、種類・名前・効果の文（印の付いた、カードの文と同じ形）。 */
export function causeWords(cause: Cause, { cast, upgraded }: Pick<TurnRecord, 'cast' | 'upgraded'>, { cards, relics, potions, characters }: RecordCatalogs): CauseWords {
  const { kind, id, cardId, actorId } = cause
  const owner = characters?.[(actorId && cast[actorId]?.characterId) ?? '']
  switch (kind) {
    case 'card':
    case 'power': {
      const { name, description, upgradedDescription } = cardDisplay(id, cards)
      const better = cardId !== null && upgraded.has(cardId)
      return { kind: KIND_NAME[kind], name: `${name}${better ? '+' : ''}`, text: (better && upgradedDescription) || description }
    }
    case 'relic': return { kind: KIND_NAME.relic, name: relics?.[id]?.name ?? id, text: relics?.[id]?.effectText || (relics?.[id]?.description ?? '') }
    case 'potion': return { kind: KIND_NAME.potion, name: potions?.[id]?.name ?? id, text: potions?.[id]?.description ?? '' }
    case 'status': return { kind: KIND_NAME.status, name: STATUS_DEFS[id]?.name ?? id, text: STATUS_DEFS[id]?.desc ?? '' }
    case 'field': {
      const field = Object.entries(FIELD_DEFS).find(([key]) => key === id)?.[1]
      return { kind: KIND_NAME.field, name: field?.name ?? id, text: field?.desc ?? '' }
    }
    case 'skill': {
      const skill = owner?.skills?.find(entry => entry.id === id)
      const word = id === 'ultimate' ? '奥義' : KIND_NAME.skill
      // カードの文と同じく、使える回数の行（「ターン中1度だけ使用可能(0/1)。」）から書く。
      return { kind: word, name: skill?.name ?? word, text: skill ? skillText(skill) : '' }
    }
    case 'trait': return id.startsWith(CLASS_TRAIT)
      ? { kind: 'クラス特性', name: owner?.classTraitName ?? 'クラス特性', text: owner?.classTraitEffects ?? '' }
      : { kind: KIND_NAME.trait, name: owner?.traitName ?? KIND_NAME.trait, text: owner?.traitEffects ?? owner?.traitDescription ?? '' }
  }
}

const BY_WAY: Readonly<Record<Exclude<Extract<What, { kind: 'hit' }>['way'], 'attack'>, string>> = { reflect: '反射で', poison: '毒で', burn: '火傷で', self: '自分の効果で', lightning: '落雷で' }

/** 起きた事を文にする。数のつながりが合わない所は、数だけを書く（攻勢・位相・手薄などの内訳は届かない）。 */
export function effectText(what: What): string {
  switch (what.kind) {
    case 'hit': {
      const { way, power, covered, guarded, dealt, lost, down } = what
      const left = (power ?? 0) - covered - guarded
      return [
        way !== 'attack' ? `${BY_WAY[way]}${dealt + guarded}のダメージを受けた。` : power === null ? `${dealt + guarded}のダメージを受けた。` : `${power}のアタックを受けた。`,
        covered > 0 && `${covered}は、味方が代わりに防いだ。`,
        what.just && 'ジャストガード！',
        guarded > 0 && `ブロックで${guarded}を防いだ。`,
        what.preserved && 'ブロックは消費しなかった。',
        way === 'attack' && power !== null && left > 0 && left !== dealt && `残りの${left}は、${dealt}になって当たった。`,
        down ? `HPが${lost}減って、倒れた。` : lost > 0 ? `HPが${lost}減った。` : 'HPは減っていない。',
      ].filter(Boolean).join('')
    }
    case 'cover': return (what.just?'ジャストガード！':'')+(what.preserved
      ? `味方の代わりに${what.amount}を防ぎ、ブロックは消費しなかった。`
      : `味方の代わりに攻撃を受け、ブロックが${what.amount}減った。`)
    case 'block': return what.amount > 0 ? `ブロックを${what.amount}得た。` : `ブロックを${-what.amount}使った。`
    case 'heal': return `HPが${what.amount}回復した。`
    case 'gauge': return `ゲージが${Math.abs(what.amount)}${what.amount > 0 ? '増え' : '減っ'}${what.left === null ? 'た' : `て、${what.left}になった`}。`
    case 'status': return `${statusFeedbackText(what.id, what.amount)}。`
    case 'charge': return `${what.field ? '' : what.engraved ? '刻印の蓄電：' : '蓄電：'}帯電+${what.amount}。`
    case 'discharge': return what.cleared ? `絶縁テープ：帯電が${what.amount}消えた。`
      : what.short > 0 ? `放電：帯電があと${what.short}足りず、効果は起きなかった。` : `放電${what.amount}。帯電が${what.amount}減った。`
    case 'engrave': return `カード${what.amount}枚に、蓄電を刻印した。`
  }
}

/** 元が確かめられない出来事に添える、その時の様子。 */
export const strayText = (name: string | null, phase: Phase): string => `${name ? `「${name}」を使っている間` : PHASE_NAME[phase]}に起きた事です。何が起こしたかまでは、記録に残っていません。`

/** その人の 1 ターンの合計。 */
export function tallyText(effects: readonly Effect[]): string {
  let lost = 0, healed = 0, guarded = 0
  for (const { what } of effects) {
    if (what.kind === 'hit') { lost += what.lost; guarded += what.guarded }
    if (what.kind === 'cover') guarded += what.amount
    if (what.kind === 'heal') healed += what.amount
  }
  const parts = [lost > 0 && `HPが${lost}減った`, healed > 0 && `HPが${healed}回復した`, guarded > 0 && `ブロックで${guarded}を防いだ`].filter(Boolean)
  return parts.length > 0 ? `合わせて、${parts.join('。')}。` : 'HPは変わっていません。'
}

/** 記録が無い時・一部が抜けている時の知らせ。 */
export const NO_RECORD: Readonly<Record<NoRecord, string>> = {
  first: 'まだターンが終わっていません。ターンが終わると、起きた事がここに並びます。',
  reload: '画面を読み込み直したため、前のターンの記録はありません。次のターンが終わると、また見られます。',
  network: '通信が途切れたため、前のターンの記録はありません。次のターンが終わると、また見られます。',
}
export const GAP_NOTE = { reload: '画面を読み込み直す前に起きた事は、入っていません。', network: '通信が途切れている間に起きた事は、入っていません。' } as const

/** 続けて起きた、同じ人の同じ出来事（連撃など）を 1 つにまとめる。続きがある物は、まとめない。 */
export function foldEffects(effects: readonly Effect[]): { effect: Effect; times: number }[] {
  const rows: { effect: Effect; times: number }[] = []
  for (const effect of effects) {
    const last = rows.at(-1)
    if (last && last.effect.targetId === effect.targetId && last.effect.links.length === 0 && effect.links.length === 0
      && JSON.stringify(last.effect.what) === JSON.stringify(effect.what)) last.times++
    else rows.push({ effect, times: 1 })
  }
  return rows
}
