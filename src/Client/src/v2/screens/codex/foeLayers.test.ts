import { describe, expect, it } from 'vitest'
import { FOE_LAYERS, UNKNOWN_LAYER, foeLayers, layerName, layerNames, layerOrder } from './foeLayers'

describe('層の名前', () => {
  it('仮置きの名前は 5 つ（森の祠・第1層・虚飾の廃都・第2層・第3層）。分からないものは、最後に並ぶ', () => {
    expect(FOE_LAYERS.map(layer => layer.label)).toEqual(['森の祠', '第1層', '虚飾の廃都', '第2層', '第3層'])
    expect(layerName('shrine')).toBe('森の祠')
    expect(layerName(null)).toBe(UNKNOWN_LAYER)
    expect(layerNames([])).toBe(UNKNOWN_LAYER)
    expect(layerOrder([])).toBeGreaterThan(layerOrder(['act3']))
  })
})

describe('foeLayers（カタログの layers / patterns から読む）', () => {
  it('patterns の wa-forest-shrine は森の祠、legacy は第1層。layers の 2・3 は第2層・第3層', () => {
    expect(foeLayers({ layers: [1], patterns: ['wa-forest-shrine'] })).toEqual(['shrine'])
    expect(foeLayers({ layers: [1], patterns: ['legacy'] })).toEqual(['act1'])
    expect(foeLayers({ layers: [2], patterns: [] })).toEqual(['act2'])
    expect(foeLayers({ layers: [3], patterns: [] })).toEqual(['act3'])
  })

  it('虚飾の廃都（patterns の kyoshoku、または編成 enc_city_*）は虚飾の廃都だけに入れる（layers の 2 では二重に数えない）', () => {
    expect(foeLayers({ layers: [], patterns: ['kyoshoku'] })).toEqual(['ruins'])
    expect(foeLayers({ layers: [2], patterns: [], encounters: ['enc_city_early_a'] })).toEqual(['ruins'])
    expect(foeLayers({ layers: [2], patterns: ['kyoshoku'], encounters: ['enc_city_boss_a'] })).toEqual(['ruins'])
  })

  it('複数の層・パターンに出る相手は、全部の層に入る（並びは層の順）', () => {
    expect(foeLayers({ layers: [1, 2], patterns: ['legacy', 'wa-forest-shrine'] })).toEqual(['shrine', 'act1', 'act2'])
    expect(layerNames(['shrine', 'act2'])).toBe('森の祠・第2層')
    expect(layerOrder(['act2', 'shrine'])).toBe(layerOrder(['shrine']))
  })

  it('第1層に出るのに patterns が空・未知なら第1層。情報が無ければ推し量らない', () => {
    expect(foeLayers({ layers: [1], patterns: [] })).toEqual(['act1'])
    expect(foeLayers({ layers: [1], patterns: ['future-pattern'] })).toEqual(['act1'])
    expect(foeLayers({ layers: [], patterns: [] })).toEqual([])
    expect(foeLayers({})).toEqual([])
    expect(foeLayers(null)).toEqual([])
  })
})
