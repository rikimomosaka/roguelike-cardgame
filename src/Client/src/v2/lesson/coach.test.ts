// 練習の戦闘での案内役。台本どおりの操作だけを通し、結果を見せ終わってから先へ進む。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TUTORIAL_SHOUT, TUTORIAL_WAITS } from '../../dialogue/scripts/tutorialBattle'
import type { GuideAction } from '../battle/guide'
import { state } from '../battle/testBattle'
import { BattleCoach } from './coach'
import { battleSteps, type BattleStep } from './lessonScript'
import { LessonStopped, Tutor } from './tutor'

const at = (revision: number) => state({ actionRevision: revision })
const play = (cardId: string): GuideAction => ({ kind: 'play-card', cardId })
const JAB = play('universal_common_jab')
const GUARD = play('universal_basic_defense')

/** その id の行で待つ所から始める。戦闘は、もう操作を待っている。 */
function begin(id: string) {
  const step = battleSteps().find(entry => entry.id === id)
  if (!step?.wait) throw new Error(`no step ${id}`)
  const tutor = new Tutor()
  const coach = new BattleCoach(tutor)
  coach.onIdle(at(3))
  let ended = false
  const following = coach.follow(step as BattleStep & { wait: NonNullable<BattleStep['wait']> })
  void following.then(() => { ended = true }, () => undefined)
  return { tutor, coach, following, ended: () => ended, said: () => tutor.getSnapshot().ask?.text ?? null, face: () => tutor.getSnapshot().ask?.face ?? null }
}
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('台本どおりの操作', () => {
  it('通して案内を引っこめ、結果を見せ終わる（版が進む）まで待ってから、先へ進む', async () => {
    const { coach, ended, said } = begin('1-5')
    expect(said()).toBe('「小突き」を使ってみよう')
    expect(coach.allow(JAB)).toBe(true)
    expect(said()).toBeNull()
    // 続けて 2 枚目を使うことはできない。
    expect(coach.allow(JAB)).toBe(false)
    await settle()
    expect(ended()).toBe(false)
    coach.onIdle(at(4))
    await settle()
    expect(ended()).toBe(true)
  })

  it('操作の途中（ポーションの相手を選び始めた所）では、まだ操作したことにしない', async () => {
    const { coach, ended, said } = begin('3-0b')
    const heal: GuideAction = { kind: 'potion', potionId: 'health_potion' }
    expect(coach.allow(heal, true)).toBe(true)
    expect(said()).not.toBeNull()
    // 相手を選ぶのをやめても、また選べる。
    expect(coach.allow(heal, true)).toBe(true)
    expect(coach.allow(heal)).toBe(true)
    coach.onIdle(at(4))
    await settle()
    expect(ended()).toBe(true)
  })

  it('操作が届かなければ（版が進まない）、同じ操作をもう一度待つ', async () => {
    const { coach, ended, said } = begin('1-5')
    coach.allow(JAB)
    coach.onIdle(at(3))
    expect(said()).toBe('「小突き」を使ってみよう')
    expect(coach.allow(JAB)).toBe(true)
    coach.onIdle(at(4))
    await settle()
    expect(ended()).toBe(true)
  })

  it('届かなかったと思った操作が、実は届いていた時も、先へ進む', async () => {
    const { coach, ended } = begin('1-5')
    coach.allow(JAB)
    coach.onIdle(at(3))
    coach.onIdle(at(4))
    await settle()
    expect(ended()).toBe(true)
  })

  it('最後の一撃は、決着の幕が終わったら先へ進む。結果も残る', async () => {
    const { coach, ended } = begin('3-7')
    expect(coach.allow({ kind: 'ready' })).toBe(true)
    const won = state({ outcome: 'Victory', actionRevision: 30 })
    coach.onSettled(won)
    await settle()
    expect(ended()).toBe(true)
    expect(coach.settled).toBe(won)
  })
})

describe('違う操作', () => {
  it('通さずに一言返す。同じ所で何度も間違えると、だんだん怒る', () => {
    const { coach, said, face } = begin('1-5')
    expect(coach.allow(GUARD)).toBe(false)
    expect(said()).toBe('そのカードはまた今度！ 今は「小突き」を使ってみて。')
    expect(face()).toBe('surprise')
    const faces: (string | null)[] = []
    for (let i = 0; i < 4; i++) {
      coach.allow(GUARD)
      faces.push(face())
    }
    expect(faces).toEqual(['pout', 'pout', 'pout', 'angry'])
    expect(said()).toBe(TUTORIAL_SHOUT)
    // 怒っていても、正しい操作はすぐ通る。
    expect(coach.allow(JAB)).toBe(true)
  })

  it('AUTO・荷物・まだ早い READY と戦技・奥義にも、わけを言う', () => {
    const answer = (action: GuideAction) => {
      const { coach, said } = begin('1-5')
      expect(coach.allow(action)).toBe(false)
      return said()
    }
    expect(answer({ kind: 'auto' })).toContain('AUTO は、このターンの残りをおまかせするボタン')
    expect(answer({ kind: 'pack' })).toContain('荷物の整理は、またあとで')
    expect(answer({ kind: 'ready' })).toContain('まだ終わらないで')
    expect(answer({ kind: 'tactical' })).toBe('それはまたあとでねっ！')
    expect(answer({ kind: 'ultimate' })).toBe('それはまたあとでねっ！')
    expect(answer({ kind: 'potion', potionId: 'health_potion' })).toContain('ポーションはまだ取っておこう')
  })

  it('ポーションを使う所では、バックパックを開くのではなく、左下の瓶を引っぱるように言う', () => {
    for (const action of [JAB, { kind: 'pack' }, { kind: 'ready' }] satisfies GuideAction[]) {
      const { coach, said } = begin('3-0b')
      expect(coach.allow(action)).toBe(false)
      if (action.kind !== 'ready') expect(said()).toContain('左下の瓶を')
      expect(said()).not.toContain('バックパックを開')
    }
  })

  it('話している間は、正しい操作も通さない', () => {
    const { coach, tutor } = begin('1-5')
    tutor.repeat()
    expect(tutor.getSnapshot().line).not.toBeNull()
    expect(coach.allow(JAB)).toBe(false)
    expect(coach.allow(GUARD)).toBe(false)
  })

  it('待っていない間は、何も通さず、何も言わない', () => {
    const tutor = new Tutor()
    const coach = new BattleCoach(tutor)
    expect(coach.allow(JAB)).toBe(false)
    expect(tutor.getSnapshot()).toEqual({ line: null, ask: null })
  })
})

describe('始まりと終わり', () => {
  it('戦闘が操作を待つ所まで来るのを待つ。もう来ていれば、すぐ始まる', async () => {
    const coach = new BattleCoach(new Tutor())
    let ready = 0
    void coach.started().then(() => { ready++ })
    await settle()
    expect(ready).toBe(0)
    coach.onIdle(at(1))
    await settle()
    expect(ready).toBe(1)
    void coach.started().then(() => { ready++ })
    await settle()
    expect(ready).toBe(2)
  })

  it('途中でやめたら、待つのも終わる。その後の操作は通さない', async () => {
    const { coach, tutor, following } = begin('1-5')
    const failed = expect(following).rejects.toBeInstanceOf(LessonStopped)
    tutor.stop()
    await failed
    expect(coach.allow(JAB)).toBe(false)
  })

  it('台本の 20 の操作を、どれも 1 つずつ通せる', async () => {
    const tutor = new Tutor()
    const coach = new BattleCoach(tutor)
    coach.onIdle(at(0))
    let revision = 0
    for (const step of battleSteps()) {
      const wait = TUTORIAL_WAITS[step.id]
      const following = coach.follow({ ...step, wait })
      const action: GuideAction = wait.kind === 'play-card' ? play(wait.cardId) : wait.kind === 'potion' ? { kind: 'potion', potionId: wait.potionId } : { kind: wait.kind }
      expect(coach.allow(action), step.id).toBe(true)
      coach.onIdle(at(++revision))
      await following
    }
    expect(revision).toBe(20)
  })
})
