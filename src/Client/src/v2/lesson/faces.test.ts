// 案内役の立ち絵と、叫ぶ字の大きさ。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TUTORIAL_BATTLE_ROWS } from '../../dialogue/scripts/tutorialBattle'
import { TSUKASA_EXPRESSIONS } from '../../presentation/assets'
import { LESSON_FACES, STANDING, STANDING_FACE, STANDING_FOOT, standingOf } from './faces'
import { shoutSize } from './shoutSize'

const lesson = resolve(process.cwd(), 'src/v2/lesson')
/** 練習のプログラムで、表情を決めている行に出てくる言葉。 */
const written = readdirSync(lesson).filter(name => /\.tsx?$/.test(name) && !/\.test\.|^faces/.test(name))
  .flatMap(name => readFileSync(resolve(lesson, name), 'utf8').split('\n').filter(row => /\bface\b/i.test(row)))
  .flatMap(row => [...row.matchAll(/'(\w+)'/g)].map(found => found[1]))
/** 練習のプログラムと台本に出てくる表情。 */
const used = new Set([...TUTORIAL_BATTLE_ROWS.map(row => row.expression), ...written.filter(word => Object.hasOwn(TSUKASA_EXPRESSIONS, word))])

describe('案内役の立ち絵', () => {
  it('練習に出てくる表情は、全部先に読む（使わない表情は読まない）', () => {
    expect([...used].sort()).toEqual([...LESSON_FACES].sort())
  })

  it('どの表情にも、頭から足まである絵がある', () => {
    for (const face of LESSON_FACES) {
      const file = resolve(process.cwd(), 'public', standingOf(face).replace(/^\//, '').replace(/\?.*$/, ''))
      expect(existsSync(file), face).toBe(true)
    }
    expect(STANDING_FOOT.y).toBeLessThan(STANDING.height)
    expect(STANDING_FACE.y).toBeLessThan(STANDING.height / 4)
  })
})

describe('叫ぶ字', () => {
  it('窓の幅か高さの、先に届く方いっぱいまで大きくなる', () => {
    // 「つかさだよ～！」= 7 文字、「こら～！！！」= 6 文字。
    expect(shoutSize(7, 1100, 186)).toBe(156)
    expect(shoutSize(7, 700, 186)).toBe(100)
    expect(shoutSize(6, 720, 92)).toBe(77)
    for (const [letters, width, height] of [[7, 1100, 186], [7, 700, 186], [6, 720, 92], [1, 300, 40], [0, 300, 40]]) {
      const size = shoutSize(letters, width, height)
      expect(size * letters).toBeLessThanOrEqual(width)
      expect(size).toBeLessThan(height)
      expect(size).toBeGreaterThan(20)
    }
  })
})
