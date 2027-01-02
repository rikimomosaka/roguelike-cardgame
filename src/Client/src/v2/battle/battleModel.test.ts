import { describe, expect, it } from 'vitest'
import type { BattleStateDto, CharacterSkillCatalogEntryDto, PendingChoiceDto } from '../../api/types'
import type { HandCardDemo } from '../../screens/BattleScreen'
import {
  chainedCard, choiceCards, choiceTitle, choiceWord, comboView, costChangeLine, costMoved, counterpart, encounterLine, foeBands, gaugeSlots, gaugeSpend, gaugeTicks, hasPlayableCard, skillViews, statusRef, toggleChoice,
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

  it('封印の間だけ、鎖の印（sealed）が付く。休眠だけ・ゲージ不足では付かない。解決を流している間・READY の後も消えない', () => {
    const marks = (over: Partial<BattleStateDto>, lock = free) => skillViews(state({ comboGauge: 10, ...over }), both, lock).map(view => view.sealed ?? false)
    const withStatus = (statuses: Record<string, number>) => [actor('hero', { definitionId: 'hero', statuses })]
    expect(marks({})).toEqual([false, false])
    expect(marks({ comboGauge: 0 })).toEqual([false, false])
    expect(marks({ characterSkillsRestricted: true, allies: withStatus({ seal: 2 }) })).toEqual([true, true])
    expect(marks({ characterSkillsRestricted: true, allies: withStatus({ sleep: 1 }) })).toEqual([false, false])
    expect(marks({ characterSkillsRestricted: true, allies: withStatus({ sleep: 1, seal: 1 }) })).toEqual([true, true])
    for (const lock of [{ busy: true, ready: false }, { busy: false, ready: true }]) expect(marks({ characterSkillsRestricted: true, allies: withStatus({ seal: 1 }) }, lock)).toEqual([true, true])
    // 片方だけを封じる理由が届いた時は、その技だけ。
    expect(marks({ skillRestrictions: { ultimate: '封印中' } })).toEqual([false, true])
  })

  it('停滞の間は、枠が今のゲージと同じ数まで縮む。使えば減り、増えれば広がる（0 から 10 まで）。解けたら 10', () => {
    const stuck = actor('hero', { statuses: { stagnation: 2 } })
    expect([4, 1, 0, 6, 10, 12, -1].map(gauge => gaugeSlots(gauge, stuck))).toEqual([4, 1, 0, 6, 10, 10, 0])
    for (const free of [actor('hero'), actor('hero', { statuses: { stagnation: 0 } }), undefined]) expect(gaugeSlots(4, free)).toBe(10)
    const views = skillViews(state({ comboGauge: 4 }), both, free)
    const ticks = gaugeTicks(4, views, views[0], 4)
    expect(ticks.map(tick => tick.filled)).toEqual([true, true, true, true])
    // 枠の外になった奥義（7）の印は出ない。減る予告は、残った枠の中に付く。
    expect(ticks.flatMap(tick => tick.mark ?? [])).toEqual(['tactical'])
    expect(ticks.map(tick => tick.spend)).toEqual([false, true, true, true])
    expect(gaugeTicks(0, views, null, 0)).toEqual([])
  })

  it('ゲージの目盛りは、技の必要量の所に印を持つ', () => {
    const ticks = gaugeTicks(4, skillViews(state({ comboGauge: 4 }), both, free))
    expect(ticks.filter(tick => tick.filled)).toHaveLength(4)
    expect(ticks.flatMap((tick, index) => tick.mark ? [[index + 1, tick.mark]] : [])).toEqual([[3, 'tactical'], [7, 'ultimate']])
    // 技を見ていない時は、減る予告の目盛りは無い。
    expect(ticks.some(tick => tick.spend)).toBe(false)
  })

  it('使える技を見ている間、使うと減る分の目盛り（貯まっている上から必要な数）に予告を付ける', () => {
    const views = skillViews(state({ comboGauge: 8 }), both, free)
    const spent = (aim: SkillView | null) => gaugeTicks(8, views, aim).flatMap((tick, index) => tick.spend ? [index + 1] : [])
    expect(spent(views[0])).toEqual([6, 7, 8])
    expect(spent(views[1])).toEqual([2, 3, 4, 5, 6, 7, 8])
    expect(spent(null)).toEqual([])
    expect(gaugeSpend(8, views[0])).toBe(3)
    // 貯まっている目盛りの数は、予告の間も変わらない。
    expect(gaugeTicks(8, views, views[0]).filter(tick => tick.filled)).toHaveLength(8)
  })

  it('使えない技（ゲージ不足・READY 中・解決中・回数切れ）では、減る予告を出さない', () => {
    const none = (views: readonly SkillView[], gauge: number) => views.every(view => gaugeSpend(gauge, view) === 0 && !gaugeTicks(gauge, views, view).some(tick => tick.spend))
    // ゲージ不足: 戦技は足りるが、奥義は足りない。
    const short = skillViews(state({ comboGauge: 4 }), both, free)
    expect(gaugeSpend(4, short[0])).toBe(3)
    expect(gaugeSpend(4, short[1])).toBe(0)
    expect(gaugeTicks(4, short, short[1]).some(tick => tick.spend)).toBe(false)
    expect(none(skillViews(state({ comboGauge: 10 }), both, { busy: false, ready: true }), 10)).toBe(true)
    expect(none(skillViews(state({ comboGauge: 10 }), both, { busy: true, ready: false }), 10)).toBe(true)
    expect(none(skillViews(state({ comboGauge: 10, characterSkillsRestricted: true }), both, free), 10)).toBe(true)
    const usedUp = skillViews(state({ comboGauge: 10, characterSkillUsesThisTurn: { tactical: 1 }, usedCharacterSkillIdsThisTurn: ['tactical'] }), both, free)
    expect(usedUp[0].reason).not.toBeNull()
    expect(gaugeSpend(10, usedUp[0])).toBe(0)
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

  it('鎖を掛けるのは、種類のせいで使えない札だけ（束縛・沈黙）。休眠・カース・その札だけの条件には掛けない', () => {
    const chained = (why: string | null | undefined) => chainedCard(card('a', { cardPlayRestricted: !!why, cardPlayRestrictionReason: why }))
    expect(['bind', 'silence'].map(chained)).toEqual([true, true])
    expect(['sleep', 'curse', 'あと2ターン', '現在コンボが3以上', null, undefined].map(chained)).toEqual([false, false, false, false, false, false])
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
  const offset = [-2, 2].map(value => ({ kind: 'modifier' as const, value, sourceId: 'keigyo', sourceName: null }))
  expect(costMoved({ cost: 2, costOriginal: 2, costChanges: offset })).toBe(true)
  expect(offset.map(costChangeLine)).toEqual(['軽業 −2', '軽業使用 ＋2'])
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

describe('強敵・ボスの名乗りの帯', () => {
  const stage = { width: 1280, height: 720 }
  /** 帯を並べてよい範囲（上の帯の下 + 位の札の分 〜 手札と操作の道具の上）。 */
  const TOP = 62 + 34
  const FOOT = stage.height - 236

  it('敵 1 体につき 1 本。同じ名前の敵も、まとめずに 1 体ずつ、上から順に並べる', () => {
    const bands = foeBands(['洞窟コウモリ', '洞窟コウモリ', '盗賊の頭'], stage)
    expect(bands.map(band => band.name)).toEqual(['洞窟コウモリ', '洞窟コウモリ', '盗賊の頭'])
    expect(bands.map(band => band.y)).toEqual([...bands.map(band => band.y)].sort((a, b) => a - b))
    expect(new Set(bands.map(band => band.y)).size).toBe(3)
  })

  it('1 体の時は、今までと同じ太さ・字の大きさ・高さ', () => {
    const [band] = foeBands(['古の番人'], stage)
    expect(band).toMatchObject({ name: '古の番人', thick: 184, font: 64 })
    expect(Math.abs(band.y - stage.height * 0.27)).toBeLessThanOrEqual(2)
  })

  it('敵が多くても、全員の帯が範囲の中に収まり、重ならない', () => {
    for (const count of [2, 3, 4, 5, 6, 8, 12]) {
      const bands = foeBands(Array.from({ length: count }, (_unused, index) => `敵${index + 1}`), stage)
      expect(bands).toHaveLength(count)
      const tops = bands.map(band => band.y - band.thick / 2)
      const feet = bands.map(band => band.y + band.thick / 2)
      expect(tops[0]).toBeGreaterThanOrEqual(TOP)
      expect(feet[count - 1]).toBeLessThanOrEqual(FOOT)
      expect(tops.slice(1).every((top, index) => top >= feet[index])).toBe(true)
      expect(bands.every(band => band.font >= 12 && band.font <= band.thick)).toBe(true)
    }
  })

  it('本数が増えるほど、帯は細く・字は小さくなる（太くはならない）', () => {
    const first = [1, 2, 3, 4, 6, 8, 12].map(count => foeBands(Array.from({ length: count }, () => '敵'), stage)[0])
    expect(first.map(band => band.thick)).toEqual([...first.map(band => band.thick)].sort((a, b) => b - a))
    expect(first.map(band => band.font)).toEqual([...first.map(band => band.font)].sort((a, b) => b - a))
  })

  it('長い名前は、字を小さくして、舞台の幅に収める', () => {
    const name = 'とてもとても長い名前の古代遺跡の番人ゴーレム・改'
    const [band] = foeBands([name], stage)
    expect(band.font).toBeLessThan(64)
    expect(band.font * name.length).toBeLessThanOrEqual(stage.width - 200)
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
