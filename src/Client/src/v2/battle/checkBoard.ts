// src/Client/src/v2/battle/checkBoard.ts
// 行動確認の右下の一覧の中身。敵・味方にした敵・呼んだ仲間・ほかの席の主人公で、同じ形にする（2026-12-31〜）:
//   見出し = 帯電（刻印の枚数）とゲージ。行 = 戦技・奥義・札（使用制限・条件・放電のある札だけ）。
//   右の欄 = 「このターン」（金色）／「あとNターン」／「ゲージ x/y」／条件に足りない理由／「封印中」。
// 純粋関数だけ。ゲームの計算はしない（届いた数と理由を並べるだけ）。出す所は FoeSkillBoard.tsx。
import type { CardCatalog } from '../../api/catalog'
import type { BattleCardInstanceDto, BattleStateDto, CharacterSkillCatalogEntryDto, CombatActorDto } from '../../api/types'
import { STATUS_DEFS } from '../../components/CardDesc'
import { lineLooks, shortText, withWait, type CardConditionView } from '../../components/cardLines'
import { periodRule, skillLimit, skillPeriod } from '../../components/skillUsage'
import { COMBO_GAUGE_MAX } from '../../screens/battleScreen/comboSkillPresentation'
import { stormy } from './battleField'
import type { SkillId, SkillView } from './battleModel'
import { foeSkillRule, foeSkillsOf, foeSkillState, foeSkillText, turnsLeftText, type CheckState } from './foeSkills'

export type CheckRow = {
  key: string
  id: SkillId | 'card'
  /** 戦技・奥義・札。 */
  kind: string
  name: string
  /** 使用制限の短い形（「3ターンに1度」「ゲージ5」「放電3」）。無ければ空。 */
  rule: string
  /** 右の欄。届いていなければ null（名前だけ）。 */
  state: CheckState | null
  /** 説明のポップの文と、その中の「条件」「放電」の行の色。 */
  desc: string
  conditions: CardConditionView
}
export type CheckBoardView = {
  /** 帯電（使っていない戦いでは null）。engraved = 蓄電を刻んだ札がある所（「刻印 山札3」）。 */
  charge: { value: number; engraved: string | null } | null
  /** ゲージ（使わない人では null）。 */
  gauge: { now: number; max: number } | null
  rows: CheckRow[]
  /** 2 列に並べる（3 行以上を 1 列に積むと、敵の体力の棒に掛かる）。 */
  wide: boolean
}

/** 札の行は、多くてもこれだけ（全部は、手札・図鑑で読める。一覧が戦場に掛からないように）。 */
export const MOST_CARDS = 2
/** 手札がこの枚数までなら、一覧を 2 列に広げても、手札に掛からない。多い時は 1 列 2 行まで（札の条件は、見えている手札そのもので読める）。 */
export const ROOMY_HAND = 3
const NARROW_ROWS = 2

type Watching = {
  /** その人の目線の状態（takeover.ts の deskOf）。 */
  desk: BattleStateDto
  actor: CombatActorDto
  /** 主人公・呼んだ仲間の、図鑑の戦技・奥義と、その見え方（takeover.ts の watchedSkills）。 */
  defs?: readonly CharacterSkillCatalogEntryDto[] | null
  views: readonly SkillView[]
  cards: CardCatalog | null
  /** 手札の中身が届かない人（敵）の、図鑑の行動デッキ。 */
  deck?: readonly { cardId: string; upgraded?: boolean }[] | null
}

/** 主人公・呼んだ仲間の技の、今の様子。見る順は、battleModel.ts の skillViews と同じ。 */
function ownState(desk: BattleStateDto, actor: CombatActorDto, skill: CharacterSkillCatalogEntryDto, view: SkillView): CheckState {
  if (desk.characterSkillsRestricted) return { tone: 'sealed', text: (actor.statuses.sleep ?? 0) > 0 ? '休眠中' : '封印中' }
  const left = desk.characterSkillTurnsUntilUsable?.[view.id] ?? 0
  if (left > 0) return { tone: 'wait', text: turnsLeftText(left) }
  const limit = skillLimit(skill)
  const used = desk.characterSkillUsesThisTurn?.[view.id] ?? (desk.usedCharacterSkillIdsThisTurn.includes(view.id) ? 1 : 0)
  if (limit > 0 && used >= limit) return { tone: 'wait', text: `使用済み ${used}/${limit}` }
  if (desk.comboGauge < view.gaugeCost) return { tone: 'wait', text: `ゲージ ${desk.comboGauge}/${view.gaugeCost}` }
  const unmet = desk.characterSkillUnmetReasons?.[view.id] ?? desk.skillRestrictions?.[view.id]
  if (unmet) return { tone: 'unmet', text: unmet }
  return { tone: 'now', text: view.gaugeCost > 0 ? `ゲージ ${view.gaugeCost}/${view.gaugeCost}` : '使用できる' }
}

const DISCHARGE = /^\[K:discharge\|\+?(\d+)\]/
const PERIOD = /^(\d+)ターンに1度だけ使用可能/

type Held = { cardId: string; upgraded: boolean; card: BattleCardInstanceDto | null }

/** 使用制限（nターンに1度）・条件・放電のどれかがある札だけを、行にする。どれも無い札は、出しても読む物が無い。 */
function cardRow({ cardId, upgraded, card }: Held, cards: CardCatalog | null, charge: number | null): CheckRow | null {
  const def = cards?.[cardId]
  if (!def) return null
  const raw = (upgraded ? card?.adjustedUpgradedDescription ?? def.upgradedDescription : null) ?? card?.adjustedDescription ?? def.description ?? ''
  const desc = withWait(raw, card?.turnsUntilUsable)
  const lines = desc.replace(/\\n/g, '\n').split('\n')
  const period = lines.map(line => PERIOD.exec(line)?.[1]).find(Boolean)
  const spends = lines.map(line => DISCHARGE.exec(line)?.[1]).filter(Boolean)
  const bound = lines.some(line => line.startsWith('[K:condition]'))
  if (!period && !bound && spends.length === 0) return null
  const conditions: CardConditionView = { charge, unmet: !!card?.conditionUnmetReason }
  const short = lineLooks(lines, conditions).find(look => look.short > 0)?.short ?? 0
  // 封印などの状態のせいで使えない時は、その名前。条件に足りないだけの時（cardPlayRestricted も true で届く）と分ける。
  const sealed = card?.cardPlayRestricted ? STATUS_DEFS[card.cardPlayRestrictionReason ?? '']?.name : undefined
  const left = card?.turnsUntilUsable ?? 0
  const state: CheckState | null = sealed ? { tone: 'sealed', text: `${sealed}中` }
    : left > 0 ? { tone: 'wait', text: turnsLeftText(left) }
      : card?.conditionUnmetReason ? { tone: 'unmet', text: card.conditionUnmetReason }
        : card?.cardPlayRestricted ? { tone: 'sealed', text: '使用できない' }
          : short > 0 ? { tone: 'unmet', text: shortText(short) }
            : spends.length > 0 && charge !== null ? { tone: 'lit', text: '放電できる' } : null
  return {
    key: `card:${card?.instanceId ?? cardId}`, id: 'card', kind: '札', name: upgraded ? `${def.name}+` : def.name,
    rule: [period && periodRule(Number(period)), spends.length > 0 && `放電${spends.join('・')}`, bound && '条件'].filter(Boolean).join('／'), state, desc, conditions,
  }
}

/** 蓄電を刻んだ札がある所（「刻印 山札3 捨札1」）。 */
function engravedText(actor: CombatActorDto): string | null {
  const piles = actor.engravedCharge
  if (!piles) return null
  const parts = ([['山札', piles.drawPile], ['手札', piles.hand], ['捨札', piles.discardPile]] as const).filter(([, amount]) => (amount ?? 0) > 0)
  return parts.length > 0 ? `刻印 ${parts.map(([name, amount]) => `${name}${amount}`).join(' ')}` : null
}

/** 一覧の中身。書く物が何も無ければ null（窓ごと出さない）。 */
export function checkBoardOf({ desk, actor, defs, views, cards, deck }: Watching): CheckBoardView | null {
  const charge = typeof actor.charge === 'number' ? Math.max(0, actor.charge) : null
  const foes = foeSkillsOf(actor, desk.turn)
  const skills: CheckRow[] = foes.length > 0
    ? foes.map(skill => ({
      key: skill.key, id: skill.id, kind: skill.kind, name: skill.name, rule: foeSkillRule(skill), state: foeSkillState(skill), desc: foeSkillText(skill),
      conditions: { charge, unmet: skill.unmet !== null },
    }))
    : views.flatMap((view): CheckRow[] => {
      const skill = defs?.find(one => one.id === view.id)
      if (!skill) return []
      const every = skillPeriod(skill)
      return [{
        key: `${view.id}:${view.name}`, id: view.id, kind: view.kind, name: view.name,
        rule: [every > 0 && periodRule(every), view.gaugeCost > 0 && `ゲージ${view.gaugeCost}`].filter(Boolean).join('／'),
        state: ownState(desk, actor, skill, view), desc: view.description, conditions: { charge, unmet: view.unmet === true },
      }]
    })

  const held: Held[] = desk.hand.length > 0 || !deck
    ? desk.hand.map(card => ({ cardId: card.cardDefinitionId, upgraded: card.isUpgraded, card }))
    : deck.map(({ cardId, upgraded }) => ({ cardId, upgraded: upgraded === true, card: null }))
  const seen = new Set<string>()
  const listed = held.flatMap(one => {
    const row = cardRow(one, cards, charge)
    // 同じ札が何枚あっても、1 行（回数も、同じ名前の札で共有する）。
    if (!row || seen.has(row.name)) return []
    seen.add(row.name)
    return [row]
  })

  const engraved = engravedText(actor)
  const spends = listed.some(row => row.rule.includes('放電'))
  const gauged = foes.some(skill => skill.meter?.mode === 'gauge') || (foes.length === 0 && views.some(view => view.gaugeCost > 0))
  const now = typeof actor.gauge === 'number' ? actor.gauge : desk.comboGauge
  const roomy = desk.hand.length <= ROOMY_HAND
  const rows = [...skills, ...listed.slice(0, roomy ? MOST_CARDS : Math.max(0, NARROW_ROWS - skills.length))]
  const view: CheckBoardView = {
    charge: charge !== null && (charge > 0 || stormy(desk) || spends || engraved) ? { value: charge, engraved } : null,
    gauge: gauged ? { now: Math.max(0, now), max: actor.gaugeMax || COMBO_GAUGE_MAX } : null,
    rows,
    wide: roomy && rows.length > NARROW_ROWS,
  }
  return view.rows.length > 0 || view.charge ? view : null
}

/** 読み上げ用の 1 行（「奥義「業火」 このターン」）。 */
export const checkRowLabel = (row: Pick<CheckRow, 'kind' | 'name' | 'state'>): string => [`${row.kind}「${row.name}」`, row.state?.text].filter(Boolean).join(' ')
