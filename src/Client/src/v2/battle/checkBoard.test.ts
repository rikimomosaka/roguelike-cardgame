// 行動確認の右下の一覧: 敵・味方にした敵・呼んだ仲間・主人公で、同じ形（見出し = 帯電とゲージ、行 = 戦技・奥義・札、右の欄 = 今の様子）。
import { describe, expect, it } from 'vitest'
import type { CardCatalog } from '../../api/catalog'
import type { BattleStateDto, CharacterSkillCatalogEntryDto, CombatActorDto, EnemySkillDto } from '../../api/types'
import { checkBoardOf, checkRowLabel } from './checkBoard'
import { deskOf, watchedSkills } from './takeover'
import { actor, card, participant, state } from './testBattle'

const skill = (over: Partial<EnemySkillDto> = {}): EnemySkillDto => ({
  name: '大当たり', description: '敵全体に[N:12]アタック。', triggerKind: 'turnCycle', triggerText: '3ターンごとに使用', gaugeCost: null, periodTurns: 3, firstTurn: 3, effects: [],
  planned: false, ready: false, nextTurn: 3, turnsRemaining: 2, ...over,
})
const gauge = (over: Partial<EnemySkillDto> = {}) => skill({ name: '汚泥', triggerKind: 'gauge', triggerText: 'ゲージ6で使用', gaugeCost: 6, periodTurns: null, firstTurn: null, nextTurn: null, turnsRemaining: null, ...over })
const entry = (name: string, description: string) => ({ name, description, upgradedDescription: null }) as unknown as CardCatalog[string]
const CARDS: CardCatalog = {
  sip: entry('漏電', '[K:discharge|3]：[S:regeneration]を[N:2]付与。'),
  dash: entry('一気呵成', '[K:condition]：エナジーが[N:2]以上。\n敵に[N:20]アタック。'),
  slow: entry('充填', '3ターンに1度だけ使用可能。初回は2ターン目。\nエナジーを[N:2]得る。'),
  plain: entry('斬撃', '敵に[N:6]アタック。'),
}
const view = (who: CombatActorDto, over: Partial<BattleStateDto> = {}, more: { defs?: CharacterSkillCatalogEntryDto[]; deck?: { cardId: string }[] } = {}) => {
  const desk = state({ allies: [actor('hero')], enemies: [who], ...over })
  return checkBoardOf({ desk, actor: who, defs: more.defs, views: watchedSkills(desk, who, more.defs), cards: CARDS, deck: more.deck })
}
const right = (board: ReturnType<typeof view>) => board?.rows.map(row => [row.kind, row.name, row.rule, row.state?.tone ?? null, row.state?.text ?? null])

describe('敵', () => {
  it('帯電とゲージ、戦技・奥義・放電の札を並べる（設計の形）', () => {
    const board = view(actor('e1', { charge: 2, gauge: 4, gaugeMax: 10, tacticalSkill: skill(), ultimateSkill: gauge() }), {}, { deck: [{ cardId: 'sip' }, { cardId: 'plain' }, { cardId: 'sip' }] })
    expect(board?.charge).toEqual({ value: 2, engraved: null })
    expect(board?.gauge).toEqual({ now: 4, max: 10 })
    expect(right(board)).toEqual([
      ['戦技', '大当たり', '3ターンに1度', 'wait', 'あと2ターン'], ['奥義', '汚泥', 'ゲージ6', 'wait', 'ゲージ 4/6'], ['札', '漏電', '放電3', 'unmet', '帯電があと1足りない'],
    ])
    expect(checkRowLabel(board!.rows[0])).toBe('戦技「大当たり」 あと2ターン')
  })

  it('右の欄: このターン・条件に足りない理由・封印中', () => {
    const say = (over: Partial<EnemySkillDto>) => right(view(actor('e1', { tacticalSkill: skill({ turnsRemaining: 0, nextTurn: 1, ...over }) })))?.[0].slice(3)
    expect(say({ planned: true })).toEqual(['now', 'このターン'])
    expect(say({})).toEqual(['now', 'このターン'])
    expect(say({ unmetReason: 'エナジーがあと1足りない' })).toEqual(['unmet', 'エナジーがあと1足りない'])
    expect(say({ sealed: true, unmetReason: 'x' })).toEqual(['sealed', '封印中'])
    // 予約が済んでいれば、その後で足りなくなっていても（払った後の数なので）「このターン」。
    expect(say({ planned: true, unmetReason: 'x' })).toEqual(['now', 'このターン'])
  })

  it('何も届いていなければ、一覧ごと出さない。帯電 0 は、雷雨・放電の札がある時だけ書く', () => {
    expect(view(actor('e1'))).toBeNull()
    expect(view(actor('e1', { charge: 0 }))).toBeNull()
    expect(view(actor('e1', { charge: 0 }), { field: { id: 'thunderstorm' } })?.charge).toEqual({ value: 0, engraved: null })
    expect(view(actor('e1', { charge: 0 }), {}, { deck: [{ cardId: 'sip' }] })?.charge).toEqual({ value: 0, engraved: null })
  })

  it('刻印した枚数は、帯電の隣に、山ごとに出す', () => {
    expect(view(actor('e1', { charge: 1, engravedCharge: { drawPile: 3, hand: 0, discardPile: 1 } }))?.charge?.engraved).toBe('刻印 山札3 捨札1')
    expect(view(actor('e1', { charge: 1, engravedCharge: { drawPile: 0, hand: 0, discardPile: 0 } }))?.charge?.engraved).toBeNull()
  })
})

describe('味方にした敵', () => {
  it('敵と同じに、戦技・奥義とゲージが出る。届いていなければ、今までどおり出さない', () => {
    const friend = actor('friend', { definitionId: 'dragon', gauge: 6, gaugeMax: 10, ultimateSkill: gauge(), tacticalSkill: null })
    expect(right(view(friend))).toEqual([['奥義', '汚泥', 'ゲージ6', 'now', 'ゲージ 6/6']])
    expect(view(friend)?.gauge).toEqual({ now: 6, max: 10 })
    expect(view(actor('friend', { definitionId: 'dragon' }))).toBeNull()
  })

  it('左下のゲージも、本人のゲージになる（主人公のゲージを残さない）', () => {
    const base = state({ comboGauge: 9, allies: [actor('hero'), actor('friend', { gauge: 6 })] })
    const seat = participant(base, { participantId: 'p2', actorInstanceId: 'friend', comboGauge: 0 })
    expect(deskOf({ ...base, participants: [participant(base), seat] }, { participantId: 'p2', fallback: seat }).comboGauge).toBe(6)
  })
})

describe('主人公・呼んだ仲間', () => {
  const defs = [
    { id: 'tactical', name: '瞬歩', energyCost: 0, comboGaugeCost: 3, oncePerTurn: true, description: '1枚引く。', requiresCardsInHand: false },
    { id: 'ultimate', name: '残光乱舞', energyCost: 0, comboGaugeCost: 0, oncePerTurn: false, everyTurns: 3, firstTurn: 2, description: '敵全体に[N:9]アタック。', requiresCardsInHand: false },
  ] as CharacterSkillCatalogEntryDto[]
  const mine = (over: Partial<BattleStateDto>) => view(actor('hero', { definitionId: 'hero' }), { enemies: [actor('e1')], ...over }, { defs })

  it('敵と同じ形で、ゲージ・回数・待つターン・条件を出す', () => {
    expect(right(mine({ comboGauge: 1, characterSkillTurnsUntilUsable: { ultimate: 2 } }))).toEqual([
      ['戦技', '瞬歩', 'ゲージ3', 'wait', 'ゲージ 1/3'], ['奥義', '残光乱舞', '3ターンに1度', 'wait', 'あと2ターン'],
    ])
    expect(right(mine({ comboGauge: 5, characterSkillUnmetReasons: { ultimate: 'エナジーがあと1足りない' } }))?.map(row => row.slice(3))).toEqual([
      ['now', 'ゲージ 3/3'], ['unmet', 'エナジーがあと1足りない'],
    ])
    expect(right(mine({ comboGauge: 5, characterSkillUsesThisTurn: { tactical: 1 } }))?.map(row => row.slice(3))).toEqual([['wait', '使用済み 1/1'], ['now', '使用できる']])
    expect(right(mine({ characterSkillsRestricted: true }))?.map(row => row.slice(3))).toEqual([['sealed', '封印中'], ['sealed', '封印中']])
  })

  it('札の行は、手札の中の、使用制限・条件・放電のある札だけ。同じ札は 1 行。3 行以上は 2 列', () => {
    const dash = card('b', { cardDefinitionId: 'dash', conditionUnmetReason: 'エナジーがあと1足りない', cardPlayRestricted: true })
    const slow = card('d', { cardDefinitionId: 'slow', turnsUntilUsable: 1 })
    const listed = (...hand: BattleStateDto['hand']) => {
      const board = mine({ allies: [actor('hero', { definitionId: 'hero', charge: 3 })], hand })!
      return { cards: right(board)!.filter(([kind]) => kind === '札'), wide: board.wide, last: board.rows.at(-1)!.desc }
    }
    const { cards, wide, last } = listed(card('a', { cardDefinitionId: 'plain' }), dash, slow)
    expect(cards).toEqual([['札', '一気呵成', '条件', 'unmet', 'エナジーがあと1足りない'], ['札', '充填', '3ターンに1度', 'wait', 'あと1ターン']])
    expect(wide).toBe(true)
    expect(last).toContain('3ターンに1度だけ使用可能(あと1ターン)。')
    expect(listed(dash, { ...dash, instanceId: 'c' }).cards).toHaveLength(1)
    // 手札が多い時は、広げると手札に掛かるので、1 列 2 行まで。札の条件は、見えている手札で読む。
    expect(listed(dash, slow, card('e', { cardDefinitionId: 'sip' }), card('f', { cardDefinitionId: 'plain' }))).toMatchObject({ cards: [], wide: false })
  })

  it('払える放電は「放電できる」、封印などで使えない札は「〇〇中」', () => {
    const at = (over: Parameters<typeof card>[1]) => right(view(actor('hero', { definitionId: 'hero', charge: 3 }), { enemies: [actor('e1')], hand: [card('a', { cardDefinitionId: 'sip', ...over })] }))![0].slice(3)
    expect(at({})).toEqual(['lit', '放電できる'])
    expect(at({ cardPlayRestricted: true, cardPlayRestrictionReason: 'silence' })).toEqual(['sealed', expect.stringMatching(/中$/)])
  })
})
