// src/Client/src/v2/lesson/Figure.tsx
// 案内役の姿。初めて名乗る時だけ、舞台の真ん中に大写しで現れる（ドットが集まって、きれいな絵になる）。名乗り終えると崩れて、いつもの窓に替わる。
// 別れの時は、全身がドットに崩れて去る。
// 粗いドットで描くのは、飛んでいるドットだけ。集まり終えた所・まだ崩れていない所は、最初からきれいな絵のまま見せる（SwarmCanvas の smooth）。
import { useState } from 'react'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { standOnGround } from '../world/drift'
import { STANDING, STANDING_FACE, STANDING_FOOT, standingOf } from './faces'
import type { Pose } from './lesson'
import type { Face } from './tutor'

/** 絵を何倍で出すか（大写しでは、顔の高さが舞台の半分になる。体は、舞台の下へはみ出すまで続く）と、舞台に合わせる所。 */
const CLOSE = { size: 1.6, at: STANDING_FACE } as const
const WHOLE = { size: 0.68, at: STANDING_FOOT } as const
/** 集まる・崩れる時の 1 ドットは、絵の何 px か。 */
const GRAIN = 3
const MS = 820

export function Figure({ pose, face }: { pose: Pose; face: Face }) {
  /** 集まり終えた（大写しの絵そのものに替える）。 */
  const [here, setHere] = useState(false)
  /** 崩れる方の絵が、もう描かれた（下に敷いておいた大写しの絵を外す。間に、何も無いこまを挟まない）。 */
  const [crumbling, setCrumbling] = useState(false)
  const src = standingOf(face)
  const { size, at } = pose === 'leave' ? WHOLE : CLOSE
  const corner = { left: -at.x * size, top: -at.y * size }
  const still = pose === 'close' ? here : pose === 'apart' && !crumbling
  return (
    <span className="kv-figure" data-pose={pose} aria-hidden="true">
      <span className="kv-figure__at" ref={standOnGround}>
        {still && <img data-hd="" src={src} alt="" draggable={false} decoding="sync" width={STANDING.width * size} height={STANDING.height * size} style={corner} />}
        {!(pose === 'close' && here) && (
          <SwarmCanvas key={pose} smooth mode={pose === 'close' ? 'gather' : 'scatter'} src={src} size={STANDING.width / GRAIN} tall={STANDING.height / GRAIN}
            ms={MS} dot={size * GRAIN} light={[255, 176, 214]} style={corner}
            onStart={pose === 'close' ? undefined : () => setCrumbling(true)}
            onDone={() => pose === 'close' ? setHere(true) : setCrumbling(true)} />
        )}
      </span>
    </span>
  )
}
