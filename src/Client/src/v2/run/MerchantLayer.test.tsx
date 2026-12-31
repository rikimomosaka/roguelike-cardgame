// 店の説明の出し方。用語の説明は、札の横ではなく、品を覆わない決まった場所に出る（置き場所そのものは、実画面で測った）。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MerchantInventoryDto, RunStateDto } from '../../api/types'
import { MERCHANT_LINES } from '../../presentation/merchantLines'
import { HOLD_MS } from '../ui/cardNote'
import { REST_MS } from '../ui/useRest'
import { MerchantLayer } from './MerchantLayer'
import type { RunTools } from './runTools'

const { trade, buy, sound } = vi.hoisted(() => ({ trade: vi.fn(), buy: vi.fn(), sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } }))
vi.mock('../../api/merchant', async original => ({ ...await original<typeof import('../../api/merchant')>(), buyFromMerchant: buy, tradeAtMerchant: trade }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => sound }))
vi.mock('../../hooks/useCardCatalog', () => {
  const card = (name: string, description: string, upgradedDescription: string | null) => ({ name, rarity: 1, cardType: 'Skill', cost: 1, description, upgradedDescription, effects: [] })
  const catalog = {
    guard: card('守り', '自身に[S:strength][N:1]を付与。', '自身に[S:strength][N:1]・[S:weak][N:1]を付与。'),
    last: card('締め', '[K:finisher]\n敵単体に[N:9]アタック。', null),
    plain: card('素振り', '敵単体に[N:7]アタック。', '敵単体に[N:9]アタック。'),
  }
  return {
    useCardCatalog: () => ({ names: { guard: '守り', last: '締め', plain: '素振り' }, catalog }),
    usePotionCatalog: () => ({ names: {}, catalog: { tonic: { name: '強壮薬', shape: '#/#', description: '味方単体に[S:strength][N:2]を付与。' } } }),
  }
})
vi.mock('../../hooks/useCharacterCatalog', () => ({
  useCharacterCatalog: () => ({ names: { default: 'セラ', enhancer_ceres: 'セレス' } }),
}))
vi.mock('../../hooks/useRelicCatalog', () => ({
  useRelicCatalog: () => ({ names: {}, catalog: { ember: { name: '残り火', effectText: '火が残る。' }, crown: { name: '王冠', effectText: '重い。' } } }),
}))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))

const offer = (kind: string, id: string) => ({ kind, id, price: 500, sold: false })
const inventory: MerchantInventoryDto = {
  cards: [offer('card', 'guard'), offer('card', 'last'), offer('card', 'plain')],
  relics: [offer('relic', 'ember'), { ...offer('relic', 'crown'), price: 900 }], potions: [offer('potion', 'tonic'), { ...offer('potion', 'gone'), sold: true }],
  discardSlotUsed: false, discardPrice: 500, leftSoFar: false,
} as MerchantInventoryDto

const card = (name: string) => screen.getByRole('button', { name })
/** 棚の品（札のほか）。 */
const good = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const buying = () => screen.queryByRole('button', { name: /^購入する/ })
/** 右の場所に出ている用語。 */
const terms = () => [...document.querySelectorAll('.kv-shop__terms dt')].map(term => term.textContent)
const words = () => document.querySelector('.kv-counter__say')!.textContent
const picked = () => document.querySelector('[aria-pressed="true"][data-card-id]')?.getAttribute('data-card-id') ?? null
const mouse = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 }
const finger = { pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, clientX: 50, clientY: 50 }
// React は、入る・出るの合図を pointerover・pointerout から作る。
let x = 100
/** カーソルが、品の上を動く。 */
const glide = (target: HTMLElement, by = 40) => { x += by; fireEvent.pointerMove(target, { ...mouse, clientX: x, clientY: 200 }) }
const enter = (target: HTMLElement) => { fireEvent.pointerOver(target, mouse); glide(target) }
const leave = (target: HTMLElement) => fireEvent.pointerOut(target, mouse)
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
/** カーソルを合わせて、止める。 */
const rest = (target: HTMLElement) => { enter(target); wait(REST_MS) }

function hold(target: HTMLElement) {
  fireEvent.pointerDown(target, finger)
  act(() => { vi.advanceTimersByTime(HOLD_MS + 20) })
  fireEvent.pointerUp(target, finger)
  fireEvent.click(target)
}

let again: (over?: Partial<RunTools>, stock?: MerchantInventoryDto) => void
beforeEach(() => {
  vi.useFakeTimers()
  buy.mockReset()
  const tools: RunTools = {
    accountId: 'alice', busy: false, run: { gold: 600, deck: [], backpack: { width: 3, height: 3, items: [] } } as unknown as RunStateDto,
    perform: async (_error, command) => { await command(); return true },
  }
  const view = (over: Partial<RunTools> = {}, stock = inventory) => <div className="kv-app"><MerchantLayer tools={{ ...tools, ...over }} inventory={stock} onClose={vi.fn()} /></div>
  const shown = render(view())
  again = (over, stock) => shown.rerender(view(over, stock))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('店の説明', () => {
  it('用語は、札の横ではなく、決まった場所に出す。離れても、選んだ品の分は残る。説明する用語が無い札では出さない', () => {
    rest(card('守り'))
    expect(terms()).toEqual(['攻勢'])
    expect(document.querySelector('.kv-cardnote')).toBeNull()
    leave(card('守り'))
    expect(terms()).toEqual(['攻勢'])
    rest(card('素振り'))
    expect(document.querySelector('.kv-shop__terms')!.childElementCount).toBe(0)
  })

  it('カーソルを合わせて止めるだけで、枠・名前・説明・用語・買うボタンが、一緒に替わる', () => {
    expect(words()).toContain('いらっしゃい')
    expect(buying()).toBeNull()
    rest(good('残り火'))
    expect(good('残り火')).toHaveAttribute('aria-pressed', 'true')
    expect(words()).toContain('残り火')
    expect(words()).toContain('火が残る。')
    expect(buying()).toHaveTextContent('残り火')
    expect(buying()).toHaveAccessibleName('購入する 残り火 500ゴールド')
    expect(buying()).toBeEnabled()
    leave(good('残り火'))
    rest(good('王冠'))
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1)
    expect(good('王冠')).toHaveAttribute('aria-pressed', 'true')
    expect(words()).not.toContain('残り火')
    expect(buying()).toHaveTextContent('王冠')
    expect(buying()).toHaveTextContent('あと300ゴールド不足')
    expect(buying()).toBeDisabled()
    leave(good('王冠'))
    rest(good('強壮薬'))
    expect(terms()).toEqual([])
    expect(document.querySelector('.kv-counter__desc + .kv-note dt')).toHaveTextContent('攻勢')
    expect(document.querySelector('.kv-counter .tip-shape')).toHaveTextContent('2マス')
    expect(words()).toContain('味方単体に攻勢2を付与。')
    // 押しても、選んだまま。
    fireEvent.click(good('強壮薬'))
    expect(good('強壮薬')).toHaveAttribute('aria-pressed', 'true')
    expect(buy).not.toHaveBeenCalled()
  })

  it('買うボタンへ向かう途中で通り過ぎた品には、替わらない。離れても、選んだ品のまま', () => {
    rest(card('守り'))
    leave(card('守り'))
    for (const name of ['残り火', '強壮薬']) {
      enter(good(name))
      // 上で動き続けている間は、止まったことにしない。
      for (let i = 0; i < 6; i++) {
        wait(REST_MS - 20)
        glide(good(name), 30)
      }
      leave(good(name))
      wait(1000)
      expect(picked()).toBe('guard')
      expect(buying()).toHaveAccessibleName('購入する 守り 500ゴールド')
    }
  })

  it('キーで進む時は、合わせた品に替わる。選ぶと、買うボタンへ移る。押したままにしても、買ったことにはならない', async () => {
    // jsdom は、ボタンでない物の :focus-visible を見分けられない。ここでは、移った物はみな、キーで移ったことにする。
    const matches = Element.prototype.matches
    const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function focused(this: Element, selector: string) {
      return matches.call(this, selector === ':focus-visible' ? ':focus' : selector)
    })
    act(() => { good('残り火').focus() })
    wait(REST_MS)
    expect(good('残り火')).toHaveAttribute('aria-pressed', 'true')
    act(() => { card('締め').focus() })
    expect(picked()).toBeNull()
    wait(REST_MS)
    expect(picked()).toBe('last')
    fireEvent.keyDown(card('締め'), { key: 'Enter' })
    expect(buying()).toHaveFocus()
    expect(fireEvent.keyDown(buying()!, { key: 'Enter', repeat: true })).toBe(false)
    expect(buy).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(buying()!) })
    expect(buy).toHaveBeenCalledExactlyOnceWith('alice', { kind: 'card', id: 'last' })
    spy.mockRestore()
  })

  it('指では、1 度押すと説明が決まり、買うのは別に押した時。動かしただけでは替わらない', async () => {
    fireEvent.pointerMove(good('残り火'), { ...finger, clientX: 80 })
    wait(1000)
    expect(buying()).toBeNull()
    fireEvent.click(good('残り火'), { detail: 1 })
    expect(words()).toContain('火が残る。')
    expect(buy).not.toHaveBeenCalled()
    fireEvent.click(good('残り火'), { detail: 1 })
    expect(words()).toContain('火が残る。')
    expect(buy).not.toHaveBeenCalled()
    fireEvent.pointerDown(buying()!, finger)
    await act(async () => { fireEvent.click(buying()!, { detail: 1 }) })
    expect(buy).toHaveBeenCalledExactlyOnceWith('alice', { kind: 'relic', id: 'ember' })
  })

  it('指の長押しは、手に取るのと同じ。離しても、もう一度長押ししても、選んだまま', () => {
    hold(card('守り'))
    expect(picked()).toBe('guard')
    expect(words()).toContain('自身に攻勢1を付与。')
    expect(terms()).toEqual(['攻勢'])
    hold(card('守り'))
    expect(picked()).toBe('guard')
    // ほかの所に触っても、選んだ札と、その説明は残る。
    fireEvent.pointerDown(document.querySelector('.kv-counter')!, finger)
    expect(picked()).toBe('guard')
    expect(terms()).toEqual(['攻勢'])
    hold(card('締め'))
    expect(picked()).toBe('last')
  })

  it('強化した姿と見比べられる。見比べていても、買うのは並んでいる札。選び直すと、元の姿に戻る', async () => {
    fireEvent.click(card('守り'))
    fireEvent.click(screen.getByRole('button', { name: '強化後を見る' }))
    expect(words()).toContain('守り＋')
    expect(words()).toContain('萎縮1を付与。')
    expect(terms()).toEqual(['攻勢', '萎縮'])
    expect(document.querySelector('[data-card-id="guard"] .card__desc')).toHaveTextContent('萎縮')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^購入する/ })) })
    expect(buy).toHaveBeenCalledExactlyOnceWith('alice', { kind: 'card', id: 'guard' })

    fireEvent.click(card('守り'))
    expect(words()).not.toContain('＋')
    fireEvent.click(screen.getByRole('button', { name: '強化後を見る' }))
    fireEvent.click(card('締め'))
    expect(screen.queryByRole('button', { name: /強化後を見る|戻す/ })).toBeNull()
    expect(document.querySelector('[data-card-id="guard"] .card__desc')).not.toHaveTextContent('萎縮')
  })
})

describe('買う', () => {
  const tap = (kind: typeof finger | typeof mouse = finger) => { fireEvent.pointerDown(buying()!, kind) }
  const release = () => act(async () => { if (buying()) fireEvent.click(buying()!, { detail: 1 }) })
  /** その品が売れた後の棚。 */
  const without = (id: string): MerchantInventoryDto => {
    const shelf = (offers: MerchantInventoryDto['relics']) => offers.map(item => item.id === id ? { ...item, sold: true } : item)
    return { ...inventory, relics: shelf(inventory.relics), potions: shelf(inventory.potions) }
  }

  it('何度押しても、買うのは 1 つ', async () => {
    let done = () => undefined as void
    buy.mockImplementation(() => new Promise<void>(resolve => { done = () => resolve() }))
    fireEvent.click(good('残り火'))
    for (let i = 0; i < 5; i++) { tap(); await release() }
    expect(buy).toHaveBeenCalledTimes(1)
    await act(async () => { done() })
    again({}, without('ember'))
    // 済んだら、選んだ品は外れる。
    expect(buying()).toBeNull()
    expect(words()).toContain('まいどあり')
  })

  it('空きがあれば確認せず購入し、売り切れた時に礼を言う', async () => {
    fireEvent.click(good('強壮薬'))
    tap()
    await release()
    again({}, without('tonic'))
    expect(buy).toHaveBeenCalledWith('alice', { kind: 'potion', id: 'tonic' })
    expect(words()).toContain('まいどあり')
    again({}, inventory)
    expect(good('強壮薬')).toBeEnabled()
    expect(words()).toContain('いらっしゃい')
  })

  it('空きが3マスでも縦に入らない品は確認し、キャンセルでは送らない', async () => {
    const items = [0, 1, 2].map(x => ({ id: x + 1, shape: '#/#', position: { x, y: 0 }, origin: 'Stored' }))
    again({ run: { gold: 600, deck: [], backpack: { width: 3, height: 3, items } } as unknown as RunStateDto })
    fireEvent.click(good('強壮薬'))
    tap()
    await release()
    expect(screen.getByRole('dialog', { name: '消耗品の購入' })).toHaveTextContent('バックパックがいっぱいですが購入しますか？')
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(buy).not.toHaveBeenCalled()
    tap()
    await release()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '購入する（500ゴールド）' })))
    expect(buy).toHaveBeenCalledOnce()
    expect(buy).toHaveBeenCalledWith('alice', { kind: 'potion', id: 'tonic', confirmFull: true })
  })

  it.each([
    ['品', () => fireEvent.click(good('強壮薬'))],
    ['値段', () => again({}, { ...inventory, relics: [{ ...inventory.relics[0], price: 550 }, inventory.relics[1]] })],
    ['手持ち', () => again({ run: { gold: 520, deck: [] } as unknown as RunStateDto })],
  ])('押し始めてから離すまでに%sが変わっていたら、買わない', async (_what, change) => {
    fireEvent.click(good('残り火'))
    tap()
    change()
    await release()
    expect(buy).not.toHaveBeenCalled()
    // 押し直せば買える。
    tap()
    await release()
    expect(buy).toHaveBeenCalledTimes(1)
  })

  it('売り切れたら、買うボタンも消える。通信中・足りない時は、押せない', async () => {
    fireEvent.click(good('残り火'))
    again({ busy: true })
    expect(buying()).toBeDisabled()
    again({}, { ...inventory, relics: [{ ...inventory.relics[0], sold: true }, inventory.relics[1]] })
    expect(buying()).toBeNull()
    fireEvent.click(good('王冠'))
    expect(buying()).toBeDisabled()
    expect(good('gone')).toBeDisabled()
  })

  it('指で長く押してから離した時は、買わない。マウスなら、ゆっくり押しても買える', async () => {
    fireEvent.click(good('残り火'))
    tap()
    wait(HOLD_MS + 50)
    await release()
    expect(buy).not.toHaveBeenCalled()
    tap(mouse)
    wait(HOLD_MS + 50)
    await release()
    expect(buy).toHaveBeenCalledTimes(1)
  })
})

describe('虚飾の廃都の店員', () => {
  const { human, machine } = MERCHANT_LINES
  const visit = (gold: number, patternId: string | null = 'kyoshoku'): Partial<RunTools> => ({
    map: { patternId }, run: { currentAct: 2, gold, deck: [], backpack: { width: 3, height: 3, items: [] } } as unknown as RunStateDto,
  })
  const discard = () => document.querySelector<HTMLElement>('.kv-discard')!

  it('入った時・買った後・削除の額が足りない時・もう削除した時の全部で、機械の言葉だけを話す', async () => {
    const onlyMachine = () => expect(document.body.textContent).not.toMatch(/いらっしゃい|まいどあり|足りないね|頼みました/)
    again(visit(600))
    expect(words()).toContain(machine.greeting)
    onlyMachine()

    fireEvent.click(good('残り火'))
    await act(async () => { fireEvent.click(buying()!) })
    const sold = { ...inventory, relics: [{ ...inventory.relics[0], sold: true }, inventory.relics[1]] }
    again(visit(100), sold)
    expect(words()).toContain(machine.thanks)
    onlyMachine()

    // 足りない額は、今の手持ちから出す（500 − 100）。
    fireEvent.click(discard())
    expect(words()).toContain(machine.refused(400))
    onlyMachine()

    again(visit(100), { ...sold, discardSlotUsed: true })
    expect(discard()).toHaveTextContent(machine.discardUsed)
    onlyMachine()
  })

  it('同じ第2層でも、地図のパターンが無い旧セーブでは、今までの商人が話す', () => {
    again(visit(100, null))
    expect(words()).toContain(human.greeting)
    fireEvent.click(discard())
    expect(words()).toContain(human.refused(400))
    again(visit(100, null), { ...inventory, discardSlotUsed: true })
    expect(discard()).toHaveTextContent(human.discardUsed)
  })
})

describe('ソロとルームの取引', () => {
  const party = (stock = inventory, other = inventory) => ({
    currentAct: 1, currentNodeId: 23, gold: 600, activeMerchant: stock, deck: [{ id: 'guard', upgraded: true }],
    backpack: { width: 3, height: 3, items: [] },
    room: { myMemberId: 'a', seats: [{ memberId: 'a', accountId: 'alice', connected: true }, { memberId: 'b', accountId: 'bob', connected: true }] },
    partyMembers: [
      { memberId: 'a', characterId: 'default', controlMode: 'Human', activeMerchant: stock },
      { memberId: 'b', characterId: 'enhancer_ceres', controlMode: 'Human', activeMerchant: other, relics: [] },
    ],
  }) as unknown as RunStateDto
  const ask = { tradeId: 'unique', kind: 'card' as const, id: 'guard', price: 500, recipientId: null, expiresAt: '2026-12-26T14:20:00Z' }
  const choose = async (name: string) => act(async () => { fireEvent.click(card(name)) })
  beforeEach(() => { trade.mockReset() })

  it('ソロのねだりは全員に届く。キャラを替えると本人だけが取り消せ、支払い後は消える', async () => {
    const run = { ...party(), room: null }
    const [a, b] = run.partyMembers!
    run.partyMembers = [a, b, { ...a, memberId: 'c', controlMode: 'Cpu' }, { ...b, memberId: 'd' }]
    again({ run, me: 'b' })
    rest(card('守り'))
    await choose('ねだる')
    expect(screen.queryByRole('dialog', { name: '支払う味方を選ぶ' })).toBeNull()
    expect(trade).toHaveBeenCalledWith('alice', 1, 23, { path: 'reserve', item: { kind: 'card', id: 'guard', price: 500 } })
    const held = { ...inventory, trades: [{ ...ask, expiresAt: new Date(Date.now() + 120000).toISOString() }] }
    const pending = { ...run, partyMembers: run.partyMembers.map(m => m === b ? { ...m, activeMerchant: held } : m) }
    again({ run: { ...pending, activeMerchant: held }, me: 'b' }, held)
    expect(card('ねだる')).toBeDisabled()
    expect(screen.queryByText('支払う')).toBeNull()
    await choose('取り消す')
    expect(trade).toHaveBeenLastCalledWith('alice', 1, 23, expect.objectContaining({ action: 'cancel' }))
    for (const me of ['a', 'c', 'd']) {
      again({ run: { ...pending, gold: me === 'a' ? 0 : 600 }, me })
      expect(screen.getByRole('region', { name: '味方との取引' })).toHaveTextContent('セレス からのお願い')
      expect(screen.queryByText('取り消す')).toBeNull()
      if (me === 'a') expect(card('ゴールド不足')).toBeDisabled()
      else expect(card('支払う')).toBeEnabled()
    }
    await choose('支払う')
    expect(trade).toHaveBeenLastCalledWith('alice', 1, 23, expect.objectContaining({ action: 'pay', tradeId: ask.tradeId }))
    again({ run, me: 'd' })
    expect(screen.queryByText('支払う')).toBeNull()
  })

  it('ソロの贈り物は相手が承認する。2分たつと購入ロックも外れる', async () => {
    const run = { ...party(), room: null }
    again({ run, me: 'a' })
    rest(card('守り'))
    await choose('おごる')
    await choose('セレス')
    expect(trade).toHaveBeenCalledWith('alice', 1, 23, { path: 'reserve', recipientId: 'b', item: { kind: 'card', id: 'guard', price: 500 } })
    const held = { ...inventory, trades: [{ ...ask, recipientId: 'b', expiresAt: new Date(Date.now() + 120000).toISOString() }] }
    const waiting = { ...party(held), room: null }
    again({ run: { ...waiting, activeMerchant: inventory }, me: 'b' })
    await choose('受け取る')
    expect(trade).toHaveBeenLastCalledWith('alice', 1, 23, expect.objectContaining({ action: 'accept' }))
    again({ run: waiting, me: 'a' }, held)
    expect(buying()).toBeDisabled()
    wait(120001)
    expect(buying()).toBeEnabled()
    expect(screen.queryByText('取り消す')).toBeNull()
  })

  it('CPUへの贈り物は受取人の満杯を明示し、了承後に限って決済する', async () => {
    const run = party()
    run.partyMembers = run.partyMembers!.map(m => m.memberId === 'b'
      ? { ...m, gold: 300, controlMode: 'Cpu', backpack: { ...run.backpack, height: 1 } } : m)
    again({ run })
    rest(good('強壮薬'))
    await choose('おごる')
    expect(screen.getByText(/セレスのバックパックがいっぱい/)).toBeInTheDocument()
    expect(trade).not.toHaveBeenCalled()
    await choose('セレス（300 G）了承して決済')
    expect(trade).toHaveBeenCalledWith('alice', 1, 23, expect.objectContaining({
      recipientId: 'b', immediateMemberId: 'b', confirmFull: true,
    }))
  })

  it('1人では隠れ、ルームでは所持金が足りなくてもねだれる', async () => {
    rest(good('王冠'))
    expect(screen.queryByText('ねだる')).toBeNull()
    again({ run: party() })
    expect(card('おごる')).toBeDisabled()
    await choose('ねだる')
    expect(trade).toHaveBeenCalledWith('alice', 1, 23, { path: 'reserve', item: { kind: 'relic', id: 'crown', price: 900 } })
  })

  it('相手を指定して初めて提示し、予約中は購入・二重提示を止める', async () => {
    again({ run: party() })
    rest(card('守り'))
    await choose('おごる')
    expect(trade).not.toHaveBeenCalled()
    await choose('bob')
    expect(trade).toHaveBeenCalledWith('alice', 1, 23, { path: 'reserve', recipientId: 'b', item: { kind: 'card', id: 'guard', price: 500 } })
    const held = { ...inventory, trades: [{ ...ask, recipientId: 'b' }] }
    again({ run: party(held) }, held)
    expect(buying()).toBeDisabled()
    expect(card('ねだる')).toBeDisabled()
    await choose('取り消す')
    expect(trade).toHaveBeenLastCalledWith('alice', 1, 23, expect.objectContaining({ action: 'cancel', tradeId: 'unique' }))
  })

  it.each([true, false])('カード削除には取引を付けない（ルーム=%s）', room => {
    const run = party()
    again({ run: room ? run : { ...run, room: null } })
    expect(screen.queryByText(/ねだる|おごる/)).toBeNull()
    expect(document.querySelector('.kv-discard')).toBeEnabled()
  })

  it('依頼と贈答で本人のアイコン、名前、商品、価格と決済ボタンを切り替える', async () => {
    again({ run: party(inventory, { ...inventory, trades: [ask] }) })
    expect(screen.getByAltText('bob')).toHaveAttribute('src', expect.stringContaining('enhancer_ceres'))
    expect(screen.getByText('500 G')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '味方との取引' })).toHaveTextContent('守り')
    await choose('支払う')
    expect(trade).toHaveBeenCalledWith('alice', 1, 23, expect.objectContaining({ action: 'pay', tradeId: 'unique', price: 500 }))
    again({ run: party(inventory, { ...inventory, trades: [{ ...ask, recipientId: 'a' }] }) })
    await choose('受け取る')
    expect(trade).toHaveBeenLastCalledWith('alice', 1, 23, expect.objectContaining({ action: 'accept' }))
    again({ run: party() })
    expect(screen.queryByText('受け取る')).toBeNull()
  })
})
