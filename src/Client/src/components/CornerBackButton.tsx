import { Button } from './Button'
import './CornerBackButton.css'

/**
 * 画面右上の簡易な「戻る」ボタン。キャラクター選択画面の右上の「戻る」と同じ形・位置。
 * 実績・設定など、メニューへ戻るボタンが画面の奥にある画面で、どこで戻れるか迷わないように置く。
 * 置く画面の main 要素は position: relative（または absolute / fixed）であること。
 */
export function CornerBackButton({ onBack, disabled = false }: { onBack: () => void; disabled?: boolean }) {
  return (
    <div className="corner-back">
      <Button variant="secondary" onClick={onBack} disabled={disabled}>戻る</Button>
    </div>
  )
}
