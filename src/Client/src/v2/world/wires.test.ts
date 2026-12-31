// 「帳の塔」の画面の手前を渡る電線（虚飾の廃都）。本物の背景の絵で、位置と、手前に出す印を確かめる。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readPng } from '../../../../../tools/art-pipeline/png.mjs'
import { computeStageLayout } from '../../stage'
import { lightMap } from './cityLights'
import { PLACE_NAMES, cropOf, placeOf, type PlaceId } from './places'
import { FIELD_ART, adRect, artRect } from './rougeSpots'
import { wireDots, wiresOver, type Wire } from './wires'

const ALLEY: PlaceId = 'neon_alley'
const screens = PLACE_NAMES.filter(id => placeOf(id).screen)
/** 通常の戦いの、塔の画面の枠。 */
const [LEFT, TOP, WIDTH, HEIGHT] = placeOf(ALLEY).screen!

function pictureOf(id: PlaceId) {
  const { width, height, data } = readPng(`public${placeOf(id).art}`)
  const brightest = (x: number, y: number) => Math.max(...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3))
  return { width, height, data: new Uint8ClampedArray(data), brightest }
}

describe('塔の画面の手前を渡る電線', () => {
  it('絵に描き込んである電線のうち、画面に掛かる物だけが、漏れなく書いてある（ほかの景色には無い）', () => {
    const tool = readFileSync(join('..', '..', 'tools', 'art-pipeline', 'lib', 'neon-city.mjs'), 'utf8').replace(/\r\n/g, '\n')
    for (const id of screens) {
      // 絵の名前 = 道具の中の、景色を描く関数の名前。
      const from = tool.indexOf(`\n  ${placeOf(id).art.split('/').at(-1)!.replace('.png', '')}(ad) {`)
      expect(from, id).toBeGreaterThan(0)
      const body = tool.slice(from, tool.indexOf('\n  },', from))
      const drawn = [...body.matchAll(/wire\(s, (-?\d+), (-?\d+), (-?\d+), (-?\d+), (\d+)(, \{ bulbs)?/g)].map(([, x0, y0, x1, y1, sag, bulbs]): Wire =>
        ({ from: [Number(x0), Number(y0)], to: [Number(x1), Number(y1)], sag: Number(sag), bulbs: bulbs ? true : undefined }))
      // 数字で書いていない電線があれば、上の式では拾えない。
      expect(drawn, id).toHaveLength(body.match(/\bwire\(/g)?.length ?? 0)
      expect(placeOf(id).wires ?? [], id).toEqual(drawn.filter(wire => wiresOver([wire], placeOf(id).screen!).length > 0))
    }
    expect(PLACE_NAMES.filter(id => placeOf(id).wires)).toEqual([ALLEY])
  })

  it('画面の左の縁の外から右の縁の外まで、1 列も切れず、太さは 1 ドットで、段は 1 ドットまで', () => {
    const line = placeOf(ALLEY).wires!.flatMap(wireDots).filter(({ bulb }) => !bulb)
    const rows = Array.from({ length: WIDTH + 8 }, (_, i) => line.filter(({ x }) => x === LEFT - 4 + i).map(({ y }) => y))
    for (const row of rows) expect(row).toHaveLength(1)
    expect(Math.max(...rows.slice(1).map(([y], i) => Math.abs(y - rows[i][0])))).toBeLessThanOrEqual(1)
  })

  it('本物の絵でも、画面の中の電球は同じ所で光っていて、ほかに光っている物は無い', () => {
    const { brightest } = pictureOf(ALLEY)
    const over = wiresOver(placeOf(ALLEY).wires!, placeOf(ALLEY).screen!)
    const bulbs = over.filter(({ bulb }) => bulb)
    expect(bulbs).toHaveLength(2)
    expect(over).toHaveLength(WIDTH + bulbs.length)
    const lit: string[] = []
    for (let y = TOP; y < TOP + HEIGHT; y++) for (let x = LEFT; x < LEFT + WIDTH; x++) if (brightest(x, y) > 110) lit.push(`${x},${y}`)
    expect(lit.sort()).toEqual(bulbs.map(({ x, y }) => `${x},${y}`).sort())
  })

  it('手前に出す印は、電線のドットだけに付く。画面のほかの所は、これまでどおり画面の組', () => {
    for (const id of screens) {
      const { city, screen, wires = [] } = placeOf(id)
      const picture = pictureOf(id)
      const { map, groups } = lightMap(picture, city!, screen, wires)
      const before = lightMap(picture, city!, screen).map
      const front = new Set(wiresOver(wires, screen!).map(({ x, y }) => y * picture.width + x))
      const marked: number[] = []
      let changed = 0
      for (let i = 0; i < map.length / 4; i++) {
        if (map[i * 4 + 2]) marked.push(i)
        if (!front.has(i) && (map[i * 4] !== before[i * 4] || map[i * 4 + 1] !== before[i * 4 + 1])) changed++
      }
      expect(marked, id).toEqual([...front].sort((a, b) => a - b))
      expect(changed, id).toBe(0)
      // 1 番 = 画面の照り返し。電線と電球は、広告が乱れても一緒には瞬かない。
      for (const i of front) expect(map[i * 4], id).not.toBe(1)
      for (const { x, y } of wiresOver(wires, screen!).filter(({ bulb }) => bulb)) {
        expect(groups[map[(y * picture.width + x) * 4] - 1]?.as, id).toBe('window')
      }
    }
  })

  it('どの形の画面でも、上の帯に隠れない。光を計算できない端末でも、絵と、重ねる画面の切り取りがそろう', () => {
    for (const [width, height] of [[1280, 720], [2560, 1080], [1280, 1024], [932, 430], [844, 390], [667, 375]]) {
      const stage = computeStageLayout(width, height)
      const name = `${width}×${height}`
      const { scale, y: cut } = cropOf(placeOf(ALLEY), FIELD_ART, stage)
      for (const { y } of wiresOver(placeOf(ALLEY).wires!, placeOf(ALLEY).screen!)) expect((y - cut) * scale, name).toBeGreaterThan(58)
      const [art, vision] = [artRect(placeOf(ALLEY), stage), adRect(placeOf(ALLEY), placeOf(ALLEY).screen!, stage)]
      expect(art.left + LEFT * scale, name).toBeCloseTo(vision.left)
      expect(art.top + TOP * scale, name).toBeCloseTo(vision.top)
      expect(vision.width / WIDTH, name).toBeCloseTo(art.width / FIELD_ART.width)
      // 絵は、舞台のどの縁も空けない。
      expect(Math.max(art.left, art.top), name).toBeLessThanOrEqual(0)
      expect(art.left + art.width, name).toBeGreaterThanOrEqual(stage.width)
      expect(art.top + art.height, name).toBeGreaterThanOrEqual(stage.height)
    }
  })
})
