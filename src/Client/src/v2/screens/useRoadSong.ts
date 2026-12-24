// src/Client/src/v2/screens/useRoadSong.ts
// 結果の画面の曲。旅を終えたばかりの時は、短い曲（旅を越えた・途中で終わった）の後に、歩いた道の曲（audio/road.ts）が自分から始まる。
// 図鑑で昔の旅を開いた時は、ボタンで聴く。止めた時・終わった時・閉じた時は、メニューの曲へ戻す。
import { useEffect, useMemo, useState } from 'react'
import type { RunResultDto } from '../../api/types'
import { roadCode, stepTimes } from '../audio/road'
import { songOf, type SongId } from '../audio/songs'
import { useKvSound } from '../ui/kvHooks'
import { VERDICT } from '../ui/labels'

/** 旅の終わりの短い曲が鳴り終わる頃（ms）。 */
const FANFARE_MS = { victory: 2100, defeat: 2900 } as const

export type RoadSong = {
  /** 鳴らす曲。記録に通ったマスが無い時は、ふつうの結果の曲。 */
  id: SongId
  /** マスごとの、曲の頭からの秒（通った順）。 */
  times: readonly number[]
  /** 灯りの様子。still = 全部灯っている ／ waiting = 曲を待って、まだ暗い ／ playing = 曲に合わせて灯る。 */
  phase: 'still' | 'waiting' | 'playing'
  /** 何回目か。変わったら、灯りを頭からやり直す。 */
  take: number
  play: () => void
  stop: () => void
}

/** past = 図鑑で開いた昔の旅。 */
export function useRoadSong(result: RunResultDto, past: boolean): RoadSong {
  const sound = useKvSound()
  const fallen = (VERDICT[result.outcome] ?? VERDICT.Abandoned).dark
  const code = useMemo(() => roadCode(result.journeyLog ?? [], fallen), [fallen, result])
  const id: SongId = code ? `result#${code}` : 'result'
  const times = useMemo(() => stepTimes(songOf('result'), code), [code])
  const [{ phase, take }, setShow] = useState<Pick<RoadSong, 'phase' | 'take'>>({ phase: past ? 'still' : 'waiting', take: 0 })

  useEffect(() => {
    if (past) return
    const cue = fallen ? 'defeat' : 'victory'
    sound.stop(700)
    sound.se(cue)
    const timer = window.setTimeout(() => {
      sound.bgm(id, 300)
      setShow(before => ({ phase: 'playing', take: before.take + 1 }))
    }, FANFARE_MS[cue])
    return () => window.clearTimeout(timer)
  }, [fallen, id, past, sound])

  const listening = past && phase === 'playing'
  useEffect(() => {
    if (!listening) return
    return () => sound.bgm('title', 900)
  }, [listening, sound])

  return {
    id, times, phase, take,
    play: () => {
      sound.bgm(id, 250)
      setShow({ phase: 'playing', take: take + 1 })
    },
    stop: () => setShow({ phase: 'still', take }),
  }
}
