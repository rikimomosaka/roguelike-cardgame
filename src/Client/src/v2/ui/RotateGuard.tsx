// src/Client/src/v2/ui/RotateGuard.tsx
// スマホを縦に持っている間、横向きにするよう促して画面を塞ぐ幕。横にすると、自分で消える。
// 幕が出ている間は、下の画面を押せない（幕が全面で受け、舞台も inert にする）。出すかどうかは landscape.ts。
import { useEffect, useSyncExternalStore } from 'react'
import { needsLandscape } from './landscape'

function subscribe(listener: () => void) {
  window.addEventListener('resize', listener)
  window.addEventListener('orientationchange', listener)
  return () => {
    window.removeEventListener('resize', listener)
    window.removeEventListener('orientationchange', listener)
  }
}
const read = () => needsLandscape(window.innerWidth, window.innerHeight)

export function RotateGuard() {
  const blocked = useSyncExternalStore(subscribe, read)
  // 下の舞台は、押せない・フォーカスも移らないようにする。
  useEffect(() => {
    const stage = document.querySelector('.kv-stage')
    stage?.toggleAttribute('inert', blocked)
    return () => { stage?.removeAttribute('inert') }
  }, [blocked])
  if (!blocked) return null
  return (
    <div className="kv-rotate" role="alertdialog" aria-modal="true" aria-labelledby="kv-rotate-title" aria-describedby="kv-rotate-text">
      <i className="kv-rotate__phone" aria-hidden="true" />
      <p id="kv-rotate-title" className="kv-rotate__title">スマホを横向きにしてください</p>
      <p id="kv-rotate-text" className="kv-rotate__text">このゲームは横向きの画面で遊びます。<br />本体を横に倒すと、続きから始まります。<br />回らない時は、画面の向きのロックを外してください。</p>
    </div>
  )
}
