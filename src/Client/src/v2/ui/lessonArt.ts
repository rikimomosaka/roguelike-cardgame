// src/Client/src/v2/ui/lessonArt.ts
// チュートリアルの中かどうか。中では、つかさの立ち絵を、会話の表情の絵と同じ姿のままにする（ui/standing.ts の standingOf の lesson）。
// 立ち姿・カットイン・カードパックの絵が、ここを見る。チュートリアルの画面（lesson/LessonScreen.tsx）だけが true にする。
import { createContext, useContext } from 'react'

export const LessonArt = createContext(false)
export const useLessonArt = () => useContext(LessonArt)
