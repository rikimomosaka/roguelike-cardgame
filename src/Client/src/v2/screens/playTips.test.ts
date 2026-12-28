// キャラクター選択の「遊び方」: 選べる主人公の全員に 3 行ずつあり、古い用語・能力値や効果の数値を持ち込まない。
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PLAY_TIPS, playTipOf } from './playTips'

const folder = resolve(process.cwd(), '../Core/Data/Characters')
const characters = readdirSync(folder).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(readFileSync(resolve(folder, name), 'utf8')) as { id: string; hidden?: boolean })

describe('遊び方ひとこと', () => {
  it('組込のキャラクター（チュートリアル専用の人を除く）の全員に、文がある。いないキャラの文は無い', () => {
    const ids = characters.filter(character => !character.hidden).map(character => character.id).sort()
    expect(Object.keys(PLAY_TIPS).sort()).toEqual(ids)
  })

  it('1 人 3 行で、1 行は 32 字まで。句点で終わる', () => {
    for (const [id, tip] of Object.entries(PLAY_TIPS)) {
      expect(tip, id).toHaveLength(3)
      for (const line of tip) {
        expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(32)
        expect(line.endsWith('。'), `${id}: ${line}`).toBe(true)
      }
    }
  })

  it('古い用語と、能力値・効果の数値（2 桁の数・%・倍）を書かない', () => {
    const banned = /筋力|敏捷|脱力|脆弱|パワー|エリート|コンボゲージ|先制行動|呪い|\d{2}|[%％]|倍/
    for (const [id, tip] of Object.entries(PLAY_TIPS)) for (const line of tip) expect(banned.test(line), `${id}: ${line}`).toBe(false)
  })

  it('文の無いキャラ（管理画面で足した人など）は null', () => {
    expect(playTipOf('default')).toBe(PLAY_TIPS.default)
    expect(playTipOf('someone_new')).toBeNull()
    expect(playTipOf(null)).toBeNull()
  })
})
