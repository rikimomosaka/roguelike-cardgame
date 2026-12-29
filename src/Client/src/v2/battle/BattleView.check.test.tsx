// 選んでいる人の「行動確認」から、その人の画面を開いて戻る所と、敵の戦技・奥義の表示（サーバーの DTO を流し込む）。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーとのやり取り・図鑑・音だけ。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleReplayEntryDto, BattleStateDto, EnemySkillDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import type { BattleGuide } from './guide'
import { actor, card, entryOf, journalOf, participant, response, state, usedCard } from './testBattle'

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
const RECORDS: Record<string, readonly BattleReplayEntryDto[]> = {
  'p1:1': [entryOf(1, { card: usedCard('slash', '斬撃', { description: '敵単体に[N:6]アタック。' }) })],
  'enemy:e1:1': [entryOf(3, { participantId: 'enemy:e1', actorInstanceId: 'e1', card: usedCard('slam', '体当たり') })],
}

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const checks = () => screen.queryAllByRole('button', { name: /の行動確認$/ }).map(button => button.getAttribute('aria-label'))
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const sheet = () => screen.getByRole('dialog', { name: '行動確認' })
const tabs = () => within(sheet()).getAllByRole('tab').map(tab => tab.textContent)
const rows = () => all('.kv-check .kv-record__rows > section').map(row => `${row.querySelector('h3')?.textContent}: ${[...row.querySelectorAll('.kv-rec__chip')].map(chip => chip.textContent).join('、') || row.querySelector('.kv-rec__when')?.textContent}`)
/** サーバーへ送った命令の数（読むだけの物は数えない）。 */
const sent = () => Object.entries(mocked).reduce((sum, [name, fn]) => sum + (vi.isMockFunction(fn) && !/^getBattle/.test(name) ? fn.mock.calls.length : 0), 0)

async function open({ current = battle(), guide }: { current?: BattleStateDto; guide?: BattleGuide } = {}) {
  mocked.getBattle.mockResolvedValue(current)
  mocked.getBattleReplay.mockImplementation((_, { participantId, turn } = {}) => Promise.resolve(journalOf([...RECORDS[`${participantId}:${turn}`] ?? []])))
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

describe('「行動確認」のボタン', () => {
  it('選んでいる敵と、選んでいる味方にだけ出る。選んでいない敵には出ない', async () => {
    await open()
    expect(checks()).toEqual(['セラの行動確認', 'スライムの行動確認'])
    expect(all('.kv-actor[data-actor-id="e2"] .kv-actor__check')).toHaveLength(0)
  })

  it('狙う敵を替えると、その敵へ移る', async () => {
    await open()
    mocked.setBattleTarget.mockResolvedValue(battle({ targetEnemyIndex: 1 }))
    fireEvent.click(all('.kv-actor[data-actor-id="e2"] .kv-actor__hit')[0])
    await pass(50)
    expect(checks()).toEqual(['セラの行動確認', 'コウモリの行動確認'])
  })

  it('練習の戦闘と、記録の窓を開いている間は、出さない', async () => {
    await open({ guide: { allow: () => true, onIdle: () => {}, onSettled: () => {} } as unknown as BattleGuide })
    expect(checks()).toEqual([])
    cleanup()
    await open()
    press('行動の記録')
    await pass(50)
    expect(checks()).toEqual([])
  })
})

describe('味方の行動確認', () => {
  it('名前・HP・ゲージと戦技・奥義、手札・山札・捨札・除外の中身が見られる', async () => {
    await open()
    press('セラの行動確認')
    await pass(50)
    const profile = within(sheet()).getByLabelText('今の様子')
    expect(profile.textContent).toContain('セラ')
    expect(within(profile).getByRole('meter', { name: 'HP' }).getAttribute('aria-valuenow')).toBe('40')
    expect(within(profile).getByRole('meter', { name: 'ゲージ' }).getAttribute('aria-valuenow')).toBe('4')
    const skills = all('.kv-check__skill').map(row => [row.dataset.skill, row.dataset.due ?? 'no', row.textContent])
    expect(skills[0].slice(0, 2)).toEqual(['tactical', 'true'])
    expect(skills[0][2]).toContain('瞬歩')
    expect(skills[0][2]).toContain('ゲージ 3/3')
    expect(skills[1].slice(0, 2)).toEqual(['ultimate', 'no'])
    expect(skills[1][2]).toContain('ゲージ 4/6')
    expect(tabs()).toEqual(['手札 1', '山札 2', '捨札 1', '除外 0', '行動履歴'])
    expect(all('.kv-check__shelf .kv-cardslot')).toHaveLength(1)
    fireEvent.click(within(sheet()).getByRole('tab', { name: /^山札/ }))
    expect(all('.kv-check__shelf .kv-cardslot')).toHaveLength(2)
    expect(sheet().textContent).toContain('引く順番は分かりません')
    fireEvent.click(within(sheet()).getByRole('tab', { name: /^除外/ }))
    expect(sheet().textContent).toContain('除外されたカードはありません。')
  })

  it('行動履歴は、行動の記録と同じ並び。選ぶと中身が出て、「戦場で見直す」で行動の記録へ移る', async () => {
    await open()
    press('セラの行動確認')
    fireEvent.click(within(sheet()).getByRole('tab', { name: '行動履歴' }))
    await pass(50)
    expect(rows()).toEqual(['ターン2: 行動なし', 'ターン1: 斬撃'])
    fireEvent.click(within(sheet()).getByRole('button', { name: '斬撃' }))
    expect(all('.kv-check .kv-rec__detail')[0].textContent).toContain('敵単体に6アタック。')
    press('戦場で見直す')
    await pass(50)
    expect(screen.queryByRole('dialog', { name: '行動確認' })).toBeNull()
    expect(screen.getByRole('dialog', { name: '行動の記録' })).toBeTruthy()
    expect(all('.kv-record--log .kv-rec__chip').map(chip => chip.textContent)).toEqual(['斬撃'])
  })

  it('見ている間は何も送らず、キーも効かない。閉じると、選んでいる相手も戦いもそのままで、続けて操作できる', async () => {
    await open()
    const before = sent()
    press('セラの行動確認')
    await pass(50)
    for (const key of ['1', 'e', 'a', 'q', 'w']) fireEvent.keyDown(document.body, { key })
    await pass(500)
    expect(sent()).toBe(before)
    fireEvent.keyDown(window, { key: 'Escape' })
    await pass(50)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(all('.kv-battle')[0].dataset.turn).toBe('mine')
    expect(all('.kv-actor[data-actor-id="e1"]')[0].dataset.target).toBe('true')
    expect(checks()).toEqual(['セラの行動確認', 'スライムの行動確認'])
    mocked.playCard.mockResolvedValue(response(battle({ hand: [] })))
    fireEvent.keyDown(document.body, { key: '1' })
    await pass(50)
    expect(mocked.playCard).toHaveBeenCalledTimes(1)
  })
})

describe('敵の行動確認', () => {
  it('今の様子と、枚数、図鑑と同じ行動デッキ、これまでの行動が見られる（手札と山札の中身は出さない）', async () => {
    await open()
    press('スライムの行動確認')
    await pass(50)
    const profile = within(sheet()).getByLabelText('今の様子')
    expect(profile.textContent).toContain('スライム')
    expect(within(profile).getByRole('meter', { name: 'HP' }).getAttribute('aria-valuenow')).toBe('12')
    // 数字はドット絵の数字で出る（字は aria-label に入る）。
    const stat = (row: Element) => `${row.querySelector('dt')?.textContent}${row.querySelector('.kv-digits')?.getAttribute('aria-label')}${row.querySelector('dd small')?.textContent ?? ''}`
    expect(all('.kv-check__stats > div').map(stat)).toEqual(['エナジー1/1', 'ドロー1', '手札2枚', '山札3枚', '捨札0枚', '除外0枚'])
    expect(all('.kv-check__buffs > li')).toHaveLength(1)
    // 戦技・奥義が届いていない敵には、その欄を出さない。
    expect(within(sheet()).queryByLabelText('ゲージと戦技・奥義')).toBeNull()
    expect(tabs()).toEqual(['行動デッキ 4', '行動履歴'])
    expect(all('.kv-check__card').map(one => one.querySelector('b')?.textContent ?? '×1')).toEqual(['×3', '×1'])
    fireEvent.click(within(sheet()).getByRole('tab', { name: '行動履歴' }))
    await pass(50)
    expect(rows()).toEqual(['ターン2: 行動なし', 'ターン1: 体当たり'])
  })

  it('顔を押すと、その人に替わる。「戦闘に戻る」で閉じる', async () => {
    await open()
    press('スライムの行動確認')
    await pass(50)
    fireEvent.click(within(sheet()).getByRole('button', { name: 'コウモリ' }))
    expect(within(sheet()).getByLabelText('今の様子').textContent).toContain('コウモリ')
    // 行動デッキが届いていない敵は、行動履歴だけ。
    expect(tabs()).toEqual(['行動履歴'])
    fireEvent.click(within(sheet()).getByRole('button', { name: '戦闘に戻る' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('敵の戦技・奥義', () => {
  it('届いていない間（項目が無い・null）は、戦場に何も出さない', async () => {
    for (const none of [undefined, null]) {
      await open({ current: battle({}, none) })
      expect(all('.kv-foeskill')).toHaveLength(0)
      cleanup()
    }
  })

  it('DTO が届くと、その敵の頭上に、名前と、ゲージ・次のターンが出る。持たない敵には出ない', async () => {
    await open({ current: battle({}, SKILLS) })
    const tags = all('.kv-actor[data-actor-id="e1"] .kv-foeskill')
    expect(tags.map(tag => [tag.dataset.skill, tag.getAttribute('aria-label'), tag.dataset.due ?? 'no'])).toEqual([
      ['tactical', '戦技「粘液の壁」 2/5', 'no'], ['ultimate', '奥義「大津波」 あと1ターン', 'no'],
    ])
    expect(all('.kv-actor[data-actor-id="e2"] .kv-foeskill')).toHaveLength(0)
    expect(all('.kv-actor[data-actor-id="hero"] .kv-foeskill')).toHaveLength(0)
  })

  it('planned（このターン予約済み）は「このターン」と強調し、印を付ける', async () => {
    const planned = {
      ...SKILLS, gauge: 0,
      tacticalSkill: { ...SKILLS.tacticalSkill, planned: true },
      ultimateSkill: { ...SKILLS.ultimateSkill, planned: true, ready: true, nextTurn: 3, turnsRemaining: 0 },
    }
    await open({ current: battle({ turn: 3 }, planned) })
    expect(all('.kv-foeskill').map(tag => [tag.getAttribute('aria-label'), tag.dataset.due, tag.dataset.planned, tag.textContent])).toEqual([
      ['戦技「粘液の壁」 このターン', 'true', 'true', '粘液の壁このターン'],
      ['奥義「大津波」 このターン', 'true', 'true', '大津波このターン'],
    ])
    press('スライムの行動確認')
    await pass(50)
    const part = within(sheet()).getByLabelText('ゲージと戦技・奥義')
    expect([...part.querySelectorAll<HTMLElement>('.kv-check__skill')].map(row => [row.dataset.planned, row.textContent?.includes('このターン発動する。')])).toEqual([
      ['true', true], ['true', true],
    ])
  })

  it('行動確認では、説明の文と、周期・次のターンまで見られる', async () => {
    await open({ current: battle({}, SKILLS) })
    press('スライムの行動確認')
    await pass(50)
    const part = within(sheet()).getByLabelText('ゲージと戦技・奥義')
    const [technique, ultimate] = [...part.querySelectorAll<HTMLElement>('.kv-check__skill')].map(row => row.textContent ?? '')
    expect(technique).toContain('戦技')
    expect(technique).toContain('粘液の壁')
    expect(technique).toContain('ゲージ 2/5')
    expect(technique).toContain('自身に6ブロック。')
    expect(ultimate).toContain('奥義')
    expect(ultimate).toContain('大津波')
    expect(ultimate).toContain('3ターンごとに発動。次はターン3（あと1ターン）。')
    expect(ultimate).toContain('敵全体に12アタック。')
  })
})
