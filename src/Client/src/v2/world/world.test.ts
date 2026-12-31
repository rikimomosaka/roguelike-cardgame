// 世界の場所と、絵から見つける灯り。
import { variantByName } from '../../presentation/eventScenery'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeStageLayout } from '../../stage'
import { fieldLayout } from '../battle/layout'
import { isCompact } from '../ui/useStageSize'
import { blur, findLamps, formOf, gainOf, glowOf, lumaOf, nightOf, type Pixels } from './lights'
import { PLACE_NAMES, actPlace, bossPlace, choicesSide, cropOf, elitePlace, eventPlace, fieldPlace, lampsOf, placeOf, relicPlace, spotOn, type PlaceId } from './places'
import { ROUGE_SPOTS, adRect } from './rougeSpots'
import { LIGHTS, usePlace, world } from './world'

/** 暗い夜の絵に、色の付いた丸い灯りを置く。 */
function night(lamps: ReadonlyArray<{ x: number; y: number; r: number; color: readonly [number, number, number] }>, width = 160, height = 90): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const lamp = lamps.find(it => Math.hypot(x - it.x, y - it.y) <= it.r)
      data.set([...(lamp?.color ?? [14, 18, 34]), 255], (y * width + x) * 4)
    }
  }
  return { width, height, data }
}
const lampsIn = (pixels: Pixels) => findLamps(pixels, glowOf(pixels, lumaOf(pixels)))

describe('灯りを見つける', () => {
  it('火の色の灯りは揺れ、水晶の灯りは揺れない', () => {
    const found = lampsIn(night([{ x: 40, y: 50, r: 5, color: [255, 170, 60] }, { x: 120, y: 30, r: 5, color: [120, 230, 255] }]))
    expect(found).toHaveLength(2)
    const [warm, cold] = [...found].sort((a, b) => a.x - b.x)
    expect(Math.hypot(warm.x - 40, warm.y - 50)).toBeLessThan(2)
    expect(Math.hypot(cold.x - 120, cold.y - 30)).toBeLessThan(2)
    expect([warm.fire, cold.fire]).toEqual([true, false])
    expect(warm.color[0]).toBeGreaterThan(warm.color[2])
  })

  it('灯りの無い絵からは、何も見つけない。多すぎる時は明るい物だけ', () => {
    expect(lampsIn(night([]))).toEqual([])
    const many = Array.from({ length: 24 }, (_, i) => ({ x: 40 + (i % 8) * 80, y: 40 + Math.floor(i / 8) * 80, r: 5, color: [255, 220, 140] as const }))
    expect(lampsIn(night(many, 640, 280))).toHaveLength(9)
  })

  it('暗い絵ほど明るく持ち上げるが、限りがある', () => {
    expect(gainOf(new Float32Array(16).fill(0.6))).toBe(1)
    expect(gainOf(new Float32Array(16).fill(0.1))).toBeCloseTo(1.9)
    expect(gainOf(new Float32Array(16))).toBe(2.6)
  })

  it('ぼかしても、一様な絵は変わらず、全体の明るさも保つ', () => {
    expect([...blur(new Float32Array(12 * 9).fill(0.5), 12, 9, 3)].every(value => Math.abs(value - 0.5) < 1e-5)).toBe(true)
    const one = new Float32Array(21 * 21)
    one[10 * 21 + 10] = 1
    const soft = blur(one, 21, 21, 2)
    expect(soft[10 * 21 + 10]).toBeCloseTo(1 / 25)
    expect(soft.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1)
  })

  it('灯りとにじみは、夜の絵ではそのままの強さ、昼の絵ほど弱い', () => {
    const flat = (value: number) => new Float32Array(100).fill(value)
    expect([0, 0.1, 0.22].map(value => nightOf(flat(value)))).toEqual([1, 1, 1])
    expect(nightOf(flat(0.5))).toBeCloseTo(0.25)
    expect(nightOf(flat(0.65))).toBeLessThan(0.2)
  })

  it('消える点から遠いほど、手前とみなす', () => {
    const pixels = night([])
    const form = formOf(pixels, lumaOf(pixels), new Float32Array(160 * 90), [0.5, 0.5])
    const near = (x: number, y: number) => form[(y * 160 + x) * 4 + 2]
    expect(near(0, 0)).toBeGreaterThan(near(40, 40))
    expect(near(40, 40)).toBeGreaterThanOrEqual(near(80, 45))
  })
})

describe('場所', () => {
  const pictures = (folder: string) => readdirSync(join('public/assets', folder)).filter(name => name.endsWith('.png')).map(name => name.slice(0, -4))
  const eventArt = pictures('backgrounds/events')
  const EVENTS = '../Core/Data/Events'
  /** ゲームに出るイベントの、景色。 */
  const events = readdirSync(EVENTS).filter(name => name.endsWith('.json'))
    .map(name => JSON.parse(readFileSync(join(EVENTS, name), 'utf8')) as { id: string; backgroundId?: string }).map(({ id, backgroundId }) => eventPlace(id, backgroundId))

  events.push(...Array.from(variantByName.keys(), name => eventPlace(name)))

  it('出現可能な地形とイベントの組ごとに専用の絵があり、登録に余りがない', () => {
    const used = new Set<string>()
    const variants = new Set(variantByName.keys())
    for (const file of readdirSync(EVENTS).filter(name => name.endsWith('.json'))) {
      const { id, backgroundId, tiers, firstActPool = 'legacy' } = JSON.parse(readFileSync(join(EVENTS, file), 'utf8'))
      for (const [currentAct, first] of [[1, 'legacy'], [1, 'wa-forest-shrine'], [2, 'legacy'], [3, 'legacy']] as const) {
        if (!tiers.includes(currentAct) || (currentAct === 1 && firstActPool !== 'common' && firstActPool !== first)) continue
        const place = eventPlace(id, backgroundId, { currentAct, firstAct: { id: first, name: '' } })
        const { art } = placeOf(place)
        expect(existsSync(join('public', art)), art).toBe(true)
        expect(used.has(art), art).toBe(false)
        used.add(art)
        variants.delete(place.split(':')[1])
        // 虚飾の専用絵がない場合も、元の第2層で同じイベントに使っていた絵を守る。
        if (currentAct === 2) {
          const city = eventPlace(id, backgroundId, { currentAct }, { patternId: 'kyoshoku' })
          const name = `${id}_kyoshoku`
          if (!variantByName.has(name)) {
            expect(city, id).toBe(place)
            continue
          }
          expect(city).toBe(`event:${name}`)
          const file = placeOf(city).art
          expect(existsSync(join('public', file)), file).toBe(true)
          expect(used.has(file), file).toBe(false)
          used.add(file)
          variants.delete(name)
        }
      }
    }
    expect([...variants]).toEqual([])
  })

  it('どの場所にも、どのイベントにも、絵のファイルがある', () => {
    expect(events.length).toBeGreaterThan(25)
    for (const id of [...PLACE_NAMES, ...events]) expect(existsSync(join('public', placeOf(id).art)), id).toBe(true)
  })

  it('虚飾の商店は480×320で、看板と機械店員の顔が商品札の右、会話欄の上に残る', () => {
    const id = 'shop_kyoshoku'
    const png = readFileSync(join('public', placeOf(id).art))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([480, 320])
    for (const [width, height] of [[1280, 720], [1280, 1024], [844, 390], [667, 375], [800, 360]]) {
      const stage = computeStageLayout(width, height)
      const compact = isCompact(stage.scale)
      const aside = compact ? 384 : 268
      // run.css・compact.css では用語欄を除いた幅の中央に5枚並べる。
      const cardsWidth = compact ? 5 * 161 + 4 * (stage.width * 0.05 - 54) : 5 * 153 + 4 * 26
      const cardsRight = (stage.width - aside + cardsWidth) / 2
      const counterTop = stage.height - (compact ? 176 : 150)
      // 看板の左上と店員の顔の右下。
      const sign = spotOn(id, stage, [380, 66])
      const face = spotOn(id, stage, [466, 176])
      expect(sign.x).toBeGreaterThan(cardsRight)
      expect(sign.y).toBeGreaterThan(54)
      expect(face.x).toBeLessThan(stage.width)
      expect(face.y).toBeLessThan(counterTop)
    }
  })

  it('1 枚の絵は、1 つの場面だけで使う（イベントの絵を、ほかの画面や別のイベントへ使い回さない）', () => {
    const arts = [...PLACE_NAMES, ...events].map(id => placeOf(id).art)
    expect(arts.filter((art, index) => arts.indexOf(art) !== index)).toEqual([])
    expect(PLACE_NAMES.filter(id => placeOf(id).art.includes('/events/'))).toEqual([])
  })

  it('この画面だけの絵は、どれもどこかで使っている', () => {
    const used = new Set([...PLACE_NAMES, ...events].map(id => placeOf(id).art))
    for (const folder of ['places', 'fields', 'events']) {
      expect(pictures(`v2/${folder}`).filter(name => !used.has(`/assets/v2/${folder}/${name}.png`)), folder).toEqual([])
    }
  })

  it('層の番号が範囲の外でも、1〜3 層の場所になる', () => {
    expect([0, 1, 3, 9].map(actPlace)).toEqual(['act1', 'act1', 'act3', 'act3'])
    expect([0, 2, 4].map(fieldPlace)).toEqual(['field1', 'field2', 'field3'])
    expect([0, 2, 4].map(elitePlace)).toEqual(['elite1', 'elite2', 'elite3'])
    expect([0, 2, 4].map(bossPlace)).toEqual(['boss1', 'boss2', 'boss3'])
    expect([1, 2, 3].map(relicPlace)).toEqual(['relic1', 'relic2', 'relic3'])
  })

  const fields: readonly PlaceId[] = [
    ...[1, 2, 3].flatMap(act => [fieldPlace(act), elitePlace(act), bossPlace(act)]),
    'shrine_path', 'shrine_cedar', 'shrine_court', 'neon_alley', 'billboard_crossing', 'control_plaza',
  ]
  it('戦場の床は、どの形の画面でも、戦う者の足元より奥から始まる（壁の前に浮いて見えない）', () => {
    for (const [width, height] of [[1280, 720], [2560, 1080], [1280, 1024], [932, 430], [844, 390], [800, 360], [667, 375]]) {
      const { scale, ...stage } = computeStageLayout(width, height)
      const { ground } = fieldLayout({ ...stage, compact: isCompact(scale) })
      for (const id of fields) {
        // 戦場の絵（640×360）は、どれも 184〜190 行目で壁と床が分かれる。
        const crop = cropOf(placeOf(id), { width: 640, height: 360 }, stage)
        expect(ground - (190 - crop.y) * crop.scale, `${id} ${width}×${height}`).toBeGreaterThan(12)
      }
    }
  })

  it('「帳の塔」の画面は、背景を描く道具の空き枠と同じ場所で、広告の絵と同じ大きさ。強敵の広告は、どの形の画面でも見える', () => {
    const tool = readFileSync(join('..', '..', 'tools', 'art-pipeline', 'lib', 'neon-city.mjs'), 'utf8')
    // 画面のある景色（乱れた映像が流れる所）と、広告の映る景色は、同じ。ボスの広場には、どちらも無い。
    const screens = PLACE_NAMES.filter(id => placeOf(id).screen)
    expect([...screens].sort()).toEqual(Object.keys(ROUGE_SPOTS).sort())
    expect(screens).not.toContain('control_plaza')
    for (const place of screens) {
      const box = placeOf(place).screen!
      // 道具の側は、絵の名前で書いてある。
      const city = placeOf(place).art.split('/').at(-1)!.replace('.png', '')
      expect(tool, place).toContain(`${city}: [${box.join(', ')}]`)
      const { art } = ROUGE_SPOTS[place]!
      const png = readFileSync(join('public', art))
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], art).toEqual([box[2], box[3]])
    }
    for (const [width, height] of [[1280, 720], [2560, 1080], [1280, 1024], [932, 430], [844, 390], [667, 375]]) {
      const stage = computeStageLayout(width, height)
      const near = placeOf('billboard_crossing')
      const box = near.screen!
      const rect = adRect(near, box, stage)
      const seen = Math.min(stage.width, rect.left + rect.width) - Math.max(0, rect.left)
      expect(seen / rect.width, `${width}×${height}`).toBeGreaterThan(0.95)
      // 上の帯の下に隠れない。絵の上の半分（顔まで）は、いつも見える。
      expect(rect.top, `${width}×${height}`).toBeGreaterThanOrEqual(58)
      const whole = rect.width * box[3] / box[2]
      expect(rect.height / whole, `${width}×${height}`).toBeGreaterThan(0.5)
      // 地図の「帳の塔」の画面は、どの形の画面でも、上の帯に掛からず全部見える。
      const far = placeOf('neon_capital').screen!
      const map = adRect(placeOf('neon_capital'), far, stage)
      expect(map.height / map.width, `地図 ${width}×${height}`).toBeCloseTo(far[3] / far[2])
      expect(map.left + map.width, `地図 ${width}×${height}`).toBeLessThan(stage.width)
    }
  })

  it('カーソルを動かしても付いていかないのは、戦場だけ（狙いを付けている間に、景色が動いて酔わない）', () => {
    expect(PLACE_NAMES.filter(id => placeOf(id).steady).sort()).toEqual([...fields].sort())
    // 大技や着弾の揺れは、戦場でも受ける。
    expect(fields.some(id => placeOf(id).still)).toBe(false)
  })

  it('茨の聖杯は、縁から足まで、上の帯と文の窓の間に見える', () => {
    const id = eventPlace('thorn_chalice', 'forest_shrine')
    for (const width of [1280, 1558]) {
      expect(spotOn(id, { width, height: 720 }, [348, 108]).y, `縁 ${width}`).toBeGreaterThan(57)
      expect(spotOn(id, { width, height: 720 }, [348, 211]).y, `足 ${width}`).toBeLessThan(500)
    }
  })

  it('イベントの絵には、その絵に決めてある光が付く。切り取りは、決めていなければ真ん中', () => {
    const lake = placeOf(eventPlace('underground_lake'))
    expect(lake.water).toBeDefined()
    expect(lake.focus).toEqual([0.5, 0.5])
    expect(placeOf(eventPlace('sealed_vault'))).toMatchObject({ air: 'dust', focus: [0.5, 0.5] })
  })

  it('決めてある背景を使い、この画面だけの絵があるイベントは、その絵を使う', () => {
    expect(eventPlace('some_event', 'old_library')).toBe('event:old_library')
    expect(eventPlace('some_event', null)).toBe('event:some_event')
    // 元のデータでは、よその絵を借りているイベントも。
    expect(eventPlace('thorn_chalice', 'forest_shrine')).toBe('event:thorn_chalice')
    // 差し替えた絵は、端末に残った前の絵と取り違えないよう、名前を替えてある。
    expect(placeOf(eventPlace('thorn_chalice', 'forest_shrine')).art).toBe('/assets/v2/events/thorn_chalice_2.png')
    expect(eventPlace('cursed_mirror', 'catacombs')).toBe('event:cursed_mirror')
    expect(eventPlace('catacombs', 'catacombs')).toBe('event:catacombs')
  })

  it('暗い灯りは書き足した物を先に並べ、火の無い所では、暖かい色の灯りも火のようには揺らさない', () => {
    const found = [{ x: 9, y: 9, r: 50, color: [1, 0.8, 0.3], power: 1, fire: true }] as const
    const [hearth, ...rest] = lampsOf(placeOf(eventPlace('forgotten_forge')), found)
    expect(hearth).toMatchObject({ fire: true, power: 1 })
    expect(rest.at(-1)).toEqual(found[0])
    for (const id of ['title', eventPlace('blessing_fountain'), eventPlace('forest_shrine')] as const) {
      expect(lampsOf(placeOf(id), found), id).toEqual([{ ...found[0], fire: false }])
    }
    expect(lampsOf(placeOf(eventPlace('sealed_vault')), []).length).toBeGreaterThan(0)
  })

  it('休憩所の焚き火は、絵から見つけた灯りを弱く・近くまでにして、地面を白く飛ばさない（ほかの場所はそのまま）', () => {
    const found = [{ x: 179, y: 210, r: 150, color: [1, 0.7, 0.3], power: 1, fire: true }] as const
    const [fire] = lampsOf(placeOf('camp'), found)
    expect(fire.fire).toBe(true)
    expect(fire.power).toBeLessThanOrEqual(0.6)
    expect(fire.r).toBeLessThan(found[0].r * 0.8)
    expect(lampsOf(placeOf('hub'), found)).toEqual(found)
  })

  it('虚飾の休憩所は、どの形の画面でも、森の野営と同じ所に焚き火と席が映る（席の座標は、森の野営で決めてある）', () => {
    expect(placeOf('camp_kyoshoku').vanish).toEqual(placeOf('camp').vanish)
    for (const [width, height] of [[1280, 720], [2560, 1080], [1280, 1024], [844, 390], [667, 375]]) {
      const stage = computeStageLayout(width, height)
      // 火の足元・火の輪の左上と右下・いちばん左の席。
      for (const dot of [[178.6, 222.1], [146, 168], [212, 231], [53.6, 212]] as const) {
        expect(spotOn('camp_kyoshoku', stage, dot), `${width}×${height}`).toEqual(spotOn('camp', stage, dot))
      }
    }
  })

  it('虚飾の休憩所で火のように揺れ、火の粉が舞うのは焚き火だけ。看板は暖かい色でも揺らさず、どの灯りも地面を白く飛ばさない', () => {
    const place = placeOf('camp_kyoshoku')
    const sign = { x: 60, y: 80, r: 170, color: [1, 0.2, 0.6], power: 1, fire: true } as const
    const flame = { x: 179, y: 200, r: 170, color: [1, 0.7, 0.3], power: 1, fire: true } as const
    const lamps = lampsOf(place, [sign, flame])
    expect(place.air).toBe('ember')
    const fires = lamps.filter(lamp => lamp.fire)
    expect(fires).toHaveLength(1)
    // 火の輪（絵の (146, 168)〜(212, 231)）の中。
    expect(fires[0].x > 146 && fires[0].x < 212 && fires[0].y > 168 && fires[0].y < 231).toBe(true)
    for (const lamp of lamps) {
      expect(lamp.power).toBeLessThanOrEqual(0.6)
      expect(lamp.r).toBeLessThan(170 * 0.8)
    }
  })

  it('書き足した灯りは、どれも絵の中にある', () => {
    for (const id of [...PLACE_NAMES, ...eventArt.map(name => eventPlace(name))]) {
      const { art, lamps = [] } = placeOf(id)
      const [width, height] = /\/(battle|map|fields)\//.test(art) ? [640, 360] : [480, 320]
      for (const lamp of lamps) expect(lamp.x > 0 && lamp.x < width && lamp.y > 0 && lamp.y < height, id).toBe(true)
    }
  })

  it('行動の窓は、絵の主役と反対の側に置く（背景を借りるイベントは、その背景で決める）', () => {
    expect(choicesSide('caged_prisoner')).toBe('left')
    expect(choicesSide('blessing_fountain')).toBe('right')
    expect(choicesSide('some_event', 'travelers_camp')).toBe('right')
    expect(choicesSide('whispering_chest', 'catacombs')).toBe('left')
  })
})

describe('世界への合図', () => {
  afterEach(() => world.go('title'))

  it('場所か暗さが変わった時だけ知らせる', () => {
    const seen = vi.fn()
    const stop = world.watch(seen)
    world.go('camp')
    world.go('camp')
    world.go('camp', 0.4)
    expect(seen).toHaveBeenCalledTimes(2)
    expect(world.get()).toEqual({ place: 'camp', dim: 0.4 })
    stop()
    world.go('settings')
    expect(seen).toHaveBeenCalledTimes(2)
  })

  it('塔の画面に映す広告は、場所といっしょに伝わる。同じ場所のまま、出したり消したりできる', () => {
    const seen = vi.fn()
    const stop = world.watch(seen)
    world.go('billboard_crossing', 0, 'rouge.png')
    expect(world.get().ad).toBe('rouge.png')
    world.go('billboard_crossing', 0, 'rouge.png')
    expect(seen).toHaveBeenCalledTimes(1)
    world.go('billboard_crossing')
    expect(seen).toHaveBeenCalledTimes(2)
    expect(world.get().ad).toBeUndefined()
    stop()
  })

  it('組み替わる元の場所は、1 度だけ使う', () => {
    world.from({ x: 10, y: 20 })
    expect(world.takeOrigin()).toEqual({ x: 10, y: 20 })
    expect(world.takeOrigin()).toBeUndefined()
  })

  it('光・揺れ・灯の行き先は、その時に聞いている物だけへ届く', () => {
    const seen = vi.fn()
    const stop = world.listen(seen)
    world.flash({ x: 1, y: 2 }, LIGHTS.gold, { power: 0.5 })
    world.shake(3)
    world.lead({ x: 5, y: 6 })
    world.lead(null)
    stop()
    world.shake(3)
    expect(seen.mock.calls.map(([beat]) => beat)).toEqual([
      { kind: 'flash', x: 1, y: 2, color: LIGHTS.gold, power: 0.5, life: 480, r: 150, paint: 0 }, { kind: 'shake', power: 3, life: 320 },
      { kind: 'lead', to: { x: 5, y: 6 } }, { kind: 'lead', to: null },
    ])
  })

  it('閃光・揺れを止めた設定では、どの演出が頼んでも届かない', () => {
    const seen = vi.fn()
    const stop = world.listen(seen)
    const askAll = (may: { flash: boolean; shake: boolean }) => {
      world.allow(may)
      seen.mockClear()
      world.flash({ x: 1, y: 2 }, LIGHTS.gold)
      world.shake(3)
      return seen.mock.calls.map(([beat]) => beat.kind)
    }
    expect(askAll({ flash: false, shake: true })).toEqual(['shake'])
    expect(askAll({ flash: true, shake: false })).toEqual(['flash'])
    expect(askAll({ flash: false, shake: false })).toEqual([])
    expect(askAll({ flash: true, shake: true })).toEqual(['flash', 'shake'])
    stop()
  })

  it('止めた瞬間と、演出を省略した時は、残っている光と揺れも消す', () => {
    const seen = vi.fn()
    const stop = world.listen(seen)
    world.allow({ flash: false, shake: true })
    // 光を止めている間は、光を引き立てるための暗さも届かない（暗くなって戻るだけの、ちらつきになる）。
    world.hush(0.5, 100)
    world.allow({ flash: false, shake: true })
    world.allow({ flash: true, shake: true })
    expect(seen.mock.calls).toEqual([[{ kind: 'calm' }]])
    world.calm()
    expect(seen).toHaveBeenCalledTimes(2)
    // 暗くした景色は、長さ 0 で、その場で戻せる（すぐ後の光を、鈍らせない）。
    world.hush(0.6, 140)
    world.hush(0, 0)
    expect(seen.mock.calls.slice(2)).toEqual([[{ kind: 'hush', level: 0.6, ms: 140 }], [{ kind: 'hush', level: 0, ms: 0 }]])
    stop()
  })
})

describe('画面が頼む場所', () => {
  afterEach(() => { cleanup(); world.go('title') })
  const open = (place: PlaceId | null, dim = 0) => renderHook((now: { place: PlaceId | null; dim: number }) => usePlace(now.place, now.dim), { initialProps: { place, dim } })

  it('上に重ねた画面を閉じると、下の画面の場所と暗さに戻る。何度開け閉めしても同じ', () => {
    open('camp', 0.2)
    for (let i = 0; i < 3; i++) {
      const settings = open('settings')
      expect(world.get()).toEqual({ place: 'settings', dim: 0 })
      settings.unmount()
      expect(world.get()).toEqual({ place: 'camp', dim: 0.2 })
    }
  })

  it('重ねている間に下の画面の場所が変わっても、見えている景色は変わらず、閉じた時に新しい場所へ戻る', () => {
    const run = open('camp', 0.2)
    const settings = open('settings')
    run.rerender({ place: 'act2', dim: 0.4 })
    expect(world.get()).toEqual({ place: 'settings', dim: 0 })
    settings.unmount()
    expect(world.get()).toEqual({ place: 'act2', dim: 0.4 })
  })

  it('上に重ねた画面を閉じると、塔の画面の広告も、下の画面の物に戻る', () => {
    renderHook(() => usePlace('neon_capital', 0.2, 'rouge.png'))
    const settings = open('settings')
    expect(world.get().ad).toBeUndefined()
    settings.unmount()
    expect(world.get()).toEqual({ place: 'neon_capital', dim: 0.2, ad: 'rouge.png' })
  })

  it('場所を決めていない画面は、下の画面の場所を見せたままにする', () => {
    open('camp')
    const codex = open(null)
    expect(world.get().place).toBe('camp')
    codex.rerender({ place: 'codex', dim: 0 })
    expect(world.get().place).toBe('codex')
    codex.rerender({ place: null, dim: 0 })
    expect(world.get().place).toBe('camp')
  })

  it('下の画面が先に無くなっても、上の画面の場所のまま。誰も頼んでいない間は、最後の場所のまま', () => {
    const run = open('camp')
    const settings = open('settings')
    run.unmount()
    expect(world.get().place).toBe('settings')
    settings.unmount()
    expect(world.get().place).toBe('settings')
    open('select')
    expect(world.get().place).toBe('select')
  })
})
