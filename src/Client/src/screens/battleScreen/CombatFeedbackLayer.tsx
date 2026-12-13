import type { CSSProperties } from 'react'
import { usePresentationSettings } from '../../presentation/PresentationContext'
import './CombatFeedbackLayer.css'

export type CombatFeedbackKind =
  | 'damage'
  | 'attack'
  | 'block'
  | 'guard'
  | 'heal'
  | 'buff'
  | 'debuff'
  /** 毒のダメージ（緑の数字）。 */
  | 'poison'
  /** 火傷のダメージ（橙の数字）。 */
  | 'burn'
  /** 攪乱で行動が失敗した（「失敗！」）。 */
  | 'fail'

export type CombatFeedbackItem = {
  id: number
  targetId: string
  kind: CombatFeedbackKind
  text: string
}

function astralFeedback({ kind, text }: CombatFeedbackItem) {
  if (kind === 'damage') return `HP ${text}`
  if (kind === 'attack') return text.replace('アタック', '予約')
  if (kind === 'block') return text.replace('BLOCK', '盾')
  return text
}

export function CombatFeedbackStack({
  items,
}: {
  items: readonly CombatFeedbackItem[]
}) {
  const { settings: { battleTheme } } = usePresentationSettings()
  if (items.length === 0) return null
  return (
    <div className="combat-feedback" aria-live="polite" aria-atomic="false">
      {items.map((item, index) => (
        <span
          key={item.id}
          className={`combat-feedback__item combat-feedback__item--${item.kind}`}
          style={{ '--feedback-index': index } as CSSProperties}
        >
          {battleTheme !== 'classic' ? astralFeedback(item) : item.text}
        </span>
      ))}
    </div>
  )
}
