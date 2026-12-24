// src/Client/src/v2/battle/heroSigns.ts
// 主人公ごとの反応: 特性が働いた時・HP を吸い取った時・伏策が発動した時・調合できた時・奥義が使えるようになった時。
// きっかけは、受け取った記録（特性の ID と HP の増減）と、画面に出ているゲージだけ。カードの ID では決めない。
// 表に無い特性と、これから足す主人公は、その人の印と差し色（ui/heroThemes.ts）で出る。
import { GLOW } from '../fx/glow'
import type { Point } from '../fx/pixelFx'
import type { HeroTheme } from '../ui/heroThemes'
import type { StageRect } from '../ui/stageRect'
import { world } from '../world/world'
import { keepAt } from './keeps'
import { bodyOf, feetOf, type Place } from './places'
import type { Layers } from './stageEffects'

export type HudPart = 'gauge' | 'ultimate' | 'vessel'
/** 操作の道具の場所（舞台の座標）と、それを光らせる関数。 */
export type HudSpot = StageRect & { glow: () => void }

export type Scene = Layers & {
  theme: HeroTheme
  hud: (part: HudPart) => HudSpot | null
}

const middle = ({ left, top, width, height }: StageRect): Point => ({ x: left + width / 2, y: top + height / 2 })

/** エナジーの器の薬液が跳ねて、口から泡が上がる（薬瓶の器）。 */
export function splashSign({ front, theme: { tone }, hud }: Scene) {
  const vessel = hud('vessel')
  if (!vessel) return
  const mouth = { x: vessel.left + vessel.width / 2, y: vessel.top + vessel.height * 0.2 }
  vessel.glow()
  front.sparks(mouth, { tone, count: 16, angle: -Math.PI / 2, spread: 1.2, speed: 330, gravity: 900, size: 3, life: 620 })
  front.bubbles({ x: mouth.x, y: mouth.y + 14 }, { tone, count: 10, spreadX: vessel.width * 0.26, spreadY: 8, rise: 84, life: 900 })
  world.flash(mouth, GLOW[tone], { power: 0.9, life: 480, r: 120 })
}

/** 表に無い特性: その人の印が、体の後ろから舞い上がる。 */
function plain({ behind, theme: { mark, accent } }: Scene, place: Place) {
  behind.ring(feetOf(place), { tone: 'silver', radius: 78 })
  behind.marks({ x: place.bodyX, y: place.centerY + 20 }, { mark, tone: accent, count: 8, spreadX: place.bodyWidth * 0.8, spreadY: 44, travel: -60, scale: 2 })
}

const SIGNS: Readonly<Record<string, (scene: Scene, place: Place) => void>> = {
  // セラ: 終撃が覚えた攻撃が、青い光になって、横の印へ入る。
  afterimage_trail({ behind, near }, place) {
    const goal = keepAt(place, 0, 1)
    behind.ring(feetOf(place), { tone: 'azure', from: 104, radius: 30, life: 420 })
    near.stream(bodyOf(place), goal, { mark: 'mote', tone: 'azure', count: 7, arc: -48, life: 300 })
    near.hit(goal, { tone: 'azure', size: 48, life: 260, delay: 250 })
    near.sparks(goal, { tone: 'azure', count: 10, speed: 170, gravity: 200, life: 420, delay: 260 })
    world.flash(bodyOf(place), GLOW.azure, { power: 0.8, life: 420, r: 150 })
  },
  // カイン: カースの鎖が切れて、かけらがゲージへ吸い込まれる。
  severing_scythe({ near, front, theme: { tone, accent, mark }, hud }, place) {
    const at = { x: place.bodyX, y: place.centerY + 10 }
    near.chain(at, { tone: 'silver', half: Math.max(84, place.bodyWidth * 0.8), life: 460 })
    near.sparks(at, { tone: 'gold', count: 10, speed: 300, life: 360, delay: 110 })
    near.shards(at, { tone, count: 9, size: 4, speed: 260, delay: 110 })
    world.flash(at, GLOW[tone], { power: 0.9, life: 420, r: 150 })
    const gauge = hud('gauge')
    if (gauge) front.stream(at, middle(gauge), { mark, tone: accent, count: 6, arc: -60, life: 320, delay: 110 })
  },
  // テオ: ワイルドが効くと、二色の菱形が体のまわりを回る。
  circle_of_applause({ behind, near, theme: { tone, accent, mark } }, place) {
    const at = { x: place.bodyX, y: place.centerY + 18 }
    behind.ring(feetOf(place), { tone, radius: 92 })
    for (const [turn, color] of [tone, accent].entries()) {
      const shape = { mark, tone: color, count: 4, rx: Math.max(88, place.bodyWidth * 0.86), ry: 26, turns: 1.5, life: 860, from: turn * Math.PI / 4 }
      behind.orbit(at, { ...shape, half: 'back' })
      near.orbit(at, { ...shape, half: 'front' })
    }
  },
  // アルル: 道具箱の品が働くと、エナジーの器の薬液が跳ねる。
  travel_medicine_chest(scene, place) {
    plain(scene, place)
    splashSign(scene)
  },
}

/** 特性が働いた時の反応。 */
export const traitSign = (trait: string, scene: Scene, place: Place) => (SIGNS[trait] ?? plain)(scene, place)

/** リリス: 吸い取った光が、HP を減らした相手から、回復する味方へ分かれて飛ぶ。life = 着くまで。 */
export function drainSign({ near, theme: { tone, accent, mark } }: Scene, foes: readonly Place[], pals: readonly Place[], life: number) {
  for (const foe of foes) {
    near.sparks(bodyOf(foe), { tone, count: 9, speed: 170, gravity: 0, life: 260 })
    pals.forEach((pal, i) => near.stream(bodyOf(foe), bodyOf(pal), { mark, tone: i % 2 ? accent : tone, count: 6, arc: -64 - i * 26, life, scale: 3 }))
  }
}

/** 伏策が発動した: 横に伏せてあった札が返る所から、光がこぼれる。 */
export function trapSign({ near, theme: { accent, mark } }: Scene, place: Place) {
  const at = keepAt(place, 0, 1)
  near.hit(at, { tone: 'gold', size: 54, life: 260, delay: 90 })
  near.marks(at, { mark, tone: accent, count: 7, spreadX: 30, spreadY: 12, travel: -70, life: 640, delay: 90 })
}

/** 奥義が使えるようになった: ゲージの左から順に、その人の印が奥義のボタンへ走り、着くとボタンが光る。still = 動きを控えめに。 */
export function chargeSign({ front, theme: { tone, accent, mark }, hud }: Scene, still: boolean) {
  const button = hud('ultimate')
  if (!button) return
  button.glow()
  if (still) return
  const goal = middle(button)
  const gauge = hud('gauge')
  for (let i = 0; gauge && i < 5; i++) {
    front.stream({ x: gauge.left + gauge.width * (i + 0.5) / 5, y: gauge.top + gauge.height / 2 }, goal, { mark, tone: i % 2 ? accent : tone, count: 2, arc: -10, life: 300, delay: i * 44 })
  }
  const landed = 330
  front.ring(goal, { tone: accent, from: 24, radius: button.width * 0.86, flat: 0.34, life: 460, delay: landed })
  front.sparks(goal, { tone, count: 22, speed: 300, gravity: 320, size: 3, life: 620, spreadX: button.width * 0.4, delay: landed })
  front.marks(goal, { mark, tone: accent, count: 9, spreadX: button.width * 0.5, spreadY: 10, travel: -84, life: 860, delay: landed, scale: 2 })
}
