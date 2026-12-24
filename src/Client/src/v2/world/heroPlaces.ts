// src/Client/src/v2/world/heroPlaces.ts
// 紹介の画面（screens/Showcase.tsx）に出る、主人公ごとの場所。絵は 1 人に 1 枚で、ほかの画面には使わない（/assets/v2/showcase/<ID>.png、480×320）。
// 立つ所は、名前と説明の帯（舞台の下 150px）のすぐ上に、絵の地面が来るように focus で決める（だれがどこに立つかは screens/showcaseCast.ts）。
import type { Place } from './places'

const DUSK = [0.2, 0.2, 0.42] as const
const HAZE = [0.36, 0.42, 0.56] as const

export const HERO_PLACES: Readonly<Record<string, Omit<Place, 'art'>>> = {
  /** 夕焼けの峠道。赤い光の跡が、砦へ続く。 */
  default: { focus: [0.5, 0.6], vanish: [0.74, 0.46], air: 'dust', light: 1.1, noFire: true, mist: { top: 96, bottom: 160, color: DUSK, power: 0.5 } },
  /** 湖のほとりの、石の円舞台。 */
  striker_shion: {
    focus: [0.5, 0.6], vanish: [0.4, 0.5], air: 'dust', noFire: true, water: { left: 78, top: 150, right: 236, bottom: 188, sway: 1 },
    mist: { top: 80, bottom: 180, color: HAZE, power: 0.35 },
  },
  /** 赤い霧に沈む廃都と、切れた鎖。 */
  striker_cain: { focus: [0.5, 1], vanish: [0.4, 0.5], air: 'dust', light: 1.14, noFire: true, mist: { top: 130, bottom: 262, color: [0.44, 0.08, 0.16], power: 0.5 } },
  /** 王都の城門。 */
  guardian_mireille: { focus: [0.5, 0.7], vanish: [0.42, 0.52], air: 'dust', noFire: true },
  /** 月の出た港町の、屋根の上。 */
  guardian_sylvie: {
    focus: [0.5, 0.7], vanish: [0.62, 0.42], air: 'dust', light: 1.1, water: { left: 150, top: 116, right: 350, bottom: 178, sway: 1 },
    mist: { top: 110, bottom: 220, color: [0.12, 0.36, 0.42], power: 0.45 },
  },
  /** 西日の射す闘技場。 */
  guardian_baldo: { focus: [0.5, 0.6], vanish: [0.6, 0.5], air: 'dust', noFire: true, shaft: { x: 60, y: -20, turn: -48, spread: 26, color: [1, 0.72, 0.36], power: 0.35 } },
  /** 谷を見下ろす、軍議の天幕。 */
  tactician_yuno: { focus: [0.5, 0.6], vanish: [0.42, 0.45], air: 'dust', mist: { top: 90, bottom: 200, color: HAZE, power: 0.4 } },
  /** 開演前の芝居小屋。 */
  tactician_theo: { focus: [0.5, 0.8], vanish: [0.5, 0.62], air: 'dust', light: 1.08, shaft: { x: 392, y: -10, turn: 27, spread: 14, color: [1, 0.8, 0.44], power: 0.5 } },
  /** 森の道に停めた、旅の薬売りの車。 */
  tactician_arle: { focus: [0.5, 0.6], vanish: [0.36, 0.5], air: 'dust', noFire: true },
  /** 藤の咲く湖と、大きな竪琴。 */
  enhancer_lyra: {
    focus: [0.5, 1], vanish: [0.42, 0.5], air: 'firefly', noFire: true, water: { left: 60, top: 176, right: 340, bottom: 246, sway: 1.3 },
    mist: { top: 120, bottom: 200, color: DUSK, power: 0.4 },
  },
  /** 白百合と薔薇の回廊に、朝日が射す。 */
  enhancer_ceres: { focus: [0.5, 0.6], vanish: [0.4, 0.5], air: 'dust', noFire: true, shaft: { x: 330, y: -10, turn: 14, spread: 34, color: [1, 0.72, 0.56], power: 0.35 } },
  /** 水に沈んだ聖堂と、魂の火。 */
  enhancer_lilith: { focus: [0.5, 1], vanish: [0.55, 0.5], air: 'spore', light: 1.12, noFire: true, water: { left: 20, top: 186, right: 460, bottom: 250, sway: 1.2 } },
}
