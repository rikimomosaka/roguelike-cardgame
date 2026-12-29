// src/Client/src/v2/ui/nameFit.ts
// 決まった幅の枠に名前を入れる時の、詰め方の計算（描くのは FitName.tsx）。
// 入る名前には何もしない。入らない名前は、まず字の間を詰め、それでも足りない時だけ、字の幅を横に縮める。

/** 字の間を詰める限度（em）。これより詰めると、隣の字と重なって読みにくい。 */
export const NAME_TIGHTEST = 0.12
/** 字の幅を横に縮める限度（これより細くはしない。入りきらない分は、枠の右の端で切れる）。 */
export const NAME_NARROWEST = 0.6

export type NameFit = {
  /** 字の間（em。0 か、負の数）。 */
  spacing: number
  /** 横の縮め方（1 = そのまま）。 */
  scale: number
}

/**
 * 名前の入れ方を決める。
 * needed = 何もしない時の名前の幅、room = 枠の幅、chars = 字の数、fontPx = 字の大きさ（どれも同じ単位の px）。
 */
export function nameFit(needed: number, room: number, chars: number, fontPx: number): NameFit {
  if (room <= 0 || chars <= 0 || fontPx <= 0 || needed <= room) return { spacing: 0, scale: 1 }
  // 字の間は、1 字につき同じだけ詰める。端数は、詰める方へ丸める（枠にちょうど入る）。
  const wanted = Math.ceil(((needed - room) / chars / fontPx) * 1000) / 1000
  const spacing = -Math.min(NAME_TIGHTEST, wanted)
  const tight = needed + chars * spacing * fontPx
  return { spacing, scale: tight <= room ? 1 : Math.max(NAME_NARROWEST, room / tight) }
}
