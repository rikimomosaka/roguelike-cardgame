// src/Client/src/v2/ui/useKit.ts
// 画面の部品（窓・ボタン・枠・矢印）を、主人公の姿に着せ替える。画面が消えたら、元の姿へ戻す。
import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { BASE, themeOf, type HeroTheme } from './heroThemes'
import { dressKit, warmKits } from './pixelKit'

/** 画面の姿（under）と、その上に、しばらくの間だけ着せている姿（over。行動確認で見ている人の物）。 */
let under: HeroTheme = BASE
let over: HeroTheme | null = null
const show = () => dressKit(over ?? under)

/** 主人公が決まっていない間（null）は、元の姿のまま。返すのは、その主人公の色と印。 */
export function useKit(characterId: string | null | undefined): HeroTheme {
  const theme = themeOf(characterId)
  useLayoutEffect(() => {
    under = theme
    show()
  }, [theme])
  // 次の画面も着せ替える時は、この後すぐにその画面の姿になる（描く前なので、ちらつかない）。
  useLayoutEffect(() => () => {
    under = BASE
    show()
  }, [])
  return theme
}

/**
 * しばらくの間だけ、画面の全部を別の姿にする（行動確認で、見ている人の姿。説明のポップなど、戦闘の外に出る窓も一緒に替わる）。
 * null に戻った時・この画面が消えた時は、useKit が決めた姿へ戻る（どちらが先に消えてもよい）。
 */
export function useKitOver(theme: HeroTheme | null) {
  useLayoutEffect(() => {
    if (!theme) return
    over = theme
    show()
    return () => {
      over = null
      show()
    }
  }, [theme])
}

/** 並んでいる主人公の部品を、手の空いた時に先に打っておく（初めて選んだ時に、待たせない）。 */
export function useKitWarmup(characterIds: readonly string[]) {
  const key = characterIds.join('|')
  useEffect(() => warmKits(key.split('|').filter(Boolean).map(themeOf)), [key])
}

/** 画面の一部だけを、その主人公の姿にする（メニューの「今の旅」）。部品が後から出て来てもよい。 */
export function useKitOn(ref: RefObject<HTMLElement | null>, characterId: string | null | undefined) {
  const theme = themeOf(characterId)
  useLayoutEffect(() => { if (ref.current) dressKit(theme, ref.current) })
}
