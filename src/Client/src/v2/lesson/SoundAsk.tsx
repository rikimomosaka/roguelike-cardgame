// src/Client/src/v2/lesson/SoundAsk.tsx
// 初めての人に、チュートリアルの誘いの前に出す「音の設定」の窓。
// 音は最初オフ（audio/soundSwitch.ts）なので、何もしないとチュートリアルの間ずっと無音になる。ここで鳴らすかを選び、大きさも合わせてもらう。
// 行は設定の画面と同じ物（ui/SoundRows.tsx）で、保存先も同じ（鳴らすかは端末ごと、音量はアカウントごと）。
// オンにすると、メニューの曲がその場で鳴り始めるので、聴きながら大きさを合わせられる。
import { useAudio } from '../../audio'
import { Sheet } from '../ui/kv'
import { SoundRows } from '../ui/SoundRows'

export function SoundAsk({ onDone }: { onDone: () => void }) {
  const { flushSettings } = useAudio()
  return (
    <Sheet title="音の設定" modal className="kv-soundask">
      <p className="kv-soundask__lead">このゲームには、曲と効果音があります。最初は鳴らない設定です。鳴らす時は「オン」を押して、大きさを合わせてください。</p>
      <div className="kv-soundask__rows"><SoundRows /></div>
      <p className="kv-settings__note">後からでも、メニューの「設定」で変えられます。</p>
      <div className="kv-sheet__foot">
        <button type="button" className="kv-btn kv-btn--key" onClick={() => { void flushSettings(); onDone() }}>決定</button>
      </div>
    </Sheet>
  )
}
