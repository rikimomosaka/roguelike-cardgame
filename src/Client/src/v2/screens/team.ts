// src/Client/src/v2/screens/team.ts
// チームの並びの入れ替え。並びは先頭から（画面では、右の端が先頭）。純粋関数だけ。

/** 1 人を to 番目（0 = 先頭）へ動かした並び。ほかの人どうしの前後は変わらない。 */
export function moveTo(team: readonly string[], id: string, to: number): readonly string[] {
  const rest = team.filter(member => member !== id)
  return [...rest.slice(0, to), id, ...rest.slice(to)]
}

/** 横の位置 x が、何番目の席か（right = 並びの右の端、pitch = 席と席の間）。空いている席の上は、最後の人の席とみなす。 */
export const seatAt = (x: number, right: number, pitch: number, members: number): number =>
  Math.max(0, Math.min(members - 1, Math.floor((right - x) / pitch)))
