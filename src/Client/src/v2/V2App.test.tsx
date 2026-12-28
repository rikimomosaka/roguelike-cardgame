// v2（ドットファンタジー）の画面を、本物の土台（アカウント・音・設定）ごと動かす。差し替えるのは通信と、音のエンジンだけ。
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioProvider } from '../audio'
import type { AudioEngine } from '../audio/audioEngine'
import { setSoundEnabled } from '../audio/soundSwitch'
import { TooltipHost } from '../components/Tooltip'
import { currentRunSlot } from '../api/client'
import { AccountProvider } from '../context/AccountContext'
import { PresentationProvider } from '../presentation'
import type { RoomHandlers } from '../room/roomConnection'
import { moodNow } from './audio/mood'
import { songOf } from './audio/songs'
import { V2App } from './V2App'
import { world } from './world/world'


const rooms = vi.hoisted(() => ({ connectRoom: vi.fn() }))
vi.mock('../room/roomConnection', () => rooms)

type Reply = { status: number; body?: unknown }
const ok = (body: unknown): Reply => ({ status: 200, body })

const AUDIO = { schemaVersion: 2, master: 80, bgm: 70, se: 80, voice: 80 }
const CHARACTERS = { default: { id: 'default', name: '残光剣姫セラ', maxHp: 80, startingRelicId: null, deck: [] } }

/** 画面が使う通信の、いちばん小さな代わり。書いていない道は 404 を返す。 */
function serve(routes: Record<string, Reply | (() => Reply)>) {
  const calls: string[] = []
  const all: Record<string, Reply | (() => Reply)> = {
    'GET /audio-settings': ok(AUDIO), 'PUT /audio-settings': ok(AUDIO), 'GET /catalog/characters': ok(CHARACTERS),
    'GET /accounts/alice': ok({ id: 'alice', hasPassword: true }), 'GET /accounts/test': ok({ id: 'test', hasPassword: true }), 'GET /runs/current': { status: 204 }, 'GET /runs/playtest': ok({ enabled: false }), ...routes,
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace('/api/v1', '').replace(/\?.*$/, '')}`
    calls.push(key)
    const found = all[key]
    const reply = typeof found === 'function' ? found() : found ?? { status: 404, body: {} }
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body ?? {}), { status: reply.status })
  }))
  return calls
}

const run = (over: Record<string, unknown> = {}) => ok({
  run: {
    characterId: 'default', currentAct: 1, visitedNodeIds: [1, 2], currentNodeId: 2, currentHp: 61, maxHp: 80, gold: 1000, deck: [], relics: [],
    progress: 'InProgress', savedAtUtc: 'x', partyMembers: [], ...over,
  },
  map: { nodes: [] },
})

function open(loggedIn = true, id = 'alice') {
  if (loggedIn) {
    localStorage.setItem('rcg.accountId', id)
    localStorage.setItem('rcg.accountToken', 'tok')
  }
  const engine = {
    setSettings: vi.fn(), playBgm: vi.fn(), stopBgm: vi.fn(), setBgmDuck: vi.fn(), duckBgm: vi.fn(), playSe: vi.fn(async () => true),
    playLayeredSe: vi.fn(async () => 0), playVoice: vi.fn(async () => false), playComboTone: vi.fn(() => true), unlock: vi.fn(async () => undefined), destroy: vi.fn(),
  } satisfies Record<keyof AudioEngine, unknown>
  render(
    <AccountProvider>
      <AudioProvider engine={engine}>
        <PresentationProvider>
          <TooltipHost><V2App /></TooltipHost>
        </PresentationProvider>
      </AudioProvider>
    </AccountProvider>,
  )
  return engine
}
const click = (target: HTMLElement) => fireEvent.click(target)
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const menu = () => screen.findByRole('navigation', { name: 'メニュー' })

beforeEach(() => {
  setSoundEnabled(false)
  localStorage.clear()

  rooms.connectRoom.mockReset().mockReturnValue({ pin: vi.fn(), draw: vi.fn(), undoStroke: vi.fn(), clearStrokes: vi.fn(), back: vi.fn(), stop: async () => undefined })
  // jsdom は絵を描けない。描けない環境でも、画面は動く。
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('入口', () => {
  it('はじめての人は、ID とパスワードを決めるとメニューへ進み、次からはログイン済みで開く', async () => {
    const calls = serve({ 'POST /accounts': ok({ id: 'alice', hasPassword: true, token: 'tok-new' }) })
    open(false)
    click(await screen.findByRole('button', { name: 'アカウントを作る' }))
    expect(screen.getByRole('alert')).toHaveTextContent('アカウント ID を入力してください。')
    type('アカウント ID', 'alice')
    type('パスワード', 'secret')
    click(screen.getByRole('button', { name: 'アカウントを作る' }))
    await menu()
    expect(calls.filter(call => call === 'POST /accounts')).toHaveLength(1)
    expect(localStorage.getItem('rcg.accountToken')).toBe('tok-new')
  })

  it.each([
    [401, 'パスワードが違います。'],
    [404, 'その ID は登録されていません。'],
    [500, 'エラーが発生しました (HTTP 500)'],
  ])('ログインが %i で断られたら、理由を出してとどまる', async (status, message) => {
    serve({ 'POST /accounts/login': { status } })
    open(false)
    click(await screen.findByRole('tab', { name: '続きから' }))
    type('アカウント ID', 'alice')
    type('パスワード', 'wrong')
    click(screen.getByRole('button', { name: 'ログイン' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: 'ログイン' })).toBeEnabled()
  })

  it('保存してあるログインが断られたら、表紙に戻る。ID は入れておく', async () => {
    serve({ 'GET /accounts/alice': { status: 401 } })
    open()
    expect(await screen.findByLabelText('アカウント ID')).toHaveValue('alice')
    expect(localStorage.getItem('rcg.accountToken')).toBeNull()
  })

  it('表紙の隅に、版の印が出る（Vitest には埋め込みが無いので「不明」）', async () => {
    serve({})
    open(false)
    await screen.findByLabelText('アカウント ID')
    expect(screen.getByText('版 不明')).toHaveClass('kv-stamp')
  })

  it('つながらない時は知らせて、押せばもう一度つなぐ', async () => {
    let up = false
    serve({ 'GET /accounts/alice': () => up ? ok({ id: 'alice' }) : { status: 503 } })
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('サーバーに接続できませんでした。')
    up = true
    click(screen.getByRole('button', { name: 'もう一度つなぐ' }))
    await menu()
  })
})

describe('メニュー', () => {
  it('旅の途中なら続きから入れ、新しい旅は上書きを確かめてから', async () => {
    serve({ 'GET /runs/current': run() })
    open()
    const items = within(await menu())
    expect(await items.findByRole('button', { name: /^続きから.*残光剣姫セラ.*第1層/ })).toBeEnabled()
    expect(screen.getByRole('region', { name: '今の旅' })).toHaveTextContent('2マス目')
    click(items.getByRole('button', { name: /^新しい旅/ }))
    const ask = screen.getByRole('dialog', { name: '新しい旅を始める' })
    expect(ask).toHaveTextContent('進行中のランは消えます')
    click(within(ask).getAllByRole('button', { name: 'やめる' })[0])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('何人かの旅も続きから入れて、いっしょの主人公の顔が並ぶ', async () => {
    const member = (slotIndex: number, characterId: string) => ({ memberId: `player:${slotIndex}`, slotIndex, characterId, deck: [] })
    serve({ 'GET /runs/current': run({ partyMembers: [member(0, 'default'), member(1, 'striker_shion')] }) })
    open()
    expect(await within(await menu()).findByRole('button', { name: /^続きから.*たち2人/ })).toBeEnabled()
    expect(screen.getByRole('img', { name: 'いっしょの主人公: striker_shion' })).toBeInTheDocument()
  })

  it('従来の画面への入口は、メニューにも設定にも出さない（行けるのは、URL に ?ui=v1 を付けた時だけ）', async () => {
    serve({ 'GET /runs/current': run() })
    open()
    const nav = await menu()
    expect(await within(nav).findByRole('button', { name: /^続きから/ })).toBeEnabled()
    expect(document.body).not.toHaveTextContent('従来')
    click(within(nav).getByRole('button', { name: /^設定/ }))
    expect(screen.getByRole('heading', { name: '設定' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/従来|\?ui=/)
  })

  it('初めての人には、チュートリアルの誘いの前に「音の設定」の窓が出る。オンにして大きさを合わせ、決定すると誘いが出る', async () => {
    // 確かめたアカウントは、この起動の間は覚えている（LessonOffer）ので、ほかのテストと違う ID を使う。
    const calls = serve({ 'GET /accounts/newbie': ok({ id: 'newbie', hasPassword: true }), 'GET /tutorial/status': ok({ offered: false, completed: false }) })
    const engine = open(true, 'newbie')
    const ask = within(await screen.findByRole('dialog', { name: '音の設定' }))
    expect(document.querySelector('.kv-offer')).toBeNull()
    expect(ask.getByLabelText('曲')).toBeDisabled()
    click(within(ask.getByRole('group', { name: '音を鳴らす' })).getByRole('button', { name: 'オン' }))
    await waitFor(() => expect(ask.getByLabelText('曲')).toBeEnabled())
    expect(engine.setSettings).toHaveBeenLastCalledWith(expect.objectContaining({ master: 80 }))
    fireEvent.change(ask.getByLabelText('曲'), { target: { value: '40' } })
    expect(engine.setSettings).toHaveBeenLastCalledWith(expect.objectContaining({ bgm: 40 }))
    click(ask.getByRole('button', { name: '決定' }))
    expect(screen.queryByRole('dialog', { name: '音の設定' })).toBeNull()
    expect(document.querySelector('.kv-offer .kv-talk')).not.toBeNull()
    await waitFor(() => expect(calls).toContain('PUT /audio-settings'))
  })

  it('誘いにもう答えた人には、音の窓も誘いも出ない', async () => {
    const calls = serve({ 'GET /accounts/veteran': ok({ id: 'veteran', hasPassword: true }), 'GET /tutorial/status': ok({ offered: true, completed: false }) })
    open(true, 'veteran')
    await menu()
    await waitFor(() => expect(calls).toContain('GET /tutorial/status'))
    await act(async () => {})
    expect(screen.queryByRole('dialog', { name: '音の設定' })).toBeNull()
    expect(document.querySelector('.kv-offer')).toBeNull()
  })

  it('ログアウトすると表紙に戻る', async () => {
    serve({})
    open()
    click(within(await menu()).getByRole('button', { name: /^ログアウト/ }))
    expect(await screen.findByLabelText('アカウント ID')).toBeInTheDocument()
    expect(localStorage.getItem('rcg.accountId')).toBeNull()
  })
})

describe('マルチプレイ', () => {
  const seat = (index: number, accountId: string) => ({ memberId: `m${index}`, accountId, characterId: null, ready: false, connected: true })
  const lobby = { code: '123456', phase: 'Lobby', hostAccountId: 'bob', myMemberId: 'm1', seats: [seat(0, 'bob'), seat(1, 'alice')] }
  const opened = { 'GET /catalog/party': ok({ maxMembers: 1, roomsEnabled: true }) }
  const entry = async (name: RegExp) => click(await within(await menu()).findByRole('button', { name }))
  const heard = () => rooms.connectRoom.mock.lastCall![1] as RoomHandlers

  it('サーバーがルームを開けていない時は、入口を出さない', async () => {
    const calls = serve({ 'GET /catalog/party': ok({ maxMembers: 4, roomsEnabled: false }) })
    open()
    const items = within(await menu())
    await waitFor(() => expect(calls).toContain('GET /catalog/party'))
    await act(async () => {})
    expect(items.queryByRole('button', { name: /^マルチプレイ|^ルームに戻る/ })).toBeNull()
  })

  it('聞いた番号で待合へ入る。全角で打ってもよく、断られたら訳をその場に出す', async () => {
    let known = false
    serve({
      ...opened, 'GET /rooms/current': () => known ? ok(lobby) : { status: 404 },
      'POST /rooms/join': () => known ? ok(lobby) : { status: 404, body: { title: 'その番号のルームはありません。' } },
    })
    open()
    await entry(/^マルチプレイ/)
    const door = within(screen.getByRole('dialog', { name: 'マルチプレイ' }))
    type('ルーム番号', '１２３')
    expect(door.getByRole('button', { name: '入る' })).toBeDisabled()
    type('ルーム番号', '１２３４５６')
    click(door.getByRole('button', { name: '入る' }))
    expect(await door.findByRole('alert')).toHaveTextContent('その番号のルームはありません。')
    known = true
    click(door.getByRole('button', { name: '入る' }))
    expect(await screen.findByRole('button', { name: 'ルーム番号 123456 をコピー' })).toBeInTheDocument()
    const joined = vi.mocked(fetch).mock.calls.findLast(([url]) => String(url).endsWith('/rooms/join'))
    expect(JSON.parse(String(joined?.[1]?.body))).toEqual({ code: '123456' })
  })

  it.each([
    ['hostLeft', 'ホストが戻らなかったため、ランを終了しました。'],
    ['closed', 'ルームが閉じられました。'],
  ])('待合でルームが閉じたら（%s）、訳を添えてメニューへ戻る', async (reason, text) => {
    serve({ ...opened, 'GET /rooms/current': ok(lobby) })
    open()
    await entry(/^ルームに戻る/)
    await screen.findByRole('button', { name: /^ルーム番号/ })
    await act(async () => { heard().onRoomClosed?.(reason) })
    await menu()
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('始まっているルームのランは、ルームの保存先から読む。無ければ、訳を添えてメニューに残り、保存先も戻す', async () => {
    serve({ ...opened, 'GET /rooms/current': ok({ ...lobby, phase: 'InRun' }) })
    open()
    await entry(/^ルームに戻る/)
    expect(await screen.findByText('ルームのランが見つかりませんでした。')).toBeInTheDocument()
    const slots = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/runs/current')).map(([, init]) => new Headers(init?.headers).get('X-Run-Slot'))
    expect(slots).toEqual([null, 'room'])
    expect(currentRunSlot()).toBeNull()
  })
})

describe('設定', () => {
  it.each(['TEST', 'TeSt', 'test'])('管理の入口・再認証・操作・ログアウトにログイン応答の ID %s を使う', async id => {
    const password = crypto.randomUUID()
    const calls = serve({
      'POST /accounts/login': ok({ id, hasPassword: true, token: 'tok' }),
      'GET /admin/access': ok({ allowed: true }),
      'POST /admin/open': ok({ session: 'session' }),
      'GET /admin/work': ok({ work: { originals: [], draft: [], history: [], overrides: 0, environment: 'Development' } }),
      'POST /admin/logout': { status: 204 },
    })
    open(false)
    click(await screen.findByRole('tab', { name: '続きから' }))
    type('アカウント ID', 'test')
    type('パスワード', password)
    click(screen.getByRole('button', { name: 'ログイン' }))
    click(within(await menu()).getByRole('button', { name: /^設定/ }))
    const heading = await screen.findByRole('button', { name: '設定' })
    for (let i = 0; i < 7; i++) click(heading)
    type('パスワード', password)
    click(screen.getByRole('button', { name: '管理を開く' }))
    click(await screen.findByRole('button', { name: '管理を終了' }))
    click(screen.getByRole('button', { name: '戻る' }))
    click(within(await menu()).getByRole('button', { name: /^ログアウト/ }))
    expect(calls.filter(call => call === 'POST /admin/logout')).toHaveLength(2)
    for (const route of ['access', 'open', 'work', 'logout']) {
      expect(fetch).toHaveBeenCalledWith('/api/v1/admin/' + route, expect.objectContaining({
        headers: expect.objectContaining({ 'X-Account-Id': id, 'X-Account-Token': 'tok' }),
      }))
    }
  })

  /** id = ログインしている人（「曲を聴く」は、テスト用のアカウントにだけ出る）。 */
  async function settings(id?: string) {
    const engine = open(true, id)
    click(within(await menu()).getByRole('button', { name: /^設定/ }))
    return engine
  }

  it('音は最初オフで、オンにした時だけ音量がエンジンへ渡る', async () => {
    serve({})
    const engine = await settings()
    expect(engine.setSettings).toHaveBeenLastCalledWith(expect.objectContaining({ master: 0 }))
    expect(screen.getByLabelText('曲')).toBeDisabled()
    click(within(screen.getByRole('group', { name: '音を鳴らす' })).getByRole('button', { name: 'オン' }))
    await waitFor(() => expect(engine.setSettings).toHaveBeenLastCalledWith(expect.objectContaining({ master: 80 })))
    expect(screen.getByLabelText('曲')).toBeEnabled()
  })

  it('曲を選んで聴ける。戦闘の曲は様子も変えられ、設定を閉じると元に戻る', async () => {
    serve({})
    const engine = await settings('test')
    const songs = within(screen.getByRole('group', { name: '聴く曲' }))
    const moods = within(screen.getByRole('group', { name: '戦闘の様子' }))
    const playing = () => (engine.playBgm.mock.lastCall as unknown as [{ id: string }])[0].id
    expect(songs.getByRole('button', { name: 'ボス' })).toBeDisabled()
    click(within(screen.getByRole('group', { name: '音を鳴らす' })).getByRole('button', { name: 'オン' }))
    await waitFor(() => expect(songs.getByRole('button', { name: 'ボス' })).toBeEnabled())
    // 戦闘ではない曲では、様子は選べない。
    expect(moods.getByRole('button', { name: '考え中' })).toBeDisabled()
    click(songs.getByRole('button', { name: 'ボス' }))
    expect(playing()).toBe('kv:boss')
    expect(songs.getByRole('button', { name: 'ボス' })).toHaveAttribute('aria-pressed', 'true')
    click(moods.getByRole('button', { name: '考え中' }))
    expect(moodNow()).toEqual({ acting: false, danger: false })
    click(within(screen.getByRole('group', { name: 'HP の残り' })).getByRole('button', { name: 'わずか' }))
    expect(moodNow()).toEqual({ acting: false, danger: true })
    click(screen.getByRole('button', { name: '戻る' }))
    await menu()
    expect(moodNow()).toEqual({ acting: true, danger: false })
    expect(playing()).toBe('kv:title')
  })

  it('曲の音量が 0 の間は、曲を選べない', async () => {
    serve({ 'GET /audio-settings': ok({ ...AUDIO, bgm: 0 }) })
    await settings('test')
    click(within(screen.getByRole('group', { name: '音を鳴らす' })).getByRole('button', { name: 'オン' }))
    await waitFor(() => expect(screen.getByLabelText('曲')).toBeEnabled())
    expect(within(screen.getByRole('group', { name: '聴く曲' })).getByRole('button', { name: 'ボス' })).toBeDisabled()
  })

  it.each([['alice', false], ['test', true], ['TeSt', true]])('「曲を聴く」は、テスト用のアカウントにだけ出る（%s）', async (id, shown) => {
    serve({ ['GET /accounts/' + id]: ok({ id, hasPassword: true }) })
    await settings(id)
    expect(screen.getByRole('group', { name: '音を鳴らす' })).toBeInTheDocument()
    expect(screen.queryAllByRole('group', { name: '聴く曲' })).toHaveLength(shown ? 1 : 0)
    expect(screen.queryAllByRole('heading', { name: '曲を聴く' })).toHaveLength(shown ? 1 : 0)
  })

  it('動きの量を変えると、画面全体に効く', async () => {
    serve({})
    await settings()
    click(within(screen.getByRole('group', { name: '画面の動き' })).getByRole('button', { name: 'なし' }))
    expect(document.documentElement).toHaveAttribute('data-motion', 'off')
  })

  it('揺れと閃光は、それぞれ別に止められる（従来の画面と同じ保存先）', async () => {
    serve({})
    await settings()
    const root = document.documentElement
    const pick = (group: string, name: string) => click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }))
    expect([root.dataset.shake, root.dataset.flash]).toEqual(['on', 'on'])
    pick('閃光表現', 'なし')
    expect([root.dataset.shake, root.dataset.flash]).toEqual(['on', 'off'])
    pick('画面の揺れ', 'なし')
    pick('閃光表現', 'あり')
    expect([root.dataset.shake, root.dataset.flash]).toEqual(['off', 'on'])
    expect(JSON.parse(localStorage.getItem('roguelike-cardgame.presentation.v1')!)).toMatchObject({ screenShake: false, flashes: true })
  })

  it('文字の大きさを変えると、画面の字が変わる。初期値に戻すと、動きも字も元に戻る（従来の画面だけの設定は、そのまま）', async () => {
    localStorage.setItem('roguelike-cardgame.presentation.v1', JSON.stringify({ battleTheme: 'night' }))
    serve({})
    await settings()
    const root = document.documentElement
    const pick = (group: string, name: string) => click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }))
    const reset = screen.getByRole('button', { name: '動きと文字を初期値に戻す' })
    expect(reset).toBeDisabled()
    pick('文字の大きさ', '大きめ')
    pick('画面の動き', 'なし')
    expect(root.style.getPropertyValue('--ui-scale-factor')).toBe('1.1')
    click(reset)
    expect(root.style.getPropertyValue('--ui-scale-factor')).toBe('1')
    expect(root).toHaveAttribute('data-motion', 'full')
    expect(reset).toBeDisabled()
    expect(JSON.parse(localStorage.getItem('roguelike-cardgame.presentation.v1')!)).toMatchObject({ uiScale: 100, battleTheme: 'night' })
  })

  it('音量を読み込めない時は、そう伝えて、動かせないようにする', async () => {
    serve({ 'GET /audio-settings': { status: 500 } })
    await settings()
    click(within(screen.getByRole('group', { name: '音を鳴らす' })).getByRole('button', { name: 'オン' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('音量を読み込めませんでした。')
    expect(screen.getByLabelText('曲')).toBeDisabled()
  })

})

describe('実演（触らずに置いておくと始まる）', () => {
  /** 1 枚 = 題の曲の 4 小節。 */
  const PAGE_MS = songOf('title').barSeconds * 4000
  const show = () => document.querySelector<HTMLElement>('.kv-show')
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })

  /** 表紙に ID を打ちかけて、そのまま席を立つ。 */
  async function leave() {
    serve({})
    const engine = open(false)
    const input = await screen.findByLabelText('アカウント ID')
    type('アカウント ID', 'ali')
    return { engine, input }
  }

  it('30 秒で始まり、曲を頭から鳴らし直す。ロゴの次に、主人公が 1 人ずつ自分の場所で名乗り、またロゴに戻る', async () => {
    const { engine } = await leave()
    engine.playBgm.mockClear()
    await wait(29_000)
    expect(show()).toBeNull()
    await wait(1_500)
    expect(show()).toHaveTextContent('何か押すと戻ります')
    expect(engine.stopBgm).toHaveBeenCalled()
    expect(engine.playBgm).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'kv:title' }), { fadeMs: 0 })
    expect(world.get().place).toBe('title')
    // 通信の代わりには 1 人しかいない。その人と、まだゲームに出ていないセレスだけが出る（どちらが先かは、開くたびに替わる）。
    const NAMES: Record<string, string> = { 'hero:default': '残光剣姫セラ', 'hero:enhancer_ceres': '癒光聖女セレス' }
    const seen: string[] = []
    await wait(PAGE_MS / 2)
    for (let turn = 0; turn < 2; turn++) {
      await wait(PAGE_MS / 2)
      const { place } = world.get()
      seen.push(place)
      await wait(PAGE_MS / 2)
      expect(within(show()!).getByText(NAMES[place])).toBeInTheDocument()
    }
    expect(seen.sort()).toEqual(Object.keys(NAMES))
    await wait(PAGE_MS / 2)
    expect(world.get().place).toBe('title')
  })

  it('キーを押すと元の画面と場所へ戻る。その 1 打は、打ちかけの ID に入らない', async () => {
    const { input } = await leave()
    const heard = vi.fn()
    input.addEventListener('keydown', heard)
    await wait(31_000)
    await wait(PAGE_MS)
    expect(world.get().place).toMatch(/^hero:/)
    expect(fireEvent.keyDown(input, { key: 'c' })).toBe(false)
    expect(show()).toBeNull()
    expect(world.get().place).toBe('title')
    // 押したままの間の繰り返しも入らない。離して押し直せば入る。
    expect(fireEvent.keyDown(input, { key: 'c', repeat: true })).toBe(false)
    fireEvent.keyUp(input, { key: 'c' })
    expect(heard).not.toHaveBeenCalled()
    expect(input).toHaveValue('ali')
    expect(fireEvent.keyDown(input, { key: 'c' })).toBe(true)
    expect(heard).toHaveBeenCalledOnce()
    // そのまま置けば、また始まる。
    await wait(31_000)
    expect(show()).not.toBeNull()
  })

  it('押す・回す・タブを隠すでも終わる', async () => {
    await leave()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    for (const touch of [
      () => fireEvent.click(show()!),
      () => fireEvent.wheel(show()!),
      () => { hidden.mockReturnValue(true); fireEvent(document, new Event('visibilitychange')); hidden.mockReturnValue(false) },
    ]) {
      await wait(31_000)
      expect(show()).not.toBeNull()
      touch()
      expect(show()).toBeNull()
    }
  })

  it('キーを使わずに文字を入れている間（貼り付け・画面のキーボード）は始めない', async () => {
    const { input } = await leave()
    await wait(20_000)
    fireEvent.input(input, { target: { value: 'alice' } })
    await wait(20_000)
    expect(show()).toBeNull()
    await wait(11_000)
    expect(show()).not.toBeNull()
  })

  it('確かめる窓を開いている間は始めない', async () => {
    serve({ 'GET /runs/current': run() })
    open()
    const items = within(await menu())
    await items.findByRole('button', { name: /^続きから/ })
    click(items.getByRole('button', { name: /^新しい旅/ }))
    await wait(70_000)
    expect(show()).toBeNull()
    click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'やめる' })[0])
    await wait(31_000)
    expect(show()).not.toBeNull()
  })

  it.each(['reduced', 'off'])('動きを抑えている時（%s）は始めない', async motionLevel => {
    localStorage.setItem('roguelike-cardgame.presentation.v1', JSON.stringify({ motionLevel }))
    await leave()
    await wait(70_000)
    expect(show()).toBeNull()
  })
})
