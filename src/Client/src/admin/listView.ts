// 一覧の見せ方（画像つき／名前だけ）。開いた時は画像つき。
// 文書の編集とは別に持つ（一覧の枠の「切り替え」と「並び」の 2 か所が、同じ値を見る）。同じブラウザで次回も使えるようにする。
import { useSyncExternalStore } from 'react'

export type ListView = 'image' | 'names'

const storageKey='rcg.admin.listView'
let view: ListView = 'image'
try { if(localStorage.getItem(storageKey)==='names') view='names' } catch { /* 保存不可 */ }
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function setListView(next: ListView) {
  view = next
  try { localStorage.setItem(storageKey,next) } catch { /* このページだけ */ }
  listeners.forEach(listener => listener())
}
export const useListView = () => useSyncExternalStore(subscribe, () => view)
