// src/Client/src/v2/lesson/TalkWindow.tsx
// 案内役が話す窓。形（幅・高さ・顔のアイコンの入り方・文の始まり・行数）はいつも同じで、変わるのは出す位置（下か上か）だけ。
// 案内役は、全身ではなく、頭から胸までのアイコン（TutorFace）で出す（表情が分かるように）。
// 入りきらない文は、ページに分けて出す。1 回押すごとに 1 つだけ進む: 残りの字を出す → 次のページ → （最後のページの後でだけ）次の行。
// 押すのは画面のどこでもよい（Enter・スペースも）。話している間は、後ろの画面を触れないように、舞台全体を覆う。
import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { useKvSound } from '../ui/kvHooks'
import { holdTaps } from '../ui/tapGuard'
import { Typed } from '../ui/Typed'
import { NEXT_KEYS, SAY_ROWS, useReading } from '../ui/useReading'
import { useWindowFocus } from '../ui/windowHost'
import { BUST } from './faces'
import { Shout } from './Shout'
import type { Face } from './tutor'
import { TutorFace } from './TutorFace'

export type PageProps = {
  /** 行ごとに替わる番号（同じ文が続いても、出し直す）。 */
  id: number
  face: Face
  text: string
  name: string
  /** 名乗る前の、真っ黒の影。 */
  shadow?: boolean
  shout?: boolean
  /** 窓を上に出す（下の方にある物を説明する時）。 */
  high?: boolean
  /** 後ろに大写しで出ている間は、窓に人物を出さない。 */
  standing?: boolean
  /** 話を止めておく（設定の窓を開いている間・終了するかを聞いている間）。 */
  paused?: boolean
  /** 答え（ボタンの並び）。最後のページが全部出てから、右上の小さな窓に出す。答えは、話す窓を押しても選ばれない。 */
  choices?: ReactNode
  onNext?: () => void
  /** 「スキップ」: 今の話（1 まとまり）だけを飛ばす。 */
  onSkip?: () => void
  /** 「終了」: チュートリアルそのものをやめるかを聞く。 */
  onQuit?: () => void
}

/** 叫ぶ字を入れる所（窓の内側いっぱい。人物が窓にいる時は、その右）。CSS の .kv-talk__win[data-shout] と同じ。 */
const SHOUT_ROOM = { alone: { width: 1096, height: 186 }, beside: { width: 850, height: 186 } } as const
/** これより長く押し続けた時は、送らない。 */
const HOLD_MS = 600

export function TalkWindow({ id, face, text, name, shadow, shout, high, standing, paused, choices, onNext, onSkip, onQuit }: PageProps) {
  const sound = useKvSound()
  const windowRef = useRef<HTMLDivElement>(null)
  useWindowFocus(windowRef)
  const { probeRef, step, key, typed, whole, last, index, count } = useReading(id, text, SAY_ROWS)

  /** 1 つ進める。進む所が無ければ false。 */
  const press = useCallback((): boolean => {
    const moved = step()
    if (moved === 'none' || (moved === 'end' && !onNext)) return false
    if (moved === 'rest') return true
    if (moved === 'end') onNext?.()
    sound.se('tap', { volume: 0.5 })
    return true
  }, [onNext, sound, step])

  /** 指を置いた時刻（長押しの後の離しで、送らないように）。 */
  const heldFrom = useRef<number | null>(null)
  const hold = (event: PointerEvent) => { if (event.isPrimary) heldFrom.current = event.timeStamp }
  const tap = (event: MouseEvent) => {
    const from = heldFrom.current
    heldFrom.current = null
    if (from !== null && event.timeStamp - from > HOLD_MS) return
    if (press()) holdTaps(event)
  }

  useEffect(() => {
    if (paused) return
    // 話している間のキーは、後ろの画面（手札・地図の印）へ渡さない。
    const onKey = (event: KeyboardEvent) => {
      if (!NEXT_KEYS.has(event.key) || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('.kv-talk button')) return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) press()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [paused, press])
  /** 「スキップ」を押した後は、キーの行き先を窓へ戻す（ボタンに残すと、次の話を Enter・スペースで送るつもりが、また飛ばしてしまう）。 */
  const skip = () => {
    onSkip?.()
    windowRef.current?.focus({ preventScroll: true })
  }
  // 設定・終了の窓から戻った時は、キーの行き先も、この窓に戻す。
  useEffect(() => { if (!paused && document.activeElement === document.body) windowRef.current?.focus({ preventScroll: true }) }, [paused])

  return (
    <div className="kv-talk" role="dialog" aria-label={name} data-high={high ? 'true' : undefined} data-look={standing ? 'none' : 'bust'} hidden={paused} onPointerDown={hold} onClick={tap}>
      <div ref={windowRef} tabIndex={-1} className="kv-talk__win kv-saybox kv-win kv-win--clear" data-shout={shout ? 'true' : undefined}>
        <p className="kv-talk__text kv-saybox__text" aria-live="polite">
          {typed && (shout
            ? <Shout key={key} {...typed} {...SHOUT_ROOM[standing ? 'alone' : 'beside']} paused={paused} />
            : <Typed key={key} {...typed} paused={paused} />)}
        </p>
        <span ref={probeRef} className="kv-talk__probe kv-saybox__probe" aria-hidden="true" />
        {count > 1 && <small className="kv-talk__page kv-saybox__page" aria-label={`${count}ページのうち${index + 1}ページ目`}>{index + 1}／{count}</small>}
        {(onSkip || onQuit) && (
          // 「終了」が左、「スキップ」が右。ボタンの間を押しても、話は進めない。
          <div className="kv-talk__tools" onClick={event => event.stopPropagation()}>
            {onQuit && <button type="button" className="kv-btn kv-btn--small kv-talk__quit" onClick={onQuit}>終了</button>}
            {onSkip && <button type="button" className="kv-btn kv-btn--small kv-talk__skip" onClick={skip}>スキップ</button>}
          </div>
        )}
        {whole && last && choices && <div className="kv-talk__choices kv-win" onClick={event => event.stopPropagation()}>{choices}</div>}
        {whole && (!last || !choices) && <i className="kv-spear kv-talk__next kv-saybox__next" aria-hidden="true" />}
      </div>
      {/* 名札は、窓の外（兄弟）に置く。窓は開く時に clip-path で切り出されるので、中に置くと、窓の上へはみ出した上半分が、開く間は欠ける。 */}
      <b className="kv-ribbon kv-talk__name" data-tone="gold">{name}</b>
      {!standing && <TutorFace className="kv-talk__face" face={face} crop={BUST} shadow={shadow} />}
    </div>
  )
}
