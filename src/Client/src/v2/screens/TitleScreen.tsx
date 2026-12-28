// src/Client/src/v2/screens/TitleScreen.tsx
// 表紙（ログイン）。極光の氷原に主人公が立ち、ロゴは光の輪から集まって形になる。
// ID とパスワードの決まり・エラーの文は v1 の LoginScreen と同じ。
import { useState } from 'react'
import { createAccount, loginAccount } from '../../api/accounts'
import { ApiError } from '../../api/client'
import { readLastAccountId, useAccount } from '../../context/AccountContext'
import { BuildStamp } from '../ui/BuildStamp'
import { PixelLogo } from '../ui/PixelLogo'
import { SoundSwitch } from '../ui/SoundSwitch'
import { StandingHero } from '../ui/StandingHero'
import { fitFor } from '../ui/standing'
import { useStageSize } from '../ui/useStageSize'
import { Ground } from '../world/Ground'
import { usePlace } from '../world/world'

type Tab = 'new' | 'existing'

const ID_PATTERN = /^[^/\\]{1,32}$/
const PASSWORD_MIN_LENGTH = 4
const TITLE_HEROES = ['default', 'striker_shion', 'striker_cain', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra'] as const
// 開くたびに（ページを読み込むたびに）、表紙に立つ主人公を替える。
const TITLE_HERO = TITLE_HEROES[Math.floor(Math.random() * TITLE_HEROES.length)]
/** 氷の崖の光が当たる側。 */
const ICELIGHT = { from: 1, color: 'rgba(150, 236, 255, 0.95)' } as const
/**
 * 表紙に立つ姿の高さ（比が 1 の人の絵の高さ）と、足元（舞台の下の端から上へ。styles/front.css の .kv-title__hero）、絵の上の端と舞台の上の端の間に残す余り（舞台の px）。
 * 背の高い人（鎌を掲げたカイン）が立つ時だけ、絵の上の端が舞台の上の端より下に来るまで縮める（ui/standing.ts の fitFor。メニューと同じ決まり。足元は動かさない）。
 */
const TITLE_STAND = { height: 560, feet: 26, headroom: 8 } as const

function validate(id: string, password: string): string | null {
  if (!id.trim()) return 'アカウント ID を入力してください。'
  if (id.length > 32) return 'アカウント ID は 32 文字以内で入力してください。'
  if (!ID_PATTERN.test(id)) return 'アカウント ID に使用できない文字が含まれています。'
  if (!password) return 'パスワードを入力してください。'
  if (password.length < PASSWORD_MIN_LENGTH) return `パスワードは ${PASSWORD_MIN_LENGTH} 文字以上で入力してください。`
  return null
}

export function TitleScreen({ onLoggedIn }: { onLoggedIn: (accountId: string) => void }) {
  const { login } = useAccount()
  const [lastId] = useState(readLastAccountId)
  const [tab, setTab] = useState<Tab>(lastId ? 'existing' : 'new')
  const [id, setId] = useState(lastId)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  usePlace('title')
  const stage = useStageSize()
  const stand = TITLE_STAND.height * fitFor([TITLE_HERO], TITLE_STAND.height, stage.height - TITLE_STAND.feet - TITLE_STAND.headroom)

  async function submit() {
    setError(null)
    const problem = validate(id, password)
    if (problem) {
      setError(problem)
      return
    }
    setPending(true)
    try {
      const account = tab === 'new' ? await createAccount(id, password) : await loginAccount(id, password)
      const accountId = account.id || id
      login(accountId, account.token ?? null)
      onLoggedIn(accountId)
    } catch (e) {
      if (e instanceof ApiError) {
        if (tab === 'new' && e.status === 409) setError('その ID はすでに使われています。')
        else if (tab === 'existing' && e.status === 404) setError('その ID は登録されていません。')
        else if (tab === 'existing' && e.status === 401) setError('パスワードが違います。')
        else if (e.status === 400 || e.status === 429) setError(e.message)
        else setError(`エラーが発生しました (HTTP ${e.status})`)
      } else {
        setError('ネットワークエラーが発生しました。')
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="kv-screen kv-title">
      <Ground><StandingHero id={TITLE_HERO} height={stand} rim={ICELIGHT} className="kv-title__hero" /></Ground>
      <h1 className="kv-title__logo"><PixelLogo width={560} gather /></h1>

      <form className="kv-win kv-login" onSubmit={(event) => { event.preventDefault(); void submit() }}>
        <div className="kv-toggle kv-login__tabs" role="tablist" aria-label="ログインの方法">
          <button type="button" role="tab" aria-selected={tab === 'new'} onClick={() => { setTab('new'); setError(null) }}>
            はじめて
          </button>
          <button type="button" role="tab" aria-selected={tab === 'existing'} onClick={() => { setTab('existing'); setError(null) }}>
            続きから
          </button>
        </div>
        <label className="kv-field">
          <span className="kv-field__label">アカウント ID</span>
          <input
            className="kv-input"
            type="text"
            aria-label="アカウント ID"
            value={id}
            maxLength={32}
            disabled={pending}
            autoComplete="username"
            onChange={(event) => setId(event.target.value)}
          />
        </label>
        <label className="kv-field">
          <span className="kv-field__label">パスワード</span>
          <input
            className="kv-input"
            type="password"
            aria-label="パスワード"
            value={password}
            maxLength={64}
            disabled={pending}
            autoComplete={tab === 'new' ? 'new-password' : 'current-password'}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error
          ? <p role="alert" className="kv-alert kv-login__hint">{error}</p>
          : (
            <p className="kv-login__hint">
              {tab === 'new'
                ? `${PASSWORD_MIN_LENGTH} 文字以上。次からこの ID とパスワードで続きを遊べます。`
                : 'まだパスワードを決めていない ID は、ここで入力したものが設定されます。'}
            </p>
          )}
        <button type="submit" className="kv-btn kv-btn--key kv-login__submit" disabled={pending}>
          {pending ? '確かめています…' : tab === 'new' ? 'アカウントを作る' : 'ログイン'}
        </button>
      </form>
      <SoundSwitch />
      <BuildStamp />
    </main>
  )
}
