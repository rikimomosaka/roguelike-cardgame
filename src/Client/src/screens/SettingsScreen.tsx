// src/Client/src/screens/SettingsScreen.tsx
import { useRef } from 'react'
import { CornerBackButton } from '../components/CornerBackButton'
import { useAccount } from '../context/AccountContext'
import { useAudio } from '../audio'
import { setSoundEnabled, useSoundEnabled } from '../audio/soundSwitch'
import { usePresentationSettings, type BattleTheme, type MotionLevel, type UiScale } from '../presentation'
import { switchUiSkin, type UiSkin } from '../uiSkin'
import './SettingsScreen.css'

type Props = {
  onBack: () => void
  /**
   * 開発画面を開く（開発用のビルドの時だけ App が渡す）。隠し操作: 見出し「❖ SETTINGS ❖」を 2 秒以内に 7 回押す。
   */
  onOpenDev?: () => void
  embedded?: boolean
}

type SliderRowProps = {
  label: string
  value: number
  onChange: (v: number) => void
}

function SliderRow({ label, value, onChange }: SliderRowProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className="settings-screen__slider-row">
      <div className="settings-screen__slider-label">
        <span className="settings-screen__slider-label-mark" aria-hidden="true">♪</span>
        {label}
      </div>
      <div
        className="settings-screen__slider-track"
        style={{ '--fill': `${clamped}%` } as React.CSSProperties}
      >
        <div className="settings-screen__slider-fill" aria-hidden="true" />
        <div className="settings-screen__slider-thumb" aria-hidden="true" />
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={clamped}
          aria-label={label}
          className="settings-screen__slider-input"
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
      <div className="settings-screen__slider-value">{clamped}</div>
    </div>
  )
}

type ChoiceOption<T extends string | number> = {
  value: T
  label: string
}

type ChoiceRowProps<T extends string | number> = {
  label: string
  ariaLabel: string
  value: T
  options: readonly ChoiceOption<T>[]
  onChange: (value: T) => void
}

function ChoiceRow<T extends string | number>({
  label,
  ariaLabel,
  value,
  options,
  onChange,
}: ChoiceRowProps<T>) {
  return (
    <div className="settings-screen__select-row">
      <div className="settings-screen__slider-label">
        <span className="settings-screen__slider-label-mark" aria-hidden="true">◆</span>
        {label}
      </div>
      <div className="settings-screen__select-choices" role="group" aria-label={ariaLabel}>
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            className={`settings-screen__choice${option.value === value ? ' is-on' : ''}`}
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function SettingsScreen({ onBack, embedded, onOpenDev }: Props) {
  const { accountId } = useAccount()

  if (!accountId) {
    const rootClass = embedded
      ? 'settings-screen settings-screen--embedded'
      : 'settings-screen'
    return (
      <main className={rootClass}>
        {!embedded && <div className="settings-screen__pattern" aria-hidden="true" />}
        <div className="settings-screen__placeholder">
          <p>ログインが必要です。</p>
          <button type="button" className="settings-screen__back" onClick={onBack}>
            <span className="settings-screen__back-mark" aria-hidden="true">◂</span>
            メニューへ戻る
          </button>
        </div>
      </main>
    )
  }

  return <SettingsScreenInner onBack={onBack} embedded={embedded} onOpenDev={onOpenDev} />
}

type InnerProps = {
  onBack: () => void
  embedded?: boolean
  onOpenDev?: () => void
}

function SettingsScreenInner({ onBack, embedded, onOpenDev }: InnerProps) {
  const {
    settings,
    settingsLoaded,
    updateSettings,
    flushSettings,
    saveStatus,
  } = useAudio()
  const soundEnabled = useSoundEnabled()
  // 開発画面への隠し操作: 見出し「❖ SETTINGS ❖」を 2 秒以内に 7 回押す（開発用のビルドの時だけ）。
  const titleTapsRef = useRef<number[]>([])
  function handleTitleTap() {
    if (!onOpenDev) return
    const now = Date.now()
    const taps = [...titleTapsRef.current.filter(time => now - time < 2000), now]
    titleTapsRef.current = taps
    if (taps.length >= 7) {
      titleTapsRef.current = []
      void flushSettings()
      onOpenDev()
    }
  }
  const {
    settings: presentation,
    systemReducedMotion,
    effectiveMotionLevel,
    updatePresentationSettings,
    resetPresentationSettings,
  } = usePresentationSettings()
  const handleBack = () => {
    void flushSettings()
    onBack()
  }
  // 別枠のガワ「ドットファンタジー」（v2）へ切り替える。ページを読み直すので、音量の保存を先に済ませる。
  async function chooseSkin(next: UiSkin) {
    if (next === 'v1') return
    try { await flushSettings() } catch { /* 保存に失敗しても切り替える */ }
    switchUiSkin(next)
  }

  const statusClass =
    saveStatus === 'error'
      ? 'settings-screen__status settings-screen__status--error'
      : saveStatus === 'idle'
        ? 'settings-screen__status settings-screen__status--idle'
        : 'settings-screen__status'

  const statusText =
    saveStatus === 'saving'
      ? '保存中…'
      : saveStatus === 'saved'
        ? '保存済み'
        : saveStatus === 'error'
          ? settingsLoaded ? '音量の保存に失敗しました' : '音量の読み込みに失敗しました'
          : '未変更'

  const rootClass = embedded
    ? 'settings-screen settings-screen--embedded'
    : 'settings-screen'

  return (
    <main className={rootClass}>
      {!embedded && <div className="settings-screen__pattern" aria-hidden="true" />}
      {!embedded && <CornerBackButton onBack={handleBack} />}

      <div className="settings-screen__content">
        {!embedded && (
          <header className="settings-screen__header">
            <h2 className="settings-screen__title" onClick={handleTitleTap}>❖ SETTINGS ❖</h2>
            <div className="settings-screen__ornament" aria-hidden="true">✦ ✦ ✦</div>
          </header>
        )}

        <div className="settings-screen__body">
          <section className="settings-screen__section">
            <div className="settings-screen__section-title">
              <span>▸ AUDIO</span>
              <span className="settings-screen__section-title-sub">音量設定</span>
            </div>
            <ChoiceRow<'on' | 'off'>
              label="音の再生"
              ariaLabel="音の再生"
              value={soundEnabled ? 'on' : 'off'}
              options={[{ value: 'off', label: 'オフ' }, { value: 'on', label: 'オン' }]}
              onChange={value => setSoundEnabled(value === 'on')}
            />
            {!settingsLoaded ? (
              <p className="settings-screen__placeholder-inline">
                {saveStatus === 'error' ? '音量を取得できませんでした。表示・演出設定は変更できます。' : '読み込み中…'}
              </p>
            ) : (
              <>
                <SliderRow
                  label="全体"
                  value={settings.master}
                  onChange={(v) => updateSettings({ master: v })}
                />
                <SliderRow
                  label="BGM"
                  value={settings.bgm}
                  onChange={(v) => updateSettings({ bgm: v })}
                />
                <SliderRow
                  label="効果音・操作音"
                  value={settings.se}
                  onChange={(v) => updateSettings({ se: v })}
                />
              </>
            )}
          </section>

          <section className="settings-screen__section" aria-label="演出設定">
            <div className="settings-screen__section-title">
              <span>▸ PRESENTATION</span>
              <span className="settings-screen__section-title-sub">表示・演出設定</span>
            </div>
            <ChoiceRow<UiSkin>
              label="画面のデザイン"
              ariaLabel="画面のデザイン"
              value="v1"
              options={[
                { value: 'v1', label: '従来' },
                { value: 'v2', label: 'ドットファンタジー（新しい画面に切り替え）' },
              ]}
              onChange={next => void chooseSkin(next)}
            />
            <ChoiceRow<'gilded' | 'classic'>
              label="画面・カード枠"
              ariaLabel="画面・カード枠"
              value={presentation.screenFrame}
              options={[
                { value: 'gilded', label: '金縁' },
                { value: 'classic', label: '従来' },
              ]}
              onChange={screenFrame => updatePresentationSettings({ screenFrame })}
            />
            <ChoiceRow<'character' | 'original'>
              label="イラスト・戦闘装飾"
              ariaLabel="イラスト・戦闘装飾"
              value={presentation.artTheme}
              options={[
                { value: 'character', label: 'キャラ別' },
                { value: 'original', label: '従来' },
              ]}
              onChange={artTheme => updatePresentationSettings({ artTheme })}
            />
            <ChoiceRow<BattleTheme>
              label="戦闘UI"
              ariaLabel="戦闘UI"
              value={presentation.battleTheme}
              options={[
                { value: 'gilded', label: '金縁（高速）' },
                { value: 'night', label: '星環（高速）' },
                { value: 'classic', label: '従来' },
              ]}
              onChange={battleTheme => updatePresentationSettings({ battleTheme })}
            />
            <ChoiceRow<'rich' | 'classic'>
              label="戦闘演出"
              ariaLabel="戦闘演出"
              value={presentation.battleEffects}
              options={[
                { value: 'rich', label: '華やか' },
                { value: 'classic', label: '従来' },
              ]}
              onChange={battleEffects => updatePresentationSettings({ battleEffects })}
            />
            <ChoiceRow<MotionLevel>
              label="MOTION"
              ariaLabel="モーション量"
              value={presentation.motionLevel}
              options={[
                { value: 'full', label: '標準' },
                { value: 'reduced', label: '軽減' },
                { value: 'off', label: '停止' },
              ]}
              onChange={motionLevel => updatePresentationSettings({ motionLevel })}
            />
            <ChoiceRow<number>
              label="SHAKE"
              ariaLabel="画面揺れ"
              value={presentation.screenShake ? 1 : 0}
              options={[
                { value: 1, label: 'ON' },
                { value: 0, label: 'OFF' },
              ]}
              onChange={value => updatePresentationSettings({ screenShake: value === 1 })}
            />
            <ChoiceRow<number>
              label="FLASH"
              ariaLabel="閃光表現"
              value={presentation.flashes ? 1 : 0}
              options={[
                { value: 1, label: 'ON' },
                { value: 0, label: 'OFF' },
              ]}
              onChange={value => updatePresentationSettings({ flashes: value === 1 })}
            />
            <ChoiceRow<UiScale>
              label="UI SCALE"
              ariaLabel="UIサイズ"
              value={presentation.uiScale}
              options={[
                { value: 90, label: '90%' },
                { value: 100, label: '100%' },
                { value: 110, label: '110%' },
              ]}
              onChange={uiScale => updatePresentationSettings({ uiScale })}
            />
            <div className="settings-screen__presentation-note" aria-live="polite">
              {presentation.battleEffects === 'rich' && effectiveMotionLevel !== 'full'
                ? '追加の戦闘演出はモーション量が「標準」のときに表示されます。'
                : systemReducedMotion
                ? `OS のアニメーション効果がオフです。動きを減らしたい時は「モーション量」で軽減を選んでください（現在：${effectiveMotionLevel === 'off' ? '停止' : effectiveMotionLevel === 'reduced' ? '軽減' : '標準'}）。`
                : '演出設定はこの端末に自動保存されます。'}
              <button
                type="button"
                className="settings-screen__reset"
                onClick={resetPresentationSettings}
              >
                初期値に戻す
              </button>
            </div>
          </section>

        </div>

        <footer className="settings-screen__footer">
          <span className={statusClass} aria-live="polite">
            <span className="settings-screen__status-dot" aria-hidden="true">●</span>
            {statusText}
          </span>
          <button type="button" className="settings-screen__back" onClick={handleBack}>
            <span className="settings-screen__back-mark" aria-hidden="true">◂</span>
            メニューへ戻る
          </button>
        </footer>
      </div>
    </main>
  )
}
