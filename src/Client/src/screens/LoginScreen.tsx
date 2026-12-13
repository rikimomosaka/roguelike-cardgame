import { useState } from 'react'
import { createAccount, loginAccount } from '../api/accounts'
import { ApiError } from '../api/client'
import { readLastAccountId, useAccount } from '../context/AccountContext'
import { TITLE_LOGO } from '../presentation/assets'
import { SoundSwitch } from '../components/SoundSwitch'
import { TitlePortraits } from '../components/TitlePortraits'
import './LoginScreen.css'

type Tab = 'new' | 'existing'

type Props = {
  onLoggedIn: (accountId: string) => void
}

const ID_PATTERN = /^[^/\\]{1,32}$/

function validateClientSide(id: string): string | null {
  if (!id.trim()) return 'アカウント ID を入力してください。'
  if (id.length > 32) return 'アカウント ID は 32 文字以内で入力してください。'
  if (!ID_PATTERN.test(id)) return 'アカウント ID に使用できない文字が含まれています。'
  return null
}

const PASSWORD_MIN_LENGTH = 4

function validatePassword(password: string): string | null {
  if (!password) return 'パスワードを入力してください。'
  if (password.length < PASSWORD_MIN_LENGTH)
    return `パスワードは ${PASSWORD_MIN_LENGTH} 文字以上で入力してください。`
  return null
}

export function LoginScreen({ onLoggedIn }: Props) {
  const { login } = useAccount()
  // 前にログインした ID があれば入力欄に入れ、「既存 ID で続行」から始める。
  const [lastId] = useState(readLastAccountId)
  const [tab, setTab] = useState<Tab>(lastId ? 'existing' : 'new')
  const [id, setId] = useState(lastId)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function handleSubmit() {
    setError(null)
    const clientError = validateClientSide(id) ?? validatePassword(password)
    if (clientError) {
      setError(clientError)
      return
    }

    setPending(true)
    try {
      const account = tab === 'new'
        ? await createAccount(id, password)
        : await loginAccount(id, password)
      // サーバーに保存されている綴り（大文字小文字）をそのまま使う。
      const accountId = account.id || id
      login(accountId, account.token ?? null)
      onLoggedIn(accountId)
    } catch (e) {
      if (e instanceof ApiError) {
        if (tab === 'new' && e.status === 409)
          setError('その ID はすでに使われています。')
        else if (tab === 'existing' && e.status === 404)
          setError('その ID は登録されていません。')
        else if (tab === 'existing' && e.status === 401)
          setError('パスワードが違います。')
        // 400（文字数など）と 429（まちがえ過ぎ）はサーバーの説明をそのまま出す。
        else if (e.status === 400 || e.status === 429)
          setError(e.message)
        else setError(`エラーが発生しました (HTTP ${e.status})`)
      } else {
        setError('ネットワークエラーが発生しました。')
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="login-screen">
      <div className="login-screen__pattern" aria-hidden="true" />
      <SoundSwitch />

      <div className="login-screen__content">
        <div className="login-screen__title-block">
          <h1 className="login-screen__title">
            <img className="login-screen__logo" src={TITLE_LOGO} alt="The Karmic Summoner" draggable={false} />
          </h1>
          <TitlePortraits />
        </div>

        <div className="login-screen__divider" aria-hidden="true" />

        <div role="tablist" className="login-screen__tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'new'}
            className="login-screen__tab"
            onClick={() => { setTab('new'); setError(null) }}
          >
            新規作成
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'existing'}
            className="login-screen__tab"
            onClick={() => { setTab('existing'); setError(null) }}
          >
            既存 ID で続行
          </button>
        </div>

        <div className="login-screen__form">
          <div className="login-screen__field">
            <div className="login-screen__field-label" aria-hidden="true">
              <span className="login-screen__field-mark">▸</span>
              アカウント ID
            </div>
            <input
              type="text"
              aria-label="アカウント ID"
              className="login-screen__input"
              value={id}
              onChange={(e) => setId(e.target.value)}
              maxLength={32}
              disabled={pending}
              autoComplete="username"
            />
          </div>

          <div className="login-screen__field">
            <div className="login-screen__field-label" aria-hidden="true">
              <span className="login-screen__field-mark">▸</span>
              パスワード
            </div>
            <input
              type="password"
              aria-label="パスワード"
              className="login-screen__input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={64}
              disabled={pending}
              autoComplete={tab === 'new' ? 'new-password' : 'current-password'}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleSubmit() }}
            />
            <p className="login-screen__hint">
              {tab === 'new'
                ? `${PASSWORD_MIN_LENGTH} 文字以上。次回からこの ID とパスワードで続きを遊べます。`
                : 'まだパスワードを決めていない ID は、ここで入力したものが設定されます。'}
            </p>
          </div>

          {error && (
            <p role="alert" className="login-screen__error">{error}</p>
          )}

          <button
            type="button"
            className="login-screen__submit"
            onClick={handleSubmit}
            disabled={pending}
          >
            <span className="login-screen__submit-mark" aria-hidden="true">▸</span>
            {tab === 'new' ? 'アカウント作成' : 'ログイン'}
          </button>
        </div>
      </div>

      <div className="login-screen__footer" aria-hidden="true">
        <span>v0.8.0 · PHASE 08</span>
        <span>{tab === 'new' ? 'NEW ACCOUNT' : 'SIGN IN'}</span>
      </div>
    </main>
  )
}
