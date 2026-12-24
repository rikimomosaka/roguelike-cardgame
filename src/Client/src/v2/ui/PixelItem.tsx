// src/Client/src/v2/ui/PixelItem.tsx
// 宙に浮く品物（レリック・ポーションの 32×32 の絵）。summon を付けると、替わるたびにドットが集まって現れる。
import { useState, type CSSProperties } from 'react'
import { SwarmCanvas } from '../fx/SwarmCanvas'

const CELL = 32

type Props = {
  src: string
  /** 絵の 1 ドットを、舞台の何 px で出すか。 */
  scale?: number
  summon?: boolean
  className?: string
  /** 真ん中の位置。 */
  style?: CSSProperties
}

export function PixelItem({ src, scale = 4, summon, className, style }: Props) {
  const [here, setHere] = useState<string | null>(null)
  const size = CELL * scale
  const corner: CSSProperties = { position: 'absolute', left: -size / 2, top: -size / 2 }
  return (
    <span className={`kv-item ${className ?? ''}`} style={style} aria-hidden="true">
      {summon && here !== src
        ? <SwarmCanvas key={src} src={src} size={CELL} mode="gather" ms={620} dot={scale} style={corner} onDone={() => setHere(src)} />
        : <img key={src} src={src} alt="" draggable={false} width={size} height={size} style={corner} />}
    </span>
  )
}
