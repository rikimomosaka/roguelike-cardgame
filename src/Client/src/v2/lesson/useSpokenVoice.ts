// src/Client/src/v2/lesson/useSpokenVoice.ts
// 案内役が話している台詞の声を鳴らす。話す窓（TalkWindow）の行と、案内の帯（TutorBand）で返す一言の、両方に使う。
// - 台詞が出たら、その声を鳴らす（番号との対応は voiceLines.ts。対応の無い台詞は、声なし）。
// - 次の台詞が出たら、前の声は止まる（声のない台詞でも止める）。
// - 台詞が引っこんだ（話す窓が閉じた・帯が引っこんだ = null）ら、止める。言い終わっていなくても、窓の無い所で声だけが続かない。
// - 画面を離れた時は、すぐ止めて、読んでいる途中の声もやめる（leaveVoice）。
// - 同じ台詞を描き直しても、鳴らし直さない（key が替わった時だけ鳴らす。「聞き直す」では key が替わるので、もう一度鳴る）。
// - KEEP_VOICE の間は、何もしない（鳴らしも止めもしない）。案内の帯で一言返した後、帯が元の案内の文に戻った時に使う:
//   帯は出たままなので、返した一言は言い終わるまで聞ける（帯が引っこむ・次の台詞が出る・画面を離れると、止まる）。
// - 鳴らしたら、次に話す台詞の声を 1 件だけ先に読んでおく（voiceAhead.ts。次の台詞で、声が遅れないように）。
// 鳴らすかどうか（音のスイッチ・全体と声の音量）は、音のエンジンが決める。ここは頼むだけで、結果を待たない。
import { useEffect } from 'react'
import { hushVoice, leaveVoice, readyVoice, sayVoice } from '../audio/voice'
import { voiceAfter } from './voiceAhead'
import { voiceSrc } from './voiceLines'

/** 話している台詞。key = 台詞ごとに替わる番号、voice = 声のステップ ID。 */
export type Spoken = { key: number | string; voice?: string | null }

/** 今の声を、そのままにする（鳴らしも止めもしない）。 */
export const KEEP_VOICE = 'keep'

export function useSpokenVoice(spoken: Spoken | typeof KEEP_VOICE | null): void {
  const keep = spoken === KEEP_VOICE
  const key = keep ? null : spoken?.key ?? null
  const step = keep ? null : spoken?.voice ?? null
  useEffect(() => {
    if (keep) return
    const src = key === null ? null : voiceSrc(step)
    if (src) void sayVoice(src)
    else hushVoice()
    const next = key === null ? null : voiceSrc(voiceAfter(step))
    if (next) readyVoice(next)
  }, [keep, key, step])
  useEffect(() => () => leaveVoice(), [])
}
