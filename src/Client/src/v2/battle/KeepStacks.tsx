// src/Client/src/v2/battle/KeepStacks.tsx
// 主人公の左に立つ小さな札: 残光が再実行する攻撃（青い札）と、仕掛けて待っている伏策（伏せた札）。
// 使っている攻撃は光り、使い終わると消える。発動した伏策は、裏返って消える（決まりは keeps.ts）。押すと、中身の一覧が開く。
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import type { FinisherRecordDto } from '../../api/types'
import type { TooltipContent } from '../../components/Tooltip'
import { usePressQuietTip } from '../ui/kvHooks'
import { KEEP, keepCorner, keepStep, plannedText, savedText, type Keep, type Trap } from './keeps'
import type { PileTab } from './layers'
import type { Place } from './places'

/** 上から at 枚目の場所。出る時は、下（足元）から順に積み上がる。 */
const seat = (at: number, seats: number) => ({ top: at * keepStep(seats), '--kv-late': `${(seats - 1 - at) * 60}ms` }) as CSSProperties

type StackProps = {
  kind: 'saved' | 'armed'
  name: string
  desc: ReactNode
  count: number
  /** 並べる場所の数（使った物が消えても、残りは動かさない）。 */
  seats: number
  x: number
  y: number
  onOpen: () => void
  children: ReactNode
}

function Stack({ kind, name, desc, count, seats, x, y, onOpen, children }: StackProps) {
  const tip = usePressQuietTip(useMemo<TooltipContent>(() => ({ name, statusLine: `(${count}枚)`, desc }), [count, desc, name]))
  return (
    <button type="button" className="kv-keeps" data-kind={kind} data-kv-sound="on" {...tip} aria-label={`${name} ${count}枚`} onClick={onOpen}
      style={{ left: x, top: y, height: (seats - 1) * keepStep(seats) + KEEP.height }}>
      {children}
    </button>
  )
}

type Props = {
  place: Place
  record: FinisherRecordDto | null
  saved: readonly Keep[]
  traps: readonly Trap[]
  /** カードの名前。 */
  names: Readonly<Record<string, string>>
  onOpen: (tab: PileTab) => void
}

export function KeepStacks({ place, record, saved, traps, names, onOpen }: Props) {
  const { x, y } = keepCorner(place)
  const seats = record?.cards.length ?? 0
  const savedDesc = useMemo(() => record && [savedText(record), plannedText(record)].filter(Boolean).join('\n'), [record])
  const armedDesc = useMemo(() => traps.map(({ cardId, when }) => `「${names[cardId] ?? cardId}」${when}`).join('\n'), [names, traps])
  return (
    <>
      {saved.length > 0 && (
        <Stack kind="saved" name="保存した攻撃" desc={savedDesc} count={saved.length} seats={seats} x={x} y={y} onOpen={() => onOpen('saved')}>
          {saved.map(keep => <i key={keep.id} className="kv-keep" data-hot={keep.hot ? 'true' : undefined} style={seat(keep.at, seats)} aria-hidden="true" />)}
        </Stack>
      )}
      {traps.length > 0 && (
        <Stack kind="armed" name="仕掛けた伏策" desc={armedDesc} count={traps.filter(trap => !trap.sprung).length} seats={traps.length} x={saved.length > 0 ? x - (KEEP.width + 8) * place.tag : x} y={y} onOpen={() => onOpen('exhaust')}>
          {traps.map((trap, at) => <i key={trap.id} className="kv-keep" data-sprung={trap.sprung ? 'true' : undefined} style={seat(at, traps.length)} aria-hidden="true" />)}
        </Stack>
      )}
    </>
  )
}
