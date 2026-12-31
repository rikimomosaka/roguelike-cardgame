// src/Client/src/v2/lesson/coach.ts
// 練習の戦闘での案内役。台本どおりの操作だけを通し、違う操作には一言返す。
// 操作の結果を見せ終わる（または決着する）まで待ってから、次の説明へ進む。
import type { BattleStateDto } from '../../api/types'
import { TUTORIAL_LATER_SKILL, tutorialReaction, usedLaterInScript, type TutorialWait } from '../../dialogue/scripts/tutorialBattle'
import type { BattleGuide, GuideAction } from '../battle/guide'
import type { BattleStep } from './lessonScript'
import type { Face, Tutor } from './tutor'

type Waiting = {
  rowId: string
  wait: TutorialWait
  /** ここで違うカードを使おうとした回数。 */
  mistakes: number
  /** 台本どおりの操作が始まって、結果を待っている。 */
  acted: boolean
  /** 操作を始めた時の、戦闘の版（まだなら null）。 */
  before: number | null
}

/** 間違いがこの回数を超えると、つかさが怒り始める（v1 の台本の決まりと同じ）。 */
const PATIENCE = 4

function matches(wait: TutorialWait, action: GuideAction): boolean {
  if (wait.kind !== action.kind) return false
  if (wait.kind === 'play-card') return action.kind === 'play-card' && action.cardId === wait.cardId
  if (wait.kind === 'potion') return action.kind === 'potion' && action.potionId === wait.potionId
  return true
}

export class BattleCoach implements BattleGuide {
  private readonly tutor: Tutor
  private waiting: Waiting | null = null
  private state: BattleStateDto | null = null
  private readonly onceIdle = new Set<() => void>()
  /** 練習の間に、違う操作をした回数。 */
  private mistakes = 0
  /** 決着した時の状態。 */
  settled: BattleStateDto | null = null

  constructor(tutor: Tutor) {
    this.tutor = tutor
  }

  // ------------------------------------------------------------ 台本から

  /** 始まりの演出が終わって、操作を待つ所まで来た。 */
  started(): Promise<void> {
    return this.state ? Promise.resolve() : new Promise(resolve => { this.onceIdle.add(resolve) })
  }

  /** その操作を待つ。操作の結果を見せ終わったら（最後は、決着の幕が終わったら）戻る。 */
  async follow(step: BattleStep & { wait: TutorialWait }): Promise<void> {
    this.waiting = { rowId: step.id, wait: step.wait, mistakes: 0, acted: false, before: null }
    try {
      await this.tutor.ask({ text: step.band, at: step.at, lines: step.told })
    } finally {
      this.waiting = null
    }
  }

  // ------------------------------------------------------------ 戦闘の画面から

  readonly allow = (action: GuideAction, preview = false): boolean => {
    const { waiting } = this
    // 話している間・操作の結果を見せている間は、何もしない。
    if (!waiting || waiting.acted || !this.tutor.listening) return false
    if (!matches(waiting.wait, action)) {
      this.correct(waiting, action)
      return false
    }
    if (!preview) {
      waiting.acted = true
      waiting.before ??= this.state?.actionRevision ?? 0
      this.tutor.hush()
    }
    return true
  }

  readonly onIdle = (state: BattleStateDto) => {
    this.state = state
    this.onceIdle.forEach(run => run())
    this.onceIdle.clear()
    const { waiting } = this
    if (!waiting || waiting.before === null) return
    if ((state.actionRevision ?? 0) > waiting.before) this.tutor.done()
    else if (waiting.acted) {
      // 操作が届かなかった（通信の失敗など）: もう一度、同じ操作を待つ。遅れて届いていた時は、版が進むので分かる。
      waiting.acted = false
      this.tutor.again()
    }
  }

  readonly onSettled = (state: BattleStateDto) => {
    this.settled = state
    this.tutor.done()
  }

  // ------------------------------------------------------------ 違う操作への一言

  private correct(waiting: Waiting, action: GuideAction) {
    if (action.kind === 'auto') {
      this.tutor.react('AUTO は、このターンの残りをおまかせするボタンだよ。\n今は、自分でやってみよう！', { face: 'wink', voice: 'react-auto' })
      return
    }
    if (action.kind === 'pack') {
      const hint = waiting.wait.kind === 'potion'
      this.tutor.react(hint ? POTION_HINT : '荷物の整理は、またあとでねっ！', { face: 'smile', voice: hint ? POTION_VOICE : 'react-pack' })
      return
    }
    const attempted = action.kind === 'play-card' ? 'card' : action.kind
    const said = tutorialReaction(waiting.wait, attempted, {
      mistakesHere: waiting.mistakes,
      mistakesTotal: this.mistakes,
      skillLater: attempted === 'tactical' || attempted === 'ultimate' ? usedLaterInScript(waiting.rowId, attempted) : false,
    })
    const face: Face = said.shout ? 'angry' : waiting.mistakes > 0 || this.mistakes >= PATIENCE ? 'pout' : 'surprise'
    // この画面では、ポーションはバックパックを開かずに、左下に並ぶ瓶を直接使う。
    const hint = said.text.includes('バックパック')
    // 声があるのは、言葉が決まっている一言だけ（カードの名前が入る一言は、声なしで出す）。
    const voice = hint ? POTION_VOICE : said.shout ? 'react-shout' : said.text === TUTORIAL_LATER_SKILL ? 'react-later-skill' : null
    this.tutor.react(hint ? POTION_HINT : said.text, { face, shout: said.shout, voice })
    if (attempted === 'card') waiting.mistakes += 1
    this.mistakes += 1
  }
}

const POTION_HINT = 'その前に「ヘルスポーション」！\n左下の瓶を、わたしの所まで引っぱってきて。'
const POTION_VOICE = 'react-potion-hint'
