// 選んでいる人の「行動確認」から、その人の画面を開いて戻る所と、敵の戦技・奥義の表示（サーバーの DTO を流し込む）、見ている人ごとの手元の道具の姿。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーとのやり取り・図鑑・音だけ。
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleStateDto, EnemySkillDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { FOE, themeOf } from '../ui/heroThemes'
import { BattleView } from './BattleView'
import type { BattleGuide } from './guide'
import { actor, card, entryOf, intent, journalOf, participant, response, state, usedCard } from './testBattle'

vi.mock('../../api/battle', () => ({
  autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string) => ({ name, rarity: 1, cardType: 'Attack', cost: 1, description: '', effects: [] })
  const cards = { slash: entry('斬撃'), guard: entry('構え'), slam: entry('体当たり'), wait: entry('様子見') }
  return { useCardCatalog: () => ({ names: { slash: '斬撃', guard: '構え', slam: '体当たり', wait: '様子見' }, catalog: cards }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
})
vi.mock('../../hooks/useRelicCatalog', () => ({ useRelicCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useCharacterCatalog', () => {
  const skill = (id: string, name: string, comboGaugeCost: number) => ({ id, name, energyCost: 0, comboGaugeCost, oncePerTurn: true, description: `${name}の説明。`, requiresCardsInHand: false })
  const catalog = { default: { id: 'default', name: 'セラ', maxHp: 70, startingGold: 0, potionSlotCount: 3, heightTier: 5, skills: [skill('tactical', '瞬歩', 3), skill('ultimate', '残光乱舞', 6)] } }
  return { useCharacterCatalog: () => ({ names: { default: 'セラ' }, catalog }) }
})
vi.mock('../../hooks/useEnemyCatalog', () => {
  const deck = [{ cardId: 'slam', count: 3, upgraded: false, priority: 0 }, { cardId: 'wait', count: 1, upgraded: false, priority: 0 }]
  const catalog = { slime: { id: 'slime', name: 'スライム', imageId: 'slime_green_s', deck }, bat: { id: 'bat', name: 'コウモリ', imageId: 'slime_green_s', deck: [] } }
  return { useEnemyCatalog: () => ({ names: {}, catalog }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: 'off', flashesEnabled: false, screenShakeEnabled: false }),
}))
vi.mock('../ui/kvHooks', async original => {
  const sound = { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() }
  return { ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => sound }
})
const mocked = vi.mocked(api)

const SNAPSHOT = { run: { characterId: 'default', deck: [], relics: [] } } as unknown as RunSnapshotDto
const SKILLS = {
  gauge: 2, gaugeMax: 10,
  tacticalSkill: { name: '粘液の壁', description: '自身に[N:6]ブロック。', triggerKind: 'gauge', triggerText: 'ゲージ5で使用', gaugeCost: 5, periodTurns: null, firstTurn: null, effects: [], planned: false, ready: false, nextTurn: null, turnsRemaining: null } as EnemySkillDto,
  ultimateSkill: { name: '大津波', description: '敵全体に[N:12]アタック。', triggerKind: 'turnCycle', triggerText: '3ターンごとに使用', gaugeCost: null, periodTurns: 3, firstTurn: 3, effects: [], planned: false, ready: false, nextTurn: 3, turnsRemaining: 1 } as EnemySkillDto,
}
/** 2 ターン目。敵は 2 体で、狙っているのは 1 体目（スライム）。foeSkills = 1 体目に流し込む戦技・奥義（null は両方 null）。 */
function battle(over: Partial<BattleStateDto> = {}, foeSkills?: typeof SKILLS | null): BattleStateDto {
  const base = state({
    turn: 2, actionRevision: 7, comboGauge: 4,
    enemies: [actor('e1', { definitionId: 'slime', currentHp: 12, statuses: { weak: 2 }, ...(foeSkills === undefined ? {} : foeSkills ?? { gauge: null, gaugeMax: null, tacticalSkill: null, ultimateSkill: null }) }), actor('e2', { definitionId: 'bat', slotIndex: 1 })],
    hand: [card('h1', { cardDefinitionId: 'slash' })], drawPile: [card('d1', { cardDefinitionId: 'slash' }), card('d2', { cardDefinitionId: 'guard' })],
    discardPile: [card('x1', { cardDefinitionId: 'guard' })], ...over,
  })
  return {
    ...base, participants: [participant(base, { characterId: 'default' })],
    enemyParticipants: [
      { participantId: 'enemy:e1', actorInstanceId: 'e1', energy: 1, handCount: 2, drawPileCount: 3, discardPileCount: 0, exhaustPileCount: 0, energyPerTurn: 1, drawPerTurn: 1 },
      { participantId: 'enemy:e2', actorInstanceId: 'e2', energy: 1, handCount: 1, drawPileCount: 1, discardPileCount: 0, exhaustPileCount: 0 },
    ],
  }
}
function withAlly(cpu = true) {
  const live = battle({ allies: [actor('hero'), actor('friend', { slotIndex: 1, definitionId: cpu ? 'wisp' : 'hero' })], targetAllyIndex: 1 })
  const partner = participant(live, {
    participantId: 'p2', actorInstanceId: 'friend', ownerPlayerSlot: cpu ? null : 1, controllerKind: cpu ? 'Cpu' : 'Human',
    hand: [card('f1', { cardDefinitionId: 'guard' }), card('f2', { cardDefinitionId: 'slash' })], energy: 2, comboGauge: 6,
    characterId: cpu ? '' : 'default', targetEnemyIndex: 1, targetAllyIndex: 1,
  })
  return { ...live, participants: [{ ...live.participants![0], targetAllyIndex: 1 }, partner] }
}

function enemyTurn() {
  const frame = (ids: string[]) => {
    const live = battle({}, SKILLS)
    const foe = participant(live, {
      actorInstanceId: 'e1', participantId: 'enemy:e1', controllerKind: 'Cpu', ownerPlayerSlot: null,
      hand: ids.map(id => card(id, { cardDefinitionId: 'slam' })), energy: ids.length, energyPerTurn: 2, comboGauge: 2,
    })
    return { ...live, participants: [...live.participants!, foe] }
  }
  const play = (sequence: number, before: string[], after: string[]) => entryOf(sequence, {
    participantId: 'enemy:e1', actorInstanceId: 'e1', turn: 2, stateBefore: frame(before), stateAfter: frame(after),
    card: usedCard('slam', '体当たり', { cardInstanceId: before[0] }),
  })
  return journalOf([play(2, ['y'], []), play(1, ['x', 'y'], ['y'])])
}

const hand = () => all('.kv-hand__slot').map(slot => slot.dataset.instanceId)
const targets = () => all('.kv-actor[data-target]').map(node => node.dataset.actorId)
const status = () => all('.kv-take__now')[0].textContent
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const checks = () => screen.queryAllByRole('button', { name: /の行動確認$/ }).map(button => button.getAttribute('aria-label'))
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
/** サーバーへ送った命令の数（読むだけの物は数えない）。 */
const sent = () => Object.entries(mocked).reduce((sum, [name, fn]) => sum + (vi.isMockFunction(fn) && !/^getBattle/.test(name) ? fn.mock.calls.length : 0), 0)

async function open({ current = battle(), guide }: { current?: BattleStateDto; guide?: BattleGuide } = {}) {
  mocked.getBattle.mockResolvedValue(current)
  mocked.getBattleReplay.mockResolvedValue(journalOf([]))
  render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} guide={guide} /></div>
    </TooltipHost>,
  )
  await pass(3000)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  window.innerWidth = 1280
  window.innerHeight = 720
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it.each([0, 3])('軽業のカードがあっても、ゲージの欄に「軽業 %d」は出さない（説明のポップとカードのコストで見る）', async guards => {
  await open({ current: battle({
    allies: [actor('hero', { justGuardCount: guards })],
    drawPile: [card('d1', { cardDefinitionId: 'slash', keigyo: true })],
  }) })
  expect(all('.kv-gauge__head')).toHaveLength(1)
  expect(all('.kv-gauge')[0].textContent).not.toContain('軽業')
})

describe('「行動確認」のボタン', () => {
  it('操作中の主人公には出ず、選択中の敵にだけ出る', async () => {
    await open()
    expect(checks()).toEqual(['スライムの行動確認'])
    expect(all('.kv-actor[data-actor-id="e2"] .kv-actor__check')).toHaveLength(0)
  })

  it('狙う敵を替えると、その敵へ移る', async () => {
    await open()
    mocked.setBattleTarget.mockResolvedValue(battle({ targetEnemyIndex: 1 }))
    fireEvent.click(all('.kv-actor[data-actor-id="e2"] .kv-actor__hit')[0])
    await pass(50)
    expect(checks()).toEqual(['コウモリの行動確認'])
  })

  it('練習の戦闘と、記録の窓を開いている間は、出さない', async () => {
    await open({ guide: { allow: () => true, onIdle: () => {}, onSettled: () => {} } as unknown as BattleGuide })
    expect(checks()).toEqual([])
    cleanup()
    await open()
    press('LOG（行動の記録）')
    await pass(50)
    expect(checks()).toEqual([])
  })
})

describe('行動確認は戦場ごと切り替わる', () => {
  it.each([true, false])('CPU 召喚と別の席の主人公。行動がなければ今の手札で静止し、操作できない（CPU=%s）', async cpu => {
    await open({ current: withAlly(cpu) })
    expect(all('[data-actor-id="hero"] .kv-actor__check')).toHaveLength(0)
    const selected = targets()
    fireEvent.click(all('[data-actor-id="friend"] .kv-actor__check')[0])
    await pass(20)
    expect(mocked.getBattleReplay).toHaveBeenCalledWith('player', { participantId: 'p2', actorInstanceId: 'friend', turn: 2 })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(status()).toContain('行動なし')
    expect(screen.getByRole('button', { name: '再生' }).hasAttribute('disabled')).toBe(true)
    expect(hand()).toEqual(['f1', 'f2'])
    expect(targets()).toContain('e2')
    expect(screen.getByLabelText('エナジー 2/3')).toBeTruthy()
    // ゲージとバックパックは、主人公の物。戦技・奥義を持たない仲間の画面には出さない。
    if (cpu) expect(all('.kv-gauge, .kv-packrow')).toHaveLength(0)
    else expect(screen.getByRole('meter', { name: 'ゲージ' }).getAttribute('aria-valuenow')).toBe('6')
    expect(all('.kv-turnbox, .kv-auto, .kv-ready, .kv-gauge__trace')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: '全員 READY' })).toBeNull()
    for (const element of all('.kv-hand__slot, .kv-skill, .kv-seat, .kv-actor__hit, .kv-packrow__bag')) fireEvent.click(element)
    for (const key of ['1', 'e', 'a', 'q', 'w']) fireEvent.keyDown(document.body, { key })
    await pass(500)
    expect(sent()).toBe(0)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    await pass(50)
    expect(all('.kv-battle')[0].dataset.turn).toBe('mine')
    expect(hand()).toEqual(['h1'])
    expect(targets()).toEqual(selected)
    mocked.playCard.mockResolvedValue(response(battle({ hand: [] })))
    fireEvent.keyDown(document.body, { key: '1' })
    await pass(50)
    expect(mocked.playCard).toHaveBeenCalledTimes(1)
  })

  it('敵の行動前の手札から 1 手送り・戻し・停止・通し再生。途中の解除後も手札は元のまま', async () => {
    await open()
    mocked.getBattleReplay.mockResolvedValue(enemyTurn())
    press('スライムの行動確認')
    await pass(10)
    expect(all('.kv-take__who')[0].textContent).toContain('スライムの画面')
    expect(hand()).toEqual(['x', 'y'])
    expect(screen.getByLabelText('エナジー 2/2')).toBeTruthy()
    press('山札 2枚')
    expect(screen.getByRole('dialog', { name: '山札' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await pass(50)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(hand()).toEqual(['x', 'y'])
    press('ひとつ後')
    await pass(3000)
    expect(hand()).toEqual(['y'])
    expect(status()).toContain('1/2')
    press('ひとつ前')
    expect(hand()).toEqual(['x', 'y'])
    press('再生')
    await pass(10)
    expect(hand()).toEqual(['y'])
    press('一時停止')
    await pass(2000)
    expect(hand()).toEqual(['x', 'y'])
    press('再生')
    await pass(5000)
    expect(hand()).toEqual([])
    expect(status()).toContain('再生終了')
    press('最初から')
    expect(hand()).toEqual(['x', 'y'])
    press('再生')
    await pass(20)
    press('解除')
    await pass(5000)
    expect(hand()).toEqual(['h1'])
    expect(targets()).toEqual(['e1'])
    expect(sent()).toBe(0)
    press('LOG（行動の記録）')
    expect(screen.getByRole('dialog', { name: /行動の記録/ })).toBeTruthy()
    await pass(100)
  })

  it('召喚元の記録を飛ばし、呼んだ仲間の最初の手札からその人の手順を再生する', async () => {
    const first = withAlly()
    const last = withAlly()
    last.participants[1].hand = [last.participants[1].hand[1]]
    await open({ current: last })
    mocked.getBattleReplay.mockResolvedValue(journalOf([
      entryOf(1, { turn: 2, viewKind: 'externalEffect', card: null, stateBefore: battle(), stateAfter: first }),
      entryOf(2, { turn: 2, actorInstanceId: 'friend', participantId: 'p2', card: usedCard('guard', '構え', { cardInstanceId: 'f1' }), stateBefore: first, stateAfter: last }),
      entryOf(3, { turn: 2, actorInstanceId: 'friend', participantId: 'p2', viewKind: 'feedState', kind: 'ready', card: null }),
    ]))
    fireEvent.click(all('[data-actor-id="friend"] .kv-actor__check')[0])
    await pass(50)
    expect(status()).toContain('0/1')
    expect(hand()).toEqual(['f1', 'f2'])
    const angles = all('.kv-hand__card').map(node => Number(/rotate\(([-.\d]+)deg/.exec(node.style.transform)?.[1]))
    expect(angles[0]).toBeLessThan(0)
    expect(angles[1]).toBeGreaterThan(0)
    press('再生')
    await pass(3000)
    expect(hand()).toEqual(['f2'])
    press('解除')
    expect(hand()).toEqual(['h1'])
    expect(sent()).toBe(0)
  })

  it('別の主人公の対象変更とバックパックの操作も、実戦を変えずに 1 手ずつ映す', async () => {
    const first = withAlly(false)
    const middle = withAlly(false)
    const last = withAlly(false)
    first.participants[1].targetEnemyIndex = 0
    last.participants[1].hand.push(card('packed', { cardDefinitionId: 'guard' }))
    const who = { turn: 2, actorInstanceId: 'friend', participantId: 'p2', card: null }
    await open({ current: last })
    mocked.getBattleReplay.mockResolvedValue(journalOf([
      entryOf(2, { ...who, kind: 'backpack', stateBefore: middle, stateAfter: last }),
      entryOf(1, { ...who, kind: 'setTarget', stateBefore: first, stateAfter: middle }),
    ]))
    fireEvent.click(all('[data-actor-id="friend"] .kv-actor__check')[0])
    await pass(50)
    expect(status()).toContain('対象変更')
    expect(targets()).toContain('e1')
    press('ひとつ後')
    await pass(500)
    expect(targets()).toContain('e2')
    expect(status()).toContain('バックパック')
    press('ひとつ後')
    await pass(500)
    expect(hand()).toEqual(['f1', 'f2', 'packed'])
    press('解除')
    expect(targets()).toContain('e1')
    expect(sent()).toBe(0)
  })

  it('行動のない敵では枚数だけを出し、自分の手札や山札を見せない。読込失敗時は再試行できる', async () => {
    await open()
    mocked.getBattleReplay.mockRejectedValueOnce(new Error('offline'))
    press('スライムの行動確認')
    await pass(10)
    expect(status()).toContain('読み込み失敗')
    press('もう一度')
    await pass(10)
    expect(hand()).toEqual([])
    expect(status()).toContain('手札 2 枚（枚数のみ）')
    press('山札 3枚')
    expect(screen.queryByRole('dialog')).toBeNull()
    press('スライムの行動確認を解除')
    expect(hand()).toEqual(['h1'])
  })

  it('解除前の返事が遅れても次の画面に混ざらない', async () => {
    await open({ current: withAlly() })
    let arrive!: (value: ReturnType<typeof enemyTurn>) => void
    const later = new Promise<ReturnType<typeof enemyTurn>>(resolve => { arrive = resolve })
    mocked.getBattleReplay.mockReturnValueOnce(later)
    press('スライムの行動確認')
    press('解除')
    fireEvent.click(all('[data-actor-id="friend"] .kv-actor__check')[0])
    arrive(enemyTurn())
    await pass(50)
    expect(hand()).toEqual(['f1', 'f2'])
    expect(status()).toContain('行動なし')
  })
})

describe('敵の戦技・奥義', () => {
  const PLANNED = {
    ...SKILLS, gauge: 0,
    tacticalSkill: { ...SKILLS.tacticalSkill, planned: true },
    ultimateSkill: { ...SKILLS.ultimateSkill, planned: true, ready: true, nextTurn: 3, turnsRemaining: 0 },
  }

  it('戦場の頭上には出さない（届いていても、このターンに使う予約があっても）。「行動確認」のボタンだけが出る', async () => {
    for (const current of [battle({}, undefined), battle({}, null), battle({}, SKILLS), battle({ turn: 3 }, PLANNED)]) {
      await open({ current })
      expect(all('.kv-checkboard')).toHaveLength(0)
      expect(all('.kv-actor[data-actor-id="e1"] .kv-actor__top > *').map(node => node.className)).toEqual(['kv-btn kv-btn--small kv-actor__check'])
      expect(checks()).toEqual(['スライムの行動確認'])
      cleanup()
    }
  })

  it('その敵の画面を見ている間だけ、名前と、ゲージ・次のターンを一覧で出す（頭上ではない）。解除で消える', async () => {
    await open({ current: battle({}, SKILLS) })
    press('スライムの行動確認')
    await pass(50)
    const rows = all('.kv-checkboard .kv-checkrow')
    expect(all('.kv-checkboard__head')[0].textContent).toBe('ゲージ 2/10')
    expect(rows.map(row => [row.dataset.skill, row.getAttribute('aria-label'), row.dataset.tone, row.textContent])).toEqual([
      ['tactical', '戦技「粘液の壁」 ゲージ 2/5', 'wait', '戦技粘液の壁ゲージ 2/5'], ['ultimate', '奥義「大津波」 あと1ターン', 'wait', '奥義大津波3ターンに1度あと1ターン'],
    ])
    expect(all('.kv-actor .kv-checkrow')).toHaveLength(0)
    // READY と AUTO の場所に出す（見ている間は、どちらも出ない）。
    expect(all('.kv-turnbox, .kv-auto, .kv-ready')).toHaveLength(0)
    press('スライムの行動確認を解除')
    expect(all('.kv-checkboard')).toHaveLength(0)
  })

  it('planned（このターン予約済み）は「このターン」と強調し、印を付ける', async () => {
    await open({ current: battle({ turn: 3 }, PLANNED) })
    press('スライムの行動確認')
    await pass(50)
    expect(all('.kv-checkrow').map(row => [row.getAttribute('aria-label'), row.dataset.tone, row.textContent])).toEqual([
      ['戦技「粘液の壁」 このターン', 'now', '戦技粘液の壁ゲージ5このターン'],
      ['奥義「大津波」 このターン', 'now', '奥義大津波3ターンに1度このターン'],
    ])
    expect(all('.kv-skill')[0].textContent).toContain('粘液の壁')
  })

  it('ゲージ型も周期型も、左下に同じ札で出る。周期型の要るゲージは 0。押しても使わない。戦技・奥義を持たない敵には、一覧もゲージも出さない', async () => {
    await open({ current: battle({}, SKILLS) })
    press('スライムの行動確認')
    await pass(50)
    expect(screen.getByLabelText('奥義「大津波」 あと1ターン')).toBeTruthy()
    const plates = all('.kv-skill')
    expect(plates.map(plate => [plate.dataset.skill, plate.getAttribute('aria-label'), plate.querySelector('.kv-skill__cost .kv-digits')?.getAttribute('aria-label'), plate.getAttribute('aria-disabled')])).toEqual([
      ['tactical', '戦技「粘液の壁」 ゲージ5 ゲージ不足 2/5', '5', 'true'],
      ['ultimate', '奥義「大津波」 ゲージ0 あと1ターン', '0', 'true'],
    ])
    // 周期型は、あと何ターンかを、種類の横に添える。
    expect(plates[1].querySelector('small')?.textContent).toBe('奥義あと1ターン')
    expect(screen.getByRole('meter', { name: 'ゲージ' }).getAttribute('aria-valuenow')).toBe('2')
    // ゲージの目盛りの印は、ゲージ型の分だけ（周期型は、ゲージを使わない）。
    expect(all('.kv-gauge__bar i[data-mark]').map(tick => tick.dataset.mark)).toEqual(['tactical'])
    press(/^戦技「粘液の壁」 ゲージ5/)
    press(/^奥義「大津波」 ゲージ0/)
    expect(sent()).toBe(0)
    cleanup()
    // 周期型だけの敵: 札は出るが、ゲージは出さない。このターンに使う時は「このターン」。
    await open({ current: battle({ turn: 3 }, { ...SKILLS, tacticalSkill: null as never, ultimateSkill: { ...SKILLS.ultimateSkill, planned: true, ready: true, turnsRemaining: 0 } }) })
    press('スライムの行動確認')
    await pass(50)
    expect(all('.kv-skill').map(plate => [plate.getAttribute('aria-label'), plate.dataset.due, plate.querySelector('.kv-skill__cost .kv-digits')?.getAttribute('aria-label')])).toEqual([['奥義「大津波」 ゲージ0 このターン', 'true', '0']])
    expect(all('.kv-gauge')).toHaveLength(0)
    press(/^奥義「大津波」 ゲージ0/)
    expect(sent()).toBe(0)
    cleanup()
    await open({ current: battle({ targetEnemyIndex: 1 }, SKILLS) })
    press('コウモリの行動確認')
    await pass(50)
    expect(all('.kv-checkboard, .kv-skill, .kv-gauge')).toHaveLength(0)
    expect(screen.getByLabelText('エナジー 1/0')).toBeTruthy()
  })
})

describe('状態の印が入りきらない時の「etc…」', () => {
  const MANY = { weak: 2, vulnerable: 1, strength: 3, dexterity: 1, poison: 4, regen: 2, thorns: 1, barrier: 1, burn: 2, freeze: 1, bleed: 3, stun: 1, focus: 2, haste: 1 }
  const withMany = () => {
    const current = battle()
    current.enemies[0] = { ...current.enemies[0], statuses: MANY }
    return current
  }
  const chips = (id: string) => all(`.kv-actor[data-actor-id="${id}"] .kv-actor__buffs > .kv-status:not(.kv-status--more)`)
  const more = (id: string) => all(`.kv-actor[data-actor-id="${id}"] .kv-status--more`)

  it('入る間は、全部の印を出す（「etc…」は出ない）', async () => {
    await open()
    expect(chips('e1')).toHaveLength(1)
    expect(more('e1')).toHaveLength(0)
  })

  it('入りきらない時は、右の端が「etc…」。押すと、全部の一覧（名前・数・説明）が開く。相手の選択や行動確認は起きない。閉じられる', async () => {
    await open({ current: withMany() })
    const total = chips('e1').length + Number(/ほか(\d+)個/.exec(more('e1')[0].getAttribute('aria-label') ?? '')?.[1] ?? 0)
    expect(more('e1')).toHaveLength(1)
    expect(more('e1')[0].textContent).toBe('etc…')
    expect(total).toBeGreaterThan(chips('e1').length)
    // 「etc…」は、並びのいちばん右。
    expect(all('.kv-actor[data-actor-id="e1"] .kv-actor__buffs')[0].lastElementChild).toBe(more('e1')[0])
    const targetsBefore = targets()
    fireEvent.click(more('e1')[0])
    const box = screen.getByRole('dialog', { name: 'スライムの状態' })
    const rows = [...box.querySelectorAll('li')]
    expect(rows).toHaveLength(total)
    for (const row of rows) {
      expect(row.querySelector('b')?.textContent).toBeTruthy()
      expect(row.querySelector('.kv-statuslist__num')?.textContent).toMatch(/^\d+$/)
      expect(row.querySelector('p')).toBeTruthy()
    }
    expect(rows.map(row => row.querySelector('.kv-statuslist__num')?.textContent)).toContain('4')
    // 説明の中の用語の印（[S:…] など）は、読める字にして出す（生の印を残さない）。
    expect(box.textContent).not.toMatch(/\[[A-Z]+:/)
    expect(targets()).toEqual(targetsBefore)
    expect(sent()).toBe(0)
    expect(all('.kv-battle')[0].dataset.take).toBeUndefined()
    // 開いている間は、キーで札を使わない。
    fireEvent.keyDown(window, { key: '1' })
    expect(sent()).toBe(0)
    fireEvent.click(within(box).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(checks()).toEqual(['スライムの行動確認'])
  })

  it('行動確認で見ている間も、一覧を開ける', async () => {
    await open({ current: withMany() })
    press('スライムの行動確認')
    await pass(50)
    fireEvent.click(more('e1')[0])
    expect(screen.getByRole('dialog', { name: 'スライムの状態' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('頭上の予告は 1 行', () => {
  const css = readFileSync('src/v2/styles/battle.css', 'utf8').replaceAll('\r\n', '\n')
  const rule = (selector: string) => css.split('\n').find(line => line.startsWith(`${selector} {`)) ?? ''

  it('予告は、1 つの行の入れ物に並ぶ。入れ物は折り返さず、字の間を詰める変数を使う', async () => {
    const current = battle()
    // 単体・ランダム・全体のアタックを、同時に予告している敵。
    current.enemies[0] = { ...current.enemies[0], intent: { ...intent(18), attackRandom: 9, attackRandomHits: 2, attackAll: 5, attackAllHits: 1 } }
    await open({ current })
    expect(all('.kv-actor[data-actor-id="e1"] .kv-intent__line').map(line => line.dataset.scope)).toEqual(['single', 'random', 'all'])
    expect(all('.kv-actor[data-actor-id="e1"] .kv-intent__line').every(line => line.parentElement?.parentElement?.classList.contains('kv-actor__plans'))).toBe(true)
    const rows = all('.kv-actor[data-actor-id="e1"] .kv-actor__plans')
    expect(rows).toHaveLength(1)
    expect(rows[0].children.length).toBeGreaterThan(0)
    expect([...rows[0].children].every(node => node.classList.contains('kv-intent'))).toBe(true)
    expect(Number(rows[0].dataset.room)).toBeGreaterThanOrEqual(64)
    expect(rule('.kv-actor__plans')).toContain('white-space: nowrap')
    expect(rule('.kv-actor__plans')).toContain('--kv-squeeze')
    expect(rule('.kv-actor__plans')).toContain('--kv-plan-scale')
    expect(rule('.kv-actor__plans')).not.toContain('wrap-reverse')
    // 1 つの予告の中の、アタックの種類（単体・全体・ランダム）も、横に並べる（前は、縦に積んでいた）。
    expect(rule('.kv-intent')).toContain('display: flex')
    expect(rule('.kv-intent')).not.toContain('grid')
    expect(rule('.kv-intent__line small')).toContain('letter-spacing')
  })
})

describe('手元の道具は、見ている人の物', () => {
  const kit = () => document.documentElement.dataset.kvHero
  const look = () => all('.kv-battle')[0].dataset.desk
  /** 別の席の主人公（転相拳士シオン）と一緒の戦闘。 */
  const withShion = () => {
    const live = withAlly(false)
    live.participants[1].characterId = 'striker_shion'
    return live
  }

  it('敵: 敵向けの姿（エナジーの器・窓の枠と色）に替わり、バックパックを出さない。解除で、自分の姿・手札・選択へ戻る', async () => {
    await open({ current: battle({}, SKILLS) })
    const mine = kit()
    const selected = targets()
    expect(look()).toBeUndefined()
    expect(all('.kv-packrow')).toHaveLength(1)
    press('スライムの行動確認')
    await pass(50)
    expect([kit(), look(), all('.kv-battle')[0].dataset.take, all('.kv-take')[0].dataset.desk]).toEqual(['foe', 'foe', 'enemy', 'foe'])
    expect(document.documentElement.style.getPropertyValue('--kv-ground')).toBe(FOE.kit.night[1])
    expect(screen.getByLabelText('エナジー 1/1')).toBeTruthy()
    expect(all('.kv-packrow')).toHaveLength(0)
    fireEvent.keyDown(window, { key: 'Escape' })
    await pass(50)
    expect([kit(), look()]).toEqual([mine, undefined])
    expect(document.documentElement.style.getPropertyValue('--kv-ground')).not.toBe(FOE.kit.night[1])
    expect(all('.kv-packrow')).toHaveLength(1)
    expect(hand()).toEqual(['h1'])
    expect(targets()).toEqual(selected)
    expect(screen.getByLabelText('エナジー 3/3')).toBeTruthy()
  })

  it('味方にした敵（召喚ユニットの図鑑にいない味方）: 味方の側でも敵向けの姿。主人公の持ち物・ゲージは出さない', async () => {
    await open({ current: withAlly() })
    fireEvent.click(all('[data-actor-id="friend"] .kv-actor__check')[0])
    await pass(20)
    expect([kit(), look(), all('.kv-battle')[0].dataset.take, all('.kv-take')[0].dataset.desk]).toEqual(['foe', 'foe', 'ally', 'foe'])
    expect(hand()).toEqual(['f1', 'f2'])
    expect(screen.getByLabelText('エナジー 2/3')).toBeTruthy()
    expect(all('.kv-packrow, .kv-gauge, .kv-skill, .kv-checkboard')).toHaveLength(0)
    press('解除')
    expect(look()).toBeUndefined()
    expect(kit()).not.toBe('foe')
  })

  it('ほかの主人公: 右下の一覧は、敵と同じ形で、その人のゲージと戦技・奥義', async () => {
    await open({ current: withAlly(false) })
    fireEvent.click(all('[data-actor-id="friend"] .kv-actor__check')[0])
    await pass(20)
    expect(all('.kv-checkboard__head')[0].textContent).toBe('ゲージ 6/10')
    expect(all('.kv-checkrow').map(row => [row.dataset.skill, row.dataset.tone, row.getAttribute('aria-label')])).toEqual([
      ['tactical', 'now', '戦技「瞬歩」 ゲージ 3/3'], ['ultimate', 'now', '奥義「残光乱舞」 ゲージ 6/6'],
    ])
    press('解除')
    expect(all('.kv-checkboard')).toHaveLength(0)
  })

  it('ほかの主人公: その人の姿・エナジー・ゲージ・持ち物。敵へ切り替えると敵向けに替わり、解除で自分の姿へ戻る', async () => {
    await open({ current: withShion() })
    const mine = kit()
    fireEvent.click(all('[data-actor-id="friend"] .kv-actor__check')[0])
    await pass(20)
    expect([kit(), look(), all('.kv-take')[0].dataset.desk]).toEqual(['striker_shion', 'hero', 'hero'])
    expect(document.documentElement.style.getPropertyValue('--kv-ground')).toBe(themeOf('striker_shion').kit.night[1])
    expect(screen.getByLabelText('エナジー 2/3')).toBeTruthy()
    expect(screen.getByRole('meter', { name: 'ゲージ' }).getAttribute('aria-valuenow')).toBe('6')
    expect(all('.kv-packrow')).toHaveLength(1)
    // このキャラの戦技・奥義は、図鑑（差し替え）に無いので、一覧も無い。
    expect(all('.kv-checkboard')).toHaveLength(0)
    press('解除')
    expect([kit(), look()]).toEqual([mine, undefined])
    press('スライムの行動確認')
    await pass(50)
    expect([kit(), look()]).toEqual(['foe', 'foe'])
    press('スライムの行動確認を解除')
    expect([kit(), look()]).toEqual([mine, undefined])
  })
})
