import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FOE_LAYERS, SHRINE_FOES, UNKNOWN_LAYER, foeLayer, layerName, layerOrder } from './foeLayers'

/** 組込データ（src/Core/Data）を読む。BOM は外す。 */
const DATA = path.resolve(process.cwd(), '..', 'Core', 'Data')
const unmarked = (text: string) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
const readAll = <T,>(folder: string): T[] => readdirSync(path.join(DATA, folder))
  .filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(unmarked(readFileSync(path.join(DATA, folder, name), 'utf8'))) as T)

type Encounter = { id: string; act: number; firstActPool?: string; enemyIds: string[] }
type Enemy = { id: string; act: number }

describe('層の名前', () => {
  it('仮置きの名前は 4 つ（森の祠・第1層・第2層・第3層）。分からない層は、最後に並ぶ', () => {
    expect(FOE_LAYERS.map(layer => layer.label)).toEqual(['森の祠', '第1層', '第2層', '第3層'])
    expect(layerName('shrine')).toBe('森の祠')
    expect(layerName(null)).toBe(UNKNOWN_LAYER)
    expect(layerOrder(null)).toBeGreaterThan(layerOrder('act3'))
  })

  it('第1層の相手は、森の祠の組にいれば「森の祠」、いなければ「第1層」。第2層・第3層は幕の番号のまま', () => {
    expect(foeLayer({ id: 'vow_lion', act: 1 })).toBe('shrine')
    expect(foeLayer({ id: 'jaw_worm', act: 1 })).toBe('act1')
    expect(foeLayer({ id: 'act2_boss', act: 2 })).toBe('act2')
    expect(foeLayer({ id: 'act3_boss', act: 3 })).toBe('act3')
  })

  it('幕の番号が無い・カタログに無い相手の層は、推し量らない', () => {
    expect(foeLayer({ id: 'vow_lion' })).toBeNull()
    expect(foeLayer({ id: 'x', act: 0 })).toBeNull()
    expect(foeLayer(null)).toBeNull()
  })
})

describe('森の祠の相手の写し（SHRINE_FOES）は、組込の出現定義と同じ', () => {
  const encounters = readAll<Encounter>('Encounters')
  const enemies = readAll<Enemy>('Enemies')
  const poolOf = (encounter: Encounter) => encounter.firstActPool ?? 'legacy'
  const inPool = (pool: string) => new Set(encounters.filter(encounter => encounter.act === 1 && poolOf(encounter) === pool).flatMap(encounter => encounter.enemyIds))

  it('firstActPool が wa-forest-shrine の組に入っている敵と、過不足なく一致する', () => {
    expect([...SHRINE_FOES].sort()).toEqual([...inPool('wa-forest-shrine')].sort())
  })

  it('森の祠と従来の第1層の両方に出る敵はいない（いれば、層を 1 つに決められない）', () => {
    const legacy = inPool('legacy')
    expect([...SHRINE_FOES].filter(id => legacy.has(id))).toEqual([])
  })

  it('写しにある敵は、どれも第1層の敵として実在する', () => {
    const acts = new Map(enemies.map(enemy => [enemy.id, enemy.act]))
    expect([...SHRINE_FOES].filter(id => acts.get(id) !== 1)).toEqual([])
  })

  it('組込の敵は、全部どれかの層に入る', () => {
    expect(enemies.filter(enemy => foeLayer(enemy) === null).map(enemy => enemy.id)).toEqual([])
  })
})
