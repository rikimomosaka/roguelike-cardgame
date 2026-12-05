// 絵の先読み（2026-12-05〜）。
//
// キャラのモーション（攻撃・被弾など）は、動きごとに別の画像（コマを横に並べた 1 枚）を <img> で出している。
// 初めてその動きをする時に画像を取りに行くと、届くまでの間は何も描かれず、キャラが一瞬消えて見える
// （回線越しに遊ぶ時や、スマホで特に目立つ）。戦闘に出てきた時点でまとめて読み込んでおき、
// 読み込みが済むまでは今出している絵のままにできるよう、済んだかどうかを調べられるようにする。
import { useSyncExternalStore } from 'react'

type Entry = { image: HTMLImageElement; ready: boolean }

// 読み込んだ画像は持ち続ける（ブラウザが展開済みの絵を捨てにくくなり、切り替えた最初のコマが遅れない）。
const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()
let version = 0

function markReady(entry: Entry) {
  if (entry.ready) return
  entry.ready = true
  version += 1
  listeners.forEach(listener => listener())
}

/** 画像を先に読み込んでおく。同じものを何度渡してもよい。 */
export function preloadImages(sources: Iterable<string | null | undefined>): void {
  if (typeof Image === 'undefined') return
  for (const src of sources) {
    if (!src || entries.has(src)) continue
    const image = new Image()
    const entry: Entry = { image, ready: false }
    entries.set(src, entry)
    image.onload = () => {
      // 描く直前の展開で 1 コマ遅れないよう、展開まで済ませてから「済み」にする。
      const decoded = typeof image.decode === 'function' ? image.decode() : Promise.resolve()
      decoded.catch(() => undefined).then(() => markReady(entry))
    }
    // 読み込めなかった画像は「済み」にしない（出す側は今までどおり <img> の onError で扱う）。
    image.src = src
  }
}

/** 先読みが済んでいて、すぐ描けるか。 */
export function isImageReady(src: string | null | undefined): boolean {
  return !!src && entries.get(src)?.ready === true
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** 先読みが 1 枚済むたびに増える番号。これを読んでいる部品は、済んだ時に描き直される。 */
export function useImageReadyVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => 0)
}
