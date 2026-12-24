import { describe, expect, it } from 'vitest'
import type { BattleStateDto, CharacterSkillCatalogEntryDto, PendingChoiceDto } from '../../api/types'
import type { HandCardDemo } from '../../screens/BattleScreen'
import {
  choiceCards, choiceTitle, choiceWord, comboView, costChangeLine, costMoved, counterpart, encounterLine, gaugeTicks, hasPlayableCard, skillViews, statusRef, toggleChoice,
  ultimateNews, type SkillView,
} from './battleModel'
import { actor, card, participant, state } from './testBattle'

const skill = (id: 'tactical' | 'ultimate', over: Partial<CharacterSkillCatalogEntryDto> = {}): CharacterSkillCatalogEntryDto => ({
  id, name: id, energyCost: 0, comboGaugeCost: id === 'tactical' ? 3 : 7, oncePerTurn: id === 'tactical', description: '', requiresCardsInHand: false, ...over,
})
const free = { busy: false, ready: false }

describe('counterpart（強化した時の姿）', () => {
  const demo = (over: Partial<HandCardDemo> = {}): HandCardDemo => ({
    cardId: 'honing', name: '研ぎ', cost: 2, costOriginal: 2, costOrig: null, type: 'skill', rarity: 'c', desc: '', description: '前', upgradedDescription: '後', ...over,
  } as HandCardDemo)

  it('強化していない札は強化後に、強化した札は強化前になる。コストは、増減している分を残して差し替える', () => {
    const entry = { cost: 2, upgradedCost: 1 }
    expect(counterpart(demo(), entry)).toMatchObject({ upgraded: true, cost: 1, costOriginal: 1, costOrig: null })
    expect(counterpart(demo({ cost: 1, costOrig: 2 }), entry)).toMatchObject({ upgraded: true, cost: 0, costOriginal: 1, costOrig: 1 })
    expect(counterpart(demo({ upgraded: true, cost: 0, costOriginal: 1, costOrig: 1 }), entry)).toMatchObject({ upgraded: false, cost: 1, costOriginal: 2 })
    // 0 より下にはならない。
    expect(counterpart(demo({ cost: 0 }), entry)).toMatchObject({ cost: 0 })
  })

  it('コストの変わらない札は、文だけが変わる。強化できない札は、同じまま', () => {
    expect(counterpart(demo(), { cost: 2, upgradedCost: null })).toMatchObject({ upgraded: true, cost: 2, costOriginal: 2 })
    expect(counterpart(demo({ cost: 'X' }), { cost: null, upgradedCost: null })).toMatchObject({ upgraded: true, cost: 'X' })
    const plain = demo({ upgradedDescription: null })
    expect(counterpart(plain, { cost: 2, upgradedCost: null })).toBe(plain)
  })
})

describe('skillViews', () => {
  const both = [skill('ultimate'), skill('tactical')]
  const reasons = (over: Partial<BattleStateDto>, skills = both, lock = free) => skillViews(state(over), skills, lock).map(view => view.reason)

  it('戦技・奥義の順に並べ、ゲージの届き具合を持つ', () => {
    const views = skillViews(state({ comboGauge: 6 }), both, free)
    expect(views.map(view => [view.kind, view.reason])).toEqual([['戦技', null], ['奥義', 'ゲージ不足 6/7']])
    expect(views[1].filled).toBeCloseTo(6 / 7)
    expect(views[0].filled).toBe(1)
  })

  it('使えない理由を、直せる物から順に出す', () => {
    expect(reasons({ comboGauge: 10 }, both, { busy: true, ready: false })).toEqual(['効果処理中', '効果処理中'])
    expect(reasons({ comboGauge: 10 }, both, { busy: false, ready: true })[0]).toMatch('READY 中')
    expect(reasons({ comboGauge: 10, usedCharacterSkillIdsThisTurn: ['tactical'] })).toEqual(['このターンの使用回数に到達', null])
    expect(reasons({ comboGauge: 10, energy: 1 }, [skill('ultimate', { energyCost: 2 })])).toEqual(['エナジー不足 1/2'])
    expect(reasons({ comboGauge: 10 }, [skill('tactical', { requiresPhase: true })])).toEqual(['位相がないため使用できません'])
    expect(reasons({ comboGauge: 10 }, [skill('tactical', { requiresBlock: true })])).toEqual(['ブロックが1以上必要です'])
  })

  it('1 ターンに使える回数は、今何回使ったかと一緒に、効果文の前に書く。限りの無い技には書かない', () => {
    const draw = [skill('tactical', { description: '1枚引く。', usesPerTurn: 2 }), skill('ultimate', { description: '全体に20アタック。' })]
    const words = (over: Partial<BattleStateDto> = {}) => skillViews(state(over), draw, free).map(view => view.description)
    expect(words()).toEqual(['ターン中2度だけ使用可能(0/2)。\n1枚引く。', '全体に20アタック。'])
    expect(words({ characterSkillUsesThisTurn: { tactical: 2 } })[0]).toBe('ターン中2度だけ使用可能(2/2)。\n1枚引く。')
    // 回数の数を持たない古いカタログでも、1 度だけの技はそう書く。
    expect(skillViews(state(), both, free)[0].description).toBe('ターン中1度だけ使用可能(0/1)。')
  })

  it('封印と休眠を区別する', () => {
    const asleep = [actor('hero', { definitionId: 'hero', statuses: { sleep: 1 } })]
    expect(reasons({ comboGauge: 10, characterSkillsRestricted: true })[0]).toBe('戦技・奥義が封印中')
    expect(reasons({ comboGauge: 10, characterSkillsRestricted: true, allies: asleep })[0]).toBe('休眠中のため使用できません')
  })

  it('ゲージの目盛りは、技の必要量の所に印を持つ', () => {
    const ticks = gaugeTicks(4, skillViews(state({ comboGauge: 4 }), both, free))
    expect(ticks.filter(tick => tick.filled)).toHaveLength(4)
    expect(ticks.flatMap((tick, index) => tick.mark ? [[index + 1, tick.mark]] : [])).toEqual([[3, 'tactical'], [7, 'ultimate']])
  })
})

describe('奥義が使えるようになった瞬間', () => {
  const busy = { busy: true, ready: false }
  const view = (over: Partial<BattleStateDto>, lock = free) => skillViews(state(over), [skill('ultimate', { oncePerTurn: true })], lock)[0]
  /** 状態の移り変わりを順に見せて、知らせた所だけを返す。 */
  const told = (views: readonly SkillView[]) => {
    let known: boolean | null = null
    return views.flatMap((now, index) => {
      const news = ultimateNews(known, now)
      known = news.told
      return news.now ? [index] : []
    })
  }

  it('ゲージが足りた時に 1 度だけ。増え続けても、ほかの札を使っても、もう一度は知らせない', () => {
    expect(told([view({ comboGauge: 5 }), view({ comboGauge: 7 }), view({ comboGauge: 8 }), view({ comboGauge: 8 }, busy), view({ comboGauge: 8 })])).toEqual([1])
  })

  it('使えない間（解決を流している間・回数を使い切った時・封印）は知らせず、使えるようになってから知らせる', () => {
    const used = { comboGauge: 9, usedCharacterSkillIdsThisTurn: ['ultimate'] }
    expect(told([view({ comboGauge: 5 }), view({ comboGauge: 8 }, busy), view({ comboGauge: 8 })])).toEqual([2])
    expect(told([view({ ...used, comboGauge: 2 }), view(used), view(used)])).toEqual([])
    expect(told([view({ comboGauge: 5 }), view({ comboGauge: 8, characterSkillsRestricted: true })])).toEqual([])
  })

  it('使ってから貯め直したら、また知らせる。開いた時にもう使える物は、知らせない', () => {
    expect(told([view({ comboGauge: 7 }), view({ comboGauge: 0 }), view({ comboGauge: 7 })])).toEqual([2])
    // 始まりの演出の間に貯まっていた分は、操作できるようになった時に知らせる。
    expect(told([view({ comboGauge: 7 }, busy), view({ comboGauge: 7 })])).toEqual([1])
  })
})

describe('手札とコンボ', () => {
  it('使える札が残っているか', () => {
    expect(hasPlayableCard(state({ hand: [card('a')] }))).toBe(true)
    expect(hasPlayableCard(state({ hand: [card('a', { currentCost: 4 }), card('b', { currentCost: null }), card('c', { cardPlayRestricted: true })] }))).toBe(false)
  })

  it('次につながるコストを出す', () => {
    expect(comboView(state({ comboCount: 2, maxComboThisTurn: 3, lastPlayedOrigCost: 1 }))).toEqual({ count: 2, max: 3, next: 2 })
  })

  it('コストが変わった訳を 1 行で書く', () => {
    const line = (over: Partial<Parameters<typeof costChangeLine>[0]>) => costChangeLine({ kind: 'modifier', value: -1, sourceId: null, sourceName: null, ...over })
    expect(line({ kind: 'combo' })).toBe('コンボ −1')
    expect(line({ sourceName: '闘魂', value: 2 })).toBe('闘魂 ＋2')
    expect(line({ kind: 'fixed', value: 0, sourceName: '無双' })).toBe('無双により 0 になる')
    expect(line({})).toBe('効果 −1')
  })
})

it('コストの訳は、数が変わった時だけ書く（0 の札を軽くしても、0 のまま）', () => {
  const costChanges = [{ kind: 'status' as const, value: -1, sourceId: 'handCostReduction', sourceName: '節制' }]
  expect(costMoved({ cost: 1, costOriginal: 2, costChanges })).toBe(true)
  expect(costMoved({ cost: 0, costOriginal: 0, costChanges })).toBe(false)
  expect(costMoved({ cost: 1, costOriginal: 1, costChanges: [] })).toBe(false)
  expect(costMoved({ cost: 2, costOriginal: null, costChanges })).toBe(true)
})

it('状態の補足から、その状態自身を外すための印を、表示名から引く', () => {
  expect(statusRef('節制')).toEqual({ kind: 'status', id: 'handCostReduction' })
  expect(statusRef('静')).toBeUndefined()
})

describe('戦いの始まりの一言', () => {
  it('同じ相手は数で、3 種類以上はまとめて呼ぶ', () => {
    expect(encounterLine(['スライム'])).toBe('スライムが現れた！')
    expect(encounterLine(['スライム', 'スライム', 'スライム'])).toBe('スライムが3体現れた！')
    expect(encounterLine(['盗賊', 'スライム', 'スライム'])).toBe('盗賊とスライムが現れた！')
    expect(encounterLine(['盗賊', 'スライム', '狼'])).toBe('盗賊たちが現れた！')
    expect(encounterLine([])).toBe('敵が現れた！')
  })
})

describe('カードを選ぶ窓', () => {
  const choice = (over: Partial<PendingChoiceDto> = {}): PendingChoiceDto => ({ action: 'discard', pile: 'hand', count: 1, candidateInstanceIds: ['a', 'b'], ...over })
  const choosing = (over: Partial<PendingChoiceDto> = {}) => state({
    hand: [card('a'), card('b'), card('using')], discardPile: [card('d')],
    pendingCardPlay: { cardInstanceId: 'using', choice: choice(over) } as BattleStateDto['pendingCardPlay'],
  })

  it('使っている最中のカードは並べず、候補だけを選べるようにする', () => {
    expect(choiceCards(choosing({ candidateInstanceIds: ['b'] }), null).map(({ card: c, selectable }) => [c.instanceId, selectable])).toEqual([['a', false], ['b', true]])
    expect(choiceCards(choosing({ pile: 'discard', candidateInstanceIds: ['d'] }), null).map(({ card: c }) => c.instanceId)).toEqual(['d'])
    expect(choiceCards(state(), participant(state()))).toEqual([])
  })

  it('する事を見出しとボタンに書く', () => {
    expect([choiceTitle(choice()), choiceWord(choice())]).toEqual(['カードを捨てる', '捨てる'])
    expect([choiceTitle(choice({ action: 'modifyCardCost' })), choiceWord(choice({ action: 'modifyCardCost' }))]).toEqual(['コストを変更するカードを選ぶ', '決める'])
  })

  it('1 枚の時は選び直し、複数の時は上限まで', () => {
    expect(toggleChoice(['a'], 'b', 1)).toEqual(['b'])
    expect(toggleChoice(['a'], 'a', 1)).toEqual([])
    expect(toggleChoice(['a'], 'b', 2)).toEqual(['a', 'b'])
    expect(toggleChoice(['a', 'b'], 'c', 2)).toEqual(['a', 'b'])
  })
})
