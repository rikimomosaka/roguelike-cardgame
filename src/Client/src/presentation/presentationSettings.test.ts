import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRESENTATION_SETTINGS,
  getEffectiveMotionLevel,
  sanitizePresentationSettings,
} from './presentationSettings'

describe('presentation settings', () => {
  it('sanitizes partial and invalid persisted data field by field', () => {
    expect(sanitizePresentationSettings({
      battleEffects: 'unknown',
      battleTheme: 'unknown',
      motionLevel: 'cinematic',
      screenShake: false,
      flashes: 'yes',
      uiScale: 250,
    })).toEqual({
      ...DEFAULT_PRESENTATION_SETTINGS,
      screenShake: false,
    })
  })

  it('accepts every supported value', () => {
    expect(sanitizePresentationSettings({
      screenFrame: 'classic',
      battleEffects: 'classic',
      artTheme: 'original',
      battleTheme: 'classic',
      motionLevel: 'off',
      screenShake: false,
      flashes: false,
      uiScale: 110,
    })).toEqual({
      screenFrame: 'classic',
      battleEffects: 'classic',
      artTheme: 'original',
      battleTheme: 'classic',
      motionLevel: 'off',
      screenShake: false,
      flashes: false,
      uiScale: 110,
    })
  })

  it('gives the operating-system reduced-motion request priority', () => {
    // OS の設定では変えない。ゲーム内の設定がそのまま使われる（2026-12-03〜）。
    expect(getEffectiveMotionLevel('full', true)).toBe('full')
    expect(getEffectiveMotionLevel('reduced', false)).toBe('reduced')
    expect(getEffectiveMotionLevel('off', true)).toBe('off')
  })
})
