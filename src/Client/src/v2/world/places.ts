// src/Client/src/v2/world/places.ts
// 世界の中の「場所」。画面は、今どの場所にいるかだけを決める（描くのは worldEngine.ts）。
// 1 枚の絵は、1 つの場面だけで使う。イベントの絵は、そのイベントだけの物で、ほかの画面や別のイベントへ使い回さない。合う絵が無ければ、新しい絵を足す。
// 座標はどれも、絵のドット（戦場と地図は 640×360、ほかは 480×320）で書く。灯りは絵から自動で見つける（lights.ts）。
// 暗くて見つからない灯りだけ、lamps に書き足す。
import { mapConcept } from '../../presentation/actScenery'
import { dedicatedEventArt, variantByName } from '../../presentation/eventScenery'
import { background, eventIllustration } from '../../presentation/assets'
import { CITY, type City } from './cityLights'
import { HERO_PLACES } from './heroPlaces'
import type { Lamp } from './lights'
import type { Wire } from './wires'

/** 空気に漂う物。traffic = 空を渡る車の灯り（道筋は city.lanes）。 */
export type Air = 'firefly' | 'ember' | 'dust' | 'spore' | 'traffic' | 'none'

type Size = { readonly width: number; readonly height: number }
type Tint = readonly [r: number, g: number, b: number]

export type Place = {
  art: string
  /** 切り取る時に、残す所（0 = 左・上、1 = 右・下）。0 や 1 にすると、その側へは景色がずれない。 */
  focus: readonly [x: number, y: number]
  /** 奥行きの消える点（0〜1）。カーソルを動かすと、ここから遠いほど大きく動く。 */
  vanish: readonly [x: number, y: number]
  air: Air
  /** 地を這う霧（上端・下端の高さと、色・濃さ）。 */
  mist?: { top: number; bottom: number; color: Tint; power: number }
  /** さざめく水面（または溶岩）の四角。 */
  water?: { left: number; top: number; right: number; bottom: number; sway: number }
  /** 差しこむ光（元の場所・向き（度、0 = 真下、正 = 左下）・広がり（度）・色・強さ）。 */
  shaft?: { x: number; y: number; turn: number; spread: number; color: Tint; power: number }
  /** 絵全体の明るさ。 */
  light?: number
  /** 寄り（舞台を絵で埋めた時を 1 とする倍率）。 */
  zoom?: number
  /** 絵からは見つからない、暗い灯り（炉の火・遠い溶岩）。いちばん前の火から、火の粉が舞い上がる。 */
  lamps?: readonly Lamp[]
  /** 火の無い所（日の光・月の光・魔法の光だけ）。暖かい色の灯りも、火のようには揺らさず、ゆっくり脈打たせる。 */
  noFire?: boolean
  /**
   * 絵から見つけた灯りの、強さと届く遠さの倍率。暗い絵は全体を持ち上げる（lights.ts の gainOf）ので、
   * 灯りのまわりが描いてある光より広く白く飛ぶ絵だけ、ここで抑える（書き足した lamps には掛けない）。
   */
  glare?: { power: number; reach: number }
  /** ずらさない景色（地図: 道も、その上に立つ人も、画面に固定してある）。 */
  still?: boolean
  /** カーソルに付いていかない景色（戦場: 狙いを付けて動かし続けるので、景色も灯りも動くと酔う）。大技の揺れは受ける。 */
  steady?: boolean
  /** 点いたり消えたりする、街の灯り（虚飾の廃都だけ。cityLights.ts）。 */
  city?: City
  /**
   * 「帳の塔」の画面（絵のドットで、左・上・幅・高さ）。いつも乱れた映像が流れ、その上にルージュの広告をはめ込む（vision.ts・rougeSpots.ts）。
   * 背景を描く tools/art-pipeline/lib/neon-city.mjs の SCREENS と同じ値にする（テストで確かめる）。
   */
  screen?: readonly [left: number, top: number, width: number, height: number]
  /** 画面（screen）の手前を渡る電線。絵に描き込んである電線のうち、画面に掛かる物だけを書く（wires.ts。漏れはテストで分かる）。 */
  wires?: readonly Wire[]
}

/** この画面のために描いた絵（作るのは tools/art-pipeline/v2-places.mjs）。 */
const own = (kind: 'places' | 'fields' | 'events' | 'showcase', name: string) => `/assets/v2/${kind}/${name}.png`

const BLUE_MIST = [0.2, 0.34, 0.5] as const
const GREEN_MIST = [0.14, 0.34, 0.32] as const
const RED_MIST = [0.42, 0.1, 0.08] as const
const VIOLET_MIST = [0.24, 0.14, 0.4] as const

/** 戦場の切り取り。横に長いスマホの画面でも、床の奥の線が戦う者の足元より上に来る高さ（どの戦場も、床の高さはそろえてある）。カーソルには付いていかない。 */
const FIELD = { focus: [0.5, 0.6], steady: true } as const

const PLACES = {
  /** 表紙: 極光の氷原。主人公は、裂け目の手前の雪に立つ。 */
  title: {
    art: own('places', 'glacier'), focus: [0.25, 0.94], vanish: [0.3, 0.52], air: 'dust', noFire: true,
    mist: { top: 118, bottom: 190, color: BLUE_MIST, power: 0.4 },
  },
  /** メニュー: 朝を待つパン焼き小屋。窯の火が、右から照らす。 */
  hub: { art: own('places', 'bakery'), focus: [0.5, 0.94], vanish: [0.4, 0.35], air: 'ember' },
  /** 主人公選び: 星見の塔。 */
  select: { art: own('places', 'observatory'), focus: [0.5, 0.94], vanish: [0.35, 0.5], air: 'dust', light: 1.12 },
  /** ルームの待合: 染め物屋の中庭。 */
  lobby: { art: own('places', 'dyehouse'), focus: [0.5, 0.94], vanish: [0.2, 0.55], air: 'dust', noFire: true },
  /**
   * 図鑑: 大昔の骨と貝を集めた資料室。見ている姿は、床の輪（真ん中は絵の (186, 270)）の上に立つ（2026-12-27〜。前の絵は床が無く、浮いて見えた）。
   * 姿の足元は codex.css の .kv-exhibit が決める。どちらかを動かす時は、もう片方も合わせる。
   */
  codex: { art: own('places', 'fossil_hall'), focus: [0.5, 0.94], vanish: [0.45, 0.4], air: 'dust' },
  /** 設定: 時計塔の機械室。 */
  settings: {
    art: own('places', 'clockworks'), focus: [0.5, 0.6], vanish: [0.6, 0.5], air: 'dust', noFire: true,
    shaft: { x: 440, y: 20, turn: 48, spread: 26, color: [0.5, 0.7, 0.8], power: 0.35 },
  },
  /** 商人: 香辛料の市。 */
  shop: { art: own('places', 'spice_market'), focus: [0.5, 0.6], vanish: [0.85, 0.5], air: 'dust', noFire: true },
  /** 虚飾の廃都: 路地の右手にレリックと機械部品の店。 */
  shop_kyoshoku: {
    art: own('places', 'shop_kyoshoku_junk'), focus: [0.9, 0.19], vanish: [0.49, 0.65], air: 'none', noFire: true,
    light: 0.88, glare: { power: 0.4, reach: 0.65 },
  },
  /** 休憩所: 夜の野営。火の足元は (179, 222)。右は、窓を置く暗がり。 */
  camp: {
    art: own('places', 'night_camp'), focus: [0.5, 0.75], vanish: [0.5, 0.35], air: 'ember', light: 0.78,
    mist: { top: 90, bottom: 180, color: BLUE_MIST, power: 0.28 },
    // 焚き火の光が地面いっぱいに黄色く飛んでいた（2026-12-25）。絵に描いてある、火のまわりの明るさに近づける。
    glare: { power: 0.5, reach: 0.72 },
  },
  /**
   * 虚飾の廃都の休憩所: 無人の街の道での野営。焚き火の場所は camp の絵と同じで、席と火の座標（run/company.ts）も camp の物をそのまま使う。
   * だから focus・vanish は camp と同じ値にし、zoom も書かない（どれかを変えると、席が火からずれる）。
   */
  camp_kyoshoku: {
    art: own('places', 'camp_kyoshoku'), focus: [0.5, 0.75], vanish: [0.5, 0.35], air: 'ember', light: 0.82,
    mist: { top: 90, bottom: 180, color: VIOLET_MIST, power: 0.2 },
    // 桃色や橙の看板も「火の色」と見分けられてしまうので、絵から見つけた灯りはどれも揺らさず（noFire）、揺れて火の粉を出す焚き火だけを書いておく。
    noFire: true, lamps: [{ x: 179, y: 202, r: 120, color: [1, 0.62, 0.22], power: 0.25, fire: true }],
    glare: { power: 0.4, reach: 0.6 },
  },
  // 箱の足元は舞台の (34%, 76%)。広い画面でも板の間・敷石を残す。
  treasure_shrine: {
    art: own('places', 'treasure_shrine'), focus: [0.43, 0.73], vanish: [0.59, 0.48], air: 'firefly', light: 0.82, noFire: true,
    shaft: { x: 46, y: 0, turn: -33, spread: 20, color: [1, 0.75, 0.34], power: 0.18 },
  },
  treasure_forest: {
    art: own('places', 'treasure_forest'), focus: [0.48, 0.64], vanish: [0.51, 0.46], air: 'dust', light: 0.87, noFire: true,
    shaft: { x: 463, y: 0, turn: 38, spread: 21, color: [0.95, 0.8, 0.48], power: 0.21 },
  },
  treasure_kyoshoku: {
    art: own('places', 'treasure_kyoshoku'), focus: [0.46, 0.62], vanish: [0.54, 0.47], air: 'none', noFire: true,
    light: 0.87, glare: { power: 0.48, reach: 0.6 },
  },
  treasure_cave: {
    art: own('places', 'treasure_cave'), focus: [0.46, 0.7], vanish: [0.54, 0.51], air: 'spore', light: 0.93, noFire: true,
    shaft: { x: 38, y: 38, turn: -46, spread: 17, color: [0.28, 0.69, 1], power: 0.22 },
  },
  treasure_hell: {
    art: own('places', 'treasure_hell'), focus: [0.51, 0.59], vanish: [0.46, 0.47], air: 'ember', light: 0.91,
    glare: { power: 0.65, reach: 0.8 },
  },
  /** 登録のない地形用の宝物室。 */
  treasure: {
    art: own('places', 'treasure_room'), focus: [0.5, 0.5], vanish: [0.52, 0.5], air: 'dust', light: 1.3, noFire: true,
    shaft: { x: 476, y: -10, turn: 34, spread: 20, color: [0.72, 0.66, 0.46], power: 0.4 },
  },
  /** レリック選び: 層ごとの、力の宿る所。雲海の奇岩・海の底・風の谷。 */
  relic1: {
    art: own('places', 'stone_spires'), focus: [0.4, 0.6], vanish: [0.35, 0.3], air: 'firefly', noFire: true,
    mist: { top: 170, bottom: 320, color: [0.42, 0.34, 0.46], power: 0.4 },
  },
  relic_kyoshoku: {
    art: own('places', 'relic_kyoshoku'), focus: [0.5, 0.22], vanish: [0.5, 0.4], air: 'none', noFire: true,
    glare: { power: 0.45, reach: 0.65 },
  },
  relic2: {
    art: own('places', 'reef'), focus: [0.5, 0.8], vanish: [0.42, 0.55], air: 'spore', noFire: true,
    water: { left: 40, top: 196, right: 420, bottom: 320, sway: 1.2 },
    shaft: { x: 300, y: -30, turn: 4, spread: 44, color: [0.4, 0.8, 0.9], power: 0.4 },
  },
  relic3: {
    art: own('places', 'canyon'), focus: [0.5, 0.8], vanish: [0.2, 0.7], air: 'dust', noFire: true,
    shaft: { x: 292, y: -10, turn: 11, spread: 12, color: [1, 0.72, 0.4], power: 0.3 },
  },
  /** 結果: 踏破は雲の上の島、帰還は風車の丘、倒れた旅・撤退は嵐の草原。 */
  cleared: { art: own('places', 'sky_isles'), focus: [0.08, 0.85], vanish: [0.5, 0.5], air: 'dust', zoom: 1.3, noFire: true },
  returned: { art: own('places', 'windmills'), focus: [0.25, 0.94], vanish: [0.7, 0.55], air: 'dust', noFire: true },
  fallen: {
    art: own('places', 'storm_plain'), focus: [0.3, 0.94], vanish: [0.5, 0.58], air: 'none', noFire: true,
    mist: { top: 160, bottom: 215, color: VIOLET_MIST, power: 0.5 },
  },
  /** 練習: 案内役と会う花の道と、見送る空の船。 */
  arrive: {
    art: own('places', 'flower_road'), focus: [0.6, 0.8], vanish: [0.45, 0.4], air: 'dust', noFire: true,
    water: { left: 30, top: 205, right: 168, bottom: 262, sway: 1 },
  },
  farewell: { art: own('places', 'airship'), focus: [0.25, 0.94], vanish: [0.4, 0.55], air: 'dust', noFire: true },
  shrine_approach: {
    art: background('map', 'shrine_approach'), focus: [0.53, 0.5], vanish: [0.54, 0.57], air: 'firefly', still: true,
    mist: { top: 165, bottom: 302, color: GREEN_MIST, power: 0.32 }, light: 0.86,
  },
  shrine_path: {
    art: background('battle', 'shrine_path'), ...FIELD, vanish: [0.5, 0.45], air: 'dust', light: 0.88,
    mist: { top: 125, bottom: 220, color: GREEN_MIST, power: 0.32 },
  },
  shrine_cedar: {
    art: background('battle', 'shrine_cedar'), ...FIELD, vanish: [0.5, 0.46], air: 'firefly',
    mist: { top: 144, bottom: 240, color: BLUE_MIST, power: 0.26 },
  },
  shrine_court: {
    art: background('battle', 'shrine_court'), ...FIELD, vanish: [0.5, 0.46], air: 'ember', light: 0.83,
    glare: { power: 0.48, reach: 0.72 },
  },
  act1: {
    art: background('map', 'act1'), focus: [0.5, 0.5], vanish: [0.49, 0.48], air: 'firefly', still: true,
    mist: { top: 170, bottom: 330, color: GREEN_MIST, power: 0.45 },
    shaft: { x: 330, y: 0, turn: 12, spread: 40, color: [0.7, 0.76, 0.42], power: 0.5 },
  },
  act2: {
    art: background('map', 'act2'), focus: [0.5, 0.5], vanish: [0.49, 0.46], air: 'spore', light: 1.06, still: true,
    mist: { top: 190, bottom: 340, color: BLUE_MIST, power: 0.5 },
  },
  act3: {
    art: background('map', 'act3'), focus: [0.5, 0.5], vanish: [0.5, 0.52], air: 'ember', light: 1.15, still: true,
    mist: { top: 210, bottom: 350, color: RED_MIST, power: 0.5 },
    // 谷の奥の赤い空と、溶岩の川・岩の割れ目。
    lamps: [
      { x: 205, y: 262, r: 90, color: [1, 0.36, 0.14], power: 0.8, fire: true },
      { x: 398, y: 244, r: 90, color: [1, 0.36, 0.14], power: 0.7, fire: true },
      { x: 550, y: 232, r: 70, color: [1, 0.32, 0.12], power: 0.5, fire: true },
      { x: 332, y: 186, r: 170, color: [1, 0.26, 0.16], power: 0.9, fire: false },
    ],
  },
  field1: {
    art: background('battle', 'battle_forest'), ...FIELD, vanish: [0.55, 0.36], air: 'firefly', light: 1.1,
    mist: { top: 130, bottom: 260, color: GREEN_MIST, power: 0.5 },
    shaft: { x: 366, y: 0, turn: 6, spread: 46, color: [0.36, 0.66, 0.62], power: 0.5 },
  },
  field2: {
    art: background('battle', 'battle_cave'), ...FIELD, vanish: [0.5, 0.42], air: 'spore', light: 1.2,
    mist: { top: 150, bottom: 280, color: VIOLET_MIST, power: 0.55 },
  },
  field3: {
    art: background('battle', 'battle_hell'), ...FIELD, vanish: [0.5, 0.42], air: 'ember', light: 1.12,
    mist: { top: 150, bottom: 280, color: RED_MIST, power: 0.5 },
  },
  /** 強敵の待つ所: いつもの戦場の奥の、暗くて狭い所。巨木の根の下・紫水晶の裂け目・溶岩の狭谷。地面の高さは、いつもの戦場と同じ。 */
  elite1: {
    art: own('fields', 'root_hollow'), ...FIELD, vanish: [0.62, 0.36], air: 'firefly', noFire: true,
    mist: { top: 140, bottom: 250, color: GREEN_MIST, power: 0.45 },
  },
  elite2: {
    art: own('fields', 'amethyst_rift'), ...FIELD, vanish: [0.36, 0.45], air: 'spore', noFire: true,
    mist: { top: 150, bottom: 260, color: VIOLET_MIST, power: 0.5 },
  },
  elite3: {
    art: own('fields', 'lava_gorge'), ...FIELD, vanish: [0.52, 0.42], air: 'ember',
    mist: { top: 150, bottom: 260, color: RED_MIST, power: 0.45 },
  },
  /** ボスの待つ所: 大樹の門・水晶の玉座・溶けた門。地面の高さは、いつもの戦場と同じ。 */
  boss1: {
    art: own('fields', 'gate_of_trees'), ...FIELD, vanish: [0.5, 0.42], air: 'firefly', noFire: true,
    mist: { top: 130, bottom: 250, color: GREEN_MIST, power: 0.45 },
    shaft: { x: 40, y: -10, turn: -28, spread: 26, color: [0.6, 0.76, 0.42], power: 0.45 },
  },
  boss2: {
    art: own('fields', 'crystal_throne'), ...FIELD, vanish: [0.5, 0.42], air: 'spore', noFire: true,
    mist: { top: 150, bottom: 260, color: VIOLET_MIST, power: 0.5 },
  },
  boss3: {
    art: own('fields', 'molten_gate'), ...FIELD, vanish: [0.5, 0.42], air: 'ember', light: 1.06,
    mist: { top: 150, bottom: 260, color: RED_MIST, power: 0.45 },
  },
  /**
   * 虚飾の廃都（描くのは tools/art-pipeline/kyoshoku-fields.mjs）。雨と光の帯は、場がある戦いだけ、上に重ねる（battle/FieldWeather.tsx）。
   * 地図と、通常・強敵の戦場には、同じ「帳の塔」（冠と緞帳の、街の象徴）が、違う距離で立っている。画面（screen）には、乱れた映像と、ルージュの広告が映る。
   * 看板・店・窓・電球は、組ごとに点いたり消えたりする（city）。灯りはネオンとして描き込んであるので、絵から見つけた灯りは控えめにする（重ねると、看板のまわりが白く飛ぶ）。
   */
  /** 地図: 水に沈んだ大通りと、街の全景。右寄りに「帳の塔」の全身。 */
  neon_capital: {
    // 上端から映す（塔の冠が、上の帯のすぐ下に出る。切れるのは、水面の下の方だけ）。
    art: own('fields', 'neon_capital'), city: CITY.capital, screen: [382, 105, 52, 68], focus: [0.5, 0], vanish: [0.64, 0.46], air: 'traffic', still: true, noFire: true, glare: { power: 0.4, reach: 0.6 },
    water: { left: 0, top: 221, right: 640, bottom: 360, sway: 0.8 },
  },
  /** 通常: 看板の並ぶ通り。突き当たりに、小さく「帳の塔」。 */
  neon_alley: {
    art: own('fields', 'curtain_avenue'), city: CITY.avenue, screen: [305, 100, 30, 40], ...FIELD, vanish: [0.5, 0.45], air: 'none', noFire: true, glare: { power: 0.4, reach: 0.6 },
    mist: { top: 150, bottom: 250, color: VIOLET_MIST, power: 0.3 },
    // 通りを渡る 5 本のうち、電球をつるした 1 本だけが、塔の画面の上の方を横切る。
    wires: [{ from: [195, 96], to: [446, 88], sag: 13, bulbs: true }],
  },
  /** 強敵: 大きな交差点。右端に「帳の塔」の足元と、大きな広告の画面。 */
  billboard_crossing: {
    // 縦に長い画面でも、右端の広告の画面が切れない所を残す。
    art: own('fields', 'curtain_crossing'), city: CITY.crossing, screen: [514, 22, 104, 136], ...FIELD, focus: [0.94, 0.6], vanish: [0.42, 0.45], air: 'traffic', noFire: true, glare: { power: 0.4, reach: 0.6 },
    mist: { top: 150, bottom: 250, color: BLUE_MIST, power: 0.26 },
  },
  /** ボス: 中枢塔の前の広場（広告も「帳の塔」も無い）。 */
  control_plaza: {
    art: own('fields', 'hub_plaza'), city: CITY.plaza, ...FIELD, vanish: [0.5, 0.42], air: 'dust', noFire: true, glare: { power: 0.45, reach: 0.65 },
    mist: { top: 150, bottom: 260, color: BLUE_MIST, power: 0.28 },
  },
} as const satisfies Record<string, Place>

type PlaceName = keyof typeof PLACES
export const PLACE_NAMES = Object.keys(PLACES) as readonly PlaceName[]
/** 場所の名前。イベントは、その絵の ID を付けて `event:<絵>`。紹介の画面の主人公は `hero:<ID>`。 */
export type PlaceId = PlaceName | `event:${string}` | `originalEvent:${string}` | `hero:${string}`

const clampAct = (act: number) => Math.min(3, Math.max(1, act)) as 1 | 2 | 3
export const actPlace = (act: number): PlaceId => `act${clampAct(act)}`
export const fieldPlace = (act: number): PlaceId => `field${clampAct(act)}`
export const elitePlace = (act: number): PlaceId => `elite${clampAct(act)}`
export const bossPlace = (act: number): PlaceId => `boss${clampAct(act)}`
export const relicPlace = (act: number): PlaceId => `relic${clampAct(act)}`

// ---------------------------------------------------------------- イベント

/**
 * この画面だけの絵があるイベント。森の祠は、元の絵にしめ縄と石灯籠があって和風なので替えた（tools/art-pipeline/v2-event-backgrounds.mjs）。
 * ほかの 7 つは、元のデータでは別のイベントの絵を借りているので、自分の絵を持たせた。
 */
type Act = Parameters<typeof mapConcept>[0]
type FloorMap = Parameters<typeof mapConcept>[1]

export function eventPlace(eventId: string, backgroundId?: string | null, run?: Act, map?: FloorMap): PlaceId {
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.developmentArt?.['events/' + eventId]) return `event:${eventId}`
  const concept = run && mapConcept(run, map)
  const variant = concept?.events.get(eventId)
  if (variant) return `event:${variant.name}`
  if (eventId === 'forest_shrine' && concept?.chest === 'shrine') return 'originalEvent:forest_shrine'
  return `event:${dedicatedEventArt.has(eventId) || eventId === 'forest_shrine' ? eventId : backgroundId ?? eventId}`
}

/** 主役が左に描いてあるイベントの絵。ほかの絵は、主役が右にある（左は暗く空けてある）。 */
const SUBJECT_ON_LEFT: ReadonlySet<string> = new Set(['blessing_fountain', 'training_ground', 'travelers_camp'])
/** 行動を選ぶ窓を置く側。絵の主役を隠さないよう、反対の側に置く。 */
export function choicesSide(eventId: string, backgroundId?: string | null, run?: Act, map?: FloorMap): 'left' | 'right' {
  const place = eventPlace(eventId, backgroundId, run, map)
  const name = place.slice(place.indexOf(':') + 1)
  return variantByName.get(name)?.choices ?? (SUBJECT_ON_LEFT.has(name) ? 'right' : 'left')
}

/** イベントの絵ごとの、光と切り取りの決まり。書いていない絵は、下の placeOf の決まりだけで出す。 */
const EVENT_LIGHT: Readonly<Record<string, Partial<Place>>> = {
  votive_plaques: { focus: [0.65, 0.5], vanish: [0.32, 0.4], noFire: true, air: 'dust' },
  shrine_bell: { focus: [0.7, 0.42], vanish: [0.56, 0.5], air: 'firefly', light: 0.94 },
  forest_shrine: {
    vanish: [0.42, 0.3], air: 'firefly', light: 0.86, noFire: true, shaft: { x: 214, y: 0, turn: -16, spread: 34, color: [0.8, 0.72, 0.36], power: 0.12 },
  },
  /** 祠の屋根の割れ目から、月の光が杯へ差す。杯の足が、文の窓に隠れないように、少し下を残す。 */
  thorn_chalice: {
    focus: [0.5, 0.62], vanish: [0.22, 0.5], noFire: true, shaft: { x: 440, y: -10, turn: 34, spread: 22, color: [0.5, 0.75, 0.85], power: 0.35 },
  },
  moonlit_garden: {
    vanish: [0.62, 0.42], air: 'firefly', light: 1.12, noFire: true,
    water: { left: 178, top: 214, right: 352, bottom: 262, sway: 1.7 }, mist: { top: 190, bottom: 320, color: BLUE_MIST, power: 0.5 },
  },
  travelers_camp: { vanish: [0.5, 0.35], air: 'ember', light: 1.12, mist: { top: 90, bottom: 190, color: BLUE_MIST, power: 0.28 } },
  fairy_ring: { vanish: [0.5, 0.36], air: 'spore', light: 1.16, mist: { top: 150, bottom: 300, color: GREEN_MIST, power: 0.55 } },
  old_library: { vanish: [0.45, 0.45], light: 0.82, shaft: { x: 306, y: 40, turn: 38, spread: 26, color: [0.42, 0.62, 0.9], power: 0.26 } },
  heroic_chronicle: {
    vanish: [0.2, 0.2], light: 0.62, noFire: true, shaft: { x: 60, y: 30, turn: -40, spread: 24, color: [0.3, 0.6, 0.9], power: 0.4 },
  },
  /** 炉の火は暗くて絵からは見つからないので、書いておく。 */
  forgotten_forge: {
    vanish: [0.35, 0.4], air: 'ember', light: 1.1,
    lamps: [
      { x: 380, y: 176, r: 135, color: [1, 0.42, 0.12], power: 1, fire: true },
      { x: 358, y: 184, r: 60, color: [1, 0.3, 0.08], power: 0.7, fire: true },
    ],
  },
  shady_merchant: { vanish: [0.3, 0.4], light: 1.12 },
  underground_lake: {
    vanish: [0.5, 0.45], air: 'spore', light: 1.1, water: { left: 90, top: 172, right: 380, bottom: 244, sway: 1.5 },
    shaft: { x: 150, y: 10, turn: -14, spread: 22, color: [0.6, 0.85, 0.85], power: 0.5 },
  },
  lava_altar: {
    vanish: [0.5, 0.5], air: 'ember', light: 1.08,
    water: { left: 70, top: 226, right: 250, bottom: 300, sway: 1.1 }, mist: { top: 200, bottom: 320, color: RED_MIST, power: 0.4 },
  },
  blessing_fountain: {
    vanish: [0.45, 0.35], air: 'firefly', light: 1.06, noFire: true, water: { left: 108, top: 172, right: 244, bottom: 196, sway: 0.9 },
    shaft: { x: 300, y: 0, turn: 32, spread: 34, color: [0.72, 0.8, 0.4], power: 0.55 },
  },
  catacombs: { vanish: [0.3, 0.45], mist: { top: 200, bottom: 320, color: BLUE_MIST, power: 0.5 } },
  /** 宝物庫の扉を伝う緑の光と、宝箱・金貨の山の金色。 */
  sealed_vault: {
    light: 1.5,
    lamps: [
      { x: 322, y: 140, r: 150, color: [0.25, 1, 0.6], power: 0.9, fire: false },
      { x: 400, y: 236, r: 100, color: [1, 0.74, 0.28], power: 1, fire: false },
      { x: 186, y: 238, r: 100, color: [1, 0.7, 0.24], power: 0.9, fire: false },
    ],
  },
  /** 檻の下の溶岩。 */
  caged_prisoner: { air: 'ember', lamps: [{ x: 300, y: 300, r: 150, color: [1, 0.3, 0.14], power: 0.95, fire: true }] },
  training_ground: { noFire: true },
  crossroads_signpost: { vanish: [0.52, 0.36], noFire: true },
  cursed_mirror: { vanish: [0.3, 0.55], air: 'spore', noFire: true },
  fallen_porter: { vanish: [0.64, 0.42], noFire: true },
  forbidden_archive: { vanish: [0.25, 0.55], air: 'spore', noFire: true },
  gamblers_table: { vanish: [0.35, 0.45] },
  whispering_chest: { vanish: [0.3, 0.5], noFire: true },
}

/** 名前から場所を引く。 */
export function placeOf(id: PlaceId): Place {
  if (id in PLACES) return PLACES[id as PlaceName]
  const name = id.slice(id.indexOf(':') + 1)
  const variant = variantByName.get(name)
  if (variant && id.startsWith('event:')) return { ...variant, art: eventIllustration(name) }
  const dedicated = name === 'forest_shrine' ? name : dedicatedEventArt.get(name)
  if (id.startsWith('hero:')) return { ...HERO_PLACES[name], art: own('showcase', name) }
  return {
    focus: [0.5, 0.5], vanish: [0.5, 0.42], air: 'dust', light: 1.08, ...EVENT_LIGHT[name],
    art: (import.meta.env.DEV && typeof window !== 'undefined' && window.developmentArt?.['events/'+name])
      || (id.startsWith('event:') && dedicated ? eventIllustration(dedicated) : background('events', name)),
  }
}

/** カーソルの動きで景色がずれる分の余白（寄りを決めていない場所の倍率）。 */
const SPARE = 1.05
/** 戦場と地図のほかの、絵の大きさ。 */
const SCENE_ART: Size = { width: 480, height: 320 }

/** 舞台に映る、絵の範囲（絵のドット）と、1 ドットが舞台の何 px になるか。カーソルでずれる前の位置。 */
export function cropOf({ focus: [fx, fy], zoom = SPARE }: Pick<Place, 'focus' | 'zoom'>, art: Size, stage: Size) {
  const scale = Math.max(stage.width / art.width, stage.height / art.height) * zoom
  const width = stage.width / scale
  const height = stage.height / scale
  return { scale, x: (art.width - width) * fx, y: (art.height - height) * fy, width, height }
}

/** 480×320 の絵の 1 点（ドット）が、舞台のどこ（px）に映るか。舞台の形が変わっても、姿を絵の同じ所に立たせる。 */
export function spotOn(id: PlaceId, stage: Size, [px, py]: readonly [number, number]): { x: number; y: number } {
  const { scale, x, y } = cropOf(placeOf(id), SCENE_ART, stage)
  return { x: (px - x) * scale, y: (py - y) * scale }
}

/** その場所の灯り。書き足した物を先に、絵から見つけた物を後に並べる。 */
export const lampsOf = ({ lamps = [], noFire, glare }: Pick<Place, 'lamps' | 'noFire' | 'glare'>, found: readonly Lamp[]): Lamp[] => {
  const tamed = glare ? found.map(lamp => ({ ...lamp, power: lamp.power * glare.power, r: lamp.r * glare.reach })) : found
  return [...lamps, ...(noFire ? tamed.map(lamp => ({ ...lamp, fire: false })) : tamed)]
}
