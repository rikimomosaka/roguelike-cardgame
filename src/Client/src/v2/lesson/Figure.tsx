// src/Client/src/v2/lesson/Figure.tsx
// 案内役の姿。初めて名乗る時だけ、舞台の真ん中に大写しで現れる（ドットが集まる）。名乗り終えると崩れて、いつもの窓に替わる。
// 別れの時は、全身がドットに崩れて去る。
import { useState } from 'react'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { standOnGround } from '../world/drift'
import { STANDING, STANDING_FACE, STANDING_FOOT, standingOf } from './faces'
import type { Pose } from './lesson'
import type { Face } from './tutor'

/** 1 ドットを舞台の何 px で出すか（大写しでは、顔の高さが舞台の半分になる）と、舞台に合わせる所。 */
const CLOSE = { dot: 5, at: STANDING_FACE } as const
const WHOLE = { dot: 2, at: STANDING_FOOT } as const
const MS = 820

export function Figure({ pose, face }: { pose: Pose; face: Face }) {
  const [here, setHere] = useState(false)
  const src = standingOf(face)
  const { dot, at } = pose === 'leave' ? WHOLE : CLOSE
  const corner = { left: -at.x * dot, top: -at.y * dot }
  return (
    <span className="kv-figure" data-pose={pose} aria-hidden="true">
      <span className="kv-figure__at" ref={standOnGround}>
        {here && pose === 'close'
          ? <img src={src} alt="" draggable={false} width={STANDING.width * dot} height={STANDING.height * dot} style={corner} />
          : (
            <SwarmCanvas key={pose} mode={pose === 'close' ? 'gather' : 'scatter'} src={src} size={STANDING.width} tall={STANDING.height}
              ms={MS} dot={dot} light={[255, 176, 214]} style={corner} onDone={() => setHere(true)} />
          )}
      </span>
    </span>
  )
}
