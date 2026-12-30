// src/Client/src/v2/ui/FeedbackSheet.tsx
// 感想を書いて送る窓（旅の途中のメニュー・旅の結果・メインメニューで同じ物）。出すかどうかは useFeedbackLink（api/feedback.ts）。
import { useRef, useState } from 'react'

import { FEEDBACK_MAX, isFeedbackTooSoon, sendFeedback, type FeedbackLink } from '../../api/feedback'
import { BUILD_STAMP_LABEL } from '../../buildStamp'
import { useAccount } from '../../context/AccountContext'
import { Sheet } from './kv'
import { useFeedbackLink } from './useFeedbackLink'
import '../styles/feedback.css'

/** 感想に添える「今の画面」の、画面での呼び名。 */
const WHERE_NAME: Readonly<Record<string, string>> = {
  map: 'マップ', battle: '戦闘', event: 'イベント', reward: '報酬', merchant: '商人', rest: '休憩', relic: 'レリック',
  result: '旅の結果', menu: 'メニュー',
}

type FeedbackProps = {
  link: Exclude<FeedbackLink, 'hidden'>
  /** 今開いている画面（map・battle・result・menu など）。感想に添える。 */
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
export function FeedbackSheet({ link, where, room, draft, onDraft, onBack }: FeedbackProps) {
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
        <span>一緒に送る物: {BUILD_STAMP_LABEL}・今の画面（{WHERE_NAME[where] ?? where}）。アカウントと旅の番号も一緒に記録します。</span>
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

/**
 * 旅の外（旅の結果・メインメニュー）の「感想を送る」のボタンと窓。サーバーが受け付けない配る版では出さない。
 * 書きかけの文は、窓を閉じても、この画面にいる間は残す。
 */
export function FeedbackButton({ where, className = 'kv-btn kv-btn--small' }: { where: 'result' | 'menu'; className?: string }) {
  const link = useFeedbackLink()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  if (link === 'hidden') return null
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {link === 'preview' ? '感想を送る（準備中）' : '感想を送る'}
      </button>
      {open && <FeedbackSheet link={link} where={where} room={false} draft={draft} onDraft={setDraft} onBack={() => setOpen(false)} />}
    </>
  )
}
