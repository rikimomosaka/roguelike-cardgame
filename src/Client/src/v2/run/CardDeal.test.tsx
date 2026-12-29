// カードパックを開けて、裏向きの札を自分でめくっていく所。
// 段階（未開封 → 配る → めくる → 選ぶ）が混ざらないこと: 連打しても、なぞっても、めくった勢いで札を選んでしまわない。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MotionLevel } from '../../presentation'
import type { Luck } from '../fx/luck'
import type { PixelFx } from '../fx/pixelFx'
import { CardDeal } from './CardDeal'
import {
  CRY_MS, dealBeats, EDGE_MS, finishHoldMs, FLIP_ALL_MS, GUARD_MS, holdMs, omenOf, packTellOf, SHOWN_MS, SWEEP_MS, TEAR_MS, TURN_MS, type Omen, type PackTell,
} from './packShow'

const { stand } = vi.hoisted(() => {
  const card = (rarity: number, description = '') => ({ name: `札${rarity}`, rarity, cardType: 'Attack', cost: 1, description, effects: [] })
  return {
    stand: {
      motion: 'full' as MotionLevel,
      cards: { common: card(1), plain: card(1), rare: card(2, '[P:calm]を得る。'), epic: card(3), legend: card(4) } as Record<string, unknown> | null,
      sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() },
    },
  }
})
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: stand.motion }),
}))
vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {}, catalog: stand.cards }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { default: 'セラ' }, catalog: null }) }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))

let round = 0
/** index 枚目（よさ luck）が、その見せ方になる名前。 */
function keyWith(luck: Luck, omen: Omen, index = 0): string {
  for (;;) {
    const key = `deal-test-${++round}`
    if (omenOf(luck, `${key}#${index}`) === omen) return key
  }
}

/** その中身（札のよさ）の袋が、その先バレになる名前。 */
function keyWithTell(lucks: readonly Luck[], tell: PackTell): string {
  for (;;) {
    const key = `deal-test-${++round}`
    if (packTellOf(lucks, key) === tell) return key
  }
}

function deal(hand: string, { showKey = `deal-test-${++round}`, busy = false, side = undefined as ReactNode } = {}) {
  const onPick = vi.fn()
  const onOpen = vi.fn()
  // 本物の画面と同じく、報酬の下には、見えない地図が控えている。
  const view = (over = {}) => (
    <div className="kv-stage kv-app">
      <main className="kv-run" data-layer="reward">
        <div className="kv-map" />
        <section className="kv-scene kv-scene--reward"><div className="kv-reward">
          <section className="kv-reward__loot"><p>受け取る物</p><button type="button">受け取る</button></section>
          <section className="kv-reward__cards">
            <CardDeal hand={hand} showKey={showKey} characterId="default" picked={null} busy={busy} fxRef={createRef<PixelFx>()} onPick={onPick} onOpen={onOpen} side={side} {...over}>
              <button type="button">デッキに加える</button>
            </CardDeal>
          </section>
        </div></section>
      </main>
    </div>
  )
  const shown = render(view())
  return { onPick, onOpen, showKey, again: (over = {}) => shown.rerender(view(over)) }
}

const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const fan = () => document.querySelector<HTMLElement>('.kv-reward__fan')!
const stage = () => fan().dataset.stage
const slots = () => [...document.querySelectorAll<HTMLElement>('.kv-deal')]
const faces = () => slots().map(slot => slot.dataset.face)
const pack = () => screen.getByRole('button', { name: 'カードパックを開ける' })
const takeRow = () => screen.queryByRole('button', { name: 'デッキに加える' })
/** 閉じた袋のまわりに立っている気配。 */
const packAuras = () => document.querySelectorAll('.kv-pack__aura')
/** 名乗っている札（何枚目か・字）。 */
const cries = () => slots().flatMap((slot, index) => {
  const cry = slot.querySelector('.kv-cry')
  return cry ? [`${index}:${cry.textContent}`] : []
})
const heard = () => stand.sound.se.mock.calls.map(([cue]) => cue as string)
const revealed = () => heard().filter(cue => cue.startsWith('reveal'))

/** マウスで押す（detail が 0 の click は、キーで押した時の物）。 */
const click = (target: Element) => {
  fireEvent.pointerDown(target, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 })
  fireEvent.pointerUp(window, { pointerId: 1, pointerType: 'mouse' })
  fireEvent.click(target, { detail: 1 })
}
const back = (index: number) => slots()[index].querySelector('.kv-deal__back')!
/** 袋を押して、裏向きに配られるまで。 */
function openPack() {
  click(pack())
  wait(TEAR_MS)
  wait(dealBeats(slots().length, stand.motion).end)
}

/** 札と袋の置き場所（jsdom では大きさが決まらないので、ここで決める）。 */
const PACK_BOX = { left: 700, top: 200, width: 200, height: 294 }
const cardBox = (index: number) => ({ left: 400 + index * 200, top: 220, width: 180, height: 260 })
type At = { x: number; y: number }
const inCard = (index: number): At => ({ x: cardBox(index).left + 90, y: 350 })
const pointer = (kind: 'mouse' | 'touch', at: At, id = 1) => ({ pointerId: id, pointerType: kind, isPrimary: id === 1, button: 0, buttons: 1, clientX: at.x, clientY: at.y })
const down = (target: Element, at: At, kind: 'mouse' | 'touch' = 'touch') => fireEvent.pointerDown(target, pointer(kind, at))
const move = (at: At, kind: 'mouse' | 'touch' = 'touch') => act(() => { fireEvent.pointerMove(window, pointer(kind, at)) })
const up = (at: At, kind: 'mouse' | 'touch' = 'touch') => act(() => { fireEvent.pointerUp(window, { ...pointer(kind, at), buttons: 0 }) })
/** 札や袋のまわりの、何も無い所。 */
const field = () => document.querySelector('.kv-reward')!
/** from から to まで払う。steps = 途中で届く、動いた知らせの数（0 = 離した知らせだけ）。 */
function swipe(target: Element, from: At, to: At, { steps = 6, kind = 'touch' as 'mouse' | 'touch' } = {}) {
  down(target, from, kind)
  for (let i = 1; i <= steps; i++) move({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }, kind)
  up(to, kind)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box(this: Element) {
    const { left, top, width, height } = this.matches('.kv-pack') ? PACK_BOX : this.matches('.kv-deal') ? cardBox(slots().indexOf(this as HTMLElement)) : { left: 0, top: 0, width: 0, height: 0 }
    return DOMRect.fromRect({ x: left, y: top, width, height })
  })
  window.innerWidth = 1280
  window.innerHeight = 720
  stand.motion = 'full'
  stand.sound.se.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('カードパックを開けて、1 枚ずつめくる', () => {
  it('閉じた袋 → 裏向きに配る → 1 枚ずつめくる → 全部表になってから選ぶ、の順に進む', () => {
    const { onOpen, onPick } = deal('common|rare|plain')
    wait(5000)
    expect(stage()).toBe('sealed')
    expect(heard()).toEqual([])
    expect(takeRow()).toBeNull()

    click(pack())
    expect(stage()).toBe('tearing')
    wait(TEAR_MS)
    expect(stage()).toBe('dealing')
    wait(dealBeats(3, 'full').end)
    expect(stage()).toBe('backs')
    expect(screen.queryByRole('button', { name: 'カードパックを開ける' })).toBeNull()
    expect(faces()).toEqual(['back', 'back', 'back'])
    // 放っておいても、ひとりでにはめくれない。
    wait(5000)
    expect(faces()).toEqual(['back', 'back', 'back'])

    click(back(2))
    expect(faces()).toEqual(['back', 'back', 'face'])
    wait(SHOWN_MS)
    click(back(0))
    wait(SHOWN_MS)
    click(back(1))
    expect(faces()).toEqual(['face', 'face', 'face'])
    expect(onOpen).not.toHaveBeenCalled()
    wait(SHOWN_MS)
    expect(cries()).toEqual(['1:レア！'])
    expect(stage()).toBe('backs')
    expect(takeRow()).toBeNull()
    wait(GUARD_MS)
    expect(stage()).toBe('open')
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(takeRow()).not.toBeNull()
    expect(onPick).not.toHaveBeenCalled()

    click(screen.getByRole('button', { name: 'rare' }))
    expect(onPick).toHaveBeenCalledExactlyOnceWith('rare')
  })

  it('同じ所を押し続けるだけで、左から全部めくれる。押している間は、選べるようにならない', () => {
    const { onPick } = deal('legend|common|epic|rare')
    for (let i = 0; i < 40; i++) {
      // 押している所にある物（はじめは袋、次は 1 枚目の札）。
      click(stage() === 'sealed' || stage() === 'tearing' ? pack() : slots()[0])
      wait(150)
    }
    expect(faces()).toEqual(['face', 'face', 'face', 'face'])
    expect(stage()).toBe('backs')
    expect(onPick).not.toHaveBeenCalled()
    wait(GUARD_MS)
    expect(stage()).toBe('open')
    expect(onPick).not.toHaveBeenCalled()
    click(screen.getByRole('button', { name: 'legend' }))
    expect(onPick).toHaveBeenCalledExactlyOnceWith('legend')
  })

  it('もう表の札を押すと、残りの左の札がめくれる（ほかの候補を見る前に、選んだことにはしない）', () => {
    const { onPick } = deal('common|rare|plain')
    openPack()
    click(back(1))
    wait(SHOWN_MS)
    click(slots()[1])
    expect(faces()).toEqual(['face', 'face', 'back'])
    expect(onPick).not.toHaveBeenCalled()
  })

  it.each([1, 2, 3, 4, 5])('%i 枚でも、同じ段階を踏む', (count) => {
    const { onOpen, onPick } = deal(Array.from({ length: count }, (_, i) => i % 2 ? 'plain' : 'common').join('|'))
    openPack()
    expect(faces()).toEqual(Array(count).fill('back'))
    for (let i = 0; i < count; i++) {
      expect(stage()).toBe('backs')
      click(back(i))
      wait(SHOWN_MS)
    }
    wait(GUARD_MS)
    expect(stage()).toBe('open')
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('キーだけでも進められる。押す物は、次の札へ、最後は選べる札へ移っていく', () => {
    deal('common|rare')
    pack().focus()
    fireEvent.click(pack())
    wait(TEAR_MS)
    wait(dealBeats(2, 'full').end)
    expect(back(0)).toHaveFocus()
    fireEvent.click(back(0))
    wait(SHOWN_MS)
    expect(back(1)).toHaveFocus()
    fireEvent.click(back(1))
    wait(SHOWN_MS + GUARD_MS)
    expect(screen.getByRole('button', { name: 'common' })).toHaveFocus()
  })
})

describe('指で裂く', () => {
  const start = { x: 710, y: 230 }
  const at = (part: number): At => ({ x: 710 + 190 * part, y: 234 })

  it.each(['mouse', 'touch'] as const)('%s: 少しだけ引いて離すと、閉じたまま。離した後の click でも開かない', (kind) => {
    deal('common|rare')
    down(pack(), start, kind)
    move(at(0.2), kind)
    expect(heard()).toContain('tear')
    wait(400)
    up(at(0.2), kind)
    fireEvent.click(pack(), { detail: 1 })
    wait(2000)
    expect(stage()).toBe('sealed')
    // 次に押せば、いつもどおり開く。
    click(pack())
    expect(stage()).toBe('tearing')
  })

  it('半分ほど裂いて離すと、残りはひとりでに裂けて開く。右の端から引いてもよい', () => {
    deal('common|rare')
    down(pack(), { x: 890, y: 230 })
    move({ x: 890 - 190 * 0.6, y: 236 })
    wait(400)
    up({ x: 890 - 190 * 0.6, y: 236 })
    expect(stage()).toBe('tearing')
    wait(TEAR_MS)
    expect(stage()).toBe('dealing')
  })

  it('端まで裂ききると、離す前に開く', () => {
    deal('common|rare')
    down(pack(), start)
    move(at(0.5))
    move(at(1))
    expect(stage()).toBe('dealing')
    up(at(1))
    wait(1000)
    expect(faces()).toEqual(['back', 'back'])
  })

  it('さっと払うと、短くても開く', () => {
    deal('common|rare')
    down(pack(), start)
    move(at(0.16))
    wait(60)
    up(at(0.24))
    expect(stage()).toBe('tearing')
  })

  it.each([
    ['指を取り上げられた', () => fireEvent.pointerCancel(window, pointer('touch', { x: 0, y: 0 }))],
    ['途中で画面の大きさが変わった', () => fireEvent(window, new Event('resize'))],
    ['よそへ移った', () => fireEvent(window, new Event('blur'))],
    ['途中で地図を開いた', () => {
      document.querySelector('.kv-run')!.setAttribute('data-peek', 'true')
      move(at(0.72))
    }],
  ])('%sら、裂くのをやめて閉じたまま', (_why, stop) => {
    deal('common|rare')
    down(pack(), start)
    move(at(0.7))
    act(() => { stop() })
    up(at(0.7))
    wait(2000)
    expect(stage()).toBe('sealed')
  })

  // 袋は x 700〜900・y 200〜494。短い辺の半分（100）まで外から、始められる。
  it.each([
    ['左から右へ', { x: 610, y: 300 }, { x: 960, y: 310 }],
    ['右から左へ', { x: 990, y: 300 }, { x: 640, y: 290 }],
    ['上のすき間から、斜めに', { x: 640, y: 150 }, { x: 860, y: 300 }],
  ])('袋の外の近くから始めて、上を横に通り抜ければ裂ける（%s）', (_way, from, to) => {
    for (const kind of ['touch', 'mouse'] as const) for (const steps of [12, 1, 0]) {
      deal('common|rare')
      swipe(field(), from, to, { steps, kind })
      expect(stage(), `${kind} ${steps}`).toMatch(/tearing|dealing/)
      wait(2000)
      // 開けるのに使った指では、出てきた札をめくらない。
      expect(faces()).toEqual(['back', 'back'])
      cleanup()
    }
  })

  it('ゆっくり通り抜けてもよい。幅の 4 分の 1 より短ければ、閉じたまま', () => {
    deal('common|rare')
    down(field(), { x: 620, y: 300 })
    move({ x: 700 + 200 * 0.2, y: 300 })
    wait(900)
    up({ x: 700 + 200 * 0.2, y: 300 })
    wait(1000)
    expect(stage()).toBe('sealed')
    down(field(), { x: 620, y: 300 })
    move({ x: 720, y: 300 })
    wait(900)
    move({ x: 700 + 200 * 0.3, y: 300 })
    wait(900)
    up({ x: 700 + 200 * 0.3, y: 300 })
    expect(stage()).toBe('tearing')
  })

  it.each([
    ['遠すぎる所から', () => swipe(field(), { x: 560, y: 300 }, { x: 900, y: 300 })],
    ['縦に', () => swipe(field(), { x: 790, y: 130 }, { x: 860, y: 480 })],
    ['隣のボタンの上から', () => swipe(screen.getByRole('button', { name: '受け取る' }), { x: 640, y: 300 }, { x: 900, y: 300 })],
    ['下のボタンの上から', () => swipe(screen.getByRole('button', { name: 'パック開封' }), { x: 800, y: 560 }, { x: 900, y: 480 })],
    ['別に開いた窓の上から', () => {
      const sheet = document.querySelector('.kv-stage')!.appendChild(Object.assign(document.createElement('div'), { className: 'kv-sheet' }))
      swipe(sheet, { x: 640, y: 300 }, { x: 900, y: 300 })
      sheet.remove()
    }],
    ['ボタンを押さずに、マウスを動かしただけ', () => { for (const x of [620, 760, 960]) fireEvent.pointerMove(window, { ...pointer('mouse', { x, y: 300 }), buttons: 0 }) }],
    ['舞台の外で離した', () => swipe(field(), { x: 640, y: 300 }, { x: 780, y: -40 }, { steps: 2 })],
  ])('%sでは、裂けない', (_why, go) => {
    deal('common|rare')
    go()
    wait(1000)
    expect(stage()).toBe('sealed')
  })

  it('途中で別の指が触れたら、裂くのをやめる', () => {
    deal('common|rare')
    down(field(), { x: 620, y: 300 })
    move({ x: 800, y: 300 })
    fireEvent.pointerDown(field(), pointer('touch', { x: 500, y: 500 }, 2))
    up({ x: 960, y: 300 })
    wait(1000)
    expect(stage()).toBe('sealed')
  })
})

describe('裏の札をなぞる', () => {
  it.each(['mouse', 'touch'] as const)('%s: 通った札が、続けて表になる。離しても、札を選ばない', (kind) => {
    const { onPick } = deal('common|rare|plain|common')
    openPack()
    down(back(0), inCard(0), kind)
    move(inCard(2), kind)
    wait(0)
    expect(faces()).toEqual(['face', 'back', 'back', 'back'])
    wait(SWEEP_MS)
    expect(faces()).toEqual(['face', 'face', 'back', 'back'])
    wait(SWEEP_MS)
    expect(faces()).toEqual(['face', 'face', 'face', 'back'])
    up(inCard(2), kind)
    fireEvent.click(fan(), { detail: 1 })
    wait(1000)
    // なぞっていない札は、裏のまま。
    expect(faces()).toEqual(['face', 'face', 'face', 'back'])
    expect(onPick).not.toHaveBeenCalled()
  })

  // 札は x 400 + 200n から幅 180・y 220〜480。
  it.each([['左から', [0, 1, 2]], ['右から', [2, 1, 0]]] as const)('離れた所から始めて、上を通り抜けた札だけが、通った順に 1 度ずつめくれる（%s）', (_way, order) => {
    const [from, to] = [{ x: 330, y: 330 }, { x: 1010, y: 350 }]
    for (const steps of [16, 1, 0]) {
      const { onPick } = deal('common|rare|plain')
      openPack()
      const turned: number[] = []
      swipe(field(), order[0] === 0 ? from : to, order[0] === 0 ? to : from, { steps })
      wait(0)
      for (let i = 0; i < 6; i++) {
        faces().forEach((face, index) => { if (face === 'face' && !turned.includes(index)) turned.push(index) })
        wait(SWEEP_MS)
      }
      expect(turned, `${steps}`).toEqual(order)
      expect(heard().filter(cue => cue === 'flip')).toHaveLength(3)
      wait(2000)
      expect(onPick).not.toHaveBeenCalled()
      stand.sound.se.mockClear()
      cleanup()
    }
  })

  it('受け取る物の窓に掛かった所からでも、札の近くなら始められる', () => {
    deal('common|rare|plain')
    openPack()
    swipe(document.querySelector('.kv-reward__loot p')!, { x: 330, y: 330 }, { x: 500, y: 330 })
    wait(1000)
    expect(faces()).toEqual(['face', 'back', 'back'])
  })

  it('かすっただけの札・縦に通った札は、めくれない。もうめくった札は、もう一度めくれない', () => {
    deal('common|rare|plain')
    openPack()
    // 2 枚目の端に、幅の 4 分の 1 より短く入った所で離す。
    swipe(field(), { x: 340, y: 330 }, { x: 600 + 180 * 0.2, y: 330 })
    wait(1000)
    expect(faces()).toEqual(['face', 'back', 'back'])
    swipe(field(), { x: 690, y: 150 }, { x: 760, y: 540 })
    wait(1000)
    expect(faces()).toEqual(['face', 'back', 'back'])
    const flips = () => heard().filter(cue => cue === 'flip').length
    const before = flips()
    swipe(field(), { x: 340, y: 330 }, { x: 760, y: 330 })
    wait(1000)
    expect(faces()).toEqual(['face', 'face', 'back'])
    expect(flips()).toBe(before + 1)
  })

  it('最後の札までなぞり、押したまま待っても、離した所の札は選ばれない', () => {
    const { onPick } = deal('common|rare')
    openPack()
    down(back(0), inCard(0), 'mouse')
    move(inCard(1), 'mouse')
    wait(2000)
    expect(stage()).toBe('open')
    up(inCard(1), 'mouse')
    fireEvent.click(screen.getByRole('button', { name: 'rare' }), { detail: 1 })
    expect(onPick).not.toHaveBeenCalled()
    click(screen.getByRole('button', { name: 'rare' }))
    expect(onPick).toHaveBeenCalledExactlyOnceWith('rare')
  })
})

describe('よい札', () => {
  it.each([[2, 'epic', 'plain'], [2, 'epic', 'aura'], [2, 'epic', 'burst'], [3, 'legend', 'aura'], [3, 'legend', 'burst']] as const)(
    'よさ %i の %s（%s）は、横を向いたまま止まって光をため、それから開く', (luck, id, omen) => {
      deal(id, { showKey: keyWith(luck, omen) })
      openPack()
      // 裏のうちから気配が立つのは、そう決まった札だけ。
      expect(document.querySelectorAll('.kv-deal__aura')).toHaveLength(omen === 'aura' ? 1 : 0)
      click(back(0))
      expect(faces()).toEqual(['hold'])
      expect(document.querySelectorAll('.kv-deal__aura')).toHaveLength(0)
      wait(EDGE_MS)
      expect(heard()).toContain('omen')
      expect(revealed()).toEqual([])
      wait(holdMs(luck, omen, 'full') - 1)
      expect(faces()).toEqual(['hold'])
      wait(1)
      expect(faces()).toEqual(['face'])
      expect(slots()[0]).toHaveAttribute('data-held')
      expect(revealed()).toEqual([`reveal${luck}`])
      expect(heard().filter(cue => cue === 'jackpot')).toHaveLength(luck === 3 ? 1 : 0)
      // めくり始めてから表になりきるまで、1 秒を超えない。
      expect(holdMs(luck, omen, 'full') + TURN_MS).toBeLessThanOrEqual(1000)
    })

  it('エピックは、裏のうちに何も無くても、めくる時には短く止まる（裏のうちは、ふつうの札と見分けがつかない）', () => {
    deal('epic|common', { showKey: keyWith(2, 'plain') })
    openPack()
    expect(document.querySelectorAll('.kv-deal__aura')).toHaveLength(0)
    click(back(0))
    expect(faces()).toEqual(['hold', 'back'])
    expect(document.querySelectorAll('.kv-deal__blade')).toHaveLength(1)
    wait(EDGE_MS + holdMs(2, 'plain', 'full') - 1)
    expect(faces()).toEqual(['hold', 'back'])
    expect(revealed()).toEqual([])
    wait(1)
    expect(faces()).toEqual(['face', 'back'])
    expect(revealed()).toEqual(['reveal2'])
    // 光があふれる見せ方より、短い。
    expect(holdMs(2, 'plain', 'full')).toBeLessThan(holdMs(2, 'burst', 'full'))
  })

  it('レア以下の札は、止まらずにめくれる。光が立つことも無い', () => {
    for (let i = 0; i < 12; i++) {
      deal('common|rare')
      openPack()
      expect(document.querySelectorAll('.kv-deal__aura')).toHaveLength(0)
      click(back(0))
      click(back(1))
      expect(faces()).toEqual(['face', 'face'])
      expect(document.querySelectorAll('.kv-deal__blade')).toHaveLength(0)
      expect(heard()).not.toContain('omen')
      cleanup()
    }
  })

  it('よい札をまとめてなぞると、順に待たせずに、重なって止まる。合図の音は 1 度だけで、最初の 1 枚から 1 秒で全部が表になる', () => {
    const { onPick, onOpen } = deal('legend|epic|legend|epic')
    openPack()
    down(back(0), inCard(0), 'mouse')
    move(inCard(3), 'mouse')
    wait(0)
    expect(faces()).toEqual(['hold', 'back', 'back', 'back'])
    wait(SWEEP_MS * 3)
    expect(faces()).toEqual(['hold', 'hold', 'hold', 'hold'])
    up(inCard(3), 'mouse')
    // 表が開ききる分（TURN_MS - EDGE_MS）だけ前には、どの札も開き始めている。
    wait(FLIP_ALL_MS - (TURN_MS - EDGE_MS) - SWEEP_MS * 3)
    expect(faces()).toEqual(['face', 'face', 'face', 'face'])
    expect(heard().filter(cue => cue === 'omen')).toHaveLength(1)
    expect(revealed().sort()).toEqual(['reveal2', 'reveal2', 'reveal3', 'reveal3'])
    expect(onOpen).not.toHaveBeenCalled()
    wait(GUARD_MS)
    expect(stage()).toBe('open')
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('止まっている札をもう一度押すと、待たずに開く。光と音は 1 度だけ', () => {
    deal('legend|common', { showKey: keyWith(3, 'burst') })
    openPack()
    click(back(0))
    wait(EDGE_MS + 40)
    click(slots()[0])
    expect(faces()).toEqual(['face', 'back'])
    wait(5000)
    expect(revealed()).toEqual(['reveal3'])
    expect(heard().filter(cue => cue === 'jackpot')).toHaveLength(1)
  })

  it('名乗るのは、いつも 1 枚。よい方が残り、しばらくすると消える', () => {
    const showKey = keyWith(3, 'aura', 1)
    deal('rare|legend|rare', { showKey })
    openPack()
    click(back(0))
    wait(SHOWN_MS)
    expect(cries()).toEqual(['0:レア！'])
    click(back(1))
    click(slots()[1])
    expect(cries()).toEqual(['1:レジェンダリー！！'])
    // 主役の札が出ている間は、ほかの札の光を引く。
    expect(fan()).toHaveAttribute('data-spot')
    expect(slots()[1]).toHaveAttribute('data-star')
    click(back(2))
    wait(SHOWN_MS)
    expect(cries()).toEqual(['1:レジェンダリー！！'])
    wait(CRY_MS)
    expect(cries()).toEqual([])
    expect(fan()).not.toHaveAttribute('data-spot')
  })
})

describe('パック開封', () => {
  const all = () => screen.getByRole('button', { name: 'パック開封' })

  it('袋を開ける前でも、残りが何枚でも、いっぺんに表になる（よい札が無い時）。名乗りと音は、いちばんよい 1 枚の分だけ', () => {
    const { onOpen, onPick } = deal('rare|common|plain|common')
    click(all())
    expect(faces()).toEqual(['face', 'face', 'face', 'face'])
    wait(SHOWN_MS)
    expect(cries()).toEqual(['0:レア！'])
    expect(revealed()).toEqual(['reveal1'])
    expect(heard()).not.toContain('omen')
    expect(onOpen).not.toHaveBeenCalled()
    wait(GUARD_MS)
    expect(onOpen).toHaveBeenCalledTimes(1)
    wait(5000)
    expect(revealed()).toEqual(['reveal1'])
    expect(onPick).not.toHaveBeenCalled()
  })

  it('エピック以上が残っていれば、その札だけが、そろって短く止まってから開く。名乗りと音は、いちばんよい 1 枚の分だけ', () => {
    const { onOpen, onPick } = deal('rare|epic|common|legend')
    click(all())
    expect(faces()).toEqual(['face', 'hold', 'face', 'hold'])
    wait(EDGE_MS + finishHoldMs(3, 'full') - 1)
    expect(faces()).toEqual(['face', 'hold', 'face', 'hold'])
    expect(revealed()).toEqual([])
    expect(heard().filter(cue => cue === 'omen')).toHaveLength(1)
    wait(1)
    expect(faces()).toEqual(['face', 'face', 'face', 'face'])
    expect(cries()).toEqual(['3:レジェンダリー！！'])
    expect(revealed()).toEqual(['reveal3'])
    expect(onOpen).not.toHaveBeenCalled()
    wait(GUARD_MS)
    expect(onOpen).toHaveBeenCalledTimes(1)
    wait(5000)
    expect(revealed()).toEqual(['reveal3'])
    expect(onPick).not.toHaveBeenCalled()
    // 押してから選べるようになるまで、1 秒を超えない。
    expect(EDGE_MS + finishHoldMs(3, 'full') + GUARD_MS).toBeLessThanOrEqual(1000)
  })

  it('押した後は、ボタンが消える（そろって止まっている間も、開け終わった後も、出ない）。光と音は 1 度だけ', () => {
    const { onOpen } = deal('epic|common|legend')
    click(all())
    expect(screen.queryByRole('button', { name: 'パック開封' })).toBeNull()
    wait(EDGE_MS + 20)
    expect(faces()).toEqual(['hold', 'face', 'hold'])
    expect(screen.queryByRole('button', { name: 'パック開封' })).toBeNull()
    wait(finishHoldMs(3, 'full') + SHOWN_MS)
    expect(faces()).toEqual(['face', 'face', 'face'])
    expect(revealed()).toEqual(['reveal3'])
    wait(GUARD_MS)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(stage()).toBe('open')
    expect(screen.queryByRole('button', { name: 'パック開封' })).toBeNull()
    wait(5000)
    expect(revealed()).toEqual(['reveal3'])
    expect(heard().filter(cue => cue === 'jackpot')).toHaveLength(1)
  })

  it('そろって止まっている札を 1 枚だけ押すと、その札が先に開く。残りは、時間が来てから開いて、選べるようになる', () => {
    const { onOpen, onPick } = deal('epic|common|legend')
    click(all())
    wait(EDGE_MS + 20)
    click(slots()[2])
    expect(faces()).toEqual(['hold', 'face', 'face'])
    expect(revealed()).toEqual(['reveal3'])
    wait(finishHoldMs(3, 'full'))
    expect(faces()).toEqual(['face', 'face', 'face'])
    wait(GUARD_MS)
    expect(stage()).toBe('open')
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(revealed()).toEqual(['reveal3'])
    expect(onPick).not.toHaveBeenCalled()
  })

  it('袋を手で開けた後は、「パック開封」を出さない。残りは、1 枚ずつめくる', () => {
    deal('legend|rare|common', { showKey: keyWith(3, 'aura') })
    expect(all()).toBeInTheDocument()
    openPack()
    expect(stage()).toBe('backs')
    expect(screen.queryByRole('button', { name: 'パック開封' })).toBeNull()
    expect(faces()).toEqual(['back', 'back', 'back'])
    click(back(1))
    expect(faces()).toEqual(['back', 'face', 'back'])
  })

  it('袋が閉じている間の案内は出さない（押せば開く・なぞれば破れるのは、そのまま）。「パック開封」は、袋の右の列のいちばん上', () => {
    deal('rare|common', { side: <button type="button">まとめて受け取る</button> })
    expect(document.querySelector('.kv-reward__guide')).toBeNull()
    expect(document.querySelector('.kv-reward__take')).toHaveAttribute('data-stage', 'sealed')
    expect([...document.querySelectorAll('.kv-reward__side > button')].map(each => each.textContent)).toEqual(['パック開封', 'まとめて受け取る'])
    openPack()
    expect(document.querySelector('.kv-reward__side')).toBeNull()
    expect(document.querySelector('.kv-reward__take')).toHaveAttribute('data-stage', 'backs')
    // 裏向きの札が並んでいる間の案内は、今までどおり。隣に、渡されたボタンが続く。
    expect(document.querySelector('.kv-reward__guide')).toHaveTextContent('裏向きのカードを押すか、上をなぞって、表にしてください。')
    expect([...document.querySelectorAll('.kv-reward__take > button')].map(each => each.textContent)).toEqual(['まとめて受け取る'])
  })
})

describe('閉じた袋の先バレ', () => {
  it('エピック以上が入った袋は、開ける前から、まわりに気配が立つことがある。袋が開くと消える', () => {
    deal('common|epic|rare', { showKey: keyWithTell([0, 2, 1], 'aura') })
    expect(stage()).toBe('sealed')
    expect(packAuras()).toHaveLength(1)
    expect(pack()).toHaveAttribute('data-tell', 'aura')
    // 気配は、袋の絵とは別の層（袋の絵は、いつもの 1 枚のまま）。
    expect(document.querySelectorAll('.kv-pack__art')).toHaveLength(1)
    expect(packAuras()[0]).not.toHaveClass('kv-pack__art')
    // 気配の真ん中は、袋の真ん中（袋を、同じ幅でぐるりと囲む）。
    const px = (element: Element, key: 'left' | 'top' | 'width' | 'height') => parseFloat((element as HTMLElement).style[key])
    expect(Math.abs(px(packAuras()[0], 'left') + px(packAuras()[0], 'width') / 2 - px(pack(), 'width') / 2)).toBeLessThanOrEqual(2)
    expect(Math.abs(px(packAuras()[0], 'top') + px(packAuras()[0], 'height') / 2 - px(pack(), 'height') / 2)).toBeLessThanOrEqual(2)
    expect(px(packAuras()[0], 'width')).toBeGreaterThan(px(pack(), 'width'))
    wait(5000)
    expect(heard()).toEqual([])
    click(pack())
    expect(stage()).toBe('tearing')
    expect(packAuras()).toHaveLength(1)
    wait(TEAR_MS)
    expect(stage()).toBe('dealing')
    expect(packAuras()).toHaveLength(0)
    wait(dealBeats(3, 'full').end)
    // どの札がよい札かは、袋からは分からない（札ごとの見せ方は、別に決まる）。
    expect(faces()).toEqual(['back', 'back', 'back'])
  })

  it('エピック以上が入っていても、気配が立たない袋がある', () => {
    for (const hand of ['common|epic|rare', 'legend|common']) {
      deal(hand, { showKey: keyWithTell(hand === 'legend|common' ? [3, 0] : [0, 2, 1], 'plain') })
      expect(stage()).toBe('sealed')
      expect(packAuras()).toHaveLength(0)
      expect(pack()).not.toHaveAttribute('data-tell')
      cleanup()
    }
  })

  it('エピック以上が 1 枚も入っていない袋に、気配が立つことは無い', () => {
    for (let i = 0; i < 60; i++) {
      deal(i % 2 ? 'common|rare|plain' : 'rare|rare|common|plain|rare')
      expect(stage()).toBe('sealed')
      expect(packAuras()).toHaveLength(0)
      expect(pack()).not.toHaveAttribute('data-tell')
      cleanup()
    }
  })

  it('同じ袋は、開き直しても、描き直しても、同じ見せ方', () => {
    for (const tell of ['aura', 'plain'] as const) {
      const showKey = keyWithTell([3, 0], tell)
      for (let i = 0; i < 3; i++) {
        const { again } = deal('legend|common', { showKey })
        expect(packAuras()).toHaveLength(tell === 'aura' ? 1 : 0)
        again({ busy: true })
        again()
        expect(packAuras()).toHaveLength(tell === 'aura' ? 1 : 0)
        cleanup()
      }
    }
  })

  it('図鑑が届くまでは、よさが分からないので、光らない', () => {
    const cards = stand.cards
    stand.cards = null
    const { again } = deal('legend|common', { showKey: keyWithTell([3, 0], 'aura') })
    expect(packAuras()).toHaveLength(0)
    stand.cards = cards
    again()
    expect(packAuras()).toHaveLength(1)
  })

  it('動きが「控えめ」でも、気配は出る（止まった 1 枚）。「なし」では、袋そのものが無い', () => {
    const showKey = keyWithTell([3, 0], 'aura')
    stand.motion = 'reduced'
    deal('legend|common', { showKey })
    expect(packAuras()).toHaveLength(1)
    cleanup()
    stand.motion = 'off'
    deal('legend|common', { showKey: keyWithTell([3, 0], 'aura') })
    expect(stage()).toBe('open')
    expect(packAuras()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'カードパックを開ける' })).toBeNull()
  })

  it('「パック開封」で開けても、気配は残らない', () => {
    deal('common|epic', { showKey: keyWithTell([0, 2], 'aura') })
    expect(packAuras()).toHaveLength(1)
    click(screen.getByRole('button', { name: 'パック開封' }))
    expect(packAuras()).toHaveLength(0)
  })
})

describe('開き直した時', () => {
  it('開けた袋・めくった札は、そのまま。残りだけをめくれる', () => {
    const first = deal('common|rare|plain')
    openPack()
    click(back(1))
    wait(SHOWN_MS)
    cleanup()
    stand.sound.se.mockClear()

    const second = deal('common|rare|plain', { showKey: first.showKey })
    expect(stage()).toBe('backs')
    expect(faces()).toEqual(['back', 'face', 'back'])
    wait(3000)
    expect(cries()).toEqual([])
    expect(heard()).toEqual([])
    click(back(0))
    click(back(2))
    wait(SHOWN_MS + GUARD_MS)
    expect(second.onOpen).toHaveBeenCalledTimes(1)
    cleanup()
    stand.sound.se.mockClear()

    const third = deal('common|rare|plain', { showKey: first.showKey })
    expect(stage()).toBe('open')
    expect(third.onOpen).toHaveBeenCalledTimes(1)
    wait(3000)
    expect(cries()).toEqual([])
    expect(heard()).toEqual([])
  })

  it('同じ札の見せ方は、開き直しても替わらない', () => {
    const showKey = keyWith(2, 'aura')
    for (let i = 0; i < 3; i++) {
      deal('epic|common', { showKey })
      if (i === 0) openPack()
      expect(document.querySelectorAll('.kv-deal__aura')).toHaveLength(1)
      cleanup()
    }
  })

  it('途中で画面を離れたら、後から音が鳴らない', () => {
    deal('legend|rare', { showKey: keyWith(3, 'burst') })
    openPack()
    click(back(0))
    cleanup()
    stand.sound.se.mockClear()
    wait(5000)
    expect(heard()).toEqual([])
  })
})

describe('動きの設定', () => {
  it('動きを止めている時は、袋も裏も無く、はじめから全部表。後で動きを戻して開き直しても、裏へは戻さない', () => {
    stand.motion = 'off'
    const { onOpen, showKey } = deal('rare|legend|common')
    expect(stage()).toBe('open')
    expect(faces()).toEqual(['face', 'face', 'face'])
    expect(onOpen).toHaveBeenCalledTimes(1)
    wait(5000)
    expect(cries()).toEqual([])
    expect(heard()).toEqual([])
    cleanup()
    stand.motion = 'full'
    deal('rare|legend|common', { showKey })
    expect(stage()).toBe('open')
  })

  it('控えめにしている時は、待たせずに開き、止まってじらすことも無い', () => {
    stand.motion = 'reduced'
    deal('legend|epic|rare', { showKey: keyWith(3, 'aura') })
    click(pack())
    wait(0)
    expect(stage()).toBe('dealing')
    wait(dealBeats(3, 'reduced').end)
    expect(stage()).toBe('backs')
    click(back(0))
    expect(faces()).toEqual(['face', 'back', 'back'])
    wait(SHOWN_MS)
    expect(cries()).toEqual(['0:レジェンダリー！！'])
  })
})

it('受け取りの返事を待っている間は、札を選べない', () => {
  const { onPick, showKey, again } = deal('common|rare')
  openPack()
  click(back(0))
  click(back(1))
  wait(SHOWN_MS + GUARD_MS)
  again({ busy: true })
  click(screen.getByRole('button', { name: 'rare' }))
  expect(onPick).not.toHaveBeenCalled()
  expect(showKey).toBeTruthy()
  again()
  click(screen.getByRole('button', { name: 'rare' }))
  expect(onPick).toHaveBeenCalledTimes(1)
})

it('図鑑が届いていなくても、開けて、めくって、選べる', () => {
  const cards = stand.cards
  stand.cards = null
  const { onPick, again } = deal('common|legend')
  openPack()
  click(back(0))
  click(back(1))
  wait(SHOWN_MS + GUARD_MS)
  expect(stage()).toBe('open')
  stand.cards = cards
  again()
  click(screen.getByRole('button', { name: 'legend' }))
  expect(onPick).toHaveBeenCalledExactlyOnceWith('legend')
})

it('全部表になった時、カーソルの下にあった札の説明は、カーソルが動くまで出さない', () => {
  deal('common|rare')
  openPack()
  click(back(0))
  click(back(1))
  wait(SHOWN_MS + GUARD_MS)
  const note = () => document.querySelector('.kv-cardnote')
  fireEvent.pointerEnter(screen.getByRole('button', { name: 'rare' }), { pointerType: 'mouse' })
  expect(note()).toBeNull()
  fireEvent.pointerMove(window, { pointerType: 'mouse' })
  expect(note()).toHaveTextContent('静')
})
