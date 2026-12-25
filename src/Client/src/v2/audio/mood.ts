// src/Client/src/v2/audio/mood.ts
// 曲の様子。戦闘の画面が場面に合わせて変え、鳴らすエンジンがそれを聞いて、曲の鳴り方を変える。
// 曲は止めない（場面が変わっても、旋律は続く）。変わるのは 2 つで、組み合わさる。
//   考えている間         … 太鼓と金管が消え、残りはこもって遠のく（songs.ts の Layers、pixelAudio.ts の HUSH）。考えている間だけ足す音は無い。
//   HP が残り少ない時 … 鼓動と、細かく震える弦が入り、曲が速くなる（pixelAudio.ts の HURRY）。
//                         鼓動の 1 打ごとに、曲が一瞬沈んで戻る（pixelAudio.ts の THROB。スマホのスピーカーでも脈打って聞こえる）。

/** acting = 行動が動いている間（false は、自分の番で考えている間）。danger = HP が残り少ない時。 */
export type Mood = Readonly<{ acting: boolean; danger: boolean }>

/** 全部の楽器が、ふつうの速さで鳴る。戦闘の始めと、戦闘のほかの場面。 */
export const USUAL: Mood = { acting: true, danger: false }

let current = USUAL
const listeners = new Set<(mood: Mood) => void>()

export const moodNow = (): Mood => current

export function setMood(mood: Mood): void {
  if (mood.acting === current.acting && mood.danger === current.danger) return
  current = mood
  for (const listener of [...listeners]) listener(mood)
}

/** 変わった時に呼ぶ。返り値を呼ぶと、聞くのをやめる。 */
export function onMood(listener: (mood: Mood) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
