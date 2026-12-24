// src/Client/src/v2/ui/Typed.tsx
// 会話の窓の文。1 字ずつ、小さな音を立てて出る（全部の字の場所は最初から取ってあるので、途中で折り返しは変わらない）。
// 文が替わる時は、key を替えて作り直す。done を渡すと、すぐに全部出す（窓を押した時など）。silent = 音を立てない。
// paused の間は、字を進めない。label = 読み上げる文（見せる文に、折り返しを入れてある時）。
import { useEffect, useState } from 'react'
import { usePresentationSettings } from '../../presentation'
import { useKvSound } from './kvHooks'

const LETTER_MS = 26
/** 読点・句点では、ひと息おく。 */
const PAUSE: Readonly<Record<string, number>> = { '。': 9, '、': 5, '！': 9, '？': 9, '…': 3 }
/** 音を立てるのは、この字数ごと（1 字ずつだと、うるさい）。 */
const LETTERS_PER_SOUND = 2

type Props = {
  text: string
  label?: string
  done?: boolean
  silent?: boolean
  paused?: boolean
  onDone?: () => void
}

export function Typed({ text, label = text, done, silent, paused, onDone }: Props) {
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const sound = useKvSound()
  const [count, setCount] = useState(0)
  const letters = [...text]
  const all = done || level === 'off' || count >= letters.length
  useEffect(() => {
    if (all) {
      onDone?.()
      return
    }
    if (paused) return
    const wait = LETTER_MS * (1 + (PAUSE[letters[count - 1]] ?? 0))
    const timer = window.setTimeout(() => {
      if (!silent && count % LETTERS_PER_SOUND === 0 && !/[\s「」。、！？…]/.test(letters[count])) sound.se('letter')
      setCount(value => value + 1)
    }, wait)
    return () => window.clearTimeout(timer)
    // 字の並びは text から決まる。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, count, paused, silent, text])
  if (all && label === text) return <>{text}</>
  return (
    <>
      <span className="kv-hidden">{label}</span>
      <span aria-hidden="true">{all ? text : <>{letters.slice(0, count).join('')}<span className="kv-typed__rest">{letters.slice(count).join('')}</span></>}</span>
    </>
  )
}
