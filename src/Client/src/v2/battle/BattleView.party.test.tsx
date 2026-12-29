// 何人かで戦う画面: 隊の札・全員 READY・待っている理由・ほかの人から受けた物の知らせ。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーへの命令・図鑑・音だけ。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleReplayDto, BattleReplayEntryDto, BattleStateDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import type { BattleCompany, BattleRoom } from './seats'
import { actor, crew, entryOf, intent, response, type Seat } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string) => ({ name, rarity: 1, cardType: 'Attack', cost: 1, description: '', effects: [] })
  return { useCardCatalog: () => ({ names: { strike: '斬撃' }, catalog: { strike: entry('斬撃') } }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
})
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { sera: 'セラ', cain: 'カイン' }, catalog: null }) }))
vi.mock('../../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ names: {}, catalog: null }) }))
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

const SNAPSHOT = { run: { characterId: 'sera', deck: [], relics: [] } } as unknown as RunSnapshotDto
const two = (a: Seat = {}, b: Seat = {}, over: Partial<BattleStateDto> = {}) =>
  crew({ a: { characterId: 'sera', hand: ['a1', 'a2'], ...a }, b: { characterId: 'cain', hand: ['b1'], hp: 33, ...b } }, over)
const replay = (entries: BattleReplayEntryDto[], latestSequence: number) => ({ entries, latestSequence }) as unknown as BattleReplayDto

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const hand = () => [...document.querySelectorAll<HTMLElement>('.kv-hand__slot')].map(slot => slot.dataset.instanceId)
const marks = () => [...document.querySelectorAll('.kv-seat')].map(seat => [...seat.querySelectorAll('.kv-seat__marks b')].map(mark => mark.textContent).join('・'))

async function open(current: BattleStateDto, company?: BattleCompany, accountId = 'player') {
  mocked.getBattle.mockResolvedValue(current)
  const view = (now?: BattleCompany) => (
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId={accountId} snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} company={now} /></div>
    </TooltipHost>
  )
  const { rerender } = render(view(company))
  await pass(3000)
  return { change: async (next: BattleCompany) => { rerender(view(next)); await pass(0) } }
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
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('1 人で何人も動かす', () => {
  it('敵の選択で味方の3種類の威力が、操作する人の切替で敵の威力が変わる', async () => {
    const scene = (index: number) => {
      const current = two({ targetEnemyIndex: index }, {}, { targetEnemyIndex: index })
      const [single, random, all] = index === 0 ? [11, 13, 16] : [8, 9, 11]
      current.allies[0].intent = {
        ...intent(single), attackRandom: random, attackAll: all,
        attackSingleHits: 2, attackRandomHits: 2, attackAllHits: 1, attackHits: 5,
      }
      current.allies[1].statuses = { vulnerable: 2 }
      current.enemies[0] = actor('e1', {
        statuses: { vulnerable: 1, weak: 1 }, intent: intent(7), intentByMember: { a: intent(7), b: intent(10) },
      })
      return current
    }
    const numbers = (id: string) => [...document.querySelectorAll('[data-actor-id="' + id + '"] .kv-intent__line .kv-digits')]
      .map(digit => digit.getAttribute('aria-label'))
    await open(scene(0))
    expect(numbers('h-a')).toEqual(['11', '13', '16'])
    expect(numbers('e1')).toEqual(['7'])
    mocked.setBattleTarget.mockResolvedValue(scene(1))
    fireEvent.click(document.querySelector('[data-actor-id="e2"] .kv-actor__hit')!)
    await pass(400)
    expect(numbers('h-a')).toEqual(['8', '9', '11'])
    expect(numbers('e1')).toEqual(['7'])
    fireEvent.click(button(/^カイン を操作する/))
    await pass(400)
    expect(numbers('h-a')).toEqual(['8', '9', '11'])
    expect(numbers('e1')).toEqual(['10'])
  })

  it.each([['player', false], ['TeSt', true]] as const)('共有版での AUTO 表示 %s', async (id, shown) => {
    vi.stubEnv('PROD', true)
    await open(two(), undefined, id)
    expect(Boolean(screen.queryByRole('button', { name: 'AUTO' }))).toBe(shown)
    if (!shown) {
      fireEvent.keyDown(window, { key: 'a' })
      await pass(0)
      expect(mocked.autoPlayBattle).not.toHaveBeenCalled()
    }
  })

  it('札を押すと、その人の手札に替わる。最初は、地図で見ていた人', async () => {
    const onControl = vi.fn()
    await open(two(), { first: 'b', onControl })
    expect(hand()).toEqual(['b1'])
    expect(button(/^カイン を操作する/).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button(/^セラ を操作する HP 40\/40/))
    await pass(400)
    expect(hand()).toEqual(['a1', 'a2'])
    expect(button(/^セラ を操作する/).getAttribute('aria-pressed')).toBe('true')
    expect(onControl.mock.calls).toEqual([['b'], ['a']])
    // 動かしている人の足元だけが光る。
    expect([...document.querySelectorAll<HTMLElement>('.kv-actor:has(.kv-actor__stand)')].map(actor => actor.dataset.actorId)).toEqual(['h-a'])
  })

  it('まだの人が 2 人以上いる時だけ、全員を READY にできる', async () => {
    await open(two())
    mocked.setBattleReady.mockResolvedValueOnce(response(two({}, { isReady: true }, { actionRevision: 8 })))
      .mockResolvedValueOnce(response(two({ isReady: true }, { isReady: true }, { actionRevision: 9 })))
    fireEvent.click(button('全員 READY'))
    await pass(1200)
    expect(mocked.setBattleReady.mock.calls.map(([, { participantId }]) => participantId)).toEqual(['b', 'a'])
    expect(marks()).toEqual(['READY', 'READY'])
    expect(screen.queryByRole('button', { name: '全員 READY' })).toBeNull()
    // 1 人で動かしている時は、待っている理由は出さない。
    expect(document.querySelector('.kv-party__wait')).toBeNull()
  })

  it('全員が CPU になったら、READY の代わりに「進める」', async () => {
    const cpu = (over: Partial<BattleStateDto> = {}) => two({ controllerKind: 'Cpu' }, { controllerKind: 'Cpu' }, over)
    await open(cpu())
    mocked.advanceBattle.mockResolvedValue(response(cpu({ actionRevision: 8 })))
    expect(screen.queryByRole('button', { name: 'READY' })).toBeNull()
    fireEvent.click(button('進める'))
    await pass(600)
    expect(mocked.advanceBattle).toHaveBeenCalledWith('player')
    expect(button('手動に戻す')).toBeTruthy()
  })

  it('主人公が 1 人の戦いでは、札も光も出さない', async () => {
    await open(crew({ a: { characterId: 'sera', hand: ['a1'] } }))
    expect(document.querySelector('.kv-party')).toBeNull()
    expect(document.querySelector('.kv-actor__stand')).toBeNull()
  })

  describe('足元の HP の帯とブロックの盾', () => {
    /** count 人の主人公（units = 1 人に 1 体ずつ、奥の列のサモン。statuses = サモンの状態）。全員にブロック。 */
    const team = (count: number, units = false, statuses: Record<string, number> = {}): BattleStateDto => {
      const battle = crew(Object.fromEntries(['a', 'b', 'c', 'd'].slice(0, count).map(id => [id, { characterId: 'sera', hp: 33 }])))
      const wisps = units ? battle.allies.map(({ slotIndex }) => actor(`u-${slotIndex}`, { definitionId: 'wisp', slotIndex: slotIndex + 4, currentHp: 20, maxHp: 30, statuses })) : []
      return { ...battle, allies: [...battle.allies, ...wisps].map(ally => ({ ...ally, blockDisplay: 12, blockBase: 12 })) }
    }
    /** 味方ごとの [帯の字, 盾の親, 盾を上げたか]（描く順 = 奥の列のサモン → 主人公）。 */
    const lives = () => [...document.querySelectorAll<HTMLElement>('.kv-actor[data-side="Ally"]')].map(each => {
      const shield = each.querySelector('.kv-block')
      return [each.querySelector('.kv-actor__hp')?.textContent, shield?.parentElement?.className, shield?.hasAttribute('data-raised')]
    })

    it('ブロックがある間は、今の HP の数を青で出す（無い時は白、残りわずかなら赤）', async () => {
      const battle = crew({ a: { characterId: 'sera', hp: 33 }, b: { characterId: 'sera', hp: 33 }, c: { characterId: 'sera', hp: 5 }, d: { characterId: 'sera', hp: 5 } })
      await open({ ...battle, allies: battle.allies.map(ally => ally.slotIndex % 2 === 0 ? { ...ally, blockDisplay: 12, blockBase: 12 } : ally) })
      const tones = Object.fromEntries([...document.querySelectorAll<HTMLElement>('.kv-actor[data-side="Ally"]')]
        .map(each => [each.dataset.actorId, each.querySelector<HTMLElement>('.kv-actor__hp')?.dataset.tone]))
      expect(tones).toEqual({ 'h-a': 'crystal', 'h-b': 'white', 'h-c': 'crystal', 'h-d': 'ruby' })
      // 数字の絵も、その色の物。
      expect(document.querySelector<HTMLElement>('.kv-actor[data-actor-id="h-a"] .kv-actor__hp .kv-digits > i')?.style.backgroundImage).toContain('--kv-num-crystal')
    })

    it('2 人の時は、盾を帯の左の端に重ね、数は真ん中に「今/最大」で出す', async () => {
      await open(team(2))
      expect(lives()).toEqual(Array(2).fill(['/40', 'kv-actor__life', false]))
    })

    it('4 人と 4 体が並んで帯が短い時は、「/最大」を省かずに、盾を帯の上へ上げる（主人公は足元、奥の列のサモンは帯のすぐ上の段の、状態の印の先頭）', async () => {
      await open(team(4, true))
      expect(lives()).toEqual([...Array(4).fill(['/30', 'kv-actor__buffs', true]), ...Array(4).fill(['/40', 'kv-actor__life', true])])
    })

    it('奥の列のサモンが上げた盾は、状態の印と一緒に詰めて 1 段に収める（2 段目は上の札に隠れるので、盾のために印を上の段へ押し出さない）', async () => {
      await open(team(4, true, { strength: 2, dexterity: 1, poison: 3 }))
      const units = [...document.querySelectorAll<HTMLElement>('.kv-actor[data-side="Ally"]')].filter(each => each.querySelector('.kv-actor__line'))
      expect(units).toHaveLength(4)
      for (const unit of units) {
        const row = unit.querySelector<HTMLElement>('.kv-actor__line > .kv-actor__buffs')!
        expect([...row.children].map(child => child.className)).toEqual(['kv-block', 'kv-status', 'kv-status', 'kv-status'])
        // 盾と 3 つの印が、段の幅（Actor.tsx の StatusRow: 隣が近くても 64px）に収まる間で並ぶ。
        const room = parseFloat(unit.style.getPropertyValue('--kv-room')), step = parseFloat(row.style.getPropertyValue('--kv-step'))
        expect(step * 3 + 32).toBeLessThanOrEqual(Math.max(64, room - 4))
      }
    })
  })
})

describe('ルーム', () => {
  const signals = new Set<(sequence?: number) => void>()
  const tell = (sequence?: number) => act(async () => { signals.forEach(listener => listener(sequence)); await vi.advanceTimersByTimeAsync(0) })
  const room = (over: Partial<BattleRoom> = {}): BattleCompany => ({
    room: {
      me: 'a', host: true, nameOf: id => ({ a: 'わたし', b: 'あいて' })[id] ?? id, colorOf: id => ({ a: '#111111', b: '#222222' })[id] ?? '', away: new Set(),
      subscribe: (listener) => { signals.add(listener); return () => { signals.delete(listener) } }, linked: true, over: false, onInspect: vi.fn(), onTakeBack: vi.fn(), ...over,
    },
  })
  beforeEach(() => {
    signals.clear()
    mocked.getBattleReplay.mockResolvedValue(replay([], 3))
  })

  it('他席の途中までの行動を再生中に全員 READY。自動で解除し、自分の画面で解決を迎える', async () => {
    const before = two({ targetAllyIndex: 1, isReady: true }, { hand: ['b1', 'b2'] }, { targetAllyIndex: 1 })
    const live = two({ targetAllyIndex: 1, isReady: true }, {}, { targetAllyIndex: 1, actionRevision: 8 })
    const next = two({ hand: ['a3'] }, { hand: ['b3'] }, { turn: 2, actionRevision: 10 })
    const onInspect = vi.fn()
    await open(live, room({ onInspect }))
    mocked.getBattleReplay.mockResolvedValueOnce(replay([entryOf(3, {
      participantId: 'b', actorInstanceId: 'h-b', stateBefore: before, stateAfter: live,
    })], 3))
    fireEvent.click(button('あいての行動確認'))
    await pass(10)
    expect(hand()).toEqual(['b1', 'b2'])
    expect(document.querySelector('.kv-take__who')?.textContent).toContain('あいての画面')
    fireEvent.click(button(/^あいて（カイン）の様子を見る/))
    expect(onInspect).not.toHaveBeenCalled()
    fireEvent.click(button('再生'))
    await pass(5)
    mocked.getBattle.mockResolvedValue(next)
    mocked.getBattleReplay.mockResolvedValue(replay([entryOf(4, {
      kind: 'resolveTurn', viewKind: 'resolution', isResolution: true, participantId: null, actorInstanceId: null, card: null,
      revisionAfter: 10, stateBefore: live, stateAfter: next,
    })], 4))
    await tell(4)
    await pass(10)
    expect(document.querySelector('.kv-take')).toBeNull()
    expect(document.querySelector('.kv-actor__check')).toBeNull()
    await pass(10000)
    expect(hand()).toEqual(['a3'])
    expect(mocked.setBattleReady).not.toHaveBeenCalled()
  })

  it('札には席の名前が出て、押すとその人の様子が開く。操作は自分の席のまま', async () => {
    const onInspect = vi.fn()
    await open(two(), room({ onInspect, away: new Set(['b']) }))
    expect(marks()).toEqual(['', '切断中'])
    fireEvent.click(button(/^あいて（カイン）の様子を見る/))
    expect(onInspect).toHaveBeenCalledWith('b', expect.objectContaining({ max: expect.any(Number) as unknown }))
    expect(hand()).toEqual(['a1', 'a2'])
    // 誰がどの主人公かは、足元の名前でも分かる。
    expect([...document.querySelectorAll('.kv-actor[data-side="Ally"] .kv-actor__name')].map(name => name.textContent).sort()).toEqual(['あいて', 'わたし'])
    expect(screen.queryByRole('button', { name: '全員 READY' })).toBeNull()
  })

  it('READY にした後は、待っている理由が出る。ほかの人の行動を取りに行くのは、知らせが来た時', async () => {
    await open(two(), room())
    mocked.setBattleReady.mockResolvedValue(response(two({ isReady: true }, {}, { actionRevision: 8 })))
    fireEvent.click(button('READY'))
    await pass(600)
    expect(document.querySelector('.kv-party__wait')?.textContent).toBe('ほかの人を待っています')
    const asked = mocked.getBattle.mock.calls.length
    mocked.getBattle.mockResolvedValue(two({ isReady: true }, { isReady: true }, { actionRevision: 9 }))
    await tell(4)
    await pass(200)
    expect(mocked.getBattleReplay).toHaveBeenCalledWith('player', { afterSequence: 3 })
    expect(mocked.getBattle.mock.calls.length).toBeGreaterThan(asked)
    expect(marks()).toEqual(['READY', 'READY'])
  })

  it('つなぎ直した時と、ほかの人が結果を受け取った時も、合わせ直す', async () => {
    const { change } = await open(two(), room())
    const asked = () => mocked.getBattle.mock.calls.length
    const first = asked()
    await change(room({ linked: false }))
    await pass(100)
    expect(asked()).toBe(first)
    await change(room())
    await pass(100)
    expect(asked()).toBeGreaterThan(first)
    const second = asked()
    await change(room({ over: true }))
    await pass(100)
    expect(asked()).toBeGreaterThan(second)
  })

  it('CPU に渡った自分の席は、部屋へ「戻る」と伝えて取り戻す', async () => {
    const onTakeBack = vi.fn()
    await open(two({ controllerKind: 'Cpu' }), room({ onTakeBack }))
    fireEvent.click(button('手動に戻す'))
    expect(onTakeBack).toHaveBeenCalledOnce()
    expect(mocked.setBattleController).not.toHaveBeenCalled()
  })

  it('もう次のターンから手動に戻る約束なら、「手動に戻す」は出さない', async () => {
    await open(two({ controllerKind: 'Cpu', pendingControllerKind: 'Human' }), room())
    expect(screen.queryByRole('button', { name: '手動に戻す' })).toBeNull()
  })

  it('倒れている間は、操作できない。仲間の戦いは見ていられる', async () => {
    await open(two({ hp: 0 }), room())
    expect(document.querySelector('.kv-battle')?.getAttribute('data-turn')).toBe('wait')
    expect(document.querySelector('.kv-party__wait')?.textContent).toBe('仲間が戦っています')
    fireEvent.keyDown(window, { key: '1' })
    await pass(100)
    expect(mocked.playCard).not.toHaveBeenCalled()
    expect(within(document.querySelector<HTMLElement>('.kv-battle')!).getByText('倒れている間は操作できません')).toBeTruthy()
  })
})
