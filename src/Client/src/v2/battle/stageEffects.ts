// src/Client/src/v2/battle/stageEffects.ts
// 「拍」をドットの演出に直す: 斬撃・結界・回復の光・炎・泡・魔法陣。どこへ何を打つかだけを決め、打つのは fx/pixelFx.ts。
// 主人公の技は、その人の色と印（ui/heroThemes.ts）で打つ。大きな技や着弾は、同時に世界の景色も照らす・揺らす（world）。
// 打つ所は 3 枚に分ける: 床の輪・光の柱・昇る印は体の後ろ（顔を隠さない）、斬撃と着弾は体の手前（体力・予告・状態は、さらに手前に残る）。
import { GLOW } from '../fx/glow'
import type { PixelFx, Point } from '../fx/pixelFx'
import type { Tone } from '../fx/plot'
import type { HeroTheme } from '../ui/heroThemes'
import { LIGHTS, world } from '../world/world'
import { hasClone } from './clone'
import type { LiveBeat, StageFx } from './director'
import { chargeSign, drainSign, splashSign, traitSign, trapSign, type Scene } from './heroSigns'
import { bodyOf, feetOf, landingOf, type Place } from './places'
import { findActor, type BeatHit, type Change, type FloatTone } from './playback'

/** behind = 体の後ろ、near = 体の手前（体力・予告・状態より奥）、front = 操作の道具より手前。 */
export type Layers = { behind: PixelFx; near: PixelFx; front: PixelFx }

type Deps = {
  layers: () => Layers | null
  placeOf: (actorId: string) => Place | undefined
  motion: 'full' | 'reduced' | 'off'
  /** 戦場を揺らす（px）。設定で止めている時は何もしない関数を渡す。 */
  shake: (px: number) => void
  /** その人の色と印（書かなければ、操作している主人公）。 */
  theme: (actorId?: string) => HeroTheme
  /** 操作している主人公か（操作の道具を光らせるのは、この人の技だけ）。 */
  mine: (actorId: string) => boolean
  /** 上の帯のレリックを起こして、その場所を返す。 */
  wake: (relicId: string) => Point | null
  /** 操作の道具（ゲージ・奥義のボタン・エナジーの器）の場所。 */
  hud: Scene['hud']
}

/** 攻撃の一太刀。味方の太刀は主人公の色、敵の太刀は紅玉。連撃は向きを変えながら重ねる。 */
function strike(fx: PixelFx, beat: LiveBeat, hit: BeatHit, place: Place, caster: Place | undefined, tone: Tone) {
  const center = bodyOf(place)
  const facing = caster && caster.x > place.x ? -1 : 1
  const half = Math.max(78, place.bodyWidth * 0.85)
  const turn = (beat.strike ?? 0) % 2 === 0 ? 1 : -1
  guard(fx, beat, hit, place, center, facing)
  if (hit.damage <= 0) return
  fx.slash(
    { x: center.x - facing * half, y: center.y - turn * half * 0.76 },
    { x: center.x + facing * half * 1.1, y: center.y + turn * half * 0.62 },
    { tone, width: beat.heavy ? 46 : 32, bend: 0.26 * facing * turn, life: beat.heavy ? 380 : 300 },
  )
  fx.hit(center, { tone: 'gold', size: beat.heavy ? 104 : 64, arms: beat.heavy ? 8 : 4, life: beat.heavy ? 320 : 230 })
  fx.sparks(center, { tone, count: beat.heavy ? 26 : 13, angle: facing > 0 ? -0.35 : Math.PI + 0.35, spread: 1.9, speed: beat.heavy ? 460 : 320 })
  world.flash(center, GLOW[tone], { power: beat.heavy ? 1.8 : 0.9, life: beat.heavy ? 560 : 320, r: beat.heavy ? 260 : 170 })
  if (!beat.heavy) return
  fx.slash(
    { x: center.x + facing * half * 0.85, y: center.y - turn * half * 0.85 },
    { x: center.x - facing * half * 0.8, y: center.y + turn * half * 0.75 },
    { tone, width: 30, bend: -0.24 * facing * turn, life: 340, delay: 70 },
  )
  fx.shards(center, { tone, count: 14, size: 6, speed: 360, spreadX: place.bodyWidth * 0.3, spreadY: 40 })
  fx.bloom(center, { tone: 'gold', radius: Math.max(110, place.bodyWidth), life: 300 })
}

/** 盾で受けた分の結界。 */
function guard(fx: PixelFx, beat: LiveBeat, hit: BeatHit, place: Place, center: Point, facing: number) {
  if (hit.blocked <= 0) return
  const shield = { x: center.x - facing * (place.bodyWidth / 2 + 8), y: center.y }
  if (hit.just) {
    justGuard(fx, shield, facing, beat.heavy === true)
    return
  }
  fx.shield(shield, { tone: 'crystal', radius: beat.heavy ? 88 : 72, broken: hit.damage > 0 })
  if (hit.damage <= 0) fx.sparks(shield, { tone: 'silver', count: 10, angle: facing > 0 ? Math.PI : 0, spread: 1.8, speed: 260 })
  world.flash(shield, LIGHTS.crystal, { power: 0.7, life: 300, r: 130 })
}

/**
 * ジャストガード: 金の結界が張られ、刃を弾いた所から十字の光と火花が散り、立った光の輪が体のまわりへ広がる。
 * ふつうに防いだ時（青い結界だけ）と、色・大きさ・輪の向きで見分ける。味方でも敵でも同じ。画面は揺らさない。
 * 閃光を止めている時は、網目の光（bloom）が出ず、輪と火花だけになる（fx/pixelFx.ts の bright）。
 */
function justGuard(fx: PixelFx, shield: Point, facing: number, heavy: boolean) {
  fx.bloom(shield, { tone: 'gold', radius: heavy ? 150 : 128, life: 260 })
  fx.shield(shield, { tone: 'gold', radius: heavy ? 104 : 90 })
  fx.hit(shield, { tone: 'silver', size: heavy ? 150 : 128, arms: 4, life: 220 })
  fx.hit(shield, { tone: 'gold', size: 96, arms: 8, life: 320 })
  fx.ring(shield, { tone: 'silver', from: 18, radius: 104, flat: 1, thick: 5, life: 300 })
  fx.ring(shield, { tone: 'gold', from: 14, radius: 156, flat: 1, thick: 4, life: 440, delay: 60 })
  fx.sparks(shield, { tone: 'gold', count: 26, angle: facing > 0 ? Math.PI : 0, spread: 2.4, speed: 420, size: 3, life: 620 })
  fx.shards(shield, { tone: 'crystal', count: 8, size: 4, speed: 260 })
  world.flash(shield, LIGHTS.gold, { power: 1.8, life: 520, r: 260 })
}

/** ジャストガードした人の足元: 金と銀の輪と、体の後ろから舞う光の粒（顔と体力は隠さない）。だれが決めたかが分かる。 */
function justGuardFeet(fx: PixelFx, place: Place) {
  const wide = Math.max(96, place.bodyWidth)
  fx.ring(feetOf(place), { tone: 'gold', from: 30, radius: wide * 1.3, thick: 5, life: 520 })
  fx.ring(feetOf(place), { tone: 'silver', from: 20, radius: wide * 0.95, thick: 3, life: 560, delay: 90 })
  fx.marks(bodyOf(place), { mark: 'twinkle', tone: 'gold', count: 10, spreadX: wide * 0.8, spreadY: 56, travel: -64, life: 720, scale: 2 })
}

/**
 * 残光の一閃: 相手を突き抜けた後に、長い光の筋が残り、ひと呼吸おいて弾ける。
 * 2 撃目は向こう側から斬り返すので、筋が交差する。
 */
function echoStrike(fx: PixelFx, beat: LiveBeat, hit: BeatHit, place: Place, caster: Place | undefined) {
  const center = bodyOf(place)
  const facing = caster && caster.x > place.x ? -1 : 1
  const back = (beat.strike ?? 0) % 2 === 1
  const way = back ? -facing : facing
  const tilt = back ? 34 : -34
  guard(fx, beat, hit, place, center, facing)
  const from = { x: center.x - way * 250, y: center.y - tilt }
  const to = { x: center.x + way * 270, y: center.y + tilt }
  fx.slash(from, to, { tone: 'azure', width: 30, bend: 0.05 * way, life: 460 })
  fx.slash(from, to, { tone: 'silver', width: 12, bend: 0.03 * way, life: 540, delay: 30 })
  // 斬られた筋に沿って、光の粒がこぼれる。
  for (let i = 0; i < 5; i++) {
    const u = i / 4
    fx.sparks({ x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u }, { tone: 'azure', count: 4, speed: 110, gravity: 180, life: 560, delay: 60 + i * 24 })
  }
  world.flash(center, GLOW.azure, { power: 1.5, life: 420, r: 300 })
  if (hit.damage <= 0) return
  // 遅れて弾ける。
  fx.hit(center, { tone: 'azure', size: beat.heavy ? 132 : 104, arms: 8, life: 300, delay: 120 })
  fx.bloom(center, { tone: 'azure', radius: Math.max(120, place.bodyWidth * 1.1), life: 340, delay: 130 })
  fx.shards(center, { tone: 'crystal', count: beat.heavy ? 18 : 11, size: 5, speed: 340, spreadX: place.bodyWidth * 0.3, spreadY: 36, delay: 130 })
}

/** 分身の一太刀（セラの残光）: すぐ左から、青い三日月が相手を包むように走り、ひと呼吸おいて弾ける。連撃は、上下に返す。 */
function cloneStrike(fx: PixelFx, beat: LiveBeat, hit: BeatHit, place: Place) {
  const center = bodyOf(place)
  const turn = (beat.strike ?? 0) % 2 === 0 ? 1 : -1
  const half = Math.max(84, place.bodyWidth * 0.9)
  guard(fx, beat, hit, place, center, 1)
  const from = { x: center.x - half * 0.9, y: center.y - turn * half * 0.86 }
  const to = { x: center.x + half * 0.95, y: center.y + turn * half * 0.6 }
  fx.slash(from, to, { tone: 'azure', width: beat.heavy ? 46 : 34, bend: 0.4 * turn, life: 400 })
  fx.slash(from, to, { tone: 'silver', width: 12, bend: 0.44 * turn, life: 460, delay: 24 })
  world.flash(center, GLOW.azure, { power: beat.heavy ? 1.7 : 1.1, life: 420, r: 240 })
  if (hit.damage <= 0) return
  fx.hit(center, { tone: 'azure', size: beat.heavy ? 124 : 88, arms: 8, life: 280, delay: 90 })
  fx.sparks(center, { tone: 'azure', count: beat.heavy ? 24 : 14, angle: -0.35, spread: 1.9, speed: 360, life: 560, delay: 90 })
  fx.shards(center, { tone: 'crystal', count: beat.heavy ? 16 : 9, size: 5, speed: 320, spreadX: place.bodyWidth * 0.3, spreadY: 36, delay: 100 })
}

/** 効果ごとの描き方。体の後ろに出す物は、体の幅より外へはみ出す大きさにする。 */
const TONES: Readonly<Partial<Record<FloatTone, (layers: Layers, place: Place) => void>>> = {
  heal: ({ behind }, place) => {
    behind.ring(feetOf(place), { tone: 'leaf', radius: 92 })
    behind.pillar(feetOf(place), { tone: 'leaf', width: Math.max(120, place.bodyWidth * 1.4), height: place.ground - place.headY + 70, life: 560 })
    behind.marks({ x: place.bodyX, y: place.centerY + 30 }, { mark: 'plus', tone: 'leaf', count: 12, spreadX: place.bodyWidth * 0.8, spreadY: 46, scale: 2 })
    world.flash(bodyOf(place), LIGHTS.leaf, { power: 0.9, life: 620, r: 170 })
  },
  buff: ({ behind }, place) => {
    behind.ring(feetOf(place), { tone: 'gold', radius: 84 })
    behind.marks({ x: place.bodyX, y: place.centerY + 44 }, { mark: 'up', tone: 'gold', count: 10, spreadX: place.bodyWidth * 0.78, spreadY: 34, travel: -120, scale: 2 })
    world.flash(bodyOf(place), LIGHTS.gold, { power: 0.6, life: 480, r: 130 })
  },
  debuff: ({ behind }, place) => {
    behind.marks({ x: place.headX, y: place.headY + 6 }, { mark: 'down', tone: 'violet', count: 10, spreadX: place.bodyWidth * 0.78, spreadY: 22, travel: 104, scale: 2 })
    behind.ring(feetOf(place), { tone: 'violet', from: 92, radius: 24, life: 520 })
    world.flash(bodyOf(place), LIGHTS.violet, { power: 0.6, life: 480, r: 130 })
  },
  block: ({ behind }, place) => behind.shield(bodyOf(place), { tone: 'crystal', radius: Math.max(104, place.bodyWidth * 0.96), life: 480 }),
  poison: ({ near }, place) => {
    near.bubbles(bodyOf(place), { tone: 'poison', count: 13, spreadX: place.bodyWidth * 0.45 })
    world.flash(bodyOf(place), LIGHTS.leaf, { power: 0.5, life: 420, r: 120 })
  },
  burn: ({ near }, place) => {
    near.flames(feetOf(place), { tone: 'fire', count: 30, spreadX: place.bodyWidth * 0.5, height: 128, size: 15 })
    world.flash(bodyOf(place), LIGHTS.fire, { power: 1.1, life: 620, r: 190 })
  },
  attack: ({ behind }, place) => behind.marks({ x: place.bodyX, y: place.centerY + 40 }, { mark: 'mote', tone: 'ruby', count: 11, spreadX: place.bodyWidth * 0.74, spreadY: 24, travel: -108, life: 480, scale: 2 }),
  trait: ({ behind }, place) => {
    behind.ring(feetOf(place), { tone: 'silver', radius: 78 })
    behind.marks(bodyOf(place), { mark: 'twinkle', tone: 'gold', count: 7, spreadX: place.bodyWidth * 0.8, spreadY: 52, travel: -30, scale: 2 })
  },
}

/** 蓄電: 体の輪郭のあたりに、短い稲妻が 2、3 本走る。数字（HP の棒の右の端）へも 1 本。顔は隠さない。 */
function crackle({ near }: Layers, place: Place, spent: boolean) {
  const body = bodyOf(place)
  const half = place.bodyWidth * 0.46
  const tall = Math.max(30, (place.ground - place.headY) * 0.42)
  if (!spent) {
    for (const [side, delay] of [[-1, 0], [1, 50]] as const) {
      near.bolt({ x: body.x + side * half, y: body.y - tall * 0.5 }, { x: body.x + side * half * 0.62, y: body.y + tall }, { sway: 9, branches: 1, life: 190, delay })
    }
    near.sparks({ x: body.x, y: body.y + 10 }, { tone: 'teal', count: 6, speed: 150, gravity: 160, size: 2, life: 320, spreadX: half })
    return
  }
  // 放電: 体から外へ、稲妻が抜ける。
  for (const side of [-1, 1]) near.bolt({ x: body.x + side * half * 0.4, y: body.y }, { x: body.x + side * (half + 40), y: body.y - tall * 0.4 }, { sway: 10, branches: 2, life: 210 })
}

/** 落雷: 空から足元まで、1 本の太い稲妻。画面は揺らさない。まわりが明るくなるのは、閃光の設定が「あり」の時だけ（world.flash の中で決まる）。 */
function thunderbolt({ near, behind }: Layers, place: Place) {
  const feet = feetOf(place)
  const top = { x: place.bodyX + (place.bodyX % 2 ? 26 : -26), y: 40 }
  near.bolt(top, feet, { thick: 3, sway: 20, branches: 3, life: 300 })
  behind.ring(feet, { tone: 'teal', from: 14, radius: Math.max(80, place.bodyWidth * 0.8), life: 360 })
  near.sparks(feet, { tone: 'teal', count: 14, angle: -Math.PI / 2, spread: 2.2, speed: 280, gravity: 520, size: 3, life: 480 })
  world.flash(bodyOf(place), GLOW.teal, { power: 1.1, life: 380, r: 200 })
}

/** 位相が替わった瞬間。静 = 水面の輪が足元へ縮み、まわりの滴が体へ集まる。動 = 炎が噴き上がり、輪が外へ広がる。この後は、足元の気配（fx/Aura）が残る。 */
function shiftPhase(fx: PixelFx, place: Place, phase: Extract<Change, { kind: 'phase' }>['phase']) {
  const feet = feetOf(place)
  if (phase === 'none') {
    fx.ring(feet, { tone: 'silver', from: 60, radius: 26, life: 360, thick: 2 })
    return
  }
  const wide = Math.max(96, place.bodyWidth * 0.9)
  if (phase === 'calm') {
    const body = bodyOf(place)
    for (let i = 0; i < 3; i++) fx.ring(feet, { tone: 'azure', from: wide * (2 - i * 0.2), radius: 26 + i * 6, flat: 0.27, thick: 4 - i, life: 600, delay: i * 120 })
    for (let i = 0; i < 10; i++) {
      const turn = i / 10 * Math.PI * 2 + 0.3
      fx.stream({ x: body.x + Math.cos(turn) * wide * 1.8, y: body.y + Math.sin(turn) * 116 }, body, { mark: i % 2 ? 'mote' : 'drop', tone: 'azure', count: 3, arc: 0, life: 560, delay: i % 3 * 70 })
    }
    fx.pillar(feet, { tone: 'azure', width: place.bodyWidth * 0.9, height: 260, life: 420, delay: 380 })
    world.flash(body, GLOW.azure, { power: 1.3, life: 760, r: 260 })
    return
  }
  fx.flames(feet, { tone: 'scarlet', count: 44, spreadX: wide * 0.62, height: 210, size: 19, life: 760 })
  fx.ring(feet, { tone: 'scarlet', from: 18, radius: wide * 1.5, flat: 0.27, thick: 4, life: 420 })
  fx.sparks({ x: place.bodyX, y: place.ground - 40 }, { tone: 'scarlet', count: 24, angle: -Math.PI / 2, spread: 1.7, speed: 420, gravity: 260, size: 2, life: 820, spreadX: wide * 0.5 })
  world.flash(bodyOf(place), GLOW.scarlet, { power: 1.6, life: 760, r: 280 })
}

/** 瓶の中身の色。表に無い品は、味方なら癒しの緑、敵なら毒の色。 */
const POTION_TONE: Readonly<Record<string, Tone>> = {
  fire_potion: 'fire', frenzy_potion: 'scarlet', strength_potion: 'ruby', energy_potion: 'gold', spark_candy: 'gold', mastery_potion: 'gold',
  block_potion: 'azure', barrier_potion: 'crystal', ward_token: 'crystal', resistance_potion: 'amber', reflection_potion: 'silver',
  insight_potion: 'violet', swift_potion: 'teal', revival_potion: 'rose', health_potion: 'rose', poison_potion: 'poison',
  regeneration_potion: 'leaf', quick_leaf: 'leaf',
  arle_spark: 'amber', arle_frost: 'crystal', arle_blaze: 'scarlet', arle_ice: 'azure', arle_star: 'violet',
  arle_flame: 'fire', arle_crystal: 'teal', arle_dawn: 'gold', arle_smoke: 'silver', arle_eclipse: 'wine',
}

/** 強化した品の ID は、末尾に「+」が付く。 */
const potionTone = (itemId: string | undefined): Tone | undefined => POTION_TONE[itemId?.replace(/\+$/, '') ?? '']

/** 投げた瓶が砕ける。 */
function shatter(fx: PixelFx, place: Place, ally: boolean, itemId: string | undefined) {
  const at = bodyOf(place)
  const tone: Tone = potionTone(itemId) ?? (ally ? 'leaf' : 'poison')
  fx.shards(at, { tone: 'crystal', count: 13, size: 4, speed: 290 })
  fx.bubbles(at, { tone, count: 14, spreadX: place.bodyWidth * 0.4 })
  fx.ring(at, { tone, from: 12, radius: 96, flat: 0.7, life: 380 })
  fx.hit(at, { tone, size: 72, arms: 8 })
  fx.sparks(at, { tone, count: 16, speed: 300, gravity: 420, size: 3, life: 620 })
  world.flash(at, GLOW[tone], { power: 1.2, life: 460, r: 190 })
}

/** レリックの光が飛ぶ時間（攻撃の拍では、当たる瞬間に着くように縮む）。 */
const RELIC_FLIGHT = { least: 130, usual: 220 } as const
/** 上の帯の下の端（光は、ここから出て来る）。 */
const HEAD_EDGE = 46

export function createStageFx({ layers: getLayers, placeOf, motion, shake, theme, mine, wake, hud }: Deps): StageFx {
  const sceneOf = (layers: Layers, actorId?: string): Scene => ({ ...layers, theme: theme(actorId), hud: actorId === undefined || mine(actorId) ? hud : () => null })
  const waiting = new Set<number>()
  /** 呼ばれたばかりのキャラは、描き終わるのを待ってから場所を引く。 */
  const whenPlaced = (actorId: string, run: (place: Place) => void) => {
    const place = placeOf(actorId)
    if (place) {
      run(place)
      return
    }
    const timer = window.setTimeout(() => {
      waiting.delete(timer)
      const late = placeOf(actorId)
      if (late) run(late)
    }, 60)
    waiting.add(timer)
  }

  /** 戦技: 足元に陣が開き、少し遅れて光が立ち上る（目元の帯が走った後に、体が動く）。 */
  const tactical = ({ behind, near }: Layers, place: Place, casterId?: string) => {
    const { tone, accent, mark, star } = theme(casterId)
    const feet = feetOf(place)
    const body = bodyOf(place)
    behind.circle(feet, { tone, radius: 168, flat: 0.28, life: 900, spin: 2.2, star })
    behind.pillar(feet, { tone, width: 168, height: 520, life: 520, delay: 220 })
    behind.ring(feet, { tone: 'silver', from: 20, radius: 210, flat: 0.28, thick: 4, life: 420, delay: 220 })
    near.sparks(body, { tone, count: 26, speed: 440, gravity: 300, size: 3, life: 700, delay: 240 })
    behind.marks({ x: body.x, y: body.y + 46 }, { mark, tone: accent, count: 16, spreadX: 112, spreadY: 40, travel: -190, life: 980, delay: 180, scale: 2 })
    world.flash(body, GLOW[tone], { power: 1.7, life: 760, r: 300 })
  }

  return {
    beat(beat, moment, state) {
      const layers = getLayers()
      if (!layers || motion === 'off') return
      const { behind, near: fx } = layers
      const caster = beat.casterId ? placeOf(beat.casterId) : undefined
      if (motion === 'reduced') {
        // 動きを控えめにしている時は、足元の輪だけで「誰に起きたか」を知らせる。
        if (moment === 'start') return
        const touched = new Set([...beat.hits.map(hit => hit.actorId), ...beat.floats.map(float => float.actorId)])
        for (const id of touched) {
          const place = placeOf(id)
          if (!place) continue
          // ジャストガードは、ふつうの当たり（赤い輪）と見分けられるよう、金と銀の二重の輪にする。
          const just = beat.hits.some(hit => hit.actorId === id && hit.just)
          behind.ring(feetOf(place), { tone: beat.kind === 'attack' && !just ? 'ruby' : 'gold', from: 60, radius: 76, life: 420 })
          if (just) behind.ring(feetOf(place), { tone: 'silver', from: 84, radius: 104, life: 420 })
        }
        return
      }
      if (moment === 'start') {
        if (beat.skill === 'tactical' && caster) tactical(layers, caster, beat.casterId)
        if (beat.sprung && caster) trapSign(sceneOf(layers, beat.casterId), caster)
        if (beat.drain) drainSign(sceneOf(layers, beat.casterId), beat.drain.flatMap(id => placeOf(id) ?? []), beat.floats.flatMap(float => placeOf(float.actorId) ?? []), beat.realContactMs)
        return
      }
      if (beat.trait && caster) traitSign(beat.trait, sceneOf(layers, beat.casterId), caster)
      const isAlly = (id: string | undefined) => state.allies.some(actor => actor.instanceId === id)
      if (beat.kind === 'attack') {
        const heroic = findActor(state, beat.casterId)?.definitionId === 'hero'
        const tone: Tone = heroic ? theme(beat.casterId).tone : isAlly(beat.casterId) ? 'crystal' : 'ruby'
        const cloned = beat.echo && beat.casterId !== undefined && hasClone(state, beat.casterId)
        for (const hit of beat.hits) {
          const place = placeOf(hit.actorId)
          if (!place) continue
          if (hit.just) justGuardFeet(behind, place)
          if (cloned) cloneStrike(fx, beat, hit, place)
          else if (beat.echo) echoStrike(fx, beat, hit, place, caster)
          else strike(fx, beat, hit, place, caster, tone)
        }
        if (beat.hits.some(hit => hit.damage > 0)) {
          const heroHurt = beat.hits.some(hit => hit.damage > 0 && findActor(state, hit.actorId)?.definitionId === 'hero')
          shake(beat.heavy ? 12 : heroHurt ? 7 : beat.echo ? 5 : 3)
        }
      }
      if (beat.kind === 'potion' && beat.aimId) {
        const place = placeOf(beat.aimId)
        if (place) shatter(fx, place, isAlly(beat.aimId), beat.itemId)
      }
      // 攻撃の拍のダメージ・盾の数字は、上の一太刀と結界で見せている。
      const shown = new Set<string>()
      for (const float of beat.floats) {
        if (beat.kind === 'attack' && (float.tone === 'damage' || float.tone === 'block' || float.tone === 'guard' || float.tone === 'justGuard')) continue
        if (beat.trait && float.tone === 'trait') continue
        const key = `${float.actorId}:${float.tone}`
        if (shown.has(key)) continue
        shown.add(key)
        const place = placeOf(float.actorId)
        if (!place) continue
        // 毒・炎上が付いた時は、弱体の印ではなく、それが分かる絵にする。
        const named = float.tone === 'debuff' && (float.statusId === 'burn' || float.statusId === 'poison') ? float.statusId : float.tone
        TONES[named]?.(layers, place)
        if (float.tone === 'charge') crackle(layers, place, float.text.startsWith('−'))
        if (float.tone === 'damage' && !beat.thunder) {
          fx.hit(bodyOf(place), { tone: 'ruby', size: 58 })
          fx.sparks(bodyOf(place), { tone: 'ruby', count: 10, speed: 240 })
        }
      }
      if (beat.thunder) {
        for (const hit of beat.hits) {
          const place = placeOf(hit.actorId)
          if (place) thunderbolt(layers, place)
        }
      }
      for (const change of beat.changes) {
        if (change.kind === 'phase') {
          const place = placeOf(change.actorId)
          if (place) shiftPhase(behind, place, change.phase)
        }
        if (change.kind !== 'summon') continue
        whenPlaced(change.actorId, place => {
          behind.circle(feetOf(place), { tone: 'violet', radius: Math.max(96, place.bodyWidth), flat: 0.28, life: 1100, spin: 2.2 })
          behind.pillar(feetOf(place), { tone: 'crystal', width: Math.max(110, place.bodyWidth * 1.2), height: 520, life: 700 })
          world.flash(bodyOf(place), LIGHTS.violet, { power: 1.8, life: 1100, r: 300 })
        })
      }
    },
    /** 奥義を放つ: 名乗りの帯が引いた瞬間に、体の真ん中から光が弾ける。 */
    release(casterId) {
      const layers = getLayers()
      const place = placeOf(casterId)
      if (!layers || !place || motion === 'off') return
      const { behind, near: fx } = layers
      const { tone, accent, mark, star } = theme(casterId)
      const feet = feetOf(place)
      const body = bodyOf(place)
      if (motion === 'reduced') {
        behind.ring(feet, { tone, from: 40, radius: 220, life: 520 })
        world.flash(body, GLOW[tone], { power: 1.4, life: 700, r: 300 })
        return
      }
      fx.bloom(body, { tone: 'silver', radius: 520, life: 340 })
      fx.bloom(body, { tone, radius: 390, life: 620, delay: 60 })
      behind.circle(feet, { tone, radius: 300, flat: 0.28, life: 1500, spin: 2.6, star })
      behind.circle(body, { tone: accent, radius: 190, flat: 1, life: 1100, spin: -3, star })
      behind.pillar(feet, { tone, width: 300, height: 620, life: 860 })
      behind.pillar(feet, { tone: 'silver', width: 180, height: 620, life: 620, delay: 40 })
      behind.ring(feet, { tone: 'silver', from: 30, radius: 760, flat: 0.28, thick: 7, life: 640 })
      behind.ring(feet, { tone, from: 30, radius: 560, flat: 0.28, thick: 6, life: 720, delay: 110 })
      fx.sparks(body, { tone, count: 48, speed: 780, gravity: 380, size: 4, life: 1100 })
      fx.sparks(body, { tone: 'gold', count: 26, speed: 560, gravity: 300, size: 3, life: 1200, delay: 80 })
      behind.marks({ x: body.x, y: body.y + 60 }, { mark, tone: accent, count: 26, spreadX: 260, spreadY: 90, travel: -300, life: 1400, delay: 100, scale: 3 })
      world.flash(body, GLOW[tone], { power: 3.4, life: 1700, r: 640 })
      shake(16)
    },
    /** 働いたレリックが帯の中で跳ね、そこから光が相手へ飛ぶ。顔の前は横切らずに、頭の上で受ける。 */
    relics(relicIds, beat) {
      const from = relicIds.flatMap(id => wake(id) ?? [])
      const fx = getLayers()?.near
      if (!fx || motion !== 'full') return
      const goals = beat.hits.length > 0 ? beat.hits.map(hit => hit.actorId) : beat.floats.length > 0 ? beat.floats.map(float => float.actorId) : [beat.casterId ?? '']
      const life = beat.realContactMs > 0 ? Math.max(RELIC_FLIGHT.least, beat.realContactMs) : RELIC_FLIGHT.usual
      for (const { x } of from) {
        const edge = { x, y: HEAD_EDGE }
        fx.sparks(edge, { tone: 'gold', count: 9, angle: Math.PI / 2, spread: 2.2, speed: 210, gravity: 260, size: 3, life: 460 })
        world.flash(edge, LIGHTS.gold, { power: 0.8, life: 460, r: 130 })
        for (const id of new Set(goals)) {
          const place = placeOf(id)
          if (!place) continue
          const goal = landingOf(edge, place)
          fx.comet(edge, goal, { tone: 'gold', size: 9, arc: 0, life })
          fx.sparks(goal, { tone: 'gold', count: 8, speed: 150, gravity: 120, life: 340, delay: life })
        }
      }
    },
    death(actorIds) {
      const layers = getLayers()
      if (!layers || motion !== 'full') return
      for (const id of actorIds) {
        const place = placeOf(id)
        if (!place) continue
        layers.near.bloom(bodyOf(place), { tone: 'gold', radius: Math.max(120, place.bodyWidth * 1.1), life: 420, delay: 60 })
        layers.behind.ring(feetOf(place), { tone: 'gold', radius: Math.max(120, place.bodyWidth), life: 620, delay: 60 })
        world.flash(bodyOf(place), LIGHTS.gold, { power: 1.7, life: 1000, r: 280 })
      }
    },
    /** 調合できた: 薬瓶の器なら、中の薬液が跳ねる。 */
    mixed() {
      const layers = getLayers()
      if (layers && motion === 'full' && theme().kit.vessel === 'flask') splashSign(sceneOf(layers))
    },
    /** 品を作った: 手元で、できた薬の色の泡が立つ。 */
    brewed(at, definitionIds) {
      const fx = getLayers()?.near
      if (!fx || motion !== 'full') return
      const tones = [...new Set(definitionIds.map(id => potionTone(id) ?? 'gold'))].slice(0, 3)
      tones.forEach((tone, index) => fx.bubbles(at, { tone, count: 6, spreadX: 20, spreadY: 14, rise: 52, life: 640, delay: index * 70 }))
      fx.sparks(at, { tone: tones[0], count: 8, speed: 150, gravity: 220, size: 3, life: 420 })
      world.flash(at, GLOW[tones[0]], { power: 0.7, life: 420, r: 120 })
    },
    /** 作った品が、バックパックの列に着いた: その場所が、薬の色で小さく光る。 */
    stowed(at, definitionId) {
      const fx = getLayers()?.front
      if (!fx || motion !== 'full') return
      const tone = potionTone(definitionId) ?? 'gold'
      fx.ring(at, { tone, from: 6, radius: 26, flat: 1, thick: 3, life: 240 })
      fx.sparks(at, { tone: 'gold', count: 5, speed: 90, gravity: 120, size: 2, life: 300 })
    },
    /** 奥義が使えるようになった: ゲージから奥義のボタンへ、その人の印が走る。 */
    charged() {
      const layers = getLayers()
      if (layers && motion !== 'off') chargeSign(sceneOf(layers), motion === 'reduced')
    },
    burn({ x, y, s }) {
      const fx = getLayers()?.front
      if (!fx || motion !== 'full') return
      fx.marks({ x, y: y + 60 * s }, { mark: 'mote', tone: 'violet', count: 16, spreadX: 52 * s, spreadY: 26 * s, travel: -150 * s, life: 620, scale: 2 })
      world.flash({ x, y }, LIGHTS.violet, { power: 0.7, life: 520, r: 150 })
    },
    stop() {
      waiting.forEach(timer => window.clearTimeout(timer))
      waiting.clear()
      Object.values(getLayers() ?? {}).forEach(engine => engine.clear())
      world.calm()
    },
  }
}
