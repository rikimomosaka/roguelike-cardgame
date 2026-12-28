// src/Client/src/v2/lesson/useSpokenVoice.ts
// 案内役が話している台詞の声を鳴らす。話す窓（TalkWindow）の行と、案内の帯（TutorBand）で返す一言の、両方に使う。
// - 台詞が出たら、その声を鳴らす（番号との対応は voiceLines.ts。対応の無い台詞は、声なし）。
// - 次の台詞が出たら、前の声は止まる（声のない台詞でも止める）。画面を離れた時も止める。
// - 同じ台詞を描き直しても、鳴らし直さない（key が替わった時だけ鳴らす。「聞き直す」では key が替わるので、もう一度鳴る）。
// - 台詞が引っこんで操作を待っている間は、止めない（言い終わる前に次へ進んでも、説明を最後まで聞ける）。
// - 鳴らしたら、次に話す台詞の声を 1 件だけ先に読んでおく（voiceAhead.ts。次の台詞で、声が遅れないように）。
// 鳴らすかどうか（音のスイッチ・全体と声の音量）は、音のエンジンが決める。ここは頼むだけで、結果を待たない。
import { useEffect } from 'react'
import { hushVoice, readyVoice, sayVoice } from '../audio/voice'
import { voiceAfter } from './voiceAhead'
import { voiceSrc } from './voiceLines'

/** 話している台詞。key = 台詞ごとに替わる番号、voice = 声のステップ ID。 */
export type Spoken = { key: number | string; voice?: string | null }

export function useSpokenVoice(spoken: Spoken | null): void {
  const key = spoken?.key ?? null
  const step = spoken?.voice ?? null
  useEffect(() => {
    if (key === null) return
    const src = voiceSrc(step)
    if (src) void sayVoice(src)
    else hushVoice()
    const next = voiceSrc(voiceAfter(step))
    if (next) readyVoice(next)
  }, [key, step])
  useEffect(() => () => hushVoice(), [])
}
