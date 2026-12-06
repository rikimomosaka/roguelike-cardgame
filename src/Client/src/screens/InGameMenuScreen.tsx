import { type RefObject, useEffect, useState } from 'react'
import { abandonRun, heartbeat } from '../api/runs'
import type { RunResultDto } from '../api/types'
import { Popup } from '../components/Popup'
import { useAccount } from '../context/AccountContext'
import { useAudio } from '../audio'
import { SettingsScreen } from './SettingsScreen'
import { systemIcon } from '../presentation/assets'
import './InGameMenuScreen.css'

type Props = {
  onClose: () => void
  onExitToMenu: () => void
  onAbandon: (result: RunResultDto | null) => void
  elapsedSecondsRef: RefObject<number>
  /** 戦闘中等で「メニューに戻る」を押した時に確認ダイアログを挟むか */
  requireExitConfirm?: boolean
  /**
   * ルームのランでの立場。ゲストは「あきらめる」が無く、「ルームから抜ける」（CPU が代わり、いつでも戻れる）になる。
   * ホストが抜けると、戻るまで全員が待つ（戻らなければランが終わる）。
   */
  roomRole?: 'host' | 'guest'
}

type Mode = 'main' | 'settings' | 'confirm-abandon' | 'confirm-exit'

export function InGameMenuScreen({ onClose, onExitToMenu, onAbandon, elapsedSecondsRef, requireExitConfirm: requireExitConfirmProp, roomRole }: Props) {
  // ルームのランは、抜けても戦闘は続く（CPU が代わる・ホストなら全員が待つ）ので、確認は挟まない。
  const requireExitConfirm = requireExitConfirmProp && !roomRole
  const canAbandon = roomRole !== 'guest'
  const { accountId } = useAccount()
  const [mode, setMode] = useState<Mode>('main')
  const [busy, setBusy] = useState(false)
  const { flushSettings } = useAudio()
  // ゲーム設定を右上の × で閉じる（下の「メニューに戻る」と同じく、変えた設定を保存してから戻る）。
  const closeSettings = () => {
    void flushSettings()
    setMode('main')
  }

  function currentElapsed(): number {
    const now = performance.now()
    const baseline = elapsedSecondsRef.current ?? now
    const e = Math.max(0, Math.floor((now - baseline) / 1000))
    // 報告した整数秒ぶんだけ起点を進め、サブ秒の余りを次回に持ち越す。
    // 同時に、二重加算（MapScreen unmount の cleanup heartbeat が同区間を
    // もう一度送ってしまう問題）も自動的に防げる。
    elapsedSecondsRef.current = baseline + e * 1000
    return e
  }

  async function exit() {
    if (!accountId || busy) return
    setBusy(true)
    const e = currentElapsed()
    try {
      // 経過時間の報告はホストだけ（ゲストの分はサーバーが受け付けない）。
      if (roomRole !== 'guest') await heartbeat(accountId, e).catch(() => {})
      onExitToMenu()
    } finally {
      setBusy(false)
    }
  }

  async function confirmAbandon() {
    if (!accountId || busy) return
    setBusy(true)
    try {
      const result = await abandonRun(accountId, currentElapsed()).catch(() => null)
      onAbandon(result)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (mode !== 'main') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const key = e.key.toLowerCase()
      if (key === 's') {
        e.preventDefault()
        setMode('settings')
      } else if (key === 'q') {
        if (busy) return
        e.preventDefault()
        if (requireExitConfirm) setMode('confirm-exit')
        else void exit()
      } else if (key === 'x' && canAbandon) {
        e.preventDefault()
        setMode('confirm-abandon')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, busy, accountId, requireExitConfirm, canAbandon])

  // 右上の歯車（メニュー）ボタンの位置をクリックしても閉じる。
  // メニューの背景が画面を覆っていてボタンにクリックが届かないので、座標で判定する。
  // 歯車ボタン自身の開閉処理（トグル）と二重にならないよう、ここで止める。
  useEffect(() => {
    if (mode !== 'main') return
    const onClick = (e: MouseEvent) => {
      const gear = document.querySelector<HTMLElement>('.topbar__btn[aria-label="メニュー"]')
      if (!gear) return
      const r = gear.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('click', onClick, true)
    return () => window.removeEventListener('click', onClick, true)
  }, [mode, onClose])

  if (mode === 'settings') {
    return (
      <Popup
        open
        variant="modal"
        popupClassName="popup--game-menu"
        title="ゲーム設定"
        width={560}
        onClose={closeSettings}
        closeOnEsc={false}
        headRight={
          // 下までスクロールして「メニューに戻る」を押さなくても閉じられるように（他の窓と同じ右上の ×）。
          <button type="button" className="im-close" onClick={closeSettings} aria-label="ゲーム設定を閉じる">
            ×
          </button>
        }
      >
        <div className="im-settings-wrap">
          <SettingsScreen onBack={() => setMode('main')} embedded />
        </div>
      </Popup>
    )
  }

  if (mode === 'confirm-exit') {
    return (
      <Popup
        open
        variant="confirm"
        popupClassName="popup--game-menu"
        title="メニューに戻る"
        width={420}
        closeOnEsc={false}
        footer={
          <div className="im-confirm-foot">
            <button
              type="button"
              className="im-confirm-btn im-confirm-btn--cancel"
              onClick={() => setMode('main')}
              disabled={busy}
            >
              キャンセル
            </button>
            <button
              type="button"
              className="im-confirm-btn im-confirm-btn--danger"
              onClick={() => void exit()}
              disabled={busy}
            >
              タイトルへ戻る
            </button>
          </div>
        }
      >
        <p className="im-confirm-body">
          戦闘進行は <em>失われます</em>。<br />
          次回ログイン時、このマスを最初から踏み直すことになります。<br />
          それでもタイトルに戻りますか？
        </p>
      </Popup>
    )
  }

  if (mode === 'confirm-abandon') {
    return (
      <Popup
        open
        variant="confirm"
        popupClassName="popup--game-menu"
        title="放棄の確認"
        width={420}
        closeOnEsc={false}
        footer={
          <div className="im-confirm-foot">
            <button
              type="button"
              className="im-confirm-btn im-confirm-btn--cancel"
              onClick={() => setMode('main')}
              disabled={busy}
            >
              キャンセル
            </button>
            <button
              type="button"
              className="im-confirm-btn im-confirm-btn--danger"
              onClick={() => void confirmAbandon()}
              disabled={busy}
            >
              放棄する
            </button>
          </div>
        }
      >
        <p className="im-confirm-body">
          本当にこのランを放棄しますか？<br />
          この操作は <em>取り消せません</em>。<br />
          履歴に「放棄」として記録されます。
        </p>
      </Popup>
    )
  }

  return (
    <Popup
      open
      variant="modal"
      popupClassName="popup--game-menu"
      title="ゲームメニュー"
      width={420}
      onClose={onClose}
      closeOnEsc
      headRight={
        <button type="button" className="im-close" onClick={onClose} aria-label="メニューを閉じる">
          ×
        </button>
      }
    >
      <ul className="im-items">
        <li>
          <button
            type="button"
            className="im-item im-item--resume"
            onClick={onClose}
            aria-label="続ける"
          >
            <span className="im-item-icon" aria-hidden="true">
              <img src={systemIcon('continue')} alt="" draggable={false} />
            </span>
            <span className="im-item-body">
              <span className="im-item-name">続ける</span>
              <span className="im-item-desc">ゲームに戻る</span>
            </span>
            <span className="im-item-hotkey" aria-hidden="true">ESC</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="im-item im-item--settings"
            onClick={() => setMode('settings')}
            aria-label="ゲーム設定"
          >
            <span className="im-item-icon" aria-hidden="true">
              <img src={systemIcon('settings')} alt="" draggable={false} />
            </span>
            <span className="im-item-body">
              <span className="im-item-name">ゲーム設定</span>
              <span className="im-item-desc">音量 / 表示 / 操作ヒント</span>
            </span>
            <span className="im-item-hotkey" aria-hidden="true">S</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="im-item im-item--save"
            onClick={() => {
              if (requireExitConfirm) setMode('confirm-exit')
              else void exit()
            }}
            disabled={busy}
            aria-label={roomRole === 'guest' ? 'ルームから抜ける' : 'メニューに戻る'}
          >
            <span className="im-item-icon" aria-hidden="true">
              <img src={systemIcon('map')} alt="" draggable={false} />
            </span>
            <span className="im-item-body">
              <span className="im-item-name">{roomRole === 'guest' ? 'ルームから抜ける' : 'メニューに戻る'}</span>
              <span className="im-item-desc">
                {roomRole === 'guest' ? 'タイトルに戻る（CPU が代わります。いつでも戻れます）'
                  : roomRole === 'host' ? 'タイトルに戻る（戻るまで全員が待ちます。3 分戻らないとランが終わります）'
                  : 'タイトルに戻る（ラン継続保存）'}
              </span>
            </span>
            <span className="im-item-hotkey" aria-hidden="true">Q</span>
          </button>
        </li>
        {canAbandon && <li>
          <button
            type="button"
            className="im-item im-item--danger"
            onClick={() => setMode('confirm-abandon')}
            aria-label="あきらめる"
          >
            <span className="im-item-icon" aria-hidden="true">
              <img src={systemIcon('abandon')} alt="" draggable={false} />
            </span>
            <span className="im-item-body">
              <span className="im-item-name">あきらめる</span>
              <span className="im-item-desc">
                {roomRole === 'host'
                  ? '全員のランを終えてタイトルへ（履歴に放棄として記録）'
                  : 'このランを破棄してタイトルへ（履歴に放棄として記録）'}
              </span>
            </span>
            <span className="im-item-hotkey" aria-hidden="true">X</span>
          </button>
        </li>}
      </ul>
    </Popup>
  )
}
