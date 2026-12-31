// src/Client/src/v2/world/vision.ts
// 「帳の塔」の画面（虚飾の廃都）に、今、何がどう映っているか。下地はいつも流れている乱れた映像で、広告（ルージュ）は、その上にはめ込む。
// 決めるのは時間の割りふりだけ（描くのは worldEngine.ts の VISION）。広告がまだ届いていない時も、時々電波が切れた時も、下地が見えるので、黒い画面にはならない。
import type { Mood } from './cityLights'

export type Vision = {
  /** 広告が映っている割合（0 = 下地だけ、1 = 広告。1 の時も、縁と走査線には下地が残る）。 */
  signal: number
  /** 横の帯のずれと、色のずれ（0〜1）。 */
  tear: number
  /** 広告の人の、首から上の寄り（絵のドット。1 ドットだけ）。 */
  lean: number
  lift: number
  /** 広告と、照り返しの明るさ。 */
  power: number
}

/** 広告が届いてから、映り終わるまで（秒）。 */
const TUNE = 1.1
/** 電波の切れる間合い（秒）と、切れている長さ。 */
const DROP = { every: 19, long: 1.3 }
/** 帯がずれる間合いと、その長さ。 */
const TEAR = { every: 6.5, long: 0.45 }

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const fract = (value: number) => value - Math.floor(value)
const roll = (step: number, salt: number) => fract(Math.sin(step * 91.7 + salt * 47.3) * 43758.5453)
/** every 秒に 1 度、long 秒だけ 1 になる山（始まりは、回ごとにずらす）。 */
function burst(time: number, { every, long }: { every: number; long: number }, salt: number): number {
  const step = Math.floor(time / every)
  const at = time - step * every - roll(step, salt) * (every - long)
  return smooth(0, long * 0.25, at) * (1 - smooth(long * 0.7, long, at))
}

/** since = 広告の絵が届いてからの秒（まだ・出さない時は null）。 */
export function visionAt(time: number, since: number | null, mood: Mood): Vision {
  if (since === null) return { signal: 0, tear: 0, lean: 0, lift: 0, power: 1 }
  if (mood === 'still') return { signal: 1, tear: 0, lean: 0, lift: 0, power: 1 }
  const tuned = smooth(0, TUNE, since)
  // 閃光を止めている時は、電波は切れず、帯もずれない（息をするだけ）。
  const lively = mood === 'full' ? 1 : 0
  const lost = lively * burst(time, DROP, 1)
  return {
    signal: tuned * (1 - 0.96 * lost),
    tear: Math.max(lively * burst(time, TEAR, 2), lively * Math.min(1, lost * 1.4), lively * (1 - tuned)),
    // 息をして、ときどき首をかしげる。
    lift: Math.sin(time * 1.35) > 0.1 ? 1 : 0,
    lean: Math.sin(time * 0.62 + 1) > 0.55 ? 1 : 0,
    power: 1 + 0.07 * Math.sin(time * 0.9),
  }
}
