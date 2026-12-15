export const PRESENTATION_SETTINGS_STORAGE_KEY = 'roguelike-cardgame.presentation.v1'

export type ArtTheme = 'character' | 'original'
export type MotionLevel = 'full' | 'reduced' | 'off'
export type BattleTheme = 'gilded' | 'night' | 'classic'
export type UiScale = 90 | 100 | 110

export type PresentationSettings = {
  screenFrame: 'gilded' | 'classic'
  battleEffects: 'rich' | 'classic'
  artTheme: ArtTheme
  battleTheme: BattleTheme
  motionLevel: MotionLevel
  screenShake: boolean
  flashes: boolean
  uiScale: UiScale
}

export const DEFAULT_PRESENTATION_SETTINGS: PresentationSettings = {
  screenFrame: 'gilded',
  battleEffects: 'rich',
  artTheme: 'character',
  battleTheme: 'gilded',
  motionLevel: 'full',
  screenShake: true,
  flashes: true,
  uiScale: 100,
}

const motionLevels: readonly MotionLevel[] = ['full', 'reduced', 'off']
const uiScales: readonly UiScale[] = [90, 100, 110]

export function sanitizePresentationSettings(value: unknown): PresentationSettings {
  if (value === null || typeof value !== 'object') {
    return { ...DEFAULT_PRESENTATION_SETTINGS }
  }

  const candidate = value as Partial<PresentationSettings>
  return {
    // 旧版は初回にも 'astral' を自動保存していた。旧既定値は金縁へ移し、星環を選び直すと night を保存する。
    screenFrame: candidate.screenFrame === 'classic' ? 'classic' : DEFAULT_PRESENTATION_SETTINGS.screenFrame,
    battleEffects: candidate.battleEffects === 'classic' ? 'classic' : DEFAULT_PRESENTATION_SETTINGS.battleEffects,
    artTheme: candidate.artTheme === 'original' ? 'original' : DEFAULT_PRESENTATION_SETTINGS.artTheme,
    battleTheme: candidate.battleTheme === 'classic' || candidate.battleTheme === 'night'
      ? candidate.battleTheme : DEFAULT_PRESENTATION_SETTINGS.battleTheme,
    motionLevel: motionLevels.includes(candidate.motionLevel as MotionLevel)
      ? candidate.motionLevel as MotionLevel
      : DEFAULT_PRESENTATION_SETTINGS.motionLevel,
    screenShake: typeof candidate.screenShake === 'boolean'
      ? candidate.screenShake
      : DEFAULT_PRESENTATION_SETTINGS.screenShake,
    flashes: typeof candidate.flashes === 'boolean'
      ? candidate.flashes
      : DEFAULT_PRESENTATION_SETTINGS.flashes,
    uiScale: uiScales.includes(candidate.uiScale as UiScale)
      ? candidate.uiScale as UiScale
      : DEFAULT_PRESENTATION_SETTINGS.uiScale,
  }
}

/**
 * 実際に使うモーション量。ゲーム内の設定（標準・軽減・停止）だけで決める（2026-12-03〜）。
 * 以前は OS の「アニメーション効果オフ」で常に軽減になり、マップの脈動・キャラの待機などが止まって見えていた。
 * OS の設定は、設定画面での案内にだけ使う（systemReducedMotion）。
 */
export function getEffectiveMotionLevel(
  requested: MotionLevel,
  // 呼び出し側の形を変えないために受け取るだけ（上の説明のとおり、量の決定には使わない）。
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _systemReducedMotion: boolean,
): MotionLevel {
  return requested
}
