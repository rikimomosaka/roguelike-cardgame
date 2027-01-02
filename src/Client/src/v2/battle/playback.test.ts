import { describe, expect, it } from 'vitest'
import type { BattleEventStepDto, BattleStateDto, CombatActorDto } from '../../api/types'
import { applyChanges, buildBeats, commandBaseline, echoMs, findActor, parsePhaseNote, type Beat, type BeatContext } from './playback'
import { actor, card, intent, state, step } from './testBattle'

const play = (before: BattleStateDto, after: BattleStateDto, steps: BattleEventStepDto[]) => {
  const beats = buildBeats(steps, { before, after })
  let shown = before
  for (const beat of beats) shown = applyChanges(shown, beat.changes, after)
  return { beats, shown }
}
const kinds = (beats: readonly Beat[]) => beats.map(beat => beat.kind)

describe('buildBeats: 攻撃', () => {
  it('全体攻撃の 1 撃は 1 つの拍で、全員に同時に当たる', () => {
    const before = state()
    const { beats, shown } = play(before, before, [
      step('AttackFire', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 7, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 7, actualHpLoss: 7, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
      step('AttackFire', { casterInstanceId: 'hero', targetInstanceId: 'e2', amount: 7, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: 'e2', amount: 7, actualHpLoss: 5, blockedAmount: 2, hitIndex: 0, damageType: 'Attack' }),
    ])
    expect(beats.filter(beat => beat.kind === 'attack')).toHaveLength(1)
    expect(beats.at(-1)?.hits).toHaveLength(2)
    expect(findActor(shown, 'e1')?.currentHp).toBe(33)
    expect(findActor(shown, 'e2')?.currentHp).toBe(35)
    expect(beats.at(-1)?.cues).toEqual(['hit', 'blocked'])
  })

  it('連撃は 1 撃ずつの拍になり、2 撃目から短い', () => {
    const hit = (hitIndex: number) => [
      step('AttackFire', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 3, hitIndex }),
      step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 3, actualHpLoss: 3, blockedAmount: 0, hitIndex, damageType: 'Attack' }),
    ]
    const { beats, shown } = play(state(), state(), [...hit(0), ...hit(1), ...hit(2)])
    const attacks = beats.filter(beat => beat.kind === 'attack')
    expect(attacks.map(beat => beat.strike)).toEqual([0, 1, 2])
    expect(attacks[1].ms).toBeLessThan(attacks[0].ms)
    expect(findActor(shown, 'e1')?.currentHp).toBe(31)
  })

  it('ブロックは、防いだ分だけ減る（守勢を二重に足さない）', () => {
    const before = state({ allies: [actor('hero', { definitionId: 'hero', blockDisplay: 9, blockRawSum: 5, blockAddCount: 2, statuses: { dexterity: 2 } })] })
    const { shown } = play(before, before, [
      step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 0, actualHpLoss: 0, blockedAmount: 6, hitIndex: 0, damageType: 'Attack' }),
    ])
    expect(findActor(shown, 'hero')).toMatchObject({ currentHp: 40, blockDisplay: 3 })
  })

  it('反射をブロックで防いだ分も、表示の盾から引く（一撃の中でも単独でも）', () => {
    const before = state({ allies: [actor('hero', { definitionId: 'hero', blockDisplay: 9, blockRawSum: 9, blockAddCount: 1 })] })
    const inside = play(before, before, [
      step('AttackFire', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 5, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 5, actualHpLoss: 5, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 1, actualHpLoss: 1, blockedAmount: 4, hitIndex: 0, damageType: 'Reflected',
        blockImpact: { damage: 5, block: 9, consumed: 4, kind: null } }),
    ])
    expect(findActor(inside.shown, 'hero')).toMatchObject({ currentHp: 39, blockDisplay: 5 })
    const alone = play(before, before, [
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 0, actualHpLoss: 0, blockedAmount: 5, damageType: 'Reflected',
        blockImpact: { damage: 5, block: 9, consumed: 5, kind: null } }),
    ])
    expect(findActor(alone.shown, 'hero')).toMatchObject({ currentHp: 40, blockDisplay: 4 })
    expect(alone.beats.flatMap(beat => beat.floats.map(float => float.text))).toContain('盾 −5')
  })
})

describe('buildBeats: 効果', () => {
  it('同じ人が別々の相手へ付けた状態は 1 つの拍、同じ相手へ重ねた物は別の拍', () => {
    const weak = (targetInstanceId: string) => step('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId, amount: 1, note: 'weak' })
    expect(play(state(), state(), [weak('e1'), weak('e2')]).beats).toHaveLength(1)
    const twice = play(state(), state(), [weak('e1'), weak('e1')])
    expect(twice.beats).toHaveLength(2)
    expect(findActor(twice.shown, 'e1')?.statuses.weak).toBe(2)
  })

  it('状態の解除・位相・ブロックの獲得が画面の状態に出る', () => {
    const before = state({ allies: [actor('hero', { definitionId: 'hero', phase: 'none', statuses: { weak: 2 } })] })
    const { shown } = play(before, before, [
      step('RemoveStatus', { casterInstanceId: 'hero', targetInstanceId: 'hero', note: 'weak' }),
      step('PhaseChanged', { casterInstanceId: 'hero', targetInstanceId: 'hero', note: 'none->calm:card' }),
      step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 6 }),
    ])
    expect(findActor(shown, 'hero')).toMatchObject({ statuses: {}, phase: 'calm', blockDisplay: 9, blockBase: 6 })
  })

  it('カードを使っただけでは拍を作らない。アタックの予約は、頭上の予告を最終の物にする', () => {
    const after = state({ allies: [actor('hero', { definitionId: 'hero', intent: intent(7) })] })
    const { beats, shown } = play(state(), after, [
      step('PlayCard', { casterInstanceId: 'hero', cardId: 'strike' }),
      step('GainAttack', { casterInstanceId: 'hero', amount: 7, note: 'single;card' }),
    ])
    expect(kinds(beats)).toEqual(['effect'])
    expect(beats[0].floats[0].text).toBe('単体予約 +7')
    expect(findActor(shown, 'hero')?.intent?.attackSingle).toBe(7)
  })
})

describe('buildBeats: カードを使った人の動き', () => {
  const cardInfo: BeatContext['cardInfo'] = id => ({ type: id.startsWith('slash') ? 'attack' : 'skill', legendary: id.endsWith('_legend') })
  const use = (cardId: string, rest: BattleEventStepDto[] = [], before = state()) =>
    buildBeats([step('PlayCard', { casterInstanceId: 'hero', cardId }), ...rest], { before, after: before, cardInfo })
  const block = step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 5 })

  it('アタックは構えて音が鳴り、守りの札は身を守り、ほかの札は唱える（攻撃そのものは、後で飛ぶ）', () => {
    expect(use('slash')[0]).toMatchObject({ kind: 'quiet', casterId: 'hero', motion: 'brandish', startCues: ['brandish'] })
    expect(use('guard', [block])[0]).toMatchObject({ motion: 'guard', startCues: [] })
    expect(use('focus')[0]).toMatchObject({ motion: 'cast' })
    // 後から使った別の札のブロックは、この札の動きには数えない。
    expect(use('focus', [step('PlayCard', { casterInstanceId: 'hero', cardId: 'guard' }), block]).map(beat => beat.motion)).toEqual(['cast', 'guard', undefined])
  })

  it('静のキャラは、アタックのほかの札では構えを崩さない', () => {
    const calm = state({ allies: [actor('hero', { definitionId: 'hero', phase: 'calm' })] })
    expect(use('focus', [], calm)).toEqual([])
    expect(use('slash', [], calm)[0]).toMatchObject({ motion: 'brandish' })
  })

  it('レジェンダリーは、先に名乗る', () => {
    const beats = use('slash_legend')
    expect(kinds(beats)).toEqual(['legend', 'quiet'])
    expect(beats[0]).toMatchObject({ cardId: 'slash_legend', startCues: ['reveal3'] })
  })

  it('手札に生まれた札は、どの札かが分かる（中央で見せ終わるまで、手札には出さない）', () => {
    const before = state({ hand: [card('old', { cardDefinitionId: 'curse' })], drawPile: [card('d1', { cardDefinitionId: 'curse' })] })
    const after = state({ hand: [card('old', { cardDefinitionId: 'curse' }), card('new', { cardDefinitionId: 'curse' })], drawPile: [card('d1', { cardDefinitionId: 'curse' })] })
    const add = (pile: string, amount = 1) => step('AddCard', { casterInstanceId: 'hero', amount, note: `curse:${pile}` })
    expect(buildBeats([add('hand')], { before, after })[0].spawn).toEqual({ cardId: 'curse', pile: 'hand', amount: 1, ids: ['new'] })
    // 2 枚生まれて 1 枚しか手札に無い時（手札がいっぱい）は、ある分だけ。
    expect(buildBeats([add('hand', 2)], { before, after })[0].spawn?.ids).toEqual(['new'])
    // 山札や捨札へ行く札は、手札を探さない。
    expect(buildBeats([add('discard')], { before, after })[0].spawn).toMatchObject({ pile: 'discard', ids: [] })
    // 同じ返事の中で 2 度生まれた時に、同じ札を 2 度数えない。
    expect(buildBeats([add('hand'), add('hand')], { before, after }).map(beat => beat.spawn?.ids)).toEqual([['new'], []])
  })

  it('ポーションは、最初に何かが起きる人へ飛ぶ', () => {
    const [potion] = buildBeats([
      step('UsePotion', { casterInstanceId: 'hero', cardId: 'fire_potion', amount: 12 }),
      step('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId: 'e2', amount: 10, note: 'burn' }),
    ], { before: state(), after: state() })
    expect(potion).toMatchObject({ kind: 'potion', itemId: 'fire_potion', packItem: 12, aimId: 'e2' })
    expect(potion.contactMs).toBeGreaterThan(0)
    expect(potion.contactMs).toBeLessThan(potion.ms)
  })
})

describe('buildBeats: 残光', () => {
  const again = (index: number, of: number) => step('ReenactCardEffects', {
    casterInstanceId: 'hero', note: `afterimage:${index}/${of}`, card: { cardInstanceId: 'x', definitionId: 'slash' } as unknown as BattleEventStepDto['event']['card'],
  })
  const hit = (casterInstanceId: string, targetInstanceId: string) => [
    step('AttackFire', { casterInstanceId, targetInstanceId, amount: 3, hitIndex: 0 }),
    step('DealDamage', { casterInstanceId, targetInstanceId, amount: 3, actualHpLoss: 3, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
  ]

  it('残光の札と、その後の本人の攻撃には印が付く。ほかの人の攻撃には付かない', () => {
    const beats = buildBeats([...hit('hero', 'e1'), again(1, 2), again(2, 2), ...hit('hero', 'e1'), ...hit('e1', 'hero')], { before: state(), after: state() })
    const attacks = beats.filter(beat => beat.kind === 'attack')
    expect(attacks.map(beat => beat.echo ?? false)).toEqual([false, true, false])
    expect(attacks[1].ms).toBeLessThan(attacks[0].ms)
    const shown = beats.filter(beat => beat.kind === 'showCard')
    expect(shown.map(beat => [beat.echo, beat.caption, beat.startCues[0]])).toEqual([[true, '残光', 'echo'], [true, '残光', 'echo']])
    expect(shown[1].ms).toBeLessThan(shown[0].ms)
  })

  it('残光の札は、その札が最初に当てる相手を先に知らせる。攻撃しない札と、攻撃が空振りする札は、知らせない', () => {
    const block = step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 4 })
    const beats = buildBeats([
      again(1, 4), ...hit('hero', 'e2'), again(2, 4), block, again(3, 4), ...hit('hero', 'e1'), ...hit('hero', 'e2'), again(4, 4), ...hit('e1', 'hero'),
    ], { before: state(), after: state() })
    expect(beats.filter(beat => beat.kind === 'showCard').map(beat => beat.aims)).toEqual([['e2'], undefined, ['e1', 'e2'], undefined])
  })

  it('カードを選ぶ所で止まった残光は、続きの返事でも、残光の攻撃として見せる', () => {
    const [attack] = buildBeats(hit('hero', 'e1'), { before: state(), after: state(), echoing: 'hero' })
    expect(attack).toMatchObject({ kind: 'attack', echo: true })
  })

  it('何枚も続くほど速くなるが、見えなくなるほどには縮まない', () => {
    const lengths = [1, 2, 3, 6, 20].map(index => echoMs(`afterimage:${index}/20`))
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a))
    expect(lengths[4]).toBeGreaterThanOrEqual(250)
  })

  it('残光ではない再実行は、いつもの見せ方のまま', () => {
    const [shown] = buildBeats([step('ReenactCardEffects', { casterInstanceId: 'hero', note: 'reenact', card: { cardInstanceId: 'x', definitionId: 'slash' } as unknown as BattleEventStepDto['event']['card'] })], { before: state(), after: state() })
    expect(shown).toMatchObject({ caption: '再実行', startCues: ['reveal1'] })
    expect(shown.echo).toBeUndefined()
  })
})

describe('buildBeats: 主人公ごとの反応のきっかけ', () => {
  const trait = (note: string) => step('CharacterTraitTriggered', { casterInstanceId: 'hero', targetInstanceId: 'hero', note })
  const hit = (targetInstanceId: string, actualHpLoss: number) => [
    step('AttackFire', { casterInstanceId: 'hero', targetInstanceId, amount: 6, hitIndex: 0 }),
    step('DealDamage', { casterInstanceId: 'hero', targetInstanceId, amount: 6, actualHpLoss, blockedAmount: 6 - actualHpLoss, hitIndex: 0, damageType: 'Attack' }),
  ]
  const heal = (targetInstanceId: string, amount: number) => step('Heal', { casterInstanceId: 'hero', targetInstanceId, amount })
  const pair = state({ allies: [actor('hero', { definitionId: 'hero', currentHp: 20 }), actor('ally', { slotIndex: 1, currentHp: 20 })] })

  it('特性の拍には、その特性の ID が付く', () => {
    expect(play(state(), state(), [trait('severing_scythe')]).beats[0]).toMatchObject({ kind: 'effect', trait: 'severing_scythe', casterId: 'hero' })
  })

  it('リリスの回復には、HP を減らした相手が付く。同じ一撃で回復した味方は、1 つの拍で光る', () => {
    const { beats, shown } = play(pair, pair, [...hit('e1', 4), ...hit('e2', 0), trait('soul_share'), heal('hero', 2), heal('ally', 2)])
    const drained = beats.filter(beat => beat.drain)
    expect(drained).toHaveLength(1)
    expect(drained[0]).toMatchObject({ drain: ['e1'], floats: [{ actorId: 'hero' }, { actorId: 'ally' }] })
    // 光が飛んで着くまで、回復は待つ。
    expect(drained[0].contactMs).toBeGreaterThan(0)
    expect(findActor(shown, 'ally')?.currentHp).toBe(22)
  })

  it('実際に回復していない時と、ほかの物の回復には、何も付かない', () => {
    expect(play(pair, pair, [...hit('e1', 4), trait('soul_share'), heal('hero', 0)]).beats.some(beat => beat.drain)).toBe(false)
    expect(play(pair, pair, [...hit('e1', 4), heal('hero', 3)]).beats.some(beat => beat.drain)).toBe(false)
    const mixed = play(pair, pair, [...hit('e1', 4), trait('soul_share'), step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 3 }), heal('hero', 3)])
    expect(mixed.beats.some(beat => beat.drain)).toBe(false)
  })

  it('発動した伏策の拍には、どの札かが付く。残光の札には、何枚目かが付く', () => {
    const shown = { cardInstanceId: 'trap', definitionId: 'snare' } as unknown as BattleEventStepDto['event']['card']
    expect(play(state(), state(), [step('ContingencyTriggered', { casterInstanceId: 'hero', card: shown })]).beats[0]).toMatchObject({ kind: 'showCard', sprung: 'trap' })
    expect(play(state(), state(), [step('ReenactCardEffects', { casterInstanceId: 'hero', note: 'afterimage:2/4', card: shown })]).beats[0]).toMatchObject({ echo: true, step: { at: 2, of: 4 } })
  })
})

describe('buildBeats: ターンの解決', () => {
  const next = state({
    turn: 2, energy: 3, hand: [card('n1'), card('n2')],
    allies: [actor('hero', { definitionId: 'hero', currentHp: 34 })],
    enemies: [actor('e1', { intent: intent(9) }), actor('e2', { slotIndex: 1, intent: intent(4) })],
  })
  const before = state({
    energy: 0, hand: [card('o1')],
    allies: [actor('hero', { definitionId: 'hero', blockDisplay: 4, blockRawSum: 4, blockAddCount: 1 })],
    enemies: [actor('e1', { intent: intent(10) }), actor('e2', { slotIndex: 1, intent: intent(3) })],
  })
  const steps = [
    step('ResolutionStarted'),
    step('HandDiscarded', { piles: { ownerInstanceId: 'hero', hand: [], drawPile: [], discardPile: [card('o1')], exhaustPile: [] } }),
    step('EnemyCardAction', { casterInstanceId: 'e1', cardId: 'enemy_bite' }),
    step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 10, hitIndex: 0 }),
    step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 6, actualHpLoss: 6, blockedAmount: 4, hitIndex: 0, damageType: 'Attack' }),
    step('TurnStart'),
    step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount: 5 }),
  ]

  it('手札を捨て、敵の番の幕を 1 度だけ出し、新しいターンで手札と予告が替わる', () => {
    const { beats, shown } = play(before, next, steps)
    expect(beats.filter(beat => beat.banner === 'enemy')).toHaveLength(1)
    expect(beats.filter(beat => beat.banner === 'player')).toHaveLength(1)
    expect(kinds(beats).indexOf('enemyCard')).toBeGreaterThan(beats.findIndex(beat => beat.banner === 'enemy'))
    expect(shown.hand.map(c => c.instanceId)).toEqual(['n1', 'n2'])
    expect(shown.turn).toBe(2)
    expect(findActor(shown, 'hero')?.currentHp).toBe(34)
    expect(findActor(shown, 'e1')?.intent?.attackSingle).toBe(9)
  })

  it('行動を始めた敵の予告は消え、まだの敵の予告は残る', () => {
    const beats = buildBeats(steps, { before, after: next })
    const until = beats.findIndex(beat => beat.kind === 'attack')
    const shown = beats.slice(0, until + 1).reduce((current, beat) => applyChanges(current, beat.changes, next), before)
    expect(findActor(shown, 'e1')?.intent).toBeNull()
    expect(findActor(shown, 'e2')?.intent?.attackSingle).toBe(3)
    expect(shown.hand).toEqual([])
    expect(findActor(shown, 'hero')).toMatchObject({ currentHp: 34, blockDisplay: 0 })
  })

  it('新しいターンのブロックは最終の値のまま（後から届く獲得を足さない）', () => {
    const after = { ...next, allies: [actor('hero', { definitionId: 'hero', currentHp: 34, blockDisplay: 5, blockRawSum: 5, blockAddCount: 1 })] }
    expect(findActor(play(before, after, steps).shown, 'hero')?.blockDisplay).toBe(5)
  })
})

describe('buildBeats: 召喚・技', () => {
  it('呼ばれたキャラは、最終状態と同じ並びで現れる', () => {
    const after = state({ allies: [actor('hero', { definitionId: 'hero' }), actor('wisp', { slotIndex: 4, side: 'Ally' })] })
    const baseline = commandBaseline(state(), after)
    expect(baseline.allies.map(a => a.instanceId)).toEqual(['hero'])
    const { shown } = play(baseline, after, [step('Summon', { casterInstanceId: 'hero', targetInstanceId: 'wisp' })])
    expect(shown.allies.map(a => a.instanceId)).toEqual(['hero', 'wisp'])
  })

  it.each(['tactical', 'ultimate'])('%s は操作中の主人公だけがカットインする', note => {
    const board = state({ allies: [actor('hero'), actor('pet', { definitionId: 'wisp' })] })
    const { beats } = play(board, board, [
      step('AttackFire', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 1, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'e1', targetInstanceId: 'hero', amount: 1, hitIndex: 0 }),
      step('UseCharacterSkill', { casterInstanceId: 'e1', skillCasterKind: 'Enemy', skillName: '一閃', note }),
      step('UseCharacterSkill', { casterInstanceId: 'pet', skillCasterKind: 'Summon', skillName: '火勢', note }),
      step('UseCharacterSkill', { casterInstanceId: 'hero', skillCasterKind: 'Hero', note }),
      step('UseCharacterSkill', { casterInstanceId: 'e1', note }),
    ])
    expect(beats.map(b => b.skill)).toEqual([undefined, undefined, undefined, note, undefined])
    expect(beats.slice(1, 3).map(b => [b.casterId, b.say, b.startCues])).toEqual([
      ['e1', '一閃', ['skill']], ['pet', '火勢', ['skill']],
    ])
  })

  it('奥義は長い拍、戦技は短い拍', () => {
    const { beats } = play(state(), state(), [
      step('UseCharacterSkill', { casterInstanceId: 'hero', note: 'tactical' }),
      step('UseCharacterSkill', { casterInstanceId: 'hero', note: 'ultimate' }),
    ])
    expect(beats.map(beat => beat.skill)).toEqual(['tactical', 'ultimate'])
    expect(beats[1].ms).toBeGreaterThan(beats[0].ms)
    // 戦技は、目元の帯が走る音から始まる。
    expect(beats.map(beat => beat.startCues)).toEqual([['cutin', 'skill'], ['ultimate']])
  })

  describe('主人公でない人の技は、画面いっぱいの名乗りにしない。本人の頭の上に、技の名前を出す', () => {
    const foe = actor('e1', { tacticalSkill: { name: '粘液の壁' }, ultimateSkill: { name: '大津波' } } as unknown as Partial<CombatActorDto>)
    const field = state({ allies: [actor('hero', { definitionId: 'hero' }), actor('wisp-1', { definitionId: 'wisp', slotIndex: 1 })], enemies: [foe] })
    const cast = (over: Partial<BattleEventStepDto['event']>, context: Partial<BeatContext> = {}) =>
      buildBeats([step('UseCharacterSkill', over)], { before: field, after: field, ...context })[0]

    it.each(['tactical', 'ultimate'])('敵の %s', (note) => {
      const beat = cast({ casterInstanceId: 'e1', note, skillName: '金棒の構え' })
      expect(beat).toMatchObject({ kind: 'effect', casterId: 'e1', say: '金棒の構え', motion: 'cast', startCues: ['skill'] })
      expect(beat.skill).toBeUndefined()
    })

    it('名前が届かない時は、本人に書いてある技の名前。行動の記録では、note に名前が入っている', () => {
      expect(cast({ casterInstanceId: 'e1', note: 'ultimate' }).say).toBe('大津波')
      expect(cast({ casterInstanceId: 'e1', note: '金棒の構え' }).say).toBe('金棒の構え')
    })

    it('呼んだ仲間の技は、図鑑の名前。引けなければ「戦技」「奥義」', () => {
      const skillName: BeatContext['skillName'] = (id, skill) => id === 'wisp' && skill === 'ultimate' ? '星火爆発' : undefined
      expect(cast({ casterInstanceId: 'wisp-1', note: 'ultimate' }, { skillName }).say).toBe('星火爆発')
      expect(cast({ casterInstanceId: 'wisp-1', note: 'tactical' }, { skillName }).say).toBe('戦技')
      // この返事の中で呼ばれた仲間（前の状態には、まだいない）も、主人公と取り違えない。
      expect(cast({ casterInstanceId: 'wisp-1', note: 'ultimate' }, { before: state() })).toMatchObject({ kind: 'effect', say: '奥義' })
    })

    it('同じ返事の中でも、主人公の技は今までどおり名乗る', () => {
      expect(cast({ casterInstanceId: 'hero', note: 'ultimate' })).toMatchObject({ kind: 'skill', skill: 'ultimate', startCues: ['ultimate'] })
      expect(cast({ casterInstanceId: 'hero', note: 'ultimate' }).say).toBeUndefined()
    })
  })

  it('知らない出来事が混ざっても落ちない', () => {
    expect(() => buildBeats([step('CoverBlockSpent'), step('Discard'), step('BattleEnd', { note: 'victory' })], { before: state(), after: state() })).not.toThrow()
  })
})

describe('buildBeats: レリックが働いた時', () => {
  const block = (note: string | null, amount = 6) => step('GainBlock', { casterInstanceId: 'hero', targetInstanceId: 'hero', amount, note })
  const status = (note: string, targetInstanceId = 'hero') => step('ApplyStatus', { casterInstanceId: 'hero', targetInstanceId, amount: 1, note })

  it('効果の拍に、起こしたレリックが付く。光が飛んで着くまでの間、効果は待つ', () => {
    const { beats, shown } = play(state(), state(), [block('relic:iron_feather'), status('strength;relic:thorn_collar'), block(null)])
    expect(beats.map(beat => beat.relics)).toEqual([['iron_feather'], ['thorn_collar'], undefined])
    expect(beats[0].contactMs).toBeGreaterThan(0)
    expect(beats[0].contactMs).toBeLessThan(beats[0].ms)
    expect(beats[2].contactMs).toBe(0)
    // いくつも続いても、間延びしない。
    expect(beats[0].ms).toBeLessThan(beats[2].ms + 100)
    expect(beats[1].floats[0].text).toBe('攻勢 +1')
    expect(findActor(shown, 'hero')?.blockBase).toBe(12)
  })

  it('同じレリックが全員に起こした事は 1 つの拍。カードやほかのレリックの効果とは混ぜない', () => {
    const { beats } = play(state(), state(), [status('weak', 'e1'), status('weak;relic:a', 'e2'), status('weak;relic:b', 'e1'), status('weak;relic:b', 'e2')])
    expect(beats.map(beat => [beat.relics ?? null, beat.floats.length])).toEqual([[null, 1], [['a'], 1], [['b'], 2]])
  })

  it('攻撃が当たった時に働いたレリックは、その一撃の拍に付く（続けて 2 度起きても 1 つ）', () => {
    const { beats } = play(state(), state(), [
      step('AttackFire', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 3, hitIndex: 0 }),
      step('DealDamage', { casterInstanceId: 'hero', targetInstanceId: 'e1', amount: 3, actualHpLoss: 3, blockedAmount: 0, hitIndex: 0, damageType: 'Attack' }),
      status('poison;relic:claw_earring;OnHit', 'e1'),
      status('weak;relic:claw_earring;OnHit', 'e1'),
    ])
    expect(kinds(beats)).toEqual(['attack'])
    expect(beats[0].relics).toEqual(['claw_earring'])
  })

  it('目に見える変化が無くても（引く・エナジー）、働いたことは伝わる。同じ物が何度も続く時は 1 度だけ', () => {
    const draw = step('Draw', { casterInstanceId: 'hero', amount: 1, note: 'relic:big_bag' })
    const { beats } = play(state(), state(), [step('TurnStart'), draw, draw, step('GainEnergy', { casterInstanceId: 'hero', amount: 1, note: 'relic:lantern' })])
    expect(beats.map(beat => beat.relics ?? null)).toEqual([null, ['big_bag'], ['lantern']])
    expect(beats[1].kind).toBe('quiet')
  })
})

describe('commandBaseline', () => {
  it('手札とエナジーはすぐ最終の物、HP とゲージは前のまま', () => {
    const shown = state({ hand: [card('a'), card('b')], comboGauge: 2 })
    const final = state({ hand: [card('b')], energy: 1, comboGauge: 5, enemies: [actor('e1', { currentHp: 10 }), actor('e2', { slotIndex: 1 })] })
    const baseline = commandBaseline(shown, final)
    expect(baseline).toMatchObject({ energy: 1, comboGauge: 2 })
    expect(baseline.hand).toHaveLength(1)
    expect(findActor(baseline, 'e1')?.currentHp).toBe(40)
  })

  it('終撃が保存した攻撃は、特性が働く拍で現れる', () => {
    const saved = { afterimageStacks: 0, savedByFinisher: true, cards: [], plannedAfterimageIntent: null, isPlannedAfterimageIntentAvailable: false }
    const final = state({ finisherRecord: saved })
    const baseline = commandBaseline(state({ finisherRecord: null }), final)
    expect(baseline.finisherRecord).toBeNull()
    const { beats } = play(baseline, final, [step('CharacterTraitTriggered', { casterInstanceId: 'hero', note: 'afterimage_trail' })])
    expect(applyChanges(baseline, beats[0].changes, final).finisherRecord).toEqual(saved)
  })

  it('ターンの解決の途中の特性では、使っている途中の記録を消さない', () => {
    const saved = { afterimageStacks: 1, savedByFinisher: true, cards: [], plannedAfterimageIntent: null, isPlannedAfterimageIntentAvailable: false }
    const shown = state({ finisherRecord: saved }), final = state({ finisherRecord: null })
    const { beats } = play(shown, final, [step('CharacterTraitTriggered', { casterInstanceId: 'hero', note: 'soul_share' })])
    expect(applyChanges(shown, beats[0].changes, final).finisherRecord).toEqual(saved)
  })
})

describe('parsePhaseNote', () => {
  it('前->後:理由 を読む', () => {
    expect(parsePhaseNote('calm->motion:card')).toBe('motion')
    expect(parsePhaseNote('motion->none')).toBe('none')
    expect(parsePhaseNote('??')).toBeNull()
  })
})
