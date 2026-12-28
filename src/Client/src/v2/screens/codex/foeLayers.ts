// src/Client/src/v2/screens/codex/foeLayers.ts
// 図鑑「エネミー」の層（どこに出る相手か）。層の名前と、相手がどの層に出るかを決めるのは、このファイルだけ。
//
// 名前は、どれも仮置き（2026-12-29）。差し替える時は FOE_LAYERS の label だけを変える。
// 第1層は 2 通りある（Core の FirstActPattern）: 和風の「森の祠」（wa-forest-shrine。今の旅の 1 層目）と、従来の第1層（legacy）。
import type { EnemyCatalogEntryDto } from '../../../api/types'

export type FoeLayer = 'shrine' | 'act1' | 'act2' | 'act3'

/** 層の並び順と名前（絞り込みのボタンも、頁の見出しも、この順・この名前）。 */
export const FOE_LAYERS: readonly { id: FoeLayer; label: string }[] = [
  { id: 'shrine', label: '森の祠' },
  { id: 'act1', label: '第1層' },
  { id: 'act2', label: '第2層' },
  { id: 'act3', label: '第3層' },
]

/** 出る層が分からない相手（カタログに無い・幕の番号が 1〜3 でない）の呼び名。 */
export const UNKNOWN_LAYER = '出る層の分からないもの'

/**
 * 「森の祠」に出る相手（出現定義 src/Core/Data/Encounters の、firstActPool が wa-forest-shrine の組に入っている敵 ID の写し）。
 * 敵のカタログ（/catalog/enemies）は幕の番号（act）までしか返さず、第1層のどちらの組かは届かないので、写しを持つ。
 * 出現定義と食い違うと foeLayers.test.ts が落ちる。カタログが組を返すようになったら（firstActPool）、この写しは消す。
 */
export const SHRINE_FOES: ReadonlySet<string> = new Set([
  'acorn_drummer', 'amethyst_stag', 'briar_dancer', 'day_fox', 'dew_toad', 'harp_hart', 'ink_porter',
  'key_pilgrim', 'kiln_boar', 'ladle_tanuki', 'lantern_carp', 'lost_registrar', 'mill_tortoise', 'moon_dormouse',
  'night_wolf', 'orchid_reaper', 'pin_kingfisher', 'root_gate', 'sap_gardener', 'split_heron', 'tithe_hook',
  'vane_chick', 'votive_hare', 'vow_lion', 'wax_moth',
])

/** その相手が出る層。分からない時は null（推し量らない）。 */
export function foeLayer(enemy: Pick<EnemyCatalogEntryDto, 'id' | 'act'> | null | undefined): FoeLayer | null {
  if (!enemy) return null
  if (enemy.act === 1) return SHRINE_FOES.has(enemy.id) ? 'shrine' : 'act1'
  if (enemy.act === 2) return 'act2'
  if (enemy.act === 3) return 'act3'
  return null
}

export const layerName = (layer: FoeLayer | null): string => FOE_LAYERS.find(entry => entry.id === layer)?.label ?? UNKNOWN_LAYER

/** 並べる時の順番（分からない層は最後）。 */
export const layerOrder = (layer: FoeLayer | null): number => {
  const index = FOE_LAYERS.findIndex(entry => entry.id === layer)
  return index < 0 ? FOE_LAYERS.length : index
}
