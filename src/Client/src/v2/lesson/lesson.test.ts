// チュートリアルの進行を、画面なしで最初から最後まで動かす。差し替えるのは、サーバーへの命令だけ。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BattleOutcomeKind, RunSnapshotDto, TileKind } from '../../api/types'
import type { GuideAction } from '../battle/guide'
import { voiceWith } from '../audio/voice'
import { actor, state } from '../battle/testBattle'
import { Lesson, type LessonView } from './lesson'
import { HELLO, MAP_TASKS, NOT_NOW, battleSteps } from './lessonScript'
import { LENS, LESSON_REWARD } from './practice'
import { REACTION_MS, SKIP_GUARD_MS } from './tutor'

const server = vi.hoisted(() => ({ startTutorial: vi.fn(), finishTutorial: vi.fn(), slots: [] as (string | null)[] }))
vi.mock('../../api/tutorial', () => ({ startTutorial: server.startTutorial, finishTutorial: server.finishTutorial }))
vi.mock('../../api/client', async original => ({
  ...await original<typeof import('../../api/client')>(), setBattleRunSlot: (slot: string | null) => { server.slots.push(slot) },
}))

const node = (id: number, kind: TileKind, column: number, outgoingNodeIds: number[]) => ({ id, kind, row: 0, column, outgoingNodeIds })
const started = {
  run: {
    characterId: 'tutorial_tsukasa', currentAct: 1, currentNodeId: 3, visitedNodeIds: [1, 3], currentHp: 80, maxHp: 80, gold: 1000, deck: [],
    relics: [LENS], activeBattle: { encounterId: 'hobgoblin' }, backpack: { width: 3, height: 3, items: [] },
  },
  map: { startNodeId: 1, bossNodeId: 9, nodes: [node(1, 'Start', 0, [2, 3, 4]), node(2, 'Enemy', 0, []), node(3, 'Enemy', 1, []), node(4, 'Event', 2, [])] },
} as unknown as RunSnapshotDto

/** 声を鳴らす口（進行が使うのは、止める方だけ）。 */
const port = { playVoice: vi.fn(async () => true), stopVoice: vi.fn(), preloadVoice: vi.fn() }

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

function open(motion: 'full' | 'off' = 'full') {
  const onExit = vi.fn()
  const lesson = new Lesson({ accountId: 'alice', sound: { se: vi.fn() }, motion, onExit })
  const scenes: LessonView['scene'][] = [lesson.getSnapshot().scene]
  const curtains: string[] = []
  lesson.subscribe(() => {
    const { scene, wipe } = lesson.getSnapshot()
    if (scenes[scenes.length - 1] !== scene) scenes.push(scene)
    if (wipe && curtains[curtains.length - 1] !== wipe.phase) curtains.push(wipe.phase)
  })
  return { lesson, onExit, scenes, curtains }
}

async function until(ready: () => boolean, limit = 20_000) {
  for (let spent = 0; !ready(); spent += 40) {
    if (spent > limit) throw new Error('待っても来なかった')
    await wait(40)
  }
}
/** 話が始まるまで待って、最後まで聞く（はじめの挨拶は、地図に替わるまで）。 */
async function listen(lesson: Lesson) {
  const { tutor } = lesson
  await until(() => tutor.getSnapshot().line !== null)
  const greeting = lesson.getSnapshot().scene === 'arrive'
  const heard: string[] = []
  for (let line = tutor.getSnapshot().line; line && greeting === (lesson.getSnapshot().scene === 'arrive'); line = tutor.getSnapshot().line) {
    heard.push(line.text)
    tutor.next()
    await wait(0)
  }
  return heard
}
const asked = ({ tutor }: Lesson) => tutor.getSnapshot().ask?.text ?? null
/** 説明を聞いて、案内が出る所まで進む。 */
async function toTask(lesson: Lesson) {
  await listen(lesson)
  await until(() => asked(lesson) !== null)
}

async function toBattle(lesson: Lesson) {
  lesson.attach()
  await listen(lesson)
  await toTask(lesson)
  lesson.depart()
  await toTask(lesson)
  lesson.takeRelic(LENS)
  await toTask(lesson)
  lesson.move(3)
  await listen(lesson)
  await until(() => lesson.getSnapshot().scene === 'battle')
  lesson.battleShown()
  lesson.coach.onIdle(state({ actionRevision: 0 }))
}

async function fight(lesson: Lesson, outcome: BattleOutcomeKind = 'Victory') {
  const steps = battleSteps()
  for (const [index, { wait: move, lines }] of steps.entries()) {
    if (lines.length > 0) await listen(lesson)
    await until(() => asked(lesson) !== null)
    if (!move) throw new Error('no move')
    const action: GuideAction = move.kind === 'play-card' ? { kind: 'play-card', cardId: move.cardId }
      : move.kind === 'potion' ? { kind: 'potion', potionId: move.potionId } : { kind: move.kind }
    expect(lesson.coach.allow(action)).toBe(true)
    if (index < steps.length - 1) lesson.coach.onIdle(state({ actionRevision: index + 1 }))
    else lesson.coach.onSettled(state({ outcome, actionRevision: 99, allies: [actor('a1', { definitionId: 'hero', currentHp: 66, maxHp: 80 })] }))
    await wait(0)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  server.slots.length = 0
  server.startTutorial.mockReset().mockResolvedValue(started)
  server.finishTutorial.mockReset().mockResolvedValue(undefined)
  port.stopVoice.mockClear()
  voiceWith(port)
})
afterEach(() => {
  vi.useRealTimers()
  voiceWith(null)
})

describe('練習の流れ', () => {
  it('大写しは、初めて名乗る 1 行だけ。続きはいつもの窓で話し、別れにも出さない', async () => {
    const { lesson } = open()
    const poses: [string | null, string | null][] = []
    const note = () => {
      const now = [lesson.getSnapshot().figure, lesson.tutor.getSnapshot().line?.text ?? null] as [string | null, string | null]
      if (now.join() !== poses[poses.length - 1]?.join()) poses.push(now)
    }
    lesson.subscribe(note)
    lesson.tutor.subscribe(note)
    lesson.attach()
    await listen(lesson)
    await until(() => lesson.getSnapshot().scene === 'map')
    expect(poses.filter(([figure]) => figure === 'close').map(([, text]) => text)).toEqual([null, HELLO[0].text, null])
    expect(poses.filter(([, text]) => text && text !== HELLO[0].text).map(([figure]) => figure)).not.toContain('close')
    expect(lesson.getSnapshot().figure).toBeNull()
  })

  it('森の輪 → 地図 → レリック → 地図 → 戦闘 → 報酬 → 見送り、と進み、終わったらメニューへ戻る', async () => {
    const { lesson, onExit, scenes, curtains } = open()
    await toBattle(lesson)
    expect(server.slots).toEqual(['tutorial'])
    // 戦場ができるまで、幕は下りたまま。
    expect(lesson.getSnapshot()).toMatchObject({ song: 'elite', wipe: { phase: 'cover' } })
    await wait(520)
    expect(lesson.getSnapshot()).toMatchObject({ song: 'elite', wipe: { phase: 'leave' } })
    expect(lesson.getSnapshot().trip?.run).toMatchObject({ relics: [LENS], currentNodeId: 3, activeBattle: started.run.activeBattle })
    await fight(lesson)
    expect(lesson.getSnapshot().trip?.run).toMatchObject({ currentHp: 66, activeBattle: null })
    await listen(lesson)

    await until(() => lesson.getSnapshot().scene === 'reward')
    await toTask(lesson)
    expect(asked(lesson)).toContain('まとめて受け取る')
    lesson.claim('gold')
    lesson.claim('potion')
    // カードパックは、開けて全部表にするまで待ってから、選び方を話す。
    await toTask(lesson)
    expect(asked(lesson)).toContain('カードを全部表に')
    await wait(20_000)
    expect(asked(lesson)).toContain('カードを全部表に')
    lesson.cardsDealt()
    await toTask(lesson)
    expect(asked(lesson)).toContain('好きなカード')
    lesson.claim({ card: LESSON_REWARD.cardChoices[0] })
    await toTask(lesson)
    expect(asked(lesson)).toContain('サモンカードをめくって')
    lesson.summonRevealed()
    await toTask(lesson)
    expect(asked(lesson)).toContain('「手に入れる」か「見送る」')
    lesson.claim('summon')
    expect((await listen(lesson)).join('')).not.toContain('見送っても')

    await listen(lesson)
    await until(() => onExit.mock.calls.length > 0)
    expect(scenes).toEqual(['arrive', 'map', 'relic', 'map', 'battle', 'reward', 'farewell'])
    expect(curtains).toEqual(['cover', 'leave'])
    expect(server.finishTutorial).toHaveBeenCalledExactlyOnceWith('alice', true)
    expect(onExit).toHaveBeenCalledTimes(1)
    // 最後まで終えた時だけ、話している声を少しかけて消す。それまでは、進行が声を止めることは無い。
    expect(port.stopVoice).toHaveBeenCalledExactlyOnceWith(300)
    expect(lesson.getSnapshot().trip?.run.gold).toBe(1300)
  })

  it('報酬はどの順に受け取ってもよく、同じ説明は 2 度しない。見送ると、後で見られることを教える', async () => {
    const { lesson } = open('off')
    await toBattle(lesson)
    await fight(lesson)
    await listen(lesson)
    await until(() => lesson.getSnapshot().scene === 'reward' && asked(lesson) !== null)
    // 先にカードパックを開けて、カードを取っても、残りを受け取るまで「まとめて受け取る」の案内が続く（説明はしない）。
    lesson.cardsDealt()
    await until(() => asked(lesson) !== null)
    expect(asked(lesson)).toContain('まとめて受け取る')
    expect(lesson.tutor.getSnapshot().line).toBeNull()
    lesson.claim({ card: LESSON_REWARD.cardChoices[1] })
    await until(() => asked(lesson) !== null)
    expect(asked(lesson)).toContain('まとめて受け取る')
    expect(lesson.tutor.getSnapshot().line).toBeNull()
    lesson.claim('potion')
    await until(() => asked(lesson) !== null)
    lesson.claim('gold')
    await toTask(lesson)
    lesson.summonRevealed()
    await toTask(lesson)
    lesson.summonPassed()
    expect((await listen(lesson)).join('')).toContain('見送っても')
  })

  it('先にカードパックを開けてあれば、開け方は話さずに、選び方へ進む', async () => {
    const { lesson } = open('off')
    await toBattle(lesson)
    await fight(lesson)
    await listen(lesson)
    // 動きを止めている時は、はじめから全部表になっている。
    await until(() => lesson.getSnapshot().scene === 'reward' && asked(lesson) !== null)
    lesson.cardsDealt()
    await until(() => asked(lesson) !== null)
    lesson.claim('gold')
    lesson.claim('potion')
    expect((await listen(lesson)).join('')).not.toContain('裏向き')
    await until(() => asked(lesson) !== null)
    expect(asked(lesson)).toContain('好きなカード')
  })

  it('話している間は、報酬を受け取れない（画面は、受け取りに失敗した扱いで元に戻る）', async () => {
    const { lesson } = open()
    await toBattle(lesson)
    await fight(lesson)
    await listen(lesson)
    await until(() => lesson.getSnapshot().scene === 'reward' && lesson.tutor.getSnapshot().line !== null)
    expect(() => lesson.claim('gold')).toThrow()
    expect(lesson.getSnapshot().reward.goldClaimed).toBe(false)
  })

  it('動きを止めている時は、幕を下ろさず、待ち時間も無い', async () => {
    const { lesson, curtains } = open('off')
    await toBattle(lesson)
    expect(curtains).toEqual([])
    expect(lesson.getSnapshot().scene).toBe('battle')
  })
})

describe('違う所を押した時', () => {
  it('おすすめでないレリック・強敵でない道には一言返して、選び直してもらう', async () => {
    const { lesson } = open('off')
    lesson.attach()
    await listen(lesson)
    // 話している間は、押しても進まない。
    await until(() => lesson.tutor.getSnapshot().line !== null)
    lesson.depart()
    expect(lesson.getSnapshot().scene).toBe('map')
    await toTask(lesson)
    lesson.depart()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    expect(lesson.takeRelic(LENS)).toBe(false)
    await toTask(lesson)
    expect(lesson.takeRelic('act1_start_01')).toBe(false)
    expect(asked(lesson)).toBe(NOT_NOW.relic)
    expect(lesson.takeRelic(LENS)).toBe(true)
    await toTask(lesson)
    lesson.move(4)
    expect(asked(lesson)).toBe(NOT_NOW.road)
    expect(lesson.getSnapshot().walking).toBe(false)
    lesson.notNow('pack')
    expect(asked(lesson)).toBe(NOT_NOW.pack)
    await wait(3000)
    expect(asked(lesson)).toBe(MAP_TASKS.move.band)
  })
})

describe('スキップ（今の話だけを飛ばす）', () => {
  /** 話が出て、スキップを受ける所まで待ってから、飛ばす。 */
  async function skipTalk(lesson: Lesson) {
    await until(() => lesson.tutor.getSnapshot().line !== null)
    await wait(SKIP_GUARD_MS)
    expect(lesson.skip()).toBe(true)
    await wait(0)
  }

  it('挨拶を飛ばしても、やめたことにはならない。地図の説明も飛ばすと、出発点を押す案内から続けられる', async () => {
    const { lesson, onExit, scenes } = open()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    expect(lesson.tutor.getSnapshot().line).toMatchObject({ text: HELLO[0].text })
    // 話し始めた直後の「スキップ」は、受けない（続けて押した分）。
    expect(lesson.skip()).toBe(false)
    expect(port.stopVoice).not.toHaveBeenCalled()
    // 名乗る 1 行 → 続きの挨拶 → 地図の説明、の 3 つの話を、1 つずつ飛ばす。
    await skipTalk(lesson)
    expect(port.stopVoice).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(lesson.tutor.getSnapshot().line).toMatchObject({ text: HELLO[1].text })
    expect(scenes).toEqual(['arrive'])
    await skipTalk(lesson)
    await until(() => lesson.getSnapshot().scene === 'map')
    await skipTalk(lesson)
    // 操作を待つ所は、説明を全部聞いた時と同じ状態から始まる（聞き直すこともできる）。
    expect(lesson.tutor.getSnapshot()).toMatchObject({ line: null, ask: { text: MAP_TASKS.depart.band, at: MAP_TASKS.depart.at, canRepeat: true, reply: false } })
    expect(lesson.tutor.listening).toBe(true)
    // 操作を待つ間は、飛ばす話が無い。
    expect(lesson.skip()).toBe(false)
    expect(port.stopVoice).toHaveBeenCalledTimes(3)
    lesson.depart()
    await until(() => lesson.getSnapshot().scene === 'relic')
    expect(server.finishTutorial).not.toHaveBeenCalled()
    expect(onExit).not.toHaveBeenCalled()
    expect(lesson.getSnapshot().failed).toBe(false)
  })

  it('戦闘の説明を全部飛ばしても、台本どおりの操作を 1 つずつ待ち、勝てば最後まで行って「済み」になる', async () => {
    const { lesson, onExit, scenes } = open()
    await toBattle(lesson)
    const steps = battleSteps()
    for (const [index, { wait: move, lines, band }] of steps.entries()) {
      if (lines.length > 0) await skipTalk(lesson)
      await until(() => asked(lesson) !== null)
      expect(asked(lesson)).toBe(band)
      if (!move) throw new Error('no move')
      const action: GuideAction = move.kind === 'play-card' ? { kind: 'play-card', cardId: move.cardId }
        : move.kind === 'potion' ? { kind: 'potion', potionId: move.potionId } : { kind: move.kind }
      expect(lesson.coach.allow(action)).toBe(true)
      if (index < steps.length - 1) lesson.coach.onIdle(state({ actionRevision: index + 1 }))
      else lesson.coach.onSettled(state({ outcome: 'Victory', actionRevision: 99, allies: [actor('a1', { definitionId: 'hero', currentHp: 66, maxHp: 80 })] }))
      await wait(0)
    }
    // 勝った後の話も飛ばすと、報酬の説明へ進む。
    await skipTalk(lesson)
    await until(() => lesson.getSnapshot().scene === 'reward')
    expect(scenes).toEqual(['arrive', 'map', 'relic', 'map', 'battle', 'reward'])
    expect(server.finishTutorial).not.toHaveBeenCalled()
    expect(onExit).not.toHaveBeenCalled()
  })

  it('終了した後・画面を離れた後は、何もしない', async () => {
    const { lesson } = open()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    await wait(SKIP_GUARD_MS)
    lesson.quit()
    port.stopVoice.mockClear()
    expect(lesson.skip()).toBe(false)
    expect(port.stopVoice).not.toHaveBeenCalled()
  })
})

describe('途中でやめる・つながらない', () => {
  it('終了すると、「済み」にせずに片付けて、1 度だけメニューへ戻る。話はもう進まない', async () => {
    const { lesson, onExit } = open()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    lesson.quit()
    lesson.quit()
    await wait(10_000)
    expect(server.finishTutorial).toHaveBeenCalledExactlyOnceWith('alice', false)
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(lesson.tutor.getSnapshot()).toEqual({ line: null, ask: null })
    expect(lesson.getSnapshot().failed).toBe(false)
  })

  it('片付けに失敗しても、メニューへは戻れる', async () => {
    server.finishTutorial.mockRejectedValue(new Error('offline'))
    const { lesson, onExit } = open()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    lesson.quit()
    await wait(0)
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  it('始められなかった時は知らせて、もう一度試せる', async () => {
    server.startTutorial.mockRejectedValueOnce(new Error('offline'))
    const { lesson, onExit } = open()
    lesson.attach()
    await wait(0)
    expect(lesson.getSnapshot()).toMatchObject({ failed: true, trip: null })
    lesson.retry()
    expect(lesson.getSnapshot().failed).toBe(false)
    await until(() => lesson.tutor.getSnapshot().line !== null)
    expect(server.startTutorial).toHaveBeenCalledTimes(2)
    // 始まった後の「もう一度」は、何もしない。
    lesson.retry()
    await wait(0)
    expect(server.startTutorial).toHaveBeenCalledTimes(2)
    expect(onExit).not.toHaveBeenCalled()
  })

  it('勝たずに戦闘が終わったら、報酬へは進まず、「済み」にもしない', async () => {
    const { lesson, onExit, scenes } = open('off')
    await toBattle(lesson)
    await fight(lesson, 'Defeat')
    await until(() => onExit.mock.calls.length > 0)
    expect(scenes).not.toContain('reward')
    expect(server.finishTutorial).toHaveBeenCalledExactlyOnceWith('alice', false)
  })

  it('画面が付け直されただけなら（StrictMode）、そのまま続く。本当に離れたら、戦闘の保存先を元に戻して止まる', async () => {
    const { lesson } = open()
    lesson.attach()
    lesson.detach()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    expect(server.startTutorial).toHaveBeenCalledTimes(1)
    expect(server.slots).toEqual(['tutorial'])

    lesson.detach()
    await wait(0)
    expect(server.slots).toEqual(['tutorial', null])
    expect(lesson.tutor.getSnapshot().line).toBeNull()
    await wait(10_000)
    expect(server.finishTutorial).not.toHaveBeenCalled()
  })

  it('練習のたびに、別の名前が付く（カードの配り直し・宝箱の演出が、2 度目もはじめから出る）', () => {
    expect(open().lesson.visit).not.toBe(open().lesson.visit)
  })
})

describe('声', () => {
  it('行と、違う物を押した時の一言は、声のステップ ID を持つ', async () => {
    const { lesson } = open()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    expect(lesson.tutor.getSnapshot().line).toMatchObject({ text: HELLO[0].text, voice: '0-1' })
    await listen(lesson)
    await toTask(lesson)
    expect(lesson.tutor.getSnapshot().ask).toMatchObject({ reply: false, voice: null })
    lesson.notNow('pack')
    expect(lesson.tutor.getSnapshot().ask).toMatchObject({ text: NOT_NOW.pack, reply: true, voice: 'notnow-pack' })
    lesson.depart()
    await toTask(lesson)
    lesson.takeRelic('practice_other')
    expect(lesson.tutor.getSnapshot().ask).toMatchObject({ text: NOT_NOW.relic, reply: true, voice: 'notnow-relic' })
    // 少しすると元の案内に戻る（声は付かない）。
    await wait(REACTION_MS)
    expect(lesson.tutor.getSnapshot().ask).toMatchObject({ reply: false, voice: null })
    // 話している間・操作を待っている間に、進行が声を止めることは無い（止めるのは、次の台詞と、やめた時だけ）。
    expect(port.stopVoice).not.toHaveBeenCalled()
  })

  it('終了すると、片付けの通信を待たずに、すぐ声を止める', async () => {
    server.finishTutorial.mockReturnValue(new Promise(() => undefined))
    const { lesson, onExit } = open()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    lesson.quit()
    expect(port.stopVoice).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(onExit).not.toHaveBeenCalled()
  })

  it('画面を離れた時も、声を止める', async () => {
    const { lesson } = open()
    lesson.attach()
    await until(() => lesson.tutor.getSnapshot().line !== null)
    lesson.detach()
    await wait(0)
    expect(port.stopVoice).toHaveBeenCalledTimes(1)
  })
})
