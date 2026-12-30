import { expect, it } from 'vitest'
import { blank, index, readable } from './model'

it('レリックの検査結果は文書名と編集欄の効果番号で案内する', () => {
  const relic = blank('relics', 'relic_0001')
  relic.document.name = '試作の護符'
  const docs = index([relic])
  const message = (detail: string) =>
    readable(`relics/relic_0001\u3000Embedded relic 'relic_0001' ${detail}`, docs)

  expect(message('is marked implemented but has no effects.'))
    .toBe('レリック「試作の護符」\u3000の効果が空です。「効果」に 1 つ以上足すか、「実装済み」を無効にしてください。')
  expect(message('effects[0]: trigger is required for every implemented relic effect.'))
    .toContain('の効果 #1 の「発動タイミング」を選んでください。')
  expect(message('effects[1]: action is required.'))
    .toContain('の効果 #2 の「効果種別」を選んでください。')
  expect(message("effects[2]: action 'attack' is not supported for trigger 'OnPickup' by the current Core."))
    .toContain('の効果 #3: 効果種別「attack」は、発動タイミング「OnPickup」では使えません。')
  expect(message("effects[3]: trigger 'OnMoon' is not supported by the current Core."))
    .toContain('の効果 #4: 発動タイミング「OnMoon」は、まだ使えません。')
  expect(message('effects[10]: unknown detail.'))
    .toBe('レリック「試作の護符」\u3000の効果 #11: unknown detail.')
})
