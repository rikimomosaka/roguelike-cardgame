// src/Client/src/v2/ui/heroThemes.ts
// 主人公ごとの画面の姿。窓の縁の金属・角の飾り・窓の地の色・エナジーの器・技の光の色・舞う印を、人ごとに替える。
// 部品の絵は pixelKit.ts が、ここの色で打ち直す。表に無い主人公（これから足す人）と、主人公を選ぶ前の画面は BASE を使う。
import type { Mark } from '../fx/marks'
import type { Tone } from '../fx/plot'
import type { Paint } from './pixelArt'

export type Metal = { bright: Paint; light: Paint; mid: Paint; dark: Paint; deep: Paint }
export type Gem = { shine: Paint; light: Paint; body: Paint; deep: Paint }
/** 従来の器（vessels.ts）の形。 */
export type VesselShape = 'gem' | 'flame' | 'orb' | 'moon' | 'heart' | 'gale' | 'hex' | 'shield' | 'bat' | 'harp' | 'leaf' | 'harlequin' | 'flask' | 'thorn'
/** エナジーとパックで共用するバッジ。転相と水しぶきも、このキーを参照する。 */
export type BadgeShape = VesselShape | 'lily'

export type HeroTheme = {
  id: string
  /** 技の光の主な色と、差し色。 */
  tone: Tone
  accent: Tone
  /** 技やコンボの時に舞う印。 */
  mark: Mark
  /** 魔法陣の真ん中の星（角の数と、いくつ先の角へ線を引くか）。 */
  star: readonly [points: number, skip: number]
  /** 顔絵（120×160）の、目の真ん中。 */
  eyes: readonly [x: number, y: number]
  /** 顔絵の上の端が、頭の途中で切れている（切れ目を網目でほどいて見せる）。 */
  cropped?: true
  kit: KitTheme
}

export type KitTheme = {
  metal: Metal
  /** 選んでいる所・大事なボタン・矢印。 */
  gem: Gem
  /** もう 1 つの色（角の飾りと、二色の器に使う）。 */
  second: Gem
  /** 狙いの照準と光の玉。合った時の赤と見分けにくい主人公だけ、gem の代わりに決める。 */
  aim?: Gem
  /** 窓の地（上 → 下）。字が読めるように、いつも暗い色にする。 */
  night: readonly [top: Paint, bottom: Paint]
  /** ふつうのボタンの面。 */
  face: Paint
  /** 見出しの帯。 */
  ribbon: { light: Paint; body: Paint; deep: Paint }
  /** 窓の角に留める飾り（7×7）。o 縁、w l c d 宝石の 4 段、A B もう 1 つの色。 */
  corner: readonly string[]
  vessel: BadgeShape
  /** 地図のペンの色（引いた線と、羽根ペンの先）。ルームで並んでも、誰の線か分かるように、1 人ずつはっきり違う色にする。 */
  ink: Paint
}

const GEM: Record<'crystal' | 'scarlet' | 'azure' | 'red' | 'blood' | 'ash' | 'rose' | 'mint' | 'teal' | 'silver' | 'amber' | 'iron' | 'royal' | 'gold' | 'wine' | 'violet' | 'leaf' | 'ruby' | 'lime', Gem> = {
  crystal: { shine: '#F2FFFF', light: '#A6F3FF', body: '#3FC4F5', deep: '#1D6FC4' },
  scarlet: { shine: '#FFF1E6', light: '#FFA98C', body: '#F2452F', deep: '#9C1730' },
  azure: { shine: '#F0F8FF', light: '#9CCBFF', body: '#3A80F5', deep: '#1C3FA8' },
  red: { shine: '#FFEDE8', light: '#FF9D8C', body: '#E93B36', deep: '#8E1730' },
  blood: { shine: '#FFE9DC', light: '#F0907C', body: '#BE2A3B', deep: '#5E112C' },
  ash: { shine: '#FBF3EA', light: '#CDBBAC', body: '#8C7A74', deep: '#4B3E42' },
  rose: { shine: '#FFF4FB', light: '#FFBDE1', body: '#FF6BB5', deep: '#B03488' },
  mint: { shine: '#F2FFFD', light: '#B4F7EC', body: '#5ADCCD', deep: '#24898C' },
  teal: { shine: '#EFFFFC', light: '#9CF2E2', body: '#27BFB2', deep: '#12666F' },
  silver: { shine: '#FFFFFF', light: '#E3EAFF', body: '#A9B7E6', deep: '#5F6DAF' },
  amber: { shine: '#FFF9E3', light: '#FFD07C', body: '#EE962F', deep: '#8A481B' },
  iron: { shine: '#F4EDE4', light: '#C5B4A2', body: '#8B7866', deep: '#4B3B33' },
  royal: { shine: '#F1F7FF', light: '#A8CBFF', body: '#3F74EE', deep: '#1F3AA0' },
  gold: { shine: '#FFFDE8', light: '#FFE58A', body: '#FFB932', deep: '#B5641B' },
  wine: { shine: '#FFEAF3', light: '#F59AC0', body: '#CC3676', deep: '#6A1548' },
  violet: { shine: '#FBF2FF', light: '#D8BFFF', body: '#9562F2', deep: '#5230A6' },
  leaf: { shine: '#F4FFEE', light: '#A9F7BE', body: '#37C27F', deep: '#157052' },
  ruby: { shine: '#FFF0F0', light: '#FFA0AC', body: '#F23D63', deep: '#981A48' },
  lime: { shine: '#FAFFE2', light: '#D3F384', body: '#86C93F', deep: '#41752B' },
}

const SMALL_GEM = ['...o...', '..owo..', '.owlco.', 'owlccdo', '.occdo.', '..odo..', '...o...'] as const

const SILVER: Metal = { bright: '#F6F9FF', light: '#C9D5FA', mid: '#93A3DC', dark: '#5F6DAF', deep: '#353F7C' }

export const BASE: HeroTheme = {
  id: 'base', tone: 'crystal', accent: 'gold', mark: 'twinkle', star: [6, 2], eyes: [70, 50],
  kit: {
    metal: SILVER, gem: GEM.crystal, second: GEM.gold, night: ['#2A3F9E', '#121848'], face: '#2D43A8',
    ribbon: { light: '#4E68DC', body: '#3049B4', deep: '#1F2F82' }, corner: SMALL_GEM, vessel: 'gem', ink: '#FF5FAE',
  },
}

/** 主人公ごとの姿。色は、その人の絵（髪・服・得物）から取る。 */
const HEROES: Readonly<Record<string, Omit<HeroTheme, 'id'>>> = {
  // 黒と緋の剣士。銀の剣先と緋の残光。
  default: {
    tone: 'scarlet', accent: 'silver', mark: 'flame', star: [5, 2], eyes: [78, 61],
    kit: {
      metal: { bright: '#FFF8F6', light: '#E9D3DA', mid: '#BC93A4', dark: '#80506A', deep: '#4A2440' },
      gem: GEM.scarlet, second: GEM.silver, aim: GEM.silver, night: ['#6A1B3A', '#1E0B22'], face: '#87233F',
      ribbon: { light: '#E95A50', body: '#B42A3C', deep: '#74153A' }, vessel: 'flame', ink: '#FF4632',
      corner: ['...o...', '..owo..', '..olco.', '.olwco.', 'olwwcdo', 'olwccdo', '.ooooo.'],
    },
  },
  // 静の青と、動の赤。二色が巡る玉。
  striker_shion: {
    tone: 'azure', accent: 'scarlet', mark: 'swirl', star: [4, 1], eyes: [56, 69],
    kit: {
      metal: { bright: '#FFFFFF', light: '#D5DFEF', mid: '#93A5C4', dark: '#56678F', deep: '#2C3557' },
      gem: GEM.azure, second: GEM.red, night: ['#24386E', '#170E26'], face: '#2B4896',
      ribbon: { light: '#EE5B50', body: '#BF2F3B', deep: '#7B1A37' }, vessel: 'orb', ink: '#4F9DFF',
      corner: ['.ooooo.', 'oAAAlco', 'oAAlcco', 'oAwAcdo', 'oAAcwdo', 'oBAcddo', '.ooooo.'],
    },
  },
  // 朽ちた鉄と血の色。鎌の三日月。
  striker_cain: {
    tone: 'blood', accent: 'violet', mark: 'crescent', star: [3, 1], eyes: [66, 54],
    kit: {
      metal: { bright: '#EEDFCF', light: '#BBA597', mid: '#826A66', dark: '#523E42', deep: '#2C1E26' },
      gem: GEM.blood, second: GEM.ash, aim: GEM.ash, night: ['#481C2A', '#130910'], face: '#5E2636',
      ribbon: { light: '#A83846', body: '#7A2136', deep: '#46122A' }, vessel: 'moon', ink: '#B0202F',
      corner: ['..oooo.', '.owllo.', 'owlooo.', 'olco...', 'olccooo', '.occddo', '..oooo.'],
    },
  },
  // 桃色と水色の舞台衣装。
  tutorial_tsukasa: {
    tone: 'rose', accent: 'teal', mark: 'heart', star: [5, 2], eyes: [76, 47],
    kit: {
      metal: { bright: '#FFFFFF', light: '#FFD9EE', mid: '#F29CCB', dark: '#B65A9C', deep: '#6B2F70' },
      gem: GEM.rose, second: GEM.mint, aim: GEM.mint, night: ['#8A2F86', '#341450'], face: '#A73D92',
      ribbon: { light: '#7BE9DB', body: '#3DB9B4', deep: '#1F7A86' }, vessel: 'heart', ink: '#FF8AC9',
      corner: ['.oo.oo.', 'owlolco', 'owllcco', 'olllcco', '.olcdo.', '..odo..', '...o...'],
    },
  },
  // 銀の細剣と、風になびく青緑。
  guardian_sylvie: {
    tone: 'teal', accent: 'silver', mark: 'feather', star: [8, 3], eyes: [77, 39],
    kit: {
      metal: { bright: '#FBFFFF', light: '#CBE3E6', mid: '#8CB0BA', dark: '#4F7687', deep: '#274556' },
      gem: GEM.teal, second: GEM.silver, night: ['#17606A', '#0A2331'], face: '#1D6E79',
      ribbon: { light: '#6A5A4C', body: '#4A3D36', deep: '#2B2323' }, vessel: 'gale', ink: '#2BD0C4',
      corner: ['....ooo', '...owlo', '..owlco', '.owlco.', '.olcdo.', 'oldoo..', 'oo.....'],
    },
  },
  // 鍛えた鉄と革。六角の鋲。
  guardian_baldo: {
    tone: 'amber', accent: 'scarlet', mark: 'rock', star: [4, 1], eyes: [76, 25],
    kit: {
      metal: { bright: '#FFEBC8', light: '#E0A868', mid: '#AD713A', dark: '#734322', deep: '#432414' },
      gem: GEM.amber, second: GEM.iron, night: ['#6B3A1C', '#24120E'], face: '#82482A',
      ribbon: { light: '#D8574A', body: '#A93436', deep: '#6E1D2C' }, vessel: 'hex', ink: '#D9822B',
      corner: ['.ooooo.', 'owllcco', 'olAAAco', 'olABAco', 'olAAAdo', 'occcddo', '.ooooo.'],
    },
  },
  // 青い外套と、金の盾。
  guardian_mireille: {
    tone: 'azure', accent: 'gold', mark: 'cross', star: [8, 2], eyes: [78, 64],
    kit: {
      metal: { bright: '#FFFCE6', light: '#FFE08A', mid: '#E3AC45', dark: '#A06C24', deep: '#5C3B18' },
      gem: GEM.royal, second: GEM.gold, night: ['#2C4CB4', '#0F1B52'], face: '#2F52BE',
      ribbon: { light: '#F6F9FF', body: '#8FA6DC', deep: '#5068AC' }, vessel: 'shield', ink: '#3B55E6',
      corner: ['ooooooo', 'owlAlco', 'olAAAco', 'owlAcco', 'olcAcdo', '.ocAdo.', '..ooo..'],
    },
  },
  // 葡萄酒の色の夜会服と、青緑の鬼火。
  enhancer_lilith: {
    tone: 'wine', accent: 'teal', mark: 'bat', star: [5, 2], eyes: [67, 37], cropped: true,
    kit: {
      metal: { bright: '#FFF0D2', light: '#EBC078', mid: '#B9814A', dark: '#7A4A38', deep: '#43222C' },
      gem: GEM.wine, second: GEM.teal, aim: GEM.teal, night: ['#671548', '#1F0820'], face: '#7E1F56',
      ribbon: { light: '#46D6C0', body: '#1F958F', deep: '#125C66' }, vessel: 'bat', ink: '#D12C80',
      corner: ['o.....o', 'oo.o.oo', 'olowolo', 'olwAwlo', 'ollcllo', 'ocdodco', 'oo...oo'],
    },
  },
  // 紫のリボンと、竪琴の金。
  enhancer_lyra: {
    tone: 'violet', accent: 'gold', mark: 'note', star: [7, 3], eyes: [70, 55],
    kit: {
      metal: { bright: '#FFFEF4', light: '#F3E3BC', mid: '#CDB07A', dark: '#8C7050', deep: '#4E3C3C' },
      gem: GEM.violet, second: GEM.gold, night: ['#5A3BB0', '#1D1250'], face: '#6242B8',
      ribbon: { light: '#B58CF5', body: '#7E50D0', deep: '#4C2C94' }, vessel: 'harp', ink: '#A46BFF',
      corner: ['..ooooo', '..owllo', '..olooo', '..olo..', 'ooolo..', 'owcco..', 'oooo...'],
    },
  },
  // 白百合と朝日の灯り。金の縁に、髪の桃色と衣の裏地の緑。顔絵の代わりに stand.png を使う。
  enhancer_ceres: {
    tone: 'gold', accent: 'rose', mark: 'lily', star: [9, 4], eyes: [74, 72],
    kit: {
      metal: { bright: '#FFFCF0', light: '#F9E2B4', mid: '#D9AE67', dark: '#966344', deep: '#523542' },
      gem: GEM.gold, second: { shine: '#FFFEF8', light: '#FFE6DB', body: '#F5B4AF', deep: '#A15569' },
      night: ['#35564F', '#142330'], face: '#41615B',
      ribbon: { light: '#E49A9A', body: '#AE5866', deep: '#75384F' }, vessel: 'lily', ink: '#9FE6AE',
      corner: ['...o...', 'o.owo.o', 'ooowooo', 'oAwlwAo', '.oAlAo.', '..oco..', '...o...'],
    },
  },
  // 森の緑と、古い真鍮。
  tactician_yuno: {
    tone: 'leaf', accent: 'amber', mark: 'leaf', star: [6, 2], eyes: [62, 52],
    kit: {
      metal: { bright: '#FBF6D6', light: '#D3C48C', mid: '#978B58', dark: '#5E5A38', deep: '#333722' },
      gem: GEM.leaf, second: GEM.amber, night: ['#1D5A3A', '#0A2119'], face: '#23683F',
      ribbon: { light: '#A5794A', body: '#7A5230', deep: '#4B301F' }, vessel: 'leaf', ink: '#2FAE62',
      corner: ['....ooo', '..oowlo', '.owllco', '.olwcco', 'olwccdo', 'olccdo.', 'ooooo..'],
    },
  },
  // 赤と黒の菱形。金の輪。
  tactician_theo: {
    tone: 'gold', accent: 'ruby', mark: 'diamond', star: [4, 1], eyes: [52, 45], cropped: true,
    kit: {
      metal: { bright: '#FFFBE0', light: '#FFD868', mid: '#DE9A30', dark: '#96591E', deep: '#532E18' },
      gem: GEM.gold, second: GEM.ruby, night: ['#5C1236', '#170820'], face: '#8E1C40',
      ribbon: { light: '#4A3560', body: '#2F2146', deep: '#1B1230' }, vessel: 'harlequin', ink: '#FFC83A',
      corner: ['...o...', '..owo..', '.owAAo.', 'owlAABo', '.oAAco.', '..odo..', '...o...'],
    },
  },
  // 革と真鍮の道具箱。薬瓶の緑。
  tactician_arle: {
    tone: 'poison', accent: 'crystal', mark: 'bubble', star: [3, 1], eyes: [71, 41],
    kit: {
      metal: { bright: '#FFF6D2', light: '#EFCB78', mid: '#BE8E42', dark: '#7D5628', deep: '#442D18' },
      gem: GEM.lime, second: GEM.crystal, night: ['#5B3F1E', '#1E140D'], face: '#75501F',
      ribbon: { light: '#F2B544', body: '#C07E28', deep: '#7D4A1C' }, vessel: 'flask', ink: '#A4DB3C',
      corner: ['.ooooo.', '..owo..', '..olo..', '.owlco.', 'owAAcdo', 'oAABBdo', '.ooooo.'],
    },
  },
}

/**
 * 敵向けの姿: 黒い石に深紅の縁、とげの輪の器（旧 UI の、敵の行動を見ている間の飾りと同じ色合い）。
 * 行動確認で、敵と、味方にした敵（サモンカードで呼んだ敵）の画面を見ている間だけ着せる（battle/takeover.ts の deskLookOf）。主人公の表（themeOf）には入れない。
 */
export const FOE: HeroTheme = {
  id: 'foe', tone: 'ruby', accent: 'violet', mark: 'bat', star: [5, 2], eyes: [70, 50],
  kit: {
    metal: { bright: '#FFD2D2', light: '#E2A0AA', mid: '#96405A', dark: '#561A34', deep: '#260A1A' },
    gem: { shine: '#FFE9E4', light: '#FF8E84', body: '#E32B44', deep: '#7C0F2E' },
    second: { shine: '#F4D6DC', light: '#6E4658', body: '#341828', deep: '#180914' }, aim: GEM.ash,
    night: ['#3C0C1E', '#0C0308'], face: '#5C1228',
    ribbon: { light: '#C7304A', body: '#8C1832', deep: '#4F0C22' }, vessel: 'thorn', ink: '#E32B44',
    corner: ['o.....o', 'oo...oo', 'olo.olo', 'olcocdo', '.olcdo.', '..odo..', '...o...'],
  },
}

const themes = new Map<string, HeroTheme>(Object.entries(HEROES).map(([id, theme]) => [id, { id, ...theme }]))

export const themeOf = (characterId: string | null | undefined): HeroTheme => (characterId && themes.get(characterId)) || BASE
export const HERO_THEMES: readonly HeroTheme[] = [...themes.values()]
