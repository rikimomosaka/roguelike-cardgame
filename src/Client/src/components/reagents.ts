// src/Client/src/components/reagents.ts
// 説明文に出てくる「試薬」（アルルの戦技・奥義などが作る専用薬）の、文の中での見つけ方と、該当する品の引き方。純粋関数だけ。
// 文は、サーバーが効果のデータから作る（Core の CardTextFormatter: 「ランダムな「試薬」を…調合する」）。
// どの品が試薬かは、ポーションのカタログの reagentOrder（サーバーが、抽選の重みが 1 以上の専用薬に付ける）で決まる。
// 名前・効果の文もカタログの物をそのまま出すので、データを変えれば表示も変わる。
import type { PotionCatalog, PotionCatalogEntry } from '../api/catalog'

/** 文の中の呼び名と、かぎ括弧つきの書き方（サーバーの文と同じ）。 */
export const REAGENT_WORD = '試薬'
export const REAGENT_TOKEN = `「${REAGENT_WORD}」`

/** 文に「試薬」が出てくるか。 */
export const mentionsReagent = (text: string | null | undefined): boolean => !!text && text.includes(REAGENT_TOKEN)

/** 試薬として作られる品（作る時の抽選と同じ並び）。カタログがまだ無い・古いサーバーの時は、空。 */
export function reagentsOf(catalog: PotionCatalog | null | undefined): PotionCatalogEntry[] {
  return Object.values(catalog ?? {})
    .filter(entry => typeof entry.reagentOrder === 'number')
    .sort((a, b) => (a.reagentOrder ?? 0) - (b.reagentOrder ?? 0))
}
