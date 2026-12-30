// 旅の終わりの画面: 歩いた道の曲と灯り、並ぶ顔ぶれ。音は鳴らさず、頼んだ曲と、曲の時計だけを差し替える。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunResultDto, RunResultJourneyEntryDto, TileKind } from '../../api/types'
import { timeWith } from '../audio/pulse'
import { roadCode, stepTimes } from '../audio/road'
import { songOf } from '../audio/songs'
import type { Figure } from '../run/company'
import { ResultScreen } from './ResultScreen'

const stand = vi.hoisted(() => ({ motion: 'full', sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: stand.motion }),
}))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound, useSongAudible: () => true }))
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { default: 'セラ' }, catalog: null }) }))
vi.mock('../../hooks/useSummonCardCatalog', () => ({ useSummonCardCatalog: () => ({ sources: { jaw_worm: { id: 'jaw_worm', name: 'ジョウワーム', imageId: 'jaw_worm', hp: 40, isEnemy: true, tier: 'Normal' } } }) }))
const enemies = vi.hoisted(() => ({ catalog: null as Record<string, { name: string; encounters?: string[] }> | null }))
vi.mock('../../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ catalog: enemies.catalog, names: {}, loading: false }) }))
const feedback = vi.hoisted(() => ({ link: 'hidden' as 'connected' | 'preview' | 'hidden', send: vi.fn() }))
vi.mock('../../api/feedback', async original => ({
  ...await original<typeof import('../../api/feedback')>(), fetchFeedbackLink: async () => feedback.link, sendFeedback: feedback.send,
}))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'aki' }) }))
vi.mock('../ui/CardFace', () => ({ CardFace: ({ cardId }: { cardId: string }) => <i data-card={cardId} /> }))
vi.mock('../run/LineUp', () => ({ LineUp: ({ figures, lying }: { figures: readonly Figure[]; lying?: boolean }) => <ul data-lying={lying}>{figures.map(({ key, id }) => <li key={key}>{id}</li>)}</ul> }))

const KINDS: readonly TileKind[] = ['Start', 'Enemy', 'Merchant', 'Rest', 'Elite', 'Boss', 'Start', 'Event', 'Enemy']
const LOG: RunResultJourneyEntryDto[] = KINDS.map((kind, i) => ({ act: i < 6 ? 1 : 2, nodeId: i, kind: i === 2 ? 'Unknown' : kind, resolvedKind: i === 2 ? kind : null }))
const record = (over: Partial<RunResultDto> = {}) => ({
  runId: 'r1', outcome: 'Cleared', actReached: 2, nodesVisited: 9, playSeconds: 600, characterId: 'default', finalHp: 30, finalMaxHp: 80, finalGold: 12,
  finalDeck: [], finalRelics: [], acquiredPotionIds: [], endedAtUtc: '2026-12-24T00:00:00Z', journeyLog: LOG, broughtBackSummonCardIds: ['summon.jaw_worm.r2.c1.hf'], ...over,
}) as RunResultDto
const SONG = `result#${roadCode(LOG, false)}` as const
const TIMES = stepTimes(songOf('result'), roadCode(LOG, false))

const onBack = vi.fn()
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const lit = () => document.querySelectorAll('.kv-journey__node[data-lit]').length
const nodes = () => [...document.querySelectorAll<HTMLElement>('.kv-journey__node')]
const figures = () => [...document.querySelectorAll('li')].map(node => node.textContent)
const listen = () => screen.getByRole('button', { name: /聴く|止める/ })

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  stand.motion = 'full'
  enemies.catalog = null
  feedback.link = 'hidden'
})
afterEach(() => {
  cleanup()
  timeWith(null)
  vi.useRealTimers()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('持ち物', () => {
  it('最後に持っていたレリックと、旅で手に入れたポーションが並ぶ。無ければ、その欄は出さない', () => {
    const { rerender } = render(<ResultScreen result={record({ finalRelics: ['lens'], acquiredPotionIds: ['tonic', 'balm'] })} onBack={onBack} />)
    const badges = (name: string) => within(screen.getByRole('group', { name })).getAllByRole('img')
    expect(badges('レリック 1個')).toHaveLength(1)
    expect(badges('手に入れたポーション 2種')).toHaveLength(2)
    rerender(<ResultScreen result={record()} onBack={onBack} />)
    expect(screen.queryByRole('group', { name: /レリック|ポーション/ })).toBeNull()
  })
})

describe('旅の振り返り', () => {
  const recap = () => screen.getByRole('region', { name: '旅の振り返り' })

  it('踏んだマスの内訳と、出会った敵・手に入れたレリック・強化したカードの数を出す', () => {
    render(<ResultScreen result={record({ encounteredEnemyIds: ['a', 'b'], acquiredRelicIds: ['lens'], finalDeck: [{ id: 'jab', upgraded: true }] })} onBack={onBack} />)
    const text = recap().textContent
    for (const part of ['戦闘2', '強敵1', 'ボス1', 'イベント1', '休憩所1', '商人1', '出会った敵2種', '手に入れたレリック1個', '強化したカード1枚']) expect(text).toContain(part)
    // 越えた旅では、最後のマスを書かない。点数は、どの旅でも出さない。
    expect(text).not.toMatch(/倒れた所|引き返した所|点|スコア/)
  })

  it('倒れた旅・あきらめた旅は、最後にいたマスも出す', () => {
    const { rerender } = render(<ResultScreen result={record({ outcome: 'GameOver' })} onBack={onBack} />)
    expect(recap().textContent).toContain('倒れた所第2層・戦闘')
    rerender(<ResultScreen result={record({ outcome: 'Abandoned' })} onBack={onBack} />)
    expect(recap().textContent).toContain('引き返した所第2層・戦闘')
  })

  it('倒れた旅は、倒れた遭遇の相手の名前を添える（同じ名前は 1 つ。3 種以上は「ほか」）', () => {
    enemies.catalog = {
      slime_s: { name: 'スライム', encounters: ['enc_w_slimes', 'enc_s_mixed'] },
      slime_m: { name: 'スライム', encounters: ['enc_w_slimes'] },
      goblin: { name: 'ゴブリン', encounters: ['enc_s_mixed'] },
      bat: { name: 'コウモリ', encounters: ['enc_s_mixed'] },
      worm: { name: 'ジョウワーム' },
    }
    const { rerender } = render(<ResultScreen result={record({ outcome: 'GameOver', defeatedEncounterId: 'enc_w_slimes' })} onBack={onBack} />)
    expect(recap().textContent).toContain('倒れた所第2層・戦闘（スライム）')
    rerender(<ResultScreen result={record({ outcome: 'GameOver', defeatedEncounterId: 'enc_s_mixed' })} onBack={onBack} />)
    expect(recap().textContent).toContain('倒れた所第2層・戦闘（スライム・ゴブリンほか）')
  })

  it('相手の名前が引けない時（古い記録・一覧に無い遭遇・一覧を読めない）は、今までどおりマスだけを出す', () => {
    enemies.catalog = { goblin: { name: 'ゴブリン', encounters: ['enc_s_mixed'] } }
    const { rerender } = render(<ResultScreen result={record({ outcome: 'GameOver' })} onBack={onBack} />)
    const last = () => document.querySelector('.kv-recap__last')!.textContent
    expect(last()).toBe('倒れた所第2層・戦闘')
    rerender(<ResultScreen result={record({ outcome: 'GameOver', defeatedEncounterId: 'enc_gone' })} onBack={onBack} />)
    expect(last()).toBe('倒れた所第2層・戦闘')
    enemies.catalog = null
    rerender(<ResultScreen result={record({ outcome: 'GameOver', defeatedEncounterId: 'enc_s_mixed' })} onBack={onBack} />)
    expect(last()).toBe('倒れた所第2層・戦闘')
    // あきらめた旅には、相手を書かない。
    enemies.catalog = { goblin: { name: 'ゴブリン', encounters: ['enc_s_mixed'] } }
    rerender(<ResultScreen result={record({ outcome: 'Abandoned', defeatedEncounterId: 'enc_s_mixed' })} onBack={onBack} />)
    expect(last()).toBe('引き返した所第2層・戦闘')
  })

  it('歩いた道も、出会った敵も無い古い記録では、欄を出さない', () => {
    render(<ResultScreen result={record({ journeyLog: [] })} onBack={onBack} />)
    expect(screen.queryByRole('region', { name: '旅の振り返り' })).toBeNull()
  })
})

describe('旅を終えたばかりの時', () => {
  it('短い曲の後に、歩いた道の曲が自分から始まり、曲に合わせてマスが 1 つずつ灯る', () => {
    render(<ResultScreen result={record()} onBack={onBack} />)
    expect(stand.sound.se).toHaveBeenCalledExactlyOnceWith('victory')
    expect(nodes().map(node => node.dataset.kind)).toEqual(KINDS)
    expect([lit(), stand.sound.bgm.mock.calls.length]).toEqual([0, 0])

    let seconds = 0
    timeWith(() => ({ id: SONG, seconds }))
    wait(2200)
    expect(stand.sound.bgm).toHaveBeenCalledExactlyOnceWith(SONG, 300)
    TIMES.forEach((at, index) => {
      seconds = at - 0.05
      wait(40)
      expect(lit(), `${index} つ目の前`).toBe(index)
      seconds = at + 0.01
      wait(40)
      expect(lit(), `${index} つ目`).toBe(index + 1)
    })
    // 歩き終えたら、灯ったまま落ち着く。曲は止めない。
    seconds = TIMES.at(-1)! + 2
    wait(40)
    expect([lit(), document.querySelector('.kv-journey[data-live]')]).toEqual([9, null])
    expect(stand.sound.bgm).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /聴く|止める/ })).toBeNull()
  })

  it('音が鳴らない時も、同じ拍で灯る。曲が遅れて鳴り始めても、灯ったマスは消えない', () => {
    render(<ResultScreen result={record()} onBack={onBack} />)
    wait(2100)
    wait(600 + TIMES[3] * 1000 + 50)
    expect(lit()).toBe(4)
    timeWith(() => ({ id: SONG, seconds: 0.1 }))
    wait(400)
    expect(lit()).toBe(4)
    timeWith(null)
    wait(30_000)
    expect(lit()).toBe(9)
  })

  it('鳴り始める前に離れたら、曲は始まらない', () => {
    const { unmount } = render(<ResultScreen result={record()} onBack={onBack} />)
    wait(1000)
    unmount()
    wait(5000)
    expect(stand.sound.bgm).not.toHaveBeenCalled()
  })

  it('画面の動きが「なし」なら、はじめから全部灯っている', () => {
    stand.motion = 'off'
    render(<ResultScreen result={record()} onBack={onBack} />)
    expect(lit()).toBe(9)
  })

  it.each(['GameOver', 'Abandoned'] as const)('%s は、主人公だけが横たわり、持ち帰りの欄は出さない。最後のマスに印が付く', (outcome) => {
    render(<ResultScreen result={record({ outcome })} onBack={onBack} />)
    expect(figures()).toEqual(['default'])
    expect(document.querySelector('ul')?.dataset.lying).toBe('true')
    expect(screen.queryByText('持ち帰ったサモンカード')).toBeNull()
    expect(nodes().map(node => node.dataset.end)).toEqual([...Array(8).fill(undefined), 'true'])
    expect(stand.sound.se).toHaveBeenCalledExactlyOnceWith('defeat')
    wait(3000)
    expect(stand.sound.bgm).toHaveBeenCalledExactlyOnceWith(`${SONG}x`, 300)
  })

  it.each(['Cleared', 'Returned'] as const)('%s は、持ち帰った仲間が主人公と並ぶ', (outcome) => {
    render(<ResultScreen result={record({ outcome })} onBack={onBack} />)
    expect(figures()).toEqual(['default', 'jaw_worm'])
    expect(screen.getByText('持ち帰ったサモンカード')).toBeInTheDocument()
    expect(nodes().some(node => node.dataset.end)).toBe(false)
  })
})

describe('図鑑で開いた昔の旅', () => {
  it('自分からは鳴らさず、全部灯っている。聴く・止める・もう一度聴くができる', () => {
    render(<ResultScreen result={record()} past onBack={onBack} />)
    wait(5000)
    expect([lit(), stand.sound.se.mock.calls.length, stand.sound.bgm.mock.calls.length]).toEqual([9, 0, 0])

    expect(listen()).toHaveTextContent('歩いた道を聴く')
    fireEvent.click(listen())
    expect([lit(), stand.sound.bgm.mock.lastCall]).toEqual([0, [SONG, 250]])
    let seconds = TIMES[2] + 0.01
    timeWith(() => ({ id: SONG, seconds }))
    wait(40)
    expect(lit()).toBe(3)

    fireEvent.click(listen())
    expect([lit(), stand.sound.bgm.mock.lastCall]).toEqual([9, ['title', 900]])

    expect(listen()).toHaveTextContent('もう一度聴く')
    seconds = 0
    fireEvent.click(listen())
    wait(40)
    expect([lit(), stand.sound.bgm.mock.lastCall]).toEqual([0, [SONG, 250]])
  })

  it('曲の最後まで聴いたら、メニューの曲へ戻る', () => {
    render(<ResultScreen result={record()} past onBack={onBack} />)
    fireEvent.click(listen())
    let seconds = TIMES.at(-1)! + 3
    timeWith(() => ({ id: SONG, seconds }))
    wait(40)
    expect([lit(), stand.sound.bgm.mock.lastCall]).toEqual([9, [SONG, 250]])
    const { bars, barSeconds } = songOf('result')
    seconds = bars.length * barSeconds + 0.1
    wait(40)
    expect(stand.sound.bgm.mock.lastCall).toEqual(['title', 900])
    expect(listen()).toHaveTextContent('もう一度聴く')
  })

  it('聴いている途中で閉じたら、メニューの曲へ戻す。聴いていなければ、曲には触らない', () => {
    const first = render(<ResultScreen result={record()} past onBack={onBack} />)
    first.unmount()
    expect(stand.sound.bgm).not.toHaveBeenCalled()
    const second = render(<ResultScreen result={record()} past onBack={onBack} />)
    fireEvent.click(listen())
    second.unmount()
    expect(stand.sound.bgm.mock.calls).toEqual([[SONG, 250], ['title', 900]])
  })
})

describe('「感想を送る」', () => {
  it('旅を終えたばかりの時だけ出し、窓から「旅の結果」として送る。図鑑で開いた昔の旅・受け付けないサーバーでは出さない', async () => {
    feedback.link = 'connected'
    feedback.send.mockResolvedValue(undefined)
    const { unmount } = render(<ResultScreen result={record()} onBack={onBack} />)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: '感想を送る' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('今の画面（旅の結果）')
    expect(dialog.textContent).toContain('アカウントと旅の番号も一緒に記録します')
    fireEvent.change(within(dialog).getByRole('textbox', { name: '感想' }), { target: { value: 'ボスが強い' } })
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: '送る' })) })
    expect(feedback.send).toHaveBeenCalledExactlyOnceWith('aki', { text: 'ボスが強い', screen: 'result', room: false })
    expect(screen.getByRole('status').textContent).toContain('送りました')
    unmount()

    const past = render(<ResultScreen result={record()} past onBack={onBack} />)
    await act(async () => {})
    expect(screen.queryByRole('button', { name: /感想を送る/ })).toBeNull()
    past.unmount()
    feedback.link = 'hidden'
    render(<ResultScreen result={record()} onBack={onBack} />)
    await act(async () => {})
    expect(screen.queryByRole('button', { name: /感想を送る/ })).toBeNull()
  })
})

describe('通ったマスの無い古い記録', () => {
  it.each([[[]], [undefined]])('道の列も、聴くボタンも出さずに、ふつうに開く（%j）', (journeyLog) => {
    const result = record({ journeyLog: journeyLog as RunResultJourneyEntryDto[] })
    render(<ResultScreen result={result} past onBack={onBack} />)
    expect(document.querySelector('.kv-journey')).toBeNull()
    expect(screen.queryByRole('button', { name: /聴く|止める/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '図鑑に戻る' }))
    expect(onBack).toHaveBeenCalledTimes(1)
    cleanup()
    render(<ResultScreen result={result} onBack={onBack} />)
    wait(2200)
    expect(stand.sound.bgm).toHaveBeenCalledExactlyOnceWith('result', 300)
  })
})
