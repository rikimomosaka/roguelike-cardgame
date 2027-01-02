// 初期デッキを見せる時の並び順。キャラ選択・図鑑・データ管理画面のどこで見ても、同じ順に並べる。
// 並べ替えるのは見せ方だけ。データに書いてあるデッキの順（練習で引く順など）は変えない。

/** 並べるのに要る事だけ（カードの図鑑の 1 件をそのまま渡せる）。 */
type CardCost = { cost: number | null }

/** 元コストの低い順。使えない札（コスト「なし」）と図鑑に無い札は、コストのある札の後ろ。 */
function compareCost(a: number | null, b: number | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a - b
}

/**
 * 初期デッキを、コストの低い順（同じコストなら内部のカード ID の順）に並べた写しを返す。同名の札の枚数は変えない。
 * 初期デッキの札は強化していないので、札の面に出るコストは元コストと同じ。
 * 図鑑がまだ届いていない間は、もらった順のまま返す。
 */
export function orderStarterDeck(
  deck: readonly string[],
  catalog: Readonly<Record<string, CardCost>> | null | undefined,
): string[] {
  if (!catalog) return [...deck]
  const costOf = (id: string) => catalog[id]?.cost ?? null
  // ID は、言語の設定で順が変わらないように、文字の番号で比べる。
  return [...deck].sort((a, b) => compareCost(costOf(a), costOf(b)) || (a < b ? -1 : a > b ? 1 : 0))
}
