// src/Client/src/components/ReagentWord.tsx
// 説明文の中の「試薬」の字。カーソルを合わせると（指では、軽く触るか長押しで）、該当する品の一覧（ReagentList）が窓で出る。
// 指で出した窓は、ほかの所に触ると消える。キーボードでは、字に移ると出る。
// 使う所は、CardDesc に renderItemTerm={reagentPopup} を渡す（説明そのものがポップの中にある所は、Tooltip が横の枠に並べるので渡さない）。
import { useMemo, type ReactNode } from 'react'
import { usePotionCatalog } from '../hooks/useCardCatalog'
import { ReagentList } from './ReagentList'
import { REAGENT_WORD, reagentsOf } from './reagents'
import { useTooltipTarget, type TooltipContent } from './Tooltip'

export function ReagentWord({ children }: { children: ReactNode }) {
  const { catalog } = usePotionCatalog()
  // 該当する品が無い（カタログがまだ無い・古いサーバー）時は、窓を出さない。
  const known = reagentsOf(catalog).length > 0
  const content = useMemo<TooltipContent | null>(() => known ? { name: REAGENT_WORD, desc: <ReagentList variant="tip" />, suppressRefs: true, resettle: true } : null, [known])
  const tip = useTooltipTarget(content, { tap: true })
  return <span className="card-desc-itemword" tabIndex={known ? 0 : undefined} {...tip}>{children}</span>
}

/** CardDesc の renderItemTerm に渡す描き方。 */
// eslint-disable-next-line react-refresh/only-export-components
export const reagentPopup = (rendered: ReactNode, key: string): ReactNode => <ReagentWord key={key}>{rendered}</ReagentWord>
