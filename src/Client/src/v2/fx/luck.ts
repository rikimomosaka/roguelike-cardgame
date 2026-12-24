// src/Client/src/v2/fx/luck.ts
// 当たりのよさ（0〜3）と、それに見合う喜び方。宝箱・カードの報酬・レリック・サモンカード・強化が、同じ段階と同じ色を使う。
// 銀 → 水晶 → 紫 → 金 の順によくなる（カードの下の縁に付く、レアリティの宝石と同じ色）。
import type { MotionLevel } from '../../presentation'
import type { KvCue } from '../audio/cues'
import { world } from '../world/world'
import { GLOW } from './glow'
import type { PixelFx, Point } from './pixelFx'
import type { Tone } from './plot'

export type Luck = 0 | 1 | 2 | 3
export const LUCK_TONE = ['silver', 'crystal', 'violet', 'gold'] as const satisfies readonly Tone[]
export const LUCK_CUE = ['reveal0', 'reveal1', 'reveal2', 'reveal3'] as const satisfies readonly KvCue[]
/** 最高の当たりだけに使う、虹の色の並び。 */
export const RAINBOW = ['ruby', 'fire', 'gold', 'leaf', 'crystal', 'violet'] as const satisfies readonly Tone[]

const toLuck = (value: number) => Math.max(0, Math.min(3, Math.trunc(value))) as Luck

/** カードのレアリティ（Core の番号。1 = コモン 〜 4 = レジェンダリー）。それ以外の札は、ふつうの当たり。 */
export const cardLuck = (rarity: number | undefined): Luck => rarity === undefined || rarity > 4 ? 0 : toLuck(rarity - 1)

const RELIC_LUCK: Readonly<Record<string, Luck>> = { rare: 1, epic: 2, legendary: 3 }
export const relicLuck = (rarity: string | undefined): Luck => RELIC_LUCK[rarity?.toLowerCase() ?? ''] ?? 0

type Cheer = {
  motion: MotionLevel
  /** 当たった物の大きさ（半径のつもり。舞台の px）。 */
  size?: number
  /** 色を、よさの段階とは別の物にする（強化は、いつも金）。 */
  tone?: Tone
  /** 後ろの景色も照らす（窓の中の小さな板では、位置が合わないので使わない）。 */
  scenery?: boolean
}

/** 決まった時の光。よい物ほど、輪と火花が増え、星が昇り、最後は虹のかけらが降る。 */
export function cheer(fx: PixelFx | null, at: Point, luck: Luck, { motion, size = 100, tone = LUCK_TONE[luck], scenery = true }: Cheer) {
  if (!fx || motion === 'off') return
  if (motion === 'reduced') {
    fx.ring(at, { tone, from: size * 0.6, radius: size * 1.2, flat: 1, thick: 3, life: 520 })
    return
  }
  for (let i = 0; i <= luck; i++) {
    fx.ring(at, { tone: luck === 3 && i < 3 ? RAINBOW[i * 2] : tone, from: size * 0.4, radius: size * (1.1 + i * 0.36), flat: 1, thick: 3 + luck, life: 460 + i * 90, delay: i * 80 })
  }
  fx.sparks(at, { tone, count: 10 + luck * 16, speed: 240 + luck * 90, gravity: 300, size: luck > 1 ? 3 : 2, spreadX: size * 0.3, spreadY: size * 0.4, life: 620 + luck * 160 })
  if (luck >= 1) fx.hit(at, { tone, size: size * (0.9 + luck * 0.28), arms: luck >= 2 ? 8 : 4, life: 300 + luck * 60 })
  if (luck >= 2) {
    fx.bloom(at, { tone, radius: size * (1 + luck * 0.36), life: 460 })
    fx.marks(at, { mark: 'twinkle', tone, count: 8 + luck * 4, spreadX: size * 0.9, spreadY: size * 0.5, travel: -size * 1.1, life: 1200, scale: 2 })
  }
  if (luck === 3) {
    for (const [i, color] of RAINBOW.entries()) fx.shards(at, { tone: color, count: 8, speed: 460, size: 5, spreadX: size * 0.2, life: 1500, delay: 60 + i * 24 })
  }
  if (!scenery) return
  // よい物は、まわりの景色も、その色に染める。
  world.flash(at, GLOW[tone], { power: 0.8 + luck * 0.9, life: 480 + luck * 320, r: 140 + luck * 150, paint: luck >= 2 ? 0.55 : 0 })
  if (luck >= 2) world.shake(luck * 1.6, 240 + luck * 90)
}
