// src/Client/src/v2/run/useRoomSync.ts
// ルームの旅の、サーバーとの合わせ方。いつ取り直すか（useRoomSync）と、困り事の知らせ（useRoomTrouble）。
// 取り直した物の受け取り方は RunScreen の sync。ルームでない旅では、どちらも何もしない。
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { RoomDto, RunStateDto } from '../../api/types'
import type { RoomConnectionState } from '../../room/roomConnection'
import { isHostConnected } from '../../room/roomView'
import { roomTrouble } from './party'

/** ホストが離れている間、期限の過ぎた旅が終わったかを見に行く間隔。 */
const WATCH_MS = 3000

/** だれかが何かをした知らせ・席の出入り・ホストが離れている間の数秒ごとに、sync を呼ぶ。listen は、旅の知らせを聞き始める関数（戻り値で、やめる）。 */
export function useRoomSync(run: RunStateDto, room: RoomDto | null, listen: (listener: () => void) => () => void, sync: () => void) {
  const look = useEffectEvent(sync)
  const inRoom = !!run.room
  useEffect(() => inRoom ? listen(() => look()) : undefined, [inRoom, listen])

  const seats = inRoom ? room?.seats.map(seat => `${seat.memberId}:${seat.connected}`).join() : undefined
  const known = useRef(seats)
  useEffect(() => {
    const before = known.current
    known.current = seats
    if (seats !== undefined && seats !== before) look()
  }, [seats])

  const hostAway = !isHostConnected(run)
  useEffect(() => {
    if (!hostAway) return
    const timer = window.setInterval(() => look(), WATCH_MS)
    return () => window.clearInterval(timer)
  }, [hostAway])
}

/** ルームの困り事の文（party.ts の roomTrouble）。ホストが離れている間だけ、残り時間を 1 秒ごとに読み直す。 */
export function useRoomTrouble(run: RunStateDto, link: RoomConnectionState): string | null {
  const [now, setNow] = useState(() => Date.now())
  const counting = !!run.room && !isHostConnected(run)
  useEffect(() => {
    if (!counting) return
    const look = () => setNow(Date.now())
    const first = window.setTimeout(look, 0)
    const timer = window.setInterval(look, 1000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [counting])
  return roomTrouble(run, link, now)
}
