import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'

/**
 * カードの説明文で、能力値を参照する数（「(自身のA)」「(自身のD×1.3)」）に入れる能力値（2026-12-08〜）。
 * A = 攻撃力、D = 守備力。
 * - 図鑑など、誰の能力値か決まらない所: Provider を置かない → 「(自身のA)」と括弧だけ。
 * - マップ（デッキ・報酬・商人・イベントなど）: 今のキャラの能力値を置く → 「5(自身のA)」。
 * - 戦闘: サーバーが戦闘中の値（筋力なども込み）を入れて返すので、ここは使わない（null を置く）。
 */
export type CardStatValues = { attack: number; defense: number }

const CardStatContext = createContext<CardStatValues | null>(null)

export function CardStatProvider({ stats, children }: {
  stats: CardStatValues | null | undefined
  children: ReactNode
}) {
  return <CardStatContext.Provider value={stats ?? null}>{children}</CardStatContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCardStats(): CardStatValues | null {
  return useContext(CardStatContext)
}

/**
 * 印 [V:A130|…] の値（"A130" = 攻撃力の 130%）を読む。能力値参照でなければ null。
 * amount は、能力値が分かり倍率もある時の数（倍率は切り上げ。Core の AmountSourceEvaluator.Scale と同じ）。
 */
// eslint-disable-next-line react-refresh/only-export-components
export function readStatRef(value: string, stats: CardStatValues | null): { amount: number | null } | null {
  const match = /^([AD])(\d+)?$/.exec(value)
  if (!match) return null
  if (!stats || match[2] === undefined) return { amount: null }
  const base = match[1] === 'A' ? stats.attack : stats.defense
  const product = base * Number(match[2])
  return { amount: product >= 0 ? Math.ceil(product / 100) : -Math.ceil(-product / 100) }
}
