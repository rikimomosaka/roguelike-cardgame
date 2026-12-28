// src/Client/src/buildStamp.ts
// 版の印（例 `12-28 a1b2c3d`）。ビルドの時に vite.config.ts が埋め込む（作り方は ../buildStamp.ts）。
// 友達から「画面が変」と聞いた時に、どの版の話かが分かるように、表紙・旅の途中のメニュー・画面が落ちた時の画面に出す。
// Vitest は vite.config.ts を読まないので、埋め込みが無い時は「不明」になる。
declare const __RCG_BUILD_STAMP__: string | undefined

export const BUILD_STAMP: string =
  typeof __RCG_BUILD_STAMP__ === 'string' && __RCG_BUILD_STAMP__ !== '' ? __RCG_BUILD_STAMP__ : '不明'

/** 画面に出す時の書き方（例「版 12-28 a1b2c3d」）。 */
export const BUILD_STAMP_LABEL = `版 ${BUILD_STAMP}`
