// src/Client/src/v2/fx/Cry.tsx
// 当たった時に飛び出す字（レア！・エピック！・レジェンダリー！！・昇格！・強化！）。1 字ずつ跳ねてそろう。最高の当たりは、字の色が虹に流れる。
import type { CSSProperties } from 'react'
import type { Luck } from './luck'

const WORDS = ['', 'レア！', 'エピック！', 'レジェンダリー！！'] as const

type Props = {
  luck: Luck
  /** よさの名前のほかの字を出す時。 */
  word?: string
  /** 少しだけ見せて、消える。 */
  brief?: boolean
  className?: string
  /** 下の縁の真ん中の位置。 */
  style?: CSSProperties
}

export function Cry({ luck, word = WORDS[luck], brief, className, style }: Props) {
  if (!word) return null
  return (
    <span className={`kv-cry ${className ?? ''}`} data-luck={luck} data-brief={brief ? 'true' : undefined} style={style} aria-hidden="true">
      {[...word].map((letter, index) => (
        // 「！」は、太らせると字の点がつぶれるので、棒と点を自前で打つ（pixel.css）。
        <b key={index} data-mark={letter === '！' ? 'true' : undefined} style={{ '--kv-i': index } as CSSProperties}>{letter}</b>
      ))}
    </span>
  )
}
