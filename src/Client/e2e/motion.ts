import type { Page } from '@playwright/test'
import { PRESENTATION_SETTINGS_STORAGE_KEY } from '../src/presentation/presentationSettings'

/**
 * 動きの量は、ゲーム内の設定「モーション量」だけで決まる（2026-12-03〜）。
 * OS の「アニメーション効果オフ」では変わらないので、`page.emulateMedia({ reducedMotion })` では切り替わらない。
 * E2E ではここの 2 つを使う。
 */
export type MotionLevel = 'full' | 'reduced' | 'off'

/**
 * 画面を開く前に呼ぶ。保存済みの設定として読み込まれるので、
 * CSS（html の data-motion）も画面側の処理（演出の長さなど）も、その量で動く。
 */
export async function presetMotionLevel(page: Page, motionLevel: MotionLevel) {
  await page.addInitScript(([storageKey, level]) => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ motionLevel: level }))
    } catch {
      // about:blank など、保存領域の無い文書では何もしない。
    }
  }, [PRESENTATION_SETTINGS_STORAGE_KEY, motionLevel] as const)
}

/**
 * 開いている画面の CSS だけを切り替える（CSS は html の data-motion を見て動きを減らす）。
 * 画面側の処理（演出の長さなど）は変わらないので、CSS の見た目を確かめる時だけ使う。
 * 戻り値は切り替える前の値。確認が済んだら戻すのに使う。
 */
export async function setCssMotionLevel(page: Page, motionLevel: MotionLevel): Promise<MotionLevel> {
  return await page.evaluate(level => {
    const root = document.documentElement
    const previous = root.dataset.motion ?? 'full'
    root.dataset.motion = level
    return previous
  }, motionLevel) as MotionLevel
}
