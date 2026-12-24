// src/Client/src/v2/screens/TeamRow.tsx
// チームの並び（何人かで行けるサーバーだけ）。右の端が先頭（戦いでも、先頭が一番右に立つ）。
// 顔を押すとその人を見る。つかんで左右へ動かすと、並びが入れ替わる。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { usePresentationSettings } from '../../presentation'
import { startGrip, toStage } from '../battle/grip'
import { useKvSound } from '../ui/kvHooks'
import { OrderFlag } from '../ui/OrderFlag'
import { SeatFace } from '../ui/SeatFace'
import { stageRect } from '../ui/stageRect'
import { stageNow } from '../ui/useStageSize'
import { moveTo, seatAt } from './team'

type Props = {
  limit: number
  /** 並び（先頭から）。 */
  team: readonly string[]
  /** 今見ている人。 */
  shown: string | null
  disabled: boolean
  nameOf: (id: string) => string
  onLook: (id: string) => void
  onArrange: (team: readonly string[]) => void
}

/** つかんでいる顔。x・y = つかんだ所からのずれ（舞台の px）、to = 今離したら入る席。 */
type Held = { id: string; x: number; y: number; to: number }

/** 離した顔が、席へ滑り込む長さ。 */
const LAND_MS = 120
const place = (at: number, held?: Held): CSSProperties => ({ '--kv-at': at, translate: held ? `${held.x}px ${held.y}px` : undefined }) as CSSProperties

function TeamFace({ id, name, order, looking, quiet, onGrab, onPress }: {
  id: string
  name: string
  order: number
  looking: boolean
  /** 誰かをつかんでいる間は、説明を出さない。 */
  quiet: boolean
  onGrab: (event: ReactPointerEvent, id: string) => void
  onPress: (event: { detail: number }, id: string) => void
}) {
  const tip = useTooltipTarget(useMemo<TooltipContent | null>(() => quiet ? null : { name, desc: '右の端が先頭。つかんで動かすと、並びを入れ替えられる。' }, [name, quiet]))
  return (
    <button type="button" className="kv-team__face" {...tip} aria-pressed={looking} aria-label={`${order}人目 ${name}`}
      onPointerDown={event => onGrab(event, id)} onClick={event => onPress(event, id)}>
      <SeatFace characterId={id} />
    </button>
  )
}

export function TeamRow({ limit, team, shown, disabled, nameOf, onLook, onArrange }: Props) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const sound = useKvSound()
  const row = useRef<HTMLOListElement>(null)
  const release = useRef<(() => void) | null>(null)
  /** つかんで動かした後に来る「押した」は、数えない。 */
  const swallow = useRef(false)
  const landing = useRef<{ id: string; left: number; top: number } | null>(null)
  const [held, setHeld] = useState<Held | null>(null)
  const preview = held ? moveTo(team, held.id, held.to) : team
  const itemOf = (id: string) => row.current?.querySelector<HTMLElement>(`[data-member="${id}"]`)
  useEffect(() => () => release.current?.(), [])

  // 離した所から、席へ滑り込む。
  useLayoutEffect(() => {
    const from = landing.current
    if (held || !from) return
    landing.current = null
    const item = itemOf(from.id)
    if (!item?.animate || motion === 'off') return
    const to = stageRect(item)
    item.animate([{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: '0px 0px' }], { duration: LAND_MS, easing: 'steps(5)' })
  }, [held, motion, team])

  function grab(event: ReactPointerEvent, id: string) {
    swallow.current = false
    if (disabled || team.length < 2 || event.button !== 0 || !event.isPrimary) return
    release.current?.()
    const stage = stageNow()
    const start = toStage(event, row.current, stage)
    const seat = (x: number) => {
      const box = row.current!.getBoundingClientRect()
      const edge = (clientX: number) => toStage({ clientX, clientY: box.top }, row.current, stage).x
      const [left, right] = [edge(box.left), edge(box.right)]
      return seatAt(x, right, (right - left) / limit, team.length)
    }
    release.current = startGrip(event, () => row.current, () => stage, {
      alone: true,
      onMove(at) {
        swallow.current = true
        setHeld({ id, x: at.x - start.x, y: at.y - start.y, to: seat(at.x) })
        return true
      },
      onDrop(at) {
        const to = seat(at.x)
        if (team[to] === id) return
        sound.se('flip')
        onArrange(moveTo(team, id, to))
      },
      onEnd(moved) {
        release.current = null
        const item = moved ? itemOf(id) : null
        if (item) landing.current = { id, ...stageRect(item) }
        setHeld(null)
      },
    })
  }
  function press({ detail }: { detail: number }, id: string) {
    const dragged = swallow.current && detail > 0
    swallow.current = false
    if (!dragged) onLook(id)
  }

  return (
    <ol className="kv-team" ref={row} data-holding={held ? 'true' : undefined} style={{ '--kv-limit': limit } as CSSProperties}>
      {team.map((id, index) => {
        const holding = held?.id === id
        return (
          <li key={id} data-member={id} data-held={holding ? 'true' : undefined} style={place(holding ? index : preview.indexOf(id), holding ? held : undefined)}>
            <TeamFace id={id} name={nameOf(id)} order={index + 1} looking={id === shown} quiet={held !== null} onGrab={grab} onPress={press} />
            <OrderFlag order={preview.indexOf(id) + 1} />
          </li>
        )
      })}
      {Array.from({ length: limit - team.length }, (_, index) => <li key={index} className="kv-team__empty" aria-hidden="true" style={place(team.length + index)} />)}
    </ol>
  )
}
