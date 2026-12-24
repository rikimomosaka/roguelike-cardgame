// src/Client/src/v2/screens/codex/Exhibit.tsx
// 図鑑の真ん中（窓から光の差す床）。選んだ物が替わるたびに、そこが光って呼び出される。
import { useEffect, useRef, type ReactNode } from 'react'
import { stageRect } from '../../ui/stageRect'
import { useGround } from '../../world/drift'
import { LIGHTS, world } from '../../world/world'

export function Exhibit({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useGround(ref)
  useEffect(() => {
    if (!ref.current) return
    const at = stageRect(ref.current)
    world.flash({ x: at.left, y: at.top - 60 }, LIGHTS.crystal, { power: 0.9, life: 800, r: 220 })
  }, [id])
  return <div className="kv-exhibit" ref={ref} aria-hidden="true">{children}</div>
}
