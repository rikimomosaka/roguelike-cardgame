// src/Client/src/v2/battle/AimLine.tsx
// つかんだ札・品から狙い先へ並ぶ光の玉と、照準。選べる相手の上では赤くなって、照準が締まる。
import { aimBeads, type Point } from './layout'

export function AimLine({ from, to, locked, reticle = true }: { from: Point; to: Point; locked: boolean; reticle?: boolean }) {
  return (
    <div className="kv-aim" data-locked={locked ? 'true' : undefined} aria-hidden="true">
      {aimBeads(from, to).map((bead, index) => (
        <i key={index} className="kv-aim__bead" style={{ left: Math.round(bead.x / 2) * 2, top: Math.round(bead.y / 2) * 2, animationDelay: `${(index % 6) * 80 - 480}ms` }} />
      ))}
      {reticle && <i className="kv-aim__reticle" style={{ left: Math.round(to.x), top: Math.round(to.y) }} />}
    </div>
  )
}
