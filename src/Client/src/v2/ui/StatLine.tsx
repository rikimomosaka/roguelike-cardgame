// src/Client/src/v2/ui/StatLine.tsx
// 能力値の 1 列（主人公選び・図鑑で同じ並び）。
import { PixelNumber } from './PixelNumber'

type Props = { hp?: number; attack?: number; defense?: number; energy?: number; draw?: number }

export function StatLine({ hp, attack, defense, energy, draw }: Props) {
  const stats = [
    ['HP', hp, 'leaf'], ['攻撃力', attack, 'ruby'], ['守備力', defense, 'crystal'], ['エナジー', energy, 'gold'], ['ドロー', draw, 'violet'],
  ] as const
  return (
    <dl className="kv-statline" aria-label="能力値">
      {stats.map(([label, value, tone]) => (
        <div key={label}><dt>{label}</dt><dd>{value === undefined ? '—' : <PixelNumber value={value} tone={tone} />}</dd></div>
      ))}
    </dl>
  )
}
