// src/Client/src/v2/lesson/TutorBand.tsx
// 操作を待つ間、出しておく短い案内。違う操作をした時は、案内役がここで一言返す。
// 話す窓（TalkWindow）と同じ形の、半分の大きさ。押すのは下の画面なので、ボタンのほかは押しても素通しする。
// 案内役は、顔だけのアイコン（TutorFace）で出す。
import { usePages } from '../ui/usePages'
import { FACE_UP } from './faces'
import { Shout } from './Shout'
import type { TutorView } from './tutor'
import { TutorFace } from './TutorFace'

type Props = {
  ask: NonNullable<TutorView['ask']>
  name: string
  /** 押す所が上の方にある時は、下に出す。 */
  low: boolean
  onRepeat: () => void
  /** 「終了」: チュートリアルそのものをやめるかを聞く。操作を待つ間は、飛ばす話が無いので「スキップ」は置かない。 */
  onQuit: () => void
}

export function TutorBand({ ask, name, low, onRepeat, onQuit }: Props) {
  // 話す窓と同じ測り方で折り返す（語の途中で折らない）。帯はページに分けない。
  const { probeRef, pages } = usePages(ask.text, Infinity)
  return (
    <aside className="kv-band kv-win kv-win--clear" aria-label="つかさの案内" data-low={low ? 'true' : undefined} data-shout={ask.shout ? 'true' : undefined} data-over={ask.at?.startsWith('.kv-summon') ? 'true' : undefined}>
      <TutorFace className="kv-band__face" face={ask.face} crop={FACE_UP} />
      <b className="kv-ribbon kv-band__name" data-tone="gold" aria-hidden="true">{name}</b>
      <p key={ask.key} className="kv-band__text" role="status">{ask.shout ? <Shout text={ask.text} width={720} height={92} /> : pages?.[0].shown ?? ask.text}</p>
      <span ref={probeRef} className="kv-band__probe" aria-hidden="true" />
      <div className="kv-band__tools">
        {ask.canRepeat && <button type="button" className="kv-btn kv-btn--small" onClick={onRepeat}>聞き直す</button>}
        <button type="button" className="kv-btn kv-btn--small" onClick={onQuit}>終了</button>
      </div>
    </aside>
  )
}
