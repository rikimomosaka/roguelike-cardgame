// src/Client/src/v2/audio/pulse.ts
// 曲の脈。鳴っている曲の強さを聞いて、世界の灯り（焚き火・溶岩・水晶）が曲に合わせて息をするのに使う（world/worldEngine.ts）。
// 音量を掛ける前を聞くので、小さい音で聴いていても灯りの動きは同じ。音が無い時は、いつも 0（灯りはふだんの揺れだけ）。

let ear: (() => number) | null = null

/** 曲の今の大きさを返す物を置く（鳴らすエンジンが、音の出口を作った時に置く。片付けたら null）。 */
export function hearWith(next: (() => number) | null): void {
  ear = next
}

/** 曲の今の大きさ（0 = 無音）。 */
export const loudness = (): number => ear?.() ?? 0

/** 鳴っている曲の名前（songs.ts の SongId）と、その頭からの秒。 */
export type SongTime = { id: string; seconds: number }
let clock: (() => SongTime | null) | null = null

/** 曲の時計を置く（耳と同じく、鳴らすエンジンが置いて、片付ける）。 */
export function timeWith(next: (() => SongTime | null) | null): void {
  clock = next
}

/** 今、曲のどこが聞こえているか。鳴っていない時は null。曲に合わせて動く物（歩いた道の灯り）が使う。 */
export const songTime = (): SongTime | null => clock?.() ?? null

/** 曲がその曲のふだんより強く鳴った所（拍・山場）を、0〜1 で返す。 */
export class Pulse {
  private usual = 0
  private now = 0

  /** level は今の大きさ、step は前に呼んでからの秒。 */
  beat(level: number, step: number): number {
    this.usual += (level - this.usual) * (1 - Math.exp(-step / 1.6))
    const strong = this.usual > 1e-4 ? Math.max(0, Math.min(1, level / this.usual - 0.9)) : 0
    // 強くなる時はすぐ、静まる時はゆっくり（火の動きに合わせる）。
    this.now += (strong - this.now) * (1 - Math.exp(-step * (strong > this.now ? 28 : 5)))
    return this.now
  }
}
