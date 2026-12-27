// src/Client/src/v2/ui/standing.ts
// 主人公の「きれいな立ち絵」（ドット絵にしない絵）。話す時・立ち姿を大きく見せる時・カットインは、これを使う（PixelHero は、動いて戦う小さな姿）。
// どの絵も、頭から足まで全部ある。切れてよいのは、舞台の外へ出た所だけ（帯や窓の途中で、体を終わらせない）。
// 前からいる 6 人の絵は旧 UI と同じ物。後から加わった人の絵と、大写し用の絵は tools/art-pipeline/v2-standing.mjs が作る。
// 2026-12-26 に等身をそろえた（リラ・つかさは描き直し、シルヴィ・セレス・アルルは縮めた。前の絵は art/source/_archive/2026-12-26-proportions/）。
// 2026-12-27 に、並べた時の大きさを決めた（下の STANDING_TIER。背の高さを 3 つの段階にそろえる。絵は変えず、出す時の大きさだけを変える）。
// 絵は、左右を裏返して使わない（つかさのように、左右で違う絵がある）。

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
  /** 頭のてっぺん（髪・帽子の飾りは入れない）と、あごの先の高さ。顔の大きさをそろえて切り出す時に使う。 */
  head: readonly [top: number, chin: number]
  /** 見えている所のいちばん上（髪・帽子の飾り・武器の先まで入れる）。 */
  crown: number
  /** 背の段階（下の STANDING_TIER）。 */
  tier: HeightTier
  /** ほかの人と並べる時の、大きさの比（セラ = 1）。背（足の裏〜頭のてっぺん）が、段階の背（tierTall）になる倍率。体ごと出す所は、どこもこれを掛ける。 */
  scale: number
  /** 両足の真ん中と、開いた幅（足元の影に使う）。 */
  foot: number
  stance: number
  /**
   * 四角い顔のアイコンの中で、絵を横へずらす量（枠の 1 辺を 1 とする。負 = 左）。
   * アイコンは目の位置を全員そろえて置くので、顔が正面を向いている人は、頭が枠の右へ寄る。その人だけ、頭が枠の真ん中に来るように戻す。
   */
  iconShift?: number
}

/** 背の段階。1 = 基本（いちばん低い）、2 = 背の高い人、3 = 大柄な人（いちばん高い）。 */
export type HeightTier = 1 | 2 | 3
export const HEIGHT_TIERS: readonly HeightTier[] = [1, 2, 3]

/**
 * 立ち絵の背の段階（絵のファイルの名前で引く）。人どうしの大きさの決まりは、ここだけに書く（2026-12-27〜）。
 * 体ごと出す所は、画面ごとの高さに、段階から出した比（Standing.scale）を掛ける:
 *   StandingHero（表紙・メニュー・主人公選び・待合・図鑑・デッキの窓）、戦闘のカットイン、カードの袋の絵。
 *   画面ごとの高さは、下の heightWithin・heightUnder（誰を選んでも同じ高さにする所）と fitFor（立つ人が決まっている所）で決める。
 *   どれも、いちばん上まで届く人（鎌を掲げたカイン）が、切れない・窓に当たらない高さにする。段階の差を変えると、画面の高さも付いてくる。
 * 画面の側で、1 人だけ大きさを変えない（変えるなら、ここの段階を変える。全部の画面が付いてくる）。顔のアイコンは、もともと全員の頭を同じ大きさで切り出すので、使わない。
 *
 * 決め方（背の高さだけをそろえる。頭の大きさは、絵の頭身のままにばらつく）:
 *   背 = 足の裏（STANDING_FOOT）から頭のてっぺん（head の 1 つ目）まで。髪飾り・角・帽子・武器は入れない。
 *   段階の背 = セラの背 × その段階の %（下の TIER_PERCENT）。段階 1 = 100%（771px）、段階 2 = 110%（848.1px）、段階 3 = 120%（925.2px）。
 *   （2026-12-27 の初めは、セラの顔ひとつ分ずつ高くする 100%・128%・156%、次に顔の半分ずつの 100%・114%・128% だった。どちらも段階 2・3 が大きすぎたので、同じ日に、% でじかに決める形にした。）
 *   比 = 段階の背 ÷ その絵の背。比は書かない（絵の座標から出す）ので、絵を描き直した時は、下の表の head・crown・eyes を測り直すだけでよい。
 * 段階: 基本は 1（女性と、腰を落として構えるシオン。シオンは立つと高くなるので、構えた姿で 1 にする）。2 = テオ・ユノ。3 = カイン・バルド。
 * 人を足す時は、ここに段階を 1 つ書く（書かないと、下の表が型で落ちる）。チュートリアルの中のつかさ（tsukasa）は、いつものつかさと同じ段階にする（同じ人なので、背が同じ）。
 */
export const STANDING_TIER = {
  default: 1,
  striker_shion: 1,
  striker_cain: 3,
  guardian_mireille: 1,
  guardian_sylvie: 1,
  guardian_baldo: 3,
  tactician_yuno: 2,
  tactician_theo: 2,
  tactician_arle: 1,
  enhancer_lyra: 1,
  enhancer_ceres: 1,
  enhancer_lilith: 1,
  tutorial_tsukasa: 1,
  tsukasa: 1,
} as const satisfies Record<string, HeightTier>

/** 段階の物差しにする人（セラ）の、頭のてっぺんとあご。 */
const BASE_HEAD = [91, 307] as const
/**
 * 段階ごとの背（セラの背を 100 とする %）。段階の差を変える時は、この表だけを変える（比も、画面ごとの高さも付いてくる）。
 * 段階 1 は、物差しのセラなので 100 のまま。上の段階ほど大きい数にする。
 */
export const TIER_PERCENT = { 1: 100, 2: 110, 3: 120 } as const satisfies Record<HeightTier, number>
/** その段階の人の背（足の裏〜頭のてっぺん。縮尺 1 の絵の px）。段階 1 = セラの背。 */
export const tierTall = (tier: HeightTier): number => (STANDING_FOOT - BASE_HEAD[0]) * TIER_PERCENT[tier] / 100

const own = (
  dir: 'standing_hd' | 'v2/standing', id: keyof typeof STANDING_TIER, crown: number,
  eyes: Standing['eyes'], head: Standing['head'], foot: number, stance: number, iconShift?: number,
): Standing => ({
  src: `/assets/${dir}/${id}.webp`, close: `/assets/v2/closeup/${id}.webp`, eyes, head, crown,
  tier: STANDING_TIER[id], scale: tierTall(STANDING_TIER[id]) / (STANDING_FOOT - head[0]), foot, stance,
  ...(iconShift === undefined ? {} : { iconShift }),
})

const STANDS: Readonly<Record<string, Standing>> = {
  default: own('standing_hd', 'default', 29, [362, 254], BASE_HEAD, 337, 340),
  striker_shion: own('standing_hd', 'striker_shion', 108, [312, 297], [141, 348], 294, 516, -0.10),
  striker_cain: own('standing_hd', 'striker_cain', 76, [366, 328], [191, 381], 342, 480),
  guardian_mireille: own('standing_hd', 'guardian_mireille', 100, [355, 272], [112, 333], 357, 350),
  guardian_sylvie: own('v2/standing', 'guardian_sylvie', 55, [388, 266], [76, 334], 327, 310),
  guardian_baldo: own('v2/standing', 'guardian_baldo', 8, [363, 170], [13, 258], 327, 440),
  tactician_yuno: own('standing_hd', 'tactician_yuno', 6, [294, 215], [22, 282], 290, 380, -0.09),
  tactician_theo: own('v2/standing', 'tactician_theo', 10, [304, 260], [90, 331], 300, 150),
  tactician_arle: own('v2/standing', 'tactician_arle', 78, [347, 290], [104, 352], 322, 270),
  enhancer_lyra: own('standing_hd', 'enhancer_lyra', 79, [321, 250], [80, 309], 303, 210, -0.08),
  enhancer_ceres: own('v2/standing', 'enhancer_ceres', 59, [355, 268], [80, 335], 308, 230),
  enhancer_lilith: own('v2/standing', 'enhancer_lilith', 7, [349, 220], [26, 288], 284, 250),
  tutorial_tsukasa: own('standing_hd', 'tutorial_tsukasa', 75, [345, 272], [110, 338], 329, 80),
}

/**
 * チュートリアルの中で使う立ち絵。つかさは、会話の表情の絵（/assets/dialogue/tsukasa*.webp）と同じ姿のまま
 * （新しい立ち姿は表情の差分を持たないので、表情が切り替わる所へは混ぜない）。
 */
const LESSON_STANDS: Readonly<Record<string, Standing>> = {
  tutorial_tsukasa: own('standing_hd', 'tsukasa', 54, [345, 205], [77, 264], 340, 150),
}

/**
 * その人たちの中で、いちばん上まで届く人の、足の裏から見えている所の上の端までの長さ（縮尺 1 の絵の px。髪飾り・武器の先まで入れる）。
 * きれいな立ち絵の無い人は数えない（だれにも絵が無ければ 0）。
 */
export const reachOf = (heroIds: readonly string[]): number =>
  Math.max(0, ...heroIds.map(id => STANDS[id]).filter(art => art !== undefined).map(art => (STANDING_FOOT - art.crown) * art.scale))
/** いちばん上まで届く人（鎌を掲げたカイン）の、足の裏から上の端までの長さ（縮尺 1 の絵の px）。チュートリアルの中の絵は、ほかの人と並ばないので入れない。 */
export const STANDING_REACH = reachOf(Object.keys(STANDS))
/** いちばん幅を取る人（鎌と外套を広げたカイン）の、絵の幅（縮尺 1 の絵の px）。この人の見えている所は、絵の幅いっぱいにある。 */
export const STANDING_BREADTH = Math.max(...Object.values(STANDS).map(art => STANDING.width * art.scale))

/**
 * 高さ tall・幅 wide（舞台の px）の場所に、だれの絵も切れずに入る、立ち絵の高さ（比が 1 の人の絵の高さ。height より大きくはしない）。
 * tall = 足元から、上にある物（窓・タブ・舞台の上の端）まで。wide = 絵の幅に使える所（絵は、足元を真ん中に、左右へ同じだけ広がる）。
 * 選んだ人ではなく、いちばん上まで届く人・いちばん幅を取る人で測る（誰を選んでも、決めた比のまま立つように）。
 * 画面ごとの高さは、これで決める（段階や絵を変えても、枠・タブ・一覧に当たらない高さが付いてくる）。
 */
export function heightWithin(height: number, tall: number, wide = Infinity): number {
  return Math.min(height, Math.floor(tall * STANDING.height / STANDING_REACH), Math.floor(wide * STANDING.height / STANDING_BREADTH))
}

/**
 * 足元を feet に置いた立ち絵の高さ（縮尺 1 の人の絵の高さ）を、だれの絵の上の端も ceiling より下に来るまで縮める（舞台の px。height より大きくはしない）。
 * 測れない時（窓が足元より下まである・まだ並べていない）は、そのまま。縮めるのは 3 分の 1 まで。
 */
export function heightUnder(height: number, feet: number, ceiling: number): number {
  const room = heightWithin(height, feet - ceiling)
  return room > 0 ? Math.max(Math.round(height / 3), room) : height
}

/**
 * その場に立つ人が決まっている所（表紙・メニュー）で、その人たちの絵の上の端（髪飾り・武器の先）が、足元から tall（舞台の px）より上へ出ない割合（1 = 縮めない）。
 * height = 比が 1 の人の絵の高さ。立っている人だけで測るので、段階 1 の人だけの時は縮まない。きれいな立ち絵の無い人は数えない。
 */
export function fitFor(heroIds: readonly string[], height: number, tall: number): number {
  const reach = reachOf(heroIds)
  return reach > 0 ? Math.min(1, tall * STANDING.height / (height * reach)) : 1
}

/** きれいな立ち絵。無い主人公（これから足す人）は null。lesson はチュートリアルの中（ui/lessonArt.ts）。 */
export const standingOf = (heroId: string, lesson = false): Standing | null =>
  (lesson ? LESSON_STANDS[heroId] : undefined) ?? STANDS[heroId] ?? null
export const STANDING_HEROES = Object.keys(STANDS)
/** チュートリアルの中だけ別の絵になる主人公。 */
export const LESSON_STANDING_HEROES = Object.keys(LESSON_STANDS)

/**
 * 四角い顔のアイコン（ui/HeroIcon.tsx）の中の、顔の置き方（枠の 1 辺を 1 とする）。
 * x・y = 目の真ん中の位置、head = 頭のてっぺんからあごの先までの高さ。
 * セラの前の顔絵（portraits_hd/default.webp）が枠に出ていた時の値を測った物で、全員をこれに合わせる。
 * 目をそろえると頭が右へ寄る人（シオン・ユノ・リラ）だけ、立ち絵の iconShift で横へ戻す（絵は切らない。大きさと高さは全員同じ）。
 */
export const ICON_FACE = { x: 0.6535, y: 0.4819, head: 0.5081 } as const

/** 立ち絵を、顔のアイコンの枠の中へ置く場所（枠の 1 辺を 1 とする。size = 絵の 1 px が枠の何倍か）。 */
export function iconBox({ eyes: [x, y], head: [top, chin], iconShift = 0 }: Pick<Standing, 'eyes' | 'head' | 'iconShift'>) {
  const size = ICON_FACE.head / (chin - top)
  return { left: ICON_FACE.x + iconShift - x * size, top: ICON_FACE.y - y * size, width: STANDING.width * size, height: STANDING.height * size, size }
}

/**
 * 小さい顔のアイコン（ui/SeatFace.tsx。隊の札・チームの並び・旅の帯の左上・票・地図のピン・待合の席）の中の、顔の置き方（px）。
 * head = 頭のてっぺんからあごの先までの高さ、x・y = 目の真ん中が、枠の真ん中からどれだけずれるか。
 * 枠の大きさが違っても、顔の大きさは同じ（大きい枠ほど、顔のまわりが広く見える）。
 * セラのドットの顔絵（portraits/default.png）が等倍で枠に出ていた時の値を測った物で、全員をこれに合わせる（2026-12-27〜）。
 * 目が枠の真ん中に来るので、顔のアイコン（ICON_FACE）と違って、横へずらす人はいない（iconShift は使わない）。
 */
export const SEAT_FACE = { head: 61, x: 0.5, y: -0.5 } as const

/** 立ち絵を、小さい顔のアイコンの中へ置く大きさ（px）。eyeX・eyeY = 置いた絵の左上から、枠の真ん中に来る点まで。size = 絵の 1 px が何 px か。 */
export function seatBox({ eyes: [x, y], head: [top, chin] }: Pick<Standing, 'eyes' | 'head'>) {
  const size = SEAT_FACE.head / (chin - top)
  return { width: STANDING.width * size, height: STANDING.height * size, eyeX: x * size - SEAT_FACE.x, eyeY: y * size - SEAT_FACE.y, size }
}

/** カットインで初めて使う時に間に合うように、大写しの絵を先に読んでおく（戦闘の始めに呼ぶ）。 */
export function preloadCloseups(heroIds: readonly string[], lesson = false) {
  for (const id of new Set(heroIds)) {
    const art = standingOf(id, lesson)
    if (art) Object.assign(new Image(), { fetchPriority: 'low', src: art.close })
  }
}
