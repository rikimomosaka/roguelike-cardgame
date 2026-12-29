// src/Client/src/v2/battle/TakeoverBar.tsx
// 行動確認の間、戦場の上に出す帯: 誰の画面を見ているか・そのターンの行動の再生（最初から・ひとつ前・再生／停止・ひとつ後）・解除。
// 手順は useTakeover.ts、見た目は styles/check.css の .kv-take。
import { ActorFace, type Face } from './ActorFace'
import { stepName, type DeskLook } from './takeover'
import type { Watch } from './useTakeover'

type Props = {
  watch: Watch
  /** 見ている人の名前（ルームでは、プレイヤーの名前）。 */
  name: string
  /** 見ている人の顔。 */
  face: Face | null
  /** 手元の道具の姿（takeover.ts の deskLookOf）。敵向けの姿の間は、帯の縁と名前を赤にする。 */
  desk: DeskLook['kind']
  /** 敵の、今の手札の枚数（中身は、行動の記録が無いと分からない）。 */
  hiddenHand: number
  onToggle: () => void
  onRestart: () => void
  onBack: () => void
  onForward: () => void
  onRetry: () => void
  onClose: () => void
}

export function TakeoverBar({ watch, name, face, desk, hiddenHand, onToggle, onRestart, onBack, onForward, onRetry, onClose }: Props) {
  const { at, running, steps, status } = watch
  const length = steps.length
  const title = steps[at] && stepName(steps[at])
  return (
    <div className="kv-take kv-thin" role="group" aria-label={`${name}の行動確認`} data-side={watch.side} data-desk={desk} data-kv-sound="off">
      <p className="kv-take__who">{face && <ActorFace face={face} />}<span><b>{name}</b>の画面<small>見るだけ</small><small className="kv-take__turn">TURN {watch.turn}</small></span></p>
      <div className="kv-reelbar" role="group" aria-label={`ターン${watch.turn}の行動の再生 ${at}/${length}`}>
        <button type="button" className="kv-btn kv-btn--small" disabled={at <= 0 && !running} onClick={onRestart}>最初から</button>
        <button type="button" className="kv-btn kv-btn--small" aria-label="ひとつ前" disabled={at <= 0} onClick={onBack}><i data-mark="prev" /></button>
        <button type="button" className="kv-btn kv-btn--small kv-btn--key" disabled={length === 0} onClick={onToggle}>
          <i data-mark={running ? 'pause' : 'play'} />{running ? '一時停止' : '再生'}
        </button>
        <button type="button" className="kv-btn kv-btn--small" aria-label="ひとつ後" disabled={at >= length || running} onClick={onForward}><i data-mark="next" /></button>
      </div>
      <p className="kv-take__now" role="status">
        {status === 'loading' ? '読み込み中…'
          : status === 'lost' ? <>読み込み失敗<button type="button" className="kv-btn kv-btn--small" onClick={onRetry}>もう一度</button></>
            : length === 0 ? <>このターンは行動なし{hiddenHand > 0 && <small>手札 {hiddenHand} 枚（枚数のみ）</small>}</>
              : <><span>行動 <b>{at}/{length}</b></span>{running ? <em>「{title}」</em> : title ? <small>次は「{title}」</small> : <small>再生終了</small>}</>}
      </p>
      <button type="button" className="kv-btn kv-btn--small kv-take__close" onClick={onClose}>解除</button>
    </div>
  )
}
