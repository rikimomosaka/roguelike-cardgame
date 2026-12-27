// 前のターンの記録: 由来が付いている出来事だけをつなぎ、付いていない物は推測せずに分けること。形は、本物の戦闘で届いた出来事に合わせてある。
import { describe, expect, it } from 'vitest'
import type { BattleEventDto, BattleReplayCardDto, BattleReplayEffectDto, BattleReplayEntryDto, CombatSourceDto, DamageCauseFrameDto } from '../../api/types'
import { about, allEffects, arrange, Diary, eventsOf, hpChanges, type Chain, type Effect, type Link } from './chronicle'
import { actor, card, participant, state, step } from './testBattle'

const event = (kind: BattleEventDto['kind'], over: Partial<BattleEventDto> = {}): BattleEventDto => step(kind, over).event
const from = (kind: string, definitionId: string, actorInstanceId = 'hero', instanceId: string | null = null): CombatSourceDto => ({
  kind, definitionId, actorInstanceId, instanceId, ownerSlot: 0, ownerInstanceId: actorInstanceId, moveId: null, effectIndex: 0, scope: null,
})
const frame = (cause: string, source: CombatSourceDto, hitIndex: number | null = null, depth = 0): DamageCauseFrameDto => ({ cause, source, hitIndex, depth, damageType: 'Attack' })

/** 1 撃分（AttackFire と DealDamage）。 */
function blow(source: CombatSourceDto, target: string, power: number, { guarded = 0, dealt = power - guarded, lost = dealt, hit = 0, note = 'single' }: { guarded?: number; dealt?: number; lost?: number; hit?: number; note?: string } = {}): BattleEventDto[] {
  const shared = { casterInstanceId: source.actorInstanceId, targetInstanceId: target, hitIndex: hit, note, source, causeChain: [frame('attack', source, hit)] }
  return [event('AttackFire', { ...shared, amount: power }), event('DealDamage', { ...shared, amount: dealt, blockedAmount: guarded, actualHpLoss: lost })]
}

const SLAM = from('CardEffect', 'enemy_slam', 'e1', 'card_1')
const THORNS = from('Status', 'reflect', 'hero')
const SLASH = from('CardEffect', 'slash', 'hero', 'inst_1')
const BELL = from('RelicEffect', 'bell', 'hero')
const RESOLVE = event('ResolutionStarted', { note: 'turn=1' })
const NEXT = event('TurnStart', { note: 'turn=2' })
const reflect = (against: CombatSourceDto, hit = 0) => event('DealDamage', {
  casterInstanceId: 'hero', targetInstanceId: against.actorInstanceId, amount: 3, blockedAmount: 0, actualHpLoss: 3, hitIndex: hit, note: 'reflect', source: THORNS,
  causeChain: [frame('attack', against, hit), frame('reflect', THORNS, hit, 1)],
})

/** 読みやすい形: 元 > 相手:起きた事 [続き]。 */
const say = ({ what, targetId, links }: Effect): string => {
  const body = what.kind === 'hit' ? `${what.power ?? '-'}-${what.guarded}=${what.lost}${what.way === 'attack' ? '' : what.way}${what.down ? '!' : ''}` : what.kind === 'status' ? `${what.id}${what.amount}` : `${what.kind}${what.amount}`
  return `${targetId}:${body}${links.length > 0 ? ` [${links.map(told).join(', ')}]` : ''}`
}
const told = ({ cause, effects }: Link): string => `${cause.id} > ${effects.map(say).join(' ')}`
const lines = (chains: readonly Chain[]) => chains.map(chain => `${chain.phase} ${told(chain)}`)

describe('つながり', () => {
  it('敵のアタックは、使ったカードから、防いだ数と減った HP までを 1 本につなぐ', () => {
    const { chains, strays } = arrange([RESOLVE, ...blow(SLAM, 'hero', 17, { guarded: 9 })])
    expect(lines(chains)).toEqual(['end enemy_slam > hero:17-9=8'])
    expect(chains[0].cause).toEqual({ kind: 'card', id: 'enemy_slam', cardId: 'card_1', actorId: 'e1' })
    expect(strays).toEqual([])
  })

  it('反射は、受けたその攻撃の先につながる', () => {
    const other = from('CardEffect', 'enemy_slam', 'e2', 'card_1')
    const { chains } = arrange([RESOLVE, ...blow(SLAM, 'hero', 5), reflect(SLAM), ...blow(other, 'hero', 6), reflect(other)])
    expect(lines(chains)).toEqual(['end enemy_slam > hero:5-0=5 [reflect > e1:--0=3reflect]', 'end enemy_slam > hero:6-0=6 [reflect > e2:--0=3reflect]'])
  })

  it('連撃では、何撃目を受けた続きかまで合わせる', () => {
    const second = event('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 1, note: 'vulnerable;relic:bell;OnHit', source: BELL, causeChain: [frame('attack', SLASH, 1), frame('OnHit', BELL, 1, 1)] })
    const { chains } = arrange([RESOLVE, ...blow(SLASH, 'e1', 4), ...blow(SLASH, 'e1', 4, { hit: 1 }), second])
    expect(lines(chains)).toEqual(['end slash > e1:4-0=4 e1:4-0=4 [bell > e1:vulnerable1]'])
  })

  it('同じ番号の攻撃がやり直された時（残光）は、近い方の攻撃につなぐ', () => {
    const again = event('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 1, note: 'weak;relic:bell;OnHit', source: BELL, causeChain: [frame('attack', SLASH, 0), frame('OnHit', BELL, 0, 1)] })
    const { chains } = arrange([RESOLVE, ...blow(SLASH, 'e1', 4), event('ReenactCardEffects', { casterInstanceId: 'hero', note: 'afterimage:1/1', source: SLASH }), ...blow(SLASH, 'e1', 4), again])
    expect(lines(chains)).toEqual(['end slash > e1:4-0=4', 'end slash > e1:4-0=4 [bell > e1:weak1]'])
  })

  it('全体攻撃は、1 つの元から、当たった全員へ分かれる', () => {
    const { chains } = arrange([RESOLVE, ...blow(SLASH, 'e1', 7, { note: 'all' }), ...blow(SLASH, 'e2', 7, { note: 'all', guarded: 7 })])
    expect(lines(chains)).toEqual(['end slash > e1:7-0=7 e2:7-7=0'])
  })

  it('返しの構えで消費0でも防いだ9とジャストガードの判定を残す', () => {
    const [fire, damage] = blow(SLAM, 'hero', 9, { guarded: 9 })
    const { chains } = arrange([RESOLVE, fire, { ...damage, blockedAmount: 0,
      blockImpact: { kind:'JustGuard', damage:9, block:9, consumed:0 } }])
    expect(chains[0].effects[0].what).toMatchObject({ kind:'hit', just:true, preserved:true, guarded:9, lost:0 })
  })

  it('手薄などで増えた時は、届いた数をそのまま持つ', () => {
    const { chains } = arrange([RESOLVE, ...blow(SLASH, 'e1', 24, { guarded: 6, dealt: 27 })])
    expect(chains[0].effects[0].what).toEqual({ kind: 'hit', way: 'attack', power: 24, covered: 0, guarded: 6, dealt: 27, lost: 27, down: false })
  })

  it('倒れたのは、その攻撃を受けた本人だけ', () => {
    const { chains } = arrange([RESOLVE, ...blow(SLASH, 'e1', 24, { lost: 14 }), event('ActorDeath', { casterInstanceId: 'hero', targetInstanceId: 'e1' }), ...blow(SLASH, 'e2', 3, { hit: 1 })])
    expect(lines(chains)).toEqual(['end slash > e1:24-0=14! e2:3-0=3'])
  })

  it('吸血は、当てた攻撃の先につながる', () => {
    const [fire, deal] = blow(SLASH, 'e1', 10)
    const { chains } = arrange([RESOLVE, fire, deal, event('Heal', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 2, note: 'lifesteal', hitIndex: 0, source: SLASH, causeChain: deal.causeChain })])
    expect(lines(chains)).toEqual(['end slash > e1:10-0=10 [lifesteal > hero:heal2]'])
  })

  it('護衛は、代わりに受けた人のブロックとして並ぶ', () => {
    const [fire, deal] = blow(SLAM, 'hero', 12, { guarded: 2, dealt: 5 })
    const { chains } = arrange([RESOLVE, fire, event('CoverBlockSpent', { ...deal, kind: 'CoverBlockSpent', targetInstanceId: 'ally', amount: 5, note: 'cover' }), deal, ...blow(SLAM, 'hero', 4, { hit: 1 })])
    expect(lines(chains)).toEqual(['end enemy_slam > ally:cover5 hero:12-2=5 hero:4-0=4'])
    // 代わりに受けた数は、その 1 撃だけに付く。
    expect(chains[0].effects.map(({ what }) => what.kind === 'hit' ? what.covered : null)).toEqual([null, 5, 0])
  })

  it('毒は、毒を付けた物から。再生は、その効き目から', () => {
    const { chains } = arrange([RESOLVE, NEXT,
      event('PoisonTick', { targetInstanceId: 'e1', amount: 4, actualHpLoss: 4, note: 'poison', source: BELL, causeChain: [frame('poison', BELL)] }),
      event('Heal', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 1, note: 'regeneration' })])
    expect(lines(chains)).toEqual(['next bell > e1:--0=4poison', 'next regeneration > hero:heal1'])
    expect(chains[1].cause).toEqual({ kind: 'status', id: 'regeneration', cardId: null, actorId: 'hero' })
  })

  it('敵のカードのブロックと、ゲージの増減は、使ったカードごとの 1 本になる', () => {
    const guard = from('CardEffect', 'enemy_guard', 'e1', 'card_2')
    const { chains } = arrange([
      event('PlayCard', { casterInstanceId: 'hero', cardId: 'slash', source: SLASH }), event('ComboGaugeChanged', { casterInstanceId: 'hero', amount: 1, note: 'remaining=4', source: SLASH }),
      RESOLVE, event('EnemyCardAction', { casterInstanceId: 'e1', cardId: 'enemy_guard', source: guard }), event('GainBlock', { casterInstanceId: 'e1', targetInstanceId: 'e1', amount: 9, source: guard })])
    expect(lines(chains)).toEqual(['plan slash > hero:gauge1', 'end enemy_guard > e1:block9'])
    expect(chains[0].effects[0].what).toEqual({ kind: 'gauge', amount: 1, left: 4 })
  })

  it('同じ札を続けて 2 回使ったら、2 本に分ける', () => {
    const use = [event('PlayCard', { casterInstanceId: 'hero', cardId: 'slash', source: SLASH }), event('ComboGaugeChanged', { casterInstanceId: 'hero', amount: 1, note: 'remaining=1', source: SLASH })]
    expect(arrange([...use, ...use]).chains).toHaveLength(2)
  })

  it('途中の元が分からない時は、確かめられる所からつなぐ', () => {
    const lost = event('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 1, note: 'weak;relic:bell;OnHit', source: BELL, causeChain: [frame('attack', from('Unattributed', '', 'hero')), frame('OnHit', BELL, null, 1)] })
    expect(lines(arrange([RESOLVE, lost]).chains)).toEqual(['end bell > e1:weak1'])
    // 元の攻撃が記録に無い時も、別の攻撃にはつながない。
    const alone = { ...lost, causeChain: [frame('attack', SLASH, 3), frame('OnHit', BELL, 3, 1)] }
    expect(lines(arrange([RESOLVE, ...blow(SLASH, 'e1', 4), alone]).chains)).toEqual(['end slash > e1:4-0=4', 'end bell > e1:weak1'])
  })
})

describe('つながりの分からない出来事', () => {
  it('由来の無いブロックは、使った時の札を添えるだけで、つながない', () => {
    const { chains, strays } = arrange([event('PlayCard', { casterInstanceId: 'hero', cardId: 'guard', source: from('CardEffect', 'guard', 'hero', 'inst_4') }), event('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 5 })])
    expect(chains).toEqual([])
    expect(strays).toMatchObject([{ phase: 'plan', when: { kind: 'card', id: 'guard', cardId: 'inst_4' }, effect: { targetId: 'hero', what: { kind: 'block', amount: 5 } } }])
  })

  it('ターンの終わりや、次のターンの始まりの物には、使った札を添えない', () => {
    const { strays } = arrange([event('PlayCard', { casterInstanceId: 'hero', cardId: 'guard', source: SLASH }), RESOLVE, event('Heal', { targetInstanceId: 'hero', amount: 2 }), NEXT, event('GainBlock', { targetInstanceId: 'hero', amount: 3 })])
    expect(strays.map(({ phase, when }) => [phase, when])).toEqual([['end', null], ['next', null]])
  })

  it('札の動き・予約・0 の増減・画面に名前の無い印は、記録に入れない', () => {
    const { chains, strays } = arrange([event('Draw', { targetInstanceId: 'hero', amount: 2 }), event('GainAttack', { targetInstanceId: 'hero', amount: 6, source: SLASH }), event('GainBlock', { targetInstanceId: 'hero', amount: 0 }),
      event('ApplyStatus', { targetInstanceId: 'hero', amount: 1, note: 'innerFlag', source: SLASH }), event('ComboGaugeChanged', { casterInstanceId: 'hero', amount: 0, note: 'remaining=10', source: SLASH })])
    expect([...chains, ...strays]).toEqual([])
  })
})

describe('AUTO の札', () => {
  const played: BattleReplayCardDto = { cardInstanceId: 'inst_7', definitionId: 'guard', displayName: '防御', cardType: 'Skill', rarity: 'Common', isUpgraded: false, originalCost: 1, currentCost: 1, paidCost: 1, description: '', costChanges: [] }
  const entry = (over: Partial<BattleReplayEntryDto>): BattleReplayEntryDto => ({
    sequence: 1, turn: 1, commandId: 'c', kind: 'playCard', viewKind: 'action', participantId: 'p1', actorInstanceId: 'hero', revisionBefore: 1, revisionAfter: 2, card: null, targetActorInstanceIds: [],
    effects: [], intents: [], feedChanges: [], isResolution: false, note: null, stateBefore: state(), stateAfter: state(), ...over,
  })
  const effect = (kind: string, amount: number, over: Partial<BattleReplayEffectDto> = {}): BattleReplayEffectDto =>
    ({ kind, amount, description: null, sourceActorInstanceId: 'hero', targetParticipantId: null, targetActorInstanceId: 'hero', statusId: null, ...over })

  it('効果の元が書いてあれば、自分で使った札と同じようにつなぐ', () => {
    const guard = from('CardEffect', 'guard', 'hero', 'inst_7')
    const { chains, strays } = arrange(eventsOf(entry({ card: played, effects: [effect('GainBlock', 5, { source: guard }), effect('GainBlock', 2, { source: BELL })] })))
    expect(lines(chains)).toEqual(['plan guard > hero:block5', 'plan bell > hero:block2'])
    expect(strays).toEqual([])
  })

  it('元が書いていない効果は、つながない。レリックの名前が書いてある物だけつなぐ', () => {
    const { chains, strays } = arrange(eventsOf(entry({ card: played, effects: [effect('GainBlock', 5), effect('GainBlock', 2, { description: 'relic:bell' })] })))
    expect(lines(chains)).toEqual(['plan bell > hero:block2'])
    expect(strays).toMatchObject([{ when: { kind: 'card', id: 'guard', cardId: 'inst_7', actorId: 'hero' }, effect: { what: { kind: 'block', amount: 5 } } }])
  })

  it('READY だけの記録からは、何も足さない', () => {
    expect(eventsOf(entry({ kind: 'ready' }))).toEqual([])
  })
})

describe('見たい所だけ', () => {
  const written = arrange([
    event('PlayCard', { casterInstanceId: 'hero', cardId: 'slash', source: SLASH }), event('ComboGaugeChanged', { casterInstanceId: 'hero', amount: 1, note: 'remaining=1', source: SLASH }), event('GainBlock', { targetInstanceId: 'hero', amount: 4 }),
    RESOLVE, ...blow(SLASH, 'e1', 7), ...blow(SLASH, 'e2', 7), ...blow(SLAM, 'hero', 9, { guarded: 4 }), reflect(SLAM)])

  it('人を選ぶと、その人に起きた事だけを、元から残す', () => {
    expect(lines(about(written, { actorId: 'e1' }).chains)).toEqual(['end slash > e1:7-0=7', 'end enemy_slam > hero:9-4=5 [reflect > e1:--0=3reflect]'])
    const hero = about(written, { actorId: 'hero' })
    expect(lines(hero.chains)).toEqual(['end enemy_slam > hero:9-4=5'])
    expect(hero.strays).toHaveLength(1)
  })

  it('ゲージを選ぶと、ゲージだけ。全部なら、何も落とさない', () => {
    expect(lines(about(written, 'gauge').chains)).toEqual(['plan slash > hero:gauge1'])
    // ゲージの話は、操作している主人公の分だけ。
    expect(lines(about(written, 'gauge', 'hero').chains)).toEqual(['plan slash > hero:gauge1'])
    expect(about(written, 'gauge', 'hero_1')).toEqual({ chains: [], strays: [] })
    expect(about(written, 'all')).toEqual(written)
    expect(allEffects(written)).toHaveLength(6)
  })

  it('人ごとの HP の増減は、枝の先の物まで足す', () => {
    expect(hpChanges(written)).toEqual({ e1: -10, e2: -7, hero: -5 })
  })
})

describe('1 ターン分だけを持つ', () => {
  const fallen = actor('e2', { definitionId: 'slime', currentHp: 0 })
  const first = state({ turn: 1, enemies: [actor('e1'), actor('e2', { definitionId: 'slime' })], hand: [card('inst_1', { isUpgraded: true })] })
  const seated = { ...first, participants: [participant(first, { characterId: 'cain' })] }
  const second = state({ turn: 2, enemies: [actor('e1')] })

  it('ターンが解決したら記録になり、次のターンには持ち越さない', () => {
    const diary = new Diary()
    diary.begin(seated, null, [event('ApplyStatus', { targetInstanceId: 'hero', amount: 1, note: 'barrier;relic:bell', source: BELL })])
    diary.write([event('GainBlock', { targetInstanceId: 'hero', amount: 4 })], first)
    diary.write([RESOLVE, ...blow(SLASH, 'e2', 9), NEXT], { ...first, enemies: [actor('e1'), fallen] }, second)
    const record = diary.settle(second)
    expect(record).toMatchObject({ turn: 1, gap: null })
    expect(lines(record.chains)).toEqual(['start bell > hero:barrier1', 'end slash > e2:9-0=9'])
    expect(record.strays).toHaveLength(1)
    // 場から消えた敵の名前と絵、主人公が誰か、強化済みだったかも残る。
    expect(record.cast.e2.actor.definitionId).toBe('slime')
    expect(record.cast.hero.characterId).toBe('cain')
    expect(record.upgraded.has('inst_1')).toBe(true)
    diary.write([RESOLVE, NEXT], state({ turn: 3 }))
    expect(diary.settle(state({ turn: 3 }))).toMatchObject({ turn: 2, chains: [], strays: [], gap: null })
  })

  it('抜けている所があれば、その理由を持つ。ターンごと飛んだら、記録は無い', () => {
    const diary = new Diary()
    diary.begin(first, 'reload')
    expect(diary.lose(first)).toBe(true)
    expect(diary.settle(second).gap).toBe('reload')
    expect(diary.lose(second)).toBe(true)
    expect(diary.settle(state({ turn: 3 })).gap).toBe('network')
    expect(diary.lose(state({ turn: 5 }))).toBe(false)
    expect(diary.settle(state({ turn: 6 }))).toMatchObject({ turn: 5, gap: null })
  })
})
