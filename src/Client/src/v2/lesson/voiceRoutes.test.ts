// チュートリアルの声が鳴る道筋: 対応表の 78 件は、どれも、どこかの台詞から鳴る。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TUTORIAL_BATTLE_ROWS, TUTORIAL_LATER_SCENE, TUTORIAL_OFFER_SCENE } from '../../dialogue/scripts/tutorialBattle'
import type { GuideAction } from '../battle/guide'
import { state } from '../battle/testBattle'
import { BattleCoach } from './coach'
import {
  FAREWELL, HELLO, MAP_TASKS, NOT_NOW, NOT_NOW_VOICE, PASSED, REWARD_END, REWARD_TASKS, SET_OUT, TODAY, VICTORY, battleSteps, type BattleStep,
} from './lessonScript'
import { Tutor, type Line } from './tutor'
import { VOICE_LINES, voiceSrc } from './voiceLines'

const steps = battleSteps()
/** 話す窓に出る行（「聞き直す」でだけ話す行も含む）。 */
const LINES: Line[] = [
  ...HELLO, TODAY, ...Object.values(MAP_TASKS).flatMap(task => [...task.lines]), ...SET_OUT, ...steps.flatMap(step => step.told), ...VICTORY,
  ...Object.values(REWARD_TASKS).flatMap(task => [...task.lines]), PASSED, REWARD_END, ...FAREWELL,
]

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** その行で待っている所で、違う操作を順にして、返ってきた一言の声を集める。 */
function reactions(id: string, actions: readonly GuideAction[]): (string | null)[] {
  const step = steps.find(entry => entry.id === id)
  if (!step?.wait) throw new Error(`no step ${id}`)
  const tutor = new Tutor()
  const coach = new BattleCoach(tutor)
  coach.onIdle(state({ actionRevision: 3 }))
  void coach.follow(step as BattleStep & { wait: NonNullable<BattleStep['wait']> }).catch(() => undefined)
  return actions.map(action => {
    expect(coach.allow(action)).toBe(false)
    const { ask } = tutor.getSnapshot()
    expect(ask?.reply).toBe(true)
    return ask?.voice ?? null
  })
}

const wrongCard: GuideAction = { kind: 'play-card', cardId: 'universal_basic_defense' }

describe('声が鳴る道筋', () => {
  it('話す窓の行は、台本の 1-17b のほかは、どれも声がある。同じ声を 2 つの行に使わない', () => {
    const silent = LINES.filter(line => !voiceSrc(line.voice))
    expect(silent.map(line => line.voice)).toEqual(['1-17b'])
    const voices = LINES.map(line => line.voice).filter(voice => voiceSrc(voice))
    expect(new Set(voices).size).toBe(voices.length)
    expect(voices).toHaveLength(66)
  })

  it('戦闘の行の声は、台本の行の id のまま', () => {
    const rows = new Set(TUTORIAL_BATTLE_ROWS.map(row => row.id))
    const spoken = [...HELLO, ...SET_OUT, ...steps.flatMap(step => step.told), ...VICTORY, ...FAREWELL]
    for (const line of spoken) expect(rows.has(line.voice ?? ''), line.text).toBe(true)
    // 奥義の後の 3 枚と READY の説明（3-4〜3-7）は、「聞き直す」を押した時に話す。
    const review = steps.filter(step => step.lines.length === 0).flatMap(step => step.told.map(line => line.voice))
    expect(review).toEqual(['3-4', '3-5', '3-6', '3-7'])
  })

  it('地図・レリック・報酬で違う物を押した時の一言は、5 つとも声がある', () => {
    expect(Object.keys(NOT_NOW_VOICE)).toEqual(Object.keys(NOT_NOW))
    expect(Object.values(NOT_NOW_VOICE).map(voice => VOICE_LINES.get(voice))).toEqual(['069', '070', '071', '072', '073'])
  })

  it('戦闘で違う操作をした時の、言葉が決まっている一言は、声がある（カードの名前が入る一言は、声なし）', () => {
    // 「小突き」を待っている所（戦技は、この後で使う）。
    expect(reactions('1-5', [{ kind: 'auto' }, { kind: 'pack' }, { kind: 'tactical' }, wrongCard, { kind: 'ready' }]))
      .toEqual(['react-auto', 'react-pack', 'react-later-skill', null, null])
    // ポーションを待っている所。
    expect(reactions('3-0b', [{ kind: 'pack' }, wrongCard])).toEqual(['react-potion-hint', 'react-potion-hint'])
    // 間違いが 5 回目になると、「こら～！！！」。
    expect(reactions('1-5', [wrongCard, wrongCard, wrongCard, wrongCard, wrongCard]).at(-1)).toBe('react-shout')
  })

  it('初めての人へのお誘いの 2 行は、step の名前（offer・later）が、そのまま声の ID', () => {
    expect(TUTORIAL_OFFER_SCENE.lines).toHaveLength(1)
    expect(TUTORIAL_LATER_SCENE.lines).toHaveLength(1)
    expect([VOICE_LINES.get('offer'), VOICE_LINES.get('later')]).toEqual(['001', '002'])
    const offer = readFileSync(resolve(process.cwd(), 'src/v2/lesson/LessonOffer.tsx'), 'utf8').replace(/\r\n/g, '\n')
    expect(offer).toContain("useSpokenVoice(step === 'offer' || step === 'later' ? { key: step, voice: step } : null)")
  })

  it('対応表の 78 件は、どれも、どこかの台詞から鳴る（鳴らない番号が無い）', () => {
    const reached = new Set([
      'offer', 'later',
      ...LINES.map(line => line.voice),
      ...Object.values(NOT_NOW_VOICE),
      ...reactions('1-5', [{ kind: 'auto' }, { kind: 'pack' }, { kind: 'tactical' }]),
      ...reactions('3-0b', [{ kind: 'pack' }]),
      ...reactions('1-5', [wrongCard, wrongCard, wrongCard, wrongCard, wrongCard]),
    ].filter((voice): voice is string => !!voiceSrc(voice)))
    expect([...VOICE_LINES.keys()].filter(step => !reached.has(step))).toEqual([])
    expect(reached.size).toBe(78)
  })
})
