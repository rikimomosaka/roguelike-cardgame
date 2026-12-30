// src/Client/src/components/cardConditions.tsx
// 戦闘中の手札だけに、持ち主の帯電と、その札の条件を満たしているかを渡す所（行の見え方の決まりは cardLines.ts）。
import { createContext, useContext, type ReactNode } from 'react'
import type { CardConditionView } from './cardLines'

const CardConditionContext = createContext<CardConditionView | null>(null)

export function CardConditionProvider({ view, children }: { view: CardConditionView | null; children: ReactNode }) {
  return <CardConditionContext.Provider value={view}>{children}</CardConditionContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useCardConditions = (): CardConditionView | null => useContext(CardConditionContext)
