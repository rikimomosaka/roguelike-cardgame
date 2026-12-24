// src/Client/src/v2/battle/BattleCard.tsx
// 戦闘中のカード 1 枚。絵柄は v1 と同じ Card（大きさは外側の枠ごと拡大縮小する）。
import { Card } from '../../components/Card'
import type { HandCardDemo } from '../../screens/BattleScreen'

type Props = {
  demo: HandCardDemo
  onClick?: () => void
  detailsDisabled?: boolean
  detailsOnFocus?: boolean
  ariaHidden?: boolean
  selected?: boolean
}

export function BattleCard({ demo, onClick, detailsDisabled, detailsOnFocus, ariaHidden, selected }: Props) {
  return (
    <Card
      cardId={demo.cardId}
      name={demo.name}
      cost={demo.cost}
      costOrig={demo.costOrig}
      costOriginal={demo.costOriginal}
      costChanges={demo.costChanges}
      comboReductionEligible={demo.comboReductionEligible}
      comboContinues={demo.comboContinues}
      comboRingHighlighted={demo.comboRingHighlighted}
      wildDisabled={demo.wildDisabled}
      costUnavailable={demo.costUnavailable}
      type={demo.type}
      rarity={demo.rarity}
      poolClass={demo.poolClass}
      upgraded={demo.upgraded}
      description={demo.description ?? demo.desc}
      upgradedDescription={demo.upgradedDescription}
      contingencyArmed={demo.isContingencyArmed}
      contingencyTriggerText={demo.contingencyTriggerText}
      onClick={onClick}
      detailsDisabled={detailsDisabled}
      detailsOnFocus={detailsOnFocus}
      ariaHidden={ariaHidden}
      selected={selected}
    />
  )
}
