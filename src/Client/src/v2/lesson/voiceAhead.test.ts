// 声の先読み: 今の台詞の、次に話す台詞。
import { describe, expect, it } from 'vitest'
import { FIRST_VOICE, voiceAfter } from './voiceAhead'
import { VOICE_LINES, voiceSrc } from './voiceLines'

/** 最初の台詞から、次の台詞を順にたどる。 */
function walk(from: string): string[] {
  const steps = [from]
  for (let next = voiceAfter(from); next; next = voiceAfter(next)) {
    if (steps.includes(next)) throw new Error(`同じ台詞へ戻った: ${next}`)
    steps.push(next)
  }
  return steps
}

describe('次に話す台詞', () => {
  it('最初の台詞（つかさだよ～！）から最後の台詞まで、ふつうに進めた時の順に 1 本でつながる', () => {
    const steps = walk(FIRST_VOICE)
    expect(steps[0]).toBe('0-1')
    expect(steps.at(-1)).toBe('4-5')
    // 番号の順（003〜068）から、「聞き直す」でだけ話す 4 件（051〜054）を除いた 62 件。
    const numbers = steps.map(step => VOICE_LINES.get(step))
    expect(numbers).toEqual([...numbers].sort())
    expect(steps).toHaveLength(62)
    for (const aside of ['3-4', '3-5', '3-6', '3-7']) expect(steps).not.toContain(aside)
    for (const step of steps) expect(voiceSrc(step), step).not.toBeNull()
  })

  it('奥義の説明（3-2）の次は、勝った時の台詞。声の無い 1-17b は、とばす', () => {
    expect(voiceAfter('3-2')).toBe('4-1')
    expect(voiceAfter('1-17')).toBe('1-18')
    expect(voiceAfter('today')).toBe('map-depart-1')
    expect(voiceAfter('map-move')).toBe('0-4')
    expect(voiceAfter('0-4')).toBe('1-1')
  })

  it('お誘いの次は、断った時の一言。違う操作への一言・最後の台詞・知らない台詞の次は、無い', () => {
    expect(voiceAfter('offer')).toBe('later')
    for (const step of ['later', '4-5', 'react-auto', 'notnow-relic', '3-5', 'unknown', null, undefined]) expect(voiceAfter(step), String(step)).toBeNull()
  })
})
