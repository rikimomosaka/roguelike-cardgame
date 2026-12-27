// src/Client/src/uiSkin.ts
//
// 画面のガワ（UI スキン）を決める。ふだんは新しい画面「ドットファンタジー」（v2）で開く（2026-12-24 に既定にした）。
// 従来の画面（v1）は、URL に ?ui=v1 を付けて開いた時だけ。比べる・戻すための開発者向けの入口で、画面の中からは行けない。
// 選んだ物は保存しない: URL から ?ui=v1 を外せば、必ず新しい画面に戻る（前に保存していた選択 rcg.uiSkin も読まない）。
// 音・背景・会話の確認ページは従来の v1。管理の旧 URL は通常画面へ戻す。
// 切り替えは必ずページを読み直す（v1 の全体の CSS が v2 に混ざらないように）。

export type UiSkin = 'v1' | 'v2'

export const UI_SKIN_PARAM = 'ui'
export const DEFAULT_UI_SKIN: UiSkin = 'v2'

export function parseUiSkin(value: string | null | undefined): UiSkin | null {
  const normalized = value?.trim().toLowerCase()
  if (normalized === 'v1' || normalized === '1' || normalized === 'classic') return 'v1'
  if (normalized === 'v2' || normalized === '2' || normalized === 'pixel') return 'v2'
  return null
}

/** URL から、使うガワを決める。 */
export function resolveUiSkin(search: string): UiSkin {
  const params = new URLSearchParams(search)
  if (['audio', 'scenes', 'dialogue'].includes(params.get('dev') ?? '')) return 'v1'
  return parseUiSkin(params.get(UI_SKIN_PARAM)) ?? DEFAULT_UI_SKIN
}

/** 今のページで使うガワ。 */
export function readUiSkin(): UiSkin {
  return typeof window === 'undefined' ? DEFAULT_UI_SKIN : resolveUiSkin(window.location.search)
}

/** そのガワで開く URL（既定のガワなら、?ui= は付けない）。 */
export function urlForSkin(href: string, skin: UiSkin): string {
  const url = new URL(href)
  if (skin === DEFAULT_UI_SKIN) url.searchParams.delete(UI_SKIN_PARAM)
  else url.searchParams.set(UI_SKIN_PARAM, skin)
  return url.toString()
}

type SkinWindow = Pick<Window, 'location'> & { parent?: Window }

/**
 * 読み直す窓。スマホでは、縦持ちの外枠（PortraitShell）の中で動いているので、外枠のページを返す
 * （外の URL に ?ui= が残っていると、ページを読み直した時に、切り替える前の画面へ戻ってしまう）。
 */
function pageOf(win: SkinWindow): Pick<Window, 'location'> {
  try {
    if (win.parent && win.parent !== win && win.parent.document.querySelector('[data-testid="portrait-shell"]')) return win.parent
  } catch {
    // 別のサイトの枠の中では、外の窓に触れない。
  }
  return win
}

/** ガワを切り替える（URL を変えて読み直す）。 */
export function switchUiSkin(next: UiSkin, win: SkinWindow = window): void {
  const page = pageOf(win)
  page.location.replace(urlForSkin(page.location.href, next))
}
