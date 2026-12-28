// 判断支援（案 7）の画面: 操作している主人公の体力の棒のそばに、受けるアタックの見立て。敵には、倒せる印と、予告の増減（▲／▼）。
// サーバーの見立て（state.outlook）があればそれを出し、無ければ、今までどおり敵の頭上の数の合計だけ。決まりは outlook.ts。
// 戦闘の画面と進行役は本物。差し替えるのは、サーバーへの命令・図鑑・音だけ。
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { BattleOutlookDto, BattleStateDto, RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import { actor, intent, state } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {}, catalog: {} }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }))
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { sera: 'セラ' }, catalog: { sera: { id: 'sera', name: 'セラ', characterClass: 'Striker', maxHp: 40, skills: [] } } }) }))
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
/** 敵 2 体（e1 が単体 18、e2 がランダム 9）と、ブロック 8 の主人公。 */
const battle = (outlook?: BattleOutlookDto): BattleStateDto => state({
  allies: [actor('hero', { definitionId: 'hero', blockDisplay: 8 })],
  enemies: [actor('e1', { intent: intent(18) }), actor('e2', { slotIndex: 1, intent: { ...intent(0), attackSingle: null, attackSingleHits: null, attackRandom: 9, attackRandomHits: 1 } })],
  outlook,
})
const mine = { instanceId: 'hero', incomingTotal: 12, incomingRandomTotal: 9, hits: 2, hpLossAfterBlock: 4, justGuardShortfall: 4, hasUncertain: true }
const foes = [
  { instanceId: 'e1', killableByReserved: true, attackTotal: 18, attackBaseTotal: 12 },
  { instanceId: 'e2', killableByReserved: false, attackTotal: 9, attackBaseTotal: 13 },
]

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const body = (id: string) => document.querySelector<HTMLElement>(`.kv-actor[data-actor-id="${id}"]`)!
const tag = () => body('hero').querySelector<HTMLElement>('.kv-incoming')
const digits = (root: Element | null, pick: string) => [...root?.querySelectorAll(pick) ?? []].map(one => one.getAttribute('aria-label'))

async function open(current: BattleStateDto) {
  mocked.getBattle.mockResolvedValue(current)
  render(
    <TooltipHost>
      <div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} /></div>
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

describe('受けるアタックの見立て', () => {
  it('見立ての無いサーバーでは、敵の頭上の数の合計だけを出す（今までどおり）。敵に印は出ない', async () => {
    await open(battle())
    expect(tag()!.getAttribute('aria-label')).toBe('受けるアタックの予告 合計27')
    expect(digits(tag(), '.kv-incoming__sum .kv-digits')).toEqual(['27'])
    expect(tag()!.querySelector('.kv-incoming__note')).toBeNull()
    expect(document.querySelector('.kv-kill')).toBeNull()
    expect(document.querySelector('.kv-intent__trend')).toBeNull()
  })

  it('見立てがあれば、主人公の札に 合計・分けたランダム（+?N）・HP の減り（HP-N）を出す', async () => {
    await open(battle({ allies: [mine], enemies: foes }))
    expect(tag()!.getAttribute('aria-label')).toBe('受けるアタックの予告 合計12、ランダム9、HPが4減る見込み')
    expect(digits(tag(), '.kv-incoming__sum .kv-digits')).toEqual(['12', '+?9'])
    expect(tag()!.querySelector('.kv-incoming__note')!.textContent).toBe('HP')
    expect(digits(tag(), '.kv-incoming__note .kv-digits')).toEqual(['-4'])
  })

  it('今のブロックで防ぎきれる時は、HP の減りを出さない。ちょうど防げる時は「JG」', async () => {
    await open(battle({ allies: [{ ...mine, incomingTotal: 8, incomingRandomTotal: 0, hits: 1, hpLossAfterBlock: 0, justGuardShortfall: 0, hasUncertain: false }], enemies: foes }))
    expect(tag()!.getAttribute('aria-label')).toBe('受けるアタックの予告 合計8、ジャストガード可能')
    expect(digits(tag(), '.kv-incoming__sum .kv-digits')).toEqual(['8'])
    expect(tag()!.querySelector('.kv-incoming__note')!.getAttribute('data-kind')).toBe('just')
    expect(digits(tag(), '.kv-incoming__note .kv-digits')).toEqual(['JG'])
  })

  it('敵: 予告が補正で増えた敵に ▲、減った敵に ▼。説明に、もとの値を書く。「倒せる」の字は、もう出さない（killableByReserved は見ない）', async () => {
    await open(battle({ allies: [mine], enemies: foes }))
    expect(document.querySelector('.kv-kill')).toBeNull()
    expect(document.querySelector('.kv-reserved')).toBeNull()
    expect(document.body.textContent).not.toContain('倒せる')
    const trend = (id: string) => body(id).querySelector<HTMLElement>('.kv-intent__trend')!
    expect([trend('e1').textContent, trend('e1').dataset.trend]).toEqual(['▲', 'up'])
    expect([trend('e2').textContent, trend('e2').dataset.trend]).toEqual(['▼', 'down'])
    expect(body('e1').querySelector('.kv-intent')!.getAttribute('aria-label')).toContain('もとの 12 から 18 に増えている')
    expect(body('e2').querySelector('.kv-intent')!.getAttribute('aria-label')).toContain('もとの 13 から 9 に減っている')
  })

  describe('敵: 自分が予約しているアタックで減る HP（HP-N）', () => {
    const loss = (id: string) => body(id).querySelector<HTMLElement>('.kv-reserved')
    /** e1 に 5（HP 40）、e2 に 12（HP 12 = HP を 0 にできそう）。狙っているのは e1（targetEnemyIndex = 0）。 */
    const reserved = (): BattleStateDto => {
      const made = battle({ allies: [mine], enemies: [{ ...foes[0], killableByReserved: false, reservedHpLoss: 5 }, { ...foes[1], reservedHpLoss: 12 }] })
      return { ...made, targetEnemyIndex: 0, enemies: made.enemies.map(one => one.instanceId === 'e2' ? { ...one, currentHp: 12, maxHp: 30 } : one) }
    }

    it('0 より大きい敵に「HP-5」の形で出す。狙っていない敵にも出す。主人公には出さない', async () => {
      await open(reserved())
      expect(loss('e1')!.querySelector('small')!.textContent).toBe('HP')
      expect(digits(loss('e1'), '.kv-digits')).toEqual(['-5'])
      expect(loss('e1')!.getAttribute('aria-label')).toBe('予約したアタックでHPが5減る見込み')
      expect(digits(loss('e2'), '.kv-digits')).toEqual(['-12'])
      expect(loss('hero')).toBeNull()
      // 主人公の札（受けるアタックの予告）は、今までどおり。
      expect(digits(tag(), '.kv-incoming__note .kv-digits')).toEqual(['-4'])
    })

    it('HP を 0 にできそうな敵（減り ≥ 今の HP）は、字と数の色を変える（赤 → 金）', async () => {
      await open(reserved())
      const tone = (id: string) => loss(id)!.querySelector<HTMLElement>('.kv-digits i')!.style.backgroundImage
      expect(loss('e1')!.dataset.lethal).toBeUndefined()
      expect(tone('e1')).toContain('--kv-num-ruby')
      expect(loss('e2')!.dataset.lethal).toBe('true')
      expect(tone('e2')).toContain('--kv-num-gold')
      expect(loss('e2')!.getAttribute('aria-label')).toBe('予約したアタックでHPが12減る見込み、HPを0にできる見込み')
    })

    it('0・無い（古いサーバーの応答）敵には出さない。killableByReserved が true でも出さない', async () => {
      await open(battle({ allies: [mine], enemies: [{ ...foes[0], killableByReserved: true, reservedHpLoss: 0 }, { ...foes[1] }] }))
      expect(document.querySelector('.kv-reserved')).toBeNull()
      // 予告の増減は、今までどおり出る。
      expect(body('e1').querySelector('.kv-intent__trend')!.textContent).toBe('▲')
    })

    it('体力の棒・棒の数・名前は、そのまま出ている（札は、棒の外の別の部品）', async () => {
      await open(reserved())
      for (const id of ['e1', 'e2']) {
        const life = body(id).querySelector('.kv-actor__life')!
        expect(life.querySelector('.kv-hp')).not.toBeNull()
        expect(life.querySelector('.kv-actor__hp .kv-digits')).not.toBeNull()
        expect(loss(id)!.parentElement).toBe(life)
        expect(loss(id)!.closest('.kv-hp, .kv-actor__hp, .kv-actor__name')).toBeNull()
      }
    })
  })

  it('受けるアタックが無い時（見立てが 0）は、札を出さない', async () => {
    await open(battle({ allies: [{ ...mine, incomingTotal: 0, incomingRandomTotal: 0, hits: 0, hpLossAfterBlock: 0, justGuardShortfall: null }], enemies: foes }))
    expect(tag()).toBeNull()
  })
})
