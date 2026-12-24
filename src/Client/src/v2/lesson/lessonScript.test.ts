// チュートリアルの台詞。v1 の台本が書き替わった時に、この画面と合わない所へ気づけるようにする。
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TUTORIAL_BATTLE_ROWS, TUTORIAL_WAITS } from '../../dialogue/scripts/tutorialBattle'
import {
  FAREWELL, HELLO, MAP_TASKS, NOT_NOW, PASSED, REWARD_END, REWARD_TASKS, SET_OUT, TODAY, VICTORY, battleSteps, linesOf, spotOf,
} from './lessonScript'
import { LENS, LESSON_RELICS, LESSON_REWARD } from './practice'
import { paginate } from '../ui/pages'
import type { Line } from './tutor'

const steps = battleSteps()
const tasks = [...Object.values(MAP_TASKS), ...Object.values(REWARD_TASKS)]
const LINES: Line[] = [
  ...HELLO, TODAY, ...SET_OUT, ...steps.flatMap(step => step.told), ...VICTORY, ...tasks.flatMap(task => [...task.lines]), PASSED, REWARD_END, ...FAREWELL,
]
/** この画面の部品の CSS（注目する所の名前が、本当にあるか）。 */
const code = [
  'battle/Actor.tsx', 'battle/Controls.tsx', 'battle/Combo.tsx', 'battle/Hand.tsx', 'battle/PackShelf.tsx', 'battle/layers.tsx',
  'run/RunHeader.tsx', 'run/WorldMap.tsx', 'run/RewardLayer.tsx', 'run/CardDeal.tsx', 'run/RelicChoice.tsx', 'run/SummonReveal.tsx', 'ui/items.tsx', 'ui/kv.tsx',
].map(file => readFileSync(resolve(process.cwd(), 'src/v2', file), 'utf8')).join('\n')
const data = (folder: string, id: string) => resolve(process.cwd(), '../Core/Data', folder, `${id}.json`)

describe('台詞', () => {
  it('台本の行は、この画面に無い「行動の再生」の説明を除いて、全部 1 度ずつ話す', () => {
    const rows = TUTORIAL_BATTLE_ROWS.map(row => row.id)
    const spoken = [...HELLO, ...SET_OUT, ...steps.flatMap(step => step.told), ...VICTORY, ...FAREWELL]
    expect(spoken).toHaveLength(rows.length - 1)
    expect(LINES.some(line => line.text.includes('再生'))).toBe(false)
  })

  it('従来の画面だけの言い方（枠が光る・メインメニュー・バックパックを開く）は出てこない', () => {
    for (const { text } of LINES) expect(text).not.toMatch(/枠が光|メインメニュー|バックパックを開|バッグにしま/)
    expect(LINES.some(line => line.text.includes('上に金の宝石が付く'))).toBe(true)
  })

  it('長い行は、話す窓の 3 行ごとのページに分かれる。どこも抜けず、多くても 3 ページ（いちばん狭い、文字の大きい時でも）', () => {
    const width = 27
    const measure = (text: string) => {
      const starts = [0]
      for (let i = 1; i < text.length; i++) if (text[i - 1] === '\n' || (i - starts[starts.length - 1] >= width && text[i] !== '\n')) starts.push(i)
      return starts
    }
    for (const { text, shout } of LINES) {
      const pages = paginate(text, shout ? 2 : 3, measure)
      expect(pages.map(page => page.text).join(''), text).toBe(text)
      expect(pages.length, text).toBeLessThanOrEqual(3)
      for (const page of pages) expect(page.shown.trim(), text).not.toBe('')
    }
    expect(LINES.some(({ text }) => paginate(text, 3, measure).length > 1)).toBe(true)
    for (const text of [...Object.values(NOT_NOW), ...steps.map(step => step.band), ...tasks.map(task => task.band)]) expect(text.length, text).toBeGreaterThan(3)
  })

  it('知らない行・知らない注目は、投げて気づかせる', () => {
    expect(() => linesOf('9-9')).toThrow('unknown tutorial rows')
    expect(() => linesOf('1-5', '1-1')).toThrow('unknown tutorial rows')
    expect(() => spotOf('敵の影')).toThrow('unknown tutorial focus')
    expect(spotOf(null)).toBeNull()
  })
})

describe('戦闘の区切り', () => {
  it('操作を待つ行ごとに区切られ、どれも待つ操作と案内を持つ', () => {
    expect(steps.map(step => step.id)).toEqual(Object.keys(TUTORIAL_WAITS))
    for (const step of steps) {
      expect(step.wait).toEqual(TUTORIAL_WAITS[step.id])
      expect(step.band.length).toBeGreaterThan(0)
      expect(step.told.length).toBeGreaterThan(0)
    }
  })

  it('奥義の後の 3 枚と READY は、黙って案内だけを出す。聞き直せば、説明もある', () => {
    const quiet = steps.filter(step => step.lines.length === 0)
    expect(quiet.map(step => step.id)).toEqual(['3-4', '3-5', '3-6', '3-7'])
    expect(quiet.every(step => step.told.length === 1)).toBe(true)
  })
})

describe('注目する所', () => {
  const spots = [...LINES.map(line => line.at), ...steps.map(step => step.at), ...tasks.map(task => task.at)].filter(at => at != null)

  it('どれも、正しい選び方で書いてある', () => {
    expect(spots.length).toBeGreaterThan(40)
    for (const at of spots) expect(() => document.querySelector(at), at).not.toThrow()
  })

  it('どの部品も、この画面に本当にある', () => {
    const names = new Set(spots.flatMap(at => at.match(/\.kv-[\w-]+/g) ?? []))
    expect(names.size).toBeGreaterThan(15)
    for (const name of names) expect(code.includes(name.slice(1)), name).toBe(true)
  })

  it('操作を待つカード・ポーション・レリックは、ゲームに本当にある', () => {
    for (const wait of Object.values(TUTORIAL_WAITS)) {
      if (wait.kind === 'play-card') expect(existsSync(data('Cards', wait.cardId)), wait.cardId).toBe(true)
      if (wait.kind === 'potion') expect(existsSync(data('Potions', wait.potionId)), wait.potionId).toBe(true)
    }
    for (const id of LESSON_REWARD.cardChoices) expect(existsSync(data('Cards', id)), id).toBe(true)
    expect(existsSync(data('Potions', LESSON_REWARD.potionId!))).toBe(true)
    for (const id of LESSON_RELICS) expect(existsSync(data('Relics', id)) || existsSync(data('RelicsActStart', id)), id).toBe(true)
  })

  it('おすすめのレリックは真ん中にあり、報酬の候補が 1 枚増えている', () => {
    expect(LESSON_RELICS.indexOf(LENS)).toBe(1)
    expect(LESSON_REWARD.cardChoices).toHaveLength(4)
  })
})
