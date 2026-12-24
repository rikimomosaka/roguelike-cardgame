// src/Client/src/v2/lesson/TutorBand.tsx
// 操作を待つ間、出しておく短い案内。違う操作をした時は、案内役がここで一言返す。
// 話す窓（TalkWindow）と同じ形の、半分の大きさ。押すのは下の画面なので、ボタンのほかは押しても素通しする。
import { standingOf } from './faces'
import { Shout } from './Shout'
import type { TutorView } from './tutor'

type Props = {
  ask: NonNullable<TutorView['ask']>
  name: string
  /** 押す所が上の方にある時は、下に出す。 */
  low: boolean
  onRepeat: () => void
  onSkip: () => void
}

export function TutorBand({ ask, name, low, onRepeat, onSkip }: Props) {
  return (
    <aside className="kv-band kv-win kv-win--clear" aria-label="つかさの案内" data-low={low ? 'true' : undefined} data-shout={ask.shout ? 'true' : undefined} data-over={ask.at?.startsWith('.kv-summon') ? 'true' : undefined}>
      <span className="kv-band__face" aria-hidden="true"><img key={ask.key} data-hd="" src={standingOf(ask.face)} alt="" draggable={false} /></span>
      <b className="kv-ribbon kv-band__name" data-tone="gold" aria-hidden="true">{name}</b>
      <p key={ask.key} className="kv-band__text" role="status">{ask.shout ? <Shout text={ask.text} width={720} height={92} /> : ask.text}</p>
      <div className="kv-band__tools">
        {ask.canRepeat && <button type="button" className="kv-btn kv-btn--small" onClick={onRepeat}>聞き直す</button>}
        <button type="button" className="kv-btn kv-btn--small" onClick={onSkip}>とばす</button>
      </div>
    </aside>
  )
}
