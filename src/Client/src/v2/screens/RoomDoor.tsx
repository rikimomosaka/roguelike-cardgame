// src/Client/src/v2/screens/RoomDoor.tsx
// マルチプレイの入口の窓: ルームを作るか、友達に聞いた番号で入る。
import { useState } from 'react'
import { Sheet } from '../ui/kv'

const CODE_LENGTH = 6
/** 全角で打っても、数字だけを取り出す。 */
const digits = (text: string) => text.normalize('NFKC').replace(/\D/g, '').slice(0, CODE_LENGTH)

type Props = {
  busy: boolean
  error: string | null
  onCreate: () => void
  onJoin: (code: string) => void
  onClose: () => void
}

export function RoomDoor({ busy, error, onCreate, onJoin, onClose }: Props) {
  const [code, setCode] = useState('')
  const [typing, setTyping] = useState(false)
  const whole = digits(code)
  return (
    <Sheet title="マルチプレイ" onClose={onClose} closeLabel="やめる" style={{ width: 600 }}>
      <div className="kv-door">
        <div className="kv-door__way">
          <p>ルームを作り、出てきた番号を友達に伝えます。4人まで、1人1キャラで遊べます。</p>
          <button type="button" className="kv-btn kv-btn--key kv-btn--large" disabled={busy} onClick={onCreate}>ルームを作る</button>
        </div>
        <form className="kv-door__way" onSubmit={event => {
          event.preventDefault()
          if (whole.length === CODE_LENGTH && !busy) onJoin(whole)
        }}>
          <label className="kv-field">
            <span className="kv-field__label">ルーム番号</span>
            <input className="kv-input" inputMode="numeric" autoComplete="off" placeholder="6桁の番号" value={typing ? code : whole}
              onCompositionStart={() => setTyping(true)}
              onCompositionEnd={event => { setTyping(false); setCode(event.currentTarget.value) }}
              onChange={event => setCode(event.target.value)} />
          </label>
          <button type="submit" className="kv-btn kv-btn--large" disabled={busy || whole.length !== CODE_LENGTH}>入る</button>
        </form>
        {error && <p className="kv-alert" role="alert">{error}</p>}
      </div>
    </Sheet>
  )
}
