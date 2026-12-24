// src/Client/src/v2/audio/mood.ts
// 曲の様子。戦闘の画面が場面に合わせて変え、鳴らすエンジンがそれを聞いて、楽器ごとの大きさを変える。
// 曲は止めずに、打楽器を引いたり鼓動を足したりする（場面が変わっても、旋律は続く）。

/** calm = 自分の番で考えている間、action = 行動が動いている間、danger = HP が残り少ない時。 */
export type Mood = 'calm' | 'action' | 'danger'

let current: Mood = 'action'
const listeners = new Set<(mood: Mood) => void>()

export const moodNow = (): Mood => current

export function setMood(mood: Mood): void {
  if (mood === current) return
  current = mood
  for (const listener of [...listeners]) listener(mood)
}

/** 変わった時に呼ぶ。返り値を呼ぶと、聞くのをやめる。 */
export function onMood(listener: (mood: Mood) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
