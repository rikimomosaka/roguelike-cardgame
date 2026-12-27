import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { adminRequest } from './api'

const Workspace = lazy(() => import('./Workspace'))

export default function Entry() {
  const [session, setSession] = useState('')
  const [prompt, setPrompt] = useState(false)
  const [error, setError] = useState('')
  const taps = useRef<number[]>([])
  function close() {
    void adminRequest('logout', undefined, {}).catch(() => {})
    setSession('')
    setPrompt(false)
    setError('')
  }
  useEffect(() => {
    const reset = () => { setSession(''); setPrompt(false); taps.current = [] }
    const expire = () => {
      reset()
      setError('管理セッションが切れました。再度開いてください。')
    }
    const accountChanged = (e:StorageEvent) => { if (!e.key || e.key.startsWith('rcg.account')) reset() }
    window.addEventListener('storage', accountChanged)
    window.addEventListener('admin-expired', expire)
    return () => {
      window.removeEventListener('storage', accountChanged)
      window.removeEventListener('admin-expired', expire)
    }
  }, [])
  useEffect(()=>{
    if (!session) return
    let timer: ReturnType<typeof setTimeout>
    const refresh=()=>{
      clearTimeout(timer)
      timer=setTimeout(()=>window.dispatchEvent(new Event('admin-expired')),15*60*1000)
    }
    // 有効な管理応答に合わせて更新。期限を延ばすだけの自動通信は行わない。
    refresh()
    window.addEventListener('admin-active',refresh)
    return ()=>{clearTimeout(timer);window.removeEventListener('admin-active',refresh)}
  },[session])
  function tap() {
    const now = performance.now()
    taps.current = [...taps.current.filter(t => now - t <= 2000), now]
    if (taps.current.length >= 7) { taps.current = []; setPrompt(true) }
  }
  return <>
    <button type="button" style={{ all: 'unset', cursor: 'pointer', touchAction: 'manipulation' }}
      onKeyDown={e => { if (e.repeat || e.nativeEvent.isComposing) e.preventDefault() }} onClick={tap}>設定</button>
    {prompt && createPortal(<div data-kv-escape="" style={{ position: 'fixed', inset: 0, zIndex: 999999, background: '#101723', color: 'white', font: '16px sans-serif', overflow: 'auto' }}>
      {session ? <Suspense fallback="読込中"><Workspace session={session} close={close} /></Suspense> :
        <form style={{ margin: '20vh auto', maxWidth: 400 }} onSubmit={async e => {
          e.preventDefault()
          const password = new FormData(e.currentTarget).get('password')
          e.currentTarget.reset()
          try { setSession((await adminRequest<{session:string}>('open', undefined, { password })).session) }
          catch { setError('再認証に失敗しました。時間をおいて再度お試しください。') }
        }}>
          <h2>管理者の再認証</h2>
          <label>パスワード <input type="password" name="password" required autoComplete="off" /></label>
          <p role="alert">{error}</p>
          <button>管理を開く</button> <button type="button" onClick={close}>戻る</button>
        </form>}
    </div>, document.body)}
  </>
}
