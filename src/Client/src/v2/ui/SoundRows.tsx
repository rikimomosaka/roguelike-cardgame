// src/Client/src/v2/ui/SoundRows.tsx
// 音の行: 鳴らす・鳴らさない（端末ごと）と、全体・曲・効果音の音量（アカウントごと）。保存先は v1 と同じ。
// 設定の画面（screens/SettingsScreen.tsx）と、初めての人に出す「音の設定」の窓（lesson/SoundAsk.tsx）が、同じ物を出す。
import type { CSSProperties } from 'react'
import { useAudio } from '../../audio'
import { setSoundEnabled, useSoundEnabled } from '../../audio/soundSwitch'

function VolumeRow({ label, value, onChange, disabled }: { label: string; value: number; onChange: (value: number) => void; disabled?: boolean }) {
  return (
    <div className="kv-settings__row">
      <label htmlFor={`kv-volume-${label}`}>{label}</label>
      <input
        id={`kv-volume-${label}`}
        className="kv-range"
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        disabled={disabled}
        style={{ '--kv-part': `${value}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="kv-settings__value">{value}</span>
    </div>
  )
}

export function SoundRows() {
  const { settings, updateSettings, settingsLoaded, saveStatus } = useAudio()
  const soundOn = useSoundEnabled()
  const volumeOff = !soundOn || !settingsLoaded
  return (
    <>
      <div className="kv-settings__row">
        <span>音を鳴らす</span>
        <div className="kv-toggle" role="group" aria-label="音を鳴らす">
          <button type="button" aria-pressed={soundOn} onClick={() => setSoundEnabled(true)}>オン</button>
          <button type="button" aria-pressed={!soundOn} onClick={() => setSoundEnabled(false)}>オフ</button>
        </div>
      </div>
      <VolumeRow label="全体" value={settings.master} onChange={(master) => updateSettings({ master })} disabled={volumeOff} />
      <VolumeRow label="曲" value={settings.bgm} onChange={(bgm) => updateSettings({ bgm })} disabled={volumeOff} />
      <VolumeRow label="効果音" value={settings.se} onChange={(se) => updateSettings({ se })} disabled={volumeOff} />
      {saveStatus === 'error' && (
        <p className="kv-alert kv-settings__trouble" role="alert">
          {settingsLoaded ? '音量を保存できませんでした。もう一度動かすと、保存し直します。' : '音量を読み込めませんでした。少し待ってから、設定を開き直してください。'}
        </p>
      )}
    </>
  )
}
