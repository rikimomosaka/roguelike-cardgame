import { expect, test } from '@playwright/test'

const relicIds = [
  'iron_feather',
  'ember_hourglass',
  'moonlit_mirror',
  'scholar_lens',
  'merchant_scale',
  'bloodstone_ring',
  'storm_drum',
  'golden_sprout',
  'lightning_rod',
]

const potionIds = [
  'barrier_potion',
  'regeneration_potion',
  'resistance_potion',
  'reflection_potion',
  'frenzy_potion',
  'insight_potion',
  'mastery_potion',
  'revival_potion',
  'purifying_salt',
  'insulating_tape',
]

const eventIds = [
  'votive_plaques',
  'shrine_bell',
  'forgotten_forge',
  'moonlit_garden',
  'sealed_vault',
  'lost_caravan',
]

const affiliationFrameIds = [
  'striker',
  'guardian',
  'tactician',
  'enhancer',
  'universal',
  'curse',
]

const cardTypeFrameIds = ['attack', 'skill', 'power', 'unit', 'status', 'curse']
const costFrameIds = affiliationFrameIds

// 表示用の画像は tools/art-pipeline/build-assets.mjs が規格どおりに作る（docs/current-art-asset-spec.md）。
// ここでは「実際のブラウザで読めて、規格のサイズで、半透明が無い」ことを確かめる。
type ImageSpec = { source: string, width: number, height: number }

const specs: ImageSpec[] = [
  ...relicIds.map(id => ({ source: `/assets/icons/relics/${id}.png`, width: 32, height: 32 })),
  ...potionIds.map(id => ({ source: `/assets/icons/potions/${id}.png`, width: 32, height: 32 })),
  ...eventIds.map(id => ({ source: `/assets/backgrounds/events/${id}.png`, width: 480, height: 320 })),
  ...affiliationFrameIds.map(id => ({ source: `/assets/cards/frames/affiliations/${id}.png`, width: 112, height: 157 })),
  ...cardTypeFrameIds.map(id => ({ source: `/assets/cards/frames/types/${id}.png`, width: 112, height: 157 })),
  ...cardTypeFrameIds.map(id => ({ source: `/assets/cards/frames/masks/${id}.png`, width: 112, height: 157 })),
  ...costFrameIds.map(id => ({ source: `/assets/cards/frames/costs/${id}.png`, width: 28, height: 28 })),
  { source: '/assets/backgrounds/map/shrine_approach.png', width: 640, height: 360 },
  ...['battle_forest', 'battle_cave', 'battle_hell', 'shrine_path', 'shrine_cedar', 'shrine_court']
    .map(id => ({ source: `/assets/backgrounds/battle/${id}.png`, width: 640, height: 360 })),
  ...['default', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra'].map(id => ({ source: `/assets/portraits/${id}.png`, width: 120, height: 160 })),
  ...['combo', 'tactical', 'ultimate', 'ready'].map(part => ({
    source: `/assets/ui/heroes/default_frame/${part}.png`,
    width: { combo: 56, tactical: 44, ultimate: 44, ready: 76 }[part]!,
    height: part === 'ready' ? 32 : 28,
  })),
]

test('added content is catalogued and every pixel-art PNG decodes at its spec size', async ({ page }) => {
  await page.goto('/?ui=v1')

  const catalog = await page.evaluate(async () => {
    const [relics, potions, events] = await Promise.all([
      fetch('/api/v1/catalog/relics').then(response => response.json()),
      fetch('/api/v1/catalog/potions').then(response => response.json()),
      fetch('/api/v1/catalog/events').then(response => response.json()),
    ])
    return { relics, potions, events }
  })

  expect(catalog.relics.map((relic: { id: string }) => relic.id))
    .toEqual(expect.arrayContaining(relicIds))
  expect(Object.keys(catalog.potions)).toEqual(expect.arrayContaining(potionIds))
  expect(catalog.events.map((event: { id: string }) => event.id))
    .toEqual(expect.arrayContaining(eventIds))

  const results = await page.evaluate(async (specs) => {
    return await Promise.all(specs.map(async spec => {
      const image = new Image()
      image.src = spec.source
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('2D canvas context is unavailable')
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      let visiblePixels = 0
      let semiTransparent = 0
      for (let index = 3; index < pixels.length; index += 4) {
        if (pixels[index] > 0) visiblePixels++
        if (pixels[index] > 0 && pixels[index] < 255) semiTransparent++
      }
      return { ...spec, actualWidth: image.naturalWidth, actualHeight: image.naturalHeight, visiblePixels, semiTransparent }
    }))
  }, specs)

  for (const result of results) {
    expect(result.actualWidth, result.source).toBe(result.width)
    expect(result.actualHeight, result.source).toBe(result.height)
    expect(result.visiblePixels, result.source).toBeGreaterThan(20)
    expect(result.semiTransparent, result.source).toBe(0)
  }
})

test('hero battle sheets have correctly sized animations and a closed-eye still frame', async ({ page }) => {
  await page.goto('/?ui=v1')
  const heroIds = [
    'default', 'striker_shion', 'striker_cain', 'tutorial_tsukasa',
    'guardian_mireille', 'guardian_sylvie', 'guardian_baldo',
    'tactician_yuno', 'tactician_theo', 'tactician_arle',
    'enhancer_lilith', 'enhancer_lyra', 'enhancer_ceres',
  ]
  const motions = [
    { name: 'idle', minimumDistinct: 3 },
    { name: 'still', minimumDistinct: 1 },
    { name: 'attack', minimumDistinct: 4 },
    { name: 'attack_alt', minimumDistinct: 4 },
    { name: 'attack_third', minimumDistinct: 4 },
    { name: 'guard', minimumDistinct: 4 },
    { name: 'cast', minimumDistinct: 4 },
    { name: 'tactical', minimumDistinct: 4 },
    { name: 'skill', minimumDistinct: 4 },
    { name: 'hurt', minimumDistinct: 3 },
    { name: 'down', minimumDistinct: 4 },
  ]

  const results = await page.evaluate(async ({ heroIds, motions }) => {
    const load = (path: string) => import(path)
    const { actorSheet, heroMotions } = await load('/src/presentation/assets.ts') as typeof import('../src/presentation/assets')
    const images = await Promise.all(heroIds.map(async heroId => {
      const source = actorSheet('heroes', heroId, 'battle')
      const image = new Image()
      image.src = source
      await image.decode()
      return { heroId, source, image }
    }))
    return images.flatMap(({ heroId, source, image }) => motions.map(motion => {
      const info = heroMotions(heroId)?.[motion.name]
      if (!info?.atlas) throw new Error(`Missing atlas: ${heroId} ${motion.name}`)
      // 共有シートは動作ごとの再生順で読む。ほかの動作の絵を数えてしまわないようにする。
      const { size, columns, indices: cells } = info.atlas
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('2D canvas context is unavailable')
      const hashes = new Set<number>()
      const footRows: number[] = []
      for (const cell of cells) {
        const left = (cell % columns) * size
        const top = Math.floor(cell / columns) * size
        if (!Number.isInteger(cell) || cell < 0 || top + size > image.naturalHeight || left + size > image.naturalWidth) {
          throw new Error(`${source} ${motion.name}: invalid cell ${cell}`)
        }
        context.clearRect(0, 0, size, size)
        context.drawImage(image, left, top, size, size, 0, 0, size, size)
        const pixels = context.getImageData(0, 0, size, size).data
        let hash = 2166136261
        let maxY = -1
        for (let i = 0; i < pixels.length; i++) {
          hash = Math.imul(hash ^ pixels[i], 16777619)
          if (i % 4 === 3 && pixels[i] > 0) maxY = Math.floor(i / (size * 4))
        }
        hashes.add(hash >>> 0)
        footRows.push(maxY)
      }
      return {
        heroId, source, motion: motion.name, size, columns, frameCount: info.frames, footRows,
        width: image.naturalWidth, height: image.naturalHeight,
        minimumDistinct: motion.minimumDistinct, distinctFrames: hashes.size,
      }
    }))
  }, { heroIds, motions })

  expect(results).toHaveLength(heroIds.length * motions.length)
  for (const result of results) {
    const label = `${result.source} ${result.motion}`
    const tsukasa = result.heroId === 'tutorial_tsukasa'
    const size = tsukasa ? 256 : 128
    expect(result.size, label).toBe(size)
    expect(result.width, label).toBe(8 * size)
    expect(result.columns, label).toBe(8)
    expect(result.height % size, label).toBe(0)
    expect(result.footRows, label).toHaveLength(result.frameCount)
    expect(Math.min(...result.footRows), label).toBeGreaterThanOrEqual(0)
    expect(result.distinctFrames, label).toBeGreaterThanOrEqual(result.minimumDistinct)
    if (result.motion === 'still') expect(result.frameCount, label).toBe(1)
    if (result.motion === 'idle') expect(result.footRows[0], label).toBe(tsukasa ? 247 : 123)
    // つかさの256角も共通の128角の論理座標で比較する。
    const foot = Math.floor(result.footRows[0] * 128 / size)
    expect(foot, label).toBeGreaterThanOrEqual(118)
    expect(foot, label).toBeLessThanOrEqual(124)
  }
})

test('affiliation artwork backing covers every distinct type aperture', async ({ page }) => {
  await page.goto('/?ui=v1')

  const result = await page.evaluate(async ({ affiliationFrameIds, cardTypeFrameIds }) => {
    const readAlpha = async (source: string) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('2D canvas context is unavailable')
      context.drawImage(image, 0, 0)
      const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data
      const alpha = new Uint8Array(canvas.width * canvas.height)
      for (let pixel = 0; pixel < alpha.length; pixel++) alpha[pixel] = rgba[pixel * 4 + 3]
      return { alpha, width: canvas.width, height: canvas.height }
    }

    const masks = await Promise.all(cardTypeFrameIds.map(async id => ({
      id,
      ...await readAlpha(`/assets/cards/frames/masks/${id}.png`),
    })))
    const apertureUnion = new Uint8Array(masks[0].alpha.length)
    for (const mask of masks) {
      for (let pixel = 0; pixel < apertureUnion.length; pixel++) {
        if (mask.alpha[pixel] > 0) apertureUnion[pixel] = 1
      }
    }

    const pairDifferences: { pair: string, ratio: number }[] = []
    for (let leftIndex = 0; leftIndex < masks.length; leftIndex++) {
      for (let rightIndex = leftIndex + 1; rightIndex < masks.length; rightIndex++) {
        let unionPixels = 0
        let differentPixels = 0
        for (let pixel = 0; pixel < apertureUnion.length; pixel++) {
          const leftVisible = masks[leftIndex].alpha[pixel] > 0
          const rightVisible = masks[rightIndex].alpha[pixel] > 0
          if (leftVisible || rightVisible) unionPixels++
          if (leftVisible !== rightVisible) differentPixels++
        }
        pairDifferences.push({
          pair: `${masks[leftIndex].id}/${masks[rightIndex].id}`,
          ratio: differentPixels / unionPixels,
        })
      }
    }

    const affiliations = await Promise.all(affiliationFrameIds.map(async id => {
      const frame = await readAlpha(`/assets/cards/frames/affiliations/${id}.png`)
      let nonOpaqueAperturePixels = 0
      for (let pixel = 0; pixel < apertureUnion.length; pixel++) {
        if (apertureUnion[pixel] > 0 && frame.alpha[pixel] !== 255) {
          nonOpaqueAperturePixels++
        }
      }

      // gen-affiliation-frames.mjs の 5 系統は外周を線で囲み、その内側を地金用に抜く。
      // 従来の Curse だけは画像の外周が透明。
      const edgeAlpha = new Set<number>()
      for (let x = 0; x < frame.width; x++) {
        edgeAlpha.add(frame.alpha[x])
        edgeAlpha.add(frame.alpha[(frame.height - 1) * frame.width + x])
      }
      for (let y = 1; y < frame.height - 1; y++) {
        edgeAlpha.add(frame.alpha[y * frame.width])
        edgeAlpha.add(frame.alpha[(y + 1) * frame.width - 1])
      }
      const rim = Array.from(frame.alpha.slice(40 * frame.width, 40 * frame.width + 4))
      return { id, nonOpaqueAperturePixels, edgeAlpha: [...edgeAlpha], rim }
    }))

    return { affiliations, pairDifferences }
  }, { affiliationFrameIds, cardTypeFrameIds })

  // 種類ごとに窓の輪郭がはっきり違うこと（2026-12-05 に輪郭から作り直した）。
  // 実測では一番近い Skill（丸角）と Power（四隅の欠け）で 5.4%。作り直す前は一番近い組で 1.9% しかなかった。
  expect(result.pairDifferences).toHaveLength(15)
  for (const comparison of result.pairDifferences) {
    expect(comparison.ratio, comparison.pair).toBeGreaterThanOrEqual(0.04)
  }
  for (const affiliation of result.affiliations) {
    expect(affiliation.nonOpaqueAperturePixels, affiliation.id).toBe(0)
    const curse = affiliation.id === 'curse'
    expect(affiliation.edgeAlpha, affiliation.id).toEqual(curse ? [0] : [255])
    if (!curse) expect(affiliation.rim, affiliation.id).toEqual([255, 0, 0, 255])
  }
})
