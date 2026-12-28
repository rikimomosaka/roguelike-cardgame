// src/Client/src/v2/lesson/tutor.ts
// 案内役の話し方。1 行ずつ話す（talk）・操作を待つ間は短い案内を出しておく（ask）・違う操作には一言返す（react）。
// 話の順番は lesson.ts が決める。React は使わない: 画面は subscribe / getSnapshot で受け取って描くだけ。
import type { TSUKASA_EXPRESSIONS } from '../../presentation/assets'

export type Face = keyof typeof TSUKASA_EXPRESSIONS

export type Line = {
  face: Face
  text: string
  /** 注目する所（CSS の選び方）。 */
  at?: string | null
  /** 注目する所が画面の下の方にある: 話す窓は、上に出す。 */
  high?: boolean
  /** 大きな字で叫ぶ。 */
  shout?: boolean
  /** 声のステップ ID（voiceLines.ts）。無い行・表に無い行は、声なしで出る。 */
  voice?: string
}

export type Ask = {
  /** 待っている間、出しておく短い案内。 */
  text: string
  /** 押してほしい所。 */
  at?: string | null
  /** 「聞き直す」で、もう一度話す行。 */
  lines?: readonly Line[]
}

export type TutorView = {
  /** 話している行。key は行ごとに替わる（同じ文が続いても、出し直す）。 */
  line: (Line & { key: number; last: boolean }) | null
  /** 操作を待っている間の案内（一言返している間は、その言葉）。 */
  ask: {
    key: number; text: string; face: Face; shout: boolean; at: string | null; canRepeat: boolean
    /** 一言返している間（その言葉を話している）。 */
    reply: boolean
    /** 返した一言の声のステップ ID。 */
    voice: string | null
    /** 一言返した後に、元の案内へ戻った所（返した一言の声は、帯が出ている間、言い終わるまで止めない）。 */
    afterReply: boolean
  } | null
}

/** 途中でやめた（終了した・画面を離れた）。待っている物は、全部これで終わる。 */
export class LessonStopped extends Error {}

type Waiting = { resolve: () => void; reject: (reason: Error) => void }

/** 一言返した後、元の案内に戻るまで。 */
export const REACTION_MS = 2600
/** 話し始めてから、この間は「スキップ」を受けない（続けて押した時に、まだ見ていない次の話まで飛ばさないように）。 */
export const SKIP_GUARD_MS = 400

export class Tutor {
  private view: TutorView = { line: null, ask: null }
  private readonly listeners = new Set<() => void>()
  private sequence = 0
  private lines: readonly Line[] = []
  private index = 0
  private talking: Waiting | null = null
  /** 今の話（talk の 1 回分）を始めた時刻。 */
  private began = 0
  private asking: (Waiting & { ask: Ask }) | null = null
  private reaction: ReturnType<typeof setTimeout> | null = null
  private stopped = false

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  readonly getSnapshot = () => this.view

  private patch(next: Partial<TutorView>) {
    this.view = { ...this.view, ...next }
    this.listeners.forEach(listener => listener())
  }

  /** 操作を受け付けているか（話している間・操作の結果を見せている間は受け付けない）。 */
  get listening(): boolean { return this.view.ask !== null && this.view.line === null }

  // ------------------------------------------------------------ 話す

  /** 行を順に話す。最後の行の後で押されたら終わる。 */
  talk(lines: readonly Line[]): Promise<void> {
    if (this.stopped) return Promise.reject(new LessonStopped())
    if (lines.length === 0) return Promise.resolve()
    return new Promise((resolve, reject) => {
      this.talking = { resolve, reject }
      this.lines = lines
      this.index = 0
      this.began = Date.now()
      this.speak()
    })
  }

  private speak() {
    this.patch({ line: { ...this.lines[this.index], key: ++this.sequence, last: this.index === this.lines.length - 1 } })
  }

  /** 次の行へ。 */
  readonly next = () => {
    const { talking } = this
    if (!talking) return
    if (++this.index < this.lines.length) {
      this.speak()
      return
    }
    this.talking = null
    this.patch({ line: null })
    talking.resolve()
  }

  /**
   * 今の話（talk の 1 回分）の残りを飛ばす。次の話・操作待ちは、ふつうに始まる（やめるのではない）。
   * 飛ばしたら true。話していない時・話し始めたばかりの時は、何もしないで false。
   */
  readonly skip = (): boolean => {
    const { talking } = this
    if (!talking || Date.now() - this.began < SKIP_GUARD_MS) return false
    this.talking = null
    this.patch({ line: null })
    talking.resolve()
    return true
  }

  // ------------------------------------------------------------ 待つ

  /** 案内を出して、操作を待つ。done() が呼ばれたら終わる。 */
  ask(ask: Ask): Promise<void> {
    if (this.stopped) return Promise.reject(new LessonStopped())
    return new Promise((resolve, reject) => {
      this.asking = { ask, resolve, reject }
      this.again()
    })
  }

  /** 案内を出し直す（一言返した後・操作がうまくいかなかった時）。 */
  readonly again = () => {
    this.quiet()
    const ask = this.asking?.ask
    if (!ask) return
    const shown = this.view.ask
    const afterReply = shown !== null && (shown.reply || shown.afterReply)
    this.patch({ ask: { key: ++this.sequence, text: ask.text, face: 'normal', shout: false, at: ask.at ?? null, canRepeat: !!ask.lines?.length, reply: false, voice: null, afterReply } })
  }

  /** 待っていた操作が始まった: 案内を引っこめる。 */
  readonly hush = () => {
    this.quiet()
    this.patch({ ask: null })
  }

  /** 待っていた操作が済んだ。 */
  readonly done = () => {
    const { asking } = this
    this.asking = null
    this.hush()
    asking?.resolve()
  }

  /** 違う操作には、一言返して、少しすると元の案内に戻る。 */
  react(text: string, { face = 'surprise', shout = false, voice = null }: { face?: Face; shout?: boolean; voice?: string | null } = {}) {
    if (!this.asking || !this.listening) return
    this.quiet()
    this.patch({ ask: { key: ++this.sequence, text, face, shout, at: this.asking.ask.at ?? null, canRepeat: false, reply: true, voice, afterReply: false } })
    this.reaction = setTimeout(this.again, REACTION_MS)
  }

  private quiet() {
    if (this.reaction !== null) clearTimeout(this.reaction)
    this.reaction = null
  }

  /** 直前の説明を、もう一度聞く。操作待ちはそのまま続く。 */
  readonly repeat = () => {
    const lines = this.asking?.ask.lines
    if (!lines?.length || !this.listening) return
    this.hush()
    this.talk(lines).then(this.again, () => undefined)
  }

  // ------------------------------------------------------------ やめる

  /** 途中でやめる。話している途中・待っている途中の物は、LessonStopped で終わる。 */
  stop() {
    if (this.stopped) return
    this.stopped = true
    this.quiet()
    const left = [this.talking, this.asking]
    this.talking = null
    this.asking = null
    this.patch({ line: null, ask: null })
    left.forEach(waiting => waiting?.reject(new LessonStopped()))
  }
}
