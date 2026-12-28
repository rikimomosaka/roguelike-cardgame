// src/Client/src/v2/run/PauseMenu.tsx
// 旅の途中のメニュー。旅はサーバーに保存されているので、いつやめても続きから遊べる。キーでも選べる（S・F・Q・X。F は「感想を送る」が出ている時だけ）。
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { FEEDBACK_MAX, fetchFeedbackLink, isFeedbackTooSoon, sendFeedback, type FeedbackLink } from '../../api/feedback'
import { BUILD_STAMP_LABEL } from '../../buildStamp'
import { useAccount } from '../../context/AccountContext'
import { SettingsScreen } from '../screens/SettingsScreen'
import { BuildStamp } from '../ui/BuildStamp'
import { Sheet } from '../ui/kv'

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

/** 感想に添える「今の画面」の、画面での呼び名。 */
const WHERE_NAME: Readonly<Record<string, string>> = {
  map: 'マップ', battle: '戦闘', event: 'イベント', reward: '報酬', merchant: '商人', rest: '休憩', relic: 'レリック',
}

export function PauseMenu({ inBattle, room, busy, where = inBattle ? 'battle' : 'map', onClose, onExit, onAbandon }: Props) {
  const [view, setView] = useState<'menu' | 'settings' | 'abandon' | 'feedback'>('menu')
  /** 「感想を送る」を出すか（api/feedback.ts。分かるまでは出さない）。 */
  const [link, setLink] = useState<FeedbackLink>('hidden')
  /** 書きかけの文（メニューへ戻っても消さない）。 */
  const [draft, setDraft] = useState('')
  useEffect(() => {
    let cancelled = false
    void fetchFeedbackLink().then(value => { if (!cancelled) setLink(value) })
    return () => { cancelled = true }
  }, [])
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

type FeedbackProps = {
  link: Exclude<FeedbackLink, 'hidden'>
  where: string
  room: boolean
  draft: string
  onDraft: (text: string) => void
  onBack: () => void
}

/**
 * 感想を書いて送る窓。送れたと出すのは、サーバーが受け取ったと答えた時だけ。
 * 送れなかった時は、書いた文を残したまま、送れなかったと出す。つながっていない時（画面だけの確認）は、送るボタンを押せない。
 */
function FeedbackSheet({ link, where, room, draft, onDraft, onBack }: FeedbackProps) {
  const { accountId } = useAccount()
  const [state, setState] = useState<'writing' | 'sending' | 'sent'>('writing')
  const [error, setError] = useState<string | null>(null)
  const sending = useRef(false)
  const text = draft.trim()
  const ready = link === 'connected' && accountId !== null && text.length > 0 && state === 'writing'

  async function send() {
    if (!ready || !accountId || sending.current) return
    sending.current = true
    setState('sending')
    setError(null)
    try {
      await sendFeedback(accountId, { text, screen: where, room })
      onDraft('')
      setState('sent')
    } catch (caught) {
      // サーバーの断った訳（中身が決まりに合わない・続けて送りすぎ）は、その文をそのまま出す。
      setError(`送れませんでした。${caught instanceof Error && caught.message ? `（${caught.message}）` : ''}書いた文は残っています。${isFeedbackTooSoon(caught) ? '少し待ってから、' : ''}もう一度お試しください。`)
      setState('writing')
    } finally {
      sending.current = false
    }
  }

  if (state === 'sent') {
    return (
      <Sheet title="感想を送る" onClose={onBack} closeLabel="戻る" className="kv-confirm kv-feedback">
        <p role="status">送りました。ありがとうございます。</p>
      </Sheet>
    )
  }
  return (
    <Sheet title="感想を送る" onClose={onBack} closeLabel="戻る" className="kv-confirm kv-feedback">
      <textarea className="kv-feedback__text" aria-label="感想" value={draft} maxLength={FEEDBACK_MAX} rows={6} disabled={state === 'sending'}
        placeholder="気づいた事・困った事・良かった所を、短くてもよいので書いてください。" onChange={event => onDraft(event.target.value)} />
      <p className="kv-feedback__with">
        いっしょに送る物: {BUILD_STAMP_LABEL}・今の画面（{WHERE_NAME[where] ?? where}）
        <span className="kv-num">{draft.length}／{FEEDBACK_MAX}</span>
      </p>
      {link === 'preview' && <p className="kv-feedback__hold">準備中: サーバーの受け口がまだ無いので、送れません（画面だけの確認です）。</p>}
      {error && <p className="kv-alert" role="alert">{error}</p>}
      <div className="kv-sheet__foot">
        <button type="button" className="kv-btn kv-btn--key" disabled={!ready} onClick={() => void send()}>
          {state === 'sending' ? '送っています…' : '送る'}
        </button>
      </div>
    </Sheet>
  )
}
