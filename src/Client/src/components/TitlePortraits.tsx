import { usePresentationSettings } from '../presentation'
import { resolveCharacterPortrait } from '../presentation/playableCharacterVisuals'

// タイトル専用の装飾。選択できるキャラクターや編成とは独立。
export function TitlePortraits() {
  const { settings } = usePresentationSettings()
  if (settings.screenFrame !== 'gilded') return null
  return (
    <div className="title-portraits" aria-hidden="true">
      <svg viewBox="-240 -120 480 240" fill="none" stroke="currentColor">
        <ellipse rx="227" ry="82" />
        <ellipse rx="219" ry="78" strokeDasharray="1 5" />
        <path d="M-232 0H232M-204 0 0-113 204 0 0 113Z" />
        <path fill="currentColor" d="M-240 0l13-6 13 6-13 6zM240 0l-13-6-13 6 13 6zM0 96l8 16-8 8-8-8z" />
      </svg>
      {['default', 'striker_shion', 'striker_cain'].map(id => (
        <div className="title-portraits__leaf" key={id} data-portrait={id}>
          <img src={resolveCharacterPortrait(id)} alt="" draggable={false} />
        </div>
      ))}
    </div>
  )
}
