import { usePotionCatalog } from '../hooks/useCardCatalog'
import { potionIcon } from '../presentation/assets'
import { TooltipPanel } from './Tooltip'
import { potionTooltipContent } from './potionTooltip'

/** 盤面と戦闘の持ち物列で共通。まだ抽選していない品の効果は予想しない。 */
export function MixPreview({ recipe, uses }: {
  recipe: { resultId: string | null; copy: boolean; draw: boolean }
  uses?: Record<string, number>
}) {
  const { catalog } = usePotionCatalog()
  const id = recipe.resultId
  const product = id && potionTooltipContent(id, catalog, uses?.[id], true)
  const title = <strong>離して調合</strong>
  if (recipe.draw) return <TooltipPanel content={{
    name: <>{title}ポーションを2本抽選</>, shape: '#/#',
    desc: '[K:brewed]\n図鑑で解放済みのポーションから2本を抽選する。1本につき縦2マス。効果は調合後に決まる。',
  }} />
  if (!id || !product) return null
  return <TooltipPanel content={{
    ...product,
    name: <>{title}<img src={potionIcon(id)} alt="" draggable={false} width={28} height={28} />{product.name}{recipe.copy && 'を複製'}</>,
  }} />
}
