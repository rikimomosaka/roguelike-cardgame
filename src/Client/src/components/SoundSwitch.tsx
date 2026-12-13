import { setSoundEnabled, useSoundEnabled } from '../audio/soundSwitch'
import './SoundSwitch.css'

export function SoundSwitch() {
  const enabled = useSoundEnabled()
  return (
    <button
      type="button"
      className="sound-switch"
      data-audio-ui="off"
      aria-label="音の再生"
      aria-pressed={enabled}
      onClick={() => setSoundEnabled(!enabled)}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 9h4l5-5v16l-5-5H3Z" />
        <path d={enabled ? 'M15 8q4 4 0 8M18 5q7 7 0 14' : 'm16 9 6 6m0-6-6 6'} />
      </svg>
      音 {enabled ? 'オン' : 'オフ'}
    </button>
  )
}
