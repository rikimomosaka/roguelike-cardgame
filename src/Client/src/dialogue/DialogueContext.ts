import { createContext, useContext } from 'react'
import type { DialogueResult, DialogueScene } from './types'

export type DialogueApi = {
  /** 会話を出す。読み終える（または SKIP する）と結果を返す。会話中に呼ぶと順番待ちになる。 */
  play: (scene: DialogueScene) => Promise<DialogueResult>
  /** 画面中央の操作待ちの帯（「○○を使ってみよう」）。null で消す。下の操作は止めない。 */
  showBand: (text: string | null) => void
  /** 会話が出ている間 true。 */
  playing: boolean
}

export const DialogueContext = createContext<DialogueApi>({
  play: async () => ({ status: 'done' }),
  showBand: () => undefined,
  playing: false,
})

export function useDialogue(): DialogueApi {
  return useContext(DialogueContext)
}
