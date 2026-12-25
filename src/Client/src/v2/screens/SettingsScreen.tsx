// src/Client/src/v2/screens/SettingsScreen.tsx
// 設定（音・動きと文字）と、曲を聴く窓。保存先は v1 と同じ（音量はアカウント、動きと文字はブラウザー）。
import { useRef, type CSSProperties } from 'react'
import { useAudio } from '../../audio'
import { setSoundEnabled, useSoundEnabled } from '../../audio/soundSwitch'
import { usePresentationSettings, type MotionLevel, type PresentationSettings, type UiScale } from '../../presentation'

import { useBackKey } from '../ui/useBackKey'
import { usePlace } from '../world/world'
import { SoundTest } from './SoundTest'

/** 「初期値に戻す」で戻す物（この画面で変えられる物だけ。従来の画面だけの設定には触らない）。 */
const FIRST = { motionLevel: 'full', screenShake: true, flashes: true, uiScale: 100 } as const satisfies Partial<PresentationSettings>
const MOTION_CHOICES: ReadonlyArray<readonly [MotionLevel, string]> = [['full', '標準'], ['reduced', '控えめ'], ['off', 'なし']]
const TEXT_CHOICES: ReadonlyArray<readonly [UiScale, string]> = [[90, '小さめ'], [100, '標準'], [110, '大きめ']]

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

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { settings, updateSettings, flushSettings, settingsLoaded, saveStatus } = useAudio()
  const soundOn = useSoundEnabled()
  const { settings: presentation, updatePresentationSettings, systemReducedMotion } = usePresentationSettings()
  const volumeOff = !soundOn || !settingsLoaded
  const untouched = (Object.keys(FIRST) as (keyof typeof FIRST)[]).every(key => presentation[key] === FIRST[key])
  usePlace('settings')

  function leave() {
    void flushSettings()
    onBack()
  }
  const home = useRef<HTMLElement>(null)
  useBackKey(leave, home)


  return (
    <main className="kv-screen kv-settings" ref={home}>
      <h1 className="kv-ribbon kv-settings__title">設定</h1>
      <div className="kv-settings__windows">
        <div className="kv-win kv-settings__body">
          <div className="kv-settings__list kv-scroll">
            <section className="kv-settings__section" aria-labelledby="kv-settings-sound">
              <h2 id="kv-settings-sound"><i className="kv-gem" aria-hidden="true" />音</h2>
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
              <p className="kv-settings__note">
                曲と効果音は、竪琴・笛・弦・太鼓と、昔のゲーム機のような音を、その場で合成して鳴らします。
                オフの間は、音のための処理を何も始めません。
              </p>
            </section>

            <section className="kv-settings__section" aria-labelledby="kv-settings-motion">
              <h2 id="kv-settings-motion"><i className="kv-gem" data-tone="leaf" aria-hidden="true" />動きと文字</h2>
              <div className="kv-settings__row">
                <span>画面の動き</span>
                <div className="kv-toggle" role="group" aria-label="画面の動き">
                  {MOTION_CHOICES.map(([level, label]) => (
                    <button key={level} type="button" aria-pressed={presentation.motionLevel === level}
                      onClick={() => updatePresentationSettings({ motionLevel: level })}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="kv-settings__row">
                <span>画面の揺れ</span>
                <div className="kv-toggle" role="group" aria-label="画面の揺れ">
                  <button type="button" aria-pressed={presentation.screenShake} onClick={() => updatePresentationSettings({ screenShake: true })}>あり</button>
                  <button type="button" aria-pressed={!presentation.screenShake} onClick={() => updatePresentationSettings({ screenShake: false })}>なし</button>
                </div>
              </div>
              <div className="kv-settings__row">
                <span>閃光表現</span>
                <div className="kv-toggle" role="group" aria-label="閃光表現">
                  <button type="button" aria-pressed={presentation.flashes} onClick={() => updatePresentationSettings({ flashes: true })}>あり</button>
                  <button type="button" aria-pressed={!presentation.flashes} onClick={() => updatePresentationSettings({ flashes: false })}>なし</button>
                </div>
              </div>
              <div className="kv-settings__row">
                <span>文字の大きさ</span>
                <div className="kv-toggle" role="group" aria-label="文字の大きさ">
                  {TEXT_CHOICES.map(([uiScale, label]) => (
                    <button key={uiScale} type="button" aria-pressed={presentation.uiScale === uiScale}
                      onClick={() => updatePresentationSettings({ uiScale })}>{label}</button>
                  ))}
                </div>
              </div>
              {systemReducedMotion && presentation.motionLevel === 'full' && (
                <p className="kv-settings__note">お使いの端末は、動きを減らす設定になっています。ここでも減らしたい時は、「画面の動き」を「控えめ」にしてください。</p>
              )}
              <button type="button" className="kv-btn kv-btn--small kv-settings__reset" disabled={untouched} onClick={() => updatePresentationSettings(FIRST)}>動きと文字を初期値に戻す</button>
            </section>
          </div>
        </div>
        <SoundTest />
      </div>
      <button type="button" className="kv-btn kv-backbtn" onClick={leave}>戻る</button>
    </main>
  )
}
