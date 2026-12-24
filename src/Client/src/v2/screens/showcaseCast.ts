// src/Client/src/v2/screens/showcaseCast.ts
// 実演（Showcase.tsx）に出る主人公の、立つ場所と見せ場 2 つ。場所の絵は 1 人に 1 枚（world/heroPlaces.ts）。
// 名前と説明はキャラクターのデータから出す。まだゲームに出ていない人だけ、ここに名乗り（guest）を書く。
import type { CharacterCatalog } from '../../api/catalog'
import type { CharacterCatalogEntryDto } from '../../api/types'
import type { KvCue } from '../audio/cues'
import type { PixelFx, Point } from '../fx/pixelFx'
import type { PlaceId } from '../world/places'
import { LIGHTS } from '../world/world'
import type { Rgb } from '../world/worldEngine'

export type Board = {
  /** 主人公の手前と、後ろに描く筆。 */
  front: PixelFx
  back: PixelFx
  /** 足元から、向いている方へ forward・上へ up の点（舞台の px）。 */
  at: (forward: number, up: number) => Point
  /** 向いている方（1 = 右、-1 = 左）。弧の曲がる向きに掛ける。 */
  side: number
}

export type Feat = {
  motion: 'attack' | 'skill' | 'cast' | 'guard'
  /** 動き始めてから、技が出るまで（ms）。 */
  hit: number
  cue: KvCue
  light: Rgb
  shake?: number
  draw: (board: Board) => void
}

/** 名前・クラス・説明。 */
export type Herald = Pick<CharacterCatalogEntryDto, 'name' | 'characterClass' | 'description'>

export type Performer = {
  id: string
  place: PlaceId
  /** まだゲームに出ていない主人公の名乗り（データに入ったら、データの物を使う）。 */
  guest?: Herald
  /** 立つ所（舞台の幅に対する割合）。 */
  x: number
  /** 足元の高さ（舞台の下からの px）。 */
  foot: number
  mirrored?: boolean
  /** 光の来る向きと色。 */
  rim: { from: -1 | 1; color: string }
  /** 現れる時・消える時の光。 */
  light: Rgb
  feats: readonly [Feat, Feat]
}

/** 地面が奥まである絵で、足を置く高さ。手前にしか地面の無い絵では、帯のすぐ上まで下げる。 */
const GROUND = 188
const strike = { motion: 'attack', hit: 230 } as const
const finish = { motion: 'skill', hit: 320 } as const
const chant = { motion: 'cast', hit: 160 } as const

/**
 * 実演に出る人。選べる主人公だけで、準備中・非表示の人は出さない。まだゲームに出ていない人は、名乗りを持っている人だけ出す。
 * キャラクターのデータが届くまで（届かない時も）は、誰を選べるか分からないので、名乗りを持っている人だけにする。
 */
export const castOf = (catalog: CharacterCatalog | null): readonly Performer[] =>
  CAST.filter(({ id, guest }) => guest || (catalog?.[id] && !catalog[id].hidden && catalog[id].playable !== false))

export const CAST: readonly Performer[] = [
  {
    id: 'default', place: 'hero:default', x: 0.35, foot: GROUND, rim: { from: 1, color: 'rgba(255, 112, 120, 0.9)' }, light: LIGHTS.blood,
    feats: [
      { ...strike, cue: 'hit', light: LIGHTS.blood, draw: ({ front, at, side }) => front.slash(at(10, 300), at(310, 50), { tone: 'ruby', width: 50, bend: 0.3 * side, life: 400 }) },
      {
        ...finish, cue: 'hitHeavy', light: LIGHTS.blood,
        // 斬った軌跡が、少し遅れてもう一度走る（残光）。
        draw: ({ front, at, side }) => {
          for (const [tone, wait] of [['ruby', 0], ['silver', 640]] as const) {
            front.slash(at(-20, 90), at(330, 260), { tone, width: 46, bend: -0.28 * side, life: 400, delay: wait })
            front.slash(at(30, 320), at(310, 30), { tone, width: 54, bend: 0.3 * side, life: 400, delay: wait + 130 })
          }
          front.marks(at(170, 150), { mark: 'twinkle', tone: 'gold', count: 9, spreadX: 150, spreadY: 100, travel: -30, life: 900, delay: 760 })
        },
      },
    ],
  },
  {
    id: 'striker_shion', place: 'hero:striker_shion', x: 0.42, foot: GROUND, rim: { from: 1, color: 'rgba(255, 238, 206, 0.95)' }, light: LIGHTS.frost,
    feats: [
      {
        motion: 'guard', hit: 200, cue: 'block', light: LIGHTS.frost,
        draw: ({ front, back, at }) => {
          front.shield(at(10, 140), { radius: 150, life: 900 })
          for (const wait of [0, 240, 480]) back.ring(at(0, 0), { from: 40, radius: 330, flat: 0.24, life: 1000, delay: wait })
        },
      },
      {
        ...strike, cue: 'hitHeavy', light: LIGHTS.fire, shake: 3,
        draw: ({ front, back, at }) => {
          const end = at(190, 160)
          front.hit(at(100, 185), { tone: 'fire', size: 90 })
          front.hit(at(140, 110), { tone: 'fire', size: 100, delay: 110 })
          front.hit(end, { tone: 'fire', size: 160, arms: 8, life: 360, delay: 230 })
          front.sparks(end, { tone: 'fire', count: 28, speed: 440, delay: 240 })
          back.ring(end, { tone: 'fire', radius: 190, flat: 1, thick: 5, life: 520, delay: 240 })
          back.ring(at(0, 0), { tone: 'fire', from: 40, radius: 330, flat: 0.24, life: 900, delay: 240 })
        },
      },
    ],
  },
  {
    id: 'striker_cain', place: 'hero:striker_cain', x: 0.36, foot: 160, rim: { from: 1, color: 'rgba(255, 96, 118, 0.9)' }, light: LIGHTS.violet,
    feats: [
      { ...strike, cue: 'hit', light: LIGHTS.violet, draw: ({ front, at, side }) => front.slash(at(-70, 330), at(370, 90), { tone: 'violet', width: 72, bend: 0.42 * side, life: 460 }) },
      {
        ...finish, cue: 'hitHeavy', light: LIGHTS.blood, shake: 4,
        draw: ({ front, at, side }) => {
          front.slash(at(-130, 200), at(410, 190), { tone: 'ruby', width: 90, bend: 0.5 * side, life: 520 })
          front.shards(at(200, 160), { tone: 'violet', count: 24, spreadX: 100, spreadY: 60, delay: 160 })
        },
      },
    ],
  },
  {
    id: 'guardian_mireille', place: 'hero:guardian_mireille', x: 0.62, foot: GROUND, mirrored: true, rim: { from: 1, color: 'rgba(232, 242, 255, 0.95)' }, light: LIGHTS.crystal,
    feats: [
      {
        motion: 'guard', hit: 180, cue: 'block', light: LIGHTS.crystal,
        draw: ({ front, back, at }) => {
          front.shield(at(40, 145), { radius: 170, life: 1000 })
          back.ring(at(0, 0), { radius: 260, flat: 0.28, life: 900 })
        },
      },
      {
        ...strike, cue: 'hitHeavy', light: LIGHTS.gold, shake: 4,
        draw: ({ front, at, side }) => {
          front.slash(at(20, 280), at(280, 50), { tone: 'silver', width: 46, bend: 0.28 * side, life: 380 })
          front.hit(at(180, 140), { size: 160, arms: 8, life: 360, delay: 120 })
          front.shards(at(180, 140), { count: 26, spreadX: 40, spreadY: 40, delay: 120 })
        },
      },
    ],
  },
  {
    id: 'guardian_sylvie', place: 'hero:guardian_sylvie', x: 0.38, foot: 172, rim: { from: 1, color: 'rgba(150, 240, 236, 0.95)' }, light: LIGHTS.crystal,
    feats: [
      {
        motion: 'guard', hit: 160, cue: 'blocked', light: LIGHTS.gold,
        // 続けざまに受け流す。
        draw: ({ front, at }) => {
          for (const [forward, up, wait] of [[60, 200, 0], [95, 110, 180], [60, 165, 360]]) {
            front.shield(at(forward, up), { tone: 'silver', radius: 84, life: 440, delay: wait })
            front.sparks(at(forward + 50, up), { count: 14, speed: 340, delay: wait + 60 })
          }
        },
      },
      {
        ...strike, cue: 'hit', light: LIGHTS.gold,
        draw: ({ front, at, side }) => {
          front.slash(at(10, 270), at(260, 110), { tone: 'gold', width: 34, bend: 0.28 * side, life: 320 })
          front.slash(at(10, 80), at(270, 200), { tone: 'gold', width: 34, bend: -0.28 * side, life: 320, delay: 130 })
          front.slash(at(40, 300), at(280, 50), { tone: 'silver', width: 44, bend: 0.3 * side, life: 380, delay: 260 })
        },
      },
    ],
  },
  {
    id: 'guardian_baldo', place: 'hero:guardian_baldo', x: 0.35, foot: GROUND, rim: { from: -1, color: 'rgba(255, 210, 130, 0.95)' }, light: LIGHTS.fire,
    feats: [
      {
        ...chant, cue: 'buff', light: LIGHTS.fire,
        draw: ({ front, back, at }) => {
          back.flames(at(0, -4), { count: 150, spreadX: 120, height: 330, size: 36, life: 1700 })
          front.marks(at(0, 80), { mark: 'up', tone: 'ruby', count: 7, spreadX: 120, travel: -180, life: 1300, delay: 160 })
        },
      },
      {
        ...strike, cue: 'hitHeavy', light: LIGHTS.fire, shake: 6,
        draw: ({ front, back, at }) => {
          const fist = at(160, 145)
          front.hit(fist, { tone: 'fire', size: 200, arms: 8, life: 420 })
          front.sparks(fist, { tone: 'fire', count: 36, speed: 560, life: 720 })
          back.ring(fist, { tone: 'fire', radius: 240, flat: 1, thick: 6, life: 560 })
        },
      },
    ],
  },
  {
    id: 'tactician_yuno', place: 'hero:tactician_yuno', x: 0.42, foot: GROUND, rim: { from: 1, color: 'rgba(255, 226, 160, 0.95)' }, light: LIGHTS.leaf,
    feats: [
      {
        ...chant, cue: 'seal', light: LIGHTS.leaf,
        draw: ({ front, back, at }) => {
          back.circle(at(0, -6), { tone: 'leaf', radius: 210, flat: 0.24, life: 2000 })
          front.marks(at(0, 20), { mark: 'mote', count: 18, spreadX: 170, travel: -230, life: 1700 })
        },
      },
      {
        ...strike, cue: 'skill', light: LIGHTS.leaf,
        draw: ({ front, at }) => [0, 1, 2, 3, 4].forEach(i => {
          const end = at(330 - Math.abs(i - 2) * 24, 40 + i * 62)
          const tone = i % 2 ? 'crystal' : 'leaf'
          front.comet(at(30, 160), end, { tone, arc: 70 - i * 35, life: 380, delay: i * 90 })
          front.hit(end, { tone, size: 70, life: 300, delay: 360 + i * 90 })
        }),
      },
    ],
  },
  {
    id: 'tactician_theo', place: 'hero:tactician_theo', x: 0.5, foot: GROUND, rim: { from: 1, color: 'rgba(255, 224, 150, 0.95)' }, light: LIGHTS.gold,
    feats: [
      {
        ...chant, cue: 'reveal1', light: LIGHTS.gold,
        // つながった輪（連環）。
        draw: ({ back, at }) => ([['gold', -190, 150], ['ruby', -65, 210], ['crystal', 65, 150], ['leaf', 190, 210]] as const).forEach(([tone, forward, up], i) => {
          back.ring(at(forward, up), { tone, from: 60, radius: 108, flat: 1, thick: 7, life: 1500, delay: i * 130 })
        }),
      },
      {
        ...strike, cue: 'reveal2', light: LIGHTS.white,
        draw: ({ front, at }) => (['ruby', 'gold', 'leaf', 'crystal', 'violet'] as const).forEach((tone, i) => {
          const end = at((i - 2) * 170, 330 - Math.abs(i - 2) * 50)
          front.comet(at(0, 190), end, { tone, arc: -70, life: 520, delay: i * 80 })
          front.hit(end, { tone, size: 84, arms: 8, life: 420, delay: 500 + i * 80 })
          front.sparks(end, { tone, count: 16, speed: 230, life: 760, delay: 500 + i * 80 })
        }),
      },
    ],
  },
  {
    id: 'tactician_arle', place: 'hero:tactician_arle', x: 0.33, foot: GROUND, rim: { from: 1, color: 'rgba(255, 228, 148, 0.95)' }, light: LIGHTS.fire,
    feats: [
      {
        ...chant, cue: 'heal', light: LIGHTS.gold,
        // 火花と霜花の試薬。
        draw: ({ front, back, at }) => {
          front.sparks(at(-70, 190), { tone: 'fire', count: 22, speed: 210, life: 800 })
          front.sparks(at(90, 190), { tone: 'crystal', count: 22, speed: 210, life: 800, delay: 180 })
          back.bubbles(at(10, 90), { tone: 'leaf', count: 24, spreadX: 130, rise: 230, life: 1700, delay: 300 })
        },
      },
      {
        motion: 'skill', hit: 160, cue: 'upgrade', light: LIGHTS.leaf,
        // 2 つが頭の上で 1 つになる。
        draw: ({ front, back, at }) => {
          const above = at(20, 300)
          front.comet(at(-110, 40), above, { tone: 'fire', arc: 40, size: 12, life: 460 })
          front.comet(at(150, 40), above, { tone: 'crystal', arc: 40, size: 12, life: 460 })
          front.hit(above, { tone: 'leaf', size: 130, arms: 8, life: 420, delay: 430 })
          front.shards(above, { tone: 'leaf', count: 20, delay: 430 })
          back.bloom(above, { tone: 'leaf', radius: 220, life: 800, delay: 430 })
          front.marks(at(10, 150), { mark: 'plus', count: 12, spreadX: 140, spreadY: 60, travel: -110, life: 1300, delay: 520 })
        },
      },
    ],
  },
  {
    id: 'enhancer_lyra', place: 'hero:enhancer_lyra', x: 0.35, foot: 158, rim: { from: 1, color: 'rgba(226, 208, 255, 0.95)' }, light: LIGHTS.violet,
    feats: [
      {
        ...chant, cue: 'buff', light: LIGHTS.violet,
        // ひろがる音の輪。
        draw: ({ front, back, at }) => {
          for (const i of [0, 1, 2, 3]) back.ring(at(10, 150), { tone: i % 2 ? 'gold' : 'violet', from: 20, radius: 300, flat: 1, thick: 6, life: 1200, delay: i * 200 })
          front.marks(at(10, 170), { mark: 'twinkle', tone: 'gold', count: 12, spreadX: 190, spreadY: 100, travel: -60, life: 1600 })
        },
      },
      {
        motion: 'skill', hit: 200, cue: 'heal', light: LIGHTS.gold,
        draw: ({ front, back, at }) => {
          back.pillar(at(0, -6), { tone: 'gold', width: 300, height: 540, life: 1400 })
          back.ring(at(0, 0), { tone: 'gold', radius: 260, flat: 0.26, thick: 5, life: 900 })
          front.marks(at(0, 60), { mark: 'plus', count: 14, spreadX: 140, travel: -230, life: 1500, delay: 160 })
        },
      },
    ],
  },
  {
    id: 'enhancer_ceres', place: 'hero:enhancer_ceres', x: 0.4, foot: GROUND, rim: { from: 1, color: 'rgba(255, 222, 178, 0.95)' }, light: LIGHTS.gold,
    guest: {
      name: '癒光聖女セレス', characterClass: 'Enhancer',
      description: '白百合と朝日の飾りをまとう聖女。胸に抱いた灯りで、傷ついた味方を照らして癒やす。',
    },
    feats: [
      {
        ...chant, cue: 'heal', light: LIGHTS.gold,
        // 胸の灯りが広がり、足元から癒やしの印が昇る。
        draw: ({ front, back, at }) => {
          back.bloom(at(30, 120), { tone: 'gold', radius: 260, life: 1000 })
          for (const wait of [0, 240, 480]) back.ring(at(0, 0), { tone: 'gold', from: 40, radius: 320, flat: 0.24, life: 1000, delay: wait })
          front.marks(at(0, 60), { mark: 'plus', count: 16, spreadX: 170, travel: -230, life: 1500, delay: 160 })
        },
      },
      {
        motion: 'guard', hit: 200, cue: 'buff', light: LIGHTS.leaf,
        // 光の幕で包む。
        draw: ({ front, back, at }) => {
          back.pillar(at(0, -6), { tone: 'leaf', width: 280, height: 520, life: 1400 })
          front.shield(at(20, 145), { tone: 'gold', radius: 165, life: 1100 })
          front.marks(at(0, 140), { mark: 'twinkle', tone: 'gold', count: 14, spreadX: 180, spreadY: 100, travel: -60, life: 1500, delay: 120 })
        },
      },
    ],
  },
  {
    id: 'enhancer_lilith', place: 'hero:enhancer_lilith', x: 0.22, foot: 178, rim: { from: 1, color: 'rgba(214, 160, 255, 0.95)' }, light: LIGHTS.violet,
    feats: [
      {
        ...chant, cue: 'debuff', light: LIGHTS.blood,
        // 離れた所から、力を吸い寄せる。
        draw: ({ front, at }) => [40, 250, 110, 320, 180, 60, 290].forEach((up, i) => {
          const tone = i % 2 ? 'violet' : 'ruby'
          front.comet(at(420 - (i % 3) * 50, up), at(20, 160), { tone, arc: (i % 3 - 1) * 60, size: 12, life: 640, delay: i * 90 })
          front.hit(at(20, 160), { tone, size: 44, delay: 600 + i * 90 })
        }),
      },
      {
        motion: 'skill', hit: 200, cue: 'skill', light: LIGHTS.violet,
        draw: ({ front, back, at }) => {
          back.circle(at(0, -6), { tone: 'violet', radius: 240, flat: 0.24, spin: -1.8, life: 1900 })
          back.flames(at(0, -4), { tone: 'violet', count: 140, spreadX: 130, height: 320, size: 32, life: 1700 })
          front.marks(at(0, 40), { mark: 'mote', tone: 'ruby', count: 16, spreadX: 170, travel: -240, life: 1500, delay: 120 })
        },
      },
    ],
  },
]
