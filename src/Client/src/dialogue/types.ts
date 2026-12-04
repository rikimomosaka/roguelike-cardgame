/**
 * 会話ウインドウの台本データ（2026-12-01）。
 * 掛け合い・ストーリー語り・チュートリアルで共通に使う。
 */

/** 立ち絵を出す位置。left = プレイヤー側（右向きのまま）、right = 相手側（左右反転）、center = 正面向き（チュートリアルなど）。 */
export type DialogueSide = 'left' | 'right' | 'center'

/** 登場する人（立ち絵）。 */
export type DialogueActor = {
  /** 立ち絵の素材 ID（`/assets/standing/<id>.png`。表情があれば `<id>_<expression>.png`）。 */
  id: string
  /** 名前の札に出す名前。 */
  name: string
  /** 最初の表情（表情差分しか無い素材用。例: つかさは normal）。 */
  expression?: string
  /** 真っ黒の影で出す（まだ名乗っていない人。名前は「？？？」などにする）。 */
  silhouette?: boolean
}

export type DialogueLine = {
  /** 話す人の位置。その位置の立ち絵が明るくなり、名前の札がその側に寄る。 */
  side: DialogueSide
  /** 台詞。改行は `\n`。 */
  text: string
  /** 表情（立ち絵の差分）。省略時は前の行の表情（最初は素材そのもの）。 */
  expression?: string
  /** この行からその位置の人を入れ替える（省略時はシーンの配役のまま）。 */
  actor?: DialogueActor
  /** 大きな文字で叫ぶ（元気な登場など）。ウインドウいっぱいの大きさで、弾んで出る。 */
  shout?: boolean
  /** 選択肢。台詞を出し終えたら選択肢を出し、選んだらシーンを終える（選んだ id を返す）。 */
  choices?: DialogueChoice[]
}

export type DialogueChoice = { id: string; label: string }

export type DialogueScene = {
  id: string
  /** 最初から立っている人。話していない側も暗くして出しておく。 */
  cast: Partial<Record<DialogueSide, DialogueActor>>
  lines: DialogueLine[]
  /** SKIP を押した時の確認の文（チュートリアル自体を終える時など）。省略時は確認せずに終える。 */
  skipConfirm?: string
  /** 最初の行の前に、中央の人が光と一緒に飛び込んで登場する（チュートリアルの始まり）。クリックで飛ばせる。 */
  entrance?: boolean
  /** 行を出し始めた時に呼ぶ（チュートリアルの注目表示を行に合わせて替えるため）。 */
  onLineStart?: (index: number) => void
}

/** シーンの終わり方。skipped = SKIP で飛ばした。choice = 選んだ選択肢の id。 */
export type DialogueResult = { status: 'done' | 'skipped'; choice?: string }

/** 会話中に注目させる画面の部品の位置（舞台のローカル座標。基準 1280×720、ウインドウに合わせて伸びる）。 */
export type DialogueFocusRect = { left: number; top: number; width: number; height: number }

/** ログに残す 1 行。 */
export type DialogueLogEntry = { name: string; side: DialogueSide; text: string }
