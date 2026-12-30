// src/Client/src/v2/screens/codex/foeLayers.ts
// 図鑑「エネミー」の層（どこに出る相手か）。層の名前と、相手がどの層に出るかを決めるのは、このファイルだけ。
// 出る層はカタログ（catalog/enemies）の layers / patterns から読む（2026-12-29〜。写しは持たない）。
// 第1層は 2 通りある（Core の FirstActPattern）: 和風の「森の祠」（wa-forest-shrine）と、従来の第1層（legacy）。
// 名前は、どれも仮置き（2026-12-29）。差し替える時は FOE_LAYERS の label だけを変える。
// 「虚飾の廃都」は第2層の別パターン（patternId = kyoshoku）。カタログの patterns は第1層用なので、編成 ID（enc_city_*）で見分ける。
import type { EnemyCatalogEntryDto } from '../../../api/types'
import { KYOSHOKU_NAME, KYOSHOKU_PATTERN } from '../../../presentation/kyoshokuFoes'

export type FoeLayer = 'shrine' | 'act1' | 'ruins' | 'act2' | 'act3'

/** 層の並び順と名前。絞り込みのボタンも、頁の見出しも、この順・この名前。 */
export const FOE_LAYERS: readonly { id: FoeLayer; label: string }[] = [
  { id: 'shrine', label: '森の祠' },
  { id: 'act1', label: '第1層' },
  { id: 'ruins', label: KYOSHOKU_NAME },
  { id: 'act2', label: '第2層' },
  { id: 'act3', label: '第3層' },
]

/** 出る層が分からない相手（カタログに無い・どの編成にも入っていない）の呼び名。 */
export const UNKNOWN_LAYER = '出る層の分からないもの'

/**
 * その相手が出る層（複数あり得る）。分からなければ空（推し量らない）。
 * patterns の wa-forest-shrine は「森の祠」、legacy は「第1層」。
 * layers の 2 は「第2層」、3 は「第3層」。第1層に出るのに patterns が空・未知の時は「第1層」。
 * 虚飾の廃都の相手（patterns の kyoshoku、または編成 enc_city_*）は「虚飾の廃都」だけに入れる（layers の 2 では、二重に数えない）。
 */
export function foeLayers(enemy: Pick<EnemyCatalogEntryDto, 'layers' | 'patterns' | 'encounters'> | null | undefined): FoeLayer[] {
  if (!enemy) return []
  const found = new Set<FoeLayer>()
  for (const pattern of enemy.patterns ?? []) {
    if (pattern === 'wa-forest-shrine') found.add('shrine')
    else if (pattern === 'legacy') found.add('act1')
    else if (pattern === KYOSHOKU_PATTERN) found.add('ruins')
  }
  if ((enemy.encounters ?? []).some(id => id.startsWith('enc_city_'))) found.add('ruins')
  for (const layer of found.has('ruins') ? [] : enemy.layers ?? []) {
    if (layer === 1 && !found.has('shrine') && !found.has('act1')) found.add('act1')
    else if (layer === 2) found.add('act2')
    else if (layer === 3) found.add('act3')
  }
  return FOE_LAYERS.map(entry => entry.id).filter(id => found.has(id))
}

export const layerName = (layer: FoeLayer | null): string => FOE_LAYERS.find(entry => entry.id === layer)?.label ?? UNKNOWN_LAYER

/** 複数の層の呼び名（「森の祠・第2層」）。分からなければ UNKNOWN_LAYER。 */
export const layerNames = (layers: readonly FoeLayer[]): string =>
  layers.length > 0 ? layers.map(layerName).join('・') : UNKNOWN_LAYER

/** 並べる時の順（分からないものは最後）。複数ある時は、いちばん前の層で決める。 */
export const layerOrder = (layers: readonly FoeLayer[]): number => {
  const orders = layers.map(layer => FOE_LAYERS.findIndex(entry => entry.id === layer)).filter(index => index >= 0)
  return orders.length > 0 ? Math.min(...orders) : FOE_LAYERS.length
}
