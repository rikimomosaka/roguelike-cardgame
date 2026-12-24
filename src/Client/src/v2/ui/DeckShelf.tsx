// src/Client/src/v2/ui/DeckShelf.tsx
// デッキの棚。どの窓でも 1 行 5 枚で、6 枚目から次の行へ行く。札の大きさは、棚の幅に 5 枚が並ぶように決める。
// 手札・報酬の束・商品棚・バッグ・図鑑の全カードとコレクションは、この棚を使わない（それぞれの並べ方がある）。
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { PER_ROW, fiveAcross, steadyWidth } from './deckRow'
import { useShelfScale } from './useStageSize'

type Props = {
  /** 札の大きさの上限（ふだん・小さい画面）。棚に 2 段が見える大きさにする。 */
  most: readonly [desk: number, palm: number]
  /** 札の枚数。渡すと、5 枚に満たない時に真ん中へ寄せる。 */
  count?: number
  className?: string
  children: (scale: number) => ReactNode
}

export function DeckShelf({ most, count = PER_ROW, className = '', children }: Props) {
  const shelf = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  const limit = useShelfScale(...most)

  useLayoutEffect(() => {
    const element = shelf.current
    if (!element) return
    const measure = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(element)
      const inner = element.clientWidth - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0)
      setWidth(before => steadyWidth(before, inner))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(element)
    return () => watch.disconnect()
  }, [])

  const few = count < PER_ROW
  return (
    <div ref={shelf} className={`kv-deckgrid kv-shelf ${className}`} data-few={few ? 'true' : undefined}
      style={{ '--kv-cols': few ? Math.max(1, count) : PER_ROW } as CSSProperties}>
      {width !== null && children(fiveAcross(width, limit))}
    </div>
  )
}
