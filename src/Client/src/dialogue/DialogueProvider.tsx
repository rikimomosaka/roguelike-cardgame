import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { DialogueContext, type DialogueApi } from './DialogueContext'
import { DialogueLayer } from './DialogueLayer'
import type { DialogueFocusRect, DialogueLogEntry, DialogueResult, DialogueScene } from './types'
import './Dialogue.css'

/** ログに残す行数の上限（古いものから消す）。 */
const LOG_LIMIT = 300

type Playing = { key: number; scene: DialogueScene; resolve: (result: DialogueResult) => void }

/**
 * 会話ウインドウを、どの画面からでも呼び出せるようにする（`useDialogue().play(scene)`）。
 * ゲーム画面（1280×720 の舞台）の中に重ねて出すので、AppStage の内側に置く。
 * 会話中は画面全体を覆い、下の画面のクリックとキー入力を止める。
 * 帯（`showBand`）は操作待ちの案内で、下の操作は止めない。会話が出ている間は隠す。
 */
export function DialogueProvider({ children }: { children: ReactNode }) {
  const [playing, setPlaying] = useState<Playing | null>(null)
  const [band, setBand] = useState<{ text: string; shout: boolean } | null>(null)
  const [focus, setFocus] = useState<DialogueFocusRect | null>(null)
  const [log, setLog] = useState<DialogueLogEntry[]>([])
  const queueRef = useRef<Playing[]>([])
  const keyRef = useRef(0)
  const playingRef = useRef<Playing | null>(null)

  const start = useCallback((next: Playing | null) => {
    playingRef.current = next
    setPlaying(next)
  }, [])

  const play = useCallback((scene: DialogueScene) => new Promise<DialogueResult>(resolve => {
    const entry: Playing = { key: ++keyRef.current, scene, resolve }
    // 会話中に呼ばれたら、今の会話が終わってから出す。
    if (playingRef.current) queueRef.current.push(entry)
    else start(entry)
  }), [start])

  const handleFinish = useCallback((result: DialogueResult) => {
    const current = playingRef.current
    start(queueRef.current.shift() ?? null)
    current?.resolve(result)
  }, [start])

  const handleLine = useCallback((entry: DialogueLogEntry) => {
    setLog(previous => [...previous, entry].slice(-LOG_LIMIT))
  }, [])

  const api = useMemo<DialogueApi>(() => ({
    play,
    showBand: (text: string | null, options?: { shout?: boolean }) =>
      setBand(text === null ? null : { text, shout: options?.shout === true }),
    setFocus,
    playing: playing !== null,
  }), [play, playing])

  return (
    <DialogueContext.Provider value={api}>
      {children}
      {band && !playing && (
        <div className={`dlg-band${band.shout ? ' dlg-band--shout' : ''}`} role="status" data-testid="dialogue-band">
          <div className="dlg-band__inner" key={band.text}>{band.text}</div>
        </div>
      )}
      {playing && (
        <DialogueLayer
          key={playing.key}
          scene={playing.scene}
          log={log}
          onLine={handleLine}
          onFinish={handleFinish}
          focus={focus}
        />
      )}
    </DialogueContext.Provider>
  )
}
