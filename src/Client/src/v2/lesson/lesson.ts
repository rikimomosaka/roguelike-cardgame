// src/Client/src/v2/lesson/lesson.ts
// チュートリアルの進行: 案内役の話（Tutor）と、地図 → レリック → 戦闘 → 報酬の練習を、順につなぐ。
// 戦闘だけは本物で、サーバーの上でする（ふだんのランとは別の保存先）。ほかの場面は、その場だけの練習（practice.ts）。
// React は使わない: 画面は subscribe / getSnapshot で受け取って描き、押された物を返してくる。
import { setBattleRunSlot } from '../../api/client'
import { finishTutorial, startTutorial } from '../../api/tutorial'
import type { RewardStateDto, RunSnapshotDto } from '../../api/types'
import type { KvTrack } from '../audio/songs'
import { hushVoice } from '../audio/voice'
import { GLORY_MS } from '../run/gloryBeats'
import { WALK_MS } from '../run/roads'
import { battleWipe, WIPE_MS, type WipeLook, type WipePhase } from '../run/wipes'
import type { KvSound } from '../ui/kvHooks'
import { BattleCoach } from './coach'
import {
  FAREWELL, HELLO, MAP_TASKS, NOT_NOW, NOT_NOW_VOICE, PASSED, REWARD_END, REWARD_TASKS, SET_OUT, TODAY, VICTORY, battleSteps, type RewardTask, type Task,
} from './lessonScript'
import { LENS, LESSON_REWARD, afterBattle, atElite, eliteOf, receive, setOut, withLens, type Prize } from './practice'
import { LessonStopped, Tutor } from './tutor'

/** 案内役の姿: close = 大写しで現れて、そのままいる。apart = 大写しが崩れる。leave = 全身が崩れて去る。 */
export type Pose = 'close' | 'apart' | 'leave'

export type LessonView = {
  scene: 'arrive' | 'map' | 'relic' | 'battle' | 'reward' | 'farewell'
  song: KvTrack
  /** 練習の旅（地図・上の帯・報酬に出す）。サーバーの用意ができるまでは null。 */
  trip: RunSnapshotDto | null
  reward: RewardStateDto
  /** 窓の外に出ている案内役。 */
  figure: Pose | null
  /** 隣のマスへ歩いている間。 */
  walking: boolean
  wipe: { look: WipeLook; phase: WipePhase } | null
  /** 始められなかった。 */
  failed: boolean
}

type Deps = {
  accountId: string
  sound: Pick<KvSound, 'se'>
  motion: 'full' | 'reduced' | 'off'
  onExit: () => void
}

/** 案内役のドットが集まり終わる・散り終わるまで。 */
export const FIGURE_MS = 900
/** 景色が組み替わるのを見せる間。 */
const ARRIVE_MS = 800
/** 受け取った物が、上の帯へ飛んで行く間。 */
const FLIGHT_MS = 560
/** 最後まで終えた時に、話している声を消すまで（途中でやめた時は、すぐ止める）。 */
const VOICE_OUT_MS = 300

const EMPTY: LessonView = {
  scene: 'arrive', song: 'shop', trip: null, reward: LESSON_REWARD, figure: null, walking: false, wipe: null, failed: false,
}

let visits = 0

export class Lesson {
  /** 何度目の練習か。 */
  readonly visit = `lesson${++visits}:`
  readonly tutor = new Tutor()
  readonly coach = new BattleCoach(this.tutor)
  private view = EMPTY
  private readonly listeners = new Set<() => void>()
  private deps: Deps
  private begun = false
  private over = false
  private detaching: ReturnType<typeof setTimeout> | undefined
  private showBattle: (() => void) | null = null
  /** 報酬のカードが、全部表になった。 */
  private dealt = false
  /** サモンカードを、めくった・受け取るか決めた。 */
  private revealed = false
  private answered = false

  constructor(deps: Deps) {
    this.deps = deps
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  readonly getSnapshot = () => this.view

  private patch(next: Partial<LessonView>) {
    this.view = { ...this.view, ...next }
    this.listeners.forEach(listener => listener())
  }

  configure(deps: Partial<Deps>) {
    this.deps = { ...this.deps, ...deps }
  }

  // ------------------------------------------------------------ 始まりと終わり

  /** 画面が付いた。StrictMode で付け直されても、始めるのは 1 度だけ。 */
  attach() {
    clearTimeout(this.detaching)
    if (this.begun) return
    this.begun = true
    // この画面にいる間だけ、戦闘の命令を練習用の保存先へ向ける。
    setBattleRunSlot('tutorial')
    void this.play()
  }

  detach() {
    this.detaching = setTimeout(() => {
      this.over = true
      this.tutor.stop()
      hushVoice()
      setBattleRunSlot(null)
    })
  }

  readonly retry = () => {
    if (this.view.failed) void this.play()
  }

  /** 途中でやめる（「終了」）。 */
  readonly quit = () => { void this.leave(false) }

  /**
   * 今の話（1 まとまり）だけを飛ばす（「スキップ」）。チュートリアルは続き、次の話・操作待ちへ進む。
   * 話している声は、ここで止める（次の台詞に声があれば、その台詞が出た時に鳴る）。飛ばしたら true。
   */
  readonly skip = (): boolean => {
    if (this.over || !this.tutor.skip()) return false
    hushVoice()
    return true
  }

  /** 練習を片付けて、メニューへ戻る。completed: 最後まで終えた（サーバーは、勝っている時だけ「済み」と記録する）。 */
  private async leave(completed: boolean) {
    if (this.over) return
    this.over = true
    this.tutor.stop()
    // 片付けの通信を待たずに、声を止める。
    hushVoice(completed ? VOICE_OUT_MS : undefined)
    try {
      await finishTutorial(this.deps.accountId, completed)
    } catch {
      // 片付けに失敗しても戻る（次に始める時に、サーバーが作り直す）。
    }
    this.deps.onExit()
  }

  private async pause(ms: number) {
    await new Promise<void>(resolve => { setTimeout(resolve, this.deps.motion === 'off' ? 0 : ms) })
    if (this.over) throw new LessonStopped()
  }

  // ------------------------------------------------------------ 進行

  private async play() {
    this.patch({ failed: false })
    try {
      const started = await startTutorial(this.deps.accountId)
      if (this.over) return
      this.patch({ trip: setOut(started) })
      await this.greet()
      await this.travel(started)
      await this.fight()
      await this.collect()
      await this.part()
      await this.leave(true)
    } catch (error) {
      if (!(error instanceof LessonStopped) && !this.over) this.patch({ failed: true })
    }
  }

  /** 名乗る時だけ大写し。崩れる間に、続きをいつもの窓で話し始める。 */
  private async greet() {
    const [name, ...rest] = HELLO
    await this.show('close')
    await this.tutor.talk([name])
    await Promise.all([this.vanish('apart'), this.tutor.talk([...rest, TODAY])])
  }

  private async show(figure: Pose) {
    this.patch({ figure })
    this.deps.sound.se('gather')
    await this.pause(FIGURE_MS)
  }

  private async vanish(pose: Pose) {
    await this.show(pose)
    this.patch({ figure: null })
  }

  /** 説明してから、その操作を待つ。 */
  private async task({ lines, band, at }: Task, told = false) {
    if (!told) await this.tutor.talk(lines)
    await this.tutor.ask({ text: band, at, lines })
  }

  private async travel(started: RunSnapshotDto) {
    this.patch({ scene: 'map', song: 'map' })
    await this.pause(ARRIVE_MS)
    await this.task(MAP_TASKS.depart)
    this.patch({ scene: 'relic' })
    await this.pause(ARRIVE_MS)
    await this.task(MAP_TASKS.relic)
    // 決めたレリックが光って、上の帯へ飛び立つまで。
    await this.pause(GLORY_MS[this.deps.motion] + 40)
    this.patch({ scene: 'map', trip: withLens(this.trip) })
    await this.pause(ARRIVE_MS)
    await this.task(MAP_TASKS.move)
    this.deps.sound.se('move')
    this.patch({ walking: true, trip: atElite(this.trip, started) })
    await this.pause(WALK_MS)
    this.patch({ walking: false })
    await this.tutor.talk(SET_OUT)
  }

  private get trip(): RunSnapshotDto {
    if (!this.view.trip) throw new Error('the practice has not started')
    return this.view.trip
  }

  /** 幕で覆ってから戦場を出し、台本どおりに 3 ターン戦う。 */
  private async fight() {
    const shown = new Promise<void>(resolve => { this.showBattle = resolve })
    const look = battleWipe('Elite')
    const curtain = this.deps.motion !== 'off'
    this.patch({ song: 'elite' })
    if (curtain) {
      this.patch({ wipe: { look, phase: 'cover' } })
      this.deps.sound.se('wipe')
      await this.pause(WIPE_MS)
    }
    this.patch({ scene: 'battle' })
    await Promise.all([shown, this.pause(520)])
    if (curtain) {
      this.patch({ wipe: { look, phase: 'leave' } })
      await this.pause(WIPE_MS)
      this.patch({ wipe: null })
    }
    await this.coach.started()
    for (const step of battleSteps()) {
      await this.tutor.talk(step.lines)
      if (step.wait) await this.coach.follow({ ...step, wait: step.wait })
    }
    const { settled } = this.coach
    if (settled?.outcome !== 'Victory') {
      await this.leave(false)
      throw new LessonStopped()
    }
    this.patch({ song: 'map', trip: afterBattle(this.trip, settled) })
    await this.tutor.talk(VICTORY)
  }

  /** 残っている物を、1 つずつ受け取る（どれからでもよい。説明は、それぞれ 1 度だけ）。 */
  private async collect() {
    this.patch({ scene: 'reward' })
    await this.pause(ARRIVE_MS)
    const told = new Set<RewardTask>()
    for (let next = this.left(); next; next = this.left()) {
      await this.task(REWARD_TASKS[next], told.has(next))
      told.add(next)
      await this.pause(FLIGHT_MS)
    }
    await this.tutor.talk(this.view.reward.summonCardClaimed ? [REWARD_END] : [PASSED, REWARD_END])
  }

  private left(): RewardTask | null {
    const { reward } = this.view
    if (this.revealed && !this.answered) return 'answer'
    if (!reward.goldClaimed || !reward.potionClaimed) return 'loot'
    if (reward.cardStatus !== 'Claimed') return this.dealt ? 'card' : 'pack'
    return this.answered ? null : 'summon'
  }

  private async part() {
    this.patch({ scene: 'farewell', song: 'title' })
    await this.pause(ARRIVE_MS)
    await this.tutor.talk(FAREWELL)
    await this.vanish('leave')
  }

  // ------------------------------------------------------------ 画面から

  /** 戦場が、見せられる状態になった。 */
  readonly battleShown = () => { this.showBattle?.() }

  /** 報酬のカードが、全部表になった（言われる前に開けてもよい）。 */
  readonly cardsDealt = () => {
    this.dealt = true
    this.tutor.done()
  }

  /** 出発点を押した。 */
  readonly depart = () => { if (this.tutor.listening) this.tutor.done() }

  /** レリックを決めた。今回のおすすめでなければ、一言返して選び直してもらう。 */
  readonly takeRelic = (id: string): boolean => {
    if (!this.tutor.listening) return false
    if (id !== LENS) {
      this.tutor.react(NOT_NOW.relic, { face: 'cheer', voice: NOT_NOW_VOICE.relic })
      return false
    }
    this.deps.sound.se('relic')
    this.tutor.done()
    return true
  }

  readonly move = (nodeId: number) => {
    if (!this.tutor.listening) return
    if (nodeId === eliteOf(this.trip)) this.tutor.done()
    else this.tutor.react(NOT_NOW.road, { face: 'cheer', voice: NOT_NOW_VOICE.road })
  }

  /** 報酬を 1 つ受け取った。話している間は受け取れない（まとめて受け取る時は、続けて来る）。 */
  readonly claim = (prize: Prize) => {
    if (this.tutor.getSnapshot().line) throw new Error('the tutor is talking')
    this.patch(receive(this.view.reward, this.trip, prize))
    if (prize === 'summon') this.answered = true
    this.tutor.done()
  }

  readonly summonRevealed = () => {
    this.revealed = true
    this.tutor.done()
  }

  readonly summonPassed = () => {
    this.answered = true
    this.tutor.done()
  }

  /** 今は触らない物を押した時の一言。 */
  readonly notNow = (what: keyof typeof NOT_NOW) => { this.tutor.react(NOT_NOW[what], { face: 'smile', voice: NOT_NOW_VOICE[what] }) }
}
