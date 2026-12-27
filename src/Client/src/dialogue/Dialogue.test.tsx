import { act, fireEvent, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DialogueProvider } from './DialogueProvider'
import { useDialogue, type DialogueApi } from './DialogueContext'
import { DIALOGUE_CHAR_MS, DIALOGUE_ENTRANCE_MS, DIALOGUE_FAST_HOLD_MS } from './DialogueLayer'
import { stageAt } from './stage'
import type { DialogueResult, DialogueScene } from './types'
import { TUTORIAL_BATTLE_ROWS, TUTORIAL_OFFER_SCENE, tutorialScene } from './scripts/tutorialBattle'

const SERA = { id: 'default', name: 'セラ' }
const SHION = { id: 'striker_shion', name: 'シオン' }

const DUO: DialogueScene = {
  id: 'duo',
  cast: { left: SERA, right: SHION },
  lines: [
    { side: 'left', text: 'あいう' },
    { side: 'right', text: 'かき' },
  ],
}

let api: DialogueApi
function Grab({ onApi }: { onApi: (value: DialogueApi) => void }) {
  const value = useDialogue()
  useEffect(() => { onApi(value) }, [onApi, value])
  return <button type="button">下の画面</button>
}

function setup() {
  return render(<DialogueProvider><Grab onApi={value => { api = value }} /></DialogueProvider>)
}

function startScene(scene: DialogueScene) {
  let result: DialogueResult | undefined
  act(() => { void api.play(scene).then(value => { result = value }) })
  return () => result
}

const text = () => screen.getByTestId('dialogue-text').textContent
const advanceArea = () => screen.getByRole('button', { name: '次へ' })
/** 文字送りは 1 文字ごとに次のタイマーを掛け直すので、1 文字ずつ進める。 */
const typeChars = (count: number) => {
  for (let i = 0; i < count; i++) act(() => { vi.advanceTimersByTime(DIALOGUE_CHAR_MS) })
}

describe('会話ウインドウ', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('つかさのHDが読めない行だけ同じ表情のドット絵を使い、次の表情でHDに戻る', () => {
    setup()
    startScene({
      id: 'tsukasa-fallback',
      cast: { center: { id: 'tsukasa', name: 'つかさ' } },
      lines: [
        { side: 'center', expression: 'sparkle', text: '期待' },
        { side: 'center', expression: 'blush_g', text: '照れ' },
      ],
    })
    const face = () => document.querySelector('.dlg__actor--center img')!
    expect(face().getAttribute('src')).toBe('/assets/dialogue/tsukasa_sparkle.webp')
    fireEvent.error(face())
    expect(face().getAttribute('src')).toBe('/assets/dialogue/tsukasa_sparkle.png')
    expect(face().classList.contains('is-hd')).toBe(false)

    typeChars(2)
    fireEvent.click(advanceArea())
    expect(face().getAttribute('src')).toBe('/assets/dialogue/tsukasa_blush_g.webp')
    expect(face().classList.contains('is-hd')).toBe(true)
  })

  it('文字を順に出し、クリックで全文 → 次の行 → 終わる', async () => {
    setup()
    const result = startScene(DUO)
    expect(text()).toBe('')
    act(() => { vi.advanceTimersByTime(DIALOGUE_CHAR_MS) })
    expect(text()).toBe('あ')

    fireEvent.click(advanceArea())
    expect(text()).toBe('あいう')
    expect(screen.getByText('セラ')).toBeTruthy()

    fireEvent.click(advanceArea())
    typeChars(5)
    expect(text()).toBe('かき')
    expect(screen.getByText('シオン')).toBeTruthy()
    // 話していない左の人は暗くする。
    expect(document.querySelector('.dlg__actor--left')?.classList.contains('is-listening')).toBe(true)
    expect(document.querySelector('.dlg__actor--right')?.classList.contains('is-listening')).toBe(false)

    fireEvent.click(advanceArea())
    await act(async () => { await Promise.resolve() })
    expect(result()).toEqual({ status: 'done' })
    expect(screen.queryByTestId('dialogue-layer')).toBeNull()
  })

  it('Enter で送れて、会話中のキー入力は下の画面に届かない', () => {
    setup()
    startScene(DUO)
    const below = vi.fn()
    window.addEventListener('keydown', below)
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(text()).toBe('あいう')
    expect(below).not.toHaveBeenCalled()
    window.removeEventListener('keydown', below)
  })

  it('早送りは全文を即座に出して自動で進む', async () => {
    setup()
    const result = startScene(DUO)
    fireEvent.click(screen.getByRole('button', { name: '▶▶ 早送り' }))
    expect(text()).toBe('あいう')
    act(() => { vi.advanceTimersByTime(DIALOGUE_FAST_HOLD_MS) })
    expect(text()).toBe('かき')
    act(() => { vi.advanceTimersByTime(DIALOGUE_FAST_HOLD_MS) })
    await act(async () => { await Promise.resolve() })
    expect(result()).toEqual({ status: 'done' })
  })

  it.each(['keyup', 'blur'])('Ctrl で次の行まで早送りした後、%s で止めても全文が残る', stop => {
    setup()
    startScene(DUO)
    fireEvent.keyDown(window, { key: 'Control' })
    act(() => { vi.advanceTimersByTime(DIALOGUE_FAST_HOLD_MS) })
    expect(text()).toBe('かき')
    if (stop === 'keyup') fireEvent.keyUp(window, { key: 'Control' })
    else fireEvent.blur(window)
    expect(text()).toBe('かき')
    act(() => { vi.advanceTimersByTime(DIALOGUE_FAST_HOLD_MS) })
    expect(text()).toBe('かき')
  })

  it('SKIP はシーンを終える。確認の文があれば確認してから終える', async () => {
    setup()
    const first = startScene(DUO)
    fireEvent.click(screen.getByRole('button', { name: 'SKIP ▶|' }))
    await act(async () => { await Promise.resolve() })
    expect(first()).toEqual({ status: 'skipped' })

    const second = startScene({ ...DUO, id: 'confirm', skipConfirm: 'やめる？' })
    fireEvent.click(screen.getByRole('button', { name: 'SKIP ▶|' }))
    expect(screen.getByText('やめる？')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'いいえ' }))
    expect(screen.queryByText('やめる？')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'SKIP ▶|' }))
    fireEvent.click(screen.getByRole('button', { name: 'はい' }))
    await act(async () => { await Promise.resolve() })
    expect(second()).toEqual({ status: 'skipped' })
  })

  it('選択肢は出し終えてから出し、選ぶまで進まない', async () => {
    setup()
    const result = startScene({
      id: 'choice',
      cast: { center: { id: 'tsukasa', name: 'つかさ', expression: 'normal' } },
      lines: [{ side: 'center', text: 'どうする？', choices: [{ id: 'yes', label: 'はい' }, { id: 'no', label: 'いいえ' }] }],
    })
    expect(screen.queryByRole('group', { name: '選択肢' })).toBeNull()
    fireEvent.click(advanceArea())
    fireEvent.click(advanceArea())
    expect(screen.getByRole('group', { name: '選択肢' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'いいえ' }))
    await act(async () => { await Promise.resolve() })
    expect(result()).toEqual({ status: 'done', choice: 'no' })
  })

  it('ログにこれまでの台詞が残る（シーンをまたいでも残る）', () => {
    setup()
    startScene(DUO)
    fireEvent.click(advanceArea())
    fireEvent.click(advanceArea())
    fireEvent.click(screen.getByRole('button', { name: 'LOG' }))
    const log = screen.getByRole('region', { name: '会話のログ' })
    expect(log.textContent).toContain('セラ')
    expect(log.textContent).toContain('あいう')
    expect(log.textContent).toContain('かき')
    // ログを開いている間はクリックで進まない。
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(screen.getByTestId('dialogue-layer')).toBeTruthy()
  })

  it('会話中に呼ばれた会話は順番待ちになる', async () => {
    setup()
    startScene(DUO)
    startScene({ ...DUO, id: 'next', lines: [{ side: 'left', text: '次' }] })
    fireEvent.click(screen.getByRole('button', { name: 'SKIP ▶|' }))
    await act(async () => { await Promise.resolve() })
    typeChars(2)
    expect(text()).toBe('次')
  })

  it('帯は下の操作を止めず、会話が出ている間は隠れる', () => {
    setup()
    act(() => { api.showBand('「小突き」を使ってみよう') })
    expect(screen.getByTestId('dialogue-band').textContent).toBe('「小突き」を使ってみよう')
    expect(screen.queryByTestId('dialogue-layer')).toBeNull()
    startScene(DUO)
    expect(screen.queryByTestId('dialogue-band')).toBeNull()
    act(() => { api.showBand(null) })
    fireEvent.click(screen.getByRole('button', { name: 'SKIP ▶|' }))
    expect(screen.queryByTestId('dialogue-band')).toBeNull()
  })
})

describe('立ち絵の配置', () => {
  it('表情と入れ替えを前の行から引き継ぐ', () => {
    const scene: DialogueScene = {
      id: 's',
      cast: { center: { id: 'tsukasa', name: 'つかさ', expression: 'normal' } },
      lines: [
        { side: 'center', text: 'a' },
        { side: 'center', text: 'b', expression: 'smile' },
        { side: 'center', text: 'c' },
        { side: 'left', text: 'd', actor: SERA },
      ],
    }
    expect(stageAt(scene, 0).center?.expression).toBe('normal')
    expect(stageAt(scene, 2).center?.expression).toBe('smile')
    expect(stageAt(scene, 3).left?.id).toBe('default')
  })
})

describe('チュートリアルの台本', () => {
  it('練習の台本（見直し用を含む 52 行）と、行の範囲からのシーンを持つ', () => {
    expect(TUTORIAL_BATTLE_ROWS).toHaveLength(52)
    const guard = tutorialScene('1-17', '1-18').lines[1]
    expect(guard.text).toMatch(/６ダメージ.*ぴったり６ブロック.*\n.*ジャストガードで、ゲージが１増える/)
    // 英字の補足（JustGuard）は付けない（2026-12-27〜）。
    expect(guard.text).not.toMatch(/just\s*guard|ｊｕｓｔ/i)
    expect(new Set(TUTORIAL_BATTLE_ROWS.map(row => row.id)).size).toBe(TUTORIAL_BATTLE_ROWS.length)
    const intro = tutorialScene('0-1', '0-4')
    expect(intro.lines.map(line => line.expression)).toEqual(['sparkle', 'wink', 'smile', 'beam'])
    expect(intro.lines[2].text).toBe('クリア条件はボスを倒して戻ってくること！\n報酬やイベントでデッキを育てながら進もう！')
    expect(intro.cast.center?.id).toBe('tsukasa')
    expect(intro.skipConfirm).toBeTruthy()
    expect(intro.lines[3].text).toContain('\n')
    expect(() => tutorialScene('9-9')).toThrow()
  })

  it('初回の声かけでは、まだ名乗っていないので影と「？？？」で出す', () => {
    setup()
    startScene(TUTORIAL_OFFER_SCENE)
    expect(document.querySelector('.dlg__actor--center')?.classList.contains('is-silhouette')).toBe(true)
    expect(document.querySelector('.dlg__name')?.textContent).toBe('？？？')
  })
})

describe('登場の演出', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const ENTRANCE: DialogueScene = {
    id: 'e',
    entrance: true,
    cast: { center: { id: 'tsukasa', name: 'つかさ', expression: 'normal' } },
    lines: [{ side: 'center', text: 'やあ' }],
  }

  it('演出が終わってから台詞を出し始める', () => {
    setup()
    startScene(ENTRANCE)
    expect(document.querySelector('.dlg--entrance')).not.toBeNull()
    typeChars(5)
    expect(text()).toBe('')
    act(() => { vi.advanceTimersByTime(DIALOGUE_ENTRANCE_MS) })
    expect(document.querySelector('.dlg--entrance')).toBeNull()
    typeChars(2)
    expect(text()).toBe('やあ')
  })

  it('クリックで演出を飛ばす（台詞は飛ばさない）', () => {
    setup()
    const result = startScene(ENTRANCE)
    fireEvent.click(advanceArea())
    expect(document.querySelector('.dlg--entrance')).toBeNull()
    expect(text()).toBe('')
    expect(result()).toBeUndefined()
  })
})
