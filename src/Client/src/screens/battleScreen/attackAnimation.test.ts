import { describe, expect, it } from 'vitest'
import type {
  BattleEventDto,
  BattleEventKind,
  BattleEventStepDto,
  BlockImpactDto,
} from '../../api/types'
import {
  baseAnimatedBlock,
  blockAbsorbedOf,
  consumeAnimatedBlock,
  displayAnimatedBlock,
  gainAnimatedBlock,
  guardResultOf,
  readAttackAnimationHit,
  resolveBattleElementCenter,
  updateDisplayedDexterity,
  type AnimatedBlockState,
} from './attackAnimation'

function step(
  kind: BattleEventKind,
  targetInstanceId: string | null,
  amount: number | null,
  hitIndex: number | null,
  blockedAmount: number | null = null,
): BattleEventStepDto {
  const event: BattleEventDto = {
    kind,
    order: 0,
    casterInstanceId: 'hero',
    targetInstanceId,
    amount,
    cardId: null,
    note: 'all',
    blockedAmount,
    hitIndex,
  }
  return { event, snapshotAfter: {} as BattleEventStepDto['snapshotAfter'] }
}

describe('readAttackAnimationHit', () => {
  it('月輪の不足分は全体攻撃の本人分だけに加え、守勢・位相を重ねない', () => {
    const gain = step('GainBlock', 'sylvie', 7, 0)
    gain.event.note = 'blockReserve'
    const hit = readAttackAnimationHit([
      step('AttackFire', 'sylvie', 8, 0), gain, step('DealDamage', 'sylvie', 0, 0, 8),
      step('AttackFire', 'ally', 8, 0), step('DealDamage', 'ally', 8, 0, 0),
    ], 0)
    expect(hit?.targets.map(t => t.supplementalBlock)).toEqual([7, undefined])
    expect(hit?.stateChanges).toEqual([])
    const prior = { rawSum: 0, addCount: 1, dexterity: 2, phase: 'motion' as const }
    expect(displayAnimatedBlock(gainAnimatedBlock(prior, 7, true))).toBe(8)
  })

  it('かばう側の補充・JustGuard・消費なしと、同じ全体攻撃の次のGuardを区別する', () => {
    const gain = step('GainBlock', 'guard', 3, 0)
    gain.event.note = 'blockReserve'
    const cover = step('CoverBlockSpent', 'guard', 12, 0)
    cover.event.blockImpact = { kind: 'JustGuard', damage: 12, block: 12, consumed: 0 }
    const trait = step('CharacterTraitTriggered', null, 1, 0)
    trait.event.casterInstanceId = 'guard'
    const second = step('DealDamage', 'other', 0, 0, 15)
    second.event.blockImpact = { kind: 'Guard', damage: 15, block: 16, consumed: 15 }
    const hit = readAttackAnimationHit([
      step('AttackFire', 'ally', 15, 0), gain, cover, step('DealDamage', 'ally', 0, 0, 3),
      trait, step('AttackFire', 'other', 15, 0), second,
      step('AttackFire', 'other', 5, 1),
    ], 0)
    expect(hit?.targets).toEqual([
      { targetId: 'guard', damage: 0, blockConsumed: 0, coverPayment: true, supplementalBlock: 3, blockImpact: cover.event.blockImpact },
      { targetId: 'ally', damage: 0, blockConsumed: 3 },
      { targetId: 'other', damage: 0, blockConsumed: 15, blockImpact: second.event.blockImpact },
    ])
    expect(hit?.nextStepIndex).toBe(7)
  })

  it('stops at the next enemy card announcement so its effects are not absorbed', () => {
    const steps = [
      step('AttackFire', 'hero', 6, 0),
      step('DealDamage', 'hero', 6, 0, 0),
      step('EnemyCardAction', null, null, null),
      step('GainBlock', 'enemy-b', 3, null),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.nextStepIndex).toBe(2)
  })

  it('stops at a trait trigger and card augments so the turn-end bipolar can glow', () => {
    // 敵の攻撃の直後に、シオンの特性（静でターンを終えた時）→ 手札への刻印が続く（実際のターン終了の並び）。
    const steps = [
      step('AttackFire', 'hero', 6, 0),
      step('DealDamage', 'hero', 6, 0, 0),
      step('CharacterTraitTriggered', null, 1, null),
      step('CardAugmented', 'card-1', 1, null),
      step('TurnStart', null, null, null),
    ]

    expect(readAttackAnimationHit(steps, 0)?.nextStepIndex).toBe(2)
    expect(readAttackAnimationHit([steps[0], steps[1], steps[3]], 0)?.nextStepIndex).toBe(2)
  })

  it('applies Dexterity status events before later GainBlock display', () => {
    let state: AnimatedBlockState = { rawSum: 0, addCount: 0, dexterity: 1 }
    state = {
      ...state,
      dexterity: updateDisplayedDexterity(state.dexterity, 'dexterity', 2, false),
    }
    state = gainAnimatedBlock(state, 4)
    expect(displayAnimatedBlock(state)).toBe(7)
    state = {
      ...state,
      dexterity: updateDisplayedDexterity(state.dexterity, 'dexterity', undefined, true),
    }
    expect(displayAnimatedBlock(state)).toBe(4)
  })

  it('scales gained block by the phase (calm 1.5, motion 0.5, rounded down) but not what is left after a hit', () => {
    const gained: AnimatedBlockState = { rawSum: 13, addCount: 1, dexterity: 0 }
    expect(displayAnimatedBlock({ ...gained, phase: 'calm' })).toBe(19)
    expect(displayAnimatedBlock({ ...gained, phase: 'motion' })).toBe(6)
    expect(baseAnimatedBlock({ ...gained, phase: 'calm' })).toBe(13)

    // 静でブロック 12（= 18）。6 を防いで 12 残る。残りにはもう倍率を掛けない。
    let state: AnimatedBlockState = { rawSum: 12, addCount: 1, dexterity: 0, phase: 'calm' }
    state = consumeAnimatedBlock(state, 6)
    expect(displayAnimatedBlock(state)).toBe(12)
    expect(baseAnimatedBlock(state)).toBe(12)
    expect(displayAnimatedBlock({ ...state, phase: null })).toBe(12)
    // その後に得た 4 は 1.5 倍で乗る。
    expect(displayAnimatedBlock(gainAnimatedBlock(state, 4))).toBe(18)
  })

  it('matches retroactive Dexterity, later Block.Add, and Consume semantics', () => {
    let state: AnimatedBlockState = { rawSum: 5, addCount: 1, dexterity: 0 }
    state = { ...state, dexterity: 2 }
    expect(displayAnimatedBlock(state)).toBe(7)
    state = gainAnimatedBlock(state, 4)
    expect(state.addCount).toBe(2)
    expect(displayAnimatedBlock(state)).toBe(13)
    state = consumeAnimatedBlock(state, 3)
    // 攻撃を受けた後の残りは、確定したブロック（守勢の遡及も位相の倍率も掛からない）。
    expect(state).toEqual({ rawSum: 0, addCount: 0, dexterity: 2, fixed: 10 })
    expect(displayAnimatedBlock(state)).toBe(10)
    state = gainAnimatedBlock(state, 0)
    expect(state.addCount).toBe(1)
    expect(displayAnimatedBlock(state)).toBe(12)
  })

  it('maps measured pile centers to battle coordinates and falls back for zero rects', () => {
    expect(resolveBattleElementCenter(
      { left: 100, top: 50, width: 32, height: 64 },
      { left: 20, top: 10, width: 640, height: 360 },
      { x: 1, y: 2 },
    )).toEqual({ x: 192, y: 144 })
    expect(resolveBattleElementCenter(
      { left: 0, top: 0, width: 0, height: 0 },
      { left: 0, top: 0, width: 640, height: 360 },
      { x: 1216, y: 558 },
    )).toEqual({ x: 1216, y: 558 })
  })

  it('groups every All target that shares one logical hit index', () => {
    const steps = [
      step('AttackFire', 'enemy-a', 5, 0),
      step('DealDamage', 'enemy-a', 5, 0, 0),
      step('AttackFire', 'enemy-b', 5, 0),
      step('DealDamage', 'enemy-b', 3, 0, 2),
      step('AttackFire', 'enemy-a', 5, 1),
      step('DealDamage', 'enemy-a', 5, 1, 0),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.nextStepIndex).toBe(4)
    expect(hit?.targets).toEqual([
      { targetId: 'enemy-a', damage: 5, blockConsumed: 0 },
      { targetId: 'enemy-b', damage: 3, blockConsumed: 2 },
    ])
  })

  it('uses explicit blockedAmount when Vulnerable makes damage exceed AttackFire', () => {
    const steps = [
      step('AttackFire', 'enemy-a', 10, 0),
      step('DealDamage', 'enemy-a', 13, 0, 1),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.targets[0]).toEqual({
      targetId: 'enemy-a',
      damage: 13,
      blockConsumed: 1,
    })
  })

  it('uses actual HP loss for overkill and keeps revive healing before the next hit', () => {
    const lethal = step('DealDamage', 'hero', 99, 0, 0)
    lethal.event.actualHpLoss = 7
    lethal.event.overkill = 92
    const removeRevive = step('RemoveStatus', 'hero', null, 0)
    removeRevive.event.note = 'revive'
    const reviveHeal = step('Heal', 'hero', 1, 0)
    const steps = [
      step('AttackFire', 'hero', 99, 0),
      lethal,
      removeRevive,
      reviveHeal,
      step('AttackFire', 'hero', 3, 1),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.targets[0].damage).toBe(7)
    expect(hit?.stateChanges).toEqual([
      {
        targetId: 'hero',
        hpDelta: 0,
        blockDelta: 0,
        statusId: 'revive',
        statusDelta: undefined,
        statusRemoved: true,
      },
      { targetId: 'hero', hpDelta: 1, blockDelta: 0 },
    ])
    expect(hit?.nextStepIndex).toBe(4)
  })

  it('attributes Cover block consumption to each actual provider', () => {
    const steps = [
      step('AttackFire', 'target', 10, 0),
      step('CoverBlockSpent', 'front-guard', 5, 0),
      step('CoverBlockSpent', 'rear-guard', 3, 0),
      step('DealDamage', 'target', 0, 0, 2),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.targets).toEqual([
      { targetId: 'front-guard', damage: 0, blockConsumed: 5, coverPayment: true },
      { targetId: 'rear-guard', damage: 0, blockConsumed: 3, coverPayment: true },
      { targetId: 'target', damage: 0, blockConsumed: 2 },
    ])
  })

  it('かばう・救護を着弾に含め、全体アタックを分割せずターン終了の先駆けは別にする', () => {
    const notice = (actor: string, text: string, index: number | null) => {
      const activation = step('CharacterTraitTriggered', 'ally', 1, index)
      activation.event.casterInstanceId = actor
      activation.event.classTraitNotice = text
      return activation
    }
    const hit = readAttackAnimationHit([
      step('AttackFire', 'ally', 6, 0),
      notice('guard', 'かばう\nブロック4消費', 0),
      step('CoverBlockSpent', 'guard', 4, 0),
      step('DealDamage', 'ally', 2, 0, 0),
      notice('healer', '救護\nHP1で復活', 0),
      step('Heal', 'ally', 1, 0),
      step('AttackFire', 'second', 6, 0),
      step('DealDamage', 'second', 6, 0, 0),
      notice('striker', '先駆け\n味方にゲージ+1', null),
    ], 0)
    expect(hit?.nextStepIndex).toBe(8)
    expect(hit?.classTraits).toEqual([
      { actorId: 'guard', text: 'かばう\nブロック4消費' },
      { actorId: 'healer', text: '救護\nHP1で復活' },
    ])
    expect(hit?.targets.map(target => target.targetId)).toEqual(['guard', 'ally', 'second'])
    expect(hit?.stateChanges).toContainEqual({ targetId: 'ally', hpDelta: 1, blockDelta: 0 })
  })

  it('keeps the legacy subtraction only as a fallback for old responses', () => {
    const steps = [
      step('AttackFire', 'enemy-a', 10, null),
      step('DealDamage', 'enemy-a', 6, null),
    ]

    expect(readAttackAnimationHit(steps, 0)?.targets[0].blockConsumed).toBe(4)
  })

  it('treats an omitted legacy hitIndex as one AttackFire/DealDamage pair', () => {
    const firstAttack = step('AttackFire', 'enemy-a', 5, null)
    const firstDamage = step('DealDamage', 'enemy-a', 5, null)
    const secondAttack = step('AttackFire', 'enemy-a', 5, null)
    const secondDamage = step('DealDamage', 'enemy-a', 5, null)
    delete (firstAttack.event as Partial<BattleEventDto>).hitIndex
    delete (firstDamage.event as Partial<BattleEventDto>).hitIndex
    delete (secondAttack.event as Partial<BattleEventDto>).hitIndex
    delete (secondDamage.event as Partial<BattleEventDto>).hitIndex

    const steps = [firstAttack, firstDamage, secondAttack, secondDamage]
    const firstHit = readAttackAnimationHit(steps, 0)
    const secondHit = readAttackAnimationHit(steps, firstHit!.nextStepIndex)

    expect(firstHit?.hitIndex).toBeNull()
    expect(firstHit?.nextStepIndex).toBe(2)
    expect(firstHit?.targets).toHaveLength(1)
    expect(secondHit?.nextStepIndex).toBe(4)
    expect(secondHit?.targets).toHaveLength(1)
  })

  it('consumes ActorDeath inside an All hit before reading its next target', () => {
    const steps = [
      step('AttackFire', 'enemy-a', 5, 2),
      step('DealDamage', 'enemy-a', 5, 2, 0),
      step('ActorDeath', 'enemy-a', null, 2),
      step('AttackFire', 'enemy-b', 5, 2),
      step('DealDamage', 'enemy-b', 5, 2, 0),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.nextStepIndex).toBe(5)
    expect(hit?.targets.map(target => target.targetId)).toEqual(['enemy-a', 'enemy-b'])
  })

  it('groups All targets across OnHit and reflected reaction events', () => {
    const status = step('ApplyStatus', 'enemy-a', 1, null)
    const reflected = step('DealDamage', 'hero', 3, 4, 0)
    reflected.event.casterInstanceId = 'enemy-a'
    reflected.event.damageType = 'Reflected'
    const steps = [
      step('AttackFire', 'enemy-a', 5, 4),
      step('DealDamage', 'enemy-a', 5, 4, 0),
      status,
      reflected,
      step('AttackFire', 'enemy-b', 5, 4),
      step('DealDamage', 'enemy-b', 5, 4, 0),
      step('AttackFire', 'enemy-a', 5, 5),
      step('DealDamage', 'enemy-a', 5, 5, 0),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.nextStepIndex).toBe(6)
    expect(hit?.targets.map(target => target.targetId)).toEqual(['enemy-a', 'enemy-b'])
  })

  it('stops before the next turn even when this was the final attack hit', () => {
    const steps = [
      step('AttackFire', 'enemy-a', 5, 0),
      step('DealDamage', 'enemy-a', 5, 0, 0),
      step('Heal', 'hero', 1, 0),
      step('TurnStart', null, null, null),
      step('Draw', null, 5, null),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.nextStepIndex).toBe(3)
    expect(hit?.targets).toHaveLength(1)
  })

  it('stops before a reenacted card so its central popup is not consumed by the previous hit', () => {
    const steps = [
      step('AttackFire', 'enemy-a', 5, 0),
      step('DealDamage', 'enemy-a', 5, 0, 0),
      step('ReenactCardEffects', null, null, null),
      step('AttackFire', 'enemy-a', 6, 1),
      step('DealDamage', 'enemy-a', 6, 1, 0),
    ]

    const hit = readAttackAnimationHit(steps, 0)

    expect(hit?.nextStepIndex).toBe(2)
  })

  it('stops before Contingency completion so its pile movement is not consumed by the previous hit', () => {
    const steps = [
      step('AttackFire', 'enemy-a', 5, 0),
      step('DealDamage', 'enemy-a', 5, 0, 0),
      step('ContingencyResolved', null, null, null),
      step('AttackFire', 'enemy-a', 6, 1),
    ]

    expect(readAttackAnimationHit(steps, 0)?.nextStepIndex).toBe(2)
  })

  it('retains healing, gained block, and reflected damage interleaved with a hit', () => {
    const heal = step('Heal', 'hero', 3, 0)
    const block = step('GainBlock', 'hero', 4, 0)
    const reflected = step('DealDamage', 'hero', 2, 0, 1)
    reflected.event.casterInstanceId = 'enemy-a'
    reflected.event.actualHpLoss = 2
    const steps = [
      step('AttackFire', 'enemy-a', 5, 0),
      step('DealDamage', 'enemy-a', 5, 0, 0),
      heal,
      block,
      reflected,
      step('AttackFire', 'enemy-a', 5, 1),
    ]

    expect(readAttackAnimationHit(steps, 0)?.stateChanges).toEqual([
      { targetId: 'hero', hpDelta: 3, blockDelta: 0 },
      { targetId: 'hero', hpDelta: 0, blockDelta: 4, gainsBlock: true },
      { targetId: 'hero', hpDelta: -2, blockDelta: -1 },
    ])
  })

  it('retains an Attack gained by a reaction inside the logical hit', () => {
    const gainAttack = step('GainAttack', 'hero', 4, 0)
    gainAttack.event.casterInstanceId = 'hero'
    gainAttack.event.note = 'random;power:counter'
    const steps = [
      step('AttackFire', 'enemy-a', 5, 0),
      step('DealDamage', 'enemy-a', 5, 0, 0),
      gainAttack,
      step('AttackFire', 'enemy-a', 5, 1),
    ]

    expect(readAttackAnimationHit(steps, 0)?.stateChanges).toContainEqual({
      targetId: 'hero',
      hpDelta: 0,
      blockDelta: 0,
      attackGainAmount: 4,
      attackGainScope: 'random;power:counter',
    })
  })

  it('retains Dexterity mutations in event order around gained Block', () => {
    const dexterity = step('ApplyStatus', 'hero', 2, 0)
    dexterity.event.note = 'dexterity'
    const block = step('GainBlock', 'hero', 4, 0)
    const removeDexterity = step('RemoveStatus', 'hero', null, 0)
    removeDexterity.event.note = 'dexterity'
    const steps = [
      step('AttackFire', 'enemy-a', 5, 0),
      step('DealDamage', 'enemy-a', 5, 0, 0),
      dexterity,
      block,
      removeDexterity,
      step('AttackFire', 'enemy-a', 5, 1),
    ]

    expect(readAttackAnimationHit(steps, 0)?.stateChanges).toEqual([
      {
        targetId: 'hero', hpDelta: 0, blockDelta: 0,
        statusId: 'dexterity', statusDelta: 2, statusRemoved: false,
      },
      { targetId: 'hero', hpDelta: 0, blockDelta: 4, gainsBlock: true },
      {
        targetId: 'hero', hpDelta: 0, blockDelta: 0,
        statusId: 'dexterity', statusDelta: undefined, statusRemoved: true,
      },
    ])
  })
})

describe('防いだ結果の読み取り（エンジンの blockImpact）', () => {
  const impact = (kind: BlockImpactDto['kind'], damage: number, block: number, consumed: number): BlockImpactDto => ({ kind, damage, block, consumed })

  it('blockImpact があれば kind のとおり。消費が 0 でも、かばって払った人でも、防いだ結果になる', () => {
    expect(guardResultOf({ targetId: 'hero', damage: 0, blockConsumed: 15, blockImpact: impact('JustGuard', 15, 15, 15) })).toBe('JustGuard')
    expect(guardResultOf({ targetId: 'hero', damage: 0, blockConsumed: 0, blockImpact: impact('JustGuard', 15, 15, 0) })).toBe('JustGuard')
    expect(guardResultOf({ targetId: 'hero', damage: 0, blockConsumed: 0, blockImpact: impact('Guard', 6, 9, 0) })).toBe('Guard')
    expect(guardResultOf({ targetId: 'guard', damage: 0, blockConsumed: 12, coverPayment: true, blockImpact: impact('JustGuard', 12, 12, 12) })).toBe('JustGuard')
    // ブロックが足りなかった一撃は、残りをかばう人やバリアが止めて HP が減らなくても、防いだ結果にしない。
    expect(guardResultOf({ targetId: 'hero', damage: 0, blockConsumed: 3, blockImpact: impact(null, 15, 3, 3) })).toBeNull()
  })

  it('blockImpact が無い応答は、今までどおり: HP が減らず、自分のブロックを使った時だけ Guard（ジャストガードにはしない）', () => {
    expect(guardResultOf({ targetId: 'hero', damage: 0, blockConsumed: 6 })).toBe('Guard')
    expect(guardResultOf({ targetId: 'hero', damage: 2, blockConsumed: 4 })).toBeNull()
    expect(guardResultOf({ targetId: 'hero', damage: 0, blockConsumed: 0 })).toBeNull()
    expect(guardResultOf({ targetId: 'guard', damage: 0, blockConsumed: 6, coverPayment: true })).toBeNull()
  })

  it('止めた量は blockImpact から、無ければ使った量から読む（消費しない時も、止めた量は残る）', () => {
    expect(blockAbsorbedOf({ targetId: 'hero', damage: 0, blockConsumed: 0, blockImpact: impact('JustGuard', 15, 15, 0) })).toBe(15)
    expect(blockAbsorbedOf({ targetId: 'hero', damage: 0, blockConsumed: 0, blockImpact: impact('Guard', 6, 9, 0) })).toBe(6)
    expect(blockAbsorbedOf({ targetId: 'hero', damage: 12, blockConsumed: 3, blockImpact: impact(null, 15, 3, 3) })).toBe(3)
    expect(blockAbsorbedOf({ targetId: 'hero', damage: 0, blockConsumed: 4 })).toBe(4)
  })

  it('一撃の中の blockImpact とゲージの増減を、その一撃と一緒に運ぶ（ゲージは、誰の・何による増減かも）', () => {
    const blocked = step('DealDamage', 'hero', 0, 0, 15)
    blocked.event.blockImpact = impact('JustGuard', 15, 15, 15)
    const gauge = step('ComboGaugeChanged', 'hero', 1, 0)
    gauge.event.source = {
      kind: 'JustGuard', ownerSlot: 0, ownerInstanceId: 'hero', actorInstanceId: 'hero', definitionId: 'justGuard',
      instanceId: null, moveId: null, effectIndex: null, scope: null,
    }
    const stance = step('ComboGaugeChanged', 'hero', 1, 0)
    const hit = readAttackAnimationHit([
      step('AttackFire', 'hero', 15, 0), blocked, gauge, stance,
      step('AttackFire', 'hero', 5, 1), step('DealDamage', 'hero', 5, 1, 0),
    ], 0)
    expect(hit?.targets).toEqual([{ targetId: 'hero', damage: 0, blockConsumed: 15, blockImpact: blocked.event.blockImpact }])
    expect(hit?.gaugeChanges).toEqual([
      { ownerId: 'hero', delta: 1, sourceKind: 'JustGuard' },
      { ownerId: 'hero', delta: 1, sourceKind: null },
    ])
    expect(hit?.nextStepIndex).toBe(4)
  })

  it('ゲージが満タンで増えなかった時は、ゲージの出来事が無くても blockImpact を読む。blockImpact の無い応答は今までどおり', () => {
    const full = step('DealDamage', 'hero', 0, 0, 15)
    full.event.blockImpact = impact('JustGuard', 15, 15, 0)
    const hit = readAttackAnimationHit([step('AttackFire', 'hero', 15, 0), full], 0)
    expect(hit?.targets).toEqual([{ targetId: 'hero', damage: 0, blockConsumed: 0, blockImpact: full.event.blockImpact }])
    expect(hit?.gaugeChanges).toEqual([])
    const plain = readAttackAnimationHit([step('AttackFire', 'hero', 6, 0), step('DealDamage', 'hero', 0, 0, 6)], 0)
    expect(plain?.targets).toEqual([{ targetId: 'hero', damage: 0, blockConsumed: 6 }])
    // blockImpact: null（エンジンが判定を付けなかった）も、無いのと同じ。
    const nulled = step('DealDamage', 'hero', 0, 0, 6)
    nulled.event.blockImpact = null
    expect(readAttackAnimationHit([step('AttackFire', 'hero', 6, 0), nulled], 0)?.targets).toEqual([{ targetId: 'hero', damage: 0, blockConsumed: 6 }])
  })

  it('月輪の不足分は、今の本体の印（nextAttackBlock）でも、同じ人の着弾の直前に加える', () => {
    const gain = step('GainBlock', 'sylvie', 7, 0)
    gain.event.note = 'nextAttackBlock'
    const hit = readAttackAnimationHit([step('AttackFire', 'sylvie', 8, 0), gain, step('DealDamage', 'sylvie', 0, 0, 8)], 0)
    expect(hit?.targets).toEqual([{ targetId: 'sylvie', damage: 0, blockConsumed: 8, supplementalBlock: 7 }])
  })

  it('別の一撃の番号が付いた特性の発動では、今までどおり区切る', () => {
    const steps = [
      step('AttackFire', 'hero', 6, 0), step('DealDamage', 'hero', 6, 0, 0),
      step('CharacterTraitTriggered', null, 1, 1), step('AttackFire', 'ally', 6, 0), step('DealDamage', 'ally', 6, 0, 0),
    ]
    expect(readAttackAnimationHit(steps, 0)?.nextStepIndex).toBe(2)
  })

  it('一撃に挟まった別のダメージも、表示のブロックから引くのは実際に消費した量（blockImpact.consumed）', () => {
    const other = step('DealDamage', 'hero', 2, 0, 5)
    other.event.casterInstanceId = 'enemy-a'
    other.event.actualHpLoss = 2
    other.event.damageType = 'Attack'
    other.event.blockImpact = impact(null, 7, 5, 0)
    const hit = readAttackAnimationHit([step('AttackFire', 'enemy-a', 5, 0), step('DealDamage', 'enemy-a', 5, 0, 0), other], 0)
    const [change] = hit?.stateChanges ?? []
    expect(change).toMatchObject({ targetId: 'hero', hpDelta: -2, consumesBlock: true })
    expect(change.blockDelta).toBeCloseTo(0)
  })

  it('反射をブロックで防いだ分も、表示のブロックから引く（consumesBlock）', () => {
    const reflected = step('DealDamage', 'hero', 1, 0, 4)
    reflected.event.casterInstanceId = 'enemy-a'
    reflected.event.actualHpLoss = 1
    reflected.event.damageType = 'Reflected'
    reflected.event.blockImpact = impact(null, 5, 6, 4)
    const hit = readAttackAnimationHit([step('AttackFire', 'enemy-a', 5, 0), step('DealDamage', 'enemy-a', 5, 0, 0), reflected], 0)
    const [change] = hit?.stateChanges ?? []
    expect(change).toMatchObject({ targetId: 'hero', hpDelta: -1, blockDelta: -4, consumesBlock: true })
  })
})
