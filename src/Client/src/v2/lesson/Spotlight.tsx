// src/Client/src/v2/lesson/Spotlight.tsx
// 注目する所を示す。話している間（talk）は、まわりを暗くして囲む。操作を待つ間（wait）は、押す所を囲んで、水晶が指す。
// カーソルの灯も、そこへ飛ばす。囲む物は動く（手札・歩く主人公）ので、毎こま位置を見て、枠だけを直接動かす。
import { useLayoutEffect, useRef } from 'react'
import { stageRect } from '../ui/stageRect'
import { world } from '../world/world'
import type { Box } from './bandPlace'

type Mode = 'talk' | 'wait'

/** 囲む時の余白と、枠を置く刻み（1 ドット = 2 px）。 */
const MARGIN = 8
const DOT = 2
const snap = (value: number) => Math.round(value / DOT) * DOT
/** 主人公が立っているマスは、主人公ごと囲む（頭の高さ）。 */
const HERO_ON_NODE = 58
/** 枠の四辺を CSS へ渡す変数（左・上・右・下の順）。 */
const EDGES = ['--kv-left', '--kv-top', '--kv-right', '--kv-bottom'] as const

const boxOf = (element: Element): Box | null => {
  const { left, top, width, height } = stageRect(element)
  if (width < 1 || height < 1) return null
  const above = element.matches('.kv-node[data-state="here"]:not([data-start])') ? HERO_ON_NODE : 0
  return { left, top: top - above, right: left + width, bottom: top + height }
}

/** 囲む範囲。talk = 合う物をまとめて囲む。wait = 先に書いてある方から探して、最初の 1 つ。 */
function find(stage: Element, at: string, mode: Mode): Box | null {
  const first = mode === 'wait' || at.startsWith('.kv-hand__slot')
  for (const selector of mode === 'wait' ? at.split(', ') : [at]) {
    // ほかの窓を開いている間は、その下にある物を指さない。
    const sheet = stage.querySelector('.kv-sheet, .kv-overlay')
    const boxes = [...stage.querySelectorAll(selector)].filter(element => !sheet || sheet.contains(element)).map(boxOf).filter(box => box !== null)
    if (boxes.length === 0) continue
    return first ? boxes[0] : {
      left: Math.min(...boxes.map(box => box.left)), top: Math.min(...boxes.map(box => box.top)),
      right: Math.max(...boxes.map(box => box.right)), bottom: Math.max(...boxes.map(box => box.bottom)),
    }
  }
  return null
}

export function Spotlight({ at, mode, onBox }: { at: string; mode: Mode; onBox?: (box: Box | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = ref.current
    const stage = root?.closest('.kv-stage')
    if (!root || !stage) return
    let frame = 0
    let shown = ''
    const step = () => {
      frame = window.requestAnimationFrame(step)
      const box = find(stage, at, mode)
      const edges = box && [box.left - MARGIN, box.top - MARGIN, box.right + MARGIN, box.bottom + MARGIN].map(snap)
      const now = edges?.join() ?? ''
      if (now === shown) return
      shown = now
      root.toggleAttribute('data-on', !!edges)
      onBox?.(box)
      if (!edges) {
        world.lead(null)
        return
      }
      EDGES.forEach((name, index) => root.style.setProperty(name, `${edges[index]}px`))
      const [left, top, right, bottom] = edges
      world.lead({ x: (left + right) / 2, y: (top + bottom) / 2 })
    }
    step()
    return () => {
      window.cancelAnimationFrame(frame)
      world.lead(null)
    }
  }, [at, mode, onBox])
  return (
    <div ref={ref} className="kv-spot" data-mode={mode} aria-hidden="true">
      <span className="kv-spot__veil" />
      <span className="kv-spot__frame" />
      <span className="kv-spot__point"><i className="kv-spear" /></span>
    </div>
  )
}
