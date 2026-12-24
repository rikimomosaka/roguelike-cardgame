// src/Client/src/v2/battle/BattleCardFace.tsx
// 戦闘中のカードの一覧（山・選ぶ窓）に並べる 1 枚。重ねると、横に大きい札と添え書きが出る。
import type { CSSProperties } from 'react'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { CardNote } from '../ui/CardFace'
import { onFace, useCardNote } from '../ui/cardNote'
import { zoomFor } from '../ui/cardText'
import { useStageSize } from '../ui/useStageSize'
import { BattleCard } from './BattleCard'
import { costMoved, counterpart } from './battleModel'
import { CostChanges } from './HandNote'

const slotScale = (scale: number) => ({ '--kv-card-scale': scale }) as CSSProperties

type Props = {
  demo: HandCardDemo
  scale: number
  instanceId?: string
  /** 渡すと、押して選べる札になる。 */
  onPick?: () => void
  pressed?: boolean
  disabled?: boolean
}

export function BattleCardFace({ demo, scale, instanceId, onPick, pressed, disabled }: Props) {
  const { catalog } = useCardCatalog()
  const { compact } = useStageSize()
  const { anchor, flipped, compare, handlers } = useCardNote({ tap: !onPick })
  // 見比べている間は、強化した姿（強化済みなら元の姿）。
  const shown = flipped ? counterpart(demo, catalog?.[demo.cardId ?? '']) : demo
  const zoom = zoomFor(scale, compact)
  const text = (shown.upgraded && shown.upgradedDescription ? shown.upgradedDescription : shown.description) ?? shown.desc
  const face = (
    <>
      <div className="kv-cardslot" style={slotScale(scale)}><BattleCard demo={shown} detailsDisabled /></div>
      {anchor && (
        <CardNote anchor={anchor} name={shown.name} text={text} breakdown
          head={costMoved(demo) ? <CostChanges demo={demo} /> : undefined}
          compare={demo.upgradedDescription ? compare : null} upgraded={demo.upgraded}
          zoom={zoom > 0 && <div className="kv-cardslot" style={slotScale(zoom)}><BattleCard demo={shown} detailsDisabled /></div>} />
      )}
    </>
  )
  if (!onPick) return <div className="kv-face" {...handlers}>{face}</div>
  const press = () => { if (!disabled) onPick() }
  return (
    <div
      className="kv-pick"
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-pressed={pressed}
      aria-label={demo.name}
      aria-disabled={disabled ? true : undefined}
      data-instance-id={instanceId}
      {...handlers}
      onClick={(event) => { if (onFace(event)) press() }}
      onKeyDown={(event) => {
        if (!onFace(event) || (event.key !== 'Enter' && event.key !== ' ')) return
        event.preventDefault()
        press()
      }}
    >
      {face}
    </div>
  )
}
