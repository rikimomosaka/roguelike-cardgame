import { createContext, useContext } from 'react'
import type { DialogueFocusRect, DialogueResult, DialogueScene } from './types'

export type DialogueApi = {
  /** 会話を出す。読み終える（または SKIP する）と結果を返す。会話中に呼ぶと順番待ちになる。 */
  play: (scene: DialogueScene) => Promise<DialogueResult>
  /** 画面中央の操作待ちの帯（「○○を使ってみよう」）。null で消す。下の操作は止めない。shout は大きな文字で叫ぶ（チュートリアルのおまけ）。 */
  showBand: (text: string | null, options?: { shout?: boolean }) => void
  /** 会話中に注目させる画面の部品（舞台の座標）。null で消す。チュートリアルの説明で使う。 */
  setFocus: (rect: DialogueFocusRect | null) => void
  /** 会話が出ている間 true。 */
  playing: boolean
}

export const DialogueContext = createContext<DialogueApi>({
  play: async () => ({ status: 'done' }),
  showBand: () => undefined,
  setFocus: () => undefined,
  playing: false,
})

export function useDialogue(): DialogueApi {
  return useContext(DialogueContext)
}
