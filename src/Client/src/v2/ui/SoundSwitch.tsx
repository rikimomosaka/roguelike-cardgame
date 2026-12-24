// src/Client/src/v2/ui/SoundSwitch.tsx
// 音のオン・オフ（v1 と同じ保存先。端末ごと）。オフの間は音のための物を何も作らない（エンジンの決まり）。
import { setSoundEnabled, useSoundEnabled } from '../../audio/soundSwitch'

export function SoundSwitch({ className = 'kv-soundswitch' }: { className?: string }) {
  const enabled = useSoundEnabled()
  return (
    <div className={className}>
      <div className="kv-toggle" role="group" aria-label="音">
        <button type="button" aria-pressed={enabled} onClick={() => setSoundEnabled(true)}>音 オン</button>
        <button type="button" aria-pressed={!enabled} onClick={() => setSoundEnabled(false)}>オフ</button>
      </div>
    </div>
  )
}
