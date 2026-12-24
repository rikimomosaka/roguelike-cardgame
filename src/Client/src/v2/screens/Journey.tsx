// src/Client/src/v2/screens/Journey.tsx
// 歩いた道。通ったマスが層ごとに並び、歩いた道の曲に合わせて、通った順に 1 つずつ灯る。
// 時計は曲そのもの（audio/pulse.ts の songTime）。音がオフの時も、同じ拍で灯る。灯ったマスは消えない。
import { useEffect, useEffectEvent, useMemo, useState, type CSSProperties } from 'react'
import type { RunResultJourneyEntryDto, TileKind } from '../../api/types'
import { usePresentationSettings } from '../../presentation'
import { mapIcon } from '../../presentation/assets'
import { songTime } from '../audio/pulse'
import { songOf } from '../audio/songs'
import { NODE_ICON, NODE_NAME } from '../ui/labels'
import type { RoadSong } from './useRoadSong'

const TICK_MS = 33
/** 曲が鳴り始めるのを待つ長さ（秒）。過ぎたら、音の無い時計で灯す。 */
const PATIENCE = 0.6
/** 最後のマスが灯ってから、歩き終えたことにするまで（秒）。 */
const AFTERGLOW = 1.2

type Props = {
  log: readonly RunResultJourneyEntryDto[]
  /** 途中で終わった旅（最後のマスに印を付ける）。 */
  fallen: boolean
  song: RoadSong
  /** 曲が終わるまで聴く（図鑑）。false なら、道を歩き終えた所で終わり。 */
  whole: boolean
  onEnd: () => void
}

/** 曲に合わせて灯っているマスの数。 */
function useLamps({ id, times, phase, take }: RoadSong, whole: boolean, onEnd: () => void): number {
  const [lit, setLit] = useState(0)
  const [seen, setSeen] = useState(take)
  if (seen !== take) {
    setSeen(take)
    setLit(0)
  }
  const finish = useEffectEvent(onEnd)
  const playing = phase === 'playing' && times.length > 0
  useEffect(() => {
    if (!playing) return
    const from = performance.now()
    const walked = times[times.length - 1] + AFTERGLOW
    const { bars, barSeconds } = songOf(id)
    const timer = window.setInterval(() => {
      const heard = songTime()
      const own = heard?.id === id
      const now = own ? heard.seconds : (performance.now() - from) / 1000 - PATIENCE
      setLit(before => Math.max(before, times.filter(at => at <= now).length))
      if (now > (own && whole ? bars.length * barSeconds : walked)) finish()
    }, TICK_MS)
    return () => window.clearInterval(timer)
    // take が変わったら、時計も頭から。
  }, [id, playing, take, times, whole])
  return phase === 'still' ? times.length : lit
}

export function Journey({ log, fallen, song, whole, onEnd }: Props) {
  const { effectiveMotionLevel } = usePresentationSettings()
  const lamps = useLamps(song, whole, onEnd)
  const lit = effectiveMotionLevel === 'off' ? log.length : lamps
  const acts = useMemo(() => {
    const lines: { act: number; from: number; kinds: TileKind[] }[] = []
    log.forEach(({ act, kind, resolvedKind }, index) => {
      if (lines.at(-1)?.act !== act) lines.push({ act, from: index, kinds: [] })
      lines.at(-1)!.kinds.push(resolvedKind ?? kind)
    })
    return lines
  }, [log])
  return (
    <div className="kv-journey" role="group" aria-label="歩いた道" data-live={song.phase === 'still' ? undefined : 'true'}>
      {acts.map(({ act, from, kinds }) => {
        const here = Math.max(0, Math.min(kinds.length, lit - from))
        return (
          <div key={from} className="kv-journey__line"
            style={{ '--kv-steps': kinds.length, '--kv-gaps': Math.max(1, kinds.length - 1), '--kv-walked': Math.max(0, here - 1) } as CSSProperties}>
            <span className="kv-journey__act">第{act}層</span>
            {kinds.map((kind, index) => (
              <span key={index} className="kv-journey__node" data-kind={kind} title={NODE_NAME[kind] ?? kind}
                data-lit={index < here ? 'true' : undefined} data-end={fallen && from + index === log.length - 1 ? 'true' : undefined}>
                <img src={mapIcon(NODE_ICON[kind] ?? 'unknown')} alt={NODE_NAME[kind] ?? kind} draggable={false} />
              </span>
            ))}
          </div>
        )
      })}
    </div>
  )
}
