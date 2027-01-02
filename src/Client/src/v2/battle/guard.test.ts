import { describe, expect, it } from 'vitest'
import type { BattleEventStepDto, BattleStateDto, BlockImpactDto, CombatSourceDto } from '../../api/types'
import { GUARD_WORD, JUST_GUARD_WORD, guardFloats } from './guard'
import { applyChanges, buildBeats, findActor } from './playback'
import { actor, state, step } from './testBattle'

/** 敵 e1 が主人公を殴る 1 撃（damage = 減った HP、blocked = ブロックが止めた量）。エンジンの判定（blockImpact）は付けない。 */
const blow = (hitIndex: number, damage: number, blocked: number, over: Partial<BattleEventStepDto['event']> = {}): BattleEventStepDto[] => [
  step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: damage + blocked, hitIndex }),
  step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: damage, actualHpLoss: damage, blockedAmount: blocked, hitIndex, damageType: 'Attack', ...over }),
]
/** エンジンの判定（Core の BlockImpact と同じ決まり）。attack = その人に届いたアタック、block = 補充後のブロック、consumed = 実際に消費した量。 */
const impact = (attack: number, block: number, consumed = Math.min(attack, block)): BlockImpactDto =>
  ({ kind: attack <= 0 || block < attack ? null : block === attack ? 'JustGuard' : 'Guard', damage: attack, block, consumed })
/** エンジンの判定つきの 1 撃。 */
const judged = (hitIndex: number, attack: number, block: number, consumed?: number): BattleEventStepDto[] =>
  blow(hitIndex, Math.max(0, attack - block), Math.min(attack, block), { blockImpact: impact(attack, block, consumed) })
const sourceOf = (kind: string, actorId: string): CombatSourceDto =>
  ({ kind, ownerSlot: 0, ownerInstanceId: actorId, actorInstanceId: actorId, definitionId: null, instanceId: null, moveId: null, effectIndex: null, scope: null })
/** 一撃の中で増えたゲージ（kind = 何で増えたか。ジャストガードなら JustGuard、堅陣なら Status）。 */
const gauge = (hitIndex: number, kind = 'JustGuard', actorId = 'hero') =>
  step('ComboGaugeChanged', { casterInstanceId: actorId, targetInstanceId: actorId, amount: 1, hitIndex, source: sourceOf(kind, actorId) })
const guarding = (block: number, over: Partial<BattleStateDto> = {}) =>
  state({ allies: [actor('hero', { definitionId: 'hero', blockDisplay: block, blockFixed: block })], ...over })
const attacks = (before: BattleStateDto, steps: BattleEventStepDto[], after = before) => buildBeats(steps, { before, after }).filter(beat => beat.kind === 'attack')
const textsOf = (beat: { floats: { actorId: string; text: string }[] }, actorId = 'hero') => beat.floats.filter(float => float.actorId === actorId).map(float => float.text)

describe('防いだ時の字', () => {
  it('全部防いだら GUARD。ジャストガードは JUST GUARD と、増えたゲージ', () => {
    expect(guardFloats('hero', false)).toEqual([{ actorId: 'hero', tone: 'guard', text: GUARD_WORD }])
    expect(guardFloats('hero', true, 1)).toEqual([
      { actorId: 'hero', tone: 'justGuard', text: 'ゲージ +1' },
      { actorId: 'hero', tone: 'justGuard', text: JUST_GUARD_WORD },
    ])
    expect(guardFloats('hero', true)).toEqual([{ actorId: 'hero', tone: 'justGuard', text: JUST_GUARD_WORD }])
  })
})

describe('buildBeats: エンジンの判定（blockImpact）が無い応答', () => {
  it('ブロックで全部防いだ一撃は、今までどおり GUARD（ちょうど同じ量でも、画面はジャストガードにしない）', () => {
    const [beat] = attacks(guarding(6), blow(0, 0, 6))
    expect(beat.hits).toEqual([{ actorId: 'hero', damage: 0, blocked: 6 }])
    expect(textsOf(beat)).toEqual(['盾 −6', GUARD_WORD])
    expect(beat.cues).toEqual(['blocked'])
    // blockImpact: null（エンジンが判定を付けなかった）も、無いのと同じ。
    expect(textsOf(attacks(guarding(6), blow(0, 0, 6, { blockImpact: null }))[0])).toEqual(['盾 −6', GUARD_WORD])
  })

  it('当たった一撃・ブロックの無い 0 の一撃・護衛が代わりに払った分は、今までどおり', () => {
    expect(textsOf(attacks(guarding(4), blow(0, 3, 4))[0])).toEqual(['盾 −4', '3'])
    expect(textsOf(attacks(guarding(0), blow(0, 0, 0))[0])).toEqual(['0'])
    const cover = [
      step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, hitIndex: 0 }),
      step('CoverBlockSpent', { casterInstanceId: 'e1', targetInstanceId: 'ally', amount: 6, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 0, actualHpLoss: 0, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
    ]
    const [beat] = attacks(state({ allies: [actor('hero', { definitionId: 'hero' }), actor('ally', { blockDisplay: 6, blockFixed: 6 })] }), cover)
    expect(textsOf(beat, 'ally')).toEqual(['盾 −6'])
    expect(textsOf(beat)).toEqual(['0'])
    expect(beat.hits.every(hit => !hit.just)).toBe(true)
  })

  it('古い返事（hitIndex が無い）のゲージの増減は、今までどおり、一撃の外の出来事', () => {
    const steps = [
      step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6 }),
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 0, actualHpLoss: 0, blockedAmount: 6, damageType: 'Attack' }),
      step('ComboGaugeChanged', { targetInstanceId: 'hero', amount: 1 }),
    ]
    const beats = buildBeats(steps, { before: guarding(6), after: guarding(0, { comboGauge: 1 }) })
    expect(beats.find(beat => beat.kind === 'attack')?.changes.some(change => change.kind === 'gauge')).toBe(false)
    expect(beats.some(beat => beat.kind !== 'attack' && beat.changes.some(change => change.kind === 'gauge'))).toBe(true)
  })
})

describe('buildBeats: エンジンの判定（blockImpact.kind）のとおりに GUARD / JUST GUARD を出す', () => {
  it('JustGuard の一撃は JUST GUARD。同じ一撃の中で増えたゲージは、当たった瞬間に増える', () => {
    const before = guarding(15, { comboGauge: 2 })
    const after = guarding(0, { comboGauge: 3 })
    const beats = buildBeats([...judged(0, 15, 15), gauge(0)], { before, after })
    const [beat] = beats.filter(candidate => candidate.kind === 'attack')
    // ゲージの増減のために、別の拍を作らない（この一撃だけ）。
    expect(beats.map(candidate => candidate.kind)).toEqual(['attack'])
    expect(beat.hits[0]).toMatchObject({ actorId: 'hero', damage: 0, blocked: 15, just: true })
    expect(textsOf(beat)).toEqual(['盾 −15', 'ゲージ +1', JUST_GUARD_WORD])
    expect(beat.cues).toEqual(['justGuard'])
    const shown = applyChanges(before, beat.changes, after)
    expect(shown.comboGauge).toBe(3)
    expect(findActor(shown, 'hero')).toMatchObject({ currentHp: 40, blockDisplay: 0 })
  })

  it('既に十分なブロックがあり補充がなければ見切を温存する', () => {
    const before = guarding(10)
    before.allies[0].statuses.mikiri = 3
    const [hit] = attacks(before, judged(0, 8, 10))
    expect(applyChanges(before, hit.changes, before).allies[0].statuses.mikiri).toBe(3)
  })

  it('見切で補充した一撃は、返しの構えと見切の全消滅を命中時に反映する', () => {
    const before = guarding(2, { comboGauge:0 })
    before.allies[0].statuses.mikiri = 10
    const [fire, damage] = judged(0, 9, 9, 0)
    const [hit] = attacks(before, [fire,
      step('GainBlock', { casterInstanceId:'hero', targetInstanceId:'hero', note:'mikiri', amount:7, hitIndex:0 }),
      step('RemoveStatus', { targetInstanceId:'hero', note:'mikiri', hitIndex:0 }),
      damage, gauge(0),
      step('CharacterTraitTriggered', { casterInstanceId:'hero', note:'return_stance', hitIndex:0 }),
    ])
    const shown = applyChanges(before,hit.changes,before)
    expect(shown.allies[0]).toMatchObject({ blockDisplay:9, preserveBlockThisTurn:true })
    expect(shown.allies[0].statuses.mikiri).toBeUndefined()
    expect(shown.comboGauge).toBe(1)
    expect(textsOf(hit)).toContain(JUST_GUARD_WORD)
  })

  it('Guard の一撃（ブロックが余った）は GUARD', () => {
    const before = guarding(9)
    const [beat] = attacks(before, judged(0, 6, 9))
    expect(beat.hits).toEqual([{ actorId: 'hero', damage: 0, blocked: 6 }])
    expect(textsOf(beat)).toEqual(['盾 −6', GUARD_WORD])
    expect(beat.cues).toEqual(['blocked'])
    expect(findActor(applyChanges(before, beat.changes, before), 'hero')?.blockDisplay).toBe(3)
  })

  it('ブロックを消費しない一撃（consumed が 0）でも JUST GUARD / GUARD を出し、表示のブロックは減らさない', () => {
    const before = guarding(15, { comboGauge: 4 })
    const [just, guard] = attacks(before, [...judged(0, 15, 15, 0), gauge(0), ...judged(1, 6, 15, 0)], guarding(15, { comboGauge: 5 }))
    // 止めた量（結界の光・受けの構え・防いだ音）は残り、消費（盾 −N と、表示の減り）は無い。
    expect(just.hits).toEqual([{ actorId: 'hero', damage: 0, blocked: 15, just: true }])
    expect(textsOf(just)).toEqual(['ゲージ +1', JUST_GUARD_WORD])
    expect(just.changes.some(change => change.kind === 'spendBlock')).toBe(false)
    expect(just.cues).toEqual(['justGuard'])
    expect(guard.hits).toEqual([{ actorId: 'hero', damage: 0, blocked: 6 }])
    expect(textsOf(guard)).toEqual([GUARD_WORD])
    expect(guard.cues).toEqual(['blocked'])
    const shown = applyChanges(applyChanges(before, just.changes, before), guard.changes, before)
    expect(findActor(shown, 'hero')?.blockDisplay).toBe(15)
    expect(shown.comboGauge).toBe(5)
  })

  it('ゲージが満タンで増えなかった時（ゲージの出来事が無い）も JUST GUARD を出す。増えた数は添えない', () => {
    const before = guarding(15, { comboGauge: 10 })
    const [beat] = attacks(before, judged(0, 15, 15), guarding(0, { comboGauge: 10 }))
    expect(beat.hits[0].just).toBe(true)
    expect(textsOf(beat)).toEqual(['盾 −15', JUST_GUARD_WORD])
    expect(beat.cues).toEqual(['justGuard'])
    expect(beat.changes.some(change => change.kind === 'gauge')).toBe(false)
    expect(applyChanges(before, beat.changes, before).comboGauge).toBe(10)
  })

  it('15 と 5 のアタックを、15 のブロックで受ける: 最初の一撃だけがジャストガードで、次は当たる', () => {
    const before = guarding(15)
    const after = state({ allies: [actor('hero', { definitionId: 'hero', currentHp: 35 })], comboGauge: 1 })
    const [first, second] = attacks(before, [...judged(0, 15, 15), gauge(0), ...judged(1, 5, 0)], after)
    expect(first.hits[0]).toMatchObject({ blocked: 15, damage: 0, just: true })
    expect(second.hits[0]).toEqual({ actorId: 'hero', blocked: 0, damage: 5 })
    expect(textsOf(second)).toEqual(['5'])
  })

  it('堅陣など、ジャストガードではないゲージの増減は、当たった瞬間に動かすが、字は添えない', () => {
    const before = guarding(9, { comboGauge: 1 })
    const [beat] = attacks(before, [...judged(0, 6, 9), gauge(0, 'Status')])
    expect(textsOf(beat)).toEqual(['盾 −6', GUARD_WORD])
    expect(applyChanges(before, beat.changes, before).comboGauge).toBe(2)
  })

  it('敵のジャストガードも、同じ印・同じ字・同じ音。ふつうに防いだ音とゲージの音は重ねない', () => {
    const before = state({ enemies: [actor('e1', { side: 'Enemy', blockDisplay: 8, blockFixed: 8 })] })
    const [beat] = attacks(before, [
      step('AttackFire', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 8, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 0, actualHpLoss: 0, blockedAmount: 8, hitIndex: 0, damageType: 'Attack', blockImpact: impact(8, 8) }),
    ])
    expect(beat.hits).toEqual([{ actorId: 'e1', damage: 0, blocked: 8, just: true }])
    expect(textsOf(beat, 'e1')).toEqual(['盾 −8', JUST_GUARD_WORD])
    expect(beat.cues).toEqual(['justGuard'])
  })

  const party = (heroBlock: number, allyBlock: number) => state({
    allies: [actor('hero', { definitionId: 'hero', blockDisplay: heroBlock, blockFixed: heroBlock }), actor('ally', { slotIndex: 1, blockDisplay: allyBlock, blockFixed: allyBlock })],
  })
  const covered = (hitIndex: number, attack: number, heroBlock: number, allyBlock: number, consumed?: number): BattleEventStepDto[] => {
    const rest = attack - Math.min(attack, heroBlock)
    return [
      step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: attack, hitIndex }),
      step('CoverBlockSpent', { casterInstanceId: 'e1', targetInstanceId: 'ally', amount: Math.min(rest, allyBlock), hitIndex, damageType: 'Attack', blockImpact: impact(rest, allyBlock, consumed) }),
      step('DealDamage', {
        casterInstanceId: 'e1', targetInstanceId: 'hero', amount: Math.max(0, rest - allyBlock), actualHpLoss: Math.max(0, rest - allyBlock),
        blockedAmount: Math.min(attack, heroBlock), hitIndex, damageType: 'Attack', blockImpact: impact(attack, heroBlock),
      }),
    ]
  }

  it('かばう・護衛で払った人の判定は、その人に出す。自分のブロックが足りなかった本人には出さない', () => {
    // 15 のアタック: 本人のブロック 3 → 残り 12 を、かばう人がちょうど 12 のブロックで防ぐ（エンジンの例）。
    const [beat] = attacks(party(3, 12), [...covered(0, 15, 3, 12), gauge(0, 'JustGuard', 'ally')])
    expect(beat.hits).toEqual([
      { actorId: 'ally', damage: 0, blocked: 12, cover: true, just: true },
      { actorId: 'hero', damage: 0, blocked: 3 },
    ])
    expect(textsOf(beat, 'ally')).toEqual(['盾 −12', 'ゲージ +1', JUST_GUARD_WORD])
    expect(textsOf(beat)).toEqual(['盾 −3'])
    expect(beat.cues).toEqual(['justGuard'])
    // 画面のゲージは操作している主人公の物なので、かばった人のゲージは足さない。
    expect(applyChanges(party(3, 12), beat.changes, party(3, 12)).comboGauge).toBe(0)
  })

  it('かばって払った分を消費しない時（consumed が 0）も、その人に JUST GUARD を出す', () => {
    const before = party(0, 12)
    const [beat] = attacks(before, covered(0, 12, 0, 12, 0))
    expect(textsOf(beat, 'ally')).toEqual([JUST_GUARD_WORD])
    expect(textsOf(beat)).toEqual(['0'])
    expect(findActor(applyChanges(before, beat.changes, before), 'ally')?.blockDisplay).toBe(12)
  })

  it('同じ一撃で、かばって防ぎ、自分への分も防いだ人の字は 1 回（強い方）。増えたゲージは、その人の分だけを添える', () => {
    // 全体アタック 6 と 14: 主人公はブロック 0 → かばう人（ブロック 20）が 6 を防ぐ（Guard）→ 残り 14 で、自分への 14 をちょうど防ぐ（JustGuard）。
    const steps = [
      ...covered(0, 6, 0, 20),
      step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'ally', amount: 14, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'ally', amount: 0, actualHpLoss: 0, blockedAmount: 14, hitIndex: 0, damageType: 'Attack', blockImpact: impact(14, 14) }),
      gauge(0, 'JustGuard', 'ally'), gauge(0, 'Status', 'hero'),
    ]
    const before = party(0, 20)
    const [beat] = attacks(before, steps)
    expect(textsOf(beat, 'ally')).toEqual(['盾 −6', 'ゲージ +1', JUST_GUARD_WORD, '盾 −14'])
    expect(beat.hits.map(hit => [hit.actorId, hit.just === true])).toEqual([['ally', false], ['hero', false], ['ally', true]])
    expect(findActor(applyChanges(before, beat.changes, before), 'ally')?.blockDisplay).toBe(0)
  })
})
