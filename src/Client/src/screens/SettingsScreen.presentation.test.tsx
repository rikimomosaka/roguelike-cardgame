import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PresentationProvider } from '../presentation'
import { SettingsScreen } from './SettingsScreen'

vi.mock('../context/AccountContext', () => ({
  useAccount: () => ({ accountId: 'presentation-test' }),
}))

const audioState = vi.hoisted(() => ({ settingsLoaded: true, saveStatus: 'idle' }))

vi.mock('../audio', () => ({
  useAudio: () => ({
    settings: { master: 80, bgm: 70, se: 60, voice: 50 },
    ...audioState,
    updateSettings: vi.fn(),
    flushSettings: vi.fn(),
  }),
}))

describe('SettingsScreen presentation controls', () => {
  beforeEach(() => {
    window.localStorage.clear()
    audioState.settingsLoaded = true
    audioState.saveStatus = 'idle'
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    } as MediaQueryList)))
  })

  it('初回オフ。音を切っても音量の保存値は維持する', () => {
    render(<PresentationProvider><SettingsScreen onBack={() => undefined} /></PresentationProvider>)
    const sound = within(screen.getByRole('group', { name: '音の再生' }))
    const off = sound.getByRole('button', { name: 'オフ' })
    expect(off.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(sound.getByRole('button', { name: 'オン' }))
    expect(localStorage.getItem('rcg.soundEnabled')).toBe('1')
    fireEvent.click(off)
    expect(localStorage.getItem('rcg.soundEnabled')).toBeNull()
    expect(screen.getByRole('slider', { name: '全体' })).toHaveValue('80')
    expect(screen.getByRole('slider', { name: '効果音・操作音' })).toHaveValue('60')
  })

  it('音量の取得失敗と保存失敗を区別し、戦闘UIの選択を残す', () => {
    audioState.settingsLoaded = false
    audioState.saveStatus = 'error'
    render(<PresentationProvider><SettingsScreen onBack={() => undefined} /></PresentationProvider>)
    expect(screen.getByText(/音量の読み込みに失敗しました/)).toBeTruthy()
    expect(screen.queryByText('読み込み中…')).toBeNull()
    expect(screen.queryByText(/保存に失敗/)).toBeNull()
    expect(screen.getByRole('group', { name: '戦闘UI' })).toBeTruthy()
  })

  it('キャラ別装飾を既定にして、レイアウトと別に従来版への切り替えを保存する', () => {
    const settings = <PresentationProvider><SettingsScreen onBack={() => undefined} /></PresentationProvider>
    const option = (name: string) => within(screen.getByRole('group', { name: 'イラスト・戦闘装飾' }))
      .getByRole('button', { name })
    const view = render(settings)
    expect(option('キャラ別')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(option('従来'))
    view.unmount()
    render(settings)
    expect(option('従来')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '金縁（高速）' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('remembers the battle theme and lets the player restore both previous layouts', () => {
    const settings = <PresentationProvider><SettingsScreen onBack={() => undefined} /></PresentationProvider>
    const option = (name: string) => within(screen.getByRole('group', { name: '戦闘UI' }))
      .getByRole('button', { name })
    const view = render(settings)
    expect(option('金縁（高速）').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(option('星環（高速）'))
    expect(option('星環（高速）').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(option('従来'))
    view.unmount()
    render(settings)
    expect(option('従来').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(option('金縁（高速）'))
    expect(option('金縁（高速）').getAttribute('aria-pressed')).toBe('true')
  })

  it('updates shake, flash, motion, and UI scale without changing audio settings', () => {
    render(
      <PresentationProvider>
        <SettingsScreen onBack={() => undefined} />
      </PresentationProvider>,
    )

    fireEvent.click(within(screen.getByRole('group', { name: '画面揺れ' }))
      .getByRole('button', { name: 'OFF' }))
    fireEvent.click(within(screen.getByRole('group', { name: '閃光表現' }))
      .getByRole('button', { name: 'OFF' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'モーション量' }))
      .getByRole('button', { name: '軽減' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'UIサイズ' }))
      .getByRole('button', { name: '110%' }))

    expect(document.documentElement.dataset.motion).toBe('reduced')
    expect(document.documentElement.dataset.shake).toBe('off')
    expect(document.documentElement.dataset.flash).toBe('off')
    expect(document.documentElement.dataset.uiScale).toBe('110')
  })

  it('opens the dev screen only after tapping the title 7 times quickly (hidden command)', () => {
    const onOpenDev = vi.fn()
    render(
      <PresentationProvider>
        <SettingsScreen onBack={() => undefined} onOpenDev={onOpenDev} />
      </PresentationProvider>,
    )
    const title = screen.getByRole('heading', { name: '❖ SETTINGS ❖' })
    for (let i = 0; i < 6; i++) fireEvent.click(title)
    expect(onOpenDev).not.toHaveBeenCalled()
    fireEvent.click(title)
    expect(onOpenDev).toHaveBeenCalledTimes(1)
  })
})
