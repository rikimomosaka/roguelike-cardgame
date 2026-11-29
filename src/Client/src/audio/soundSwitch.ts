// 音の全体スイッチ（2026-11-29〜）。BGM・SE の質が仮のため、既定では一切鳴らさない。
// 設定画面の隠し操作（「▸ AUDIO」の見出しを素早く 7 回押す）で出る欄からだけオンにできる。
// 音量バーとは別。オフの間はマスター音量を 0 として扱うので、バーを動かしても鳴らない。
// 端末（ブラウザ）ごとに覚える。保存できない環境では常にオフ。
import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'rcg.soundEnabled'
const listeners = new Set<() => void>()

function read(): boolean {
  try { return localStorage.getItem(STORAGE_KEY) === '1' } catch { return false }
}

let current = read()

export function isSoundEnabled(): boolean {
  return current
}

export function setSoundEnabled(enabled: boolean): void {
  current = enabled
  try {
    if (enabled) localStorage.setItem(STORAGE_KEY, '1')
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* 保存できなくても、この画面を開いている間は切り替わる */ }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribe, isSoundEnabled, () => false)
}
