// src/Client/src/v2/run/PauseMenu.tsx
// 旅の途中のメニュー。旅はサーバーに保存されているので、いつやめても続きから遊べる。キーでも選べる（S・F・Q・X。F は「感想を送る」が出ている時だけ）。
import { useEffect, useEffectEvent, useState } from 'react'

import { SettingsScreen } from '../screens/SettingsScreen'
import { BuildStamp } from '../ui/BuildStamp'
import { FeedbackSheet } from '../ui/FeedbackSheet'
import { Sheet } from '../ui/kv'
import { useFeedbackLink } from '../ui/useFeedbackLink'

type Props = {
  inBattle: boolean
  /** ルームでの立場。抜けても、戻れば続けられる。旅を終わらせられるのは、ホストだけ。 */
  room?: 'host' | 'guest'
  busy: boolean
  /** 今開いている画面（map・battle・event など）。感想に添える。 */
  where?: string
  onClose: () => void
  onExit: () => void
  onAbandon: () => void
}

export function PauseMenu({ inBattle, room, busy, where = inBattle ? 'battle' : 'map', onClose, onExit, onAbandon }: Props) {
  const [view, setView] = useState<'menu' | 'settings' | 'abandon' | 'feedback'>('menu')
  /** 「感想を送る」を出すか（api/feedback.ts。分かるまでは出さない）。 */
  const link = useFeedbackLink()
  /** 書きかけの文（メニューへ戻っても消さない）。 */
  const [draft, setDraft] = useState('')
  const choose = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    const key = event.key.toLowerCase()
    if (key === 's') setView('settings')
    else if (key === 'f' && link !== 'hidden') setView('feedback')
    else if (key === 'q') onExit()
    else if (key === 'x' && room !== 'guest' && !busy) setView('abandon')
    else return
    event.preventDefault()
  })
  useEffect(() => {
    if (view !== 'menu') return
    const press = (event: KeyboardEvent) => choose(event)
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [view])
  if (view === 'settings') {
    return <div className="kv-overlay"><SettingsScreen onBack={() => setView('menu')} /></div>
  }
  if (view === 'abandon') {
    return (
      <Sheet title="旅をあきらめる" onClose={() => setView('menu')} closeLabel="やめる" className="kv-confirm">
        <p>{room ? '全員のランが、ここで終わります。' : 'このランはここで終わります。'}続きから遊ぶことはできません。</p>
        <div className="kv-sheet__foot">
          <button type="button" className="kv-btn kv-btn--ruby" disabled={busy} onClick={onAbandon}>あきらめる</button>
        </div>
      </Sheet>
    )
  }
  if (view === 'feedback' && link !== 'hidden') {
    return <FeedbackSheet link={link} where={where} room={room !== undefined} draft={draft} onDraft={setDraft} onBack={() => setView('menu')} />
  }
  return (
    <Sheet title="ひと休み" onClose={onClose} closeLabel="旅に戻る" className="kv-pause">
      <ul>
        <li>
          <button type="button" className="kv-command" onClick={() => setView('settings')} aria-keyshortcuts="S">
            <b>設定</b><small>音・画面の動き・文字の大きさ</small><kbd aria-hidden="true">S</kbd>
          </button>
        </li>
        {link !== 'hidden' && (
          <li>
            <button type="button" className="kv-command" onClick={() => setView('feedback')} aria-keyshortcuts="F">
              <b>感想を送る</b>
              <small>{link === 'preview' ? '準備中: 画面だけの確認です。まだ送れません。' : '気づいた事・困った事を、作っている人へ'}</small>
              <kbd aria-hidden="true">F</kbd>
            </button>
          </li>
        )}
        <li>
          <button type="button" className="kv-command" onClick={onExit} aria-keyshortcuts="Q">
            <b>{room ? 'ルームから抜ける' : 'メニューへ戻る'}</b>
            <small>{room === 'guest' ? 'CPUが代わりに操作します。いつでも戻れます。'
              : room ? '戻るまで、全員が待ちます。3分戻らないと、ランが終わります。'
                : inBattle ? 'この戦闘の途中から続けられます。' : 'ここまでの旅は保存されています。'}</small>
            <kbd aria-hidden="true">Q</kbd>
          </button>
        </li>

        {room !== 'guest' && (
          <li>
            <button type="button" className="kv-command" disabled={busy} onClick={() => setView('abandon')} aria-keyshortcuts="X">
              <b>旅をあきらめる</b><small>{room ? '全員のランを終わらせます。' : 'このランを終わらせます。'}</small><kbd aria-hidden="true">X</kbd>
            </button>
          </li>
        )}
      </ul>
      <BuildStamp />
    </Sheet>
  )
}
