// src/Client/src/v2/screens/SettingsScreen.tsx
// 設定（音・動きと文字）と、曲を聴く窓（テスト用のアカウントだけ）。保存先は v1 と同じ（音量はアカウント、動きと文字はブラウザー）。
// 曲を聴く窓が無い時は、設定の窓が画面の幅いっぱいに広がる。音の仕組みを説明する文は、出さない（2026-12-27〜）。
import { lazy, useState, useEffect, Suspense, useRef } from 'react'
import { adminAccountId } from '../../admin/accountId'
import { useAudio } from '../../audio'
import { useAccount } from '../../context/AccountContext'
import { usePresentationSettings, type MotionLevel, type PresentationSettings, type UiScale } from '../../presentation'

import { SoundRows } from '../ui/SoundRows'
import { useBackKey } from '../ui/useBackKey'
import { usePlace } from '../world/world'
import { SoundTest } from './SoundTest'

/** 「初期値に戻す」で戻す物（この画面で変えられる物だけ。従来の画面だけの設定には触らない）。 */
const FIRST = { motionLevel: 'full', screenShake: true, flashes: true, uiScale: 100 } as const satisfies Partial<PresentationSettings>
const MOTION_CHOICES: ReadonlyArray<readonly [MotionLevel, string]> = [['full', '標準'], ['reduced', '控えめ'], ['off', 'なし']]
const TEXT_CHOICES: ReadonlyArray<readonly [UiScale, string]> = [[90, '小さめ'], [100, '標準'], [110, '大きめ']]

const Entry = import.meta.env.DEV ? lazy(() => import('../../admin/Entry')) : null

export function SettingsScreen({ onBack, menuAccount }: { onBack: () => void, menuAccount?: string | null }) {
  const adminId = import.meta.env.DEV ? adminAccountId(menuAccount) : null
  const [allowed, setAllowed] = useState(false)
  useEffect(() => {
    if (!import.meta.env.DEV || !adminId) return
    const abort = new AbortController()
    void import('../../admin/api').then(({adminRequest}) =>
      adminRequest('access', undefined, undefined, abort.signal)).then(() => setAllowed(true)).catch(() => {})
    return () => abort.abort()
  }, [adminId])
  const { flushSettings } = useAudio()
  const { accountId } = useAccount()
  /** 「曲を聴く」は、テスト用のアカウントにだけ出す（管理の入口と同じ見分け方。ランの中の設定でも同じ）。 */
  const songs = adminAccountId(accountId) !== null
  const { settings: presentation, updatePresentationSettings, systemReducedMotion } = usePresentationSettings()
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
      <h1 className="kv-ribbon kv-settings__title">{adminId && allowed && Entry ? <Suspense fallback="設定"><Entry /></Suspense> : '設定'}</h1>
      {/* 「曲を聴く」の窓が無い時（data-solo）は、設定の窓を画面の幅いっぱいに広げて、音と、動きと文字を左右に並べる（styles/front.css）。 */}
      <div className="kv-settings__windows" data-solo={songs ? undefined : 'true'}>
        <div className="kv-win kv-settings__body">
          <div className="kv-settings__list kv-scroll">
            <section className="kv-settings__section" aria-labelledby="kv-settings-sound">
              <h2 id="kv-settings-sound"><i className="kv-gem" aria-hidden="true" />音</h2>
              <SoundRows />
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
        {songs && <SoundTest />}
      </div>
      <button type="button" className="kv-btn kv-backbtn" onClick={leave}>戻る</button>
    </main>
  )
}
