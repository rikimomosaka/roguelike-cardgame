// src/Client/src/v2/run/seen.ts
// 1 度見せた「開ける・めくる」演出を覚えておく。同じ場面を開き直した時は、結果から見せる（ページを読み込み直したら忘れる）。
const shown = new Set<string>()

export const seenShow = (key: string) => shown.has(key)
export const markShow = (key: string) => { shown.add(key) }
