// src/Client/src/v2/battle/ActorFace.tsx
// 戦いに出ている人の、小さな顔。主人公は顔絵、敵と呼んだ仲間は、ドット絵を等倍で置いて頭の所だけを切り抜く（見た目は .kv-rec__face）。
import type { CSSProperties } from 'react'
import type { CharacterDemo } from '../../screens/BattleScreen'
import { Portrait } from '../ui/kv'
import { anchorsOf } from './heads'

export type Face = { name: string; demo: CharacterDemo; heroId: string | null; down: boolean }

/** ドット絵の、頭の所だけ。 */
export function SpriteFace({ image, mirrored, stage, down }: Pick<CharacterDemo, 'image' | 'mirrored' | 'stage'> & { down?: boolean }) {
  const { headX, headTop } = anchorsOf({ image, mirrored, stage })
  return (
    <span className="kv-rec__face" data-down={down ? 'true' : undefined}>
      {image && <img src={image} alt="" draggable={false} data-mirrored={mirrored ? 'true' : undefined} style={{ '--kv-head-x': `${Math.round(headX / 2)}px`, '--kv-head-y': `${Math.round(headTop / 2)}px` } as CSSProperties} />}
    </span>
  )
}

export function ActorFace({ face: { demo, heroId, down } }: { face: Face }) {
  if (heroId) return <Portrait characterId={heroId} className="kv-rec__face" />
  return <SpriteFace image={demo.image} mirrored={demo.mirrored} stage={demo.stage} down={down} />
}
