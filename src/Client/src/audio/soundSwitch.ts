// 端末別の再生スイッチ。初回はオフ。音量のアカウント保存値は変更しない。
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
