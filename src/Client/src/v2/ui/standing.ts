// src/Client/src/v2/ui/standing.ts
// 主人公の「きれいな立ち絵」（ドット絵にしない絵）。話す時・立ち姿を大きく見せる時・カットインは、これを使う（PixelHero は、動いて戦う小さな姿）。
// どの絵も、頭から足まで全部ある。切れてよいのは、舞台の外へ出た所だけ（帯や窓の途中で、体を終わらせない）。
// 前からいる 6 人とつかさの絵は旧 UI と同じ物。後から加わった 5 人の絵と、大写し用の絵は tools/art-pipeline/v2-standing.mjs が作る。

/** 絵の大きさ。下の座標は、どれもこの大きさで書く（大写し用の絵は、同じ置き方の 1.5 倍）。 */
export const STANDING = { width: 600, height: 870 } as const
/** 足の裏の高さ。 */
export const STANDING_FOOT = 862
/** 大写し用の絵は、立ち絵の何倍の大きさか。 */
export const CLOSEUP_SIZE = 1.5

export type Standing = {
  src: string
  /** 大写し用（900×1305）。 */
  close: string
  /** 目の真ん中。 */
  eyes: readonly [x: number, y: number]
  /** 両足の真ん中と、開いた幅（足元の影に使う）。 */
  foot: number
  stance: number
}

const own = (dir: 'standing_hd' | 'v2/standing', id: string, eyes: Standing['eyes'], foot: number, stance: number): Standing =>
  ({ src: `/assets/${dir}/${id}.webp`, close: `/assets/v2/closeup/${id}.webp`, eyes, foot, stance })

const STANDS: Readonly<Record<string, Standing>> = {
  default: own('standing_hd', 'default', [362, 254], 337, 340),
  striker_shion: own('standing_hd', 'striker_shion', [299, 357], 294, 400),
  striker_cain: own('standing_hd', 'striker_cain', [366, 328], 342, 480),
  guardian_mireille: own('standing_hd', 'guardian_mireille', [375, 220], 374, 380),
  guardian_sylvie: own('v2/standing', 'guardian_sylvie', [393, 235], 322, 330),
  guardian_baldo: own('v2/standing', 'guardian_baldo', [363, 170], 327, 440),
  tactician_yuno: own('standing_hd', 'tactician_yuno', [294, 215], 290, 380),
  tactician_theo: own('v2/standing', 'tactician_theo', [304, 260], 300, 150),
  tactician_arle: own('v2/standing', 'tactician_arle', [351, 240], 323, 300),
  enhancer_lyra: own('standing_hd', 'enhancer_lyra', [351, 244], 320, 230),
  enhancer_lilith: own('v2/standing', 'enhancer_lilith', [349, 220], 284, 250),
  tutorial_tsukasa: own('standing_hd', 'tsukasa', [345, 205], 340, 150),
}

/**
 * 足元を feet に置いた立ち絵の高さを、絵の上の端が ceiling より下に来るまで縮める（舞台の px。height より大きくはしない）。
 * 主人公ごとの頭の高さは見ず、絵の枠の上の端で測る（誰を選んでも、同じ大きさで立つように）。
 * 測れない時（窓が足元より下まである・まだ並べていない）は、そのまま。縮めるのは半分まで。
 */
export function heightUnder(height: number, feet: number, ceiling: number): number {
  const room = Math.floor((feet - ceiling) * STANDING.height / STANDING_FOOT)
  return room > 0 ? Math.min(height, Math.max(Math.round(height / 2), room)) : height
}

/** きれいな立ち絵。無い主人公（これから足す人）は null。 */
export const standingOf = (heroId: string): Standing | null => STANDS[heroId] ?? null
export const STANDING_HEROES = Object.keys(STANDS)

/** カットインで初めて使う時に間に合うように、大写しの絵を先に読んでおく（戦闘の始めに呼ぶ）。 */
export function preloadCloseups(heroIds: readonly string[]) {
  for (const id of new Set(heroIds)) {
    const art = standingOf(id)
    if (art) Object.assign(new Image(), { fetchPriority: 'low', src: art.close })
  }
}
