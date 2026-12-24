// src/Client/src/v2/ui/fontGate.ts
// 字（DotGothic16、約 390 kB）が届くまで、窓とボタンを出さない。
// 遅い回線では窓の方が先にできて、字の無い窓だけが何秒も立ってしまうため。
// その間も、景色・主人公・ロゴは先に見えている。隠すのは styles/pixel.css の data-kv-font。

const FONT = "20px 'DotGothic16'"
const SAMPLE = 'あ'
/** 待つのはここまで。これより遅い時は、代わりの字で開く（fonts.css の font-display: block は、3 秒で代わりの字に替わる）。 */
export const FONT_WAIT_MS = 5000

type Fonts = Pick<FontFaceSet, 'check' | 'load'>

export function holdWindowsForFont(
  root: HTMLElement = document.documentElement,
  fonts: Fonts | undefined = document.fonts,
): void {
  if (!fonts || fonts.check(FONT, SAMPLE)) return
  root.dataset.kvFont = 'wait'
  const open = () => {
    window.clearTimeout(timer)
    delete root.dataset.kvFont
  }
  const timer = window.setTimeout(open, FONT_WAIT_MS)
  // 届かなかった時（失敗）も開く。
  fonts.load(FONT, SAMPLE).then(open, open)
}
