// 商人の店員の文: 虚飾の廃都だけが機械で、ほかの層と旧セーブは今までの商人。
import { describe, expect, it } from 'vitest'
import { MERCHANT_LINES, merchantLines, type MerchantLines } from './merchantLines'

const { human, machine } = MERCHANT_LINES
const firstAct = { id: 'wa-forest-shrine', name: '森の祠' }
/** その店員が話す文の全部（足りない額は 150）。 */
const spoken = ({ refused, classic, ...rest }: MerchantLines): string[] => [...Object.values(rest), refused(150), ...Object.values(classic)]

describe('商人の店員の文', () => {
  it.each([
    [2, 'kyoshoku', 'machine'],
    [2, undefined, 'human'], [2, null, 'human'], [2, 'legacy', 'human'],
    [1, undefined, 'human'], [1, 'kyoshoku', 'human'],
    [3, undefined, 'human'], [3, 'kyoshoku', 'human'],
  ] as const)('第%i層・地図のパターン %s の店員は %s', (currentAct, patternId, clerk) => {
    expect(merchantLines({ currentAct, firstAct }, { patternId })).toBe(MERCHANT_LINES[clerk])
  })

  it('地図が届いていない時と、第1層のパターンが無い旧セーブは、今までの商人', () => {
    expect(merchantLines({ currentAct: 2 })).toBe(human)
    expect(merchantLines({ currentAct: 1 }, {})).toBe(human)
  })

  it('今までの商人の文は、変えない', () => {
    expect(spoken(human)).toEqual([
      '「いらっしゃい！ 気になる品を手に取ってみな。」', '「まいどあり！ ほかにも見ていくかい？」', 'この店では、もう頼みました', '「カードの削除には、あと150ゴールド足りないね。」',
      'いらっしゃいませ。', 'こちらをお買い上げになりますか？', 'ありがとうございます。',
    ])
  })

  it('機械の店員は、どの場面にも自分の文を持つ。人の口調・薬屋の口上・街の名乗りは言わない', () => {
    const lines = spoken(machine)
    expect(lines).toHaveLength(spoken(human).length)
    for (const line of lines) {
      expect(line).not.toBe('')
      expect(spoken(human)).not.toContain(line)
      expect(line).not.toMatch(/いらっしゃい|まいど|ありがとう|お買い上げ|かい？|みな。|ないね|頼みました|！|ポーション|薬|ネオン/)
    }
  })

  it.each([1, 150, 1250])('足りない額 %i は、どちらの店員の文にもそのまま入る', lack => {
    for (const { refused } of [human, machine]) expect(refused(lack)).toContain(`あと${lack}ゴールド`)
  })
})
