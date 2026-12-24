// src/Client/src/v2/battle/HeldNote.tsx
// 指でつかんでいる間、その札・品の説明を、指とその先を隠さない側の上に出す（どちらに出すかは dock.ts）。
import type { CSSProperties, ReactNode } from 'react'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { BattleCard } from './BattleCard'
import { dockRect, dockScale, type DockSide } from './dock'
import { CardWords } from './HandNote'
import type { Size } from './layout'

/** demo = 面の文が読める大きさで出す札。children = 札のほかに書くこと。 */
export function HeldNote({ side, stage, demo, children }: { side: DockSide; stage: Size; demo?: HandCardDemo | null; children?: ReactNode }) {
  const { x, y, width, height } = dockRect(side, stage)
  return (
    <div className="kv-dock" data-side={side} role="status" style={{ left: x, top: y, width, maxHeight: height }}>
      {demo && <div className="kv-cardslot" style={{ '--kv-card-scale': dockScale(stage) } as CSSProperties}><BattleCard demo={demo} detailsDisabled ariaHidden /></div>}
      <div className="kv-dock__words">
        {children}
        {demo && <CardWords demo={demo} />}
      </div>
    </div>
  )
}
