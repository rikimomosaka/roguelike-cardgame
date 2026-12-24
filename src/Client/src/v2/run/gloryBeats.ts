// src/Client/src/v2/run/gloryBeats.ts
// 層の始まりのレリックを決めてから、上の帯へ飛び立つまでの長さ（光は useRelicGlory.ts。チュートリアルの進行も、これだけ待つ）。
import type { MotionLevel } from '../../presentation'

export const GLORY_MS: Readonly<Record<MotionLevel, number>> = { full: 720, reduced: 260, off: 0 }
