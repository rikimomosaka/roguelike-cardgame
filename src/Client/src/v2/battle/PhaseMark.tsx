// src/Client/src/v2/battle/PhaseMark.tsx
// 位相の形の印（2026-12-30〜）。位相は、色（静 = 青、動 = 赤）のほかに、足元の小さな印の形でも分かるようにする。
// 静 = 丸い波の印（丸の中に、なだらかな波）、動 = とがった炎の印（先が 3 つにとがる）。輪郭そのものが違うので、色が見分けにくくても形で分かる。
// 頭上は予告・状態・字で混むので、足元（影の、体の後ろ側の端）に置く。主人公・呼んだ仲間・敵の、どれにも同じ物を付ける。
import type { CharacterDemo } from '../../screens/BattleScreen'

type PhaseId = NonNullable<CharacterDemo['phase']>

/** 読み上げる名前（色の名前ではなく、位相の名前）。 */
const PHASE_NAME: Readonly<Record<PhaseId, string>> = { calm: '静', motion: '動' }

/** 印の形（16×16 のマス。1 マス = 2px で描く）。外の縁は夜の色で、どの背景の上でも輪郭が見える。 */
function Shape({ phase }: { phase: PhaseId }) {
  if (phase === 'calm') {
    return (
      <>
        <circle cx="8" cy="8" r="7" fill="#4f8dff" stroke="#070a1c" strokeWidth="1.5" />
        <path d="M2.8 8.6 Q5.4 5.4 8 8.6 T13.2 8.6" fill="none" stroke="#e8f1ff" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M4.6 11.4 Q6.3 9.6 8 11.4 T11.4 11.4" fill="none" stroke="#bcd6ff" strokeWidth="1.2" strokeLinecap="round" />
      </>
    )
  }
  return (
    <>
      <path d="M8 0.8 L10.4 5.6 L12.8 3.4 L13.6 9.6 Q13.6 15.2 8 15.2 Q2.4 15.2 2.4 9.6 L3.2 3.4 L5.6 5.6 Z" fill="#ff5146" stroke="#070a1c" strokeWidth="1.5" strokeLinejoin="miter" />
      <path d="M8 6.4 L9.6 9.4 Q11 13.2 8 13.4 Q5 13.2 6.4 9.4 Z" fill="#ffd27a" />
    </>
  )
}

/** 足元の位相の印。phase が無い（位相が無い・解除された）時は出さない。 */
export function PhaseMark({ phase, left }: { phase: CharacterDemo['phase']; left: number }) {
  if (phase !== 'calm' && phase !== 'motion') return null
  return (
    <span className="kv-phasemark" data-phase={phase} role="img" aria-label={`位相: ${PHASE_NAME[phase]}`} style={{ left }}>
      <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" focusable="false"><Shape phase={phase} /></svg>
    </span>
  )
}
