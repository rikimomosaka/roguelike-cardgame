import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PresentationProvider } from '../presentation'
import { SettingsScreen } from './SettingsScreen'

vi.mock('../context/AccountContext', () => ({
  useAccount: () => ({ accountId: 'skin-test' }),
}))

const audio = vi.hoisted(() => ({ flushSettings: vi.fn<() => Promise<void>>() }))
vi.mock('../audio', () => ({
  useAudio: () => ({
    settings: { master: 80, bgm: 70, se: 60, voice: 50 },
    settingsLoaded: true,
    saveStatus: 'idle',
    updateSettings: vi.fn(),
    flushSettings: audio.flushSettings,
  }),
}))

const switchUiSkin = vi.hoisted(() => vi.fn())
vi.mock('../uiSkin', async original => ({ ...await original<typeof import('../uiSkin')>(), switchUiSkin }))

describe('従来の設定画面から、別枠の画面（ドットファンタジー）へ切り替える', () => {
  beforeEach(() => {
    switchUiSkin.mockReset()
    audio.flushSettings.mockReset().mockResolvedValue(undefined)
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false, media: '', onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    } as MediaQueryList)))
  })

  const choices = () => within(screen.getByRole('group', { name: '画面のデザイン' }))

  it('従来が選ばれていて、押しても何も起きない', () => {
    render(<PresentationProvider><SettingsScreen onBack={() => undefined} /></PresentationProvider>)
    expect(choices().getByRole('button', { name: '従来' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(choices().getByRole('button', { name: '従来' }))
    expect(switchUiSkin).not.toHaveBeenCalled()
  })

  it('ドットファンタジーを選ぶと、音量を保存してから切り替える', async () => {
    render(<PresentationProvider><SettingsScreen onBack={() => undefined} /></PresentationProvider>)
    fireEvent.click(choices().getByRole('button', { name: /^ドットファンタジー/ }))
    await waitFor(() => expect(switchUiSkin).toHaveBeenCalledWith('v2'))
    expect(audio.flushSettings).toHaveBeenCalledTimes(1)
  })

  it('音量の保存に失敗しても切り替えられる', async () => {
    audio.flushSettings.mockRejectedValue(new Error('offline'))
    render(<PresentationProvider><SettingsScreen onBack={() => undefined} /></PresentationProvider>)
    fireEvent.click(choices().getByRole('button', { name: /^ドットファンタジー/ }))
    await waitFor(() => expect(switchUiSkin).toHaveBeenCalledWith('v2'))
  })
})
