// src/Client/src/v2/run/RelicChoice.tsx
// レリックを 1 つ選ぶ（層の始まり・イベント）。宙に浮かべて並べ、効果は最初から文で見せる。選んだ物は、まわりの景色を照らす。
import { useRef, useState } from 'react'
import { CardDesc } from '../../components/CardDesc'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { relicIcon } from '../../presentation/assets'
import { relicLuck } from '../fx/luck'
import { Rays } from '../fx/Rays'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { PixelItem } from '../ui/PixelItem'
import { stageRect } from '../ui/stageRect'
import { LIGHTS, world } from '../world/world'

/** 宙に浮かぶ絵（32 ドット）の 1 ドットを、舞台の何 px で出すか。 */
const DOT = 3

type Props = {
  relicIds: readonly string[]
  busy: boolean
  confirmLabel: string
  /** もう決めた物。選ばなかった物は、ドットに崩れて消える。 */
  taken?: string | null
  onChoose: (relicId: string) => void
}

export function RelicChoice({ relicIds, busy, confirmLabel, taken = null, onChoose }: Props) {
  const { catalog } = useRelicCatalog()
  const { names: cardNames } = useCardCatalog()
  const [picked, setPicked] = useState<string | null>(null)
  const rowRef = useRef<HTMLUListElement>(null)

  function pick(id: string, index: number) {
    setPicked(current => current === id ? null : id)
    const pad = rowRef.current?.children[index]?.querySelector('.kv-stand__air')
    if (!pad || picked === id) return
    const spot = stageRect(pad)
    world.flash({ x: spot.left + spot.width / 2, y: spot.top + spot.height / 2 }, LIGHTS.gold, { power: 1.1, life: 900, r: 190 })
  }

  return (
    <div className="kv-offering" data-taken={taken ? 'true' : undefined}>
      <ul ref={rowRef} className="kv-offering__row">
        {relicIds.map((id, index) => {
          const def = catalog?.[id]
          const luck = relicLuck(def?.rarity)
          const left = taken !== null && taken !== id
          return (
            <li key={id} data-fate={left ? 'left' : taken === id ? 'taken' : undefined} style={{ animationDelay: `${120 + index * 90}ms` }}>
              <button type="button" className="kv-stand" aria-pressed={picked === id} aria-label={def?.name ?? id} disabled={busy} onClick={() => pick(id, index)}>
                <span className="kv-stand__air" aria-hidden="true">
                  {luck > 0 && !left && <Rays luck={luck} radius={92} dot={2} />}
                  {left
                    ? <span className="kv-item"><SwarmCanvas src={relicIcon(id)} size={32} mode="scatter" ms={620} dot={DOT} light={[166, 243, 255]} style={{ position: 'absolute', left: -16 * DOT, top: -16 * DOT }} /></span>
                    : <PixelItem src={relicIcon(id)} scale={DOT} summon />}
                </span>
                <span className="kv-stand__page kv-win">
                  <b className="kv-stand__name">{def?.name ?? id}</b>
                  <span className="kv-stand__desc">
                    <CardDesc text={def?.effectText || def?.description || ''} cardNames={cardNames} compress={false} />
                  </span>
                  {def?.flavor && <span className="kv-stand__flavor">{def.flavor}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" className="kv-btn kv-btn--key kv-btn--large kv-offering__take" disabled={busy || !picked}
        onClick={() => { if (picked) onChoose(picked) }}>
        {confirmLabel}
      </button>
    </div>
  )
}
