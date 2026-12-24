// src/Client/src/v2/world/Ground.tsx
// 景色の地面。ここに入れた物（人・影・足元の光）は、景色がずれた分だけ一緒にずれる（drift.ts）。窓やボタンは入れない。
import type { ReactNode } from 'react'
import { standOnGround } from './drift'

export function Ground({ children }: { children: ReactNode }) {
  return <div className="kv-ground" ref={standOnGround}>{children}</div>
}
