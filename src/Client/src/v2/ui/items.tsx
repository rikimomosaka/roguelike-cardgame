// src/Client/src/v2/ui/items.tsx
// レリック・ポーションの小さな印（絵は v1 と同じ。説明のポップも同じ部品）。
import { useMemo, type ReactNode } from 'react'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { usePotionCatalog } from '../../hooks/useCardCatalog'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { potionIcon, relicIcon } from '../../presentation/assets'
import { rarityCodeFromName } from '../../components/rarity'

export function RelicBadge({ relicId, size = 34, className }: { relicId: string; size?: number; className?: string }) {
  const { catalog } = useRelicCatalog()
  const def = catalog?.[relicId]
  const content = useMemo<TooltipContent>(() => ({
    name: def?.name ?? relicId,
    rarity: rarityCodeFromName(def?.rarity) ?? undefined,
    desc: def?.effectText || def?.description || '',
    flavor: def?.flavor || undefined,
  }), [def, relicId])
  const tip = useTooltipTarget(content)
  return (
    <span className={`kv-relic ${className ?? ''}`} data-relic-id={relicId} {...tip} aria-label={def?.name ?? relicId} role="img">
      <img src={relicIcon(relicId)} alt="" draggable={false} width={size} height={size} />
    </span>
  )
}

export function PotionBadge({ potionId, size = 34, className, children, onClick, disabled, pressed, label }: {
  potionId: string
  size?: number
  className?: string
  children?: ReactNode
  onClick?: () => void
  disabled?: boolean
  pressed?: boolean
  label?: string
}) {
  const { catalog } = usePotionCatalog()
  const def = catalog?.[potionId]
  const content = useMemo<TooltipContent>(() => ({
    name: def?.name ?? potionId,
    shape: def?.shape,
    desc: def?.description ?? '',
    statusLine: label,
  }), [def, potionId, label])
  const tip = useTooltipTarget(content)
  const body = (
    <>
      <img src={potionIcon(potionId)} alt="" draggable={false} width={size} height={size} />
      {children}
    </>
  )
  if (!onClick) {
    return <span className={`kv-potion ${className ?? ''}`} {...tip} role="img" aria-label={def?.name ?? potionId}>{body}</span>
  }
  return (
    <button type="button" className={`kv-potion ${className ?? ''}`} {...tip} onClick={onClick} disabled={disabled}
      aria-pressed={pressed} aria-label={`${def?.name ?? potionId}を使う`}>
      {body}
    </button>
  )
}
