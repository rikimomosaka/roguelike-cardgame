// 報酬と宝箱。箱は開けるまで中身を見せず、1 度開けたら、開き直しても開いたまま。受け取り終えたら、ひとりでに地図へ戻る。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RewardStateDto, RunStateDto } from '../../api/types'
import type { MotionLevel } from '../../presentation'
import { chestBeats } from '../fx/chestPaint'
import { RewardLayer, type RewardDesk } from './RewardLayer'
import type { RunTools } from './runTools'

const { stand } = vi.hoisted(() => ({
  stand: { motion: 'off' as MotionLevel, sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } },
}))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: stand.motion }),
}))
const { names } = vi.hoisted(() => ({ names: { jab: '小突き', wall: '鉄壁' } as Record<string, string> }))
vi.mock('../../hooks/useCardCatalog', () => {
  const card = (rarity: number) => ({ name: `札${rarity}`, rarity, cardType: 'Attack', cost: 1, description: '', effects: [] })
  const catalog = { jab: card(1), wall: card(2) }
  return { useCardCatalog: () => ({ names, catalog }), usePotionCatalog: () => ({ names: {}, catalog: { tonic: { name: '強壮薬', description: '攻勢を得る' } } }) }
})
vi.mock('../../hooks/useRelicCatalog', () => ({ useRelicCatalog: () => ({ names: {}, catalog: { crown: { name: '星の冠', rarity: 'Legendary', effectText: '輝く' } } }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { default: 'セラ' }, catalog: null }) }))
vi.mock('../../hooks/useSummonCardCatalog', async () => {
  const { EMPTY_SUMMON_CATALOG } = await import('../../api/summonCards')
  return { useSummonCardCatalog: () => EMPTY_SUMMON_CATALOG }
})
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))
/** 引き直した時に、サーバーが返す候補。 */
const { server } = vi.hoisted(() => ({ server: { reroll: vi.fn() } }))
vi.mock('../../api/rewards', async original => ({ ...await original<typeof import('../../api/rewards')>(), rerollCardChoices: server.reroll }))

const reward = (over: Partial<RewardStateDto> = {}): RewardStateDto => ({
  gold: 400, goldClaimed: false, potionId: null, potionClaimed: false, cardChoices: [], cardStatus: 'Claimed', relicId: 'crown', relicClaimed: false,
  isBossReward: false, rerollUsed: false, rerollAvailable: false, summonCardId: null, summonCardClaimed: true, ...over,
})

let spot = 0
/** 1 つのマスの報酬。命令が届くたびに、受け取った後の姿で描き直す。 */
function open(first: RewardStateDto, { chest = false, node = ++spot, works = true, fits = true } = {}) {
  let now = first
  const sent: string[] = []
  const onClose = vi.fn()
  const take = (name: string, after: Partial<RewardStateDto>) => async () => {
    sent.push(name)
    if (!works) throw new Error('offline')
    now = { ...now, ...after }
  }
  const desk: RewardDesk = {
    potionIfFits: async () => {
      if (fits) await take('potion', { potionClaimed: true })()
      return fits
    },
    gold: take('gold', { goldClaimed: true }), relic: take('relic', { relicClaimed: true }), potion: take('potion', { potionClaimed: true }),
    summon: take('summon', { summonCardClaimed: true }), card: async (id, where) => take(`${id}→${where}`, { cardStatus: 'Claimed' })(),
  }
  const run = { currentAct: 1, currentNodeId: node, backpack: { width: 3, height: 3, items: [] } } as unknown as RunStateDto
  const tools: RunTools = {
    accountId: 'alice', run, busy: false,
    perform: async (_text, command) => {
      try {
        await command()
      } catch {
        return false
      }
      shown.rerender(view())
      return true
    },
  }
  const view = () => <RewardLayer tools={tools} reward={now} clock={{ take: () => 0, close: () => undefined }} chest={chest} desk={desk} onClose={onClose} />
  const shown = render(view())
  return { sent, onClose, node, now: () => now, renew: (after: Partial<RewardStateDto>) => { now = { ...now, ...after } } }
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** 押して、続けて送られる命令の返事が全部届くまで待つ。 */
const press = (name: string | RegExp) => act(async () => {
  fireEvent.click(screen.getByRole('button', { name }))
  await vi.advanceTimersByTimeAsync(0)
})
const heard = () => stand.sound.se.mock.calls.map(([cue]) => cue as string)
const loot = () => screen.queryByRole('region', { name: '受け取る物' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  stand.motion = 'off'
  stand.sound.se.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('サモンカードの枠', () => {
  const summon = 'summon.jaw_worm.r2.c1.hf.own_strength_1'
  const row = () => document.querySelector<HTMLElement>('.kv-loot[data-loot="summon"]')!
  const lines = () => [...row().querySelectorAll('.kv-loot__text > b')].map(line => line.textContent)

  it('めくる前は、伏せたカードと「サモンカード」だけ', () => {
    open(reward({ goldClaimed: true, relicId: null, summonCardId: summon, summonCardClaimed: false }))
    expect(lines()).toEqual(['サモンカード'])
    expect(screen.getByRole('button', { name: 'サモンカードをめくる' })).toBeInTheDocument()
    expect(row().querySelector('img')!.getAttribute('src')).toContain('/cards/back/')
  })

  it('中身が分かった後は、2 行目に呼べる相手の名前。絵は、伏せたカードのまま', () => {
    names[summon] = 'ジョウ・ワーム'
    open(reward({ goldClaimed: true, relicId: null, summonCardId: summon, summonCardClaimed: true }))
    expect(lines()).toEqual(['サモンカード', 'ジョウ・ワーム'])
    expect(row().querySelector('img')!.getAttribute('src')).toContain('/cards/back/')
  })
})

describe('宝箱', () => {
  it('開けるまでは中身を見せない。開けて全部受け取ると、少ししてから地図へ戻る', async () => {
    const { sent, onClose } = open(reward(), { chest: true })
    expect(loot()).toBeNull()
    expect(screen.queryByText('星の冠')).toBeNull()

    await press('宝箱を開ける')
    expect(screen.getByRole('button', { name: '開いた宝箱' })).toBeDisabled()
    expect(loot()).toHaveTextContent('星の冠')
    expect(document.querySelector('.kv-chest__prize')).toHaveTextContent('レジェンダリー！！')

    await press('まとめて受け取る')
    expect(sent).toEqual(['gold', 'relic'])
    expect(document.querySelector('.kv-chest__prize')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    await wait(1000)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('開けてから地図へ戻り、また来た時は、開いた所から。開けていない箱は、閉じたまま待っている', async () => {
    const first = open(reward(), { chest: true })
    cleanup()
    open(reward(), { chest: true, node: first.node })
    await press('宝箱を開ける')
    cleanup()
    open(reward({ goldClaimed: true }), { chest: true, node: first.node })
    expect(screen.getByRole('button', { name: '開いた宝箱' })).toBeInTheDocument()
    expect(loot()).toHaveTextContent('受取済')
  })

  it('全部受け取った後に開き直しても、勝手には閉じない', async () => {
    const { onClose } = open(reward({ goldClaimed: true, relicClaimed: true }), { chest: true })
    expect(screen.getByRole('button', { name: '開いた宝箱' })).toBeInTheDocument()
    await wait(5000)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('開く途中でもう一度押すと、待たずに開く', async () => {
    stand.motion = 'full'
    const { hold, shown } = chestBeats(3)
    open(reward(), { chest: true })
    const chest = () => document.querySelector<HTMLElement>('.kv-chest')!
    fireEvent.click(chest())
    expect(chest().dataset.phase).toBe('opening')
    await wait(200)
    expect(loot()).toBeNull()
    // もう一度押すと、ふたが開く直前まで飛ぶ。
    fireEvent.click(chest())
    await wait(shown - hold - 50)
    expect(chest().dataset.phase).toBe('opening')
    await wait(60)
    expect(chest().dataset.phase).toBe('open')
    expect(loot()).not.toBeNull()
    // 音と光は 1 度ずつ。
    await wait(shown)
    expect(heard().filter(cue => cue === 'chestOpen')).toHaveLength(1)
    expect(heard().filter(cue => cue === 'jackpot')).toHaveLength(1)
  })
})

describe('戦いの報酬', () => {
  const loots = reward({ relicId: null, relicClaimed: true, potionId: 'tonic', cardChoices: ['jab', 'wall'], cardStatus: 'Pending' })

  it.each([true, false])('一括は金貨・レリックの後に入る消耗品だけを受け取る（収納可能 %s）', async fits => {
    const { sent, now, onClose } = open(reward({ potionId: 'tonic' }), { fits })
    await press('まとめて受け取る')
    expect(sent).toEqual(fits ? ['gold', 'relic', 'potion'] : ['gold', 'relic'])
    expect(now().potionClaimed).toBe(fits)
    await wait(1000)
    if (fits) expect(onClose).toHaveBeenCalledOnce()
    else {
      expect(onClose).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: '強壮薬を受け取る' })).toBeEnabled()
      await press('地図に戻る')
      expect(onClose).toHaveBeenCalledOnce()
    }
  })

  it('受け取る物とカードを、どの順でも受け取れる。残っている間は、地図へ戻らない', async () => {
    const { sent, onClose } = open(loots)
    expect(screen.getByRole('button', { name: 'デッキに加える' })).toBeDisabled()
    await press('鉄壁')
    await press('デッキに加える')
    expect(sent).toEqual(['wall→deck'])
    expect(screen.getByText('カードは受け取りました')).toBeInTheDocument()
    await press('強壮薬を受け取る')
    await wait(5000)
    expect(onClose).not.toHaveBeenCalled()
    await press('ゴールド 400を受け取る')
    expect(sent).toEqual(['wall→deck', 'potion', 'gold'])
    await wait(1000)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('選んだカードをもう一度押すと、選ぶのをやめる。バックパックへ入れることもできる', async () => {
    const { sent } = open(loots)
    await press('小突き')
    expect(screen.getByRole('button', { name: '小突き' })).toHaveAttribute('aria-pressed', 'true')
    await press('小突き')
    expect(screen.getByRole('button', { name: 'バックパックへ' })).toBeDisabled()
    await press('小突き')
    await press('バックパックへ')
    expect(sent).toEqual(['jab→pack'])
  })

  it('受け取れなかった物は、そのまま残る。閉じもしない', async () => {
    const { sent, onClose, now } = open(loots, { works: false })
    await press('まとめて受け取る')
    expect(sent).toEqual(['gold'])
    expect(now()).toEqual(loots)
    expect(screen.getByRole('button', { name: 'まとめて受け取る' })).toBeEnabled()
    await wait(5000)
    expect(onClose).not.toHaveBeenCalled()
  })

  describe('カードパック', () => {
    const cards = reward({ goldClaimed: true, relicId: null, relicClaimed: true, cardChoices: ['jab', 'wall'], cardStatus: 'Pending' })
    const stage = () => document.querySelector<HTMLElement>('.kv-reward__fan')?.dataset.stage
    /** 袋か、いちばん左の札を、続けて押す。 */
    const mash = async (times: number) => {
      for (let i = 0; i < times; i++) {
        act(() => { fireEvent.click(document.querySelector('.kv-pack:not([aria-hidden])') ?? document.querySelector('.kv-deal')!, { detail: 1 }) })
        await wait(90)
      }
    }

    it('開ける・めくる・連打するだけでは、受け取りの命令を送らない。選んで決めた時に、初めて送る', async () => {
      stand.motion = 'full'
      const { sent, onClose } = open(cards)
      expect(stage()).toBe('sealed')
      expect(screen.queryByRole('button', { name: 'デッキに加える' })).toBeNull()
      await mash(30)
      await wait(2000)
      expect(stage()).toBe('open')
      expect(sent).toEqual([])
      expect(screen.getByRole('button', { name: 'デッキに加える' })).toBeDisabled()
      expect(document.querySelector('.kv-pick[aria-pressed="true"]')).toBeNull()
      await press('鉄壁')
      expect(sent).toEqual([])
      await press('デッキに加える')
      expect(sent).toEqual(['wall→deck'])
      await wait(1000)
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('受け取れなかった時は、めくった札がそのまま残り、もう一度決められる', async () => {
      const { sent } = open(cards, { works: false })
      await press('小突き')
      await press('デッキに加える')
      expect(sent).toEqual(['jab→deck'])
      expect(stage()).toBe('open')
      expect(screen.getByRole('button', { name: '小突き' })).toHaveAttribute('aria-pressed', 'true')
      await press('デッキに加える')
      expect(sent).toEqual(['jab→deck', 'jab→deck'])
    })

    it('地図へ戻って開き直しても、めくった札は裏へ戻らない。引き直した時だけ、同じ札が出ても新しい袋になる', async () => {
      stand.motion = 'full'
      const first = open(cards)
      await mash(2)
      await wait(1000)
      expect(stage()).toBe('backs')
      act(() => { fireEvent.click(document.querySelectorAll('.kv-deal__back')[1], { detail: 1 }) })
      await wait(300)
      cleanup()

      const second = open({ ...cards, rerollAvailable: true }, { node: first.node })
      expect(stage()).toBe('backs')
      expect([...document.querySelectorAll<HTMLElement>('.kv-deal')].map(slot => slot.dataset.face)).toEqual(['back', 'face'])
      // 開けた後は、「パック開封」は出ない。残りは、1 枚ずつめくる。
      expect(screen.queryByRole('button', { name: 'パック開封' })).toBeNull()
      act(() => { fireEvent.click(document.querySelectorAll('.kv-deal__back')[0], { detail: 1 }) })
      await wait(1000)
      expect(stage()).toBe('open')
      server.reroll.mockImplementation(async () => { second.renew({ rerollUsed: true, cardChoices: ['jab', 'wall'] }) })
      await press(/リロール/)
      expect(server.reroll).toHaveBeenCalledTimes(1)
      expect(stage()).toBe('sealed')
      expect(screen.queryByRole('button', { name: /リロール/ })).toBeNull()
      expect(second.sent).toEqual([])
    })

    it('リロールできる時は、枠のあるボタンを、2 つのボタンの後ろ（下）に出す。2 つのボタンの並びは、あっても無くても同じ', () => {
      const takes = () => [...document.querySelectorAll<HTMLElement>('.kv-reward__take > button:not(.kv-reward__all)')].map(each => each.textContent)
      open(cards)
      expect(takes()).toEqual(['バックパックへ', 'デッキに加える'])
      cleanup()
      open({ ...cards, rerollAvailable: true })
      expect(takes()).toEqual(['バックパックへ', 'デッキに加える', 'リロールあと1回'])
      const again = screen.getByRole('button', { name: 'カードをリロールする（あと1回）' })
      expect(again.className).toBe('kv-btn kv-reward__again')
      // 使った後は、出さない。
      cleanup()
      open({ ...cards, rerollAvailable: true, rerollUsed: true })
      expect(takes()).toEqual(['バックパックへ', 'デッキに加える'])
    })
  })

  describe('「パック開封」と「まとめて受け取る」（2026-12-29）', () => {
    const cards: Partial<RewardStateDto> = { cardChoices: ['jab', 'wall'], cardStatus: 'Pending' }
    const side = () => [...document.querySelectorAll<HTMLElement>('.kv-reward__side > button')].map(each => each.textContent)
    const all = () => screen.queryByRole('button', { name: 'まとめて受け取る' })
    const stage = () => document.querySelector<HTMLElement>('.kv-reward__fan')?.dataset.stage
    // 動きを止めている時は、袋が最初から開いている。閉じた袋から確かめる。
    beforeEach(() => { stand.motion = 'full' })

    it('袋が閉じている間は、袋の隣に「パック開封」、そのすぐ下に「まとめて受け取る」。案内の文は出さない。受け取る物が 1 つでも、出す', () => {
      open(reward({ relicId: null, relicClaimed: true, ...cards }))
      expect(side()).toEqual(['パック開封', 'まとめて受け取る'])
      expect(document.querySelector('.kv-reward__guide')).toBeNull()
      expect(screen.queryByText(/押すと開きます/)).toBeNull()
      // 左の窓には、同じボタンを置かない。
      expect(loot()!.querySelector('.kv-reward__all')).toBeNull()
      expect(all()).toBeEnabled()
    })

    it('「パック開封」は、開けると消える。「まとめて受け取る」は、札の下の段に残る', async () => {
      open(reward(cards))
      await press('パック開封')
      await wait(2000)
      expect(stage()).toBe('open')
      expect(screen.queryByRole('button', { name: 'パック開封' })).toBeNull()
      expect(document.querySelector('.kv-reward__side')).toBeNull()
      expect(document.querySelector('.kv-reward__take > .kv-reward__all')).toBe(all())
      expect(all()).toBeEnabled()
    })

    it('「まとめて受け取る」は、ゴールド・レリック・ポーションを受け取る。カードは選ばない（袋も開けない）。受け取る物が無くなったら、その場で押せなくなる', async () => {
      const { sent, onClose } = open(reward({ potionId: 'tonic', ...cards }))
      await press('まとめて受け取る')
      expect(sent).toEqual(['gold', 'relic', 'potion'])
      expect(stage()).toBe('sealed')
      expect(side()).toEqual(['パック開封', 'まとめて受け取る'])
      expect(all()).toBeDisabled()
      await wait(5000)
      expect(onClose).not.toHaveBeenCalled()
    })

    it('入らなかったポーションは、行に残して、入らなかったことを書く（捨てない）。1 つずつ受け取るボタンは、そのまま押せる', async () => {
      const { sent, now } = open(reward({ potionId: 'tonic', ...cards }), { fits: false })
      const row = () => document.querySelector<HTMLElement>('.kv-loot[data-loot="potion"]')!
      expect(row().querySelector('.kv-loot__left')).toBeNull()
      await press('まとめて受け取る')
      expect(sent).toEqual(['gold', 'relic'])
      expect(now().potionClaimed).toBe(false)
      expect(row()).toHaveAttribute('data-left')
      expect(row().querySelector('.kv-loot__left')).toHaveTextContent('バックパックに入りませんでした。「受け取る」で整理できます。')
      expect(screen.getByRole('button', { name: '強壮薬を受け取る' })).toBeEnabled()
      // 残っている間は、もう一度押せる。
      expect(all()).toBeEnabled()
      // 自分で受け取ったら、書いた文は消える。
      await press('強壮薬を受け取る')
      expect(row().querySelector('.kv-loot__left')).toBeNull()
    })

    it('カードが無い時・カードを受け取った後・宝箱は、今までどおり、左の窓の下（受け取る物が 2 つ以上の時）', async () => {
      open(reward())
      expect(loot()!.querySelector('.kv-reward__all')).toBe(all())
      cleanup()
      open(reward({ relicId: null, relicClaimed: true }))
      expect(all()).toBeNull()
      cleanup()
      open(reward(cards))
      await press('パック開封')
      await wait(2000)
      await press('鉄壁')
      await press('デッキに加える')
      expect(loot()!.querySelector('.kv-reward__all')).toBe(all())
    })

    it('ゴールドも、レリックも、ポーションも無い報酬には、出さない', () => {
      open(reward({ gold: 0, goldClaimed: true, relicId: null, relicClaimed: true, ...cards }))
      expect(side()).toEqual(['パック開封'])
      expect(all()).toBeNull()
    })
  })

  describe('受け取る物の窓と、袋の表紙（2026-12-25）', () => {
    const layer = () => document.querySelector<HTMLElement>('.kv-reward')!
    const pack = () => document.querySelector<HTMLElement>('.kv-pack')?.dataset.design
    /** イベントでもらう、カードだけの報酬（ゴールドも、レリックも、ポーションも無い）。 */
    const gift = (over: Partial<RewardStateDto> = {}) => reward({
      gold: 0, goldClaimed: true, relicId: null, relicClaimed: true, cardChoices: ['jab', 'wall'], cardStatus: 'Pending', source: 'Event', ...over,
    })

    it('受け取る物が 1 つも無い報酬は、左の窓を出さない（空の窓を残さない）。カードは、画面の真ん中へ', async () => {
      stand.motion = 'full'
      open(gift({ cardPoolKind: 'Universal' }))
      expect(loot()).toBeNull()
      expect(layer()).toHaveAttribute('data-loot', 'none')
      expect(layer()).toHaveAttribute('data-cards', 'true')
      // 袋を開けた後も、選んでいる間も、出さない。
      await press('パック開封')
      await wait(2000)
      expect(loot()).toBeNull()
      await press('鉄壁')
      expect(loot()).toBeNull()
      expect(layer()).toHaveAttribute('data-loot', 'none')
    })

    it('受け取る物が 1 つでもある報酬は、今までどおり、左に窓を出す（受け取った後も、受取済の行が残る）', async () => {
      for (const some of [{ gold: 12, goldClaimed: false }, { potionId: 'tonic' }, { relicId: 'crown', relicClaimed: false }, { gold: 12, goldClaimed: true }]) {
        open(gift(some))
        expect(loot()).not.toBeNull()
        expect(layer()).not.toHaveAttribute('data-loot')
        cleanup()
      }
    })

    it.each([
      ['ふつうの戦闘', { cardPoolKind: 'Class', source: 'Battle' }, 'hero-plain'],
      ['強敵との戦闘', { cardPoolKind: 'Class', source: 'Elite' }, 'hero-elite'],
      ['ボスとの戦闘', { cardPoolKind: 'Class', source: 'Boss', isBossReward: true }, 'hero-boss'],
      ['イベント（ユニバーサルのカード）', { cardPoolKind: 'Universal', source: 'Event' }, 'universal-plain'],
      ['イベント（クラスとユニバーサルの両方から）', { cardPoolKind: 'Mixed', source: 'Event' }, 'mixed-plain'],
      ['イベント（主人公のプールから）', { cardPoolKind: 'Class', source: 'Event' }, 'hero-plain'],
      ['プールと出所を返さない、前のサーバー', { cardPoolKind: undefined, source: undefined }, 'hero-plain'],
    ] as const)('袋の表紙は、サーバーが言う中身と出所で決める: %s', (_name, facts, design) => {
      stand.motion = 'full'
      open(gift({ gold: 12, goldClaimed: false, ...facts }))
      expect(pack()).toBe(design)
    })
  })

  it('共有版ではボス報酬から帰還だけを選べる', () => {
    vi.stubEnv('PROD', true)
    try {
      open(reward({ isBossReward: true }))
      expect(screen.queryByText(/次の層/)).toBeNull()
      expect(screen.getByRole('button', { name: '帰還する' })).toBeEnabled()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('層のボスの報酬は、全部受け取っても勝手に閉じない（次の層へ進むか、帰るかを選ぶ）', async () => {
    const { onClose } = open(reward({ isBossReward: true, relicId: null, relicClaimed: true }))
    await press('ゴールド 400を受け取る')
    await wait(5000)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '次の層へ' })).toBeEnabled()
    await press('帰還する')
    expect(screen.getByRole('dialog', { name: '帰還する' })).toHaveTextContent('ランは終わります')
  })
})
