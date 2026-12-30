// 蓄電・放電・落雷の出来事を、画面の拍と、行動の記録の行に直す所。
import { describe, expect, it } from 'vitest'
import type { BattleEventDto, BattleEventStepDto, BattleStateDto, CombatSourceDto } from '../../api/types'
import { arrange, type Chain } from './chronicle'
import { applyChanges, buildBeats, findActor } from './playback'
import { causeWords, effectText, foldEffects } from './recordText'
import { actor, state, step } from './testBattle'

const from = (kind: string, definitionId: string, actorInstanceId: string | null = 'hero', instanceId: string | null = null) => ({
  kind, definitionId, actorInstanceId, instanceId, ownerSlot: 0, ownerInstanceId: actorInstanceId, moveId: null, effectIndex: 0, scope: null,
}) as CombatSourceDto
const CELL = from('CardEffect', 'cell', 'hero', 'c1')
const FIELD = from('Field', 'thunderstorm', null)
const gain = (over: Partial<BattleEventDto> = {}) => step('ChargeGained', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 1, cardId: 'cell', source: CELL, ...over })
const sky = (id: string) => gain({ casterInstanceId: null, targetInstanceId: id, cardId: null, source: FIELD })
const strike = (id: string, amount: number, blocked = 0) => step('DealDamage', { targetInstanceId: id, amount, actualHpLoss: amount, blockedAmount: blocked, damageType: 'Lightning', source: FIELD })

const play = (before: BattleStateDto, steps: BattleEventStepDto[], after = before) => {
  const beats = buildBeats(steps, { before, after })
  return { beats, shown: beats.reduce((shown, beat) => applyChanges(shown, beat.changes, after), before) }
}
const words = (beats: ReturnType<typeof buildBeats>) => beats.map(beat => beat.floats.map(float => `${float.actorId}:${float.text}`))

describe('蓄電', () => {
  it('刻印の蓄電は、元の蓄電と別々に「+1」「+1」と出す（まとめて +2 にしない）', () => {
    const { beats, shown } = play(state(), [gain({ order: 1 }), gain({ order: 2, note: 'engraved' })])
    expect(words(beats)).toEqual([['hero:+1'], ['hero:+1']])
    expect(findActor(shown, 'hero')?.charge).toBe(2)
    // 状態には入れない。
    expect(findActor(shown, 'hero')?.statuses).toEqual({})
  })

  it('札の縁に稲妻が走るのは、カードの蓄電だけ。音は続きの最初だけ', () => {
    const { beats } = play(state(), [sky('hero'), gain(), gain({ note: 'engraved' }), gain()])
    expect(beats.map(beat => beat.sparks ?? null)).toEqual([null, 'c1', 'c1', 'c1'])
    expect(beats.map(beat => beat.cues)).toEqual([['energy'], ['energy'], [], []])
  })

  it('場で増える分は、全員に同時に付く', () => {
    const { beats, shown } = play(state(), [sky('hero'), sky('e1'), sky('e2')])
    expect(words(beats)).toEqual([['hero:+1', 'e1:+1', 'e2:+1']])
    expect(['hero', 'e1', 'e2'].map(id => findActor(shown, id)?.charge)).toEqual([1, 1, 1])
  })

  it('手札が全部蓄電でも、長く待たせない', () => {
    const { beats } = play(state(), Array.from({ length: 10 }, () => gain()))
    expect(beats).toHaveLength(10)
    expect(beats.reduce((sum, beat) => sum + beat.ms, 0)).toBeLessThan(1000)
  })
})

describe('放電', () => {
  it('払った分だけ減る。足りずに不発だった放電は、戦場には何も出さない', () => {
    const before = state({ allies: [actor('hero', { charge: 5 })] })
    const { beats, shown } = play(before, [
      step('ChargeSpent', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 3, source: CELL }),
      step('ChargeSpent', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 0, note: 'short:1', source: CELL }),
    ])
    expect(words(beats)).toEqual([['hero:−3']])
    expect(findActor(shown, 'hero')?.charge).toBe(2)
  })

  it('刻印した枚数は、刻んだ人の上に出す', () => {
    const { beats } = play(state(), [step('ChargeEngraved', { casterInstanceId: 'e1', targetInstanceId: 'e1', amount: 3, note: 'drawPile' })])
    expect(words(beats)).toEqual([['e1:蓄電を刻印 ×3']])
  })
})

describe('落雷', () => {
  const before = state({ allies: [actor('hero', { charge: 4, blockDisplay: 3, blockRawSum: 3 }), actor('friend', { charge: 2 })], enemies: [actor('e1', { charge: 5 }), actor('e2', { charge: 1 })] })

  it('敵の側に同時に落ちてから、味方の側に落ちる。帯電は減らない', () => {
    const { beats, shown } = play(before, [strike('e1', 5), strike('e2', 1), strike('hero', 1, 3), strike('friend', 2)])
    const bolts = beats.filter(beat => beat.thunder)
    expect(bolts.map(beat => [beat.thunder, beat.hits.map(hit => hit.actorId)])).toEqual([['Enemy', ['e1', 'e2']], ['Ally', ['hero', 'friend']]])
    expect(bolts.map(beat => beat.startCues)).toEqual([['shatter'], ['shatter']])
    expect(['e1', 'e2', 'hero', 'friend'].map(id => findActor(shown, id)?.currentHp)).toEqual([35, 39, 39, 38])
    expect(['e1', 'e2', 'hero', 'friend'].map(id => findActor(shown, id)?.charge)).toEqual([5, 1, 4, 2])
  })

  it('アタックのすぐ後でも、アタックの着弾に混ざらず、自分の拍になる（刻印・放電も）', () => {
    const blow = { casterInstanceId: 'e1', targetInstanceId: 'hero', hitIndex: 0 }
    const { beats } = play(before, [
      step('AttackFire', { ...blow, amount: 5 }), step('DealDamage', { ...blow, amount: 5, actualHpLoss: 5, blockedAmount: 0, damageType: 'Attack' }),
      step('ChargeEngraved', { casterInstanceId: 'e1', targetInstanceId: 'e1', amount: 3, note: 'drawPile' }), gain({ targetInstanceId: 'e1', casterInstanceId: 'e1' }), strike('e1', 5), strike('hero', 4), step('EndTurn'),
    ])
    expect(beats.filter(beat => beat.hits.length > 0).map(beat => [beat.thunder ?? beat.kind, beat.hits.map(hit => hit.actorId)])).toEqual([['attack', ['hero']], ['Enemy', ['e1']], ['Ally', ['hero']]])
    expect(words(beats).flat()).toEqual(expect.arrayContaining(['e1:蓄電を刻印 ×3', 'e1:+1']))
  })

  it('ブロックで防いだ分は、盾が減る', () => {
    const { beats, shown } = play(before, [strike('hero', 1, 3)])
    expect(words(beats).flat()).toContain('hero:盾 −3')
    expect(findActor(shown, 'hero')?.blockDisplay).toBe(0)
  })
})

describe('行動の記録', () => {
  const texts = (chains: readonly Chain[]) => chains.flatMap(chain => foldEffects(chain.effects).map(({ effect, times }) => `${effect.targetId} ${effectText(effect.what)}${times > 1 ? `×${times}` : ''}`))

  it('蓄電・放電・落雷を、起きた順に 1 行ずつ。刻印の分もまとめない', () => {
    const { chains, strays } = arrange([
      gain({ order: 1 }), gain({ order: 2 }), gain({ order: 3, note: 'engraved' }),
      step('ChargeSpent', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 2, source: CELL }),
      step('ChargeSpent', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 0, note: 'short:2', source: CELL }),
      step('ResolutionStarted', { note: 'turn=1' }), strike('e1', 5), strike('hero', 1, 3),
    ].map(one => one.event))
    expect(strays).toEqual([])
    expect(texts(chains)).toEqual([
      'hero 蓄電：帯電+1。', 'hero 蓄電：帯電+1。', 'hero 刻印の蓄電：帯電+1。', 'hero 放電2。帯電が2減った。', 'hero 放電：帯電があと2足りず、効果は起きなかった。',
      'e1 落雷で5のダメージを受けた。HPが5減った。', expect.stringMatching(/^hero 落雷で/),
    ])
  })

  it('落雷と、場で増えた帯電の元は、場の名前', () => {
    const [chain] = arrange([sky('hero').event]).chains
    expect(causeWords(chain.cause, { cast: {}, upgraded: new Set() }, { cards: null, relics: null, potions: null, characters: null })).toMatchObject({ kind: '場', name: '雷雨' })
    expect(effectText(chain.effects[0].what)).toBe('帯電+1。')
  })
})
