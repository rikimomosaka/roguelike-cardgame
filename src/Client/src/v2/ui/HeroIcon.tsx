// src/Client/src/v2/ui/HeroIcon.tsx
// 主人公を選ぶ並び・図鑑の人物の並びに出す、四角い顔のアイコン。
// どの主人公も、きれいな立ち絵（ui/standing.ts）から、顔の大きさと目の位置をそろえて出す（絵そのものは切らない。枠の中で大きく出すだけ）。
// 基準はセラ（standing.ts の ICON_FACE）。きれいな立ち絵の無い人（開発中の仮の絵・これから足す人）は、今までどおりの顔絵。
import type { CSSProperties } from 'react'
import { actorArt } from '../../presentation/assets'
import { Portrait } from './kv'
import { iconBox, standingOf } from './standing'

const percent = (value: number) => `${Math.round(value * 100000) / 1000}%`

export function HeroIcon({ characterId }: { characterId: string }) {
  const art = actorArt('heroes', characterId) ? null : standingOf(characterId)
  if (!art) return <Portrait characterId={characterId} />
  const box = iconBox(art)
  const place: CSSProperties = { left: percent(box.left), top: percent(box.top), width: percent(box.width), height: percent(box.height) }
  return (
    <span className="kv-heroicon" aria-hidden="true">
      <img data-hd="" src={art.src} alt="" draggable={false} decoding="async" style={place} />
    </span>
  )
}
