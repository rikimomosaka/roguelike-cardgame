// src/Client/src/v2/lesson/Shout.tsx
// 案内役が叫ぶ言葉（「つかさだよ～！」など）。窓いっぱいの大きな字が 1 字ずつ打ち込まれ、そのまま波になって弾む。
// 進め方（done・onDone・paused・label）は Typed と同じ。
import { useEffect, useState, type CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation'
import { useKvSound } from '../ui/kvHooks'
import { shoutSize } from './shoutSize'

/** 1 字ごとの間。 */
const LETTER_MS = 85

type Props = {
  text: string
  label?: string
  /** 字を入れる所（舞台の px）。いちばん大きく入る大きさにする。 */
  width: number
  height: number
  done?: boolean
  paused?: boolean
  onDone?: () => void
}

export function Shout({ text, label = text, width, height, done, paused, onDone }: Props) {
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const sound = useKvSound()
  const [count, setCount] = useState(0)
  const letters = [...text.replaceAll('\n', '')]
  const all = done || level === 'off' || count >= letters.length
  useEffect(() => {
    if (all) {
      onDone?.()
      return
    }
    if (paused) return
    const timer = window.setTimeout(() => {
      sound.se('letter', { volume: 1.6 })
      setCount(value => value + 1)
    }, LETTER_MS)
    return () => window.clearTimeout(timer)
    // 字の並びは text から決まる。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, count, paused, text])
  return (
    <span className="kv-shout" style={{ fontSize: shoutSize(letters.length, width, height) }}>
      <span className="kv-hidden">{label}</span>
      <span aria-hidden="true">
        {letters.map((letter, index) => (
          <i key={index} data-on={all || index < count ? 'true' : undefined} data-kv-motion="decor" style={{ '--kv-n': index } as CSSProperties}>{letter}</i>
        ))}
      </span>
    </span>
  )
}
