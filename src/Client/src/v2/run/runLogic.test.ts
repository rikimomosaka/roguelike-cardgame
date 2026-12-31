import { describe, expect, it } from 'vitest'
import type { MapDto, RunSnapshotDto, RunStateDto } from '../../api/types'
import {
  activeLayer, canEnterStart, canReopenHere, eventSelectionPending, isRunResult, layoutMap, mapBox, nodeJitter,
  reachableNodeIds, relicsAround, relicsShown, requiredChoicePending, rewardFan, shownKind, travelledEdges,
} from './runLogic'
import { roadAt, roadStones } from './roads'
import { fieldsAhead, scenePlace } from './scenePlace'
import { choicesSide, placeOf } from '../world/places'
import { rougeAdOf } from '../world/rougeSpots'
import { actWipe, battleWipe, paintWipe } from './wipes'

const map: MapDto = {
  startNodeId: 0,
  bossNodeId: 5,
  nodes: [
    { id: 0, row: 0, column: 2, kind: 'Start', outgoingNodeIds: [1, 2] },
    { id: 1, row: 1, column: 1, kind: 'Enemy', outgoingNodeIds: [3] },
    { id: 2, row: 1, column: 3, kind: 'Unknown', outgoingNodeIds: [3, 4] },
    { id: 3, row: 2, column: 1, kind: 'Rest', outgoingNodeIds: [5] },
    { id: 4, row: 2, column: 4, kind: 'Elite', outgoingNodeIds: [5] },
    { id: 5, row: 3, column: 2, kind: 'Boss', outgoingNodeIds: [] },
  ],
}

function snapshot(run: Partial<RunStateDto>): RunSnapshotDto {
  return {
    map,
    run: {
      schemaVersion: 10, currentAct: 1, currentNodeId: 0, visitedNodeIds: [0], unknownResolutions: {},
      characterId: 'default', currentHp: 70, maxHp: 80, gold: 1000, deck: [], backpack: { width: 3, height: 3, items: [] },
      activeBattle: null, activeReward: null, activeMerchant: null, activeEvent: null, activeRestPending: false,
      activeRestCompleted: false, relics: [], playSeconds: 0, progress: 'InProgress', savedAtUtc: '',
      activeActStartRelicChoice: null, ...run,
    },
  }
}

const reward: RunStateDto['activeReward'] = {
  gold: 10, goldClaimed: false, potionId: null, potionClaimed: false, cardChoices: [], cardStatus: 'Pending',
  relicId: null, relicClaimed: false, isBossReward: false, rerollUsed: false, rerollAvailable: false,
}
const event: NonNullable<RunStateDto['activeEvent']> = {
  eventId: 'x', name: 'x', startMessage: '', choices: [], chosenIndex: null,
}

describe('どの窓を開くか', () => {
  it('戦闘中は何も開かない', () => {
    const { run } = snapshot({ activeBattle: { encounterId: 'e', enemies: [], outcome: 'Pending' }, activeReward: reward })
    expect(activeLayer(run, {})).toBeNull()
  })

  it('閉じた窓は開き直すまで出さないが、開き直せる物として残る', () => {
    const { run } = snapshot({ activeReward: reward })
    expect(activeLayer(run, {})).toBe('reward')
    expect(activeLayer(run, { reward: true })).toBeNull()
    expect(canReopenHere(run)).toBe(true)
    expect(canReopenHere(snapshot({}).run)).toBe(false)
  })

  it('イベントで報酬を得た時は、結果を読んでから報酬を開く', () => {
    const { run } = snapshot({ activeReward: reward, activeEvent: { ...event, chosenIndex: 0 } })
    expect(activeLayer(run, {})).toBe('event')
    expect(activeLayer(run, { event: true })).toBe('reward')
  })

  it('カードを選び終えるまで、閉じたイベントもまた出す', () => {
    const { run } = snapshot({
      activeEvent: { ...event, chosenIndex: 0, pendingRelicSelection: { lose: false, prompt: '', relicIds: ['a'] } },
    })
    expect(eventSelectionPending(run)).toBe(true)
    expect(activeLayer(run, { event: true })).toBe('event')
  })
})

describe('進める所', () => {
  it('訪れた今のマスから、つながるマスへ進める', () => {
    expect(reachableNodeIds(snapshot({}))).toEqual([1, 2])
    expect(reachableNodeIds(snapshot({ currentNodeId: 2, visitedNodeIds: [0, 2] }))).toEqual([3, 4])
  })

  it('出発点に触れるまでは進めない', () => {
    const fresh = snapshot({ visitedNodeIds: [] })
    expect(canEnterStart(fresh)).toBe(true)
    expect(reachableNodeIds(fresh)).toEqual([])
    expect(canEnterStart(snapshot({}))).toBe(false)
  })

  it('選び終えていない物があると進めない。受け取っていない報酬は進むのを止めない', () => {
    expect(reachableNodeIds(snapshot({ activeEvent: event }))).toEqual([])
    expect(reachableNodeIds(snapshot({ activeRestPending: true }))).toEqual([])
    expect(reachableNodeIds(snapshot({ activeRestPending: true, activeRestCompleted: true }))).toEqual([1, 2])
    expect(reachableNodeIds(snapshot({ activeReward: reward }))).toEqual([1, 2])
    expect(requiredChoicePending(snapshot({ activeActStartRelicChoice: { relicIds: ['a'] } }).run)).toBe(true)
  })

  it('終わったランでは進めない', () => {
    expect(reachableNodeIds(snapshot({ progress: 'GameOver' }))).toEqual([])
  })
})

describe('地図の見せ方', () => {
  it('？の中身は、訪れた後か見えている時だけ出す', () => {
    const unknown = map.nodes[2]
    expect(shownKind(unknown, snapshot({ unknownResolutions: { 2: 'Merchant' } }).run)).toBe('Unknown')
    expect(shownKind(unknown, snapshot({ unknownResolutions: { 2: 'Merchant' }, unknownRoomsRevealed: true }).run)).toBe('Merchant')
    expect(shownKind(unknown, snapshot({ unknownResolutions: { 2: 'Merchant' }, visitedNodeIds: [0, 2] }).run)).toBe('Merchant')
  })

  it('歩いた道だけを金の石でつなぐ', () => {
    expect([...travelledEdges(snapshot({ currentNodeId: 3, visitedNodeIds: [0, 2, 3] }))]).toEqual(['0>2', '2>3'])
  })

  it('段は左から右、出発点とボスは縦の中央。同じ地図はいつも同じ並び', () => {
    const box = { left: 100, top: 80, width: 900, height: 480 }
    const points = layoutMap(map, box)
    expect(points.get(0)).toEqual({ x: 100, y: 320 })
    expect(points.get(5)).toEqual({ x: 1000, y: 320 })
    expect(points.get(1)!.x).toBeLessThan(points.get(3)!.x)
    expect(points.get(1)!.y).toBeLessThan(points.get(2)!.y)
    expect(layoutMap(map, box)).toEqual(points)
  })

  it('ずれは -1〜1 に収まる', () => {
    for (let id = 0; id < 200; id++) {
      expect(Math.abs(nodeJitter(id, 1))).toBeLessThanOrEqual(1)
    }
  })

  it('地図は、小さい舞台でも大きい舞台でも、上の帯と下の凡例に重ならない', () => {
    for (const stage of [{ width: 1280, height: 720 }, { width: 1584, height: 720 }, { width: 1280, height: 1024 }]) {
      const box = mapBox(stage)
      expect(box.top).toBeGreaterThan(54 + 40)
      expect(box.top + box.height).toBeLessThan(stage.height - 110)
      expect(box.left + box.width).toBeLessThan(stage.width - 40)
    }
  })

  it('道は両端のマスをつなぎ、石は印の大きさの分だけ離れた所から等しい間で並ぶ', () => {
    const from = { x: 0, y: 0 }
    const to = { x: 100, y: 40 }
    expect(roadAt(from, to, 3, 0)).toEqual(from)
    expect(roadAt(from, to, 3, 1)).toEqual(to)
    const stones = roadStones({ from, to, gaps: [20, 30], seed: 3 }, 12)
    expect(Math.hypot(stones[0].x, stones[0].y)).toBeCloseTo(20, 0)
    const last = stones[stones.length - 1]
    expect(Math.hypot(last.x - 100, last.y - 40)).toBeCloseTo(30, 0)
    const steps = stones.slice(1).map((stone, i) => Math.hypot(stone.x - stones[i].x, stone.y - stones[i].y))
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(1.5)
    // 印どうしが近すぎる時は、石を置かない。
    expect(roadStones({ from, to: { x: 30, y: 0 }, gaps: [20, 20], seed: 1 }, 12)).toEqual([])
  })
})

describe('rewardFan（報酬のカードの並べ方）', () => {
  const width = ({ scale, gap }: ReturnType<typeof rewardFan>, count: number) => count * 112 * scale + gap * (count - 1)

  it('何枚でも、並びが窓の幅に収まる', () => {
    for (let count = 1; count <= 8; count++) expect(width(rewardFan(count), count)).toBeLessThanOrEqual(620)
  })

  it('枚数が少ない時に大きくなりすぎず、増えるほど小さくなる', () => {
    const scales = [1, 2, 3, 4, 5].map(count => rewardFan(count).scale)
    expect(scales[0]).toBe(1.66)
    expect([...scales].sort((a, b) => b - a)).toEqual(scales)
    expect(rewardFan(0).scale).toBe(1.66)
  })
})

describe('relicsShown（上の帯のレリックの並べ方）', () => {
  it('並びきる間は全部。並びきらない時は、「＋N」まで入れても幅を超えない', () => {
    for (let width = 100; width <= 640; width += 7) {
      for (let count = 0; count <= 30; count++) {
        const shown = relicsShown(count, width)
        if (shown === count) expect(count * 35 - 3).toBeLessThanOrEqual(Math.max(width, 32))
        else expect(shown * 35 + 65).toBeLessThanOrEqual(width)
      }
    }
    expect(relicsShown(5, 640)).toBe(5)
    expect(relicsShown(17, 520)).toBe(13)
  })
})

describe('場面転換の見た目', () => {
  it('戦いの種類で色が違い、層の始まりには層の名前を出す', () => {
    expect(new Set((['Enemy', 'Elite', 'Boss'] as const).map(kind => battleWipe(kind).tone)).size).toBe(3)
    expect(battleWipe('Boss')).toMatchObject({ word: 'ボス', label: 'ボスとの戦闘が始まります' })
    expect(actWipe(2)).toMatchObject({ word: '第2層' })
  })

  it('覆う幕は最後に画面を全部ふさぎ、引き払う幕は最後に何も残さない', () => {
    const field = { width: 60, height: 36, out: new Uint32Array(60 * 36) }
    const base = { ms: 0, tone: 'crystal', from: { x: 5, y: 30 } } as const
    paintWipe(field, { ...base, phase: 'cover', t: 0 })
    const first = field.out.filter(value => value === 0).length
    expect(first).toBeGreaterThan(60 * 36 * 0.9)
    paintWipe(field, { ...base, phase: 'cover', t: 1 })
    expect(field.out.every(value => value !== 0)).toBe(true)
    paintWipe(field, { ...base, phase: 'leave', t: 0 })
    expect(field.out.filter(value => value === 0).length).toBeLessThan(60 * 36 * 0.1)
    paintWipe(field, { ...base, phase: 'leave', t: 1 })
    expect(field.out.filter(value => value !== 0).length).toBeLessThan(60 * 36 * 0.02)
  })
})

describe('場面ごとの、世界の場所', () => {
  it.each([
    [1, 'wa-forest-shrine', 'stone_spires'],
    [2, 'kyoshoku', 'relic_kyoshoku'],
    [2, undefined, 'reef'],
    [2, 'legacy', 'reef'],
    [3, undefined, 'canyon'],
  ] as const)('第%i層のレリック選択は地図のパターン %s に合わせる', (currentAct, patternId, art) => {
    const { run } = snapshot({ currentAct, firstAct: { id: 'wa-forest-shrine', name: '森の祠' } })
    const { place } = scenePlace(run, 'Start', 'relic', false, { ...map, patternId })
    expect(placeOf(place).art).toBe(`/assets/v2/places/${art}.png`)
  })

  it.each([
    [1, 'wa-forest-shrine', 'spice_market'],
    [2, 'kyoshoku', 'shop_kyoshoku_junk'],
    [2, undefined, 'spice_market'],
    [2, 'legacy', 'spice_market'],
    [2, 'unknown', 'spice_market'],
    [3, undefined, 'spice_market'],
    [3, 'kyoshoku', 'spice_market'],
  ] as const)('第%i層 %s の商人は第2層の虚飾だけが機械部品とレリックの店', (currentAct, patternId, art) => {
    const { run } = snapshot({ currentAct, firstAct: { id: 'wa-forest-shrine', name: '森の祠' } })
    const { place } = scenePlace(run, 'Merchant', 'merchant', false, { ...map, patternId })
    expect(placeOf(place).art).toBe(`/assets/v2/places/${art}.png`)
  })

  it.each([
    [1, 'wa-forest-shrine', 'camp'],
    [1, undefined, 'camp'],
    [2, 'kyoshoku', 'camp_kyoshoku'],
    [2, undefined, 'camp'],
    [2, null, 'camp'],
    [2, 'legacy', 'camp'],
    [2, 'unknown', 'camp'],
    [3, undefined, 'camp'],
    [3, 'kyoshoku', 'camp'],
  ] as const)('第%i層 %s の休憩所は第2層の虚飾だけが無人の街の野営で、ほかは森の野営', (currentAct, patternId, place) => {
    const { run } = snapshot({ currentAct, firstAct: { id: 'wa-forest-shrine', name: '森の祠' } })
    expect(scenePlace(run, 'Rest', 'rest', false, { ...map, patternId })).toEqual({ place, dim: 0 })
  })

  it('森の祠は第1層の地図・戦場・報酬と先読みにだけ適用する', () => {
    const firstAct = { id: 'wa-forest-shrine', name: '森の祠' }
    const snap = snapshot({ firstAct, currentNodeId: 2, visitedNodeIds: [0, 2], unknownResolutions: { 2: 'Elite' } })
    const { run } = snap
    expect(scenePlace(run, 'Enemy', null, false).place).toBe('shrine_approach')
    expect(fieldsAhead(snap)).toEqual(['shrine_cedar', 'shrine_path'])
    for (const [kind, place] of [['Enemy', 'shrine_path'], ['Event', 'shrine_path'], ['Elite', 'shrine_cedar'], ['Boss', 'shrine_court']] as const) {
      expect(scenePlace(run, kind, null, true)).toEqual({ place, dim: 0 })
      expect(scenePlace(run, kind, 'reward', false).place).toBe(place)
    }
    const legacy = snapshot({ firstAct: { id: 'legacy', name: '従来' } }).run
    expect(scenePlace(legacy, 'Boss', null, false).place).toBe('act1')
    expect(scenePlace(legacy, 'Boss', null, true).place).toBe('boss1')
    const activeEvent = { ...event, eventId: 'forest_shrine' }
    const art = (s: RunStateDto) => placeOf(scenePlace({ ...s, activeEvent }, 'Event', 'event', false).place).art
    expect(art(run)).toBe('/assets/backgrounds/events/forest_shrine.png')
    expect(art(legacy)).toBe('/assets/v2/events/forest_shrine.png')
    for (const currentAct of [2, 3]) {
      const later = { ...run, currentAct }
      expect(scenePlace(later, 'Enemy', null, false).place).toBe(`act${currentAct}`)
      expect(scenePlace(later, 'Elite', null, true).place).toBe(`elite${currentAct}`)
    }
  })

  it('虚飾の廃都は、戦いの区分ごとに背景が替わる。地図は街の全景で、勝った後の報酬も、その戦場で受け取る', () => {
    const enemies = [{ enemyDefinitionId: 'kyoshoku_c01', name: 'x', imageId: 'kyoshoku_c01', currentHp: 1, maxHp: 1, currentMoveId: '' }]
    const snap = snapshot({ currentAct: 2, currentNodeId: 2, activeBattle: { encounterId: 'enc_city_early_a', enemies, outcome: 'Pending' } })
    const map = { ...snap.map, patternId: 'kyoshoku' }
    const { run } = snap
    // 戦いが終わると、戦いの記録（activeBattle）は消える。地図のパターンで見分ける。
    const after = { ...run, activeBattle: null }
    for (const [kind, place, size] of [['Enemy', 'neon_alley', 'small'], ['Event', 'neon_alley', 'small'], ['Elite', 'billboard_crossing', 'large'], ['Boss', 'control_plaza', undefined]] as const) {
      expect(scenePlace(run, kind, null, true)).toEqual({ place, dim: 0 })
      expect(scenePlace(run, kind, null, true, map)).toEqual({ place, dim: 0 })
      expect(scenePlace(after, kind, 'reward', false, map).place).toBe(place)
      expect(rougeAdOf(place, after, kind)?.size).toBe(size)
      // 地図の「帳の塔」には、どのマスにいても（ボスと戦っている途中で開いても）、いつも広告が映っている。
      expect(scenePlace(after, kind, null, false, map).place).toBe('neon_capital')
      expect(rougeAdOf('neon_capital', run, kind)?.size).toBe('medium')
    }
    expect(fieldsAhead({ run: after, map })).toEqual(['neon_alley', 'billboard_crossing'])
    expect(scenePlace(after, 'Enemy', null, false, snap.map).place).toBe('act2')
    // 編成 ID が無く、敵も虚飾の廃都の物でなければ、虚飾の廃都の背景にはならない。
    expect(scenePlace(snapshot({ currentAct: 2 }).run, 'Enemy', null, true).place).toBe('field2')
  })

  it('虚飾の廃都だと届かなくても、敵の ID から背景と区分が分かる。ルージュの広告は、通常は小さく、強敵は大きく、ボスでは出さない', () => {
    const fight = (ids: string[], more: Partial<RunStateDto> = {}, encounterId = 'e') => {
      const enemies = ids.map(id => ({ enemyDefinitionId: id, name: id, imageId: id, currentHp: 1, maxHp: 1, currentMoveId: '' }))
      const { run } = snapshot({ ...more, activeBattle: { encounterId, enemies, outcome: 'Pending' } })
      const { place } = scenePlace(run, 'Enemy', null, true)
      return [place, rougeAdOf(place, run, 'Enemy')?.size ?? null]
    }
    expect(fight(['kyoshoku_c09', 'kyoshoku_c09', 'kyoshoku_c09'])).toEqual(['neon_alley', 'small'])
    expect(fight(['kyoshoku_c17'])).toEqual(['billboard_crossing', 'large'])
    expect(fight(['kyoshoku_c20'])).toEqual(['control_plaza', null])
    expect(fight(['kyoshoku_c21'])).toEqual(['control_plaza', null])
    // 編成 ID の区分が先。ルージュ本人がいる戦いには、区分が何でも広告を出さない。
    expect(fight(['kyoshoku_c01'], {}, 'enc_city_elite_a')).toEqual(['billboard_crossing', 'large'])
    expect(fight(['kyoshoku_c20'], {}, 'enc_city_elite_a')).toEqual(['billboard_crossing', null])
    // ほかの層の戦いには、背景も広告も出ない。
    expect(fight(['jaw_worm'])).toEqual(['field1', null])
  })

  it.each([
    ['blessing_fountain', 'right'], ['crossroads_signpost', 'left'], ['forgotten_forge', 'left'],
    ['moonlit_garden', 'left'], ['sealed_vault', 'right'], ['star_loom', 'left'],
  ])('虚飾の %s は先読み、出会い、報酬で同じ絵を使い、選択肢は %s', (eventId, side) => {
    const activeEvent = { ...event, eventId, backgroundId: eventId === 'crossroads_signpost' ? 'lost_caravan' : null }
    const { run } = snapshot({ currentAct: 2, activeEvent })
    const floor = { ...map, patternId: 'kyoshoku' }
    const place = `event:${eventId}_kyoshoku`
    expect(fieldsAhead({ run, map: floor })).toContain(place)
    expect(choicesSide(eventId, activeEvent.backgroundId, run, floor)).toBe(side)
    for (const layer of ['event', 'reward'] as const) {
      expect(scenePlace(run, 'Event', layer, false, floor).place).toBe(place)
      expect(scenePlace(run, 'Event', layer, false, map).place).not.toBe(place)
    }
  })

  it('戦闘は戦場、地図は層の景色、イベントはその絵', () => {
    const { run } = snapshot({ activeEvent: { ...event, backgroundId: 'catacombs' } })
    expect(scenePlace(run, 'Event', 'event', true).place).toBe('field1')
    expect(scenePlace(run, 'Event', null, false).place).toBe('act1')
    expect(scenePlace(run, 'Event', 'event', false).place).toBe('event:catacombs')
  })

  it.each([['Elite', 'elite'], ['Boss', 'boss']] as const)('%s との戦いは、層ごとの、その戦いだけの戦場。勝った後の報酬も、そこで受け取る', (kind, field) => {
    for (const act of [1, 2, 3]) {
      const { run } = snapshot({ currentAct: act })
      expect(scenePlace(run, kind, null, true)).toEqual({ place: `${field}${act}`, dim: 0 })
      expect(scenePlace(run, kind, 'reward', false).place).toBe(`${field}${act}`)
      expect(scenePlace(run, kind, null, false).place).toBe(`act${act}`)
    }
  })

  it('着く前に読んでおくのは、今いるマスと、次に行けるマスの戦場', () => {
    const at = (currentNodeId: number, run: Partial<RunStateDto> = {}) => fieldsAhead(snapshot({ currentNodeId, currentAct: 2, ...run }))
    expect(at(0)).toEqual(['field2'])
    expect(at(2)).toEqual(['field2', 'elite2'])
    expect(at(3)).toEqual(['field2', 'boss2'])
    // 着いてみたら強敵だった、分からないマス。先のマスは、分かるまで読まない。
    expect(at(2, { unknownResolutions: { 2: 'Elite' }, visitedNodeIds: [0, 2] })).toEqual(['elite2', 'field2'])
    expect(at(0, { unknownResolutions: { 2: 'Elite' } })).toEqual(['field2'])
  })

  it.each([
    [1, 'wa-forest-shrine', 'treasure_shrine'], [2, 'kyoshoku', 'treasure_kyoshoku'],
    [2, null, 'treasure_cave'], [2, 'legacy', 'treasure_cave'], [3, null, 'treasure_hell'],
  ] as const)('第%i層 %s の宝箱は先読みと開封で同じ床を使う', (currentAct, patternId, place) => {
    const { run } = snapshot({ currentAct, firstAct: { id: 'wa-forest-shrine', name: '森の祠' } })
    const floor = { ...map, patternId, nodes: [{ ...map.nodes[0], kind: 'Treasure' as const }] }
    expect(fieldsAhead({ run, map: floor })).toEqual([place])
    expect(scenePlace(run, 'Treasure', 'reward', false, floor)).toEqual({ place, dim: 0 })
  })

  it('報酬は、手に入れた場所で受け取る', () => {
    expect(scenePlace(snapshot({}).run, 'Enemy', 'reward', false).place).toBe('field1')
    expect(scenePlace(snapshot({}).run, 'Treasure', 'reward', false).place).toBe('treasure_forest')
    expect(scenePlace(snapshot({ activeEvent: event }).run, 'Event', 'reward', false).place).toBe('event:x')
  })
})

it('結果と進行中のランを見分ける', () => {
  expect(isRunResult(snapshot({}))).toBe(false)
})

describe('上の帯の真ん中に「TURN N」がある間の、レリックの並び', () => {
  const hole = { left: 574, right: 706 }

  it('字が無い時・並びが字まで届かない時は、今までどおり', () => {
    expect(relicsAround(5, { left: 340, width: 500 }, null)).toEqual({ shown: 5, before: 5, gap: 0 })
    expect(relicsAround(30, { left: 340, width: 500 }, null)).toEqual({ shown: relicsShown(30, 500), before: 30, gap: 0 })
    expect(relicsAround(4, { left: 340, width: 200 }, hole)).toEqual({ shown: 4, before: 4, gap: 0 })
  })

  it('字の左に入る数までは、そのまま並べる', () => {
    // (574 - 340 + 3) / 35 = 6.77 → 6 個まで。
    expect(relicsAround(6, { left: 340, width: 600 }, hole)).toEqual({ shown: 6, before: 6, gap: 0 })
  })

  it('入りきらない分は、字をまたいで右に続ける。字には重ねない', () => {
    const around = relicsAround(10, { left: 340, width: 600 }, hole)
    expect(around).toEqual({ shown: 10, before: 6, gap: 156 })
    // 左の並びの右の端は、字の左の端を超えない。右の並びは、字の右の端から。
    expect(340 + around.before * 35 - 3).toBeLessThanOrEqual(hole.left)
    expect(340 + around.before * 35 + around.gap).toBe(hole.right)
  })

  it('右にも入りきらない時は、残りを「+N」にする（「+N」の分の幅を残す）', () => {
    const around = relicsAround(30, { left: 340, width: 600 }, hole)
    expect(around.before).toBe(6)
    expect(around.shown).toBe(6 + relicsShown(24, 340 + 600 - hole.right))
    expect(around.shown).toBeLessThan(30)
  })
})
